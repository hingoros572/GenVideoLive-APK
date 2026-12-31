
import React, { useEffect, useRef, useState } from "react";
import {
  View, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, StatusBar, Alert as RNAlert, Text as RNText, I18nManager, Image, Animated, RefreshControl,
  KeyboardAvoidingView, Platform, ActivityIndicator, Modal,
  Share, Dimensions, Linking, findNodeHandle, BackHandler, ToastAndroid
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as MediaLibrary from "expo-media-library";
import * as Clipboard from "expo-clipboard";
import * as VideoThumbnails from "expo-video-thumbnails";
import { CameraView, Camera } from "expo-camera";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Video, ResizeMode, Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import * as Speech from "expo-speech";
import * as Notifications from "expo-notifications";
import { onTranslateTask } from "expo-translate-text";
import MediaEngine from "@projectyoked/expo-media-engine";
import { SAFETY_CHECKS, buildSafetyQueueItem } from "./contentSafetyEngine";
import { buildFollowActivityEvent } from "./src/fakeFollowerDetectionEngine";
import LiveScreen from "./LiveScreen";
import MusicLibraryScreen from "./MusicLibraryScreen";
import WalletEngineScreen from "./WalletEngine";
import BuyCoinsScreen from "./BuyCoinsScreen";
import { EditorEngineScreen } from "./src/editorEngine";
import { CreatorDnaSection } from "./src/creatorDNA";
import { loadOrCreateCreatorDna, buildVideoDnaMetadata } from "./src/creatorDNA";
import { recordCreatorDnaPublishedPost } from "./src/creatorDNA/firebaseRepository";
import { enqueueBackgroundVideoUpload, getBackgroundVideoUploadStatus, retryBackgroundVideoUpload } from "./modules/background-upload/src";
// Preview playback uses expo-av; MediaEngine handles final native composition.
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import ZegoExpressEngine, { ZegoTextureView } from "zego-express-engine-reactnative";
import { getAuth, GoogleAuthProvider, FacebookAuthProvider, signInWithCredential, signInWithEmailAndPassword, linkWithCredential, signOut, updateProfile } from "@react-native-firebase/auth";
import { LoginManager, AccessToken } from "react-native-fbsdk-next";
import { GoogleSignin } from "@react-native-google-signin/google-signin";

const API_KEY = "AIzaSyCoE-u18gD7wBg20dtLBtctQbM6KHzUFtk";
const DATABASE_URL = "https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app";
const MODERATION_WORKER_URL = "https://gen-video-live-moderation.sijawalk333.workers.dev/moderate";
const HELP_CHAT_API_URL = "https://gen-video-live-moderation.sijawalk333.workers.dev";
const CLOUD_NAME = "esfbp8hc";
const UPLOAD_PRESET = "gen_video_live_upload";
const AI_TRANSCRIBE_API_URL = "https://gen-live-background-api.vercel.app/api/transcribe";
const AI_ANALYZE_API_URL = "https://gen-live-background-api.vercel.app/api/analyze";
const AUDIO_UPLOAD_PRESET = "gen_video_live_audio";
const GEN_VIDEO_SHARE_DOMAIN = "https://genvideolive.online";
function getGenVideoShareUrl(type, id, username = "") {
  const safeType = ["video", "story", "profile"].includes(String(type)) ? String(type) : "video";
  const safeId = String(id || "").trim();
  if (!safeId || safeId.length > 256) return "";
  if (safeType === "profile") {
    const slug = String(username || "creator").trim().replace(/^@/, "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 40) || "creator";
    return GEN_VIDEO_SHARE_DOMAIN + "/@" + encodeURIComponent(slug);
  }
  return GEN_VIDEO_SHARE_DOMAIN + "/" + safeType + "/" + encodeURIComponent(safeId);
}

// Viewer-language subtitle cache: same transcript is translated once per viewer language.
const VIDEO_SUBTITLE_TRANSLATION_CACHE = new Map();
const VIDEO_SUBTITLE_TRANSLATION_PENDING = new Map();
async function getViewerSubtitleSegments(postKey, sourceSegments, targetLanguage) {
  const segments=Array.isArray(sourceSegments)?sourceSegments:[];
  if(!segments.length || !targetLanguage) return segments;
  const key=String(postKey||"video")+"::"+targetLanguage;
  if(VIDEO_SUBTITLE_TRANSLATION_CACHE.has(key)) return VIDEO_SUBTITLE_TRANSLATION_CACHE.get(key);
  if(VIDEO_SUBTITLE_TRANSLATION_PENDING.has(key)) return VIDEO_SUBTITLE_TRANSLATION_PENDING.get(key);
  const task=(async()=>{
    const translated=[];
    for(let i=0;i<segments.length;i+=150) {
      const batch=segments.slice(i,i+150);
      const response=await fetch(AI_TRANSCRIBE_API_URL,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"translate",language:targetLanguage,segments:batch.map((item,index)=>({id:String(item.id??(i+index)),text:String(item.text||"")}))})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok || !Array.isArray(data.segments)) throw new Error(data?.error||"Captions translate nahi ho sake.");
      const byId=new Map(data.segments.map(item=>[String(item.id),item.text]));
      batch.forEach((item,index)=>translated.push({...item,text:String(byId.get(String(item.id??(i+index)))||data.segments[index]?.text||item.text||"")}));
    }
    VIDEO_SUBTITLE_TRANSLATION_CACHE.set(key,translated);
    return translated;
  })();
  VIDEO_SUBTITLE_TRANSLATION_PENDING.set(key,task);
  try{return await task;}finally{VIDEO_SUBTITLE_TRANSLATION_PENDING.delete(key);}
}

const VIDEO_DESCRIPTION_TRANSLATION_CACHE = new Map();
const VIDEO_DESCRIPTION_TRANSLATION_PENDING = new Map();
async function getViewerVideoDescription(postKey, description, targetLanguage) {
  const source = String(description || "").trim();
  if (!source || !targetLanguage) return source;
  const key = String(postKey || "video") + "::" + targetLanguage;
  if (VIDEO_DESCRIPTION_TRANSLATION_CACHE.has(key)) return VIDEO_DESCRIPTION_TRANSLATION_CACHE.get(key);
  if (VIDEO_DESCRIPTION_TRANSLATION_PENDING.has(key)) return VIDEO_DESCRIPTION_TRANSLATION_PENDING.get(key);
  const task = (async () => {
    const response = await fetch(AI_TRANSCRIBE_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "translate-description", language: targetLanguage, description: source })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !String(data.description || "").trim()) throw new Error(data?.error || "Video description translate nahi ho saki.");
    VIDEO_DESCRIPTION_TRANSLATION_CACHE.set(key, data.description);
    return data.description;
  })();
  VIDEO_DESCRIPTION_TRANSLATION_PENDING.set(key, task);
  try { return await task; } finally { VIDEO_DESCRIPTION_TRANSLATION_PENDING.delete(key); }
}

// Cloudinary se uploaded video ka audio-only MP3 delivery URL banayein.
function getVideoAudioMp3Url(videoUrl) {
  if(!videoUrl || typeof videoUrl!=="string" || !videoUrl.includes("res.cloudinary.com") || !videoUrl.includes("/video/upload/")) return "";
  const audioOnlyUrl=videoUrl.replace("/video/upload/","/video/upload/f_mp3/");
  return audioOnlyUrl.replace(/\.(mp4|mov|webm|mkv|avi|m4v)(?=([?#]|$))/i,".mp3");
}
const SESSION_STORAGE_KEY = "genVideoLive.session.v1";

// Network requests must never leave the login button spinning forever on a weak mobile connection.
async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      ...(controller ? { signal: controller.signal } : {})
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Server se waqt par jawab nahi mila. Internet connection check karke dobara Login karein.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
// Existing accounts without a saved username timestamp use the project policy start date: 20 Nov 2026 (Pakistan time).
const LEGACY_USERNAME_BASELINE = 1795114800000;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false
  })
});

let activeUploadNotificationId = null;
let lastUploadNoticeBucket = -1;

async function updateUploadNotification(title, body) {
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("uploads", {
        name: "Video uploads",
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 120],
        lightColor: "#ff315f"
      });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (permission.status !== "granted") permission = await Notifications.requestPermissionsAsync();
    if (permission.status !== "granted") return false;
    if (activeUploadNotificationId) {
      await Notifications.dismissNotificationAsync(activeUploadNotificationId).catch(() => {});
    }
    activeUploadNotificationId = await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: false, channelId: "uploads" },
      trigger: null
    });
    return true;
  } catch (error) {
    console.log("UPLOAD NOTIFICATION ERROR:", error?.message || error);
    return false;
  }
}

const C = {
  bg: "#10101a",
  card: "#1c1c2b",
  card2: "#25253a",
  pink: "#ff315f",
  magenta: "#ff4fc8",
  white: "#ffffff",
  gray: "#aaaabd",
  green: "#38d996",
  gold: "#e7b94b"
};

const APPEARANCE_THEMES = [{"id":0,"name":"Midnight Purple","bg":"#10101a","card":"#1c1c2b","card2":"#25253a","accent":"#ff4fc8"},{"id":1,"name":"Deep Ocean","bg":"#071522","card":"#10283a","card2":"#17384d","accent":"#45c8ff"},{"id":2,"name":"Emerald Night","bg":"#081a16","card":"#102b23","card2":"#194035","accent":"#42e6a4"},{"id":3,"name":"Ruby Night","bg":"#1b0b12","card":"#32121f","card2":"#471a2b","accent":"#ff5b82"},{"id":4,"name":"Royal Blue","bg":"#0b1022","card":"#171f3a","card2":"#222e50","accent":"#7c9cff"},{"id":5,"name":"Dark Teal","bg":"#07191b","card":"#102b2e","card2":"#194044","accent":"#48d8cf"},{"id":6,"name":"Graphite","bg":"#111315","card":"#202428","card2":"#2d3338","accent":"#d2d8df"},{"id":7,"name":"Violet Dream","bg":"#160d22","card":"#281638","card2":"#38204d","accent":"#c78cff"},{"id":8,"name":"Crimson Black","bg":"#170909","card":"#2d1111","card2":"#401919","accent":"#ff6b6b"},{"id":9,"name":"Forest Black","bg":"#0d170b","card":"#1b2b16","card2":"#293d20","accent":"#a6df68"},{"id":10,"name":"Cobalt","bg":"#081326","card":"#10264a","card2":"#1b3766","accent":"#6ca8ff"},{"id":11,"name":"Rose Gold","bg":"#1b1114","card":"#302026","card2":"#453039","accent":"#f0a7a0"},{"id":12,"name":"Cyber Neon","bg":"#090d16","card":"#151d2c","card2":"#202d40","accent":"#42f5e9"},{"id":13,"name":"Warm Charcoal","bg":"#191512","card":"#2b241e","card2":"#3b3028","accent":"#e8b36a"},{"id":14,"name":"Dark Plum","bg":"#1b0c1b","card":"#301631","card2":"#452047","accent":"#f18be8"},{"id":15,"name":"White Theme","bg":"#f4f5f8","card":"#ffffff","card2":"#e5e7ed","accent":"#d92f69","text":"#171820","muted":"#626675"}];

const SCREEN_HEIGHT = Dimensions.get("window").height;

// Supported app language choices (50 languages + Sindhi).
const APP_LANGUAGES = [
  "English", "Urdu", "Sindhi", "Arabic", "Hindi", "Bengali", "Punjabi", "Pashto", "Persian", "Turkish",
  "Chinese (Simplified)", "Chinese (Traditional)", "Japanese", "Korean", "Thai", "Vietnamese", "Indonesian", "Malay", "Filipino", "Tamil",
  "Telugu", "Marathi", "Gujarati", "Kannada", "Malayalam", "Nepali", "Sinhala", "French", "Spanish", "Portuguese",
  "German", "Italian", "Dutch", "Russian", "Ukrainian", "Polish", "Romanian", "Greek", "Swedish", "Norwegian",
  "Danish", "Finnish", "Czech", "Slovak", "Hungarian", "Hebrew", "Swahili", "Amharic", "Hausa", "Yoruba", "Zulu"
];

// Offline UI translations. User-generated captions, comments, names and messages
// remain unchanged because only exact, curated interface strings are translated.
const UI_TRANSLATIONS = {
  "Urdu": {
    "Home":"ہوم","Following":"فالو کر رہے ہیں","For You":"آپ کے لیے","Profile":"پروفائل","Settings":"ترتیبات","Search":"تلاش","Create":"بنائیں","Upload":"اپ لوڈ","Inbox":"ان باکس","Messages":"پیغامات","Comments":"تبصرے","Likes":"پسندیدگیاں","Followers":"فالوورز","Message":"پیغام","Edit Profile":"پروفائل میں ترمیم","Save":"محفوظ کریں","Cancel":"منسوخ","Continue":"جاری رکھیں","Back":"واپس","Next":"اگلا","Post":"پوسٹ","Caption":"کیپشن","Public":"عوامی","Private":"نجی","Notifications":"اطلاعات","Help & Support":"مدد اور سپورٹ","Log Out":"لاگ آؤٹ","App Language":"ایپ کی زبان","Choose Your Language":"اپنی زبان منتخب کریں","Select the language you want Gen Video Live to use.":"Gen Video Live کے لیے اپنی پسند کی زبان منتخب کریں۔","Automatic (Device)":"خودکار (ڈیوائس)","Save Language":"زبان محفوظ کریں"},
  "Sindhi": {
    "Home":"گهر","Following":"فالو ڪري رهيا آهيو","For You":"توهان لاءِ","Profile":"پروفائل","Settings":"سيٽنگون","Search":"ڳولا","Create":"ٺاهيو","Upload":"اپلوڊ","Inbox":"انباڪس","Messages":"پيغام","Comments":"تبصرا","Likes":"پسند","Followers":"فالوورز","Message":"پيغام","Edit Profile":"پروفائل تبديل ڪريو","Save":"محفوظ ڪريو","Cancel":"رد ڪريو","Continue":"جاري رکو","Back":"واپس","Next":"اڳيون","Post":"پوسٽ","Caption":"ڪيپشن","Public":"عوامي","Private":"خانگي","Notifications":"اطلاع","Help & Support":"مدد ۽ سپورٽ","Log Out":"لاگ آئوٽ","App Language":"ايپ جي ٻولي","Choose Your Language":"پنهنجي ٻولي چونڊيو","Select the language you want Gen Video Live to use.":"Gen Video Live لاءِ پنهنجي پسند جي ٻولي چونڊيو.","Automatic (Device)":"خودڪار (ڊيوائس)","Save Language":"ٻولي محفوظ ڪريو"},
  "Arabic": {
    "Home":"الرئيسية","Following":"المتابَعون","For You":"لك","Profile":"الملف الشخصي","Settings":"الإعدادات","Search":"بحث","Create":"إنشاء","Upload":"رفع","Inbox":"الوارد","Messages":"الرسائل","Comments":"التعليقات","Likes":"الإعجابات","Followers":"المتابعون","Message":"رسالة","Edit Profile":"تعديل الملف الشخصي","Save":"حفظ","Cancel":"إلغاء","Continue":"متابعة","Back":"رجوع","Next":"التالي","Post":"منشور","Caption":"الوصف","Public":"عام","Private":"خاص","Notifications":"الإشعارات","Help & Support":"المساعدة والدعم","Log Out":"تسجيل الخروج","App Language":"لغة التطبيق","Choose Your Language":"اختر لغتك","Select the language you want Gen Video Live to use.":"اختر اللغة التي تريد أن يستخدمها Gen Video Live.","Automatic (Device)":"تلقائي (الجهاز)","Save Language":"حفظ اللغة"},
  "Hindi": {
    "Home":"होम","Following":"फ़ॉलो कर रहे हैं","For You":"आपके लिए","Profile":"प्रोफ़ाइल","Settings":"सेटिंग्स","Search":"खोजें","Create":"बनाएँ","Upload":"अपलोड","Inbox":"इनबॉक्स","Messages":"संदेश","Comments":"टिप्पणियाँ","Likes":"पसंद","Followers":"फ़ॉलोअर्स","Message":"संदेश","Edit Profile":"प्रोफ़ाइल संपादित करें","Save":"सेव करें","Cancel":"रद्द करें","Continue":"जारी रखें","Back":"वापस","Next":"अगला","Post":"पोस्ट","Caption":"कैप्शन","Public":"सार्वजनिक","Private":"निजी","Notifications":"सूचनाएँ","Help & Support":"मदद और सहायता","Log Out":"लॉग आउट","App Language":"ऐप की भाषा","Choose Your Language":"अपनी भाषा चुनें","Select the language you want Gen Video Live to use.":"Gen Video Live के लिए अपनी पसंद की भाषा चुनें।","Automatic (Device)":"स्वचालित (डिवाइस)","Save Language":"भाषा सेव करें"},
  "Bengali": {
    "Home":"হোম","Following":"যাদের অনুসরণ করছেন","For You":"আপনার জন্য","Profile":"প্রোফাইল","Settings":"সেটিংস","Search":"খুঁজুন","Create":"তৈরি করুন","Upload":"আপলোড","Inbox":"ইনবক্স","Messages":"বার্তা","Comments":"মন্তব্য","Likes":"লাইক","Followers":"অনুসারী","Message":"বার্তা","Edit Profile":"প্রোফাইল সম্পাদনা","Save":"সংরক্ষণ","Cancel":"বাতিল","Continue":"চালিয়ে যান","Back":"ফিরে যান","Next":"পরবর্তী","Post":"পোস্ট","Caption":"ক্যাপশন","Public":"সর্বজনীন","Private":"ব্যক্তিগত","Notifications":"বিজ্ঞপ্তি","Help & Support":"সহায়তা ও সমর্থন","Log Out":"লগ আউট","App Language":"অ্যাপের ভাষা","Choose Your Language":"আপনার ভাষা বেছে নিন","Select the language you want Gen Video Live to use.":"Gen Video Live-এর জন্য আপনার পছন্দের ভাষা বেছে নিন।","Automatic (Device)":"স্বয়ংক্রিয় (ডিভাইস)","Save Language":"ভাষা সংরক্ষণ"},
  "Punjabi": {
    "Home":"ਘਰ","Following":"ਫਾਲੋ ਕਰ ਰਹੇ ਹੋ","For You":"ਤੁਹਾਡੇ ਲਈ","Profile":"ਪ੍ਰੋਫ਼ਾਈਲ","Settings":"ਸੈਟਿੰਗਾਂ","Search":"ਖੋਜੋ","Create":"ਬਣਾਓ","Upload":"ਅੱਪਲੋਡ","Inbox":"ਇਨਬਾਕਸ","Messages":"ਸੁਨੇਹੇ","Comments":"ਟਿੱਪਣੀਆਂ","Likes":"ਪਸੰਦ","Followers":"ਫਾਲੋਅਰਜ਼","Message":"ਸੁਨੇਹਾ","Edit Profile":"ਪ੍ਰੋਫ਼ਾਈਲ ਸੋਧੋ","Save":"ਸੇਵ ਕਰੋ","Cancel":"ਰੱਦ ਕਰੋ","Continue":"ਜਾਰੀ ਰੱਖੋ","Back":"ਵਾਪਸ","Next":"ਅੱਗੇ","Post":"ਪੋਸਟ","Caption":"ਕੈਪਸ਼ਨ","Public":"ਜਨਤਕ","Private":"ਨਿੱਜੀ","Notifications":"ਸੂਚਨਾਵਾਂ","Help & Support":"ਮਦਦ ਅਤੇ ਸਹਾਇਤਾ","Log Out":"ਲਾਗ ਆਉਟ","App Language":"ਐਪ ਦੀ ਭਾਸ਼ਾ","Choose Your Language":"ਆਪਣੀ ਭਾਸ਼ਾ ਚੁਣੋ","Select the language you want Gen Video Live to use.":"Gen Video Live ਲਈ ਆਪਣੀ ਪਸੰਦ ਦੀ ਭਾਸ਼ਾ ਚੁਣੋ।","Automatic (Device)":"ਆਟੋਮੈਟਿਕ (ਡਿਵਾਈਸ)","Save Language":"ਭਾਸ਼ਾ ਸੇਵ ਕਰੋ"},
  "Pashto": {
    "Home":"کور","Following":"تعقیب شوي","For You":"ستاسو لپاره","Profile":"پروفایل","Settings":"امستنې","Search":"لټون","Create":"جوړول","Upload":"پورته کول","Inbox":"ان‌باکس","Messages":"پیغامونه","Comments":"تبصرې","Likes":"خوښونې","Followers":"تعقیبوونکي","Message":"پیغام","Edit Profile":"پروفایل سمول","Save":"خوندي کول","Cancel":"لغوه کول","Continue":"دوام ورکړئ","Back":"شاته","Next":"بل","Post":"پوسټ","Caption":"سرلیک","Public":"عام","Private":"شخصي","Notifications":"خبرتیاوې","Help & Support":"مرسته او ملاتړ","Log Out":"وتل","App Language":"د اپ ژبه","Choose Your Language":"خپله ژبه وټاکئ","Select the language you want Gen Video Live to use.":"د Gen Video Live لپاره خپله خوښه ژبه وټاکئ.","Automatic (Device)":"اتومات (وسیله)","Save Language":"ژبه خوندي کړئ"},
  "Persian": {
    "Home":"خانه","Following":"دنبال‌شده‌ها","For You":"برای شما","Profile":"نمایه","Settings":"تنظیمات","Search":"جستجو","Create":"ایجاد","Upload":"بارگذاری","Inbox":"صندوق ورودی","Messages":"پیام‌ها","Comments":"دیدگاه‌ها","Likes":"پسندها","Followers":"دنبال‌کنندگان","Message":"پیام","Edit Profile":"ویرایش نمایه","Save":"ذخیره","Cancel":"لغو","Continue":"ادامه","Back":"بازگشت","Next":"بعدی","Post":"پست","Caption":"توضیح","Public":"عمومی","Private":"خصوصی","Notifications":"اعلان‌ها","Help & Support":"راهنما و پشتیبانی","Log Out":"خروج","App Language":"زبان برنامه","Choose Your Language":"زبان خود را انتخاب کنید","Select the language you want Gen Video Live to use.":"زبان موردنظر برای Gen Video Live را انتخاب کنید.","Automatic (Device)":"خودکار (دستگاه)","Save Language":"ذخیره زبان"},
  "Turkish": {
    "Home":"Ana Sayfa","Following":"Takip Edilenler","For You":"Sana Özel","Profile":"Profil","Settings":"Ayarlar","Search":"Ara","Create":"Oluştur","Upload":"Yükle","Inbox":"Gelen Kutusu","Messages":"Mesajlar","Comments":"Yorumlar","Likes":"Beğeniler","Followers":"Takipçiler","Message":"Mesaj","Edit Profile":"Profili Düzenle","Save":"Kaydet","Cancel":"İptal","Continue":"Devam Et","Back":"Geri","Next":"İleri","Post":"Gönderi","Caption":"Açıklama","Public":"Herkese Açık","Private":"Özel","Notifications":"Bildirimler","Help & Support":"Yardım ve Destek","Log Out":"Çıkış Yap","App Language":"Uygulama Dili","Choose Your Language":"Dilinizi Seçin","Select the language you want Gen Video Live to use.":"Gen Video Live uygulamasının kullanacağı dili seçin.","Automatic (Device)":"Otomatik (Cihaz)","Save Language":"Dili Kaydet"},
  "French": {
    "Home":"Accueil","Following":"Abonnements","For You":"Pour vous","Profile":"Profil","Settings":"Paramètres","Search":"Rechercher","Create":"Créer","Upload":"Importer","Inbox":"Boîte de réception","Messages":"Messages","Comments":"Commentaires","Likes":"J’aime","Followers":"Abonnés","Message":"Message","Edit Profile":"Modifier le profil","Save":"Enregistrer","Cancel":"Annuler","Continue":"Continuer","Back":"Retour","Next":"Suivant","Post":"Publication","Caption":"Légende","Public":"Public","Private":"Privé","Notifications":"Notifications","Help & Support":"Aide et assistance","Log Out":"Se déconnecter","App Language":"Langue de l’application","Choose Your Language":"Choisissez votre langue","Select the language you want Gen Video Live to use.":"Choisissez la langue à utiliser dans Gen Video Live.","Automatic (Device)":"Automatique (appareil)","Save Language":"Enregistrer la langue"},
  "Spanish": {
    "Home":"Inicio","Following":"Siguiendo","For You":"Para ti","Profile":"Perfil","Settings":"Configuración","Search":"Buscar","Create":"Crear","Upload":"Subir","Inbox":"Bandeja de entrada","Messages":"Mensajes","Comments":"Comentarios","Likes":"Me gusta","Followers":"Seguidores","Message":"Mensaje","Edit Profile":"Editar perfil","Save":"Guardar","Cancel":"Cancelar","Continue":"Continuar","Back":"Atrás","Next":"Siguiente","Post":"Publicación","Caption":"Descripción","Public":"Público","Private":"Privado","Notifications":"Notificaciones","Help & Support":"Ayuda y soporte","Log Out":"Cerrar sesión","App Language":"Idioma de la aplicación","Choose Your Language":"Elige tu idioma","Select the language you want Gen Video Live to use.":"Selecciona el idioma que usará Gen Video Live.","Automatic (Device)":"Automático (dispositivo)","Save Language":"Guardar idioma"},
  "Portuguese": {
    "Home":"Início","Following":"Seguindo","For You":"Para você","Profile":"Perfil","Settings":"Configurações","Search":"Pesquisar","Create":"Criar","Upload":"Enviar","Inbox":"Caixa de entrada","Messages":"Mensagens","Comments":"Comentários","Likes":"Curtidas","Followers":"Seguidores","Message":"Mensagem","Edit Profile":"Editar perfil","Save":"Salvar","Cancel":"Cancelar","Continue":"Continuar","Back":"Voltar","Next":"Próximo","Post":"Publicação","Caption":"Legenda","Public":"Público","Private":"Privado","Notifications":"Notificações","Help & Support":"Ajuda e suporte","Log Out":"Sair","App Language":"Idioma do aplicativo","Choose Your Language":"Escolha seu idioma","Select the language you want Gen Video Live to use.":"Selecione o idioma que o Gen Video Live deve usar.","Automatic (Device)":"Automático (dispositivo)","Save Language":"Salvar idioma"},
  "German": {
    "Home":"Startseite","Following":"Folge ich","For You":"Für dich","Profile":"Profil","Settings":"Einstellungen","Search":"Suchen","Create":"Erstellen","Upload":"Hochladen","Inbox":"Posteingang","Messages":"Nachrichten","Comments":"Kommentare","Likes":"Gefällt mir","Followers":"Follower","Message":"Nachricht","Edit Profile":"Profil bearbeiten","Save":"Speichern","Cancel":"Abbrechen","Continue":"Weiter","Back":"Zurück","Next":"Weiter","Post":"Beitrag","Caption":"Bildunterschrift","Public":"Öffentlich","Private":"Privat","Notifications":"Mitteilungen","Help & Support":"Hilfe und Support","Log Out":"Abmelden","App Language":"App-Sprache","Choose Your Language":"Sprache auswählen","Select the language you want Gen Video Live to use.":"Wähle die Sprache für Gen Video Live aus.","Automatic (Device)":"Automatisch (Gerät)","Save Language":"Sprache speichern"},
  "Italian": {
    "Home":"Home","Following":"Seguiti","For You":"Per te","Profile":"Profilo","Settings":"Impostazioni","Search":"Cerca","Create":"Crea","Upload":"Carica","Inbox":"Posta in arrivo","Messages":"Messaggi","Comments":"Commenti","Likes":"Mi piace","Followers":"Follower","Message":"Messaggio","Edit Profile":"Modifica profilo","Save":"Salva","Cancel":"Annulla","Continue":"Continua","Back":"Indietro","Next":"Avanti","Post":"Post","Caption":"Didascalia","Public":"Pubblico","Private":"Privato","Notifications":"Notifiche","Help & Support":"Aiuto e supporto","Log Out":"Esci","App Language":"Lingua dell’app","Choose Your Language":"Scegli la tua lingua","Select the language you want Gen Video Live to use.":"Seleziona la lingua da usare in Gen Video Live.","Automatic (Device)":"Automatico (dispositivo)","Save Language":"Salva lingua"},
  "Indonesian": {
    "Home":"Beranda","Following":"Mengikuti","For You":"Untuk Anda","Profile":"Profil","Settings":"Pengaturan","Search":"Cari","Create":"Buat","Upload":"Unggah","Inbox":"Kotak Masuk","Messages":"Pesan","Comments":"Komentar","Likes":"Suka","Followers":"Pengikut","Message":"Pesan","Edit Profile":"Edit Profil","Save":"Simpan","Cancel":"Batal","Continue":"Lanjutkan","Back":"Kembali","Next":"Berikutnya","Post":"Postingan","Caption":"Keterangan","Public":"Publik","Private":"Pribadi","Notifications":"Notifikasi","Help & Support":"Bantuan & Dukungan","Log Out":"Keluar","App Language":"Bahasa Aplikasi","Choose Your Language":"Pilih Bahasa Anda","Select the language you want Gen Video Live to use.":"Pilih bahasa yang akan digunakan Gen Video Live.","Automatic (Device)":"Otomatis (Perangkat)","Save Language":"Simpan Bahasa"},
  "Chinese (Simplified)": {
    "Home":"首页","Following":"关注","For You":"为你推荐","Profile":"个人资料","Settings":"设置","Search":"搜索","Create":"创建","Upload":"上传","Inbox":"收件箱","Messages":"消息","Comments":"评论","Likes":"点赞","Followers":"粉丝","Message":"消息","Edit Profile":"编辑个人资料","Save":"保存","Cancel":"取消","Continue":"继续","Back":"返回","Next":"下一步","Post":"帖子","Caption":"说明","Public":"公开","Private":"私密","Notifications":"通知","Help & Support":"帮助与支持","Log Out":"退出登录","App Language":"应用语言","Choose Your Language":"选择语言","Select the language you want Gen Video Live to use.":"选择 Gen Video Live 使用的语言。","Automatic (Device)":"自动（设备）","Save Language":"保存语言"},
  "Japanese": {
    "Home":"ホーム","Following":"フォロー中","For You":"おすすめ","Profile":"プロフィール","Settings":"設定","Search":"検索","Create":"作成","Upload":"アップロード","Inbox":"受信箱","Messages":"メッセージ","Comments":"コメント","Likes":"いいね","Followers":"フォロワー","Message":"メッセージ","Edit Profile":"プロフィールを編集","Save":"保存","Cancel":"キャンセル","Continue":"続行","Back":"戻る","Next":"次へ","Post":"投稿","Caption":"キャプション","Public":"公開","Private":"非公開","Notifications":"通知","Help & Support":"ヘルプとサポート","Log Out":"ログアウト","App Language":"アプリの言語","Choose Your Language":"言語を選択","Select the language you want Gen Video Live to use.":"Gen Video Liveで使用する言語を選択してください。","Automatic (Device)":"自動（端末）","Save Language":"言語を保存"},
  "Korean": {
    "Home":"홈","Following":"팔로잉","For You":"추천","Profile":"프로필","Settings":"설정","Search":"검색","Create":"만들기","Upload":"업로드","Inbox":"받은 편지함","Messages":"메시지","Comments":"댓글","Likes":"좋아요","Followers":"팔로워","Message":"메시지","Edit Profile":"프로필 수정","Save":"저장","Cancel":"취소","Continue":"계속","Back":"뒤로","Next":"다음","Post":"게시물","Caption":"설명","Public":"공개","Private":"비공개","Notifications":"알림","Help & Support":"도움말 및 지원","Log Out":"로그아웃","App Language":"앱 언어","Choose Your Language":"언어 선택","Select the language you want Gen Video Live to use.":"Gen Video Live에서 사용할 언어를 선택하세요.","Automatic (Device)":"자동(기기)","Save Language":"언어 저장"}
 };
const CORE_TRANSLATION_KEYS = ["Home","Following","For You","Profile","Settings","Search","Create","Upload","Inbox","Messages","Comments","Likes","Followers","Save","Cancel","Continue","Back","Next","Post","Public","Private","Notifications","Log Out","App Language","Choose Your Language","Save Language"];
const EXTRA_CORE_TRANSLATIONS = {
  "Malay":["Laman Utama","Mengikuti","Untuk Anda","Profil","Tetapan","Cari","Cipta","Muat Naik","Peti Masuk","Mesej","Komen","Suka","Pengikut","Simpan","Batal","Teruskan","Kembali","Seterusnya","Siaran","Awam","Peribadi","Pemberitahuan","Log Keluar","Bahasa Aplikasi","Pilih Bahasa Anda","Simpan Bahasa"],
  "Filipino":["Home","Sinusundan","Para sa Iyo","Profile","Mga Setting","Maghanap","Gumawa","Mag-upload","Inbox","Mga Mensahe","Mga Komento","Mga Like","Mga Tagasubaybay","I-save","Kanselahin","Magpatuloy","Bumalik","Susunod","Post","Pampubliko","Pribado","Mga Notification","Mag-log out","Wika ng App","Piliin ang Iyong Wika","I-save ang Wika"],
  "Thai":["หน้าหลัก","กำลังติดตาม","สำหรับคุณ","โปรไฟล์","การตั้งค่า","ค้นหา","สร้าง","อัปโหลด","กล่องข้อความ","ข้อความ","ความคิดเห็น","ถูกใจ","ผู้ติดตาม","บันทึก","ยกเลิก","ดำเนินการต่อ","ย้อนกลับ","ถัดไป","โพสต์","สาธารณะ","ส่วนตัว","การแจ้งเตือน","ออกจากระบบ","ภาษาของแอป","เลือกภาษาของคุณ","บันทึกภาษา"],
  "Vietnamese":["Trang chủ","Đang theo dõi","Dành cho bạn","Hồ sơ","Cài đặt","Tìm kiếm","Tạo","Tải lên","Hộp thư","Tin nhắn","Bình luận","Lượt thích","Người theo dõi","Lưu","Hủy","Tiếp tục","Quay lại","Tiếp theo","Bài đăng","Công khai","Riêng tư","Thông báo","Đăng xuất","Ngôn ngữ ứng dụng","Chọn ngôn ngữ của bạn","Lưu ngôn ngữ"],
  "Dutch":["Home","Volgend","Voor jou","Profiel","Instellingen","Zoeken","Maken","Uploaden","Inbox","Berichten","Reacties","Vind-ik-leuks","Volgers","Opslaan","Annuleren","Doorgaan","Terug","Volgende","Bericht","Openbaar","Privé","Meldingen","Uitloggen","App-taal","Kies je taal","Taal opslaan"],
  "Russian":["Главная","Подписки","Для вас","Профиль","Настройки","Поиск","Создать","Загрузить","Входящие","Сообщения","Комментарии","Нравится","Подписчики","Сохранить","Отмена","Продолжить","Назад","Далее","Публикация","Публичный","Приватный","Уведомления","Выйти","Язык приложения","Выберите язык","Сохранить язык"],
  "Ukrainian":["Головна","Підписки","Для вас","Профіль","Налаштування","Пошук","Створити","Завантажити","Вхідні","Повідомлення","Коментарі","Подобається","Підписники","Зберегти","Скасувати","Продовжити","Назад","Далі","Допиc","Публічний","Приватний","Сповіщення","Вийти","Мова застосунку","Оберіть мову","Зберегти мову"],
  "Polish":["Strona główna","Obserwowani","Dla Ciebie","Profil","Ustawienia","Szukaj","Utwórz","Prześlij","Skrzynka odbiorcza","Wiadomości","Komentarze","Polubienia","Obserwujący","Zapisz","Anuluj","Kontynuuj","Wstecz","Dalej","Post","Publiczny","Prywatny","Powiadomienia","Wyloguj","Język aplikacji","Wybierz język","Zapisz język"],
  "Romanian":["Acasă","Urmărești","Pentru tine","Profil","Setări","Caută","Creează","Încarcă","Mesaje primite","Mesaje","Comentarii","Aprecieri","Urmăritori","Salvează","Anulează","Continuă","Înapoi","Următorul","Postare","Public","Privat","Notificări","Deconectare","Limba aplicației","Alege limba","Salvează limba"],
  "Greek":["Αρχική","Ακολουθείτε","Για εσάς","Προφίλ","Ρυθμίσεις","Αναζήτηση","Δημιουργία","Μεταφόρτωση","Εισερχόμενα","Μηνύματα","Σχόλια","Μου αρέσει","Ακόλουθοι","Αποθήκευση","Ακύρωση","Συνέχεια","Πίσω","Επόμενο","Ανάρτηση","Δημόσιο","Ιδιωτικό","Ειδοποιήσεις","Αποσύνδεση","Γλώσσα εφαρμογής","Επιλέξτε γλώσσα","Αποθήκευση γλώσσας"],
  "Swedish":["Hem","Följer","För dig","Profil","Inställningar","Sök","Skapa","Ladda upp","Inkorg","Meddelanden","Kommentarer","Gilla-markeringar","Följare","Spara","Avbryt","Fortsätt","Tillbaka","Nästa","Inlägg","Offentlig","Privat","Aviseringar","Logga ut","Appspråk","Välj språk","Spara språk"],
  "Norwegian":["Hjem","Følger","For deg","Profil","Innstillinger","Søk","Opprett","Last opp","Innboks","Meldinger","Kommentarer","Liker","Følgere","Lagre","Avbryt","Fortsett","Tilbake","Neste","Innlegg","Offentlig","Privat","Varsler","Logg ut","Appspråk","Velg språk","Lagre språk"],
  "Danish":["Hjem","Følger","Til dig","Profil","Indstillinger","Søg","Opret","Upload","Indbakke","Beskeder","Kommentarer","Synes godt om","Følgere","Gem","Annuller","Fortsæt","Tilbage","Næste","Opslag","Offentlig","Privat","Meddelelser","Log ud","App-sprog","Vælg sprog","Gem sprog"],
  "Finnish":["Etusivu","Seurataan","Sinulle","Profiili","Asetukset","Haku","Luo","Lataa","Saapuneet","Viestit","Kommentit","Tykkäykset","Seuraajat","Tallenna","Peruuta","Jatka","Takaisin","Seuraava","Julkaisu","Julkinen","Yksityinen","Ilmoitukset","Kirjaudu ulos","Sovelluksen kieli","Valitse kieli","Tallenna kieli"],
  "Czech":["Domů","Sleduji","Pro tebe","Profil","Nastavení","Hledat","Vytvořit","Nahrát","Doručená pošta","Zprávy","Komentáře","To se mi líbí","Sledující","Uložit","Zrušit","Pokračovat","Zpět","Další","Příspěvek","Veřejné","Soukromé","Oznámení","Odhlásit se","Jazyk aplikace","Vyberte jazyk","Uložit jazyk"],
  "Slovak":["Domov","Sledované","Pre teba","Profil","Nastavenia","Hľadať","Vytvoriť","Nahrať","Doručená pošta","Správy","Komentáre","Páči sa mi","Sledovatelia","Uložiť","Zrušiť","Pokračovať","Späť","Ďalej","Príspevok","Verejné","Súkromné","Upozornenia","Odhlásiť sa","Jazyk aplikácie","Vyberte jazyk","Uložiť jazyk"],
  "Hungarian":["Kezdőlap","Követed","Neked","Profil","Beállítások","Keresés","Létrehozás","Feltöltés","Beérkező üzenetek","Üzenetek","Hozzászólások","Kedvelések","Követők","Mentés","Mégse","Folytatás","Vissza","Következő","Bejegyzés","Nyilvános","Privát","Értesítések","Kijelentkezés","Alkalmazás nyelve","Válassz nyelvet","Nyelv mentése"],
  "Hebrew":["בית","במעקב","בשבילך","פרופיל","הגדרות","חיפוש","יצירה","העלאה","תיבת דואר","הודעות","תגובות","לייקים","עוקבים","שמירה","ביטול","המשך","חזרה","הבא","פוסט","ציבורי","פרטי","התראות","התנתקות","שפת האפליקציה","בחרו שפה","שמירת שפה"],
  "Swahili":["Nyumbani","Unafuata","Kwa Ajili Yako","Wasifu","Mipangilio","Tafuta","Unda","Pakia","Kikasha","Ujumbe","Maoni","Vipendwa","Wafuasi","Hifadhi","Ghairi","Endelea","Rudi","Inayofuata","Chapisho","Hadharani","Binafsi","Arifa","Toka","Lugha ya Programu","Chagua Lugha Yako","Hifadhi Lugha"],
  "Nepali":["गृहपृष्ठ","फलो गरिएका","तपाईंका लागि","प्रोफाइल","सेटिङहरू","खोज्नुहोस्","बनाउनुहोस्","अपलोड","इनबक्स","सन्देशहरू","टिप्पणीहरू","मन परेका","फलोअरहरू","सेभ गर्नुहोस्","रद्द गर्नुहोस्","जारी राख्नुहोस्","पछाडि","अर्को","पोस्ट","सार्वजनिक","निजी","सूचनाहरू","लग आउट","एपको भाषा","आफ्नो भाषा छान्नुहोस्","भाषा सेभ गर्नुहोस्"],
  "Sinhala":["මුල් පිටුව","අනුගමනය කරනවා","ඔබ සඳහා","පැතිකඩ","සැකසුම්","සොයන්න","සාදන්න","උඩුගත කරන්න","එන ලිපි","පණිවිඩ","අදහස්","කැමැත්ත","අනුගාමිකයන්","සුරකින්න","අවලංගු කරන්න","ඉදිරියට යන්න","ආපසු","ඊළඟ","පළ කිරීම","පොදු","පෞද්ගලික","දැනුම්දීම්","ඉවත් වන්න","යෙදුමේ භාෂාව","ඔබේ භාෂාව තෝරන්න","භාෂාව සුරකින්න"],
  "Tamil":["முகப்பு","பின்தொடர்பவை","உங்களுக்காக","சுயவிவரம்","அமைப்புகள்","தேடல்","உருவாக்கு","பதிவேற்று","உள்பெட்டி","செய்திகள்","கருத்துகள்","விருப்பங்கள்","பின்தொடர்பவர்கள்","சேமி","ரத்து செய்","தொடரவும்","பின்செல்","அடுத்து","பதிவு","பொது","தனிப்பட்ட","அறிவிப்புகள்","வெளியேறு","செயலி மொழி","உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்","மொழியைச் சேமி"],
  "Telugu":["హోమ్","ఫాలో అవుతున్నవి","మీ కోసం","ప్రొఫైల్","సెట్టింగ్‌లు","వెతకండి","సృష్టించండి","అప్‌లోడ్","ఇన్‌బాక్స్","సందేశాలు","వ్యాఖ్యలు","లైక్‌లు","ఫాలోవర్లు","సేవ్ చేయండి","రద్దు చేయండి","కొనసాగించండి","వెనక్కి","తర్వాత","పోస్ట్","పబ్లిక్","ప్రైవేట్","నోటిఫికేషన్‌లు","లాగ్ అవుట్","యాప్ భాష","మీ భాషను ఎంచుకోండి","భాషను సేవ్ చేయండి"],
  "Marathi":["मुख्यपृष्ठ","फॉलो करत आहात","तुमच्यासाठी","प्रोफाइल","सेटिंग्ज","शोधा","तयार करा","अपलोड","इनबॉक्स","संदेश","टिप्पण्या","आवडी","फॉलोअर्स","जतन करा","रद्द करा","पुढे जा","मागे","पुढील","पोस्ट","सार्वजनिक","खाजगी","सूचना","लॉग आउट","अॅपची भाषा","तुमची भाषा निवडा","भाषा जतन करा"],
  "Gujarati":["હોમ","ફોલો કરી રહ્યા છો","તમારા માટે","પ્રોફાઇલ","સેટિંગ્સ","શોધો","બનાવો","અપલોડ","ઇનબોક્સ","સંદેશા","ટિપ્પણીઓ","લાઇક્સ","ફોલોઅર્સ","સાચવો","રદ કરો","ચાલુ રાખો","પાછા","આગળ","પોસ્ટ","જાહેર","ખાનગી","સૂચનાઓ","લૉગ આઉટ","એપની ભાષા","તમારી ભાષા પસંદ કરો","ભાષા સાચવો"],
  "Kannada":["ಮುಖಪುಟ","ಅನುಸರಿಸುತ್ತಿರುವವರು","ನಿಮಗಾಗಿ","ಪ್ರೊಫೈಲ್","ಸೆಟ್ಟಿಂಗ್‌ಗಳು","ಹುಡುಕಿ","ರಚಿಸಿ","ಅಪ್‌ಲೋಡ್","ಇನ್‌ಬಾಕ್ಸ್","ಸಂದೇಶಗಳು","ಕಾಮೆಂಟ್‌ಗಳು","ಇಷ್ಟಗಳು","ಅನುಯಾಯಿಗಳು","ಉಳಿಸಿ","ರದ್ದುಮಾಡಿ","ಮುಂದುವರಿಸಿ","ಹಿಂದೆ","ಮುಂದೆ","ಪೋಸ್ಟ್","ಸಾರ್ವಜನಿಕ","ಖಾಸಗಿ","ಅಧಿಸೂಚನೆಗಳು","ಲಾಗ್ ಔಟ್","ಆ್ಯಪ್ ಭಾಷೆ","ನಿಮ್ಮ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ","ಭಾಷೆಯನ್ನು ಉಳಿಸಿ"],
  "Malayalam":["ഹോം","ഫോളോ ചെയ്യുന്നത്","നിങ്ങൾക്കായി","പ്രൊഫൈൽ","ക്രമീകരണങ്ങൾ","തിരയുക","സൃഷ്ടിക്കുക","അപ്‌ലോഡ്","ഇൻബോക്സ്","സന്ദേശങ്ങൾ","അഭിപ്രായങ്ങൾ","ലൈക്കുകൾ","ഫോളോവേഴ്സ്","സേവ് ചെയ്യുക","റദ്ദാക്കുക","തുടരുക","തിരികെ","അടുത്തത്","പോസ്റ്റ്","പൊതു","സ്വകാര്യം","അറിയിപ്പുകൾ","ലോഗ് ഔട്ട്","ആപ്പിന്റെ ഭാഷ","നിങ്ങളുടെ ഭാഷ തിരഞ്ഞെടുക്കുക","ഭാഷ സേവ് ചെയ്യുക"],
  "Amharic":["መነሻ","የሚከተሉት","ለእርስዎ","መገለጫ","ቅንብሮች","ፈልግ","ፍጠር","ስቀል","ገቢ መልዕክቶች","መልዕክቶች","አስተያየቶች","የተወደዱ","ተከታዮች","አስቀምጥ","ሰርዝ","ቀጥል","ተመለስ","ቀጣይ","ልጥፍ","ይፋዊ","የግል","ማሳወቂያዎች","ውጣ","የመተግበሪያ ቋንቋ","ቋንቋዎን ይምረጡ","ቋንቋን አስቀምጥ"],
  "Hausa":["Gida","Ana bi","Domin ku","Bayani","Saituna","Bincika","Ƙirƙira","Loda","Akwatin saƙo","Saƙonni","Sharhi","Abubuwan so","Masu bi","Ajiye","Soke","Ci gaba","Komawa","Na gaba","Wallafa","Na jama'a","Na sirri","Sanarwa","Fita","Harshen manhaja","Zaɓi harshenka","Ajiye harshe"],
  "Yoruba":["Ilé","Àwọn tí o ń tẹ̀lé","Fún ẹ","Àkọọ́lẹ̀","Ètò","Wá","Ṣẹ̀dá","Gbé sókè","Àpótí ìfiranṣẹ́","Ìfiranṣẹ́","Àwọn ọ̀rọ̀ asọyé","Àwọn ìfẹ́","Àwọn ọmọlẹ́yìn","Fipamọ́","Fagilé","Tẹ̀síwájú","Padà","Tó kàn","Ìfìwéránṣẹ́","Fẹ́ gbogbo ènìyàn","Ìkọ̀kọ̀","Àwọn ìfitónilétí","Jáde","Èdè ìṣàfilọ́lẹ̀","Yan èdè rẹ","Fipamọ́ èdè"],
  "Zulu":["Ikhaya","Abalandelwayo","Okwakho","Iphrofayela","Izilungiselelo","Sesha","Dala","Layisha","Ibhokisi lokungenayo","Imilayezo","Amazwana","Okuthandwayo","Abalandeli","Londoloza","Khansela","Qhubeka","Emuva","Okulandelayo","Okuthunyelwe","Esidlangalaleni","Okuyimfihlo","Izaziso","Phuma","Ulimi lohlelo lokusebenza","Khetha ulimi lwakho","Londoloza ulimi"],
  "Chinese (Traditional)":["首頁","追蹤中","為你推薦","個人資料","設定","搜尋","建立","上傳","收件匣","訊息","留言","讚","追蹤者","儲存","取消","繼續","返回","下一步","貼文","公開","私人","通知","登出","應用程式語言","選擇你的語言","儲存語言"]
};
for (const [language, values] of Object.entries(EXTRA_CORE_TRANSLATIONS)) {
  UI_TRANSLATIONS[language] = {...(UI_TRANSLATIONS[language]||{}), ...Object.fromEntries(CORE_TRANSLATION_KEYS.map((key,index)=>[key,values[index]]))};
}
let ACTIVE_APP_LANGUAGE = "English";
const RTL_LANGUAGES = ["Urdu","Sindhi","Arabic","Persian","Pashto","Hebrew"];
function translateUI(value) {
  if (typeof value !== "string") return value;
  const dictionary = UI_TRANSLATIONS[ACTIVE_APP_LANGUAGE];
  if (!dictionary) return value;
  const trimmed = value.trim();
  const translated = dictionary[trimmed];
  if (!translated) return value;
  const start = value.indexOf(trimmed);
  return value.slice(0,start) + translated + value.slice(start+trimmed.length);
}
function Text({children, style, translate=false, ...props}) {
  const originalText=typeof children==="string"?children:null;
  const dictionaryText=translate&&originalText!==null?translateUI(originalText):null;
  const targetLangCode=TRANSLATION_TARGET_CODES[ACTIVE_APP_LANGUAGE]||null;
  const shouldAutoTranslate=!!(translate&&originalText&&dictionaryText===originalText&&targetLangCode&&ACTIVE_APP_LANGUAGE!=="English");
  const [runtimeTranslation,setRuntimeTranslation]=useState("");
  useEffect(()=>{
    let active=true;
    setRuntimeTranslation("");
    if(shouldAutoTranslate) {
      queueUITranslation(originalText,targetLangCode).then(value=>{if(active)setRuntimeTranslation(value);}).catch(()=>{});
    }
    return ()=>{active=false;};
  },[shouldAutoTranslate,originalText,targetLangCode]);
  const translatedChildren = translate ? React.Children.map(children, child =>
    typeof child === "string" ? (dictionaryText!==null?dictionaryText:(runtimeTranslation||child)) : child
  ) : children;
  const rtl = RTL_LANGUAGES.includes(ACTIVE_APP_LANGUAGE);
  const rtlStyle = rtl ? {writingDirection:"rtl"} : null;
  return <RNText {...props} style={rtlStyle ? [style,rtlStyle] : style}>{translatedChildren}</RNText>;
}
const Alert = {
  alert: (title, message, buttons, options) => RNAlert.alert(
    translateUI(title), translateUI(message),
    Array.isArray(buttons) ? buttons.map(button => ({...button,text:translateUI(button.text)})) : buttons,
    options
  )
};

// User-generated messages, comments and video descriptions are translated only
// when the viewer taps Translate. Original Firebase content is never changed.
const TRANSLATION_ACTION_LABELS = {
  "Urdu": {translate:"ترجمہ کریں", original:"اصل دکھائیں"},
  "Sindhi": {translate:"ترجمو ڪريو", original:"اصل ڏيکاريو"},
  "Arabic": {translate:"ترجمة", original:"عرض الأصل"},
  "Hindi": {translate:"अनुवाद करें", original:"मूल दिखाएँ"},
  "Bengali": {translate:"অনুবাদ করুন", original:"মূল দেখান"},
  "Punjabi": {translate:"ਅਨੁਵਾਦ ਕਰੋ", original:"ਅਸਲ ਦਿਖਾਓ"},
  "Pashto": {translate:"ژباړه", original:"اصلي وښایاست"},
  "Persian": {translate:"ترجمه", original:"نمایش متن اصلی"},
  "Turkish": {translate:"Çevir", original:"Orijinali göster"},
  "Chinese (Simplified)": {translate:"翻译", original:"显示原文"},
  "Chinese (Traditional)": {translate:"翻譯", original:"顯示原文"},
  "Japanese": {translate:"翻訳", original:"原文を表示"},
  "Korean": {translate:"번역", original:"원문 보기"},
  "French": {translate:"Traduire", original:"Afficher l’original"},
  "Spanish": {translate:"Traducir", original:"Mostrar original"},
  "Portuguese": {translate:"Traduzir", original:"Mostrar original"},
  "German": {translate:"Übersetzen", original:"Original anzeigen"},
  "Italian": {translate:"Traduci", original:"Mostra originale"},
  "Indonesian": {translate:"Terjemahkan", original:"Tampilkan asli"},
  "Russian": {translate:"Перевести", original:"Показать оригинал"},
  "English": {translate:"Translate", original:"Show original"}
};

const TRANSLATION_TARGET_CODES = {
  "English":"en", "Urdu":"ur", "Arabic":"ar", "Hindi":"hi",
  "Bengali":"bn", "Persian":"fa", "Turkish":"tr",
  "Chinese (Simplified)":"zh", "Chinese (Traditional)":"zh",
  "Japanese":"ja", "Korean":"ko", "Thai":"th", "Vietnamese":"vi",
  "Indonesian":"id", "Malay":"ms", "Filipino":"tl", "Tamil":"ta",
  "Telugu":"te", "Marathi":"mr", "Gujarati":"gu", "Kannada":"kn",
  "French":"fr", "Spanish":"es", "Portuguese":"pt", "German":"de",
  "Italian":"it", "Dutch":"nl", "Russian":"ru", "Ukrainian":"uk",
  "Polish":"pl", "Romanian":"ro", "Greek":"el", "Swedish":"sv",
  "Norwegian":"no", "Danish":"da", "Finnish":"fi", "Czech":"cs",
  "Slovak":"sk", "Hungarian":"hu", "Hebrew":"he", "Swahili":"sw"
};

const UI_TRANSLATION_CACHE = new Map();
const UI_TRANSLATION_PENDING = new Map();
let UI_TRANSLATION_QUEUE = [];
let UI_TRANSLATION_FLUSH_TIMER = null;
function queueUITranslation(text,targetLangCode) {
  const key=targetLangCode+"::"+text;
  if(UI_TRANSLATION_CACHE.has(key)) return Promise.resolve(UI_TRANSLATION_CACHE.get(key));
  if(UI_TRANSLATION_PENDING.has(key)) return UI_TRANSLATION_PENDING.get(key);
  let resolveTask,rejectTask;
  const promise=new Promise((resolve,reject)=>{resolveTask=resolve;rejectTask=reject;});
  UI_TRANSLATION_PENDING.set(key,promise);
  UI_TRANSLATION_QUEUE.push({key,text,targetLangCode,resolveTask,rejectTask});
  if(!UI_TRANSLATION_FLUSH_TIMER) UI_TRANSLATION_FLUSH_TIMER=setTimeout(flushUITranslationQueue,90);
  return promise;
}
async function flushUITranslationQueue() {
  UI_TRANSLATION_FLUSH_TIMER=null;
  const batch=UI_TRANSLATION_QUEUE.splice(0);
  const groups=new Map();
  batch.forEach(item=>{
    if(!groups.has(item.targetLangCode)) groups.set(item.targetLangCode,[]);
    groups.get(item.targetLangCode).push(item);
  });
  for(const [targetLangCode,items] of groups.entries()) {
    for(const item of items) {
      try {
        // expo-translate-text expects one plain string for input, not an array.
        const result=await onTranslateTask({input:String(item.text||""),targetLangCode,requiresWifi:false});
        const raw=result?.translatedTexts;
        const translated=typeof raw==="string"?raw:(Array.isArray(raw)?String(raw[0]||""):item.text);
        const safeTranslated=String(translated||item.text);
        UI_TRANSLATION_CACHE.set(item.key,safeTranslated);
        UI_TRANSLATION_PENDING.delete(item.key);
        item.resolveTask(safeTranslated);
      } catch(error) {
        UI_TRANSLATION_PENDING.delete(item.key);
        item.rejectTask(error);
      }
    }
  }
  if(UI_TRANSLATION_QUEUE.length&&!UI_TRANSLATION_FLUSH_TIMER) UI_TRANSLATION_FLUSH_TIMER=setTimeout(flushUITranslationQueue,90);
}

async function translateUserGeneratedText(value) {
  const input=String(value||"").trim();
  if(!input) throw new Error("There is no text to translate.");
  const targetLangCode=TRANSLATION_TARGET_CODES[ACTIVE_APP_LANGUAGE];
  if(!targetLangCode) {
    throw new Error("On-device translation is not available for "+ACTIVE_APP_LANGUAGE+" yet. Choose a supported app language in Settings.");
  }
  // Source language is intentionally omitted so ML Kit can identify it automatically.
  // Missing language models are downloaded over Wi-Fi; later translations work offline.
  const result=await onTranslateTask({input,targetLangCode,requiresWifi:false});
  const translated=typeof result?.translatedTexts==="string"?result.translatedTexts:"";
  if(!translated.trim()) throw new Error("Translation returned no text. Please try again.");
  return translated;
}

function TranslatableText({text,style,numberOfLines,onLongPress}) {
  const [translatedText,setTranslatedText]=useState("");
  const [showTranslated,setShowTranslated]=useState(false);
  const [translating,setTranslating]=useState(false);
  async function handleTranslate() {
    if(showTranslated) {setShowTranslated(false);return;}
    if(translatedText) {setShowTranslated(true);return;}
    if(translating) return;
    setTranslating(true);
    try {
      const translated=await translateUserGeneratedText(text);
      setTranslatedText(translated);
      setShowTranslated(true);
    } catch(error) {
      const message=String(error?.message||"Translation failed.");
      const modelDownloadFailed=error?.code==="MODEL_DOWNLOAD_FAILED"||message.toLowerCase().includes("model download");
      Alert.alert("Translation",modelDownloadFailed?"Connect to Wi-Fi to download the language model. After the first download, translation can work offline.":message);
    } finally {setTranslating(false);}
  }
  return (
    <View style={{alignSelf:"stretch"}}>
      <Text style={style} numberOfLines={numberOfLines} onLongPress={onLongPress}>{showTranslated?translatedText:String(text||"")}</Text>
      {!!String(text||"").trim()&&<TouchableOpacity onPress={handleTranslate} disabled={translating} activeOpacity={0.75} style={{alignSelf:"flex-start",paddingVertical:3}}>
        <Text style={{color:C.magenta,fontSize:11,fontWeight:"800"}}>{translating?"Translating...":(TRANSLATION_ACTION_LABELS[ACTIVE_APP_LANGUAGE]?.[showTranslated?"original":"translate"]||(showTranslated?"Show original":"Translate"))}</Text>
      </TouchableOpacity>}
    </View>
  );
}

// Profile/feed mein sirf asli playable video posts dikhayein.
function isRealVideoPost(post) {
  const hasVideo=!!(post && typeof post.videoUrl === "string" && /^https?:\/\//i.test(post.videoUrl));
  const hasPhotos=!!(post && Array.isArray(post.photoUrls) && post.photoUrls.some(url=>typeof url==="string"&&/^https?:\/\//i.test(url)));
  return hasVideo||hasPhotos;
}

// Profile grid thumbnail is generated from the exact uploaded video URL.
// Do not use manually selected cover images or demo/sample artwork here.
function getVideoThumbnail(post) {
  const url = post?.videoUrl || "";
  if (!/^https?:\/\//i.test(url)) {
    const photo=Array.isArray(post?.photoUrls)?post.photoUrls.find(item=>typeof item==="string"&&/^https?:\/\//i.test(item)):"";
    return photo||"";
  }
  if (!url.includes("res.cloudinary.com") || !url.includes("/video/upload/")) return "";
  return url
    .replace("/video/upload/", "/video/upload/so_0,w_480,h_720,c_fill/")
    .replace(/\.(mp4|mov|m4v|webm)(\?.*)?$/i, ".jpg");
}

// Persistent reel video cache: stream on first view while saving a local copy for later plays.
const VIDEO_FILE_CACHE_DIR = (FileSystem.cacheDirectory || "") + "genlive-reel-videos/";
const VIDEO_CACHE_DOWNLOADS = new Map();

function getVideoCacheFileUri(url) {
  const cleanUrl = String(url || "").split(/[?#]/)[0];
  const match = cleanUrl.match(/\.([a-z0-9]{2,5})$/i);
  const extension = match && ["mp4","mov","m4v","webm","avi","mkv"].includes(match[1].toLowerCase()) ? match[1].toLowerCase() : "mp4";
  return VIDEO_FILE_CACHE_DIR + getVideoCacheKey(url) + "." + extension;
}

function getVideoCacheKey(url) {
  let hash = 2166136261;
  const value = String(url || "");
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

async function getCachedReelVideo(url) {
  if (!VIDEO_FILE_CACHE_DIR || !/^https?:\/\//i.test(String(url || ""))) return "";
  const fileUri = getVideoCacheFileUri(url);
  try {
    const info = await FileSystem.getInfoAsync(fileUri);
    return info.exists && Number(info.size || 0) > 0 ? fileUri : "";
  } catch (error) {
    return "";
  }
}

async function cacheReelVideoInBackground(url) {
  if (!VIDEO_FILE_CACHE_DIR || !/^https?:\/\//i.test(String(url || ""))) return;
  const key = getVideoCacheKey(url);
  if (VIDEO_CACHE_DOWNLOADS.has(key)) return VIDEO_CACHE_DOWNLOADS.get(key);
  const task = (async () => {
    const fileUri = getVideoCacheFileUri(url);
    try {
      await FileSystem.makeDirectoryAsync(VIDEO_FILE_CACHE_DIR, { intermediates: true });
      const existing = await FileSystem.getInfoAsync(fileUri);
      if (existing.exists && Number(existing.size || 0) > 0) return fileUri;
      const result = await FileSystem.downloadAsync(url, fileUri);
      if (result.status < 200 || result.status >= 300) {
        await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
        return "";
      }
      // Keep downloaded videos until the user explicitly clears app cache in Data & Storage.
      return fileUri;
    } catch (error) {
      console.log("REEL VIDEO CACHE:", error?.message || error);
      return "";
    }
  })();
  VIDEO_CACHE_DOWNLOADS.set(key, task);
  try { return await task; }
  finally { VIDEO_CACHE_DOWNLOADS.delete(key); }
}

function Button({ title, onPress, secondary, disabled, style }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      style={[styles.button, secondary && styles.secondaryButton, disabled && {opacity:0.5}, style]}
    >
      <Text translate style={styles.buttonText}>{translateUI(title)}</Text>
    </TouchableOpacity>
  );
}

function NavItem({ icon, label, active, onPress }) {
  const iconColor = active ? "#8effd2" : "#f2eef1";
  return (
    <TouchableOpacity style={[styles.navItem,active&&styles.navItemActive]} onPress={onPress} activeOpacity={0.82}>
      {active&&<View pointerEvents="none" style={styles.navActiveGlow}/>}
      {icon === "create" ? (
        <View style={styles.createNavIcon}>
          <View style={styles.createNavBlue}/>
          <View style={styles.createNavPink}/>
          <View style={styles.createNavWhite}><Text style={styles.createNavPlus} translate>+</Text></View>
        </View>
      ) : icon === "home" ? (
        <Ionicons name="home-outline" size={27} color={iconColor}/>
      ) : icon === "search" ? (
        <Ionicons name="search-outline" size={28} color={iconColor}/>
      ) : icon === "inbox" ? (
        <View style={[styles.navInboxIcon,{borderColor:iconColor}]}><View style={[styles.navInboxFlap,{borderColor:iconColor}]}/></View>
      ) : (
        <View style={styles.navProfileIcon}>
          <View style={[styles.navProfileHead,{borderColor:iconColor}]}/>
          <View style={[styles.navProfileShoulders,{borderColor:iconColor}]}/>
        </View>
      )}
      <Text style={[styles.navLabel,{color:active?"#a1ffdc":"#e4dfe5"}]}>{translateUI(label)}</Text>
    </TouchableOpacity>
  );
}

function SpinningDisc({ avatarUrl, isPlaying=true }) {
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if(!isPlaying) {
      spin.stopAnimation();
      spin.setValue(0);
      return;
    }
    const animation = Animated.loop(
      Animated.timing(spin,{
        toValue:1,duration:5000,useNativeDriver:true
      })
    );
    animation.start();
    return () => animation.stop();
  },[spin,isPlaying]);

  const rotate = spin.interpolate({
    inputRange:[0,1],
    outputRange:["0deg","360deg"]
  });

  return (
    <Animated.View style={[styles.disc,{transform:[{rotate}]}]}>
      <View style={styles.discCenter}>
        {avatarUrl ? (
          <Image source={{uri:avatarUrl}} style={styles.discAvatar}/>
        ) : (
          <Text translate>👑</Text>
        )}
      </View>
    </Animated.View>
  );
}

// REEL CARD
function ReelCard({
  reel,height,liked,saved,following,isActive,autoplayEnabled=true,guestMode=false,showViews=true,likeCount,commentCount=0,saveCount=0,shareCount=0,repostCount=0,reposted=false,
  onLike,onDoubleLike,onSave,onFollow,onComment,onCommentLongPress,onQuickReaction,onShare,onRepost,onSound,onOpenProfile,onOpenVideo,isOwner,onDelete
}) {
  const lastTapRef = useRef(0);
  const touchStartRef = useRef(null);
  const guestTapTimerRef = useRef(null);
  const heartScale = useRef(new Animated.Value(0.35)).current;
  const heartOpacity = useRef(new Animated.Value(0)).current;
  const activityY = useRef(new Animated.Value(0)).current;
  const activityOpacity = useRef(new Animated.Value(0)).current;
  const [activityLabel,setActivityLabel] = useState("");
  const activityTimerRef = useRef(null);
  const [showReactionPicker,setShowReactionPicker] = useState(false);
  function showFloatingActivity(label) {
    setActivityLabel(label);
    activityY.stopAnimation();
    activityOpacity.stopAnimation();
    activityY.setValue(0);
    activityOpacity.setValue(1);
    Animated.parallel([
      Animated.timing(activityY,{toValue:-108,duration:1650,useNativeDriver:true}),
      Animated.sequence([
        Animated.timing(activityOpacity,{toValue:0.92,duration:180,useNativeDriver:true}),
        Animated.delay(780),
        Animated.timing(activityOpacity,{toValue:0,duration:690,useNativeDriver:true})
      ])
    ]).start();
  }
  const [cachedVideoUri,setCachedVideoUri] = useState("");
  useEffect(() => {
    let cancelled = false;
    setCachedVideoUri("");
    if (!reel.videoUrl || !isActive || guestMode) return () => { cancelled = true; };
    getCachedReelVideo(reel.videoUrl).then(uri => {
      if (!cancelled && uri) setCachedVideoUri(uri);
    });
    return () => { cancelled = true; };
  }, [reel.videoUrl,isActive,guestMode]);

  const [captionTime,setCaptionTime] = useState(0);
  const [viewerSubtitleSegments,setViewerSubtitleSegments] = useState([]);
  const [subtitleTranslationLanguage,setSubtitleTranslationLanguage] = useState("");
  const [subtitleTranslationError,setSubtitleTranslationError] = useState(false);
  const viewerLanguage=ACTIVE_APP_LANGUAGE||"English";
  const originalSubtitleSegments=Array.isArray(reel.originalSubtitles)?reel.originalSubtitles:(Array.isArray(reel.subtitles)?reel.subtitles:[]);
  useEffect(()=>{
    let cancelled=false;
    if(!isActive || !reel.aiSubtitlesEnabled || reel.aiSubtitleStatus!=="ready" || !originalSubtitleSegments.length) return ()=>{cancelled=true;};
    setSubtitleTranslationError(false);
    if(reel.aiSubtitleDetectedLanguage && String(reel.aiSubtitleDetectedLanguage).toLowerCase()===viewerLanguage.toLowerCase()) {
      setViewerSubtitleSegments(originalSubtitleSegments);
      setSubtitleTranslationLanguage(viewerLanguage);
      return ()=>{cancelled=true;};
    }
    if(subtitleTranslationLanguage===viewerLanguage && viewerSubtitleSegments.length) return ()=>{cancelled=true;};
    getViewerSubtitleSegments(reel.id||reel.videoUrl,originalSubtitleSegments,viewerLanguage)
      .then(result=>{if(!cancelled){setViewerSubtitleSegments(result);setSubtitleTranslationLanguage(viewerLanguage);}})
      .catch(error=>{console.log("VIEWER SUBTITLE TRANSLATION:",error?.message||error);if(!cancelled){setViewerSubtitleSegments(originalSubtitleSegments);setSubtitleTranslationLanguage(viewerLanguage);setSubtitleTranslationError(true);}});
    return ()=>{cancelled=true;};
  },[isActive,reel.id,reel.videoUrl,reel.aiSubtitlesEnabled,reel.aiSubtitleStatus,reel.aiSubtitleDetectedLanguage,viewerLanguage,originalSubtitleSegments.length]);
  const translatedSubtitleReady=subtitleTranslationLanguage===viewerLanguage&&viewerSubtitleSegments.length>0;
  const subtitleSegments=translatedSubtitleReady?viewerSubtitleSegments:originalSubtitleSegments;
  const activeSubtitle = reel.aiSubtitlesEnabled && reel.aiSubtitleStatus === "ready"
    ? subtitleSegments.find(segment => captionTime >= Number(segment.start || 0) && captionTime < Number(segment.end || 0))
    : null;

  function handleVideoTouchStart(event) {
    const {pageX,pageY} = event.nativeEvent;
    touchStartRef.current = {x:pageX,y:pageY};
  }

  function handleVideoTouchEnd(event) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const {pageX,pageY} = event.nativeEvent;
    if (Math.abs(pageX-start.x)>22 || Math.abs(pageY-start.y)>22) return;

    const now = Date.now();
    if (now-lastTapRef.current < 320) {
      lastTapRef.current = 0;
      if(guestTapTimerRef.current) { clearTimeout(guestTapTimerRef.current); guestTapTimerRef.current=null; }
      if(!guestMode) { onDoubleLike?.(); showFloatingActivity("@"+(reel.creator||"Creator")+"  ♥ Liked"); }
      heartScale.setValue(0.35);
      heartOpacity.setValue(1);
      Animated.sequence([
        Animated.spring(heartScale,{toValue:1.2,useNativeDriver:true,friction:4}),
        Animated.parallel([
          Animated.timing(heartOpacity,{toValue:0,duration:420,useNativeDriver:true}),
          Animated.timing(heartScale,{toValue:0.9,duration:420,useNativeDriver:true})
        ])
      ]).start();
    } else {
      lastTapRef.current = now;
      if(guestMode && reel.videoUrl) {
        if(guestTapTimerRef.current) clearTimeout(guestTapTimerRef.current);
        guestTapTimerRef.current=setTimeout(()=>{guestTapTimerRef.current=null;onOpenVideo?.();},340);
      }
    }
  }

  return (
    <View collapsable={false} style={[styles.reelPage,{height,backgroundColor:reel.background||"#21172d"}]}>
      {reel.videoUrl && (reel.aiGenerated===true || reel.aiContentLabel==="AI Generated") && (
        <View pointerEvents="none" style={{position:"absolute",top:reel.creatorDna?.signatureEnabled===true?88:54,left:14,zIndex:12,paddingHorizontal:10,paddingVertical:6,borderRadius:12,backgroundColor:"rgba(12,12,22,0.84)",borderWidth:1,borderColor:"#e7b94b"}}>
          <Text style={{color:"#e7b94b",fontSize:10,fontWeight:"900",letterSpacing:0.4}}>AI GENERATED</Text>
        </View>
      )}

      {reel.videoUrl && reel.creatorDna?.signatureEnabled === true && reel.creatorDna?.showDnaBadge !== false && (
        <View pointerEvents="none" style={{position:"absolute",top:54,left:14,zIndex:12,flexDirection:"row",alignItems:"center",paddingHorizontal:9,paddingVertical:6,borderRadius:14,backgroundColor:"rgba(12,12,22,0.78)",borderWidth:1,borderColor:reel.creatorDna?.signaturePalette==="Solar Crown"?"#e7b94b":"#ff4fc8"}}>
          <Text style={{color:reel.creatorDna?.signaturePalette==="Solar Crown"?"#e7b94b":"#ff4fc8",fontSize:9,fontWeight:"900",letterSpacing:0.5}}>✦ DNA</Text>
          <Text style={{color:"#fff",fontSize:8,marginLeft:6}}>{String(reel.creatorDna?.creatorDnaId||"GEN VIDEO LIVE").slice(0,18)}</Text>
        </View>
      )}

      {reel.videoUrl ? (
        <Video
          source={{uri:cachedVideoUri||reel.videoUrl}}
          onLoad={() => { if (!cachedVideoUri) cacheReelVideoInBackground(reel.videoUrl); }}
          style={styles.reelVideo}
          resizeMode={ResizeMode.CONTAIN}
          shouldPlay={!!isActive&&autoplayEnabled}
          isMuted={!isActive||!autoplayEnabled}
          volume={isActive&&autoplayEnabled?1:0}
          isLooping
          useNativeControls={false}
          onPlaybackStatusUpdate={status=>{if(status?.isLoaded&&Number.isFinite(status.positionMillis))setCaptionTime(status.positionMillis/1000);}}
        />
      ) : reel.photoUrls?.length ? (
        <Image source={{uri:reel.photoUrls[0]}} style={styles.reelVideo} resizeMode="contain"/>
      ) : (
        <View style={styles.reelCenter}>
          <Text style={styles.reelEmoji}>{reel.emoji||"🎬"}</Text>
          <Text style={styles.demoLabel} translate>Sample Reel</Text>
        </View>
      )}

      <View
        style={styles.doubleTapArea}
        onTouchStart={handleVideoTouchStart}
        onTouchEnd={handleVideoTouchEnd}
      />
      <Animated.Text
        pointerEvents="none"
        style={[
          styles.doubleTapHeart,
          {opacity:heartOpacity,transform:[{scale:heartScale}]}
        ]}
      >
        ❤️
      </Animated.Text>
      {!!activityLabel&&(
        <Animated.View pointerEvents="none" style={{position:"absolute",left:18,bottom:112,zIndex:30,opacity:activityOpacity,transform:[{translateY:activityY}],maxWidth:"72%"}}>
          <View style={{backgroundColor:"rgba(18,12,28,0.78)",borderWidth:1,borderColor:"#ff4fc8",borderRadius:18,paddingHorizontal:12,paddingVertical:7,shadowColor:"#ff4fc8",shadowOpacity:0.8,shadowRadius:10,elevation:7}}>
            <Text numberOfLines={2} style={{color:"#fff",fontSize:12,fontWeight:"900",textShadowColor:"#ff4fc8",textShadowRadius:7}}>{activityLabel}</Text>
          </View>
        </Animated.View>
      )}

      {showViews&&(
        <View style={styles.reelViewBadge}>
          <Text style={styles.reelViewText}>◉ {Object.keys(reel.viewsByUser||{}).length}</Text>
        </View>
      )}

      {reel.videoUrl && reel.aiSubtitlesEnabled && reel.aiSubtitleStatus === "ready" && !!activeSubtitle?.text && (
        <View pointerEvents="none" style={{position:"absolute",left:16,right:88,bottom:146,zIndex:8,alignItems:"center"}}>
          <View style={{maxWidth:"100%",backgroundColor:"rgba(0,0,0,0.72)",paddingHorizontal:13,paddingVertical:7,borderRadius:7}}>
            <Text style={{color:"#fff",fontSize:18,fontWeight:"800",textAlign:/[\u0600-\u06FF]/.test(activeSubtitle.text)?"right":"center",writingDirection:/[\u0600-\u06FF]/.test(activeSubtitle.text)?"rtl":"ltr",lineHeight:26}}>{activeSubtitle.text}</Text>
          </View>
        </View>
      )}

      <View style={styles.reelBottom}>
        {!!reel.repostedByUsername&&<Text style={styles.repostAttribution}>↻ Reposted by @{reel.repostedByUsername}</Text>}
        <TouchableOpacity onPress={()=>onOpenProfile?.(reel.ownerId)} disabled={!reel.ownerId}><Text style={styles.creatorName}>@{reel.creator||"Creator"}</Text></TouchableOpacity>
        {!!reel.caption&&<Text style={styles.caption}>{reel.caption}</Text>}
        <TouchableOpacity style={styles.audioLine} onPress={onSound} activeOpacity={0.85}>
          <Text style={styles.musicNote} translate>♫</Text>
          <Text style={styles.music} numberOfLines={1}>
            {reel.music&&reel.music!=="Original Sound"?reel.music:`Original Sound · ${reel.soundCreator||reel.creator||"Creator"}`}
          </Text>
          <Text style={styles.audioArrow} translate>›</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.actionStack}>
        <View style={styles.creatorFollow}>
          <TouchableOpacity style={styles.creatorAvatarRing} onPress={()=>onOpenProfile?.(reel.ownerId)} disabled={!reel.ownerId}>
            {reel.avatarUrl ? (
              <Image source={{uri:reel.avatarUrl}} style={styles.creatorAvatarImage}/>
            ) : (
              <View style={styles.creatorAvatarFallback}>
                <Text style={styles.avatarEmoji} translate>👤</Text>
              </View>
            )}
          </TouchableOpacity>
          {!isOwner&&(
            <TouchableOpacity
              style={[styles.followPlus,following&&styles.followedButton]}
              onPress={onFollow}
            >
              <Text style={styles.followPlusText}>{following?"✓":"+"}</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity accessibilityRole="button" accessibilityLabel={liked?"Unlike video":"Like video"} style={styles.actionButton} onPress={()=>{onLike?.();if(!liked)showFloatingActivity("@"+(reel.creator||"Creator")+"  ♥ Like");}}>
          <Ionicons name={liked?"heart":"heart-outline"} size={31} color={liked?C.pink:C.white}/>
          <Text style={styles.actionCount}>
            {Number(likeCount??(Number(reel.likes||0)+(liked?1:0))).toLocaleString()}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionButton}
          onPress={()=>{setShowReactionPicker(false);showFloatingActivity("@"+(reel.creator||"Creator")+"  💬 Comments");onComment?.();}}
          onLongPress={()=>setShowReactionPicker(true)}
          delayLongPress={450}
        >
          <Text style={styles.actionIcon} translate>💬</Text>
          <Text style={styles.actionCount}>{Number(commentCount||0).toLocaleString()}</Text>
        </TouchableOpacity>
        {showReactionPicker&&(
          <>
            <TouchableOpacity style={styles.reactionDismissArea} activeOpacity={1} onPress={()=>setShowReactionPicker(false)}/>
            <View style={styles.quickReactionPicker}>
              {["🥰","😁","😂","😮"].map(emoji=>(
                <TouchableOpacity key={emoji} style={styles.quickReactionButton} onPress={()=>{setShowReactionPicker(false);onQuickReaction?.(emoji);}}>
                  <Text style={styles.quickReactionEmoji}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        <TouchableOpacity style={styles.actionButton} onPress={onSave}>
          <View style={[styles.bookmarkIcon,{borderColor:saved?C.gold:C.white}]}>
            <View style={[styles.bookmarkCutLeft,{backgroundColor:saved?C.gold:C.white}]}/>
            <View style={[styles.bookmarkCutRight,{backgroundColor:saved?C.gold:C.white}]}/>
          </View>
          <Text style={styles.actionCount}>{Number(saveCount||0).toLocaleString()}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionButton} onPress={onShare}>
          <Text style={styles.actionIcon} translate>↗️</Text>
          <Text style={styles.actionCount}>{Number(shareCount||0).toLocaleString()}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionButton} onPress={onRepost}>
          <Text style={[styles.actionIcon,{color:reposted?C.magenta:C.white}]} translate>🔁</Text>
          <Text style={styles.actionCount}>{Number(repostCount||0).toLocaleString()}</Text>
        </TouchableOpacity>
        {isOwner&&(
          <TouchableOpacity style={styles.postMoreButton} onPress={onDelete} accessibilityRole="button" accessibilityLabel="Delete your post">
            <Text style={styles.postMoreText} translate>•••</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.audioDiscButton} onPress={onSound} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Open sound details">
          <SpinningDisc avatarUrl={reel.soundAvatarUrl||reel.avatarUrl} isPlaying={!!isActive}/>
        </TouchableOpacity>
      </View>
    </View>
  );
}


function VoiceMessagePlayer({ uri, durationMs=0 }) {
  const soundRef = useRef(null);
  const [playing,setPlaying] = useState(false);
  const [position,setPosition] = useState(0);
  const [duration,setDuration] = useState(Number(durationMs)||0);
  useEffect(()=>{
    let active=true;
    let sound=null;
    (async()=>{
      try{
        const result=await Audio.Sound.createAsync({uri},{shouldPlay:false},status=>{
          if(!active||!status.isLoaded)return;
          setPlaying(!!status.isPlaying);
          setPosition(status.positionMillis||0);
          if(status.durationMillis)setDuration(status.durationMillis);
          if(status.didJustFinish){setPlaying(false);setPosition(0);}
        });
        sound=result.sound;
        soundRef.current=sound;
      }catch(error){console.log("VOICE MESSAGE LOAD:",error?.message||error);}
    })();
    return ()=>{active=false;if(sound){sound.setOnPlaybackStatusUpdate(null);sound.unloadAsync().catch(()=>{});}soundRef.current=null;};
  },[uri]);
  const toggle=async()=>{
    try{
      if(!soundRef.current)throw new Error("Voice note load nahi hui.");
      const status=await soundRef.current.getStatusAsync();
      if(!status.isLoaded)throw new Error("Voice note abhi load ho rahi hai.");
      if(status.isPlaying){
        await soundRef.current.pauseAsync();
      }else{
        const finished=!!status.didJustFinish ||
          (Number(status.durationMillis)>0 && Number(status.positionMillis)>=Number(status.durationMillis)-250);
        if(finished)await soundRef.current.setPositionAsync(0);
        await soundRef.current.playAsync();
      }
    }catch(error){RNAlert.alert("Voice message",error?.message||"Audio play nahi hui.");}
  };
  const format=ms=>{const s=Math.floor((Number(ms)||0)/1000);return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");};
  const bars=[9,16,12,22,14,27,18,11,24,16,29,13,20,10,25,17,12,23,15,28,11,19,14,24];
  return <View style={{minWidth:205,flexDirection:"row",alignItems:"center",gap:10,paddingVertical:7}}>
    <TouchableOpacity onPress={toggle} style={{width:42,height:42,borderRadius:21,backgroundColor:"#ff4fc8",alignItems:"center",justifyContent:"center"}}>
      <Ionicons name={playing?"pause":"play"} size={22} color="#fff"/>
    </TouchableOpacity>
    <View style={{flex:1}}>
      <View style={{height:31,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:2}}>
        {bars.map((height,index)=><View key={index} style={{width:3,height, minHeight:5,borderRadius:3,backgroundColor:duration&&position/duration*bars.length>index?"#ff4fc8":"#a98cae"}}/>)}
      </View>
      <RNText style={{color:"#ddd",fontSize:11,marginTop:3}}>{format(position||durationMs)} / {format(duration||durationMs)}</RNText>
    </View>
    <Ionicons name="mic" size={19} color="#ff4fc8"/>
  </View>;
}

function AuthIntroAnimation() {
  const fade=useRef(new Animated.Value(1)).current;
  const scale=useRef(new Animated.Value(0.35)).current;
  const spin=useRef(new Animated.Value(0)).current;
  const [visible,setVisible]=useState(true);
  useEffect(()=>{
    Animated.parallel([
      Animated.sequence([
        Animated.timing(scale,{toValue:1.12,duration:850,useNativeDriver:true}),
        Animated.spring(scale,{toValue:1,damping:8,stiffness:115,useNativeDriver:true})
      ]),
      Animated.timing(spin,{toValue:1,duration:1450,useNativeDriver:true})
    ]).start();
    const timer=setTimeout(()=>{
      Animated.timing(fade,{toValue:0,duration:650,useNativeDriver:true}).start(()=>setVisible(false));
    },1900);
    return ()=>clearTimeout(timer);
  },[fade,scale,spin]);
  if(!visible) return null;
  const rotate=spin.interpolate({inputRange:[0,1],outputRange:["-35deg","325deg"]});
  return (
    <Animated.View pointerEvents="none" style={{position:"absolute",left:0,right:0,top:0,bottom:0,backgroundColor:"#3734d0",alignItems:"center",justifyContent:"center",zIndex:1000,elevation:1000,opacity:fade}}>
      <Animated.View style={{width:92,height:92,alignItems:"center",justifyContent:"center",transform:[{scale},{rotate}]}}>
        <View style={{position:"absolute",width:88,height:88,borderRadius:28,borderWidth:3,borderColor:"#ffffffa8"}}/>
        <Animated.View style={{width:66,height:66,borderRadius:33,borderWidth:4,borderColor:"#ffffff",borderTopColor:"#ff8fc9",borderRightColor:"#9ddcff",backgroundColor:"#ffffff18",transform:[{rotate}]}}/>
      </Animated.View>
      <Text style={{color:"#fff",fontSize:19,fontWeight:"900",letterSpacing:1.1,marginTop:20}}>GEN VIDEO LIVE</Text>
      <Text style={{color:"#e7dcff",fontSize:9,fontWeight:"800",letterSpacing:2,marginTop:6}}>WATCH • CREATE • CONNECT</Text>
      <View style={{width:42,height:3,borderRadius:3,backgroundColor:"#ffffff55",marginTop:24,overflow:"hidden"}}>
        <Animated.View style={{height:3,width:24,backgroundColor:"#fff",borderRadius:3,transform:[{translateX:spin.interpolate({inputRange:[0,1],outputRange:[-24,42]})}]}}/>
      </View>
    </Animated.View>
  );
}

function AppContent() {
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [signupUsername,setSignupUsername] = useState("");
  const [signupFullName,setSignupFullName] = useState("");
  const [signupPasswordVisible,setSignupPasswordVisible] = useState(false);
  const [signupConfirmPassword,setSignupConfirmPassword] = useState("");
  const [pendingProviderUser,setPendingProviderUser] = useState(null);
  const [pendingFacebookCredential,setPendingFacebookCredential] = useState(null);
  const [pendingFacebookEmail,setPendingFacebookEmail] = useState("");
  const [providerUsername,setProviderUsername] = useState("");
  const [isSignup,setIsSignup] = useState(false);
  const [authPage,setAuthPage] = useState("login");
  const authWaveMotion = useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    if(user || !["login","signup"].includes(authPage)) return;
    const waveLoop=Animated.loop(Animated.sequence([
      Animated.timing(authWaveMotion,{toValue:1,duration:4200,useNativeDriver:true}),
      Animated.timing(authWaveMotion,{toValue:0,duration:4200,useNativeDriver:true})
    ]));
    waveLoop.start();
    return ()=>waveLoop.stop();
  },[authPage,user,authWaveMotion]);
  const [recoveryEmail,setRecoveryEmail] = useState("");
  const [recoveryCode,setRecoveryCode] = useState("");
  const [recoveryPassword,setRecoveryPassword] = useState("");
  const [recoveryConfirmPassword,setRecoveryConfirmPassword] = useState("");
  const [recoveryStep,setRecoveryStep] = useState("email");
  const [loading,setLoading] = useState(false);
  const [user,setUser] = useState(null);
  const [guestMode,setGuestMode] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const registerDeviceNotifications = async () => {
      if (!user?.id || !user?.token || Platform.OS !== "android") return;
      try {
        await Notifications.setNotificationChannelAsync("messages", {
          name: "Messages",
          importance: Notifications.AndroidImportance.HIGH,
          sound: "default",
          vibrationPattern: [0, 180, 100, 180],
          lightColor: "#ff315f"
        });
        await Notifications.setNotificationChannelAsync("calls", {
          name: "Incoming calls",
          importance: Notifications.AndroidImportance.MAX,
          sound: "default",
          vibrationPattern: [0, 500, 250, 500, 250, 500],
          lightColor: "#ff315f",
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC
        });
        let permission = await Notifications.getPermissionsAsync();
        if (permission.status !== "granted") permission = await Notifications.requestPermissionsAsync();
        if (permission.status !== "granted") {
          if (!cancelled) Alert.alert("Push notification setup", "Android notification permission allow nahi hui. Phone Settings mein Gen Video Live ki Notifications ON karein.");
          return;
        }
        const deviceTokenResult = await Notifications.getDevicePushTokenAsync();
        const deviceToken = deviceTokenResult?.data;
        if (cancelled) return;
        if (!deviceToken) throw new Error("Android FCM device token generate nahi hua. Firebase Android configuration aur FCM setup check karna hoga.");
        const safeTokenKey = String(deviceToken).replace(/[.#$\\/\\[\\]]/g, "_");
        const payload = {
          token: String(deviceToken),
          platform: "android",
          updatedAt: Date.now(),
          app: "gen-video-live"
        };
        const response = await fetch(`${DATABASE_URL}/deviceTokens/${encodeURIComponent(user.id)}/${encodeURIComponent(safeTokenKey)}.json?auth=${encodeURIComponent(user.token)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (!response.ok) {
          const detail = await response.text();
          throw new Error("Device token save failed: " + detail);
        }
      } catch (error) {
        const detail = String(error?.message || error || "Unknown error").slice(0, 900);
        console.log("PUSH TOKEN REGISTRATION ERROR:", detail);
        if (!cancelled) {
          Alert.alert(
            "Push notification setup failed",
            detail + "\n\nIs error ka screenshot bhej dein. Is se pata chalega FCM token ya Firebase database save mein se kahan masla hai."
          );
        }
      }
    };
    registerDeviceNotifications();
    return () => { cancelled = true; };
  }, [user?.id, user?.token]);
  const [sessionLoading,setSessionLoading] = useState(true);

  useEffect(()=>{
    let active=true;
    AsyncStorage.getItem("genVideoLive.appearanceTheme.v1").then(value=>{
      if(active&&value!==null){const index=Number(value);if(Number.isInteger(index)&&index>=0&&index<APPEARANCE_THEMES.length){applyAppearancePalette(index);setAppearanceTheme(index);}}
    }).catch(()=>{});
    return ()=>{active=false;};
  },[]);

  useEffect(()=>{
    let active=true;
    (async()=>{
      try{
        const saved=await AsyncStorage.getItem("genVideoLive.dataStorage.v1");
        if(saved&&active){const prefs=JSON.parse(saved);setDataSaver(!!prefs.dataSaver);setAutoPlayVideos(prefs.autoPlayVideos!==false);}
      }catch(e){}
      try{if(active)setCacheBytes(await measureCacheBytes(FileSystem.cacheDirectory));}catch(e){}
    })();
    return ()=>{active=false;};
  },[]);
  const [username,setUsername] = useState("");
  const [appLanguage,setAppLanguage] = useState("auto");
  const [languageSetupDone,setLanguageSetupDone] = useState(false);
  const [languageReady,setLanguageReady] = useState(false);
  const [languagePickerVisible,setLanguagePickerVisible] = useState(false);
  const [languageDraft,setLanguageDraft] = useState("auto");
  const [appearanceTheme,setAppearanceTheme] = useState(0);
  const [privacySettings,setPrivacySettings] = useState({messages:"Everyone",comments:"Everyone",tagMe:"Everyone",activeStatus:true});
  const [privacySaving,setPrivacySaving] = useState(false);
  const [currentPassword,setCurrentPassword] = useState("");
  const [newPassword,setNewPassword] = useState("");
  const [confirmNewPassword,setConfirmNewPassword] = useState("");
  const [passwordChanging,setPasswordChanging] = useState(false);
  const [blockedUsers,setBlockedUsers] = useState([]);
  const [blockedByUsers,setBlockedByUsers] = useState({});
  const [blockedUsersLoading,setBlockedUsersLoading] = useState(false);
  const [blockingUser,setBlockingUser] = useState(false);
  const [dataSaver,setDataSaver] = useState(false);
  const [autoPlayVideos,setAutoPlayVideos] = useState(true);
  const [cacheBytes,setCacheBytes] = useState(0);
  const [cacheClearing,setCacheClearing] = useState(false);
  const [bio,setBio] = useState("Welcome to my Gen Video Live profile! 👑");
  const [location,setLocation] = useState("");
  const [profileImage,setProfileImage] = useState("");
  const [coverImage,setCoverImage] = useState("");
  const [coverVideoUrl,setCoverVideoUrl] = useState("");
  const [editUsername,setEditUsername] = useState("");
  const [usernameLastChangedAt,setUsernameLastChangedAt] = useState(0);
  const [editBio,setEditBio] = useState("");
  const [editLocation,setEditLocation] = useState("");
  const [editProfileImage,setEditProfileImage] = useState("");
  const [editCoverImage,setEditCoverImage] = useState("");
  const [editCoverVideoUrl,setEditCoverVideoUrl] = useState("");
  const [youtubeLink,setYoutubeLink] = useState("");
  const [editYoutubeLink,setEditYoutubeLink] = useState("");
  const [editProfileLinks,setEditProfileLinks] = useState([]);
  const [userProfiles,setUserProfiles] = useState({});
  const [selectedProfileId,setSelectedProfileId] = useState(null);
  const [selectedProfileData,setSelectedProfileData] = useState(null);
  const [selectedProfileFollowerCount,setSelectedProfileFollowerCount] = useState(0);
  const [messageDraft,setMessageDraft] = useState("");
  const [inboxMediaDraft,setInboxMediaDraft] = useState(null);
  const [inboxMediaBusy,setInboxMediaBusy] = useState(false);
  const [chatInputFocused,setChatInputFocused] = useState(false);
  const messageScrollRef = useRef(null);
  const [messageSendingText,setMessageSendingText] = useState(false);
  const [voiceRecording,setVoiceRecording] = useState(false);
  const [callState,setCallState] = useState("idle");
  const [callInfo,setCallInfo] = useState(null);
  const [callMuted,setCallMuted] = useState(false);
  const [callCameraOn,setCallCameraOn] = useState(true);
  const [callSpeakerOn,setCallSpeakerOn] = useState(false);
  const [callFrontCamera,setCallFrontCamera] = useState(true);
  const [callRemoteStream,setCallRemoteStream] = useState("");
  const [callChatMessages,setCallChatMessages] = useState([]);
  const [callChatDraft,setCallChatDraft] = useState("");
  const [callChatVisible,setCallChatVisible] = useState(false);
  const voiceRecordingRef = useRef(null);
  const activeCallRef = useRef(null);
  const joinedCallRef = useRef("");
  const zegoEngineRef = useRef(null);
  const localCallViewRef = useRef(null);
  const remoteCallViewRef = useRef(null);
  const handledIncomingCallRef = useRef("");
  const callPollBusyRef = useRef(false);

  const [adminSupportThreads,setAdminSupportThreads] = useState([]);
  const [adminPanelReload,setAdminPanelReload] = useState(0);
  const [adminSupportLoading,setAdminSupportLoading] = useState(false);
  const [adminSupportError,setAdminSupportError] = useState("");
  const [adminSupportReplies,setAdminSupportReplies] = useState({});
  const [adminSupportSending,setAdminSupportSending] = useState({});
  const [aiCallConfig,setAiCallConfig] = useState(null);
  const [aiCallHistory,setAiCallHistory] = useState([]);
  const [aiCallChannel,setAiCallChannel] = useState("in_app");
  const [aiCallPhone,setAiCallPhone] = useState("");
  const [aiCallPhoneConsent,setAiCallPhoneConsent] = useState(false);
  const [aiCallLoading,setAiCallLoading] = useState(false);
  const [aiCallRequesting,setAiCallRequesting] = useState(false);
  const [aiCallError,setAiCallError] = useState("");
  const [page,setPage] = useState("Home");

  const pageHistoryRef = useRef([]);
  const currentPageRef = useRef("Home");
  const lastHomeBackPressRef = useRef(0);
  useEffect(()=>{
    if(currentPageRef.current!==page){
      if(page==="Home") pageHistoryRef.current=[];
      else pageHistoryRef.current.push(currentPageRef.current);
      currentPageRef.current=page;
    }
  },[page]);
  useEffect(()=>{
    if(Platform.OS!=="android") return;
    const subscription=BackHandler.addEventListener("hardwareBackPress",()=>{
      if(page!=="Home"){
        if(page==="Profile" || page==="UserProfile" || page==="MyProfile"){
          pageHistoryRef.current=[];
          setPage("Home");
        } else {
          const previous=pageHistoryRef.current.pop();
          setPage(previous && previous!=="Home" ? previous : "Home");
        }
        return true;
      }
      if(!user && !guestMode) return true;
      const now=Date.now();
      if(now-lastHomeBackPressRef.current<2000){
        lastHomeBackPressRef.current=0;
        RNAlert.alert(
          "Exit Gen Video Live?",
          "Kya aap app band karna chahte hain?",
          [
            {text:"Cancel",style:"cancel"},
            {text:"Exit",style:"destructive",onPress:()=>BackHandler.exitApp()}
          ],
          {cancelable:true}
        );
      } else {
        lastHomeBackPressRef.current=now;
        ToastAndroid.show("Exit ke liye Back dobara dabayein",ToastAndroid.SHORT);
      }
      return true;
    });
    return ()=>subscription.remove();
  },[page,user,guestMode]);

  const [pendingSharedVideoId,setPendingSharedVideoId] = useState("");
  const [pendingSharedProfileId,setPendingSharedProfileId] = useState("");
  const [liveReturnPage,setLiveReturnPage] = useState("Home");
  const [musicLibraryReturnPage,setMusicLibraryReturnPage] = useState("Create");
  const [feedTab,setFeedTab] = useState("For You");
  const [watchHistory,setWatchHistory] = useState([]);
  const [watchHistoryMenuVisible,setWatchHistoryMenuVisible] = useState(false);
  const [watchHistoryLoaded,setWatchHistoryLoaded] = useState(false);

  useEffect(()=>{
    let active=true;
    setWatchHistoryLoaded(false);
    setWatchHistory([]);
    if(!user?.id) return ()=>{active=false;};
    const key=`genVideoLive.watchHistory.v1.${user.id}`;
    AsyncStorage.getItem(key).then(raw=>{
      if(!active) return;
      let items=[];
      try {
        const parsed=raw?JSON.parse(raw):[];
        if(Array.isArray(parsed)) items=parsed.filter(item=>item&&item.id&&item.videoUrl);
      } catch(error) {}
      setWatchHistory(items);
      setWatchHistoryLoaded(true);
    }).catch(()=>{
      if(active) setWatchHistoryLoaded(true);
    });
    return ()=>{active=false;};
  },[user?.id]);
  const [profileTab,setProfileTab] = useState("Videos");

  const [posts,setPosts] = useState([]);
  const [following,setFollowing] = useState({});
  const [mutualFriends,setMutualFriends] = useState([]);
  const [connectionsTab,setConnectionsTab] = useState("Followers");
  const [connectionsUsers,setConnectionsUsers] = useState([]);
  const [connectionsLoading,setConnectionsLoading] = useState(false);
  const [activeFriendReelIndex,setActiveFriendReelIndex] = useState(0);
  const friendReelLayoutsRef = useRef({});
  const [refreshing,setRefreshing] = useState(false);
  const [followerCount,setFollowerCount] = useState(0);
  const [liked,setLiked] = useState({});
  const [saved,setSaved] = useState({});
  const [likeCounts,setLikeCounts] = useState({});
  const [commentCounts,setCommentCounts] = useState({});
  const [saveCounts,setSaveCounts] = useState({});
  const [shareCounts,setShareCounts] = useState({});
  const [repostCounts,setRepostCounts] = useState({});
  const [reposts,setReposts] = useState({});
  const [myReposts,setMyReposts] = useState({});
  const [userChats,setUserChats] = useState({});
  const [messageRequests,setMessageRequests] = useState({});
  const [inboxFilter,setInboxFilter] = useState("Main");
  const [inboxNotifications,setInboxNotifications] = useState({});
  const [inboxSearchOpen,setInboxSearchOpen] = useState(false);
  const [inboxSearch,setInboxSearch] = useState("");
  const [shareModalVisible,setShareModalVisible] = useState(false);
  const [shareTargetPost,setShareTargetPost] = useState(null);
  const [recipientQuery,setRecipientQuery] = useState("");
  const [recipientResults,setRecipientResults] = useState([]);
  const [recipientLoading,setRecipientLoading] = useState(false);
  const [selectedChat,setSelectedChat] = useState(null);
  const [conversationMessages,setConversationMessages] = useState([]);
  const [conversationLoading,setConversationLoading] = useState(false);
  const [messageText,setMessageText] = useState("");
  const [messageSending,setMessageSending] = useState(false);
  const [commentsVisible,setCommentsVisible] = useState(false);
  const [commentPost,setCommentPost] = useState(null);
  const [comments,setComments] = useState([]);
  const [commentsLoading,setCommentsLoading] = useState(false);
  const [commentText,setCommentText] = useState("");
  const [commentImage,setCommentImage] = useState(null);
  const [commentSending,setCommentSending] = useState(false);
  const commentInputRef = useRef(null);

  const [selectedVideo,setSelectedVideo] = useState(null);
  const [selectedLibrarySong,setSelectedLibrarySong] = useState(null);
  const [selectedEditorTool,setSelectedEditorTool] = useState("");
  const [caption,setCaption] = useState("");
  const [postTitle,setPostTitle] = useState("");
  const [generatingDescription,setGeneratingDescription] = useState(false);
  const [videoQualityCheckEnabled,setVideoQualityCheckEnabled] = useState(false);
  const [audioCopyrightCheckEnabled,setAudioCopyrightCheckEnabled] = useState(false);
  const [privacy,setPrivacy] = useState("Public");
  const [uploading,setUploading] = useState(false);
  const [uploadProgress,setUploadProgress] = useState(0);
  const [uploadStage,setUploadStage] = useState("");
  const [uploadFailed,setUploadFailed] = useState(false);
  const [uploadError,setUploadError] = useState("");
  const [uploadToastMessage,setUploadToastMessage] = useState("");
  const uploadToastTimerRef = useRef(null);
  // Create/upload workflow pages and post metadata
  const [createStep,setCreateStep] = useState("camera");
  const [createPhotos,setCreatePhotos] = useState([]);
  const [selectedCreateMedia,setSelectedCreateMedia] = useState([]);

  useEffect(()=>{
    let active=true;
    let timer=null;
    const pendingKey="genVideoLive.pendingBackgroundUpload.v1";
    const finishRecoveredUpload=async status=>{
      const metadata=(()=>{try{return JSON.parse(status.postData||"{}");}catch(e){return {};}})();
      const recoveredPost={
        ...metadata,
        id:status.postId,
        videoUrl:status.cloudinaryUrl,
        originalAudioUrl:getVideoAudioMp3Url(status.cloudinaryUrl),
        cloudinaryPublicId:status.cloudinaryPublicId,
        resourceType:"video",
        format:status.format||"",
        duration:Number(status.duration||0)
      };
      setPosts(old=>[recoveredPost,...old.filter(item=>item.id!==recoveredPost.id)]);
      setUploading(false);
      setUploadProgress(100);
      setUploadStage("");
      setUploadFailed(false);
      setUploadError("");
      setPage("Home");
      await AsyncStorage.removeItem(pendingKey);
      showUploadToast("Uploaded Complete");
    };
    const pollPending=async jobId=>{
      if(!active)return;
      const status=await getBackgroundVideoUploadStatus(jobId);
      if(!active||!status)return;
      setUploadProgress(Math.max(0,Math.min(99,Number(status.progress||0))));
      setUploadStage(status.stage||"Android background upload chal rahi hai...");
      if(status.status==="completed"){
        await finishRecoveredUpload(status);
        return;
      }
      if(status.status==="failed"||status.status==="cancelled"){
        setUploading(false);
        setUploadFailed(true);
        setUploadError(status.error||"Background upload fail ho gayi.");
        setUploadStage("Upload failed");
        setPage("Home");
        return;
      }
      setUploading(true);
      setUploadFailed(false);
      setPage("Home");
      timer=setTimeout(()=>pollPending(jobId).catch(error=>console.log("BACKGROUND UPLOAD STATUS:",error?.message||error)),1800);
    };
    (async()=>{
      try{
        const raw=await AsyncStorage.getItem(pendingKey);
        if(!raw||!active)return;
        const pending=JSON.parse(raw);
        if(pending.selectedVideo)setSelectedVideo(pending.selectedVideo);
        if(typeof pending.caption==="string")setCaption(pending.caption);
        if(typeof pending.postTitle==="string")setPostTitle(pending.postTitle);
        if(typeof pending.privacy==="string")setPrivacy(pending.privacy);
        setCreateStep("post");
        await pollPending(pending.jobId);
      }catch(error){
        console.log("BACKGROUND UPLOAD RESTORE:",error?.message||error);
      }
    })();
    return ()=>{active=false;if(timer)clearTimeout(timer);};
  },[]);

  const [selectedTimelineIndex,setSelectedTimelineIndex] = useState(0);
  const [trimRanges,setTrimRanges] = useState({});
  const [timelineWidth,setTimelineWidth] = useState(220);
  const [trimDragSide,setTrimDragSide] = useState(null);
  const trimGestureRef = useRef(null);
  const [timelineThumbs,setTimelineThumbs] = useState({});
  const [editorPlaybackSeconds,setEditorPlaybackSeconds] = useState(0);
  const [editorIsPlaying,setEditorIsPlaying] = useState(true);
  const editorVideoRef = useRef(null);
  const timelineScrollRef = useRef(null);
  const [clipMuteStates,setClipMuteStates] = useState({});
  const [previewBoxVisible,setPreviewBoxVisible] = useState(false);
  const [previewScale,setPreviewScale] = useState(1);
  const [previewShift,setPreviewShift] = useState({x:0,y:0});
  const previewGestureRef = useRef({x:0,y:0,scale:1,shiftX:0,shiftY:0,mode:"move"});
  const [addingToTimeline,setAddingToTimeline] = useState(false);
  useEffect(()=>{
    let cancelled=false;
    async function buildTimelineThumbs(){
      const entries=await Promise.all((selectedCreateMedia||[]).map(async item=>{
        if(!item?.uri)return null;
        if(item.type==="image"||item.mimeType?.startsWith("image/"))return [item.uri,item.uri];
        try{
          const result=await VideoThumbnails.getThumbnailAsync(item.uri,{time:500});
          return [item.uri,result.uri];
        }catch(error){return [item.uri,item.uri];}
      }));
      if(!cancelled)setTimelineThumbs(Object.fromEntries(entries.filter(Boolean)));
    }
    buildTimelineThumbs();
    return ()=>{cancelled=true;};
  },[selectedCreateMedia]);

  const cameraRef = useRef(null);
  const [cameraPermissionGranted,setCameraPermissionGranted] = useState(false);
  const [microphonePermissionGranted,setMicrophonePermissionGranted] = useState(false);
  const [cameraFacing,setCameraFacing] = useState("back");
  const [isRecording,setIsRecording] = useState(false);
  const [recordingDurationLimit,setRecordingDurationLimit] = useState(10);
  const [recordingSeconds,setRecordingSeconds] = useState(0);
  const [cameraTimerDelay,setCameraTimerDelay] = useState(3);
  const [cameraTimerEnabled,setCameraTimerEnabled] = useState(false);
  const [cameraCountdown,setCameraCountdown] = useState(null);
  const [showCameraTimerMenu,setShowCameraTimerMenu] = useState(false);
  const [cameraRecordingComplete,setCameraRecordingComplete] = useState(false);
  const [cameraCaptureMode,setCameraCaptureMode] = useState("video");
  const [cameraScreenMode,setCameraScreenMode] = useState("camera");
  const [liveHostOverlay,setLiveHostOverlay] = useState(false);
  const recordingTimerRef = useRef(null);
  const recordingLockRef = useRef(false);
  const cameraSelectedSoundRef = useRef(null);
  const [torchEnabled,setTorchEnabled] = useState(false);
  const [cameraFilter,setCameraFilter] = useState("clear");
  const [activeCameraFilterCategory,setActiveCameraFilterCategory] = useState("Life / Daily");
  const [cameraBrightness,setCameraBrightness] = useState(0);
  const [showBrightnessControl,setShowBrightnessControl] = useState(false);
  const [showCameraTools,setShowCameraTools] = useState(true);
  const [showCameraFilters,setShowCameraFilters] = useState(false);
  const [cameraFilterThumbUri,setCameraFilterThumbUri] = useState(null);
  const [cameraQuality,setCameraQuality] = useState("HD");
  const cameraFilterCategories=[{"category":"Life / Daily","slug":"life-daily","filters":[{"id":1,"name":"Clear","slug":"clear","tint":null,"engineFilter":"warm"},{"id":2,"name":"Warm","slug":"warm","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":3,"name":"Fresh","slug":"fresh","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":4,"name":"Natural","slug":"natural","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":5,"name":"Bright","slug":"bright","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":6,"name":"Daily","slug":"daily","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":7,"name":"Cozy","slug":"cozy","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":8,"name":"Sunlight","slug":"sunlight","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":9,"name":"Morning","slug":"morning","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":10,"name":"Clean","slug":"clean","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"}]},{"category":"Food","slug":"food","filters":[{"id":1,"name":"Delicious","slug":"delicious","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":2,"name":"Tasty","slug":"tasty","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":3,"name":"Sweet","slug":"sweet","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":4,"name":"Crisp","slug":"crisp","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":5,"name":"Appetite","slug":"appetite","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":6,"name":"Juicy","slug":"juicy","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":7,"name":"Coffee","slug":"coffee","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":8,"name":"Cream","slug":"cream","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":9,"name":"BBQ","slug":"bbq","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"}]},{"category":"Movies / Cinematic","slug":"movies-cinematic","filters":[{"id":1,"name":"Teal & Orange","slug":"teal-and-orange","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":2,"name":"Oppenheimer","slug":"oppenheimer","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":3,"name":"Dune","slug":"dune","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":4,"name":"Cyberpunk","slug":"cyberpunk","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":5,"name":"Nolan","slug":"nolan","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":6,"name":"Dark Night","slug":"dark-night","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":7,"name":"Teal","slug":"teal","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":8,"name":"Moody","slug":"moody","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":9,"name":"Blockbuster","slug":"blockbuster","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":10,"name":"Hollywood","slug":"hollywood","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":11,"name":"Cold Blue","slug":"cold-blue","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"}]},{"category":"Retro / Vintage","slug":"retro-vintage","filters":[{"id":1,"name":"1990s","slug":"1990s","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":2,"name":"1980s","slug":"1980s","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":3,"name":"VHS","slug":"vhs","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":4,"name":"Kodak","slug":"kodak","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":5,"name":"Polaroid","slug":"polaroid","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":6,"name":"Film","slug":"film","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":7,"name":"Nostalgia","slug":"nostalgia","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":8,"name":"Sepia","slug":"sepia","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":9,"name":"Old Movie","slug":"old-movie","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":10,"name":"Fade","slug":"fade","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":11,"name":"Grain","slug":"grain","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"}]},{"category":"Scenery / Nature","slug":"scenery-nature","filters":[{"id":1,"name":"Blue Sky","slug":"blue-sky","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":2,"name":"Green","slug":"green","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":3,"name":"Sunset","slug":"sunset","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":4,"name":"Forest","slug":"forest","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":5,"name":"Ocean","slug":"ocean","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":6,"name":"Mountain","slug":"mountain","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":7,"name":"Autumn","slug":"autumn","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":8,"name":"Spring","slug":"spring","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":9,"name":"Golden Hour","slug":"golden-hour","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":10,"name":"Twilight","slug":"twilight","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"}]},{"category":"Style / Aesthetic","slug":"style-aesthetic","filters":[{"id":1,"name":"Black Forest","slug":"black-forest","tint":"rgba(100,100,100,0.34)","engineFilter":"grayscale"},{"id":2,"name":"Caramel","slug":"caramel","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":3,"name":"Milk Tea","slug":"milk-tea","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":4,"name":"Mocha","slug":"mocha","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":5,"name":"Lavender","slug":"lavender","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":6,"name":"Rose","slug":"rose","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":7,"name":"Coral","slug":"coral","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"},{"id":8,"name":"Champagne","slug":"champagne","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":9,"name":"Mint","slug":"mint","tint":"rgba(255,95,140,0.14)","engineFilter":"saturation"}]},{"category":"B&W (Black & White)","slug":"black-and-white","filters":[{"id":1,"name":"Noir","slug":"noir","tint":"rgba(100,100,100,0.34)","engineFilter":"grayscale"},{"id":2,"name":"Classic B&W","slug":"classic-bandw","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":3,"name":"Monochrome","slug":"monochrome","tint":"rgba(100,100,100,0.34)","engineFilter":"grayscale"},{"id":4,"name":"Contrast B&W","slug":"contrast-bandw","tint":"rgba(40,30,45,0.18)","engineFilter":"contrast"},{"id":5,"name":"Silver","slug":"silver","tint":"rgba(255,155,75,0.16)","engineFilter":"warm"},{"id":6,"name":"Grayscale","slug":"grayscale","tint":"rgba(100,100,100,0.34)","engineFilter":"grayscale"},{"id":7,"name":"Ink","slug":"ink","tint":"rgba(100,100,100,0.34)","engineFilter":"grayscale"}]},{"category":"Night / Low Light","slug":"night-low-light","filters":[{"id":1,"name":"Neon","slug":"neon","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":2,"name":"City Night","slug":"city-night","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":3,"name":"Midnight","slug":"midnight","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":4,"name":"Moonlight","slug":"moonlight","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":5,"name":"Starlight","slug":"starlight","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"},{"id":6,"name":"Cyber Night","slug":"cyber-night","tint":"rgba(75,155,255,0.17)","engineFilter":"cool"}]}];
  const cameraFilters=cameraFilterCategories.flatMap(category=>category.filters.map(filter=>({...filter,label:filter.name})));
  const cameraFilterPortraitUri="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABIMDRANCxIQDhAUExIVGywdGxgYGzYnKSAsQDlEQz85Pj1HUGZXR0thTT0+WXlaYWltcnNyRVV9hnxvhWZwcm7/2wBDARMUFBsXGzQdHTRuST5Jbm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm7/wAARCABgAGADASIAAhEBAxEB/8QAGwAAAgMBAQEAAAAAAAAAAAAABAUCAwYHAQD/xAAzEAACAQMCBQEGBQUBAQAAAAABAgMABBEFIRITMUFRYQYUIiNxsTIzgZGhFSRCwdFD4f/EABgBAAMBAQAAAAAAAAAAAAAAAAECAwAE/8QAHBEAAwEBAQEBAQAAAAAAAAAAAAERAiExQQMS/9oADAMBAAIRAxEAPwBfFY5hjOxyo+1WRWphbiKigoLtiiosgyFFFJNMSAx2qTLJBoLmRGQsuO4p1A85UcMmfqKRc1ogOEZzRlpqvIV2lHwIpY+lTao47uNRtdNjV7uUKSNlAyW+gpXL7Yc08NpbDPYyNnP6CsbfX82oXjzztux2HZR2FHaVG0s8ZjRiAwyatlJLpDTr4aeL2uUYE1vnH4ijY/g/9pxaalbX0XMtpAcfiU7FfqKwN9BNb3TmWNo1YnhYdKptryWxu1lQjI7dmHg0X5wH3p0adcIXQ79aojkWUBs5NTs7qK+sY5rfdXXp4PcVXboElZSMCoa9KImV4pfhO2KGvHYWlwrrn5bfajOUGYlGwRSfVJLjkzBcDCMP4oPgV058CR0OKcadK0kPxHJFJ6IsZWjmAHQ1doTLjHsshjtye9Azs40eWV8/NkVAfQbn7CrbyXjQIBuav12ARaVHCo/KC5+vf71NelNCjS7YXN0quMoNyPNbezWOJAscYUDwKx+l3HuoeQLGSenGcU7stbaSQRyRBCdgVOQa2rabMkH08SXMLRyIGUjvWGv7Y2l1JbtnhG6H0rSajq09k3DGqA+X6Ck+pudRVJObG06noq4GD60U/ptIb+w9/iGe2fseNfsf9VpuFSrN0Jrnns9d+66xCTsHPAf12+9buGbM3xA4NDT6IkexMFLBv3pR7R3jR2TGJMjBBNOLorGp+lYfVtVkYT25XIJIBzSR2DfKIsURZRM0vEOgq8WIMIbuRmqrbKTcIP1q1ov8w09jYxTQiRxk0L7RuFtn6HjwP5orS7tgRAFOMZLDtQerwtLC46k5I9Kn9RVJxlWnabDe2sbghWHpTJdOhtTCuFLqdsUn0W6eJeUPO1H3F2XG06pKpwVNB2wOUmkx7fWMN23DLsT0NCyaTBDbsBgnhwDjoKqt7lZYTz7ricjAVRnFRlmnFo+TluEgetZs0hmLaF2V7pT+XNgfrv8A6roEMguLeGVP8lDHFZSzVDoU0cYGSRLnPr0rRezEiy6cyk5aNsfod6zdcFkzQq6BKEk52rB6vavE7SN0YmukRwoyHiwc1gvaCOZbmVWB5QY8JrKpoCjTR4jW8cCgyDdR3ofggMgMRy2aHj0q5dQ2NiM000LSGW85k26R748ntVIkKnR1Y23u0KhhiR92/wCUs1m8S3UR44pH6KKdMfmKSc1mdQVY9Y5k+6MMqfBqfrLPmSopJbpxMmwwwYDz1Bpjbqt5hkdVkHkZqi9dns4oxjg4jnHntQkSyI4KEj6UG70KU8NNbwe7pxyyqcdgMAUOvNupeO3GUViGPpih4IpJE+a7N6GjrBzbiRMfCxznxQbphIQ+mXc9qVzbTAlQeo/+ijdFuWtZXH+LD7VVO/8AUdUiRcGNJeIDufJPpUH/ALW9ddiA2RvWfTLPGjS2t3JNnhB4aX+0MedNkZ03x4r6zuWSUKDsenrTi9IfTZw6f+TfaglWSk9FFsF92iwv+C/ar8iMcKAepqKssdnBkdUXp16CqHkYuCDsT0qzNknxH3pfUUDqlqsrMD2GQfFFFm/qCZGMg7YxULqIzTEsTwjYKO/1qbKrwXaZC8ttypOxyvk0wh074j47V5bqIZ+LwcEUzgubd1HzFBPY7VpWLYiiG2Iyp7VOSDKMoBOfFF5ijO7KCe2dzVM0ocYQlV6FztimWYI9CtrVJpJZggyzhFI7AbdvpQs2n+935jSUhkX8Rbi/emDFIfmlmSAHKE9z0Jx/qgtHl5t9cySsM4Yk/hz4p1kjrfVArRoy0iNLsU267E091CdE064LEY5bfaszYXPFdySwLwwZHEpPQdM0w1oMNOmXBI4D0+lb+Yxs/o9rpCGTjijOeiKMfoKhdHBAXzvQ9q2OAHOTGpHjtU7otGePfHU4pS0LSf7iMnzir7lMhWHXioJDxGFw3RhkUxn2h4uuN6QogSchSGIYkkdK8GGaRZJFJQDBfOe3THp5qcrfEu3Ub1W8vKmZeJwrIMBcdc9802SX6rlKrCdpHuOcw+BuWOJSfhAOOlTubsLHzJGZzsUDdD5FC6bPy5bs8UoHMOeDY75/irGiSaVee68ITLHJBz29BVfpy9nAW/u5rlSRkQnov0q2yn5t42VVcw4274x1/agzI3K5eTwAkgeKlbj3e9Vmc/lF9vGKdpJEMN60Vwh+Tzl2UuVwO1aqWT3jRJJGG7QMT+1Y2xklik5h3CvnhO4BrXLIj6LcCMYURNj6YoNlvzUbP//Z";
  const [galleryTab,setGalleryTab] = useState("All");
  const [galleryUseLayout,setGalleryUseLayout] = useState(false);
  const [galleryAssets,setGalleryAssets] = useState([]);
  const [galleryLoading,setGalleryLoading] = useState(false);
  const [galleryLoadingMore,setGalleryLoadingMore] = useState(false);
  const [galleryNextCursor,setGalleryNextCursor] = useState(null);
  const [galleryHasNextPage,setGalleryHasNextPage] = useState(false);
  const [gallerySelectedIds,setGallerySelectedIds] = useState([]);
  const [drafts,setDrafts] = useState([]);
  const [draftsLoaded,setDraftsLoaded] = useState(false);
  useEffect(()=>{
    let active=true;
    if(!user?.id){setDrafts([]);setDraftsLoaded(false);return ()=>{active=false;};}
    setDraftsLoaded(false);
    AsyncStorage.getItem("genVideoLive.drafts."+user.id).then(raw=>{
      if(!active)return;
      try { const saved=raw?JSON.parse(raw):[]; setDrafts(Array.isArray(saved)?saved:[]); }
      catch(e) { setDrafts([]); }
      setDraftsLoaded(true);
    }).catch(()=>{if(active)setDraftsLoaded(true);});
    return ()=>{active=false;};
  },[user?.id]);
  useEffect(()=>{
    if(user?.id&&draftsLoaded) AsyncStorage.setItem("genVideoLive.drafts."+user.id,JSON.stringify(drafts)).catch(error=>console.log("Draft save:",error?.message||error));
  },[drafts,user?.id,draftsLoaded]);
  const [soundReturnPage,setSoundReturnPage] = useState("Home");
  const [postCoverImage,setPostCoverImage] = useState(null);
  const [postHashtags,setPostHashtags] = useState("");
  const [postMention,setPostMention] = useState("");
  const [postLocation,setPostLocation] = useState("");
  const [postLink,setPostLink] = useState("");
  const [openPostSection,setOpenPostSection] = useState("");
  const [allowComments,setAllowComments] = useState(true);
  const [allowReuse,setAllowReuse] = useState(true);
  const [videoLanguage,setVideoLanguage] = useState("English");
  // AI captions are mandatory and automatic for every uploaded video.
  const aiSubtitlesEnabled = true;
  const [subtitleLanguage,setSubtitleLanguage] = useState("Urdu");
  const [aiGenerated,setAiGenerated] = useState(false);
  const [aiAssistedEditing,setAiAssistedEditing] = useState(false);
  const [saveAsDraft,setSaveAsDraft] = useState(false);

  const [selectedSound,setSelectedSound] = useState("");
  const [selectedSoundAudioUrl,setSelectedSoundAudioUrl] = useState("");
  const [selectedSoundTrackId,setSelectedSoundTrackId] = useState("");
  const [soundTitle,setSoundTitle] = useState("Dil Se Dil Tak");
  const [renameSoundOpen,setRenameSoundOpen] = useState(false);
  const [renameSoundText,setRenameSoundText] = useState("");
  const [renamingSound,setRenamingSound] = useState(false);
  const [safetyCategory,setSafetyCategory] = useState("Unsafe content");
  const [safetyDescription,setSafetyDescription] = useState("");
  const [safetyTargetUrl,setSafetyTargetUrl] = useState("");
  const [safetyImage,setSafetyImage] = useState(null);
  const [safetySubmitting,setSafetySubmitting] = useState(false);
  const [helpChatType,setHelpChatType] = useState("support");
  const [helpTopicCategory,setHelpTopicCategory] = useState("Account");
  const [helpTopicTitle,setHelpTopicTitle] = useState("");
  const [helpArticleFeedback,setHelpArticleFeedback] = useState("");
  const [helpArticleFeedbackSending,setHelpArticleFeedbackSending] = useState(false);
  const [helpArticleFeedbackStatus,setHelpArticleFeedbackStatus] = useState("");
  const [helpChatMessages,setHelpChatMessages] = useState([]);
  const [helpChatDraft,setHelpChatDraft] = useState("");
  const [helpChatImageDraft,setHelpChatImageDraft] = useState(null);
  const [helpChatLoading,setHelpChatLoading] = useState(false);
  const [helpChatSending,setHelpChatSending] = useState(false);

  const [soundCreator,setSoundCreator] = useState("Gen Video Live");
  const [soundAvatarUrl,setSoundAvatarUrl] = useState("");
  const [soundSourceVideoUrl,setSoundSourceVideoUrl] = useState("");
  const [soundSourcePostId,setSoundSourcePostId] = useState("");
  const [soundSearchText,setSoundSearchText] = useState("");
  const [soundSaved,setSoundSaved] = useState(false);
  const [selectedSoundVolume,setSelectedSoundVolume] = useState(100);
  const [originalVideoVolume,setOriginalVideoVolume] = useState(0);
  const [audioPrecheck,setAudioPrecheck] = useState(null);
  const [videoPrecheck,setVideoPrecheck] = useState(null);
  const [precheckRunning,setPrecheckRunning] = useState(false);
  const [playingPost,setPlayingPost] = useState(null);
  const [selectedVideoDetails,setSelectedVideoDetails] = useState(null);
  const [videoDetailsReturnPage,setVideoDetailsReturnPage] = useState("Home");
  const [videoDownloadBusy,setVideoDownloadBusy] = useState(false);

  const [activeReelIndex,setActiveReelIndex] = useState(0);
  const viewedPostIdsRef = useRef({});
  const [feedHeight,setFeedHeight] = useState(0);
  const feedScrollRef = useRef(null);

  useEffect(()=>{
    let active=true;
    AsyncStorage.getItem("genVideoLive.appLanguage.v1").then(value=>{
      if(!active) return;
      if(value) {
        setAppLanguage(value);
        setLanguageDraft(value);
        setLanguageSetupDone(true);
      }
      const resolvedLanguage=value&&value!=="auto"?value:detectDeviceLanguage();
      I18nManager.allowRTL(true);
      I18nManager.forceRTL(RTL_LANGUAGES.includes(resolvedLanguage));
      setLanguageReady(true);
    }).catch(error=>{
      console.log("LANGUAGE PREFERENCE LOAD ERROR:",error.message);
      if(active) setLanguageReady(true);
    });
    return ()=>{active=false;};
  },[]);

  const liveUnlocked = followerCount >= 1000;
  const statusHeight = Platform.OS==="android"?(StatusBar.currentHeight||0):0;
  const reelHeight = feedHeight || SCREEN_HEIGHT-62-66-statusHeight;

  useEffect(()=>{
    if(page!=="Create"||createStep!=="camera") return;
    let active=true;
    (async()=>{
      try {
        const cameraResult=await Camera.requestCameraPermissionsAsync();
        const micResult=await Camera.requestMicrophonePermissionsAsync();
        if(active) {
          setCameraPermissionGranted(!!cameraResult.granted);
          setMicrophonePermissionGranted(!!micResult.granted);
        }
      } catch(error) {
        if(active) Alert.alert("Camera Permission",error.message||"Camera permission allow karein.");
      }
    })();
    return ()=>{active=false;};
  },[page,createStep]);

  useEffect(()=>{
    Audio.setAudioModeAsync({
      playsInSilentModeIOS:true,
      shouldDuckAndroid:false,
      playThroughEarpieceAndroid:false,
      staysActiveInBackground:false
    }).catch(error=>console.log("AUDIO MODE ERROR:",error));
  },[]);

  // Restore the signed-in account using Firebase's refresh token.
  // Keep the branded launch screen visible for at least two seconds.
  useEffect(()=>{
    let active=true;
    // Safety watchdog: a stalled storage/Firebase request must not trap the app on its splash screen.
    const sessionWatchdog=setTimeout(()=>{
      if(active){
        console.log("SESSION RESTORE WATCHDOG: releasing launch screen");
        setSessionLoading(false);
      }
    },10000);
    async function restoreSession(){
      const startedAt=Date.now();
      try {
        const stored=await AsyncStorage.getItem(SESSION_STORAGE_KEY);
        if(stored) {
          const saved=JSON.parse(stored);
          if(saved?.authProvider==="native") {
            const nativeUser=getAuth().currentUser;
            if(!nativeUser||nativeUser.uid!==saved.id) {
              await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
            } else {
              const restoredUser={
                email:nativeUser.email||saved.email||"",
                id:nativeUser.uid,
                token:await nativeUser.getIdToken(),
                authProvider:"native"
              };
              if(active) {
                setGuestMode(false);
                setUser(restoredUser);
                setUsername(saved.username||saved.email?.split("@")[0]||"User");
                setEditUsername(saved.username||saved.email?.split("@")[0]||"User");
                setPage("Home");
                await AsyncStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify({
                  ...restoredUser,username:saved.username||saved.email?.split("@")[0]||"User"
                }));
              }
            }
          } else if(saved?.refreshToken) {
            const response=await fetchWithTimeout(
              `https://securetoken.googleapis.com/v1/token?key=${API_KEY}`,
              {
                method:"POST",
                headers:{"Content-Type":"application/x-www-form-urlencoded"},
                body:`grant_type=refresh_token&refresh_token=${encodeURIComponent(saved.refreshToken)}`
              }
            );
            const data=await response.json();
            if(!response.ok) throw new Error(data.error?.message||"Session expired");
            const restoredUser={
              email:saved.email||"",
              id:data.user_id||saved.id,
              token:data.id_token,
              refreshToken:data.refresh_token||saved.refreshToken
            };
            if(active) {
              setGuestMode(false);
              setUser(restoredUser);
              setUsername(saved.username||saved.email?.split("@")[0]||"User");
              setEditUsername(saved.username||saved.email?.split("@")[0]||"User");
              setPage("Home");
              await AsyncStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify({
                ...restoredUser,username:saved.username||saved.email?.split("@")[0]||"User"
              }));
            }
          } else {
            await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
          }
        }
      } catch(error) {
        console.log("SESSION RESTORE ERROR:",error.message);
        await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(()=>{});
      } finally {
        const remaining=2000-(Date.now()-startedAt);
        if(remaining>0) await new Promise(resolve=>setTimeout(resolve,remaining));
        clearTimeout(sessionWatchdog);
        if(active) setSessionLoading(false);
      }
    }
    restoreSession();
    return ()=>{active=false;clearTimeout(sessionWatchdog);};
  },[]);

  // Send a short-lived OTP from the verified Gen Video Live email domain.
  async function sendRecoveryCode() {
    const targetEmail=recoveryEmail.trim().toLowerCase();
    if(!targetEmail) return Alert.alert("Email required","Apna registered email address likhein.");
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) return Alert.alert("Email","Email address ka format check karein.");
    setLoading(true);
    try {
      const response=await fetchWithTimeout(`${HELP_CHAT_API_URL}/auth/password-recovery/send`,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({email:targetEmail})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error||"Verification code send nahi ho saka.");
      setRecoveryStep("code");
      Alert.alert("Check your email","Agar yeh verified Gen Video Live account hai to 6-digit code aapki email par bhej diya gaya hai. Code 5 minutes tak valid hai.");
    } catch(error) {
      Alert.alert("Password recovery",error.message||"Dobara try karein.");
    } finally {
      setLoading(false);
    }
  }

  // Verify the OTP and set the new password without opening a website.
  async function verifyRecoveryCodeAndReset() {
    const targetEmail=recoveryEmail.trim().toLowerCase();
    const code=recoveryCode.trim();
    if(!/^\d{6}$/.test(code)) return Alert.alert("Verification code","Email se 6-digit code enter karein.");
    if(recoveryPassword.length<6) return Alert.alert("New password","Password kam az kam 6 characters ka hona chahiye.");
    if(recoveryPassword!==recoveryConfirmPassword) return Alert.alert("Password","New password aur confirm password match nahi karte.");
    setLoading(true);
    try {
      const response=await fetchWithTimeout(`${HELP_CHAT_API_URL}/auth/password-recovery/verify`,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({email:targetEmail,code,newPassword:recoveryPassword})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error||"Code verify nahi ho saka.");
      setPassword("");
      setEmail(targetEmail);
      setRecoveryCode("");
      setRecoveryPassword("");
      setRecoveryConfirmPassword("");
      setRecoveryStep("email");
      setIsSignup(false);
      setAuthPage("login");
      Alert.alert("Password Reset Successful","Aapka password change ho gaya hai. Ab naye password se app mein login karein.");
    } catch(error) {
      Alert.alert("Password recovery",error.message||"Code verify nahi ho saka.");
    } finally {
      setLoading(false);
    }
  }

  // Authentication
  async function authenticate() {
    if(isSignup&&!signupFullName.trim())
      return Alert.alert("Full name required","Apna full name likhein.");

    if(isSignup&&!signupConfirmPassword.trim())
      return Alert.alert("Confirm password required","Apna password dobara enter karein.");

    if(isSignup&&password!==signupConfirmPassword)
      return Alert.alert("Password mismatch","Password aur Confirm Password match nahi karte.");

    if(!email.trim()||!password.trim())
      return Alert.alert("Required","Email aur password dono likhein.");

    if(password.length<6)
      return Alert.alert("Password","Password kam az kam 6 characters ka hona chahiye.");

    setLoading(true);

    try {
      const endpoint = isSignup?"signUp":"signInWithPassword";
      const response = await fetchWithTimeout(
        `https://identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=${API_KEY}`,
        {
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({
            email:email.trim(),
            password,
            returnSecureToken:true
          })
        }
      );

      const data = await response.json();
      if(!response.ok) throw new Error(data.error?.message||"Authentication failed.");

      let facebookLinkedNow = false;
      if(!isSignup && pendingFacebookCredential) {
        const loginEmail=String(data.email||email).trim().toLowerCase();
        if(!pendingFacebookEmail || loginEmail!==pendingFacebookEmail.trim().toLowerCase()) {
          throw new Error("Facebook link karne ke liye bilkul wahi email use karein jo Facebook account mein hai.");
        }
        const nativeLogin=await signInWithEmailAndPassword(getAuth(),email.trim(),password);
        if(nativeLogin.user.uid!==data.localId) {
          throw new Error("Email login account match nahi hua. Facebook link nahi kiya gaya.");
        }
        await linkWithCredential(nativeLogin.user,pendingFacebookCredential);
        setPendingFacebookCredential(null);
        setPendingFacebookEmail("");
        facebookLinkedNow=true;
      }

      let finalUsername = data.displayName||"";

      if(isSignup) {
        finalUsername = signupFullName.trim();
        const updateResponse = await fetchWithTimeout(
          `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${API_KEY}`,
          {
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({
              idToken:data.idToken,
              displayName:finalUsername,
              returnSecureToken:true
            })
          }        );

        const updateData = await updateResponse.json();
        if(!updateResponse.ok)
          throw new Error(updateData.error?.message||"Username save nahi hua.");

        const initialUsernameSetAt=Date.now();
        const initialProfileResponse=await fetchWithTimeout(
          `${DATABASE_URL}/users/${data.localId}.json?auth=${encodeURIComponent(updateData.idToken||data.idToken)}`,
          {
            method:"PATCH",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({
              username:finalUsername,
              fullName:signupFullName.trim(),
              usernameLastChangedAt:initialUsernameSetAt,
              createdAt:initialUsernameSetAt
            })
          }
        );
        const initialProfileResult=await initialProfileResponse.json();
        if(!initialProfileResponse.ok)
          throw new Error(initialProfileResult?.error||"Username ki pehli tareekh save nahi ho saki. Dobara signup/login karke support se rabta karein.");
      }

      if(!finalUsername) finalUsername=data.email?.split("@")[0]||"User";

      const signedInUser={
        email:data.email,
        id:data.localId,
        token:data.idToken,
        refreshToken:data.refreshToken
      };
      try {
        await AsyncStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify({
          ...signedInUser,username:finalUsername
        }));
      } catch(storageError) {
        console.log("SESSION SAVE ERROR:",storageError.message);
      }
      setGuestMode(false);
      setUser(signedInUser);
      setUsername(finalUsername);
      setEditUsername(finalUsername);
      setEditBio(bio);
      setPage("Home");
      setIsSignup(false);

      Alert.alert("Welcome!",isSignup?"Account create ho gaya.":facebookLinkedNow?"Login successful. Facebook bhi isi account se link ho gaya.":"Login successful.");
    } catch(error) {
      let message=error.message||"Dobara try karein.";
      if(message.includes("EMAIL_EXISTS")) message="Yeh email pehle se registered hai.";
      else if(message.includes("INVALID_LOGIN_CREDENTIALS")||message.includes("EMAIL_NOT_FOUND")||message.includes("INVALID_PASSWORD")) message="Email ya password ghalat hai.";
      else if(message.includes("WEAK_PASSWORD")) message="Password kam az kam 6 characters ka rakhein.";
      else if(message.includes("INVALID_EMAIL")) message="Email address check karein.";
      Alert.alert("Error",message);
    } finally {
      setLoading(false);
    }
  }

  function isFirstTimeFirebaseUser(firebaseUser) {
    const createdAt=Date.parse(firebaseUser?.metadata?.creationTime||"");
    const signedInAt=Date.parse(firebaseUser?.metadata?.lastSignInTime||"");
    return !!createdAt&&!!signedInAt&&Math.abs(createdAt-signedInAt)<5000;
  }

  async function finishProviderAuthentication(firebaseUser,requestedUsername,isNewUser,providerName) {
    if(!firebaseUser?.uid) throw new Error("Firebase account details nahi mile.");
    const token=await firebaseUser.getIdToken();

    const profileResponse=await fetch(
      `${DATABASE_URL}/users/${firebaseUser.uid}.json?auth=${encodeURIComponent(token)}`
    );
    const profileData=await profileResponse.json();
    if(!profileResponse.ok) throw new Error(profileData?.error||"Profile load nahi ho saka.");

    const facebookRealName=providerName==="Facebook"?String(firebaseUser.displayName||"").trim():"";
    const finalUsername=String(
      (facebookRealName||profileData?.username||requestedUsername||firebaseUser.displayName||
      firebaseUser.email?.split("@")[0]||firebaseUser.phoneNumber||"User")
    ).trim();

    if(isNewUser) {
      if(requestedUsername&&firebaseUser.displayName!==requestedUsername) {
        await updateProfile(firebaseUser,{displayName:requestedUsername});
      }
      const now=Date.now();
      const profileWrite=await fetch(
        `${DATABASE_URL}/users/${firebaseUser.uid}.json?auth=${encodeURIComponent(token)}`,
        {
          method:"PATCH",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({
            username:finalUsername,
            usernameLastChangedAt:now,
            createdAt:now
          })
        }
      );
      const savedProfile=await profileWrite.json();
      if(!profileWrite.ok) throw new Error(savedProfile?.error||"Profile create nahi ho saka.");
    } else if(providerName==="Facebook"&&facebookRealName) {
      const profileWrite=await fetch(
        `${DATABASE_URL}/users/${firebaseUser.uid}.json?auth=${encodeURIComponent(token)}`,
        {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:facebookRealName,realName:facebookRealName,profileImage:firebaseUser.photoURL||profileData?.profileImage||""})}
      );
      if(!profileWrite.ok) throw new Error("Facebook real name profile mein save nahi hua.");
    } else if(!profileData||typeof profileData!=="object") {
      const now=Date.now();
      const profileWrite=await fetch(
        `${DATABASE_URL}/users/${firebaseUser.uid}.json?auth=${encodeURIComponent(token)}`,
        {
          method:"PATCH",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({
            username:finalUsername,
            usernameLastChangedAt:LEGACY_USERNAME_BASELINE,
            createdAt:now
          })
        }
      );
      if(!profileWrite.ok) throw new Error("User profile initialize nahi ho saka.");
    }

    const signedInUser={
      email:firebaseUser.email||"",
      id:firebaseUser.uid,
      token,
      authProvider:"native"
    };
    await AsyncStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify({
      ...signedInUser,
      username:finalUsername
    }));
    setGuestMode(false);
    setUser(signedInUser);
    setUsername(finalUsername);
    setEditUsername(finalUsername);
    setEditBio(bio);
    setPage("Home");
    setIsSignup(false);
    setAuthPage("welcome");
    Alert.alert("Welcome!",`${providerName} ${isNewUser?"account create ho gaya.":"login successful."}`);
  }

  async function signInWithGoogle() {
    setLoading(true);
    try {
      GoogleSignin.configure({
        webClientId:"1049566289749-bmo6akqqpno6ndds4jk1e34959c0t2h3.apps.googleusercontent.com"
      });
      await GoogleSignin.hasPlayServices({showPlayServicesUpdateDialog:true});
      const googleResult=await GoogleSignin.signIn();
      if(googleResult?.type!=="success"||!googleResult.data?.idToken) return;
      const credential=GoogleAuthProvider.credential(googleResult.data.idToken);
      const result=await signInWithCredential(getAuth(),credential);
      if(pendingFacebookCredential) {
        const googleEmail=String(result.user.email||"").trim().toLowerCase();
        if(!pendingFacebookEmail || googleEmail!==pendingFacebookEmail.trim().toLowerCase()) {
          await signOut(getAuth()).catch(()=>{});
          throw new Error("Facebook link karne ke liye wahi Google account select karein jo Facebook ke email se match karta hai.");
        }
        await linkWithCredential(result.user,pendingFacebookCredential);
        setPendingFacebookCredential(null);
        setPendingFacebookEmail("");
        await finishProviderAuthentication(result.user,"",false,"Google");
        Alert.alert("Facebook Linked","Aapka Facebook account isi Gen Video Live account ke saath link ho gaya hai.");
        return;
      }
      const isNewUser=isFirstTimeFirebaseUser(result.user);
      if(authPage==="signup"&&!isNewUser) {
        await signOut(getAuth());
        throw new Error("Yeh Google account pehle se registered hai. Login page se continue karein.");
      }
      if(authPage==="login"&&isNewUser) {
        await result.user.delete().catch(()=>{});
        await signOut(getAuth()).catch(()=>{});
        throw new Error("Is Google account ka Gen Video Live par account nahi hai. Pehle Sign Up karein.");
      }
      if(authPage==="signup"&&isNewUser) {
        setPendingProviderUser(result.user);
        setProviderUsername(signupUsername.trim());
        setAuthPage("providerUsername");
        return;
      }
      await finishProviderAuthentication(result.user,"",isNewUser,"Google");
    } catch(error) {
      if(error?.code==="SIGN_IN_CANCELLED") return;
      const message=error?.message||"Google login abhi nahi ho saka.";
      Alert.alert("Google Sign In",message);
    } finally {
      setLoading(false);
    }
  }

  async function completeGoogleUsername() {
    const chosen=String(providerUsername||"").trim();
    if(!chosen){Alert.alert("Username required","Apna username likhein.");return;}
    if(chosen.length<3){Alert.alert("Username","Username kam az kam 3 characters ka hona chahiye.");return;}
    if(!pendingProviderUser){Alert.alert("Google Sign Up","Google account dobara select karein.");setAuthPage("signup");return;}
    setLoading(true);
    try {
      await finishProviderAuthentication(pendingProviderUser,chosen,true,"Google");
      setPendingProviderUser(null);setProviderUsername("");
    } catch(error){Alert.alert("Google Sign Up",error?.message||"Username save nahi hua.");}
    finally{setLoading(false);}
  }

  async function signInWithFacebook() {
    setLoading(true);
    let facebookCredential=null;
    let facebookEmail="";
    try {
      const loginResult=await LoginManager.logInWithPermissions(["public_profile","email"]);
      if(loginResult?.isCancelled) return;
      const accessTokenData=await AccessToken.getCurrentAccessToken();
      if(!accessTokenData?.accessToken) {
        throw new Error("Facebook access token nahi mila. Dobara try karein.");
      }
      const credential=FacebookAuthProvider.credential(accessTokenData.accessToken);
      facebookCredential=credential;
      try {
        const profileResponse=await fetch("https://graph.facebook.com/me?fields=email&access_token="+encodeURIComponent(accessTokenData.accessToken));
        const profileData=await profileResponse.json();
        facebookEmail=String(profileData?.email||"").trim().toLowerCase();
      } catch(profileError) {
        console.log("FACEBOOK EMAIL LOOKUP:",profileError?.message||profileError);
      }
      const result=await signInWithCredential(getAuth(),credential);
      const isNewUser=isFirstTimeFirebaseUser(result.user);
      if(authPage==="signup"&&!isNewUser) {
        await signOut(getAuth());
        throw new Error("Yeh Facebook account pehle se registered hai. Login page se continue karein.");
      }
      if(authPage==="login"&&isNewUser) {
        await result.user.delete().catch(()=>{});
        await signOut(getAuth()).catch(()=>{});
        throw new Error("Is Facebook account ka Gen Video Live par account nahi hai. Pehle Sign Up karein.");
      }
      await finishProviderAuthentication(result.user,result.user.displayName||"",isNewUser,"Facebook");
    } catch(error) {
      if(error?.code==="CANCELLED"||error?.code==="ERR_CANCELED") return;
      if(error?.code==="auth/account-exists-with-different-credential" && facebookCredential) {
        const collisionEmail=String(
          facebookEmail||error?.userInfo?.email||error?.email||""
        ).trim().toLowerCase();
        if(!collisionEmail) {
          Alert.alert("Facebook account link","Facebook email verify nahi ho saka. Facebook account ka email visible/verified karke dobara try karein.");
        } else {
          setPendingFacebookCredential(facebookCredential);
          setPendingFacebookEmail(collisionEmail);
          // Keep the Facebook credential in memory and take the user straight
          // to the existing-account password login with the matching email.
          setIsSignup(false);
          setEmail(collisionEmail);
          setAuthPage("login");
          Alert.alert(
            "Facebook account verify karein",
            "Yeh Facebook email aapke Gen Video Live account mein pehle se maujood hai. Isi account ka password enter karke Login dabayein. Facebook link hote hi aap seedha Home Page par chale jayenge."
          );
        }
        return;
      }
      const message=error?.message||"Facebook login abhi nahi ho saka.";
      Alert.alert("Facebook Sign In",message);
    } finally {
      setLoading(false);
    }
  }

  // Load own profile and other creators' public profile data
  async function loadMyProfile() {
    if(!user?.token) return;

    try {
      const response=await fetch(
        `${DATABASE_URL}/users/${user.id}.json?auth=${encodeURIComponent(user.token)}`
      );
      const data=await response.json();

      if(!response.ok) throw new Error(data?.error||"Profile load nahi hua.");

      if(data&&typeof data==="object") {
        const savedUsernameTimestamp=Number(data.usernameLastChangedAt)||LEGACY_USERNAME_BASELINE;
        if(!Number(data.usernameLastChangedAt)) {
          await fetch(
            `${DATABASE_URL}/users/${user.id}.json?auth=${encodeURIComponent(user.token)}`,
            {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({usernameLastChangedAt:savedUsernameTimestamp})}
          );
        }
        data.usernameLastChangedAt=savedUsernameTimestamp;
        setUsername(data.username||username);
        setUsernameLastChangedAt(savedUsernameTimestamp);
        setBio(data.bio||"Welcome to my Gen Video Live profile! 👑");
        setLocation(data.location||"");
        setProfileImage(data.profileImage||"");
        setCoverImage(data.coverImage||"");
        setCoverVideoUrl(data.coverVideoUrl||"");
        setEditUsername(data.username||username);
        setEditBio(data.bio||"Welcome to my Gen Video Live profile! 👑");
        setEditLocation(data.location||"");
        setEditProfileImage(data.profileImage||"");
        setEditCoverImage(data.coverImage||"");
        setEditCoverVideoUrl(data.coverVideoUrl||"");
        setYoutubeLink(data.youtubeLink||"");
        setEditYoutubeLink(data.youtubeLink||"");
        setEditProfileLinks(Array.isArray(data.profileLinks)?data.profileLinks:[]);
        setUserProfiles(old=>({...old,[user.id]:data}));
        await AsyncStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify({
          ...user,username:data.username||username||user.email?.split("@")[0]||"User"
        })).catch(error=>console.log("PROFILE SESSION SYNC ERROR:",error.message));
      } else {
        const initialLegacyProfile={
          username:username||user.email?.split("@")[0]||"User",
          usernameLastChangedAt:LEGACY_USERNAME_BASELINE,
          createdAt:LEGACY_USERNAME_BASELINE
        };
        await fetch(
          `${DATABASE_URL}/users/${user.id}.json?auth=${encodeURIComponent(user.token)}`,
          {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(initialLegacyProfile)}
        );
        setUsernameLastChangedAt(LEGACY_USERNAME_BASELINE);
        setUserProfiles(old=>({...old,[user.id]:initialLegacyProfile}));
        setEditUsername(username);
        setEditBio(bio);
        setEditLocation("");
        setEditProfileImage("");
        setEditCoverImage("");
        setYoutubeLink("");
        setEditYoutubeLink("");
      }
    } catch(error) {
      console.log("PROFILE LOAD ERROR:",error.message);
    }
  }

  // Count one view per signed-in account for each video.
  async function recordPostView(post) {
    if(!user?.token||!user?.id||!post?.id||viewedPostIdsRef.current[post.id]) return;
    viewedPostIdsRef.current[post.id]=true;
    try {
      const viewUrl=`${DATABASE_URL}/posts/${post.id}/viewsByUser/${user.id}.json?auth=${encodeURIComponent(user.token)}`;
      const check=await fetch(viewUrl);
      const alreadyViewed=await check.json();
      if(!check.ok) throw new Error("View check failed");
      if(alreadyViewed===true) return;
      const response=await fetch(viewUrl,{method:"PUT",headers:{"Content-Type":"application/json"},body:"true"});
      if(!response.ok) throw new Error("View save failed");
      setPosts(old=>old.map(item=>item.id===post.id?{...item,viewsByUser:{...(item.viewsByUser||{}),[user.id]:true}}:item));
      setPlayingPost(old=>old?.id===post.id?{...old,viewsByUser:{...(old.viewsByUser||{}),[user.id]:true}}:old);
    } catch(error) {
      delete viewedPostIdsRef.current[post.id];
      console.log("POST VIEW ERROR:",error.message);
    }
  }

  async function addToWatchHistory(post) {
    if(!user?.id||!post?.id||!post?.videoUrl) return;
    const key=`genVideoLive.watchHistory.v1.${user.id}`;
    let current=watchHistory;
    if(!watchHistoryLoaded) {
      try {
        const raw=await AsyncStorage.getItem(key);
        const parsed=raw?JSON.parse(raw):[];
        current=Array.isArray(parsed)?parsed.filter(item=>item&&item.id&&item.videoUrl):[];
      } catch(error) { current=[]; }
    }
    const entry={
      id:String(post.id),
      ownerId:post.ownerId||"",
      creator:post.creator||"Creator",
      avatarUrl:post.avatarUrl||"",
      caption:post.caption||"",
      videoUrl:post.videoUrl,
      music:post.music||"",
      soundCreator:post.soundCreator||"",
      createdAt:post.createdAt||Date.now(),
      historyViewedAt:Date.now(),
      likes:Number(post.likes||0)
    };
    const next=[entry,...current.filter(item=>String(item.id)!==String(entry.id))].slice(0,500);
    setWatchHistory(next);
    setWatchHistoryLoaded(true);
    try { await AsyncStorage.setItem(key,JSON.stringify(next)); }
    catch(error) { console.log("WATCH HISTORY SAVE ERROR:",error?.message||error); }
  }

  async function clearWatchHistory() {
    if(!user?.id) return;
    try {
      await AsyncStorage.removeItem(`genVideoLive.watchHistory.v1.${user.id}`);
      setWatchHistory([]);
      setWatchHistoryMenuVisible(false);
    } catch(error) {
      RNAlert.alert("Watch History","History clear nahi ho saki. Dobara try karein.");
    }
  }

  function confirmClearWatchHistory() {
    if(!watchHistory.length) {
      setWatchHistoryMenuVisible(false);
      RNAlert.alert("Watch History","Aapki History pehle se khaali hai.");
      return;
    }
    setWatchHistoryMenuVisible(false);
    RNAlert.alert("Clear All History","Kya aap waqai tamam dekhi hui videos ki History delete karna chahte hain?",[
      {text:"Cancel",style:"cancel"},
      {text:"Clear All",style:"destructive",onPress:clearWatchHistory}
    ]);
  }

  // Load posts from Firebase
  async function loadPosts() {
    if(!user?.token) {
      if(!guestMode) return;
      try {
        const response=await fetch("https://gen-video-live-moderation.sijawalk333.workers.dev/public/feed");
        const result=await response.json();
        if(!response.ok||!Array.isArray(result?.posts)) throw new Error(result?.error||"Public feed load nahi hui.");
        const list=result.posts.map(post=>({...post,ownerId:post.ownerId||post.userId||post.uid||""}));
        setPosts(list);
        if(result.profiles&&typeof result.profiles==="object") setUserProfiles(old=>({...old,...result.profiles}));
      } catch(error) {
        console.log("GUEST PUBLIC FEED ERROR:",error.message);
        Alert.alert("Feed load nahi hui",error.message||"Public videos load nahi ho sakin.");
      }
      return;
    }

    try {
      const response = await fetch(
        `${DATABASE_URL}/posts.json?auth=${encodeURIComponent(user.token)}`
      );
      const data = await response.json();

      if(!response.ok) {
        throw new Error(typeof data==="string"?data:(data?.error||"Posts load nahi hue."));
      }

      const list = data&&typeof data==="object"
        ? Object.entries(data)
            .filter(([id,post])=>post&&typeof post==="object")
            .map(([id,post])=>({id,...post,ownerId:post.ownerId||post.userId||post.uid||""}))
            .sort((a,b)=>(b.createdAt||0)-(a.createdAt||0))
        : [];

      setPosts(list);

      // Load each post owner's profile by UID. A broad /users.json read can be
      // blocked by Firebase rules even when individual public profile reads work.
      const ownerIds=[...new Set(list.map(post=>post.ownerId).filter(Boolean))];
      const profileResults=await Promise.all(ownerIds.map(async ownerId=>{
        try {
          const profileResponse=await fetch(
            `${DATABASE_URL}/users/${encodeURIComponent(ownerId)}.json?auth=${encodeURIComponent(user.token)}`
          );
          const profileData=await profileResponse.json();
          if(profileResponse.ok&&profileData&&typeof profileData==="object") {
            return [ownerId,profileData];
          }
        } catch(profileError) {
          console.log("CREATOR PROFILE LOAD ERROR:",ownerId,profileError.message);
        }
        return null;
      }));
      const profilesByOwner={};
      profileResults.forEach(entry=>{
        if(entry) profilesByOwner[entry[0]]=entry[1];
      });
      if(Object.keys(profilesByOwner).length) {
        setUserProfiles(old=>({...old,...profilesByOwner}));
      }

      console.log("POSTS LOADED:",list.length,"CREATOR PROFILES:",Object.keys(profilesByOwner).length);
    } catch(error) {
      console.log("POST LOAD ERROR:",error.message);
      Alert.alert(
        "Posts load nahi hue",
        `${error.message}\n\nFirebase Database Rules check karein.`
      );
    }
  }

  async function loadLikeSave() {
    if(!user?.token) return;

    try {
      const [likeResponse,saveResponse] = await Promise.all([
        fetch(`${DATABASE_URL}/userLikes/${user.id}.json?auth=${encodeURIComponent(user.token)}`),
        fetch(`${DATABASE_URL}/userSaves/${user.id}.json?auth=${encodeURIComponent(user.token)}`)
      ]);

      const likeData = await likeResponse.json();
      const saveData = await saveResponse.json();

      if(!likeResponse.ok) throw new Error("Likes load nahi hue.");
      if(!saveResponse.ok) throw new Error("Saved videos load nahi huin.");

      setLiked(likeData&&typeof likeData==="object"?likeData:{});
      setSaved(saveData&&typeof saveData==="object"?saveData:{});
      // Migrate this signed-in user's older Likes/Saves into the public per-post
      // engagement index without making the private userSaves list readable.
      const migrationPatch={};
      Object.entries(likeData||{}).forEach(([postId,value])=>{if(value)migrationPatch[`postEngagement/${postId}/likes/${user.id}`]=true;});
      Object.entries(saveData||{}).forEach(([postId,value])=>{if(value)migrationPatch[`postEngagement/${postId}/saves/${user.id}`]=true;});
      if(Object.keys(migrationPatch).length) {
        const migrationResponse=await fetch(`${DATABASE_URL}/.json?auth=${encodeURIComponent(user.token)}`,{
          method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(migrationPatch)
        });
        if(!migrationResponse.ok) throw new Error("Purane Likes/Saves counts migrate nahi hue. Firebase Rules update required.");
        await loadEngagementCounts();
      }
    } catch(error) {
      console.log("LIKE/SAVE LOAD ERROR:",error.message);
    }
  }

  async function loadEngagementCounts() {
    if(!user?.token) return;

    try {
      const [commentsResponse,engagementResponse]=await Promise.all([
        fetch(`${DATABASE_URL}/comments.json?auth=${encodeURIComponent(user.token)}`),
        fetch(`${DATABASE_URL}/postEngagement.json?auth=${encodeURIComponent(user.token)}`)
      ]);
      const commentsData=await commentsResponse.json();
      const engagementData=await engagementResponse.json();
      if(!commentsResponse.ok) throw new Error("Comment counts load nahi hue.");
      if(!engagementResponse.ok) throw new Error("Public engagement counts load nahi hue. Firebase Rules update required.");

      const nextCommentCounts={};
      if(commentsData&&typeof commentsData==="object") {
        Object.entries(commentsData).forEach(([postId,items])=>{
          nextCommentCounts[postId]=items&&typeof items==="object"
            ? Object.values(items).filter(item=>item&&typeof item==="object").length
            : 0;
        });
      }

      const nextSaveCounts={},nextLikeCounts={};
      if(engagementData&&typeof engagementData==="object") {
        Object.entries(engagementData).forEach(([postId,activity])=>{
          const likes=activity?.likes,saves=activity?.saves;
          nextLikeCounts[postId]=likes&&typeof likes==="object"?Object.keys(likes).length:0;
          nextSaveCounts[postId]=saves&&typeof saves==="object"?Object.keys(saves).length:0;
        });
      }
      setCommentCounts(nextCommentCounts);
      setSaveCounts(nextSaveCounts);
      setLikeCounts(nextLikeCounts);
    } catch(error) {
      console.log("ENGAGEMENT COUNTS LOAD ERROR:",error.message);
    }
  }

  async function loadSocialRecords() {
    if(!user?.token) return;
    try {
      const paths=["reposts.json","shares.json",`userReposts/${user.id}.json`,`userChats/${user.id}.json`,`messageRequests/${user.id}.json`,`notifications/${user.id}.json`];
      const responses=await Promise.all(paths.map(path=>fetch(`${DATABASE_URL}/${path}?auth=${encodeURIComponent(user.token)}`)));
      const data=await Promise.all(responses.map(response=>response.json()));
      if(responses.some(response=>!response.ok)) throw new Error("Social records load nahi hue. Firebase Rules update required.");
      const [repostsData,sharesData,myRepostsData,chatsData,requestsData,notificationsData]=data;
      const nextRepostCounts={},nextShareCounts={};
      Object.entries(repostsData||{}).forEach(([id,items])=>nextRepostCounts[id]=items&&typeof items==="object"?Object.keys(items).length:0);
      Object.entries(sharesData||{}).forEach(([id,items])=>nextShareCounts[id]=items&&typeof items==="object"?Object.keys(items).length:0);
      setReposts(repostsData&&typeof repostsData==="object"?repostsData:{});
      setMyReposts(myRepostsData&&typeof myRepostsData==="object"?myRepostsData:{});
      setRepostCounts(nextRepostCounts);setShareCounts(nextShareCounts);
      setUserChats(chatsData&&typeof chatsData==="object"?chatsData:{});
      setMessageRequests(requestsData&&typeof requestsData==="object"?requestsData:{});
      setInboxNotifications(notificationsData&&typeof notificationsData==="object"?notificationsData:{});
    } catch(error){console.log("SOCIAL RECORDS LOAD ERROR:",error.message);}
  }

  async function createInboxNotification(recipientId,type,details={}) {
    if(!user?.token||!recipientId||recipientId===user.id) return;
    const record={type,actorId:user.id,actorUsername:username||user.email?.split("@")[0]||"User",actorProfileImage:profileImage||"",text:details.text||"",targetPostId:details.targetPostId||"",targetChatId:details.targetChatId||"",createdAt:Date.now(),read:false};
    try {
      const response=await fetch(`${DATABASE_URL}/notifications/${encodeURIComponent(recipientId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(record)});
      if(!response.ok) console.log("NOTIFICATION SAVE ERROR:",await response.text());
    } catch(error) { console.log("NOTIFICATION SAVE ERROR:",error.message); }
  }

  async function sendRemotePush(recipientId,kind,details={}) {
    if(!user?.token||!recipientId||recipientId===user.id)return;
    try {
      const response=await fetch(`${HELP_CHAT_API_URL}/push/send`,{
        method:"POST",headers:{"Authorization":"Bearer "+user.token,"Content-Type":"application/json"},
        body:JSON.stringify({recipientId,kind,title:details.title||"",body:details.body||""})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok)console.log("REMOTE PUSH ERROR:",result.error||response.status);
      else if(!result.sent)console.log("REMOTE PUSH NOT SENT:",result.reason||"No registered device");
    } catch(error) { console.log("REMOTE PUSH ERROR:",error?.message||error); }
  }

  async function markInboxNotificationRead(notificationId) {
    if(!user?.token||!notificationId) return;
    try {
      const response=await fetch(`${DATABASE_URL}/notifications/${encodeURIComponent(user.id)}/${encodeURIComponent(notificationId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({read:true})});
      if(response.ok) setInboxNotifications(old=>({...old,[notificationId]:{...old[notificationId],read:true}}));
    } catch(error) { console.log("NOTIFICATION READ ERROR:",error.message); }
  }

  async function openInboxNotification(notification) {
    if(!notification) return;
    if(notification.id) await markInboxNotificationRead(notification.id);
    if(notification.type==="message"&&notification.targetChatId) {
      const chat=Object.entries(userChats).map(([chatId,item])=>({chatId,...item})).find(item=>item.chatId===notification.targetChatId);
      if(chat) { setInboxFilter("Main"); await openInboxConversation(chat); return; }
      setPage("Inbox"); loadSocialRecords(); return;
    }
    if(notification.targetPostId) {
      const post=allReels.find(item=>item.id===notification.targetPostId);
      if(post) { addToWatchHistory(post); recordPostView(post); setPlayingPost(post); setPage("Home"); return; }
    }
    if(notification.actorId) openUserProfile(notification.actorId);
  }

  async function searchMessageRecipients(value) {
    setRecipientQuery(value);
    const q=String(value||"").trim().replace(/^@/,"").toLowerCase();
    if(!user?.token){setRecipientResults([]);return;}
    setRecipientLoading(true);
    try {
      const response=await fetch(`${DATABASE_URL}/users.json?auth=${encodeURIComponent(user.token)}`);
      const data=await response.json();
      if(!response.ok) throw new Error(data?.error||"Users search nahi ho sake.");
      setRecipientResults(Object.entries(data||{}).filter(([id,p])=>id!==user.id&&p&&(!q||String(p.username||"").replace(/^@/,"").toLowerCase().includes(q))).slice(0,20).map(([id,p])=>({id,username:p.username||"User",profileImage:p.profileImage||""})));
    } catch(error){setRecipientResults([]);Alert.alert("User search",error.message||"Users search nahi ho sake.");}
    finally{setRecipientLoading(false);}
  }

  async function acceptMessageRequest(request) {
    if(!user?.token||!request?.requesterId)return;
    try {
      const senderId=request.requesterId,chatId=[String(user.id),String(senderId)].sort().join("__"),now=Date.now();
      const mine={chatId,otherUserId:senderId,otherUsername:request.requesterUsername||"User",lastMessageType:request.type||"text",lastMessageText:request.text||"",lastMessageAt:request.createdAt||now,lastMessageSenderId:senderId};
      const theirs={...mine,otherUserId:user.id,otherUsername:username||"User"};
      const patch={
        [`userChats/${user.id}/${chatId}`]:mine,
        [`userChats/${senderId}/${chatId}`]:theirs,
        [`messages/${chatId}/accepted_${request.createdAt||now}`]:{...request,seen:false,acceptedAt:now},
        [`messageRequests/${user.id}/${senderId}`]:null
      };
      const response=await fetch(`${DATABASE_URL}/.json?auth=${encodeURIComponent(user.token)}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch)});
      if(!response.ok) {const errorData=await response.json();throw new Error(errorData?.error||"Request accept nahi hui. Firebase Rules check karein.");}
      setMessageRequests(old=>{const next={...old};delete next[senderId];return next;});
      setUserChats(old=>({...old,[chatId]:mine}));
      Alert.alert("Accepted","Ab ye chat Main Inbox mein aa gayi hai.");
    } catch(error){Alert.alert("Request error",error.message||"Request accept nahi hui.");}
  }

  async function ignoreMessageRequest(request) {
    if(!user?.token||!request?.requesterId)return;
    try {
      const response=await fetch(`${DATABASE_URL}/messageRequests/${user.id}/${request.requesterId}.json?auth=${encodeURIComponent(user.token)}`,{method:"DELETE"});
      if(!response.ok)throw new Error("Request remove nahi hui. Firebase Rules check karein.");
      setMessageRequests(old=>{const next={...old};delete next[request.requesterId];return next;});
    } catch(error){Alert.alert("Request error",error.message||"Request remove nahi hui.");}
  }

  async function isBlockedBetweenUsers(firstId,secondId) {
    if(!user?.token||!firstId||!secondId)return false;
    try {
      const paths=[
        `users/${encodeURIComponent(firstId)}/blockedUsers/${encodeURIComponent(secondId)}.json`,
        `users/${encodeURIComponent(secondId)}/blockedUsers/${encodeURIComponent(firstId)}.json`
      ];
      const responses=await Promise.all(paths.map(path=>fetch(`${DATABASE_URL}/${path}?auth=${encodeURIComponent(user.token)}`)));
      const values=await Promise.all(responses.map(response=>response.json()));
      if(responses.some(response=>!response.ok))throw new Error("Block status check nahi ho saka.");
      return values.some(Boolean);
    } catch(error) {console.log("BLOCK STATUS CHECK ERROR:",error.message);throw error;}
  }

  async function openInboxConversation(chat) {
    setSelectedChat(chat);setConversationMessages([]);setConversationLoading(true);
    try {
      if(await isBlockedBetweenUsers(user.id,chat.otherUserId)){setSelectedChat(null);throw new Error("Is user ke saath messaging block hai.");}
      const response=await fetch(`${DATABASE_URL}/messages/${encodeURIComponent(chat.chatId)}.json?auth=${encodeURIComponent(user.token)}`);
      const data=await response.json();if(!response.ok)throw new Error(data?.error||"Messages load nahi hue.");
      setConversationMessages(data&&typeof data==="object"?Object.entries(data).map(([id,item])=>({id,...item})).filter(item=>!item.hiddenFor?.[user.id]&&!item.deletedForEveryone).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)):[]);
    } catch(error){Alert.alert("Inbox",error.message||"Messages load nahi hue.");}
    finally{setConversationLoading(false);}
  }

  async function sendVideoToRecipient(recipient) {
    const post=shareTargetPost;if(!post||!recipient?.id||!user?.token||messageSending)return;
    setMessageSending(true);
    try {
      if(await isBlockedBetweenUsers(user.id,recipient.id))throw new Error("Is user ke saath messaging ya video share band hai.");
      const chatId=[String(user.id),String(recipient.id)].sort().join("__"),now=Date.now();
      const message={type:"video",senderId:user.id,senderUsername:username||"User",recipientId:recipient.id,recipientUsername:recipient.username||"User",post:{postId:post.id,ownerId:post.ownerId||"",creator:post.creator||"Creator",caption:post.caption||"",videoUrl:post.videoUrl,thumbnailUrl:getVideoThumbnail(post)||""},text:messageText.trim(),createdAt:now,seen:false};
      const followsMeResponse=await fetch(`${DATABASE_URL}/followers/${user.id}/${recipient.id}.json?auth=${encodeURIComponent(user.token)}`);
      const followsMe=await followsMeResponse.json();
      if(!followsMeResponse.ok) throw new Error("Follow status check nahi ho saka. Firebase Rules check karein.");
      const isFollowingMe=!!followsMe;
      if(!isFollowingMe) {
        const request={...message,requesterId:user.id,requesterUsername:username||"User",recipientId:recipient.id,recipientUsername:recipient.username||"User",status:"pending",requestedAt:now};
        const requestResponse=await fetch(`${DATABASE_URL}/messageRequests/${recipient.id}/${user.id}.json?auth=${encodeURIComponent(user.token)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(request)});
        if(!requestResponse.ok) throw new Error("Message request save nahi hui. Firebase Rules update required.");
        const sharePath=`${DATABASE_URL}/shares/${post.id}/${user.id}.json?auth=${encodeURIComponent(user.token)}`;
        const shareCheck=await fetch(sharePath),shareExisting=await shareCheck.json();
        if(!shareCheck.ok) throw new Error("Share record check nahi ho saka.");
        const shareSave=await fetch(sharePath,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId:user.id,destination:"in_app",firstSharedAt:shareExisting?.firstSharedAt||now,lastSharedAt:now,shareAttempts:Number(shareExisting?.shareAttempts||0)+1})});
        if(!shareSave.ok) throw new Error("Request bheji gayi lekin Share count save nahi hua.");
        if(!shareExisting)setShareCounts(old=>({...old,[post.id]:(old[post.id]||0)+1}));
        setShareModalVisible(false);setShareTargetPost(null);setRecipientQuery("");setRecipientResults([]);setMessageText("");
        Alert.alert("Request sent","Aapki video message request bhej di gayi hai. User accept karega to chat Main mein aa jayegi.");
        return;
      }
      const mine={chatId,otherUserId:recipient.id,otherUsername:recipient.username||"User",lastMessageType:"video",lastMessageText:message.text,lastMessageAt:now,lastMessageSenderId:user.id};
      const a=await fetch(`${DATABASE_URL}/userChats/${user.id}/${encodeURIComponent(chatId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(mine)});
      if(!a.ok)throw new Error("Inbox conversation create nahi hui.");
      const b=await fetch(`${DATABASE_URL}/userChats/${recipient.id}/${encodeURIComponent(chatId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({...mine,otherUserId:user.id,otherUsername:username||"User"})});
      if(!b.ok)throw new Error("Recipient Inbox update nahi hua. Rules check karein.");
      const response=await fetch(`${DATABASE_URL}/messages/${encodeURIComponent(chatId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(message)});
      const result=await response.json();if(!response.ok||!result?.name)throw new Error(result?.error||"Video message save nahi hua.");
      const sharePath=`${DATABASE_URL}/shares/${post.id}/${user.id}.json?auth=${encodeURIComponent(user.token)}`;
      const shareCheck=await fetch(sharePath),shareExisting=await shareCheck.json();
      if(!shareCheck.ok)throw new Error("Share record check nahi ho saka.");
      const shareSave=await fetch(sharePath,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId:user.id,destination:"in_app",firstSharedAt:shareExisting?.firstSharedAt||now,lastSharedAt:now,shareAttempts:Number(shareExisting?.shareAttempts||0)+1})});
      if(!shareSave.ok)throw new Error("Message bheja gaya, lekin Share count save nahi hua.");
      if(!shareExisting)setShareCounts(old=>({...old,[post.id]:(old[post.id]||0)+1}));
      setUserChats(old=>({...old,[chatId]:mine}));setShareModalVisible(false);setShareTargetPost(null);setRecipientQuery("");setRecipientResults([]);setMessageText("");
      Alert.alert("Sent","Video "+(recipient.username||"user")+" ko bhej di gayi.");
    } catch(error){Alert.alert("Send failed",error.message||"Video send nahi hui.");}
    finally{setMessageSending(false);}
  }

  async function toggleRepost(reel) {
    if(!user?.token){Alert.alert("Login required","Repost karne ke liye Login ya Sign Up karein.");setGuestMode(false);return;}
    if(!reel?.id||!reel?.videoUrl)return;
    if(reel.ownerId===user.id)return Alert.alert("Repost","Apni video ko repost nahi kar sakte.");
    const exists=!!myReposts[reel.id],record={postId:reel.id,originalOwnerId:reel.ownerId||"",reposterId:user.id,reposterUsername:username||"User",createdAt:Date.now()};
    try{
      const patch={
        [`reposts/${reel.id}/${user.id}`]:exists?null:record,
        [`userReposts/${user.id}/${reel.id}`]:exists?null:record
      };
      const response=await fetch(`${DATABASE_URL}/.json?auth=${encodeURIComponent(user.token)}`,{
        method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch)
      });
      if(!response.ok)throw new Error("Repost Firebase mein save nahi hua.");
      setMyReposts(old=>{const n={...old};if(exists)delete n[reel.id];else n[reel.id]=record;return n;});
      setReposts(old=>{const n={...old,[reel.id]:{...(old[reel.id]||{})}};if(exists)delete n[reel.id][user.id];else n[reel.id][user.id]=record;return n;});
      setRepostCounts(old=>({...old,[reel.id]:Math.max(0,(old[reel.id]||0)+(exists?-1:1))}));
      Alert.alert(exists?"Repost removed":"Reposted",exists?"Repost hata diya gaya.":"Video followers ke feed mein share ho gayi.");
    }catch(error){Alert.alert("Repost error",error.message||"Repost nahi ho saka. Rules check karein.");}
  }

  async function loadFollowerCount() {
    if(!user?.token) return;

    try {
      const response = await fetch(
        `${DATABASE_URL}/followers/${user.id}.json?auth=${encodeURIComponent(user.token)}`
      );
      const data = await response.json();
      if(!response.ok) throw new Error("Follower count load nahi hua.");
      setFollowerCount(data&&typeof data==="object"?Object.keys(data).length:0);
    } catch(error) {
      console.log("FOLLOWER ERROR:",error.message);
    }
  }

  async function loadFollowing() {
    if(!user?.token) return;

    try {
      const response = await fetch(
        `${DATABASE_URL}/following/${user.id}.json?auth=${encodeURIComponent(user.token)}`
      );
      const data = await response.json();
      if(!response.ok) throw new Error("Following load nahi hui.");
      const nextFollowing=data&&typeof data==="object"?data:{};
      setFollowing(nextFollowing);
      await loadMutualFriends(nextFollowing);
    } catch(error) {
      console.log("FOLLOWING ERROR:",error.message);
    }
  }

  async function loadMutualFriends(followingData=following) {
    if(!user?.token) return;
    try {
      const response=await fetch(
        `${DATABASE_URL}/followers/${user.id}.json?auth=${encodeURIComponent(user.token)}`
      );
      const data=await response.json();
      if(!response.ok) throw new Error("Friends list load nahi hui.");
      const followers=data&&typeof data==="object"?data:{};
      const mutualIds=Object.keys(followingData).filter(id=>!!followers[id]&&id!==user.id);
      const profilePairs=await Promise.all(mutualIds.map(async id=>{
        if(userProfiles[id]?.profileImage) return [id,userProfiles[id]];
        try {
          const profileResponse=await fetch(`${DATABASE_URL}/users/${id}.json?auth=${encodeURIComponent(user.token)}`);
          const profileData=await profileResponse.json();
          return [id,profileResponse.ok&&profileData&&typeof profileData==="object"?profileData:{}];
        } catch(error) { return [id,{}]; }
      }));
      const fetchedProfiles=Object.fromEntries(profilePairs);
      setUserProfiles(old=>({...old,...fetchedProfiles}));
      const list=mutualIds.map(id=>({
        id,
        username:fetchedProfiles[id]?.username||userProfiles[id]?.username||followingData[id]?.username||followers[id]?.username||"Friend",
        profileImage:fetchedProfiles[id]?.profileImage||userProfiles[id]?.profileImage||"",
      }));
      setMutualFriends(list);
    } catch(error) {
      console.log("FRIENDS LOAD ERROR:",error.message);
    }
  }

  async function refreshAllFeeds() {
    setRefreshing(true);
    try {
      const tasks=[loadPosts()];
      if(user?.token) tasks.push(loadFollowing(),loadFollowerCount(),loadLikeSave(),loadEngagementCounts(),loadSocialRecords(),loadMyProfile());
      await Promise.all(tasks);
      setActiveReelIndex(0);
      requestAnimationFrame(()=>feedScrollRef.current?.scrollTo({y:0,animated:false}));
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(()=>{
    if(user?.token) {
      loadMyProfile();
      loadPosts();
      loadFollowerCount();
      loadFollowing();
      loadLikeSave();
      loadEngagementCounts();
      loadSocialRecords();
      loadBlockedUsers();
    } else if(guestMode) {
      loadPosts();
    }
  },[user,guestMode]);

  // Open permanent Gen Video Live video links received from WhatsApp, browsers and other apps.
  useEffect(()=>{
    let active=true;
    const handleIncomingUrl=(incomingUrl)=>{
      if(!incomingUrl) return;
      try {
        const parsed=new URL(incomingUrl);
        if(parsed.hostname.toLowerCase()!=="genvideolive.online") return;
        const videoMatch=parsed.pathname.match(/^\/video\/([^/]+)\/?$/);
        const profileMatch=parsed.pathname.match(/^\/profile\/([A-Za-z0-9_-]{1,128})\/?$/);
        const usernameProfileMatch=parsed.pathname.match(/^\/@([A-Za-z0-9._-]{1,40})\/?$/);
        if(videoMatch) setPendingSharedVideoId(decodeURIComponent(videoMatch[1]));
        if(profileMatch) setPendingSharedProfileId(decodeURIComponent(profileMatch[1]));
        if(usernameProfileMatch) {
          const stableUid=parsed.searchParams.get("uid");
          if(stableUid && /^[A-Za-z0-9_-]{1,128}$/.test(stableUid)) setPendingSharedProfileId(stableUid);
        }
      } catch(error) {
        console.log("SHARE LINK:",error?.message||error);
      }
    };
    Linking.getInitialURL().then(url=>{if(active)handleIncomingUrl(url);}).catch(()=>{});
    const subscription=Linking.addEventListener("url",event=>handleIncomingUrl(event?.url));
    return ()=>{active=false;subscription?.remove?.();};
  },[]);

  useEffect(()=>{
    if(!pendingSharedVideoId||!Array.isArray(posts)||!posts.length) return;
    const sharedPost=posts.find(item=>String(item.id)===String(pendingSharedVideoId));
    if(!sharedPost) return;
    setPendingSharedVideoId("");
    if(String(sharedPost.privacy||"Public").toLowerCase()!=="public") {
      Alert.alert("Video unavailable","Yeh video public sharing ke liye available nahi hai.");
      return;
    }
    // A shared video link must open the actual reel player, not the analytics/details page.
    // Public links also work in guest mode; view/history helpers safely no-op without login.
    addToWatchHistory(sharedPost);
    recordPostView(sharedPost);
    setSelectedVideoDetails(null);
    setPlayingPost(sharedPost);
    setPage("Home");
  },[pendingSharedVideoId,posts]);

  useEffect(()=>{
    if(!pendingSharedProfileId||!user?.token) return;
    const uid=pendingSharedProfileId;
    setPendingSharedProfileId("");
    openUserProfile(uid);
  },[pendingSharedProfileId,user?.token]);

  useEffect(()=>{
    setActiveReelIndex(0);
    const timer = setTimeout(()=>{
      feedScrollRef.current?.scrollTo({y:0,animated:false});
    },100);
    return ()=>clearTimeout(timer);
  },[feedTab]);

  function openVideoDetails(post) {
    if(!post?.id) return;
    setSelectedVideoDetails(post);
    setVideoDetailsReturnPage(page==="VideoDetails"?"Home":page);
    setPlayingPost(null);
    setPage("VideoDetails");
  }

  async function downloadWatermarkedVideo(post) {
    const sourceUrl=String(post?.videoUrl||"");
    if(!(sourceUrl.startsWith("https://") || sourceUrl.startsWith("http://"))) {
      return Alert.alert("Download unavailable","Is post mein downloadable video nahi hai.");
    }
    if(videoDownloadBusy) return;

    // Branded watermark is rendered into the exported video by Cloudinary.
    const marker="/video/upload/";
    const markerIndex=sourceUrl.indexOf(marker);
    if(!sourceUrl.includes("res.cloudinary.com")||markerIndex<0) {
      return Alert.alert("Watermark unavailable","Is video par branded watermark render nahi ho saka, is liye bina watermark wali copy save nahi ki.");
    }

    setVideoDownloadBusy(true);
    try {
      const permission=await MediaLibrary.requestPermissionsAsync();
      if(!permission.granted) throw new Error("Gallery mein save karne ki permission allow karein.");

      // Watermark always identifies the original video creator, not the downloader.
      const creatorName=String(post.creator||post.username||post.ownerName||"Creator")
        .replace(/^@/,"").replace(/[^a-zA-Z0-9_.-]/g,"").slice(0,28)||"Creator";
      const brandText=encodeURIComponent("GEN VIDEO LIVE");
      const handleText=encodeURIComponent("@"+creatorName);
      const before=sourceUrl.slice(0,markerIndex+marker.length);
      const after=sourceUrl.slice(markerIndex+marker.length);
      const cleanAfter=after.replace(/^\/+/, "");

      // TikTok-style subtle watermark: compact, translucent two-line text.
      // No large badge, no long strip, and no heavy 3D extrusion.
      const badge=(position,phase)=>{
        const timing=phase===0?"so_0,du_5":phase===1?"so_5,du_5":"so_10";
        const anchor=position==="top"?"north_east":position==="middle"?"south_east":"south_west";
        const x=position==="top"?22:20;
        const y=position==="top"?24:22;
        const brandLayer="l_text:Arial_16_bold:"+brandText+",co_FFFFFF";
        const handleLayer="l_text:Arial_12_bold:"+encodeURIComponent("/ @"+creatorName)+",co_FFFFFF";
        const apply=(value,offsetY)=>
          value+"/fl_layer_apply,g_"+anchor+",x_"+x+",y_"+(y+offsetY)+",o_48,"+timing;
        return [
          apply(brandLayer,0),
          apply(handleLayer,19)
        ].join("/");
      };
      const watermarkedUrl=before+
        badge("top",0)+"/"+
        badge("middle",1)+"/"+
        badge("bottom",2)+
        "/f_mp4/"+cleanAfter.replace(/\.(mov|m4v|webm)(\?.*)?$/i,".mp4");

      const localPath=`${FileSystem.cacheDirectory}gen-live-watermarked-${String(post.id||Date.now()).replace(/[^a-zA-Z0-9_-]/g,"")}-${Date.now()}.mp4`;
      const downloaded=await FileSystem.downloadAsync(watermarkedUrl,localPath);
      const contentType=String(downloaded?.headers?.["Content-Type"]||downloaded?.headers?.["content-type"]||"").toLowerCase();
      const fileInfo=await FileSystem.getInfoAsync(downloaded?.uri||localPath);
      if(downloaded?.status!==200 || !downloaded?.uri || (contentType&&!contentType.includes("video")&&!contentType.includes("octet-stream")) || !fileInfo.exists || Number(fileInfo.size||0)<2048) {
        throw new Error("3D watermark wali video sahi format mein nahi mili. Bina watermark wali copy save nahi ki gayi.");
      }

      await MediaLibrary.saveToLibraryAsync(downloaded.uri);
      Alert.alert("Saved","3D GEN VIDEO LIVE aur @"+creatorName+" watermark ke saath video Gallery mein save ho gayi.");
    } catch(error) {
      Alert.alert("Download failed",error?.message||"3D watermark wali video download nahi ho saki.");
    } finally {
      setVideoDownloadBusy(false);
    }
  }

  function renderVideoDetails() {
    const post=selectedVideoDetails;
    if(!post) return <View style={styles.screen}/>;
    const uploadedAt=Number(post.createdAt||0);
    const uploadDate=uploadedAt?new Date(uploadedAt).toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"}):"Date not available";
    const uploadTime=uploadedAt?new Date(uploadedAt).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"}):"Time not available";
    const views=Object.keys(post.viewsByUser||{}).length;
    const likes=Number(likeCounts[post.id]??post.likes??0);
    const comments=Number(commentCounts[post.id]??0);
    const saves=Number(saveCounts[post.id]??0);
    const shares=Number(shareCounts[post.id]??0);
    const repostTotal=Number(repostCounts[post.id]??0);
    const engagement=views?Math.min(100,((likes+comments+saves+shares+repostTotal)/views)*100):0;
    const stat=(label,value,icon)=>(
      <View key={label} style={{width:"31%",backgroundColor:C.card2,borderRadius:14,padding:12,marginBottom:10}}>
        <Text style={{fontSize:19}}>{icon}</Text>
        <Text style={{color:C.white,fontSize:19,fontWeight:"900",marginTop:5}}>{Number(value||0).toLocaleString()}</Text>
        <Text style={{color:C.gray,fontSize:11,marginTop:3}}>{label}</Text>
      </View>
    );
    return (
      <View style={styles.screen}>
        <ScrollView removeClippedSubviews={false} contentContainerStyle={{padding:18,paddingBottom:30}} showsVerticalScrollIndicator={false}>
          <TouchableOpacity onPress={()=>setPage(videoDetailsReturnPage)} style={{paddingVertical:10,marginBottom:8}}>
            <Text style={{color:C.white,fontSize:18,fontWeight:"800"}} translate>‹ Back</Text>
          </TouchableOpacity>
          <Text style={{color:C.white,fontSize:25,fontWeight:"900"}} translate>Video details</Text>
          <Text style={{color:C.gray,fontSize:13,marginTop:5}}>Post by @{post.creator||"User"}</Text>
          <View style={{backgroundColor:C.card,borderRadius:16,padding:15,marginTop:18,borderWidth:1,borderColor:"#39334d"}}>
            <View style={{backgroundColor:C.card,borderRadius:14,padding:15,marginTop:12,borderWidth:1,borderColor:"#39334d"}}><Text style={{color:C.gray,fontSize:12,fontWeight:"800"}}>CONTENT AUTHENTICITY</Text><Text style={{color:C.white,fontSize:16,fontWeight:"900",marginTop:6}}>{post.aiContentLabel||post.aiContentClassification?.label||"Not yet verified"}</Text><Text style={{color:C.gray,fontSize:12,marginTop:5}}>AI confidence: {post.aiContentClassification?.confidence==null?"Not available":Math.round(post.aiContentClassification.confidence*100)+"%"}</Text><Text style={{color:C.gray,fontSize:12,marginTop:8}}>TECHNICAL VIDEO QUALITY</Text><Text style={{color:C.white,fontSize:16,fontWeight:"900",marginTop:5}}>{post.videoQualityAssessment?.score==null?"Not scored":post.videoQualityAssessment.score+"/100 · "+(post.videoQualityAssessment.level||"Scored")}</Text></View>
           <Text style={{color:C.gray,fontSize:12,fontWeight:"700"}} translate>UPLOADED DATE</Text>
            <Text style={{color:C.white,fontSize:17,fontWeight:"800",marginTop:5}}>{uploadDate}</Text>
            <Text style={{color:C.gray,fontSize:12,fontWeight:"700",marginTop:14}} translate>UPLOADED TIME</Text>
            <Text style={{color:C.white,fontSize:17,fontWeight:"800",marginTop:5}}>{uploadTime}</Text>
            <Text style={{color:C.gray,fontSize:12,marginTop:12}}>Post ID: {post.id}</Text>
          </View>
          <Text style={{color:C.white,fontSize:19,fontWeight:"900",marginTop:22,marginBottom:12}} translate>Analytics dashboard</Text>
          <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between"}}>
            {stat("Views",views,"▶")}
            {stat("Likes",likes,"♥")}
            {stat("Comments",comments,"💬")}
            {stat("Saves",saves,"▣")}
            {stat("Shares",shares,"↗")}
            {stat("Reposts",repostTotal,"🔁")}
          </View>
          <View style={{backgroundColor:C.card,borderRadius:14,padding:15,marginTop:2}}>
            <Text style={{color:C.gray,fontSize:12}} translate>ENGAGEMENT RATE (estimated)</Text>
            <Text style={{color:C.green,fontSize:24,fontWeight:"900",marginTop:4}}>{engagement.toFixed(1)}%</Text>
            <Text style={{color:C.gray,fontSize:11,marginTop:4}} translate>Interactions divided by recorded views. Yeh available app counts par mabni estimate hai.</Text>
          </View>
          {!!post.caption&&<View style={{marginTop:18}}><Text style={{color:C.gray,fontSize:12,fontWeight:"700"}} translate>CAPTION</Text><TranslatableText text={post.caption} style={{color:C.white,fontSize:14,marginTop:6}}/></View>}
          {!!post.videoUrl&&(
            <Button title={videoDownloadBusy?"Downloading...":"⬇ Download video with Gen Video Live watermark"} onPress={()=>downloadWatermarkedVideo(post)} disabled={videoDownloadBusy}/>
          )}
          {post.ownerId===user?.id&&<Button title="Delete this post" secondary onPress={()=>confirmDeletePost(post)}/>}
          <Text style={{color:C.gray,fontSize:11,marginTop:12}}>Download par watermark mein 👑 GEN VIDEO LIVE aur @{post.creator||username||"User"} ka naam lagaya jayega.</Text>
        </ScrollView>
      </View>
    );
  }

  function confirmDeletePost(post) {
    if(!post?.id || post.ownerId!==user?.id) {
      return Alert.alert("Delete unavailable","Aap sirf apni post delete kar sakte hain.");
    }

    Alert.alert(
      "Delete post?",
      "Kya aap waqai apni yeh post delete karna chahte hain? Yeh app se remove ho jayegi.",
      [
        {text:"Cancel",style:"cancel"},
        {
          text:"Delete",
          style:"destructive",
          onPress:async()=>{
            try {
              const response=await fetch(
                `${DATABASE_URL}/posts/${post.id}.json?auth=${encodeURIComponent(user.token)}`,
                {method:"DELETE"}
              );
              const result=await response.json().catch(()=>null);
              if(!response.ok) throw new Error(result?.error||"Post delete nahi hui.");
              setPosts(old=>old.filter(item=>item.id!==post.id));
              setLiked(old=>{const next={...old};delete next[post.id];return next;});
              setSaved(old=>{const next={...old};delete next[post.id];return next;});
              Alert.alert("Deleted","Aapki post app se delete ho gayi hai.");
            } catch(error) {
              Alert.alert("Delete failed",error.message||"Post delete nahi ho saki. Dobara try karein.");
            }
          }
        }
      ]
    );
  }

  async function toggleLike(id) {
    if(!user?.token){Alert.alert("Login required","Like karne ke liye Login ya Sign Up karein.");setGuestMode(false);return;}
    const wasLiked=!!liked[id];
    const nextValue=!wasLiked;

    setLiked(old=>({...old,[id]:nextValue}));
    setLikeCounts(old=>({...old,[id]:Math.max(0,(old[id]||0)+(nextValue?1:-1))}));

    if(id.startsWith("demo")) return;
    if(!user?.token) return;

    try {
      const url=`${DATABASE_URL}/userLikes/${user.id}/${id}.json?auth=${encodeURIComponent(user.token)}`;

      const patch={
        [`userLikes/${user.id}/${id}`]:nextValue?true:null,
        [`postEngagement/${id}/likes/${user.id}`]:nextValue?true:null
      };
      const response=await fetch(`${DATABASE_URL}/.json?auth=${encodeURIComponent(user.token)}`,{
        method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch)
      });
      if(!response.ok) throw new Error("Like save nahi hua.");
      if(nextValue) { const post=posts.find(item=>item.id===id); if(post?.ownerId) await createInboxNotification(post.ownerId,"like",{targetPostId:id,text:"Aapki video pasand ki."}); }
    } catch(error) {
      setLiked(old=>({...old,[id]:wasLiked}));
      setLikeCounts(old=>({...old,[id]:Math.max(0,(old[id]||0)+(wasLiked?1:-1))}));
      Alert.alert("Like Error","Like Firebase mein save nahi hua. Database Rules check karein.");
    }
  }

  async function toggleSave(id) {
    if(!user?.token){Alert.alert("Login required","Video save karne ke liye Login ya Sign Up karein.");setGuestMode(false);return;}
    const wasSaved=!!saved[id];
    const nextValue=!wasSaved;

    setSaved(old=>({...old,[id]:nextValue}));
    if(!id.startsWith("demo")) {
      setSaveCounts(old=>({...old,[id]:Math.max(0,(old[id]||0)+(nextValue?1:-1))}));
    }

    if(id.startsWith("demo")) return;
    if(!user?.token) return;

    try {
      const url=`${DATABASE_URL}/userSaves/${user.id}/${id}.json?auth=${encodeURIComponent(user.token)}`;

      const patch={
        [`userSaves/${user.id}/${id}`]:nextValue?true:null,
        [`postEngagement/${id}/saves/${user.id}`]:nextValue?true:null
      };
      const response=await fetch(`${DATABASE_URL}/.json?auth=${encodeURIComponent(user.token)}`,{
        method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch)
      });
      if(!response.ok) throw new Error("Save nahi hua.");
    } catch(error) {
      setSaved(old=>({...old,[id]:wasSaved}));
      setSaveCounts(old=>({...old,[id]:Math.max(0,(old[id]||0)+(wasSaved?1:-1))}));
      Alert.alert("Save Error","Video save nahi hui. Database Rules check karein.");
    }
  }

  async function recordFollowActivity(action,targetId) {
    const event=buildFollowActivityEvent({action,targetId,actorId:user?.id,now:Date.now()});
    if(!event||!user?.token) return;
    try {
      const response=await fetch(`${DATABASE_URL}/followEvents/${encodeURIComponent(user.id)}.json?auth=${encodeURIComponent(user.token)}`,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify(event)
      });
      if(!response.ok) console.log("FOLLOW RISK SIGNAL SAVE ERROR:",await response.text());
    } catch(error) {
      // Signal collection is best-effort and must never block normal follow actions.
      console.log("FOLLOW RISK SIGNAL ERROR:",error?.message||"unknown");
    }
  }

  async function toggleFollow(reel) {
    if(!user?.token){Alert.alert("Login required","Follow karne ke liye Login ya Sign Up karein.");setGuestMode(false);return;}
    if(!user?.token) return Alert.alert("Login required","Pehle login karein.");
    if(!reel.ownerId) return Alert.alert("Follow unavailable","Yeh demo creator connected nahi hai.");
    if(reel.ownerId===user.id) return Alert.alert("Follow","Aap apne account ko follow nahi kar sakte.");

    const creatorId=reel.ownerId;
    const wasFollowing=!!following[creatorId];

    try {
      const followerPath=`${DATABASE_URL}/followers/${creatorId}/${user.id}.json?auth=${encodeURIComponent(user.token)}`;
      const followingPath=`${DATABASE_URL}/following/${user.id}/${creatorId}.json?auth=${encodeURIComponent(user.token)}`;

      if(wasFollowing) {
        const a=await fetch(followerPath,{method:"DELETE"});
        const b=await fetch(followingPath,{method:"DELETE"});
        if(!a.ok||!b.ok) throw new Error("Unfollow failed");
        await recordFollowActivity("unfollow",creatorId);

        setFollowing(old=>{
          const updated={...old};
          delete updated[creatorId];
          return updated;
        });
      } else {
        const record={username,createdAt:Date.now()};
        const a=await fetch(followerPath,{
          method:"PUT",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify(record)
        });
        const b=await fetch(followingPath,{
          method:"PUT",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({username:reel.creator||"Creator",createdAt:Date.now()})
        });

        if(!a.ok||!b.ok) throw new Error("Follow failed");
        await recordFollowActivity("follow",creatorId);
        setFollowing(old=>({...old,[creatorId]:record}));
        await createInboxNotification(creatorId,"follow",{text:"Aapko follow karna shuru kiya."});
      }

      await loadFollowerCount();
    } catch(error) {
      Alert.alert("Follow Error","Firebase Database rules check karein.");
      await loadFollowing();
    }
  }

  async function chooseVideoFromGallery(addToTimeline=false) {
    setAddingToTimeline(!!addToTimeline);
    try {
      setGalleryLoading(true);
      setGalleryNextCursor(null);
      setGalleryHasNextPage(false);
      setGalleryAssets([]);
      setGallerySelectedIds(selectedCreateMedia.map(item=>item.id||item.uri));
      setCreateStep("gallery");
      const permission=await MediaLibrary.requestPermissionsAsync(false,["photo","video"]);
      if(!permission.granted) { setCreateStep("camera"); return Alert.alert("Permission","Gallery access allow karein."); }
      const result=await MediaLibrary.getAssetsAsync({first:150,mediaType:["photo","video"],sortBy:[["creationTime",false]]});
      setGalleryAssets(result.assets||[]);
      setGalleryNextCursor(result.endCursor||null);
      setGalleryHasNextPage(!!result.hasNextPage);
    } catch(error) {
      setCreateStep("camera");
      Alert.alert("Gallery Error",error.message||"Gallery load nahi ho saki.");
    } finally { setGalleryLoading(false); }
  }

  async function refreshGalleryAccess() {
    try {
      setGalleryLoading(true);
      let permission=await MediaLibrary.getPermissionsAsync(false,["photo","video"]);
      if(!permission.granted || permission.accessPrivileges==="limited") {
        permission=await MediaLibrary.requestPermissionsAsync(false,["photo","video"]);
      }
      if(permission.accessPrivileges==="limited" && typeof MediaLibrary.presentPermissionsPickerAsync==="function") {
        await MediaLibrary.presentPermissionsPickerAsync(["photo","video"]);
      }
      const result=await MediaLibrary.getAssetsAsync({
        first:150,
        mediaType:["photo","video"],
        sortBy:[["creationTime",false]]
      });
      setGalleryAssets(result.assets||[]);
      setGalleryNextCursor(result.endCursor||null);
      setGalleryHasNextPage(!!result.hasNextPage);
      if(!(result.assets||[]).length) {
        Alert.alert("Gallery access","Phone ki gallery mein abhi app ko koi media nazar nahi aa raha. Android Settings > Apps > Gen Video Live > Permissions mein Photos and videos ko Allow all karein.");
      }
    } catch(error) {
      Alert.alert("Gallery Error",error?.message||"Gallery access update nahi ho saka.");
    } finally {
      setGalleryLoading(false);
    }
  }

  async function loadMoreGalleryAssets() {
    if(galleryLoadingMore||!galleryHasNextPage||!galleryNextCursor) return;
    try {
      setGalleryLoadingMore(true);
      const result=await MediaLibrary.getAssetsAsync({
        first:150,
        after:galleryNextCursor,
        mediaType:["photo","video"],
        sortBy:[["creationTime",false]]
      });
      setGalleryAssets(old=>{
        const seen=new Set(old.map(item=>item.id||item.uri));
        return [...old,...(result.assets||[]).filter(item=>!seen.has(item.id||item.uri))];
      });
      setGalleryNextCursor(result.endCursor||null);
      setGalleryHasNextPage(!!result.hasNextPage);
    } catch(error) {
      Alert.alert("Gallery Error",error?.message||"Mazeed photos/videos load nahi ho sakin.");
    } finally {
      setGalleryLoadingMore(false);
    }
  }

  function toggleGalleryAsset(asset) {
    const key=asset.id||asset.uri;
    setGallerySelectedIds(old=>{
      if(old.includes(key)) return old.filter(id=>id!==key);
      if(old.length>=15) { Alert.alert("Selection limit","Ek baar mein zyada se zyada 15 photos/videos select kar sakte hain."); return old; }
      return [...old,key];
    });
  }

  async function openSystemFileManager() {
    try {
      // Open Android's full document browser; a single video is routed through the editor before posting.
      const result=await DocumentPicker.getDocumentAsync({
        type:"*/*", multiple:true, copyToCacheDirectory:true
      });
      if(result.canceled||!result.assets?.length) return;
      const picked=result.assets.map((asset,index)=>{
        const name=String(asset.name||"").toLowerCase();
        const mime=String(asset.mimeType||"").toLowerCase();
        const isVideo=mime.startsWith("video/")||/\.(mp4|mov|m4v|webm|3gp|mkv)$/.test(name);
        const isImage=mime.startsWith("image/")||/\.(jpg|jpeg|png|webp|gif|heic|heif)$/.test(name);
        if(!isVideo&&!isImage) return null;
        return {
          id:(asset.name||"media")+"-"+index+"-"+Date.now(),
          uri:asset.uri,originalUri:asset.uri,
          type:isVideo?"video":"image",
          mimeType:mime||(isVideo?"video/mp4":"image/jpeg"),
          fileName:asset.name||"Selected media",
          duration:asset.duration||0
        };
      }).filter(Boolean);
      if(!picked.length) return Alert.alert("Media not supported","Downloads se JPG, PNG, MP4 ya MOV photo/video select karein.");
      const videos=picked.filter(item=>item.type==="video");
      const photos=picked.filter(item=>item.type==="image");
      setSelectedCreateMedia(picked.slice(0,15));
      setCreatePhotos(photos.slice(0,15));
      setSelectedVideo(videos[0]||null);
      setSelectedTimelineIndex(0);
      setGallerySelectedIds([]);
      setCreateStep(videos.length===1 && photos.length===0 ? "editor" : "selected");
    } catch(error) {
      Alert.alert("File Manager",error.message||"Android File Manager open nahi ho saka.");
    }
  }

  async function continueFromGallery() {
    const selectedAssets=gallerySelectedIds.map(id=>galleryAssets.find(asset=>(asset.id||asset.uri)===id)).filter(Boolean);
    if(!selectedAssets.length) return Alert.alert("Select media","Pehle gallery se photo ya video select karein.");
    try {
      const picked=await Promise.all(selectedAssets.map(async asset=>{
        let resolvedUri=asset.uri;
        try {
          const info=await MediaLibrary.getAssetInfoAsync(asset,{shouldDownloadFromNetwork:true});
          resolvedUri=info?.localUri||info?.uri||asset.uri;
        } catch(error) {
          console.log("MEDIA LOCAL URI FALLBACK:",error?.message||error);
        }
        return {
          id:asset.id,uri:resolvedUri,originalUri:asset.uri,type:asset.mediaType==="video"?"video":"image",
          mimeType:asset.mediaType==="video"?"video/mp4":"image/jpeg",fileName:asset.filename,duration:asset.duration
        };
      }));
      const videos=picked.filter(asset=>asset.type==="video"),photos=picked.filter(asset=>asset.type==="image");
      if(selectedSound && !addingToTimeline) {
        if(videos.length) {
          const soundVideo=videos[0];
          setSelectedCreateMedia([soundVideo]); setCreatePhotos([]); setSelectedVideo(soundVideo);
          setSelectedTimelineIndex(0); setAddingToTimeline(false); setOriginalVideoVolume(0);
        } else if(photos.length) {
          setSelectedCreateMedia(photos); setCreatePhotos(photos); setSelectedVideo(null);
          setSelectedTimelineIndex(0); setAddingToTimeline(false);
        } else {
          return Alert.alert("Media required","Song ke saath photo ya video select karein.");
        }
        await stopCameraSelectedSound(); setCreateStep("selected");
      } else if(addingToTimeline) {
        setSelectedCreateMedia(old=>{const merged=[...old,...picked.filter(item=>!old.some(existing=>existing.uri===item.uri||existing.id===item.id))];setSelectedTimelineIndex(Math.max(0,merged.length-1));return merged.slice(0,15);});
        setCreatePhotos(old=>[...old,...photos.filter(item=>!old.some(existing=>existing.uri===item.uri||existing.id===item.id))]);
        if(videos.length)setSelectedVideo(old=>old||videos[0]);
        setAddingToTimeline(false);
        setCreateStep("selected");
      } else {
        setSelectedCreateMedia(picked); setCreatePhotos(photos); setSelectedVideo(videos[0]||null); setSelectedTimelineIndex(0); setAddingToTimeline(false);
        // A single selected video opens straight into the editor; photo-only selections
        // stay on the existing photo/post flow until still-image timeline editing is supported.
        setCreateStep(videos.length===1 && photos.length===0 ? "editor" : "selected");
      }
    } catch(error) {
      Alert.alert("Media preview",error?.message||"Selected media open nahi ho saka.");
    }
  }

  async function startCameraSelectedSound() {
    if(!selectedSound) return;
    if(!selectedSoundAudioUrl) throw new Error("Selected song ka MP3 URL nahi mila. Audio Library se song dobara select karein.");
    const audioExtension=/\.(mp3|m4a|aac|wav|ogg)(?:[?#]|$)/i.exec(selectedSoundAudioUrl)?.[1]?.toLowerCase()||"mp3";
    const audioPath=`${FileSystem.cacheDirectory}camera-selected-sound-${Date.now()}.${audioExtension}`;
    const downloaded=await FileSystem.downloadAsync(selectedSoundAudioUrl,audioPath);
    if(!downloaded?.uri) throw new Error("Selected song download nahi ho saka.");
    await Audio.setAudioModeAsync({
      allowsRecordingIOS:true,
      playsInSilentModeIOS:true,
      shouldDuckAndroid:false,
      playThroughEarpieceAndroid:false
    });
    const loaded=await Audio.Sound.createAsync(
      {uri:audioPath},
      {shouldPlay:true,isLooping:true,volume:Math.max(0,Math.min(100,selectedSoundVolume))/100}
    );
    cameraSelectedSoundRef.current=loaded.sound;
    const status=await loaded.sound.getStatusAsync();
    if(!status.isLoaded||!status.isPlaying) throw new Error("Selected sound camera recording ke liye play nahi hua.");
  }

  async function stopCameraSelectedSound() {
    const sound=cameraSelectedSoundRef.current;
    cameraSelectedSoundRef.current=null;
    if(sound) {
      try { await sound.stopAsync(); } catch(e) {}
      try { await sound.unloadAsync(); } catch(e) {}
    }
    try {
      await Audio.setAudioModeAsync({allowsRecordingIOS:false,playsInSilentModeIOS:true,shouldDuckAndroid:false,playThroughEarpieceAndroid:false});
    } catch(e) {}
  }

  async function recordVideo() {
    if(recordingLockRef.current || isRecording) return;
    if(!cameraPermissionGranted) {
      try {
        const result=await Camera.requestCameraPermissionsAsync();
        setCameraPermissionGranted(!!result.granted);
        if(!result.granted) return Alert.alert("Permission","Camera permission allow karein.");
      } catch(error) {
        return Alert.alert("Camera Error",error.message||"Camera permission nahi mili.");
      }
    }
    if(!microphonePermissionGranted) {
      try {
        const result=await Camera.requestMicrophonePermissionsAsync();
        setMicrophonePermissionGranted(!!result.granted);
        if(!result.granted) return Alert.alert("Permission","Video ki awaaz record karne ke liye microphone permission allow karein.");
      } catch(error) {
        return Alert.alert("Microphone Permission",error.message||"Microphone permission nahi mili.");
      }
    }
    if(!cameraRef.current) return Alert.alert("Camera","Camera abhi ready nahi hai. Ek second baad dobara try karein.");
    if(recordingLockRef.current || isRecording) return;
    recordingLockRef.current=true;
    try {
      if(cameraTimerEnabled && cameraTimerDelay>0) {
        for(let remaining=cameraTimerDelay;remaining>0;remaining--) {
          setCameraCountdown(remaining);
          await new Promise(resolve=>setTimeout(resolve,1000));
        }
        setCameraCountdown(null);
      }
      // Selected MP3 plays through the speaker, while CameraView mute disables microphone audio.
      // The MP3 is attached as the only audio track during export; camera sound is never mixed in.
      await stopCameraSelectedSound();
      if(selectedSound) await startCameraSelectedSound();
      setRecordingSeconds(0);
      setCameraRecordingComplete(false);
      setIsRecording(true);
      const recordingStartedAt=Date.now();
      if(recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current=setInterval(()=>setRecordingSeconds(Math.min(recordingDurationLimit,Math.floor((Date.now()-recordingStartedAt)/1000))),250);
      const result=await cameraRef.current.recordAsync({maxDuration:recordingDurationLimit});
      if(recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current=null;
      setIsRecording(false);
      await stopCameraSelectedSound();
      if(result?.uri) {
        const recorded={uri:result.uri,type:"video",mimeType:"video/mp4",fileName:"gen-live-recording-"+Date.now()+".mp4",audioRecordedWithCamera:false};
        setSelectedVideo(recorded);
        setSelectedCreateMedia(old=>[recorded,...old.filter(item=>item.uri!==recorded.uri)].slice(0,15));
        setCameraRecordingComplete(false);
        setCreateStep("editor");
      }
    } catch(error) {
      setCameraCountdown(null);
      if(recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current=null;
      setIsRecording(false);
      await stopCameraSelectedSound();
      Alert.alert("Recording Error",error.message||"Video record nahi ho saki.");
    } finally {
      recordingLockRef.current=false;
    }
  }

  async function captureCameraPhoto() {
    if(isRecording) return Alert.alert("Recording","Pehle video recording stop karein.");
    if(!cameraRef.current) return Alert.alert("Camera","Camera abhi ready nahi hai.");
    try {
      const photo=await cameraRef.current.takePictureAsync({quality:0.9,skipProcessing:false});
      if(!photo?.uri) throw new Error("Photo capture nahi hui.");
      const captured={uri:photo.uri,type:"image",mimeType:"image/jpeg",fileName:"gen-live-photo-"+Date.now()+".jpg"};
      setCreatePhotos(old=>[captured,...old.filter(item=>item.uri!==captured.uri)]);
      setSelectedCreateMedia(old=>[captured,...old.filter(item=>item.uri!==captured.uri)].slice(0,15));
      setSelectedVideo(null);
      setCreateStep("post");
    } catch(error) {
      Alert.alert("Photo Error",error?.message||"Photo capture nahi ho saki.");
    }
  }

  function stopCameraRecording() {
    if(!recordingLockRef.current) return;
    if(recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    recordingTimerRef.current=null;
    try { cameraRef.current?.stopRecording(); }
    catch(error) { Alert.alert("Recording Error",error.message||"Recording stop nahi hui."); }
  }

  // Profile photo picker
  async function chooseProfileImage() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted)
        return Alert.alert("Permission","Gallery permission allow karein.");

      const result=await ImagePicker.launchImageLibraryAsync({
        mediaTypes:["images"],
        allowsEditing:true,
        aspect:[1,1],
        quality:0.8
      });

      if(!result.canceled&&result.assets?.length) {
        setEditProfileImage(result.assets[0].uri);
      }
    } catch(error) {
      Alert.alert("Image Picker Error",error.message||"Profile image select nahi hui.");
    }
  }

  // Cover photo picker
  async function chooseCoverImage() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted)
        return Alert.alert("Permission","Gallery permission allow karein.");

      const result=await ImagePicker.launchImageLibraryAsync({
        mediaTypes:["images"],
        allowsEditing:true,
        aspect:[16,9],
        quality:0.8
      });

      if(!result.canceled&&result.assets?.length) {
        setEditCoverImage(result.assets[0].uri);
        setEditCoverVideoUrl("");
      }
    } catch(error) {
      Alert.alert("Image Picker Error",error.message||"Cover image select nahi hui.");
    }
  }

  async function chooseCoverVideo() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted) return Alert.alert("Permission","Gallery permission allow karein.");
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["videos"],allowsEditing:false,quality:1,videoMaxDuration:600});
      if(!result.canceled&&result.assets?.length) {
        setEditCoverVideoUrl(result.assets[0].uri);
        setEditCoverImage("");
      }
    } catch(error) { Alert.alert("Cover Video Error",error.message||"Cover video select nahi hui."); }
  }

  function chooseCoverFromMyVideos() {
    const ownVideos=(myPosts||[]).filter(post=>post.ownerId===user?.id&&post.videoUrl);
    if(!ownVideos.length) return Alert.alert("My Videos","Aapki profile par abhi koi uploaded video nahi hai. Gallery se video select kar sakte hain.");
    Alert.alert("Choose profile video","Apni uploaded video ko profile cover banayein.",[
      ...ownVideos.slice(0,6).map(post=>({text:(post.caption||post.title||"My video").slice(0,38),onPress:()=>{setEditCoverVideoUrl(post.videoUrl);setEditCoverImage("");}})),
      {text:"Cancel",style:"cancel"}
    ]);
  }

  async function choosePostCoverImage() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted) return Alert.alert("Permission","Gallery permission allow karein.");
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,aspect:[16,9],quality:0.85});
      if(!result.canceled && result.assets?.length) setPostCoverImage(result.assets[0].uri);
    } catch(error) { Alert.alert("Cover Error",error.message||"Cover select nahi hui."); }
  }

  async function chooseAllMediaForPost() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted) return Alert.alert("Permission","Gallery permission allow karein.");
      const result=await ImagePicker.launchImageLibraryAsync({
        mediaTypes:["images","videos"], allowsMultipleSelection:true,
        selectionLimit:10, quality:1
      });
      if(!result.canceled && result.assets?.length) {
        const videos=result.assets.filter(asset=>asset.type==="video" || asset.mimeType?.startsWith("video/"));
        const photos=result.assets.filter(asset=>asset.type==="image" || asset.mimeType?.startsWith("image/"));
        if(videos.length) setSelectedVideo(videos[0]);
        setCreatePhotos(photos);
        if(videos.length>1) Alert.alert("Media selected",`${videos.length} videos aur ${photos.length} photos select huin. Upload ke liye pehli video use hogi.`);
      }
    } catch(error) { Alert.alert("Gallery Error",error.message||"Media select nahi ho saka."); }
  }

  async function choosePhotosForPost() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted) return Alert.alert("Permission","Gallery permission allow karein.");
      const result=await ImagePicker.launchImageLibraryAsync({
        mediaTypes:["images"], allowsMultipleSelection:true, quality:0.9, selectionLimit:10
      });
      if(!result.canceled && result.assets?.length) setCreatePhotos(result.assets);
    } catch(error) { Alert.alert("Gallery Error",error.message||"Photos select nahi ho sakin."); }
  }

  function nextCreateStep(step) { setCreateStep(step); }

  function getVideoFileName(asset) {
    if(asset.fileName) return asset.fileName;
    const extension=asset.mimeType?.includes("quicktime")?"mov":"mp4";
    return `gen-video-${Date.now()}.${extension}`;
  }

  // Upload-page technical pre-checks. Copyright fingerprinting and visual AI moderation
  // require a connected server provider; these local scores are not copyright verdicts.
  async function runUploadPrechecks(overrides={}) {
    const checkAudio=overrides.copyright??audioCopyrightCheckEnabled;
    const checkVideo=overrides.videoQuality??videoQualityCheckEnabled;
    if(!selectedVideo?.uri) return false;
    if(precheckRunning) return false;
    setPrecheckRunning(true);
    if(checkAudio) setAudioPrecheck({status:"checking",message:"Audio track check ho raha hai..."}); else setAudioPrecheck(null);
    if(checkVideo) setVideoPrecheck({status:"checking",message:"Video technical quality check ho raha hai..."}); else setVideoPrecheck(null);
    let qualityPassed=!checkVideo;
    try {
      if(checkAudio) {
        if(!MediaEngine.isAvailable()) {
          setAudioPrecheck({status:"unavailable",score:null,message:"Audio track verify nahi ho saka. Native audio checker available nahi hai."});
        } else {
          const audioPath=`${FileSystem.cacheDirectory}precheck-audio-${Date.now()}.m4a`;          await MediaEngine.extractAudio(selectedVideo.uri,audioPath);
          const audioInfo=await FileSystem.getInfoAsync(audioPath);
          const audioBytes=Number(audioInfo?.size||0);
          const seconds=Math.max(1,Number(selectedVideo.duration)||1);
          const bytesPerSecond=audioBytes/seconds;
          const audioScore=audioBytes>1024?Math.max(1,Math.min(100,Math.round(55+Math.min(45,bytesPerSecond/180)))):0;
          setAudioPrecheck({status:audioScore>=45?"passed":"warning",score:audioScore,audioBytes,message:audioScore>=45?"Audio track mil gaya. Technical audio check complete.":"Audio track bohat chhota ya khamosh ho sakta hai."});
        }
      }
      if(checkVideo) {
        let videoScore=35;
        const width=Number(selectedVideo.width||0),height=Number(selectedVideo.height||0);
        const duration=Math.max(0,Number(selectedVideo.duration)||0);
        const info=await FileSystem.getInfoAsync(selectedVideo.uri);
        const size=Number(info?.size||selectedVideo.fileSize||0);
        if(width>=1920||height>=1920) videoScore+=35;
        else if(width>=1280||height>=1280) videoScore+=28;
        else if(width>=720||height>=720) videoScore+=20;
        else if(width>=480||height>=480) videoScore+=10;
        if(size>0&&duration>0) {
          const mbPerMinute=(size/1048576)/(duration/60);
          videoScore+=mbPerMinute>=5?20:mbPerMinute>=2?14:mbPerMinute>=0.7?8:2;
        }
        if(duration>=3&&duration<=180) videoScore+=10;
        let thumbnailVerified=false;
        try { const thumb=await VideoThumbnails.getThumbnailAsync(selectedVideo.uri,{time:0,quality:0.4}); thumbnailVerified=!!thumb?.uri; } catch(e) {}
        if(thumbnailVerified) videoScore+=5;
        videoScore=Math.max(1,Math.min(100,videoScore));
        qualityPassed=videoScore>=65;
        setVideoPrecheck({status:qualityPassed?"passed":"warning",score:videoScore,width,height,size,duration,message:qualityPassed?"Video technical quality check complete.":"Video resolution, duration ya file quality kam ho sakti hai."});
      }
    } catch(error) {
      if(checkAudio) setAudioPrecheck(old=>old?.status==="passed"?old:{status:"warning",score:null,message:"Audio track check complete nahi ho saka: "+(error.message||"Unknown error")});
      if(checkVideo) {
        qualityPassed=false;
        setVideoPrecheck({status:"error",score:null,message:"Video quality check complete nahi ho saka: "+(error.message||"Unknown error")});
      }
    } finally {
      setPrecheckRunning(false);
    }
    return qualityPassed;
  }
  // Cloudinary video upload
  function uploadToCloudinary(formData) {
    return new Promise((resolve,reject)=>{
      const xhr=new XMLHttpRequest();

      xhr.open(
        "POST",
        `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/video/upload`
      );

      xhr.timeout=10*60*1000;

      xhr.upload.onprogress=(event)=>{
        if(event.lengthComputable) {
          const percent=Math.min(95,Math.round((event.loaded/event.total)*95));
          setUploadProgress(percent);
          const bucket=Math.floor(percent/10);
          if(bucket>lastUploadNoticeBucket||percent===100) {
            lastUploadNoticeBucket=bucket;
            updateUploadNotification("Gen Video Live upload","Video upload ho rahi hai: "+percent+"%");
          }
        }
      };

      xhr.onload=()=>{
        let data={};
        try {
          data=JSON.parse(xhr.responseText||"{}");
        } catch(e) {
          reject(new Error("Cloudinary ka response samajh nahi aaya."));
          return;
        }

        if(xhr.status>=200&&xhr.status<300&&data.secure_url) {
          resolve(data);
        } else {
          reject(new Error(
            data?.error?.message||`Cloudinary upload failed. Status: ${xhr.status}`
          ));
        }
      };

      xhr.onerror=()=>reject(new Error("Internet connection error. Upload complete nahi hui."));
      xhr.ontimeout=()=>reject(new Error("Upload mein bohat waqt lag gaya. Dobara try karein."));
      xhr.onabort=()=>reject(new Error("Upload cancel ho gayi."));
      xhr.send(formData);
    });
  }

  // Cloudinary image upload for profile and cover photos
  async function uploadMagicMediaToCloudinary(uri,mediaType) {
    const isVideo=mediaType==="Video";
    const endpoint=isVideo?"video":"image";
    const formData=new FormData();
    formData.append("file",{uri,name:"magic-"+Date.now()+(isVideo?".mp4":".jpg"),type:isVideo?"video/mp4":"image/jpeg"});
    formData.append("upload_preset",UPLOAD_PRESET);
    const response=await fetch("https://api.cloudinary.com/v1_1/"+CLOUD_NAME+"/"+endpoint+"/upload",{method:"POST",body:formData});
    const data=await response.json();
    if(!response.ok||!data.secure_url) throw new Error(data?.error?.message||"Media upload nahi ho saki.");
    return data.secure_url;
  }

  async function uploadImageToCloudinary(uri,label) {
    const formData=new FormData();

    formData.append("file",{
      uri,
      name:`${label}-${Date.now()}.jpg`,
      type:"image/jpeg"
    });

    formData.append("upload_preset",UPLOAD_PRESET);

    const response=await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
      {
        method:"POST",
        body:formData
      }
    );

    const data=await response.json();

    if(!response.ok||!data.secure_url) {
      throw new Error(data?.error?.message||"Image Cloudinary par upload nahi hui.");
    }

    return data.secure_url;
  }

  function saveCurrentDraft() {
    if(!selectedVideo?.uri && !caption.trim() && !createPhotos.length) {
      return Alert.alert("Empty Draft","Pehle video, photos ya caption add karein.");
    }
    const draft={
      id:`draft-${Date.now()}`, video:selectedVideo, caption, privacy, photos:createPhotos,
      cover:postCoverImage, hashtags:postHashtags, mention:postMention,
      postLocation, link:postLink, sound:selectedSound, savedAt:Date.now()
    };
    setDrafts(old=>[draft,...old]);
    Alert.alert("Draft saved","Aapka video Profile ke Drafts section mein save ho gaya hai.");
    setProfileTab("Drafts");
    setSelectedProfileId(null);
    setPage("Profile");
    setCreateStep("camera");
  }

  function openDrafts() {
    if(!drafts.length) return Alert.alert("Drafts","Abhi koi draft save nahi hai.");
    Alert.alert("Your Drafts",`${drafts.length} draft(s) saved in this session.`,[
      ...drafts.slice(0,4).map((draft,index)=>({
        text:`${index+1}. ${draft.caption?.trim()?.slice(0,24)||draft.video?.fileName||"Untitled draft"}`,
        onPress:()=>{
          setSelectedVideo(draft.video||null); setCaption(draft.caption||"");
          setPrivacy(draft.privacy||"Public"); setCreatePhotos(draft.photos||[]);
          setPostCoverImage(draft.cover||null); setPostHashtags(draft.hashtags||"");
          setPostMention(draft.mention||""); setPostLocation(draft.postLocation||"");
          setPostLink(draft.link||""); setSelectedSound(draft.sound||"");
          setCreateStep("post");
        }
      })),
      {text:"Close",style:"cancel"}
    ]);
  }

  function showUploadToast(message) {
    setUploadToastMessage(message);
    if(uploadToastTimerRef.current) clearTimeout(uploadToastTimerRef.current);
    uploadToastTimerRef.current=setTimeout(()=>setUploadToastMessage(""),3500);
  }

  async function generatePostDescription() {
    const titleSeed=String(postTitle||"").trim();
    const descriptionSeed=String(caption||"").trim();
    const topic=titleSeed||descriptionSeed;
    if(!topic) return Alert.alert("AI Description","Pehle Title box mein apne video ka mukhtalif topic/title likhein.");
    if(generatingDescription) return;
    setGeneratingDescription(true);
    try {
      const response=await fetch(AI_TRANSCRIBE_API_URL,{
        method:"POST",cache:"no-store",headers:{"Content-Type":"application/json","Cache-Control":"no-cache"},
        body:JSON.stringify({action:"generate-description",title:topic,idea:"",requestId:String(Date.now())+"-"+Math.random().toString(36).slice(2,9)})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok || !String(data.description||"").trim()) throw new Error(data?.error||"AI description generate nahi ho saki.");
      setPostTitle(titleSeed||String(data.title||topic).trim());
      setCaption(String(data.description).trim());
      if(Array.isArray(data.hashtags) && data.hashtags.length) setPostHashtags(data.hashtags.join(" "));
      Alert.alert("AI Description Ready","Aapke likhe hue title ke mutabiq nayi description aur hashtags tayyar hain.");
    } catch(error) {
      Alert.alert("AI Description",String(error?.message||"AI description generate nahi ho saki.").slice(0,260));
    } finally { setGeneratingDescription(false); }
  }

  async function uploadVideoPost() {
    if(!user?.token) return Alert.alert("Login required","Pehle login karein.");
    if(!selectedVideo?.uri && !createPhotos.length) return Alert.alert("Media required","Pehle kam az kam ek photo ya video select karein.");
    if(!caption.trim()) return Alert.alert("Caption required","Apni post ka caption likhein.");
    if(uploading) return;

    // Reuse the saved native job after a permanent failure; its Cloudinary upload is not repeated.
    const pendingBackgroundRaw=await AsyncStorage.getItem("genVideoLive.pendingBackgroundUpload.v1");
    if(pendingBackgroundRaw) {
      let pendingBackground=null;
      try{pendingBackground=JSON.parse(pendingBackgroundRaw);}catch(e){}
      if(pendingBackground?.jobId) {
        const oldStatus=await getBackgroundVideoUploadStatus(pendingBackground.jobId);
        if(oldStatus?.status==="failed"||oldStatus?.status==="cancelled") {
          setUploading(true);
          setUploadFailed(false);
          setUploadError("");
          setUploadProgress(Math.max(0,Number(oldStatus.progress||0)));
          setUploadStage("Pichli upload dobara shuru ho rahi hai...");
          setPage("Home");
          try {
            await retryBackgroundVideoUpload(pendingBackground.jobId,user.token);
            let retryStatus=null;
            for(let attempt=0;attempt<3600;attempt++) {
              retryStatus=await getBackgroundVideoUploadStatus(pendingBackground.jobId);
              if(!retryStatus) throw new Error("Background retry ka status nahi mil raha.");
              setUploadProgress(Math.max(0,Math.min(99,Number(retryStatus.progress||0))));
              setUploadStage(retryStatus.stage||"Background upload retry ho rahi hai...");
              if(retryStatus.status==="completed") break;
              if(retryStatus.status==="failed"||retryStatus.status==="cancelled") throw new Error(retryStatus.error||"Retry fail ho gayi.");
              await new Promise(resolve=>setTimeout(resolve,1500));
            }
            if(retryStatus?.status!=="completed") throw new Error("Upload abhi pending hai. Home par progress check karein.");
            const retryMetadata=(()=>{try{return JSON.parse(retryStatus.postData||"{}");}catch(e){return {};}})();
            const retryPost={...retryMetadata,id:retryStatus.postId,videoUrl:retryStatus.cloudinaryUrl,originalAudioUrl:getVideoAudioMp3Url(retryStatus.cloudinaryUrl),cloudinaryPublicId:retryStatus.cloudinaryPublicId,resourceType:"video",format:retryStatus.format||"",duration:Number(retryStatus.duration||0)};
            setPosts(old=>[retryPost,...old.filter(item=>item.id!==retryPost.id)]);
            await AsyncStorage.removeItem("genVideoLive.pendingBackgroundUpload.v1");
            setUploading(false);
            setUploadProgress(100);
            setUploadStage("");
            setUploadFailed(false);
            setUploadError("");
            await loadPosts();
            showUploadToast("Uploaded Complete");
          } catch(retryError) {
            setUploading(false);
            setUploadFailed(true);
            setUploadError(retryError?.message||"Upload retry fail ho gayi.");
            setUploadStage("Upload failed");
          }
          return;
        }
      }
    }

    // Gallery assets report duration in seconds; tolerate millisecond-based pickers too.
    const selectedDurationRaw = Number(selectedVideo?.duration || 0);
    const selectedDurationSeconds = selectedDurationRaw > 1000
      ? selectedDurationRaw / 1000
      : selectedDurationRaw;
    // Video posting par duration ki 10–30 second ki pabandi nahi hai.
    // Camera recording ke upar dikhne wale 10/15/20/25/30 second presets alag hain aur unchanged rahenge.

    let uploadFinishedSuccessfully=false;
    setUploadFailed(false);
    setUploadError("");
    setUploading(true);
    setUploadProgress(0);
    setUploadStage(selectedVideo?.uri?"Video aur photos upload shuru ho rahe hain...":"Photos upload shuru ho rahi hain...");
    setPage("Home");

    let cloudinaryUploaded=false;
    let backgroundVideoUploadUri="";
    // All uploaded videos must pass the server-side AI authenticity and safety gate before publishing.
      // The legacy native background path writes posts directly and therefore bypasses that gate.
      const useNativeBackgroundUpload=false;

    try {
      lastUploadNoticeBucket=-1;
      await updateUploadNotification("Gen Video Live upload shuru","Video upload ho rahi hai: 0%");
      let cloudData=null;
      let generatedPhotoMusicVideo=false;
      if(selectedVideo?.uri) {
      const formData=new FormData();
      let videoUploadUri=selectedVideo.uri;
      if(selectedSound && !selectedVideo.audioRecordedWithCamera) {
        if(!MediaEngine.isAvailable()) throw new Error("Audio mixing module native APK mein available nahi hai. Naya Android build zaroori hai.");
        setUploadStage("Selected MP3 ko video ka akela audio track banaya ja raha hai...");
        let selectedAudioUri="";
        if(selectedSoundAudioUrl) {
          const audioExtension=/\.(mp3|m4a|aac|wav|ogg)(?:[?#]|$)/i.exec(selectedSoundAudioUrl)?.[1]?.toLowerCase()||"mp3";
          const audioPath=`${FileSystem.cacheDirectory}selected-sound-${Date.now()}.${audioExtension}`;
          const audioDownload=await FileSystem.downloadAsync(selectedSoundAudioUrl,audioPath);
          if(!audioDownload?.uri) throw new Error("Selected MP3 audio download nahi ho saka.");
          selectedAudioUri=audioDownload.uri;
        } else if(soundSourceVideoUrl) {
          const sourceVideoPath=`${FileSystem.cacheDirectory}sound-source-${Date.now()}.mp4`;
          const sourceDownload=await FileSystem.downloadAsync(soundSourceVideoUrl,sourceVideoPath);
          if(!sourceDownload?.uri) throw new Error("Selected sound ka source video download nahi ho saka.");
          selectedAudioUri=`${FileSystem.cacheDirectory}selected-sound-${Date.now()}.m4a`;
          await MediaEngine.extractAudio(sourceDownload.uri,selectedAudioUri);
        } else {
          throw new Error("Selected sound ka audio URL nahi mila. Audio Library se song dobara select karein.");
        }
        const mixedOutputPath=`${FileSystem.cacheDirectory}gen-live-mixed-${Date.now()}.mp4`;
        const mixDuration=selectedDurationSeconds||30;
        const outputWidth=Number(selectedVideo.width)>0?Math.round(Number(selectedVideo.width)):1080;
        const outputHeight=Number(selectedVideo.height)>0?Math.round(Number(selectedVideo.height)):1920;
        const mixedResult=await MediaEngine.composeCompositeVideo({
          outputUri:mixedOutputPath,
          width:outputWidth,
          height:outputHeight,
          frameRate:30,
          quality:"high",
          enablePassthrough:false,
          tracks:[
            {
              type:"video",
              clips:[{
                uri:selectedVideo.uri,
                startTime:0,
                duration:mixDuration,
                resizeMode:"cover",
                volume:0
              }]
            },
            {
              type:"audio",
              clips:[{
                uri:selectedAudioUri,
                startTime:0,
                duration:mixDuration,
                volume:Math.max(0,Math.min(100,selectedSoundVolume))/100
              }]
            }
          ]
        });
        if(!mixedResult) throw new Error("Selected sound wali video tayyar nahi ho saki.");
        videoUploadUri=mixedResult;
      }
      backgroundVideoUploadUri=videoUploadUri;

      formData.append("file",{
        uri:videoUploadUri,
        name:videoUploadUri===selectedVideo.uri?getVideoFileName(selectedVideo):`gen-live-mixed-${Date.now()}.mp4`,
        type:videoUploadUri===selectedVideo.uri?(selectedVideo.mimeType||"video/mp4"):"video/mp4"
      });

      formData.append("upload_preset",UPLOAD_PRESET);

      setUploadStage("Video Cloudinary par upload ho rahi hai...");

      if(useNativeBackgroundUpload) {
        setUploadStage("Android background upload queue tayyar ho rahi hai...");
      } else {
        cloudData=await uploadToCloudinary(formData);
        cloudinaryUploaded=true;
      }
      // Cloudinary duration ko record karein, lekin post ko duration ki wajah se reject na karein.
      }

      else if(!selectedVideo?.uri && createPhotos.length && selectedSound) {
        if(!MediaEngine.isAvailable()) throw new Error("Photo music video banane ke liye media engine native APK mein available nahi hai.");
        if(!selectedSoundAudioUrl) throw new Error("Selected song ka MP3 URL nahi mila. Audio Library se song dobara select karein.");
        setUploadStage("Photo aur poora song mila kar video ban rahi hai...");
        const audioExtension=/\\.(mp3|m4a|aac|wav|ogg)(?:[?#]|$)/i.exec(selectedSoundAudioUrl)?.[1]?.toLowerCase()||"mp3";
        const audioPath=`${FileSystem.cacheDirectory}photo-music-${Date.now()}.${audioExtension}`;
        const audioDownload=await FileSystem.downloadAsync(selectedSoundAudioUrl,audioPath);
        if(!audioDownload?.uri) throw new Error("Selected song download nahi ho saka.");
        const audioInfo=await Audio.Sound.createAsync({uri:audioDownload.uri},{shouldPlay:false});
        const audioStatus=await audioInfo.sound.getStatusAsync();
        const songDuration=Math.max(1,Math.ceil((audioStatus.durationMillis||0)/1000));
        await audioInfo.sound.unloadAsync();
        if(!songDuration||songDuration<1) throw new Error("Song ki duration read nahi ho saki.");
        const photo=createPhotos[0];
        const outputPath=`${FileSystem.cacheDirectory}gen-live-photo-song-${Date.now()}.mp4`;
        const composed=await MediaEngine.composeCompositeVideo({
          outputUri:outputPath,width:1080,height:1920,frameRate:30,quality:"high",enablePassthrough:false,
          tracks:[
            {type:"image",clips:[{uri:photo.uri,startTime:0,duration:songDuration,resizeMode:"cover"}]},
            {type:"audio",clips:[{uri:audioDownload.uri,startTime:0,duration:songDuration,volume:Math.max(0,Math.min(100,selectedSoundVolume))/100}]}
          ]
        });
        if(!composed) throw new Error("Photo aur song ki video export nahi ho saki.");
        const photoVideoForm=new FormData();
        photoVideoForm.append("file",{uri:composed,name:"gen-live-photo-song.mp4",type:"video/mp4"});
        photoVideoForm.append("upload_preset",UPLOAD_PRESET);
        setUploadStage("Photo music video Cloudinary par upload ho rahi hai...");
        cloudData=await uploadToCloudinary(photoVideoForm);
        cloudinaryUploaded=true;
        if(!cloudData?.secure_url) throw new Error("Photo music video upload nahi hui.");
        generatedPhotoMusicVideo=true;
      }
      const photoUrls=[];
      for(let i=0;i<createPhotos.length;i++) {
        const photo=createPhotos[i];
        if(!photo?.uri) continue;
        setUploadStage("Photo "+(i+1)+"/"+createPhotos.length+" Cloudinary par upload ho rahi hai...");
        photoUrls.push(await uploadImageToCloudinary(photo.uri,"post-photo-"+(i+1)));
        setUploadProgress(Math.min(95,Math.round(((i+1)/(createPhotos.length+(selectedVideo?.uri?1:0)))*95)));
      }
      setUploadProgress(95);
      setUploadStage("Media upload ho gayi! Ab post save ho rahi hai...");

      let finalCoverUrl=postCoverImage||"";
      if(finalCoverUrl && !finalCoverUrl.startsWith("http")) {
        setUploadStage("Cover image upload ho rahi hai...");
        finalCoverUrl=await uploadImageToCloudinary(finalCoverUrl,"post-cover");
      }

      let aiSubtitleSegments=[];
      let aiSubtitleDetectedLanguage=null;
      let aiSubtitleStatus="off";
      if(aiSubtitlesEnabled && cloudData?.secure_url) {
        try {
          setUploadStage("AI video subtitles ban rahe hain...");
          const transcriptResponse=await fetch(AI_TRANSCRIBE_API_URL,{
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({url:cloudData.secure_url})
          });
          const transcriptData=await transcriptResponse.json().catch(()=>({}));
          if(!transcriptResponse.ok || !Array.isArray(transcriptData.segments)) {
            throw new Error(transcriptData?.error||"Video transcription nahi ho saki.");
          }
          // Original transcript and exact timing are saved unchanged. Each viewer gets a separate translation.
          aiSubtitleSegments=transcriptData.segments;
          aiSubtitleDetectedLanguage=transcriptData.detectedLanguage||null;
          aiSubtitleStatus="ready";
        } catch(subtitleError) {
          // Do not publish an uploaded video without its required automatic captions.
          throw new Error("AI captions tayyar nahi ho sake, is liye video publish nahi hui. Internet/service theek hone par dobara upload karein. Detail: "+String(subtitleError?.message||"Unknown error").slice(0,180));
        }
      }

      let aiVideoAnalysis=null;
      let aiVideoAnalysisStatus="off";
      if(cloudData?.secure_url && (cloudData.resource_type==="video" || selectedVideo?.uri)) {
        try {
          setUploadStage("AI poori video ke scenes, objects aur description analyze kar raha hai...");
          const analysisResponse=await fetch(AI_ANALYZE_API_URL,{
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({url:cloudData.secure_url})
          });
          const analysisData=await analysisResponse.json().catch(()=>({}));
          if(!analysisResponse.ok || !String(analysisData.description||"").trim()) {
            throw new Error(analysisData?.error||"Video analysis nahi ho saki.");
          }
          aiVideoAnalysis=analysisData;
          aiVideoAnalysisStatus="ready";
          if(!postHashtags.trim() && Array.isArray(analysisData.hashtags)) {
            setPostHashtags(analysisData.hashtags.join(" "));
          }
        } catch(analysisError) {
          aiVideoAnalysisStatus="failed";
          console.log("AI VIDEO ANALYSIS:",analysisError?.message||analysisError);
        }
      }

      // Attach the authenticated creator's stable DNA identity to every new published post.
      // XP is intentionally not awarded from this client-side upload flow.
      let creatorDnaMetadata=null;
      try {
        const creatorDnaRecord=await loadOrCreateCreatorDna({
          databaseUrl:DATABASE_URL,
          user,
          username
        });
        creatorDnaMetadata=buildVideoDnaMetadata(creatorDnaRecord);
      } catch(creatorDnaError) {
        console.log("CREATOR DNA POST LINK:",creatorDnaError?.message||creatorDnaError);
      }

      const postData={
        ownerId:user.id,
        userId:user.id,
        creatorDna:creatorDnaMetadata,
        creatorDnaId:creatorDnaMetadata?.creatorDnaId||"",
        creator:username,
        avatarUrl:profileImage||"",
        location:location||"",
        title:postTitle.trim(),
        caption:caption.trim(),
        privacy,
        videoUrl:cloudData?.secure_url||"",
        // Har published video ke audio ka MP3 version Audio Library mein dikhaya jayega.
        originalAudioUrl:cloudData?.secure_url?getVideoAudioMp3Url(cloudData.secure_url):"",
        photoUrls,
        coverUrl:finalCoverUrl,
        cloudinaryPublicId:cloudData?.public_id||"",
        resourceType:cloudData?.resource_type||(photoUrls.length?"image":"video"),
        format:cloudData?.format||"",
        duration:cloudData?.duration||null,
        videoTechnicalMetadata:{
          width:Number(selectedVideo?.width||cloudData?.width||0),
          height:Number(selectedVideo?.height||cloudData?.height||0),
          fileSizeBytes:Number(selectedVideo?.fileSize||cloudData?.bytes||0),
          durationSeconds:Number(cloudData?.duration||selectedVideo?.duration||0)
        },
        music:selectedSound||"Original Sound",
        musicUrl:selectedSound?selectedSoundAudioUrl:"",
        musicTrackId:selectedSound?selectedSoundTrackId:"",
        soundSourcePostId:selectedSound?soundSourcePostId:"",
        soundCreator:selectedSound?soundCreator:"",
        soundAvatarUrl:selectedSound?soundAvatarUrl:"",
        soundSourceCreatorId:selectedSound?(allReels.find(item=>item.id===soundSourcePostId)?.ownerId||""):"",
        selectedSoundVolume:selectedSound?selectedSoundVolume:0,
        originalVideoVolume:selectedSound?0:100,
        hashtags:postHashtags.trim() || (Array.isArray(aiVideoAnalysis?.hashtags)?aiVideoAnalysis.hashtags.join(" "):""),
        mention:postMention.trim(),
        postLocation:postLocation.trim(),
        link:postLink.trim(),
        allowComments,
        allowReuse,
        videoLanguage,
        aiGenerated,
        aiAssistedEditing,
        aiSubtitlesEnabled:!!aiSubtitlesEnabled,
        subtitleLanguage:aiSubtitlesEnabled?"viewer":"",
        aiSubtitleStatus,
        aiSubtitleDetectedLanguage,
        originalSubtitles:aiSubtitleSegments,
        subtitles:aiSubtitleSegments,
        aiVideoAnalysisStatus,
        aiDescription:aiVideoAnalysis?.description||"",
        aiDescriptionTitle:aiVideoAnalysis?.title||"",
        aiDescriptionLanguage:aiVideoAnalysis?.detectedLanguage||null,
        aiDetectedObjects:Array.isArray(aiVideoAnalysis?.objects)?aiVideoAnalysis.objects:[],
        aiDetectedActivities:Array.isArray(aiVideoAnalysis?.activities)?aiVideoAnalysis.activities:[],
        aiDetectedScenes:Array.isArray(aiVideoAnalysis?.scenes)?aiVideoAnalysis.scenes:[],
        aiSuggestedHashtags:Array.isArray(aiVideoAnalysis?.hashtags)?aiVideoAnalysis.hashtags:[],
        aiContentSignals:Array.isArray(aiVideoAnalysis?.contentSignals)?aiVideoAnalysis.contentSignals:[],
        copyrightCheckEnabled:!!audioCopyrightCheckEnabled,
        videoQualityCheckEnabled:!!videoQualityCheckEnabled,
        videoQualityCheckResult:videoQualityCheckEnabled?{
          status:videoPrecheck?.status||"not_run",
          score:videoPrecheck?.score??null,
          width:videoPrecheck?.width??Number(selectedVideo?.width||0),
          height:videoPrecheck?.height??Number(selectedVideo?.height||0)
        }:null,
        createdAt:Date.now()
      };

      if(selectedVideo?.uri && videoQualityCheckEnabled && videoPrecheck?.status!=="passed") {
        throw new Error("Video quality check ON hai, lekin quality check pass nahi hua. More options mein switch OFF karke ya behtar quality ki video select karke dobara try karein.");
      }

      let newPost=null;
      let audioLibraryToken=user.token;

      if(useNativeBackgroundUpload) {
        setUploadStage("Android background upload service shuru ho rahi hai...");
        const jobId=await enqueueBackgroundVideoUpload({
          fileUri:backgroundVideoUploadUri,
          fileName:getVideoFileName(selectedVideo),
          cloudName:CLOUD_NAME,
          uploadPreset:UPLOAD_PRESET,
          databaseUrl:DATABASE_URL,
          authToken:user.token,
          postData:JSON.stringify(postData)
        });
        await AsyncStorage.setItem("genVideoLive.pendingBackgroundUpload.v1",JSON.stringify({
          jobId,
          selectedVideo,
          caption,
          postTitle,
          privacy,
          createdAt:Date.now()
        }));
        let backgroundStatus=null;
        for(let attempt=0;attempt<3600;attempt++) {
          backgroundStatus=await getBackgroundVideoUploadStatus(jobId);
          if(!backgroundStatus) throw new Error("Android background upload ka status nahi mil raha.");
          setUploadProgress(Math.max(0,Math.min(99,Number(backgroundStatus.progress||0))));
          setUploadStage(backgroundStatus.stage||"Android background upload chal rahi hai...");
          if(backgroundStatus.status==="completed") break;
          if(backgroundStatus.status==="failed"||backgroundStatus.status==="cancelled") {
            throw new Error(backgroundStatus.error||"Background upload fail ho gayi.");
          }
          await new Promise(resolve=>setTimeout(resolve,1500));
        }
        if(backgroundStatus?.status!=="completed") {
          throw new Error("Background upload abhi pending hai. Home par progress dobara check karein.");
        }
        cloudData={
          secure_url:backgroundStatus.cloudinaryUrl,
          public_id:backgroundStatus.cloudinaryPublicId,
          resource_type:"video",
          format:backgroundStatus.format||"",
          duration:Number(backgroundStatus.duration||0)
        };
        cloudinaryUploaded=true;
        newPost={
          id:backgroundStatus.postId,
          ...postData,
          videoUrl:backgroundStatus.cloudinaryUrl,
          originalAudioUrl:getVideoAudioMp3Url(backgroundStatus.cloudinaryUrl),
          cloudinaryPublicId:backgroundStatus.cloudinaryPublicId,
          resourceType:"video",
          format:backgroundStatus.format||"",
          duration:Number(backgroundStatus.duration||0)
        };
        await AsyncStorage.removeItem("genVideoLive.pendingBackgroundUpload.v1");
      } else if(cloudData?.secure_url) {
        setUploadStage("Login token refresh aur video verification taiyar ho rahi hai...");
        let freshUser;
        if(user.authProvider==="native") {
          const nativeUser=getAuth().currentUser;
          if(!nativeUser||nativeUser.uid!==user.id) {
            throw new Error("Aapka Google login session expire ho gaya hai. Dobara login karein.");
          }
          freshUser={...user,token:await nativeUser.getIdToken(true)};
        } else {
          if(!user.refreshToken) {
            throw new Error("Aapka login session purana hai. Logout karke dobara login karein, phir video upload karein.");
          }
          const tokenRefreshResponse=await fetch(
            "https://securetoken.googleapis.com/v1/token?key="+encodeURIComponent(API_KEY),
            {
              method:"POST",
              headers:{"Content-Type":"application/x-www-form-urlencoded"},
              body:"grant_type=refresh_token&refresh_token="+encodeURIComponent(user.refreshToken)
            }
          );
          const tokenRefreshData=await tokenRefreshResponse.json().catch(()=>({}));
          if(!tokenRefreshResponse.ok||!tokenRefreshData.id_token) {
            const refreshError=tokenRefreshData?.error?.message||"Firebase login token refresh nahi ho saka.";
            throw new Error(refreshError.includes("TOKEN_EXPIRED")||refreshError.includes("INVALID_REFRESH_TOKEN")
              ? "Aapka login session expire ho gaya hai. Logout karke dobara login karein, phir video upload karein."
              : refreshError);
          }
          freshUser={
            ...user,
            token:tokenRefreshData.id_token,
            refreshToken:tokenRefreshData.refresh_token||user.refreshToken
          };
        }
        audioLibraryToken=freshUser.token;
        setUser(freshUser);
        await AsyncStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify({
          ...freshUser,username:username||user.email?.split("@")[0]||"User"
        }));
        const checksEnabled=!!selectedVideo?.uri||!!audioCopyrightCheckEnabled||!!videoQualityCheckEnabled;
        if(!checksEnabled) {
          setUploadStage("Checks OFF hain — video seedha Firebase mein publish ho rahi hai...");
          const directResponse=await fetch(
            `${DATABASE_URL}/posts.json?auth=${encodeURIComponent(freshUser.token)}`,
            {
              method:"POST",
              headers:{"Content-Type":"application/json"},
              body:JSON.stringify(postData)
            }
          );
          const directData=await directResponse.json().catch(()=>({}));
          if(!directResponse.ok||!directData.name) {
            throw new Error(directData?.error||"Firebase post save nahi kar saka. Database rules check karein.");
          }
          newPost={id:directData.name,...postData};
        } else {
          setUploadStage("Aapke ON kiye hue checks chal rahe hain...");
          const moderationResponse=await fetch(MODERATION_WORKER_URL,{
            method:"POST",
            headers:{
              "Authorization":"Bearer "+freshUser.token,
              "Content-Type":"application/json"
            },
            body:JSON.stringify({
              postData,
              checks:{
                copyright:!!audioCopyrightCheckEnabled,
                videoQuality:!!videoQualityCheckEnabled,
                aiAuthenticity:true,
                contentSafety:true
              }
            })
          });
          const moderationData=await moderationResponse.json().catch(()=>({}));
          if(!moderationResponse.ok||!moderationData.ok) {
            throw new Error(moderationData?.error||"Video moderation service se response nahi mila.");
          }

          if(moderationData.decision!=="approved") {
          setSelectedVideo(null);
          setSelectedCreateMedia([]);
          setGallerySelectedIds([]);
          setCaption("");
          setPostTitle("");
          setPrivacy("Public");
          setCreateStep("gallery");
          setCreatePhotos([]);
          setAudioPrecheck(null);
          setVideoPrecheck(null);
          setPostCoverImage(null); setPostHashtags(""); setPostMention(""); setPostLocation(""); setPostLink("");
          setSelectedSound("");
          setSoundSourceVideoUrl("");
          setSoundSourcePostId("");
          setSelectedSoundVolume(70);
          setOriginalVideoVolume(70);
          setUploadProgress(100);
          setUploadStage("Video review queue mein submit ho gayi.");
          uploadFinishedSuccessfully=true;
          setUploadFailed(false);
          await updateUploadNotification("Gen Video Live: Review pending","Aapki video checking ke liye submit ho gayi hai.");
          showUploadToast("Upload Complete · Review pending");
          return;
        }

        if(!moderationData.postId) {
          throw new Error("Moderation approved hui lekin Firebase post ID nahi mili.");
        }
          newPost={id:moderationData.postId,...postData,
            aiGenerated:moderationData.aiClassification?.status==="ai_declared"||moderationData.aiClassification?.status==="ai_involved",
            aiContentLabel:moderationData.aiClassification?.label||"Needs Review",
            aiContentClassification:moderationData.aiClassification||null,
            videoQualityAssessment:moderationData.videoQualityAssessment||null,
            moderationStatus:"approved"};
        }
      } else {
        const firebaseResponse=await fetch(
          `${DATABASE_URL}/posts.json?auth=${encodeURIComponent(user.token)}`,
          {
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify(postData)
          }
        );
        const firebaseData=await firebaseResponse.json();
        if(!firebaseResponse.ok||!firebaseData.name) {
          throw new Error(firebaseData?.error||"Firebase post save nahi kar saka. Database rules check karein.");
        }
        newPost={id:firebaseData.name,...postData};
      }

      // Award DNA progress only after the authenticated backend verifies the saved post owner.
      if(newPost?.id && newPost?.videoUrl) {
        try {
          await recordCreatorDnaPublishedPost({
            user:{...user,token:audioLibraryToken||user.token},
            postId:newPost.id
          });
        } catch(creatorDnaAwardError) {
          console.log("CREATOR DNA PUBLISH EVENT:",creatorDnaAwardError?.message||creatorDnaAwardError);
        }
      }

      // Cloudinary delivery transformation video se full-length MP3 audio nikalti hai.
      // Extra download/re-upload hata diya: failed conversion ka URL library mein save nahi hoga.
      if(newPost?.videoUrl) {
        const extractedMp3Url=getVideoAudioMp3Url(newPost.videoUrl);
        if(extractedMp3Url) {
          setUploadStage("Video ki full audio MP3 library mein save ho rahi hai...");
          const creatorAudioRecord={
            title:newPost.music&&newPost.music!=="Original Sound"?newPost.music:"Original Sound",
            artist:username||"Creator",
            creator:username||"Creator",
            avatarUrl:profileImage||"",
            audioUrl:extractedMp3Url,
            category:"Original",
            duration:Number(newPost.duration||0),
            format:"mp3",
            status:"active",
            type:"creator_original",
            sourcePostId:newPost.id,
            sourceVideoUrl:newPost.videoUrl,
            uploadedBy:user.id,
            privacy:newPost.privacy||"Public",
            createdAt:newPost.createdAt||Date.now()
          };
          try {
            const audioSaveResponse=await fetch(`${DATABASE_URL}/audioLibrary/creatorSongs/${newPost.id}.json?auth=${encodeURIComponent(audioLibraryToken||user.token)}`,{
              method:"PUT",
              headers:{"Content-Type":"application/json"},
              body:JSON.stringify(creatorAudioRecord)
            });
            if(!audioSaveResponse.ok) console.log("CREATOR MP3 LIBRARY SAVE ERROR:",await audioSaveResponse.text());
          } catch(audioSaveError) {
            console.log("CREATOR MP3 LIBRARY SAVE ERROR:",audioSaveError?.message||audioSaveError);
          }
        } else {
          console.log("CREATOR MP3 NOT SAVED: unsupported or non-Cloudinary video URL.");
        }
      }

      setPosts(old=>[newPost,...old.filter(post=>post.id!==newPost.id)]);

      setSelectedVideo(null);
      setSelectedCreateMedia([]);
      setGallerySelectedIds([]);
      setCaption("");
      setPostTitle("");
      setPrivacy("Public");
      setCreateStep("gallery");
      setCreatePhotos([]);
      setAudioPrecheck(null);
      setVideoPrecheck(null);
      setPostCoverImage(null); setPostHashtags(""); setPostMention(""); setPostLocation(""); setPostLink("");
      setSelectedSound("");
      setSoundSourceVideoUrl("");
      setSoundSourcePostId("");
      setSelectedSoundVolume(70);
      setOriginalVideoVolume(70);
      setUploadProgress(100);
      setUploadStage("Upload complete!");
      uploadFinishedSuccessfully=true;
      setUploadFailed(false);

      await loadPosts();

      setPlayingPost(null);
      setSelectedProfileId(null);
      setSelectedProfileData(null);
      setFeedTab("For You");
      setActiveReelIndex(0);
      setPage("Home");
      requestAnimationFrame(()=>feedScrollRef.current?.scrollTo({y:0,animated:false}));
      await updateUploadNotification("Gen Video Live: Upload complete","Aapki video post publish ho gayi hai.");
      showUploadToast("Uploaded Complete");


    } catch(error) {
      console.log("UPLOAD ERROR:",error);
      const message=(error.message||"Upload complete nahi ho saki.")+(cloudinaryUploaded
        ? " Video Cloudinary par upload ho chuki hai, lekin Firebase mein post save nahi hui."
        : "");
      setUploadFailed(true);
      setUploadError(message);
      setUploadStage("Upload failed");
      setPage("Home");
      await updateUploadNotification("Gen Video Live: Upload failed",message);
    } finally {
      setUploading(false);
      if(uploadFinishedSuccessfully) {
        setUploadStage("");
        setUploadProgress(100);
        setUploadFailed(false);
      } else {
        setUploadStage("Upload failed");
      }
    }
  }

  // Save profile details and images
  async function saveProfile() {
    if(!editUsername.trim())
      return Alert.alert("Username","Username khali nahi ho sakta.");
    if(!user?.token) return;

    const now=Date.now();
    const usernameChanged=editUsername.trim()!==username;
    const savedProfile=userProfiles[user.id]||{};
    const lastChanged=Number(savedProfile.usernameLastChangedAt||usernameLastChangedAt||LEGACY_USERNAME_BASELINE);
    const cooldownMs=60*24*60*60*1000;
    if(usernameChanged&&now-lastChanged<cooldownMs) {
      const allowedDate=new Date(lastChanged+cooldownMs).toLocaleDateString();
      return Alert.alert(
        "Username change limit",
        "Aap username change kar chuke hain. Dobara username "+allowedDate+" ke baad change kar sakenge. Username change karne ke darmiyan 60 din ka gap zaroori hai."
      );
    }

    setLoading(true);

    try {
      let finalProfileImage=editProfileImage;
      let finalCoverImage=editCoverImage;
      let finalCoverVideoUrl=editCoverVideoUrl;

      // Upload only newly selected local images.
      if(editProfileImage&& !editProfileImage.startsWith("http")) {
        finalProfileImage=await uploadImageToCloudinary(editProfileImage,"profile");
      }

      if(editCoverImage&& !editCoverImage.startsWith("http")) {
        finalCoverImage=await uploadImageToCloudinary(editCoverImage,"cover");
      }

      if(editCoverVideoUrl && !editCoverVideoUrl.startsWith("http")) {
        const coverForm=new FormData();
        coverForm.append("file",{uri:editCoverVideoUrl,name:"profile-cover-"+Date.now()+".mp4",type:"video/mp4"});
        coverForm.append("upload_preset",UPLOAD_PRESET);
        const coverResponse=await fetch("https://api.cloudinary.com/v1_1/"+CLOUD_NAME+"/video/upload",{method:"POST",body:coverForm});
        const coverData=await coverResponse.json();
        if(!coverResponse.ok||!coverData.secure_url) throw new Error(coverData?.error?.message||"Cover video upload nahi hui.");
        finalCoverVideoUrl=coverData.secure_url;
      }

      const response=await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${API_KEY}`,
        {
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({
            idToken:user.token,
            displayName:editUsername.trim(),
            returnSecureToken:true
          })
        }
      );

      const data=await response.json();
      if(!response.ok) throw new Error(data.error?.message||"Username update failed.");

      const profileData={
        username:editUsername.trim(),
        usernameLastChangedAt:usernameChanged?now:lastChanged,
        bio:editBio.trim(),
        location:editLocation.trim(),
        profileImage:finalProfileImage||"",
        coverImage:finalCoverImage||"",
        coverVideoUrl:finalCoverVideoUrl||"",
        youtubeLink:editYoutubeLink.trim(),
        profileLinks:editProfileLinks.map(item=>({label:String(item.label||"").trim(),url:String(item.url||"").trim()})).filter(item=>item.url),
        updatedAt:Date.now()
      };

      const profileResponse=await fetch(
        `${DATABASE_URL}/users/${user.id}.json?auth=${encodeURIComponent(data.idToken||user.token)}`,
        {
          method:"PUT",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify(profileData)
        }
      );

      const profileResult=await profileResponse.json();
      if(!profileResponse.ok) {
        throw new Error(profileResult?.error||"Profile Firebase mein save nahi hua.");
      }

      setUsername(profileData.username);
      setUsernameLastChangedAt(Number(profileData.usernameLastChangedAt)||0);
      setBio(profileData.bio);
      setLocation(profileData.location);
      setProfileImage(profileData.profileImage);
      setCoverImage(profileData.coverImage);
      setCoverVideoUrl(profileData.coverVideoUrl||"");
      setYoutubeLink(profileData.youtubeLink);
      setEditProfileLinks(profileData.profileLinks);
      setEditProfileImage(profileData.profileImage);
      setEditCoverImage(profileData.coverImage);
      setEditCoverVideoUrl(profileData.coverVideoUrl||"");
      setEditYoutubeLink(profileData.youtubeLink);
      setUser(old=>({...old,token:data.idToken||old.token}));
      setUserProfiles(old=>({...old,[user.id]:profileData}));
      await AsyncStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify({
        ...user,
        token:data.idToken||user.token,
        refreshToken:data.refreshToken||user.refreshToken,
        username:profileData.username
      }));

      setPage("Profile");
      Alert.alert("Saved","Aapki profile save ho gayi hai.");
    } catch(error) {
      Alert.alert("Profile Error",error.message||"Profile save nahi hui.");
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    Alert.alert("Log out","Kya aap logout karna chahte hain?",[
      {text:"Cancel",style:"cancel"},
      {
        text:"Log out",
        style:"destructive",
        onPress:async()=>{
          await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(error=>console.log("SESSION CLEAR ERROR:",error.message));
          await signOut(getAuth()).catch(()=>{});
          setUser(null);
          setGuestMode(false);
          setEmail("");
          setPassword("");
          setSignupUsername("");
          setUsername("");
          setBio("Welcome to my Gen Video Live profile! 👑");
          setLocation("");
          setProfileImage("");
          setCoverImage("");
          setCoverVideoUrl("");
          setEditProfileImage("");
          setEditCoverImage("");
          setEditCoverVideoUrl("");
          setYoutubeLink("");
          setEditYoutubeLink("");
          setUserProfiles({});
          setPosts([]);
          setFollowing({});
          setFollowerCount(0);
          setLiked({});
          setSaved({});
          setSelectedVideo(null);
          setActiveReelIndex(0);
          setPage("Home");
        }
      }
    ]);
  }

  function openSound(reel) {
    const sourceId=reel.soundSourcePostId||reel.id||"";
    const sourceReel=allReels.find(item=>item.id===sourceId)||reel;
    setSoundReturnPage("Home");
    setSoundTitle(reel.music||"Original Sound");
    setSoundCreator(reel.soundCreator||sourceReel.creator||"Gen Video Live");
    setSoundAvatarUrl(reel.soundAvatarUrl||sourceReel.avatarUrl||"");
    setSoundSourceVideoUrl(sourceReel.videoUrl||reel.videoUrl||"");
    setSoundSourcePostId(sourceId);
    setPage("Sound");
  }

  function openLive(returnTo="Home") {
    setLiveReturnPage(returnTo);
    setPage("Live");
  }

  async function shareReel(reel) {
    if(!user?.token){Alert.alert("Login required","Video share karne ke liye Login ya Sign Up karein.");setGuestMode(false);return;}
    setShareTargetPost(reel);setRecipientQuery("");setRecipientResults([]);setMessageText("");setShareModalVisible(true);searchMessageRecipients("");
  }

  async function shareReelExternally() {
    if(!shareTargetPost)return;
    try{
      const permanentShareUrl=getGenVideoShareUrl("video",shareTargetPost.id);
      if(!permanentShareUrl) throw new Error("Is video ki permanent sharing ID available nahi hai.");
      const result=await Share.share({message:`${shareTargetPost.caption||"Watch this on Gen Video Live"}\n${permanentShareUrl}`,url:permanentShareUrl});
      if(result.action===Share.sharedAction){
        const path=`${DATABASE_URL}/shares/${shareTargetPost.id}/${user.id}.json?auth=${encodeURIComponent(user.token)}`,now=Date.now();
        const check=await fetch(path),existing=await check.json();
        if(!check.ok)throw new Error("Share record check nahi ho saka.");
        const response=await fetch(path,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId:user.id,destination:"external",firstSharedAt:existing?.firstSharedAt||now,lastSharedAt:now,shareAttempts:Number(existing?.shareAttempts||0)+1})});
        if(!response.ok)throw new Error("Share record Firebase mein save nahi hua.");
        if(!existing)setShareCounts(old=>({...old,[shareTargetPost.id]:(old[shareTargetPost.id]||0)+1}));
      }
    }catch(error){Alert.alert("Share",error.message||"Share nahi ho saka.");}
  }

  function renderShareSheetContent() {
    return (
      <View style={{flex:1}}>
        <View style={styles.tiktokShareHeader}><Text style={styles.shareSearchIcon} translate>⌕</Text><Text style={styles.tiktokShareTitle} translate>Send to</Text><TouchableOpacity onPress={()=>setShareModalVisible(false)}><Text style={styles.tiktokShareClose} translate>×</Text></TouchableOpacity></View>
        <TextInput style={styles.tiktokSearchInput} value={recipientQuery} onChangeText={searchMessageRecipients} placeholder="Search friends" placeholderTextColor="#888"/>
        {recipientLoading?<ActivityIndicator color="#222" style={{padding:16}}/>:<ScrollView removeClippedSubviews={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shareFriendsRow}>{recipientResults.map(recipient=><TouchableOpacity key={recipient.id} style={styles.shareFriend} onPress={()=>sendVideoToRecipient(recipient)} disabled={messageSending}>{recipient.profileImage?<Image source={{uri:recipient.profileImage}} style={styles.shareFriendAvatar}/>:<View style={styles.shareFriendAvatarFallback}><Text style={{fontSize:26}} translate>👤</Text></View>}<Text numberOfLines={1} style={styles.shareFriendName}>{recipient.username}</Text></TouchableOpacity>)}</ScrollView>}
        <View style={styles.shareDivider}/>
        <View style={styles.shareActionRow}>
          <TouchableOpacity style={styles.shareActionItem} onPress={()=>shareTargetPost&&toggleRepost(shareTargetPost)}><View style={[styles.shareActionCircle,{backgroundColor:"#f5c400"}]}><Text style={styles.shareActionGlyph} translate>⇄</Text></View><Text style={styles.shareActionLabel} translate>Repost</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shareActionItem} onPress={async()=>{try{const link=getGenVideoShareUrl("video",shareTargetPost?.id);if(!link)throw new Error("Permanent video link available nahi.");await Clipboard.setStringAsync(link);Alert.alert("Copied","Gen Video Live video link copy ho gaya.");}catch(e){Alert.alert("Copy link",e.message||"Link copy nahi ho saka.");}}}><View style={[styles.shareActionCircle,{backgroundColor:"#3478ed"}]}><Text style={styles.shareActionGlyph} translate>↗</Text></View><Text style={styles.shareActionLabel} translate>Copy link</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shareActionItem} onPress={shareReelExternally}><View style={[styles.shareActionCircle,{backgroundColor:"#20c66a"}]}><Text style={styles.shareActionGlyph} translate>☎</Text></View><Text style={styles.shareActionLabel} translate>WhatsApp</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shareActionItem} onPress={shareReelExternally}><View style={[styles.shareActionCircle,{backgroundColor:"#20c66a"}]}><Text style={styles.shareActionGlyph} translate>◉</Text></View><Text style={styles.shareActionLabel} translate>Status</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shareActionItem} onPress={shareReelExternally}><View style={[styles.shareActionCircle,{backgroundColor:"#1877f2"}]}><Text style={styles.shareActionGlyph} translate>f</Text></View><Text style={styles.shareActionLabel} translate>Facebook</Text></TouchableOpacity>
        </View>
        <View style={styles.shareActionRow}>
          <TouchableOpacity style={styles.shareActionItem} onPress={()=>Alert.alert("Not interested","Feed preference option abhi connect nahi hai.")}><View style={styles.shareUtilityCircle}><Text style={styles.shareUtilityGlyph} translate>♥</Text></View><Text style={styles.shareActionLabel} translate>Not interested</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shareActionItem} onPress={()=>Alert.alert("Create group","Group creation abhi available nahi hai.")}><View style={styles.shareUtilityCircle}><Text style={styles.shareUtilityGlyph} translate>♟</Text></View><Text style={styles.shareActionLabel} translate>Create group</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shareActionItem} onPress={shareReelExternally}><View style={styles.shareUtilityCircle}><Text style={styles.shareUtilityGlyph} translate>GIF</Text></View><Text style={styles.shareActionLabel} translate>Share as GIF</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shareActionItem} onPress={()=>downloadWatermarkedVideo(shareTargetPost)} disabled={videoDownloadBusy}><View style={styles.shareUtilityCircle}><Text style={styles.shareUtilityGlyph} translate>↓</Text></View><Text style={styles.shareActionLabel}>{videoDownloadBusy?"Downloading":"Download"}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.shareActionItem} onPress={()=>{const p=shareTargetPost;setShareModalVisible(false);setSafetyCategory("Reported video review");setSafetyTargetUrl(p?.videoUrl||"");setSafetyDescription("Please review this video.");setPage("HelpSupport");}}><View style={styles.shareUtilityCircle}><Text style={styles.shareUtilityGlyph} translate>⚑</Text></View><Text style={styles.shareActionLabel} translate>Report</Text></TouchableOpacity>
        </View>
        {shareTargetPost?.ownerId&&shareTargetPost.ownerId!==user?.id&&<TouchableOpacity disabled={blockingUser} onPress={blockSelectedUser} style={{backgroundColor:"#6b1f2d",borderRadius:12,paddingVertical:13,alignItems:"center",marginTop:8,opacity:blockingUser?0.6:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{blockingUser?"Blocking...":"🚫 Block User"}</Text></TouchableOpacity>}
        <TextInput style={styles.shareMessageInput} value={messageText} onChangeText={setMessageText} placeholder="Optional message..." placeholderTextColor="#777"/>
      </View>
    );
  }

  async function openComments(reel) {
    if(!user?.token){Alert.alert("Login required","Comments dekhne aur likhne ke liye Login ya Sign Up karein.");setGuestMode(false);return;}
    if(reel?.allowComments===false) return Alert.alert("Comments disabled","Is video par comments band hain.");
    setCommentPost(reel); setComments([]); setCommentText(""); setCommentImage(null);
    setCommentsVisible(true); setCommentsLoading(true);
    try {
      const response=await fetch(DATABASE_URL+"/comments/"+reel.id+".json?auth="+encodeURIComponent(user.token));
      const data=await response.json();
      if(!response.ok) throw new Error(data?.error||"Comments load nahi hue.");
      const list=data&&typeof data==="object" ? Object.entries(data).filter(([id,item])=>item&&typeof item==="object").map(([id,item])=>({id,...item})).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)) : [];
      setComments(list);
    } catch(error) { Alert.alert("Comments",error.message||"Comments load nahi hue."); }
    finally { setCommentsLoading(false); }
  }

  async function postQuickReaction(reel,emoji) {
    if(!user?.token){Alert.alert("Login required","React karne ke liye Login ya Sign Up karein.");setGuestMode(false);return;}
    if(reel?.allowComments===false) return Alert.alert("Comments disabled","Is video par comments band hain.");
    try {
      const commentData={userId:user.id,username:username||user.email?.split("@")[0]||"User",profileImage:profileImage||"",text:emoji,imageUrl:"",createdAt:Date.now()};
      const response=await fetch(DATABASE_URL+"/comments/"+reel.id+".json?auth="+encodeURIComponent(user.token),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(commentData)});
      const result=await response.json();
      if(!response.ok||!result?.name) throw new Error(result?.error||"Emoji comment post nahi hua.");
      setCommentCounts(old=>({...old,[reel.id]:(old[reel.id]||0)+1}));
      if(commentsVisible&&commentPost?.id===reel.id) setComments(old=>[...old,{id:result.name,...commentData}]);
    } catch(error) { Alert.alert("Emoji comment",error.message||"Emoji comment post nahi hua."); }
  }

  async function submitComment(value) {
    const textValue=String(value===undefined?commentText:value).trim();
    if(!commentPost||(!textValue&&!commentImage)||commentSending) return;
    setCommentSending(true);
    try {
      let imageUrl="";
      if(commentImage) imageUrl=await uploadImageToCloudinary(commentImage.uri,"comment");
      const commentData={userId:user.id,username:username||user.email?.split("@")[0]||"User",profileImage:profileImage||"",text:textValue,imageUrl,createdAt:Date.now()};
      const response=await fetch(DATABASE_URL+"/comments/"+commentPost.id+".json?auth="+encodeURIComponent(user.token),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(commentData)});
      const result=await response.json();
      if(!response.ok||!result?.name) throw new Error(result?.error||"Comment post nahi hua.");
      setComments(old=>[...old,{id:result.name,...commentData}]);
      setCommentCounts(old=>({...old,[commentPost.id]:(old[commentPost.id]||0)+1}));
      if(commentPost.ownerId) await createInboxNotification(commentPost.ownerId,"comment",{targetPostId:commentPost.id,text:textValue||"Aapki video par comment kiya."});
      setCommentText(""); setCommentImage(null);
    } catch(error) { Alert.alert("Comment error",error.message||"Comment post nahi hua."); }
    finally { setCommentSending(false); }
  }

  async function chooseCommentImage() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted) return Alert.alert("Permission","Gallery permission allow karein.");
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,quality:0.85});
      if(!result.canceled&&result.assets?.length) setCommentImage(result.assets[0]);
    } catch(error) { Alert.alert("Image",error.message||"Image select nahi hui."); }
  }

  function deleteComment(comment) {
    if(comment.userId!==user?.id) return;
    Alert.alert("Delete comment","Kya aap apna comment delete karna chahte hain?",[
      {text:"Cancel",style:"cancel"},
      {text:"Delete",style:"destructive",onPress:async()=>{
        try {
          const response=await fetch(DATABASE_URL+"/comments/"+commentPost.id+"/"+comment.id+".json?auth="+encodeURIComponent(user.token),{method:"DELETE"});
          if(!response.ok) throw new Error("Comment delete nahi hua.");
          setComments(old=>old.filter(item=>item.id!==comment.id));
          setCommentCounts(old=>({...old,[commentPost.id]:Math.max(0,(old[commentPost.id]||0)-1)}));
        } catch(error) { Alert.alert("Delete error",error.message||"Comment delete nahi hua."); }
      }}
    ]);
  }

  function detectDeviceLanguage() {
    try {
      const locale=Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
      if(locale.startsWith("ur")) return "Urdu";
      if(locale.startsWith("sd")) return "Sindhi";
      if(locale.startsWith("ar")) return "Arabic";
      if(locale.startsWith("hi")) return "Hindi";
      if(locale.startsWith("pa")) return "Punjabi";
      if(locale.startsWith("ps")) return "Pashto";
      if(locale.startsWith("bn")) return "Bengali";
      if(locale.startsWith("fr")) return "French";
      if(locale.startsWith("es")) return "Spanish";
      if(locale.startsWith("pt")) return "Portuguese";
      if(locale.startsWith("de")) return "German";
      if(locale.startsWith("tr")) return "Turkish";
      if(locale.startsWith("id")) return "Indonesian";
      if(locale.startsWith("zh")) return locale.includes("hant")||locale.includes("tw")||locale.includes("hk")?"Chinese (Traditional)":"Chinese (Simplified)";
      if(locale.startsWith("ja")) return "Japanese";
      if(locale.startsWith("ko")) return "Korean";
      if(locale.startsWith("fa")) return "Persian";
      if(locale.startsWith("sd")) return "Sindhi";
      if(locale.startsWith("ur")) return "Urdu";
      if(locale.startsWith("ar")) return "Arabic";
      if(locale.startsWith("ms")) return "Malay";
      if(locale.startsWith("fil")) return "Filipino";
      if(locale.startsWith("ta")) return "Tamil";
      if(locale.startsWith("te")) return "Telugu";
      if(locale.startsWith("mr")) return "Marathi";
      if(locale.startsWith("gu")) return "Gujarati";
      if(locale.startsWith("kn")) return "Kannada";
      if(locale.startsWith("ml")) return "Malayalam";
      if(locale.startsWith("ne")) return "Nepali";
      if(locale.startsWith("si")) return "Sinhala";
      if(locale.startsWith("ru")) return "Russian";
      if(locale.startsWith("uk")) return "Ukrainian";
      if(locale.startsWith("pl")) return "Polish";
      if(locale.startsWith("ro")) return "Romanian";
      if(locale.startsWith("el")) return "Greek";
      if(locale.startsWith("sv")) return "Swedish";
      if(locale.startsWith("no")) return "Norwegian";
      if(locale.startsWith("da")) return "Danish";
      if(locale.startsWith("fi")) return "Finnish";
      if(locale.startsWith("cs")) return "Czech";
      if(locale.startsWith("sk")) return "Slovak";
      if(locale.startsWith("hu")) return "Hungarian";
      if(locale.startsWith("he")) return "Hebrew";
      if(locale.startsWith("sw")) return "Swahili";
      if(locale.startsWith("am")) return "Amharic";
      if(locale.startsWith("ha")) return "Hausa";
      if(locale.startsWith("yo")) return "Yoruba";
      if(locale.startsWith("zu")) return "Zulu";
    } catch(error) {}
    return "English";
  }

  ACTIVE_APP_LANGUAGE = appLanguage === "auto" ? detectDeviceLanguage() : appLanguage;

  async function saveAppLanguage(value, continueToApp=false) {
    setAppLanguage(value);
    setLanguageDraft(value);
    const resolvedLanguage=value==="auto"?detectDeviceLanguage():value;
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(RTL_LANGUAGES.includes(resolvedLanguage));
    try {
      await AsyncStorage.setItem("genVideoLive.appLanguage.v1",value);
      if(continueToApp) {
        setLanguageSetupDone(true);
        setLanguagePickerVisible(false);
        setIsSignup(false);
        setAuthPage("welcome");
      } else {
        setLanguagePickerVisible(false);
        Alert.alert("Language Saved",(value==="auto"?"Automatic (device)":value)+" preference saved. Restart the app to apply the full right-to-left layout when using an RTL language.");
      }
    } catch(error) {
      Alert.alert("Language Error",error.message||"Language preference could not be saved.");
    }
  }

  function openLanguagePicker() {
    setLanguageDraft(appLanguage);
    setLanguagePickerVisible(true);
  }

  function renderLanguageSelection(isFirstRun=false) {
    const selected=languageDraft||appLanguage;
    const languageNames=["Automatic (Device)",...APP_LANGUAGES];
    return (
      <View style={{flex:1,backgroundColor:"#3734d0",paddingTop:Platform.OS==="android"?(StatusBar.currentHeight||0):12,overflow:"hidden"}}>
        <StatusBar backgroundColor="#3734d0" barStyle="light-content"/>
        <View pointerEvents="none" style={{position:"absolute",top:170,left:-90,width:560,height:150,borderRadius:100,backgroundColor:"#a36cff",opacity:.48,transform:[{rotate:"-19deg"}]}}/>
        <View pointerEvents="none" style={{position:"absolute",top:225,left:-110,width:560,height:115,borderRadius:100,borderWidth:25,borderColor:"#ff9bcf",opacity:.62,transform:[{rotate:"-19deg"}]}}/>
        <View pointerEvents="none" style={{position:"absolute",top:270,left:-95,width:550,height:90,borderRadius:100,borderWidth:17,borderColor:"#9bd7ff",opacity:.58,transform:[{rotate:"-19deg"}]}}/>
        <View style={{paddingHorizontal:22,paddingTop:24,paddingBottom:18}}>
          <View style={{width:58,height:58,alignSelf:"center",marginBottom:15,borderRadius:19,backgroundColor:"#ffffff20",borderWidth:1,borderColor:"#ffffff65",alignItems:"center",justifyContent:"center"}}>
            <Ionicons name="globe-outline" size={29} color="#ffffff"/>
          </View>
          <Text style={{color:"#ffffff",fontSize:27,fontWeight:"900",textAlign:"center",letterSpacing:-.5}} translate>Choose Your Language</Text>
          <Text style={{color:"#eee8ff",fontSize:13,textAlign:"center",marginTop:8,lineHeight:19}} translate>Select the language you want Gen Video Live to use.</Text>
          <Text style={{color:"#e2d9ff",fontSize:11,textAlign:"center",marginTop:7,lineHeight:16}} translate>For supported languages, connect to Wi-Fi once to download the translation model. Later translations work offline.</Text>
        </View>
        <View style={{flex:1,backgroundColor:"#ffffff",borderTopLeftRadius:34,borderTopRightRadius:34,paddingTop:18,overflow:"hidden"}}>
          <View style={{paddingHorizontal:21,paddingBottom:11,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
            <Text style={{color:"#29243e",fontSize:15,fontWeight:"900"}}>Available Languages</Text>
            <Text style={{color:"#77738b",fontSize:11,fontWeight:"700"}}>{APP_LANGUAGES.length+1} options</Text>
          </View>
          <ScrollView removeClippedSubviews={false} style={{flex:1}} contentContainerStyle={{paddingHorizontal:17,paddingBottom:22}} showsVerticalScrollIndicator={false}>
            <TouchableOpacity onPress={()=>setLanguageDraft("auto")} style={{paddingHorizontal:15,paddingVertical:14,borderRadius:14,marginBottom:8,backgroundColor:selected==="auto"?"#f1edff":"#faf9fd",borderWidth:1.5,borderColor:selected==="auto"?"#7050d8":"#eeecf4",flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
              <View style={{flexDirection:"row",alignItems:"center",flex:1}}>
                <View style={{width:35,height:35,borderRadius:11,backgroundColor:selected==="auto"?"#e2d9ff":"#efedf5",alignItems:"center",justifyContent:"center",marginRight:11}}><Ionicons name="phone-portrait-outline" size={18} color="#6146c9"/></View>
                <View style={{flex:1}}><Text style={{color:"#29243e",fontSize:14,fontWeight:"800"}} translate>Automatic (Device)</Text><Text style={{color:"#858196",fontSize:11,marginTop:3}}>Use {detectDeviceLanguage()} when supported</Text></View>
              </View>
              <Ionicons name={selected==="auto"?"checkmark-circle":"ellipse-outline"} size={21} color={selected==="auto"?"#7050d8":"#b9b5c5"}/>
            </TouchableOpacity>
            {APP_LANGUAGES.map((language,index)=>(
              <TouchableOpacity key={language} onPress={()=>setLanguageDraft(language)} style={{paddingHorizontal:15,paddingVertical:12,borderRadius:13,marginBottom:7,backgroundColor:selected===language?"#f1edff":"#faf9fd",borderWidth:1.5,borderColor:selected===language?"#7050d8":"#eeecf4",flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
                <View style={{flexDirection:"row",alignItems:"center",flex:1}}>
                  <View style={{width:34,height:34,borderRadius:10,backgroundColor:selected===language?"#e2d9ff":"#efedf5",alignItems:"center",justifyContent:"center",marginRight:11}}>
                    <Text style={{color:"#6146c9",fontSize:11,fontWeight:"900"}}>{String(index+1).padStart(2,"0")}</Text>
                  </View>
                  <Text style={{color:"#29243e",fontSize:14,fontWeight:selected===language?"800":"600"}}>{language}</Text>
                </View>
                <Ionicons name={selected===language?"checkmark-circle":"ellipse-outline"} size={21} color={selected===language?"#7050d8":"#b9b5c5"}/>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={{paddingHorizontal:19,paddingTop:12,paddingBottom:Platform.OS==="android"?27:16,backgroundColor:"#ffffff",borderTopWidth:1,borderTopColor:"#efedf4"}}>
            <TouchableOpacity onPress={()=>saveAppLanguage(selected,isFirstRun)} style={{backgroundColor:"#7050d8",borderRadius:15,paddingVertical:16,alignItems:"center",shadowColor:"#7050d8",shadowOpacity:.22,shadowRadius:10,elevation:4}}>
              <Text style={{color:"#ffffff",fontSize:16,fontWeight:"900"}}>{isFirstRun?"Continue":"Save Language"}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  async function chooseSafetyImage() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted)return Alert.alert("Gallery permission","Gallery access allow karein taa-ke screenshot attach ho sake.");
      const result=await ImagePicker.launchImageLibraryAsync({
        mediaTypes:["images"],allowsEditing:true,quality:0.82
      });
      if(!result.canceled&&result.assets?.length) setSafetyImage(result.assets[0]);
    } catch(error) {
      Alert.alert("Image picker",error.message||"Gallery se image select nahi hui.");
    }
  }

  async function uploadSafetyAttachment() {
    if(!safetyImage?.uri)return "";
    const data=new FormData();
    data.append("upload_preset",UPLOAD_PRESET);
    data.append("file",{
      uri:safetyImage.uri,
      type:safetyImage.mimeType||"image/jpeg",
      name:safetyImage.fileName||("support-screenshot-"+Date.now()+".jpg")
    });
    const response=await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,{method:"POST",body:data});
    const result=await response.json();
    if(!response.ok||!result?.secure_url)throw new Error(result?.error?.message||"Screenshot upload nahi ho saka.");
    return result.secure_url;
  }

  async function submitSafetyReport() {
    if(safetySubmitting)return;
    if(!user?.token||!user?.id)return Alert.alert("Login required","Report bhejne ke liye dobara login karein.");
    let record;
    try {
      record=buildSafetyQueueItem({userId:user.id,username,category:safetyCategory,description:safetyDescription,targetUrl:safetyTargetUrl});
    } catch(error) {
      return Alert.alert("Report",error.message||"Report details check karein.");
    }
    setSafetySubmitting(true);
    try {
      const attachmentUrl=await uploadSafetyAttachment();
      if(attachmentUrl)record.attachmentUrl=attachmentUrl;
      let response=await fetch(`${DATABASE_URL}/contentSafetyQueue.json?auth=${encodeURIComponent(user.token)}`,{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(record)
      });
      let result=await response.json();
      let savedPath="contentSafetyQueue";
      // If global queue writes are not permitted by current RTDB rules,
      // keep the user's report safely under their own authenticated account node.
      if(!response.ok||!result?.name) {
        response=await fetch(`${DATABASE_URL}/users/${encodeURIComponent(user.id)}/safetyReports.json?auth=${encodeURIComponent(user.token)}`,{
          method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(record)
        });
        result=await response.json();
        savedPath="users/"+user.id+"/safetyReports";
      }
      if(!response.ok||!result?.name)throw new Error(result?.error||"Report save nahi hui. Firebase ke users/{uid} write rules check karein.");
      setSafetyDescription("");setSafetyTargetUrl("");setSafetyImage(null);
      Alert.alert("Report submitted","Aapki report save ho gayi hai. Reference: "+result.name+(savedPath==="contentSafetyQueue"?"":" (account support records)"));
    } catch(error) {
      Alert.alert("Report submit nahi hui",error.message||"Internet, Cloudinary ya Firebase permission check karein.");
    } finally { setSafetySubmitting(false); }
  }

  function helpChatPath(type) { return type==="ai"?"aiHelpChat":"helpSupportChat"; }

  async function openAICallingAgent() {
    if(!user?.id||!user?.token) return Alert.alert("Login required","AI Calling Agent use karne ke liye login karein.");
    setPage("AICallingAgent");
    setAiCallLoading(true);
    setAiCallError("");
    try {
      const [configResponse,historyResponse]=await Promise.all([
        fetch(`${HELP_CHAT_API_URL}/ai-agent/config`,{headers:{"Authorization":`Bearer ${user.token}`}}),
        fetch(`${HELP_CHAT_API_URL}/ai-agent/history`,{headers:{"Authorization":`Bearer ${user.token}`}})
      ]);
      const config=await configResponse.json();
      const history=await historyResponse.json();
      if(!configResponse.ok) throw new Error(config?.error||"AI Calling Agent settings load nahi huin.");
      if(!historyResponse.ok) throw new Error(history?.error||"Call request history load nahi hui.");
      setAiCallConfig(config);
      setAiCallHistory(Array.isArray(history.items)?history.items:[]);
    } catch(error) {
      setAiCallError(error?.message||"AI Calling Agent service available nahi.");
    } finally { setAiCallLoading(false); }
  }

  async function submitAICallRequest() {
    if(aiCallRequesting||!user?.token)return;
    if(aiCallChannel==="phone"&&(!aiCallPhoneConsent||!/^\\+[1-9]\d{7,14}$/.test(aiCallPhone.trim()))) {
      return Alert.alert("Phone consent","International format mein phone number likhein (misal: +923001234567) aur call consent confirm karein.");
    }
    setAiCallRequesting(true);
    try {
      const response=await fetch(`${HELP_CHAT_API_URL}/ai-agent/request`,{
        method:"POST",
        headers:{"Authorization":`Bearer ${user.token}`,"Content-Type":"application/json"},
        body:JSON.stringify({channel:aiCallChannel,phone:aiCallChannel==="phone"?aiCallPhone.trim():"",phoneConsent:aiCallPhoneConsent,transcriptConsent:false})
      });
      const result=await response.json();
      if(!response.ok)throw new Error(result?.error||"Request send nahi hui.");
      Alert.alert("Request saved",result.message||"Aapki request Support Inbox mein save ho gayi hai. Abhi koi call connect nahi hui.");
      await openAICallingAgent();
    } catch(error) {
      Alert.alert("AI Calling Agent",error?.message||"Request send nahi hui.");
    } finally { setAiCallRequesting(false); }
  }

  async function openHelpChat(type) {
    if(!user?.id||!user?.token)return Alert.alert("Login required","Chat use karne ke liye login karein.");
    setHelpChatType(type);setHelpChatMessages([]);setHelpChatDraft("");setHelpChatImageDraft(null);setHelpChatLoading(true);setPage("HelpSupportChat");
    try {
      const response=await fetch(`${HELP_CHAT_API_URL}/help/history?type=${encodeURIComponent(type)}`,{headers:{"Authorization":`Bearer ${user.token}`}});
      const data=await response.json();if(!response.ok)throw new Error(data?.error||"Chat history load nahi hui.");
      const items=data?.items&&typeof data.items==="object"?Object.entries(data.items).map(([id,item])=>({id,...item})).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)):[];
      setHelpChatMessages(items);
    }catch(error){Alert.alert("Chat",error.message||"Chat history load nahi hui.");}finally{setHelpChatLoading(false);}
  }

  async function chooseHelpChatImage() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted) return Alert.alert("Permission required","Screenshot select karne ke liye gallery permission allow karein.");
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,quality:0.82});
      if(!result.canceled&&result.assets?.length) setHelpChatImageDraft(result.assets[0]);
    } catch(error) {
      Alert.alert("Image picker",error.message||"Screenshot select nahi ho saka.");
    }
  }

  async function sendHelpChatMessage() {
    const message=String(helpChatDraft||"").trim();
    if((!message&&!helpChatImageDraft)||helpChatSending)return;
    if(!user?.id||!user?.token){Alert.alert("Login required","Chat use karne ke liye dobara login karein.");return;}
    if(helpChatType==="ai"&&/video\s*(report|complaint)|report\s*(a\s*)?video|video\s*issue/i.test(message)) {
      setPage("SafetyEngine");
      return;
    }
    setHelpChatSending(true);
    try {
      let imageUrl="";
      if(helpChatImageDraft?.uri) imageUrl=await uploadImageToCloudinary(helpChatImageDraft.uri,"help-screenshot");
      const response=await fetch(`${HELP_CHAT_API_URL}/help/chat`,{
        method:"POST",
        headers:{"Authorization":`Bearer ${user.token}`,"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({type:helpChatType==="ai"?"ai":"support",message,imageUrl,senderName:username||"User"})
      });
      const raw=await response.text();
      let result={};
      try{result=raw?JSON.parse(raw):{};}catch{throw new Error("Server se sahi response nahi mila. Internet check karke dobara bhejein.");}
      // AI reply fail ho tab bhi server par save hua user message chat mein dikhna chahiye.
      if(result?.saved) {
        const now=Date.now();
        const localRecord={text:message,imageUrl,...(result.ticket?{ticketNumber:result.ticket.ticketNumber,ticketStatus:result.ticket.status}:{}),senderId:user.id,senderName:username||"User",senderType:"user",createdAt:now};
        setHelpChatMessages(previous=>[...previous,{id:result.messageId||String(now),...localRecord}]);
        if(result.reply) setHelpChatMessages(previous=>[...previous,{id:"ai-"+(now+1),text:result.reply,...(result.actionType?{actionType:result.actionType}:{}),senderId:"gen-video-live-ai",senderName:"Gen Video Live AI",senderType:"ai",createdAt:now+1}]);
        setHelpChatDraft("");
        setHelpChatImageDraft(null);
      }
      if(!response.ok||!result?.saved) throw new Error(result?.error||"Message server par save nahi hua. Dobara try karein.");
      if(helpChatType==="support") {
        const ticketText=result.ticket?.ticketNumber?("Ticket Number: "+result.ticket.ticketNumber+"\\nExpected response: 1–2 din\\nStatus: "+(result.ticket.status||"Pending")):"Aapka message Support Team ko mil gaya hai.";
        Alert.alert("Support ticket created",ticketText);
      }
      else if(result.aiError) Alert.alert("Message sent","Aapka sawal save ho gaya hai, lekin AI jawab abhi nahi de saka. Thori dair baad dobara try karein.");
    }catch(error){
      Alert.alert("Chat",error?.message||"Message send nahi hua. Internet check karein.");
    }finally{setHelpChatSending(false);}
  }

  async function sendAiPasswordResetLink(messageId) {
    const targetEmail=String(user?.email||"").trim();
    if(!targetEmail) {
      Alert.alert("Email required","Apne Gen Video Live account ke registered email se login karein.");
      return;
    }
    setHelpChatSending(true);
    try {
      const response=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${API_KEY}`,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({requestType:"PASSWORD_RESET",email:targetEmail})
      });
      const data=await response.json();
      if(!response.ok) {
        const code=data?.error?.message||"";
        if(code==="TOO_MANY_ATTEMPTS_TRY_LATER") throw new Error("Bohat zyada koshish hui hai. Kuch dair baad dobara try karein.");
        if(code==="OPERATION_NOT_ALLOWED") throw new Error("Firebase mein Email/Password sign-in enable nahi hai.");
        if(code==="EMAIL_NOT_FOUND") throw new Error("Is email par password reset available nahi. Agar aap Google ya Facebook se login karte hain to usi method se login karein.");
        throw new Error("Password reset email nahi bheji ja saki. Dobara try karein.");
      }
      setHelpChatMessages(previous=>[
        ...previous.map(item=>item.id===messageId?{...item,actionType:"password_reset_sent"}:item),
        {id:"reset-sent-"+Date.now(),text:"Secure password reset link aapke registered email par bhej diya gaya hai. Apna Inbox ya Spam folder check karein, email ke link se naya password set karein.",senderId:"gen-video-live-ai",senderName:"Gen Video Live AI",senderType:"ai",createdAt:Date.now()}
      ]);
    } catch(error) {
      Alert.alert("Password reset",error?.message||"Dobara try karein.");
    } finally {
      setHelpChatSending(false);
    }
  }

  function renderAICallingAgent() {
    const config=aiCallConfig||{};
    const accessText=!config.enabled?"AI Calling Agent abhi admin ne enable nahi kiya.":!config.allowed?"Aapke account ko abhi access nahi mila.":Number(config.remainingSeconds||0)<=0?"Aapka daily usage limit khatam ho gaya hai.":"Aap access ke liye request bhej sakte hain.";
    return <View style={{flex:1,backgroundColor:C.bg}}>
      <View style={{height:60,paddingHorizontal:15,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.card2}}>
        <TouchableOpacity onPress={()=>setPage("HelpSupport")}><Text style={{color:C.magenta,fontSize:29,marginRight:14}}>‹</Text></TouchableOpacity>
        <View style={{flex:1}}><Text style={{color:C.white,fontSize:18,fontWeight:"900"}}>AI Calling Agent</Text><Text style={{color:C.gray,fontSize:10,marginTop:2}}>Voice support • Live captions • Translation</Text></View>
        <Text style={{fontSize:22}}>☎️</Text>
      </View>
      <ScrollView removeClippedSubviews={false} style={{flex:1}} contentContainerStyle={{padding:16,paddingBottom:35}}>
        <View style={{backgroundColor:C.card,borderRadius:16,padding:15,borderWidth:1,borderColor:C.card2}}>
          <Text style={{color:C.white,fontSize:17,fontWeight:"900"}}>Gen Video Live Voice Assistant</Text>
          <Text style={{color:C.gray,fontSize:12,lineHeight:19,marginTop:7}}>In-app voice support aur baad mein external mobile-number calls. Admin access aur daily minutes control karega.</Text>
          {aiCallLoading?<ActivityIndicator color={C.magenta} style={{marginTop:18}}/>:<>
            <View style={{marginTop:14,padding:11,borderRadius:10,backgroundColor:C.card2}}>
              <Text style={{color:C.gold,fontWeight:"900",fontSize:12}}>SERVICE STATUS</Text>
              <Text style={{color:config.enabled?C.green:C.gray,fontWeight:"800",marginTop:5}}>{config.enabled?"Admin ne service enable ki hai":"Service abhi disabled hai"}</Text>
              <Text style={{color:C.gray,fontSize:11,marginTop:5}}>{accessText}</Text>
              <Text style={{color:C.gray,fontSize:11,marginTop:5}}>Daily limit: {Number(config.dailyMinutes||0)} min • Remaining: {Math.floor(Number(config.remainingSeconds||0)/60)} min</Text>
              <Text style={{color:C.gray,fontSize:11,marginTop:5}}>Calling provider: {config.providerConnected?"Configured":"Not connected yet"}</Text>
              <Text style={{color:C.gray,fontSize:11,marginTop:5}}>Provider-verified languages: {Array.isArray(config.languages)&&config.languages.length?config.languages.join(", "):"Pending confirmation"}</Text>
            </View>
            <Text style={{color:C.white,fontWeight:"900",marginTop:18,marginBottom:8}}>Call type</Text>
            <View style={{flexDirection:"row",gap:8}}>
              <TouchableOpacity onPress={()=>setAiCallChannel("in_app")} style={{flex:1,padding:12,borderRadius:11,backgroundColor:aiCallChannel==="in_app"?C.pink:C.card2,alignItems:"center"}}><Text style={{color:C.white,fontWeight:"900"}}>In-app voice</Text></TouchableOpacity>
              <TouchableOpacity onPress={()=>{setAiCallChannel("phone");setAiCallPhoneConsent(false);}} style={{flex:1,padding:12,borderRadius:11,backgroundColor:aiCallChannel==="phone"?C.pink:C.card2,alignItems:"center"}}><Text style={{color:C.white,fontWeight:"900"}}>Mobile number</Text></TouchableOpacity>
            </View>
            {aiCallChannel==="phone"&&<>
              <TextInput value={aiCallPhone} onChangeText={value=>{setAiCallPhone(value);setAiCallPhoneConsent(false);}} keyboardType="phone-pad" placeholder="+923001234567" placeholderTextColor={C.gray} style={{marginTop:12,backgroundColor:C.card2,borderRadius:10,padding:12,color:C.white}}/>
              <TouchableOpacity onPress={()=>setAiCallPhoneConsent(value=>!value)} style={{flexDirection:"row",alignItems:"center",marginTop:10,gap:9}}>
                <Text style={{color:aiCallPhoneConsent?C.green:C.gray,fontSize:20}}>{aiCallPhoneConsent?"☑":"□"}</Text>
                <Text style={{color:C.gray,fontSize:11,flex:1}}>Main is number par AI call request aur phone number ko is maqsad ke liye process karne ki ijazat deta/deti hoon.</Text>
              </TouchableOpacity>
            </>}
            <TouchableOpacity disabled={aiCallRequesting||aiCallLoading} onPress={submitAICallRequest} style={{marginTop:16,backgroundColor:C.pink,borderRadius:12,padding:14,alignItems:"center",opacity:aiCallRequesting?0.6:1}}>
              {aiCallRequesting?<ActivityIndicator color="#fff"/>:<Text style={{color:C.white,fontWeight:"900"}}>Send access / setup request</Text>}
            </TouchableOpacity>
            <Text style={{color:C.gray,fontSize:10,lineHeight:16,marginTop:10}}>Note: Yeh request hai, live call nahi. ZEGOCLOUD AI Agent aur phone-network provider ki real connection aur testing mukammal hone ke baad hi call start hogi. Live captions, translation aur interruption handling provider connect hone par activate honge.</Text>
          </>}
        </View>
        {!!aiCallError&&<TouchableOpacity onPress={openAICallingAgent} style={{marginTop:12,padding:12,backgroundColor:C.card,borderRadius:10}}><Text style={{color:"#ff8a8a"}}>{aiCallError}</Text><Text style={{color:C.magenta,marginTop:5}}>Retry</Text></TouchableOpacity>}
        <Text style={{color:C.white,fontWeight:"900",fontSize:16,marginTop:22,marginBottom:10}}>Request history</Text>
        {aiCallHistory.length?aiCallHistory.map(item=><View key={item.id} style={{backgroundColor:C.card,borderRadius:11,padding:12,marginBottom:8}}><Text style={{color:C.white,fontWeight:"800"}}>{item.channel==="phone"?"Mobile number call":"In-app voice call"} request</Text><Text style={{color:C.gold,fontSize:11,marginTop:4}}>Status: {item.status||"Pending"}</Text><Text style={{color:C.gray,fontSize:10,marginTop:4}}>{item.createdAt?new Date(item.createdAt).toLocaleString():""}</Text></View>):<Text style={{color:C.gray,fontSize:12}}>Abhi koi request nahi.</Text>}
      </ScrollView>
    </View>;
  }

  function renderHelpChat() {
    const isAI=helpChatType==="ai";
    return <KeyboardAvoidingView style={{flex:1,backgroundColor:C.bg}} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={Platform.OS==="android"?(StatusBar.currentHeight||0):0}>
      <View style={{flex:1,backgroundColor:C.bg}}>
        <View style={{height:62,paddingHorizontal:16,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.card2}}>
          <TouchableOpacity onPress={()=>setPage("HelpSupport")}><Text style={{color:C.magenta,fontSize:30,marginRight:14}}>‹</Text></TouchableOpacity>
          <View style={{flex:1}}><Text style={{color:C.white,fontSize:17,fontWeight:"900"}}>{isAI?"AI Help Chat":"Help Support"}</Text><Text style={{color:C.gray,fontSize:10,marginTop:3}}>{isAI?"Gen Video Live AI Assistant":"Support Team Inbox"}</Text></View><Text style={{fontSize:22}}>{isAI?"🤖":"🎧"}</Text>
        </View>
        <View style={{margin:12,padding:10,borderRadius:10,backgroundColor:C.card}}><Text style={{color:C.gray,fontSize:11,lineHeight:17}}>{isAI?"AI aapke sawalon ka jawab dega. Agar AI service temporarily unavailable ho to Help Support par human team se rabta karein.":"Aapka message secure Support Inbox mein jayega. Support Team Admin Panel se jawab de sakti hai."}</Text></View>
        <ScrollView removeClippedSubviews={false} style={{flex:1}} contentContainerStyle={{padding:14,gap:10,flexGrow:1,justifyContent:"flex-end"}} keyboardShouldPersistTaps="handled">
          {helpChatLoading?<ActivityIndicator color={C.magenta} size="large"/>:helpChatMessages.length===0?<View style={{alignItems:"center",padding:28}}><Text style={{fontSize:38}}>{isAI?"🤖":"🎧"}</Text><Text style={{color:C.white,fontWeight:"900",fontSize:16,marginTop:10}}>{isAI?"Ask AI Help":"Welcome to Help Support"}</Text><Text style={{color:C.gray,fontSize:12,textAlign:"center",marginTop:7}}>{isAI?"Apna sawal type karein ya neeche Video Report select karein.":"Apna masla ya screenshot neeche bhejein."}</Text>
            {isAI&&<View style={{width:"100%",gap:9,marginTop:18}}>
              <TouchableOpacity onPress={()=>setHelpChatDraft("")} style={{backgroundColor:C.card2,borderRadius:12,padding:13,borderWidth:1,borderColor:C.magenta}}>
                <Text style={{color:C.white,fontWeight:"900"}}>💬 Ask an AI question</Text>
                <Text style={{color:C.gray,fontSize:11,marginTop:4}}>Apna koi bhi sawal neeche message box mein likhein</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={()=>setPage("SafetyEngine")} style={{backgroundColor:C.card2,borderRadius:12,padding:13,borderWidth:1,borderColor:C.pink}}>
                <Text style={{color:C.white,fontWeight:"900"}}>🎬 Video Report</Text>
                <Text style={{color:C.gray,fontSize:11,marginTop:4}}>Video report form kholein</Text>
              </TouchableOpacity>
            </View>}
          </View>:helpChatMessages.map(item=><View key={item.id} style={{alignSelf:item.senderType==="user"?"flex-end":"flex-start",maxWidth:"88%",backgroundColor:item.senderType==="user"?"#472044":C.card,borderRadius:15,padding:12}}>
            {!!item.imageUrl&&<Image source={{uri:item.imageUrl}} style={{width:220,height:180,borderRadius:10,marginBottom:item.text?8:0}} resizeMode="contain"/>}
            {!!(item.text||item.message)&&<Text style={{color:C.white,fontSize:14,lineHeight:20}}>{item.text||item.message}</Text>}
            {item.actionType==="password_reset"&&<TouchableOpacity onPress={()=>sendAiPasswordResetLink(item.id)} disabled={helpChatSending} style={{marginTop:10,paddingVertical:12,paddingHorizontal:13,borderRadius:10,backgroundColor:C.pink,alignItems:"center",opacity:helpChatSending?0.6:1}}><Text style={{color:"#fff",fontSize:13,fontWeight:"900"}}>{helpChatSending?"Sending...":"Send Password Reset Link"}</Text></TouchableOpacity>}
            {item.actionType==="password_reset_sent"&&<Text style={{color:C.green,fontSize:11,fontWeight:"900",marginTop:8}}>✓ Reset email sent</Text>}
            {!!item.ticketNumber&&<View style={{marginTop:8,padding:8,borderRadius:8,backgroundColor:C.card2}}><Text style={{color:C.gold,fontSize:11,fontWeight:"900"}}>Ticket: {item.ticketNumber}</Text><Text style={{color:C.gray,fontSize:10,marginTop:3}}>Status: {item.ticketStatus||"Pending"} • Expected response: 1–2 din</Text></View>}
            <Text style={{color:"#aaa",fontSize:9,textAlign:"right",marginTop:6}}>{item.createdAt?new Date(item.createdAt).toLocaleString():""}</Text>
          </View>)}
        </ScrollView>
        {!!helpChatImageDraft?.uri&&<View style={{paddingHorizontal:12,paddingTop:8,flexDirection:"row",alignItems:"center",gap:10}}><Image source={{uri:helpChatImageDraft.uri}} style={{width:66,height:66,borderRadius:9}}/><Text style={{color:C.gray,flex:1,fontSize:12}}>Screenshot attached</Text><TouchableOpacity onPress={()=>setHelpChatImageDraft(null)} disabled={helpChatSending}><Text style={{color:C.pink,fontSize:20,fontWeight:"900"}}>×</Text></TouchableOpacity></View>}
        <View style={{flexDirection:"row",alignItems:"center",padding:10,borderTopWidth:1,borderTopColor:C.card2,gap:8}}>
          <TouchableOpacity onPress={chooseHelpChatImage} disabled={helpChatSending} style={{width:42,height:44,alignItems:"center",justifyContent:"center",backgroundColor:C.card2,borderRadius:22}}><Text style={{color:C.white,fontSize:28,fontWeight:"500",lineHeight:30}}>+</Text></TouchableOpacity>
          <TextInput style={{flex:1,minHeight:44,maxHeight:110,backgroundColor:C.card,borderRadius:22,paddingHorizontal:15,paddingVertical:10,color:C.white}} value={helpChatDraft} onChangeText={setHelpChatDraft} placeholder="Message likhein..." placeholderTextColor={C.gray} multiline maxLength={2000}/>
          <TouchableOpacity onPress={sendHelpChatMessage} disabled={helpChatSending||(!helpChatDraft.trim()&&!helpChatImageDraft)} style={{backgroundColor:C.pink,borderRadius:22,paddingHorizontal:17,paddingVertical:13,opacity:helpChatSending||(!helpChatDraft.trim()&&!helpChatImageDraft)?0.5:1}}>{helpChatSending?<ActivityIndicator color="#fff"/>:<Text style={{color:"#fff",fontWeight:"900"}}>Send</Text>}</TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>;
  }

  function openHelpTopic(category,title) {
    setHelpTopicCategory(category);
    setHelpTopicTitle(title);
    setHelpArticleFeedback("");
    setHelpArticleFeedbackStatus("");
    setPage("HelpTopic");
  }

  async function submitHelpArticleFeedback(value) {
    if(helpArticleFeedbackSending) return;
    if(!user?.id||!user?.token) {
      setHelpArticleFeedbackStatus("Feedback bhejne ke liye pehle login karein.");
      return;
    }
    setHelpArticleFeedbackSending(true);
    setHelpArticleFeedbackStatus("");
    try {
      const articleKey=encodeURIComponent(helpTopicTitle).replace(/\./g,"%2E");
      const response=await fetch(`https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app/users/${user.id}/helpArticleFeedback/${articleKey}.json?auth=${user.token}`,{
        method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({article:helpTopicTitle,feedback:value,userId:user.id,createdAt:Date.now()})
      });
      if(!response.ok) throw new Error("Feedback save nahi ho saka.");
      setHelpArticleFeedback(value);
      setHelpArticleFeedbackStatus("Thanks for feedback!");
    } catch(error) {
      setHelpArticleFeedbackStatus(error?.message||"Feedback save nahi ho saka. Dobara try karein.");
    } finally {
      setHelpArticleFeedbackSending(false);
    }
  }

  function openForYouHelp() {
    setHelpTopicCategory("For You");
    setPage("ForYouHelp");
  }

  function renderForYouHelp() {
    const articles=[
      "What is For You on Gen Video Live?",
      "Why do you see certain posts on Gen Video Live?",
      "How to manage your For You feed",
      "What is the Feed Interest Card?",
      "How to manage your interest tabs",
      "Refresh your For You feed",
      "Report a technical problem"
    ];
    return <View style={{flex:1,backgroundColor:C.bg}}>
      <View style={{height:60,paddingHorizontal:16,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.card2}}>
        <TouchableOpacity onPress={()=>setPage("HelpSupport")}><Text style={{color:C.magenta,fontSize:30,marginRight:14}}>‹</Text></TouchableOpacity>
        <Text style={{color:C.white,fontSize:19,fontWeight:"900",flex:1}}>For You</Text>
      </View>
      <ScrollView removeClippedSubviews={false} contentContainerStyle={{padding:18,paddingBottom:42}}>
        <Text style={{color:C.white,fontSize:26,fontWeight:"900",marginBottom:10}}>For You</Text>
        <Text style={{color:C.gray,fontSize:14,lineHeight:21,marginBottom:22}}>For You feed aur recommendations ke bare mein madad hasil karein. Kisi topic par tap karein; uski tafseel alag page par khulegi.</Text>
        <Text style={{color:C.white,fontSize:19,fontWeight:"900",marginBottom:12}}>Jump to a section</Text>
        {articles.map((title,index)=><TouchableOpacity key={title} onPress={()=>openHelpTopic("For You",title)} style={{paddingVertical:16,borderBottomWidth:1,borderBottomColor:C.card2,flexDirection:"row",alignItems:"center"}}>
          <Text style={{color:C.magenta,fontSize:15,fontWeight:"800",flex:1,lineHeight:22}}>{title}</Text><Text style={{color:C.gray,fontSize:25,marginLeft:10}}>›</Text>
        </TouchableOpacity>)}
      </ScrollView>
    </View>;
  }

  function renderHelpSupport() {
    const groups=[
      {name:"Account",items:["Account recovery","Login and password","Profile settings","My account is restricted","Account safety"]},
      {name:"Privacy & Safety",items:["Report a technical problem","Account safety","Report an account","Report another issue","Report a direct message"]},
      {name:"Posts",items:["For You feed","Refresh your For You feed","Video upload problem","My posts are not getting views","Video Report"]},
      {name:"For You",items:["What is For You on Gen Video Live?","Why do you see certain posts on Gen Video Live?","How to manage your For You feed","What is the Feed Interest Card?","How to manage your interest tabs"]},
      {name:"LIVE",items:["LIVE events","How to go LIVE","LIVE match","LIVE gifts","LIVE access problem"]},
      {name:"Using Gen Video Live",items:["Direct messages","Following and unfollowing","Manage direct messages","Liking and saving","Removing followers"]},
      {name:"Monetization",items:["Creator rewards","Advertising and promotion","LIVE promotion","Earnings and payments","Monetization eligibility"]},
      {name:"Other",items:["Discover and search","Creator subscriptions","App settings","Support history","Other issue"]}
    ];
    const openCategory=(name)=>name==="For You"?openForYouHelp():openHelpTopic(name,name);
    return <View style={{flex:1,backgroundColor:C.bg}}>
      <View style={{height:60,paddingHorizontal:16,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.card2}}>
        <TouchableOpacity onPress={()=>setPage("Settings")}><Text style={{color:C.magenta,fontSize:30,marginRight:14}}>‹</Text></TouchableOpacity>
        <Text style={{color:C.white,fontSize:19,fontWeight:"900",flex:1}}>Help Center</Text>
        <TouchableOpacity onPress={()=>openHelpChat("support")}><Text style={{color:C.magenta,fontSize:12,fontWeight:"900"}}>Support</Text></TouchableOpacity>
      </View>
      <ScrollView removeClippedSubviews={false} horizontal showsHorizontalScrollIndicator={false} style={{maxHeight:62,borderBottomWidth:1,borderBottomColor:C.card2}} contentContainerStyle={{paddingHorizontal:12,alignItems:"center",gap:9}}>
        {groups.map(group=><TouchableOpacity key={group.name} onPress={()=>openCategory(group.name)} style={{paddingHorizontal:16,paddingVertical:10,borderRadius:24,backgroundColor:C.card2}}><Text style={{color:C.white,fontWeight:"800",fontSize:12}}>{group.name}</Text></TouchableOpacity>)}
      </ScrollView>
      <ScrollView removeClippedSubviews={false} style={{flex:1}} contentContainerStyle={{paddingHorizontal:18,paddingTop:18,paddingBottom:105}}>
        <Text style={{color:C.white,fontSize:27,fontWeight:"900",marginBottom:8}}>How can we help?</Text>
        <Text style={{color:C.gray,fontSize:13,lineHeight:19,marginBottom:18}}>Gen Video Live ke account, videos, LIVE aur safety se mutaliq madad yahan hasil karein.</Text>
        <ScrollView removeClippedSubviews={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10,marginBottom:22}}>
          {[
            ["♙","Account recovery","Account"],
            ["🛡","Safety Center","Privacy & Safety"],
            ["▶","Video Report","Posts"],
            ["◷","Support history","Other"],
            ["🤖","AI Help Chat","Other"],
            ["☎","AI Calling Agent","Other"],
            ["✨","For You Guide","For You"]
          ].map(([icon,title,category])=><TouchableOpacity key={title} onPress={()=>title==="AI Help Chat"?openHelpChat("ai"):title==="AI Calling Agent"?openAICallingAgent():category==="For You"?openForYouHelp():openHelpTopic(category,title)} style={{width:148,minHeight:112,padding:15,borderRadius:16,backgroundColor:C.card,borderWidth:1,borderColor:C.card2}}>
            <Text style={{fontSize:24,color:C.magenta}}>{icon}</Text><Text style={{color:C.white,fontWeight:"900",fontSize:14,marginTop:12}}>{title}</Text>
          </TouchableOpacity>)}
        </ScrollView>
        <Text style={{color:C.white,fontSize:20,fontWeight:"900",marginBottom:12}}>Frequently asked questions</Text>
        {["For You feed","Report a technical problem","Refresh your For You feed","Profile view history"].map(title=><TouchableOpacity key={title} onPress={()=>openHelpTopic("Frequently asked questions",title)} style={{paddingVertical:16,borderBottomWidth:1,borderBottomColor:C.card2,flexDirection:"row",alignItems:"center"}}><Text style={{color:C.white,fontSize:15,flex:1}}>{title}</Text><Text style={{color:C.gray,fontSize:25}}>›</Text></TouchableOpacity>)}
        {groups.map(group=><View key={group.name} style={{marginTop:24,paddingTop:20,borderTopWidth:1,borderTopColor:C.card2}}>
          <TouchableOpacity onPress={()=>openCategory(group.name)} style={{flexDirection:"row",alignItems:"center",marginBottom:7}}><Text style={{color:C.white,fontSize:21,fontWeight:"900",flex:1}}>{group.name}</Text><Text style={{color:C.magenta,fontWeight:"800"}}>See more ›</Text></TouchableOpacity>
          {group.items.slice(0,5).map(title=><TouchableOpacity key={title} onPress={()=>openHelpTopic(group.name,title)} style={{paddingVertical:14,flexDirection:"row",alignItems:"center"}}><Text style={{color:C.white,fontSize:15,flex:1}}>{title}</Text><Text style={{color:C.gray,fontSize:25}}>›</Text></TouchableOpacity>)}
        </View>)}
      </ScrollView>
      <TouchableOpacity onPress={()=>openHelpChat("support")} style={{position:"absolute",left:18,right:18,bottom:14,backgroundColor:C.pink,borderRadius:30,paddingVertical:16,alignItems:"center",flexDirection:"row",justifyContent:"center",gap:9}}>
        <Text style={{color:"#fff",fontSize:17}}>▣</Text><Text style={{color:"#fff",fontSize:16,fontWeight:"900"}}>Chat with us</Text>
      </TouchableOpacity>
    </View>;
  }

  function renderHelpTopic() {
    const groups={
      "Account":["Account recovery","Login and password","Profile settings","My account is restricted","Account safety"],
      "Privacy & Safety":["Report a technical problem","Account safety","Report an account","Report another issue","Report a direct message"],
      "Posts":["For You feed","Refresh your For You feed","Video upload problem","My posts are not getting views","Video Report"],
      "For You":["What is For You on Gen Video Live?","Why do you see certain posts on Gen Video Live?","How to manage your For You feed","What is the Feed Interest Card?","How to manage your interest tabs"],
      "LIVE":["LIVE events","How to go LIVE","LIVE match","LIVE gifts","LIVE access problem"],
      "Using Gen Video Live":["Direct messages","Following and unfollowing","Manage direct messages","Liking and saving","Removing followers"],
      "Monetization":["Creator rewards","Advertising and promotion","LIVE promotion","Earnings and payments","Monetization eligibility"],
      "Other":["Discover and search","Creator subscriptions","App settings","Support history","Other issue"]
    };
    const isForYouArticle=helpTopicCategory==="For You" && helpTopicTitle!=="Report a technical problem";
    const isTechnicalProblemArticle=helpTopicCategory==="For You" && helpTopicTitle==="Report a technical problem";
    const forYouIntro="For You feed aapko videos discover karne mein madad deta hai. Neeche diye gaye articles mein recommendations aur feed controls ki tafseel hai.";
    const forYouArticleContent={
      "What is For You on Gen Video Live?":<><Text style={{color:C.white,fontSize:19,fontWeight:"900",marginTop:8,marginBottom:10}}>What is For You on Gen Video Live?</Text><Text style={{color:C.gray,fontSize:15,lineHeight:23}}>For You aapki feed hai jahan videos dikhaye jate hain. Aapki dekhi hui videos aur engagement se feed ko aapki pasand ke mutabiq behtar banane mein madad mil sakti hai. App kholne par Home feed mein For You tab se videos dekh sakte hain.</Text></>,
      "Why do you see certain posts on Gen Video Live?":<><Text style={{color:C.white,fontSize:19,fontWeight:"900",marginTop:8,marginBottom:10}}>Why do you see certain posts?</Text><Text style={{color:C.gray,fontSize:15,lineHeight:23}}>Recommendations par aapki recent activity, video ki popularity, video kitni nayi hai, video ki length aur creator ko follow karna jaise factors asar daal sakte hain. TikTok ke screenshot mein post ko press-and-hold karke “Why this post” dekhne ka option hai; Gen Video Live mein yeh exact option abhi confirm nahi hai.</Text><Text style={{color:C.gray,fontSize:15,lineHeight:23,marginTop:12}}>Agar aapko kisi video ke bare mein madad chahiye, us video ka screenshot ya link Help Support ko bhej sakte hain.</Text></>,
      "How to manage your For You feed":<><Text style={{color:C.white,fontSize:19,fontWeight:"900",marginTop:8,marginBottom:10}}>How to manage your For You feed</Text><Text style={{color:C.white,fontSize:15,fontWeight:"800",marginTop:8}}>Not interested</Text><Text style={{color:C.gray,fontSize:14,lineHeight:22}}>Agar kisi video mein dilchaspi nahi hai to “Not interested” option nazar aaye to usay tap karne se milti-julti videos kam dikhane ki feedback di ja sakti hai. Gen Video Live mein yeh control abhi confirm nahi hai.</Text><Text style={{color:C.white,fontSize:15,fontWeight:"800",marginTop:12}}>Refresh your feed</Text><Text style={{color:C.gray,fontSize:14,lineHeight:22}}>Feed refresh karne se recommendations dobara shape ho sakti hain. Gen Video Live mein dedicated refresh control abhi confirm nahi hai.</Text><Text style={{color:C.white,fontSize:15,fontWeight:"800",marginTop:12}}>Filter keywords</Text><Text style={{color:C.gray,fontSize:14,lineHeight:22}}>Keyword filters ka concept specific words, unki variations aur hashtags ko For You aur Following feed se filter karna hai. Yeh control Gen Video Live mein abhi confirm nahi hai.</Text><Text style={{color:C.white,fontSize:15,fontWeight:"800",marginTop:12}}>Manage topics</Text><Text style={{color:C.gray,fontSize:14,lineHeight:22}}>Topic preferences ka concept mukhtalif topics ke mutabiq feed ko adjust karna hai. Gen Video Live mein yeh control abhi confirm nahi hai.</Text><Text style={{color:C.gray,fontSize:13,lineHeight:20,marginTop:12}}>Note: Upar diye gaye controls reference guide ka hissa hain. App mein koi option nazar na aaye to usay available samajh kar follow na karein; Help Support se poochhein.</Text></>,
      "What is the Feed Interest Card?":<><Text style={{color:C.white,fontSize:19,fontWeight:"900",marginTop:8,marginBottom:10}}>What is the Feed Interest Card?</Text><Text style={{color:C.gray,fontSize:15,lineHeight:23}}>Feed Interest Card feed mein aane wala topic card hota hai jo aapki dilchaspi se mutaliq content dikhata hai. Screenshot ke mutabiq, card open karne par Explore page par us topic ka content dekha ja sakta hai; card ka content interests aur activity par based hota hai. Card ko dismiss karne ke liye “Not interested” tap kiya jata hai. Yeh card har region mein available nahi hota. Gen Video Live mein Feed Interest Card aur iska dismiss control abhi confirm nahi hai.</Text></>,
      "How to manage your interest tabs":<><Text style={{color:C.white,fontSize:19,fontWeight:"900",marginTop:8,marginBottom:10}}>How to manage your interest tabs</Text><Text style={{color:C.gray,fontSize:15,lineHeight:23}}>Screenshot ke mutabiq, interest tabs ko reorder karne ke liye Explore page par tabs manage karne wala button tap kiya jata hai, phir Handle ko press-and-hold karke drag kiya jata hai. Tab delete karne ke liye isi manage screen par us tab ke saath Delete tap kiya jata hai. Agar maximum tabs ki limit poori ho jaye to aakhri tab automatically remove ho sakta hai. Gen Video Live mein interest tabs aur in controls ki availability abhi confirm nahi hai.</Text></>,
      "Refresh your For You feed":<>
        <Text style={{color:C.white,fontSize:19,fontWeight:"900",marginTop:8,marginBottom:10}}>Refreshing your For You feed on Gen Video Live</Text>
        <Text style={{color:C.gray,fontSize:15,lineHeight:23}}>Aap Gen Video Live par apni For You feed refresh karke recommended content update kar sakte hain. Refresh select karne ke baad aapko kuch popular content dikhaya jata hai. Is content par aapke interactions, jaise like aur comment, recommendations ko dobara shape karne mein madad karte hain aur batate hain ke aap kis tarah ki posts pasand karte hain.</Text>
        <Text style={{color:C.gray,fontSize:15,lineHeight:23,marginTop:12}}>Aap apni For You feed ko manage karke followed accounts ke bahar ke creators ka content zyada ya kam dekhne ke liye bhi tailor kar sakte hain. Is bare mein “How to manage your For You feed” aur interest topics wali guide dekhein.</Text>
        <Text style={{color:C.white,fontSize:17,fontWeight:"900",marginTop:18,marginBottom:8}}>Jump to a section</Text>
        {["How to refresh your For You feed","From settings","From the For You feed (select regions)","What happens after refreshing","Troubleshooting on Gen Video Live"].map((item,index)=><Text key={index} style={{color:C.magenta,fontSize:14,lineHeight:23,marginBottom:4}}>• {item}</Text>)}
        <Text style={{color:C.white,fontSize:17,fontWeight:"900",marginTop:18,marginBottom:8}}>How to refresh your For You feed</Text>
        <Text style={{color:C.white,fontSize:15,fontWeight:"800",marginTop:8,marginBottom:7}}>From settings</Text>
        {["Gen Video Live app mein neeche Profile par tap karein.","Upar Menu button par tap karein.","Settings and privacy kholein, phir Content Preferences par tap karein.","Refresh your For You feed select karein aur screen par diye gaye steps follow karein. Refresh hone ke baad is action ko undo nahi kiya ja sakta."].map((item,index)=><Text key={index} style={{color:C.gray,fontSize:14,lineHeight:22,marginBottom:9}}>{index+1}. {item}</Text>)}
        <Text style={{color:C.white,fontSize:15,fontWeight:"800",marginTop:12,marginBottom:7}}>From the For You feed (select regions)</Text>
        {["Gen Video Live app ki For You feed par post ko press-and-hold karein ya Share button tap karein.","Why this video par tap karein.","Adjust your For You par tap karein.","Refresh your For You feed select karein aur screen par diye gaye steps follow karein. Refresh hone ke baad is action ko undo nahi kiya ja sakta."].map((item,index)=><Text key={index} style={{color:C.gray,fontSize:14,lineHeight:22,marginBottom:9}}>{index+1}. {item}</Text>)}
        <Text style={{color:C.white,fontSize:17,fontWeight:"900",marginTop:16,marginBottom:8}}>What happens after refreshing?</Text>
        <Text style={{color:C.gray,fontSize:14,lineHeight:22}}>Gen Video Live par, refresh karne se sirf For You feed affect hoti hai. Following feed, profile, inbox aur ads par asar nahi hota. Refresh ke baad popular content dikhaya ja sakta hai aur aapke likes/comments recommendations ko shape karne mein madad karte hain.</Text>
        <Text style={{color:C.white,fontSize:17,fontWeight:"900",marginTop:16,marginBottom:8}}>Troubleshooting on Gen Video Live</Text>
        <Text style={{color:C.gray,fontSize:14,lineHeight:22,marginBottom:8}}>Agar feed refresh karne mein problem ho to feedback bhejte waqt yeh information dein:</Text>
        {["Kya problem For You feed mein aa rahi hai ya Following feed mein?","Refresh karne par wohi posts nazar aati hain ya mukhtalif posts?"].map((item,index)=><Text key={index} style={{color:C.gray,fontSize:14,lineHeight:22,marginBottom:8}}>• {item}</Text>)}
        <Text style={{color:C.white,fontSize:15,fontWeight:"800",marginTop:10,marginBottom:7}}>Gen Video Live app</Text>
        <Text style={{color:C.gray,fontSize:14,lineHeight:22}}>Need more help? par tap karein aur ticket submit karne ke liye screen par diye gaye steps follow karein.</Text>
        <Text style={{color:C.white,fontSize:15,fontWeight:"800",marginTop:12,marginBottom:7}}>Web browser</Text>
        {["Page ke neeche Was this helpful? mein No select karein. Is option tak pohanchne ke liye scroll karna par sakta hai.","Need more help? par click karein, phir feedback bhejne ka tareeqa select karein.","Ticket submit karne ke liye diye gaye steps follow karein."].map((item,index)=><Text key={index} style={{color:C.gray,fontSize:14,lineHeight:22,marginBottom:8}}>{index+1}. {item}</Text>)}
        <Text style={{color:C.gray,fontSize:13,lineHeight:20,marginTop:14}}>Gen Video Live note: Upar diye gaye refresh steps Gen Video Live ke hain. Gen Video Live mein dedicated “Refresh your For You feed” control abhi confirm nahi hai. Is liye in steps ko Gen Video Live ke maujooda app controls na samjhein. Gen Video Live mein madad chahiye ho to neeche Chat with Support use karein.</Text>
      </>
    };
    const isVideoReport=/video report|report a video|reported video/i.test(helpTopicTitle);
    const technicalProblemContent=<>
      <Text style={{color:C.gray,fontSize:15,lineHeight:23,marginBottom:16}}>You can report any problems that might come up while you use Gen Video Live. You can report issues through the Gen Video Live app or by contacting our Support team.</Text>
      <Text style={{color:C.white,fontSize:17,fontWeight:"900",marginTop:8,marginBottom:8}}>Important things to know:</Text>
      {[
        "If you report content or someone's account, Gen Video Live will not disclose your identity to the person you report. However, we may disclose information where required by law or where necessary to review, investigate, or respond to your report.",
        "Only the Gen Video Live Support team can assist with your requests.",
        "You may be asked to attach relevant screenshots or files, depending on the type of issue you're reporting."
      ].map((item,index)=><Text key={index} style={{color:C.gray,fontSize:14,lineHeight:22,marginBottom:10}}>• {item}</Text>)}
      <Text style={{color:C.white,fontSize:17,fontWeight:"900",marginTop:14,marginBottom:8}}>To report a problem in the Gen Video Live app:</Text>
      {[
        "Make sure you're logged in to the correct account.",
        "Tap Profile at the bottom.",
        "Tap the Menu button at the top, then select Settings.",
        "Tap Help Center. You may need to scroll down.",
        "Tap Chat with Support, then follow the steps to explain your issue."
      ].map((item,index)=><Text key={index} style={{color:C.gray,fontSize:14,lineHeight:22,marginBottom:9}}>{index+1}. {item}</Text>)}
      <Text style={{color:C.white,fontSize:17,fontWeight:"900",marginTop:14,marginBottom:8}}>To report a problem through Support:</Text>
      {[
        "Open Help Center and choose Chat with Support.",
        "Describe the problem and select the relevant topic.",
        "Attach screenshots or files if they help explain the issue, then send your message."
      ].map((item,index)=><Text key={index} style={{color:C.gray,fontSize:14,lineHeight:22,marginBottom:9}}>{index+1}. {item}</Text>)}
      <Text style={{color:C.gray,fontSize:13,lineHeight:20,marginTop:8}}>Note: Gen Video Live does not currently have a separate online reporting form confirmed in the app. Use Chat with Support to contact the Support team.</Text>
    </>;
    const isHistory=/support history/i.test(helpTopicTitle);
    return <View style={{flex:1,backgroundColor:C.bg}}>
      <View style={{height:60,paddingHorizontal:16,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.card2}}>
        <TouchableOpacity onPress={()=>setPage("HelpSupport")}><Text style={{color:C.magenta,fontSize:30,marginRight:14}}>‹</Text></TouchableOpacity>
        <Text style={{color:C.white,fontSize:18,fontWeight:"900",flex:1}}>{helpTopicCategory}</Text>
      </View>
      <ScrollView removeClippedSubviews={false} contentContainerStyle={{padding:18,paddingBottom:40}}>
        <Text style={{color:C.white,fontSize:25,fontWeight:"900",marginBottom:8}}>{helpTopicTitle}</Text>
        {!isTechnicalProblemArticle&&<Text style={{color:C.gray,fontSize:13,lineHeight:20,marginBottom:18}}>{isForYouArticle?forYouIntro:"Gen Video Live Help Center mein is topic ke liye madad hasil karein."}</Text>}
        {isForYouArticle?forYouArticleContent[helpTopicTitle]||null:null}
        {isTechnicalProblemArticle?technicalProblemContent:null}
        {isVideoReport?<TouchableOpacity onPress={()=>setPage("SafetyEngine")} style={{padding:16,backgroundColor:C.card,borderRadius:14,borderWidth:1,borderColor:C.magenta}}><Text style={{color:C.white,fontWeight:"900",fontSize:15}}>Open Video Report</Text><Text style={{color:C.gray,fontSize:12,marginTop:6}}>Video report form aur review request kholein</Text></TouchableOpacity>:null}
        {isHistory?<TouchableOpacity onPress={()=>openHelpChat("support")} style={{padding:15,backgroundColor:C.card,borderRadius:12}}><Text style={{color:C.white,fontWeight:"900"}}>Open Support History</Text><Text style={{color:C.gray,fontSize:12,marginTop:5}}>Apne tickets aur Support Team ke replies chat mein dekhein.</Text></TouchableOpacity>:null}
        {!isForYouArticle&&(groups[helpTopicCategory]||[]).filter(item=>item!==helpTopicTitle).map(item=><TouchableOpacity key={item} onPress={()=>openHelpTopic(helpTopicCategory,item)} style={{paddingVertical:15,borderBottomWidth:1,borderBottomColor:C.card2,flexDirection:"row",alignItems:"center"}}><Text style={{color:C.white,fontSize:15,flex:1}}>{item}</Text><Text style={{color:C.gray,fontSize:24}}>›</Text></TouchableOpacity>)}
        {(isForYouArticle||isTechnicalProblemArticle)?<View style={{marginTop:24,padding:16,borderRadius:14,backgroundColor:C.card,borderWidth:1,borderColor:C.card2}}>
          <Text style={{color:C.white,fontSize:16,fontWeight:"900",marginBottom:12}}>Was this helpful?</Text>
          <View style={{flexDirection:"row",gap:10}}>
            <TouchableOpacity disabled={helpArticleFeedbackSending} onPress={()=>submitHelpArticleFeedback("Yes")} style={{flex:1,paddingVertical:12,borderRadius:10,alignItems:"center",backgroundColor:helpArticleFeedback==="Yes"?C.green:C.card2,borderWidth:1,borderColor:helpArticleFeedback==="Yes"?C.green:C.card2,opacity:helpArticleFeedbackSending?0.6:1}}><Text style={{color:helpArticleFeedback==="Yes"?"#10101a":C.white,fontWeight:"900"}}>{helpArticleFeedbackSending?"Sending...":"Yes"}</Text></TouchableOpacity>
            <TouchableOpacity disabled={helpArticleFeedbackSending} onPress={()=>submitHelpArticleFeedback("No")} style={{flex:1,paddingVertical:12,borderRadius:10,alignItems:"center",backgroundColor:helpArticleFeedback==="No"?C.pink:C.card2,borderWidth:1,borderColor:helpArticleFeedback==="No"?C.pink:C.card2,opacity:helpArticleFeedbackSending?0.6:1}}><Text style={{color:C.white,fontWeight:"900"}}>No</Text></TouchableOpacity>
          </View>
          {helpArticleFeedbackStatus!==""?<Text style={{color:helpArticleFeedback?C.green:C.gray,fontSize:12,marginTop:12,fontWeight:"800"}}>{helpArticleFeedbackStatus}</Text>:null}
        </View>:null}
        <TouchableOpacity onPress={()=>openHelpChat("ai")} style={{marginTop:22,backgroundColor:C.card,borderRadius:14,padding:16,borderWidth:1,borderColor:C.magenta}}>
          <Text style={{color:C.white,fontSize:16,fontWeight:"900"}}>🤖 Ask AI Help Chat</Text><Text style={{color:C.gray,fontSize:12,marginTop:5}}>Apna sawal AI se poochhein.</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={()=>openHelpChat("support")} style={{marginTop:12,backgroundColor:C.pink,borderRadius:14,padding:16,alignItems:"center"}}><Text style={{color:"#fff",fontWeight:"900"}}>Chat with Support</Text></TouchableOpacity>
      </ScrollView>
    </View>;
  }

  function renderSafetyReportPage() {
    return (
      <KeyboardAvoidingView style={{flex:1,backgroundColor:C.bg}} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={Platform.OS==="android"?(StatusBar.currentHeight||0):0}>
      <ScrollView removeClippedSubviews={false} style={styles.pageScroll} contentContainerStyle={[styles.pageContent,{paddingBottom:Platform.OS==="android"?42:30}]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
        <TouchableOpacity onPress={()=>setPage("Settings")}><Text style={styles.backText} translate>‹ Back to Settings</Text></TouchableOpacity>
        <Text style={styles.pageTitle} translate>Help & Support</Text>
        <Text style={styles.pageSubtitle} translate>Gen Video Live safety aur complaints center</Text>
        <View style={styles.card}>
        <TouchableOpacity onPress={()=>openHelpChat("support")} style={[styles.card,{flexDirection:"row",alignItems:"center",marginTop:4}]}>
          <Text style={{fontSize:25,marginRight:14}}>🎧</Text><View style={{flex:1}}><Text style={{color:C.white,fontSize:15,fontWeight:"900"}}>Help Support</Text><Text style={styles.helpText}>Support team ke saath inbox-style chat karein</Text></View><Text style={{color:C.magenta,fontSize:26}}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={()=>openHelpChat("ai")} style={[styles.card,{flexDirection:"row",alignItems:"center",marginTop:10}]}>
          <Text style={{fontSize:25,marginRight:14}}>🤖</Text><View style={{flex:1}}><Text style={{color:C.white,fontSize:15,fontWeight:"900"}}>AI Help Chat</Text><Text style={styles.helpText}>AI Help ke saath chat karein</Text></View><Text style={{color:C.magenta,fontSize:26}}>›</Text>
        </TouchableOpacity>
          <Text style={styles.sectionTitle} translate>🛡 AI Content Safety Engine</Text>
          <Text style={styles.helpText} translate>Yahan se video aur audio safety ke review requests manage honge.</Text>
          {SAFETY_CHECKS.map(item=>(
            <View key={item.id} style={{paddingVertical:12,borderBottomWidth:1,borderBottomColor:"#333044"}}>
              <Text style={{color:C.white,fontWeight:"800",fontSize:14}}>{item.title}</Text>
              <Text style={styles.helpText}>{item.detail}</Text>
              <Text style={{color:C.gold,fontSize:11,fontWeight:"800",marginTop:6}} translate>Review service: provider connection required</Text>
            </View>
          ))}
          <View style={{backgroundColor:"#342a1d",borderRadius:12,padding:12,marginTop:14}}>
            <Text style={{color:"#ffd27a",fontWeight:"900"}} translate>Important</Text>
            <Text style={{color:"#e7d8bd",fontSize:12,lineHeight:18,marginTop:5}} translate>Report queue ab app mein tayyar hai. Automatic AI video/audio scanning, copyright fingerprint matching aur unsafe-content detection abhi active nahi hain; in ke liye secure server-side moderation provider connect karna zaroori hai. Filhal submitted reports review ke liye pending rahengi.</Text>
          </View>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>✉️ Contact Us</Text>
          <Text style={styles.helpText}>Gen Video Live team se email ke zariye rabta karein.</Text>
          <TouchableOpacity onPress={()=>Linking.openURL("mailto:payments@genvideolive.online?subject=Gen%20Video%20Live%20Support").catch(()=>RNAlert.alert("Contact Us","Email app open nahi ho saki."))} style={{marginTop:10,padding:13,borderRadius:11,backgroundColor:C.card2,flexDirection:"row",alignItems:"center"}}>
            <Text style={{fontSize:20,marginRight:10}}>📧</Text>
            <Text style={{color:C.magenta,fontWeight:"900",flex:1}}>payments@genvideolive.online</Text>
            <Text style={{color:C.gray,fontSize:18}}>›</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle} translate>📩 Submit a complaint / report</Text>
          <Text style={styles.fieldLabel} translate>Report type</Text>
          {["Low-quality video","Reported video review","Copyright music/audio","Unsafe content","Other support complaint"].map(item=>(
            <TouchableOpacity key={item} onPress={()=>setSafetyCategory(item)} style={{padding:12,borderRadius:10,marginBottom:7,backgroundColor:safetyCategory===item?"#17382f":C.card2,borderWidth:1,borderColor:safetyCategory===item?C.green:"#39334d"}}>
              <Text style={{color:safetyCategory===item?C.green:C.white,fontWeight:"800"}}>{safetyCategory===item?"✓ ":"○ "}{item}</Text>
            </TouchableOpacity>
          ))}
          <Text style={styles.fieldLabel} translate>Video / post link (optional)</Text>
          <TextInput style={styles.input} value={safetyTargetUrl} onChangeText={setSafetyTargetUrl} placeholder="Paste video or post link" placeholderTextColor={C.gray} autoCapitalize="none"/>
          <Text style={styles.fieldLabel} translate>Complaint details</Text>
          <TextInput style={[styles.input,{minHeight:110,textAlignVertical:"top"}]} value={safetyDescription} onChangeText={setSafetyDescription} placeholder="Masla tafseel se likhein..." placeholderTextColor={C.gray} multiline maxLength={2000} returnKeyType="default"/>
          <Text style={styles.fieldLabel} translate>Screenshot / image (optional)</Text>
          <TouchableOpacity onPress={chooseSafetyImage} activeOpacity={0.8} style={{minHeight:92,borderWidth:1,borderStyle:"dashed",borderColor:C.magenta,borderRadius:13,backgroundColor:"#151522",padding:12,flexDirection:"row",alignItems:"center",gap:12}}>
            {safetyImage?.uri ? <Image source={{uri:safetyImage.uri}} style={{width:76,height:76,borderRadius:9}} resizeMode="cover"/> : <Text style={{fontSize:30}} translate>🖼️</Text>}
            <View style={{flex:1}}>
              <Text style={{color:C.white,fontWeight:"800"}}>{safetyImage?.fileName|| (safetyImage?.uri?"Screenshot selected":"Choose from Gallery")}</Text>
              <Text style={{color:C.gray,fontSize:11,marginTop:5}} translate>Tap karke screenshot ya photo attach karein</Text>
            </View>
            <Text style={{color:C.magenta,fontWeight:"900"}}>{safetyImage?.uri?"Change":"＋"}</Text>
          </TouchableOpacity>
          {safetyImage?.uri&&<TouchableOpacity onPress={()=>setSafetyImage(null)} style={{alignSelf:"flex-end",paddingVertical:8}}><Text style={{color:C.pink,fontWeight:"800"}} translate>Remove image ✕</Text></TouchableOpacity>}
          <Button title={safetySubmitting?"Submitting...":"Submit Report"} onPress={submitSafetyReport} disabled={safetySubmitting}/>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  function applyAppearancePalette(index) {
    const theme=APPEARANCE_THEMES[index]||APPEARANCE_THEMES[0];
    C.bg=theme.bg; C.card=theme.card; C.card2=theme.card2; C.magenta=theme.accent; C.pink=theme.accent; C.white=theme.text||"#ffffff"; C.gray=theme.muted||"#aaaabd";
    styles=createStyles();
  }

  async function saveAppearanceTheme(index) {
    applyAppearancePalette(index);
    setAppearanceTheme(index);
    try { await AsyncStorage.setItem("genVideoLive.appearanceTheme.v1",String(index)); }
    catch(error) { Alert.alert("Theme Error","Theme save nahi ho saki. Dobara koshish karein."); }
  }

  function renderAppearance() {
    const selected=APPEARANCE_THEMES[appearanceTheme]||APPEARANCE_THEMES[0];
    return (
      <ScrollView removeClippedSubviews={false} style={[styles.pageScroll,{backgroundColor:selected.bg}]} contentContainerStyle={[styles.pageContent,{paddingBottom:90}]}>
        <TouchableOpacity onPress={()=>setPage("Settings")}><Text style={styles.backText} translate>‹ Back to Settings</Text></TouchableOpacity>
        <Text style={[styles.pageTitle,{color:C.white}]} translate>Appearance / Dark Mode</Text>
        <Text style={{color:C.gray,fontSize:13,marginBottom:14}}>Choose from 15 dark themes or the White Theme. Your choice will be saved.</Text>
        {APPEARANCE_THEMES.map((theme,index)=>(
          <TouchableOpacity key={theme.id} onPress={()=>saveAppearanceTheme(index)} style={{flexDirection:"row",alignItems:"center",padding:13,marginBottom:9,borderRadius:13,backgroundColor:theme.card,borderWidth:2,borderColor:appearanceTheme===index?theme.accent:theme.card2}}>
            <View style={{width:48,height:42,borderRadius:9,backgroundColor:theme.bg,borderWidth:1,borderColor:theme.accent,marginRight:12,alignItems:"center",justifyContent:"center"}}><View style={{width:25,height:20,borderRadius:5,backgroundColor:theme.card2}}/></View>
            <Text style={{flex:1,color:theme.text||"#ffffff",fontSize:14,fontWeight:"800"}}>{index+1}. {theme.name}</Text>
            <Text style={{color:theme.accent,fontSize:19,fontWeight:"900"}}>{appearanceTheme===index?"✓":"○"}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    );
  }

  async function loadBlockedUsers() {
    if(!user?.id||!user?.token)return;
    setBlockedUsersLoading(true);
    try {
      const response=await fetch(`${DATABASE_URL}/users/${encodeURIComponent(user.id)}/blockedUsers.json?auth=${encodeURIComponent(user.token)}`);
      const data=await response.json();
      if(!response.ok)throw new Error(data?.error||"Blocked users load nahi hue.");
      const list=data&&typeof data==="object"?Object.entries(data).filter(([id,item])=>!!item&&typeof item==="object").map(([id,item])=>({id,...item})).sort((a,b)=>(b.blockedAt||0)-(a.blockedAt||0)):[];
      setBlockedUsers(list);
    } catch(error) {
      Alert.alert("Blocked Users",error.message||"Blocked users load nahi hue.");
    } finally {setBlockedUsersLoading(false);}
  }

  async function openBlockedUsers() {
    setPage("BlockedUsers");
    await loadBlockedUsers();
  }

  function blockSelectedUser() {
    const targetId=shareTargetPost?.ownerId;
    if(!targetId||targetId===user?.id||blockingUser)return;
    const profile=userProfiles[targetId]||{};
    const targetName=profile.username||shareTargetPost?.creator||"User";
    Alert.alert("Block User","Kya aap @"+targetName+" ko block karna chahte hain?",[
      {text:"Cancel",style:"cancel"},
      {text:"Block",style:"destructive",onPress:async()=>{
        setBlockingUser(true);
        try {
          const record={username:targetName,profileImage:profile.profileImage||shareTargetPost?.avatarUrl||"",blockedAt:Date.now()};
          const response=await fetch(`${DATABASE_URL}/users/${encodeURIComponent(user.id)}/blockedUsers/${encodeURIComponent(targetId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(record)});
          const result=await response.json();
          if(!response.ok)throw new Error(result?.error||"User block nahi hua.");
          setBlockedUsers(old=>[{id:targetId,...record},...old.filter(item=>item.id!==targetId)]);
          setShareModalVisible(false);setShareTargetPost(null);
          Alert.alert("Blocked","User block ho gaya. Iski videos aapke feed se hide hongi aur messages band honge.");
        } catch(error) {Alert.alert("Block User",error.message||"User block nahi hua.");}
        finally {setBlockingUser(false);}
      }}
    ]);
  }

  async function unblockUser(item) {
    if(!item?.id||!user?.token)return;
    try {
      const response=await fetch(`${DATABASE_URL}/users/${encodeURIComponent(user.id)}/blockedUsers/${encodeURIComponent(item.id)}.json?auth=${encodeURIComponent(user.token)}`,{method:"DELETE"});
      const result=await response.json();
      if(!response.ok)throw new Error(result?.error||"Unblock nahi hua.");
      setBlockedUsers(old=>old.filter(entry=>entry.id!==item.id));
    } catch(error) {Alert.alert("Unblock User",error.message||"User unblock nahi hua.");}
  }

  function renderBlockedUsers() {
    return (
      <ScrollView removeClippedSubviews={false} style={styles.pageScroll} contentContainerStyle={[styles.pageContent,{paddingBottom:90}]}>
        <TouchableOpacity onPress={()=>setPage("Settings")}><Text style={styles.backText} translate>‹ Back to Settings</Text></TouchableOpacity>
        <Text style={styles.pageTitle} translate>Blocked Users</Text>
        <Text style={styles.pageSubtitle}>Yahan aapke block kiye hue users nazar aayenge. Unblock karne ke liye button dabayein.</Text>
        {blockedUsersLoading?<ActivityIndicator color={C.magenta} size="large" style={{marginTop:28}}/>:
          blockedUsers.length?blockedUsers.map(item=>(
            <View key={item.id} style={{flexDirection:"row",alignItems:"center",padding:13,marginBottom:10,borderRadius:13,backgroundColor:C.card,borderWidth:1,borderColor:C.card2}}>
              {item.profileImage?<Image source={{uri:item.profileImage}} style={{width:48,height:48,borderRadius:24,marginRight:12}}/>:<View style={{width:48,height:48,borderRadius:24,marginRight:12,backgroundColor:C.card2,alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:22}}>👤</Text></View>}
              <View style={{flex:1}}><Text style={{color:C.white,fontWeight:"900",fontSize:15}}>{item.username||"User"}</Text><Text style={{color:C.gray,fontSize:11,marginTop:3}}>Blocked user</Text></View>
              <TouchableOpacity onPress={()=>unblockUser(item)} style={{backgroundColor:C.pink,borderRadius:9,paddingHorizontal:13,paddingVertical:10}}><Text style={{color:"#fff",fontWeight:"900"}}>Unblock</Text></TouchableOpacity>
            </View>
          )):<View style={{alignItems:"center",paddingVertical:48}}><Text style={{fontSize:42}}>🚫</Text><Text style={{color:C.white,fontSize:16,fontWeight:"800",marginTop:12}}>No blocked users</Text><Text style={{color:C.gray,fontSize:12,marginTop:6}}>Aapne abhi kisi user ko block nahi kiya.</Text></View>
        }
      </ScrollView>
    );
  }

  function showPlaceholder(title) {
    Alert.alert(title,"Yeh feature aglay development step mein add hoga.");
  }

  // Attach the correct creator's current profile image to their reels.
  useEffect(()=>{
    let cancelled=false;
    async function loadReciprocalBlocks(){
      if(!user?.token||!user?.id){setBlockedByUsers({});return;}
      const creatorIds=[...new Set(posts.map(post=>post.ownerId).filter(id=>id&&id!==user.id))];
      try {
        const results=await Promise.all(creatorIds.map(async creatorId=>{
          const response=await fetch(`${DATABASE_URL}/users/${encodeURIComponent(creatorId)}/blockedUsers/${encodeURIComponent(user.id)}.json?auth=${encodeURIComponent(user.token)}`);
          if(!response.ok)return [creatorId,false];
          return [creatorId,!!(await response.json())];
        }));
        if(!cancelled)setBlockedByUsers(Object.fromEntries(results));
      } catch(error){console.log("RECIPROCAL BLOCK LOAD ERROR:",error.message);}
    }
    loadReciprocalBlocks();
    return ()=>{cancelled=true;};
  },[posts,user?.id,user?.token]);

  const publicPosts=posts.filter(post=>(guestMode?post.privacy==="Public":post.privacy!=="Private") && isRealVideoPost(post) && (guestMode||(!blockedUsers.some(item=>item.id===post.ownerId) && !blockedByUsers[post.ownerId])));

  const allReels=publicPosts.map(reel=>{
    const creatorProfile=reel.ownerId?userProfiles[reel.ownerId]:null;
    const ownPhoto=reel.ownerId===user?.id?profileImage:"";

    const creatorUsername=creatorProfile?.username||(reel.ownerId===user?.id?username:reel.creator)||"Creator";
    return {
      ...reel,
      creator:String(creatorUsername).replace(/^@/,""),
      avatarUrl:creatorProfile?.profileImage||ownPhoto||reel.avatarUrl||""
    };
  });

  const repostFeedEntries=Object.entries(reposts).flatMap(([postId,users])=>{
    const original=allReels.find(item=>item.id===postId);
    if(!original||!users||typeof users!=="object")return [];
    const latestRepost=Object.values(users).filter(record=>record&&record.reposterId&&following[record.reposterId]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0))[0];
    return latestRepost?[{...original,repostedByUsername:latestRepost.reposterUsername||"User",repostedById:latestRepost.reposterId,repostedAt:latestRepost.createdAt||0}]:[];
  });
  const followingReelIds=new Set(repostFeedEntries.map(reel=>reel.id));
  const visibleReels=feedTab==="Following"
    ? [...repostFeedEntries,...allReels.filter(reel=>reel.ownerId&&following[reel.ownerId]&&!followingReelIds.has(reel.id))].sort((a,b)=>(b.repostedAt||b.createdAt||0)-(a.repostedAt||a.createdAt||0))
    : allReels;
  const activeReelId=page==="Home"&&feedTab!=="Live"?visibleReels[activeReelIndex]?.id:null;
  useEffect(()=>{
    const activePost=visibleReels.find(item=>item.id===activeReelId);
    if(activePost) {
      recordPostView(activePost);
      addToWatchHistory(activePost);
    }
  },[activeReelId]);

  const myPosts=posts.filter(post=>post.ownerId===user?.id && isRealVideoPost(post));
  const myPublicPosts=myPosts.filter(post=>post.privacy!=="Private");
  const privatePosts=myPosts.filter(post=>post.privacy==="Private");
  const myRepostedPosts=Object.keys(myReposts).map(id=>{
    const original=allReels.find(post=>post.id===id);
    return original?{...original,repostedByUsername:username||"User",repostedById:user?.id}:null;
  }).filter(Boolean);

  function renderHeader() {
    return (
      <View collapsable={false} style={[styles.header,styles.headerOverlay]}>
        <TouchableOpacity onPress={()=>openLive("Home")} activeOpacity={0.8}><Text style={styles.logo} translate>👑 Gen-Live</Text></TouchableOpacity>
        <View style={styles.headerTabs}>
          {["Following","For You"].map(tab=>(
            <TouchableOpacity key={tab} onPress={()=>{if(guestMode&&tab==="Following"){Alert.alert("Login required","Following feed dekhne ke liye login karein.");return;}setFeedTab(tab);}} style={styles.headerTabTouch}>
              <Text style={[styles.headerTab,feedTab===tab&&styles.headerTabActive]}>{tab}</Text>
              {feedTab===tab&&<View style={styles.tabUnderline}/>}
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={styles.searchButton} onPress={()=>setPage("Explore")}>
          <Text style={styles.searchIcon} translate>⌕</Text>
        </TouchableOpacity>

      </View>
    );
  }

  function renderLogin() {
    const goToLogin=()=>{setIsSignup(false);setAuthPage("login");};
    const goToSignup=()=>{setIsSignup(true);setAuthPage("signup");};
    const goToRecovery=()=>{
      setRecoveryEmail("");
      setRecoveryCode("");
      setRecoveryPassword("");
      setRecoveryConfirmPassword("");
      setRecoveryStep("email");
      setAuthPage("recover");
    };
    const isSignup=authPage==="signup";
    const isRecovery=authPage==="recover";
    const isProviderUsername=authPage==="providerUsername";
    const isWelcome=authPage==="welcome";
    const isLegacy=isProviderUsername;
    const cyan="#00d9e8";
    const field=(icon,placeholder,value,onChange,props={})=>(
      <View style={authDesign.fieldRow}>
        <Ionicons name={icon} size={17} color="#d7e7ee" style={{marginRight:9}}/>
        <TextInput style={authDesign.fieldInput} placeholder={placeholder} placeholderTextColor="#aeb3c3" value={value} onChangeText={onChange} selectionColor={cyan} {...props}/>
      </View>
    );
    const newYearCelebration=(
      <View style={authDesign.newYearWrap}>
        <Animated.View pointerEvents="none" style={[authDesign.newYearOrbit,{transform:[{translateY:authWaveMotion.interpolate({inputRange:[0,1],outputRange:[-3,3]})},{rotate:authWaveMotion.interpolate({inputRange:[0,1],outputRange:["-3deg","3deg"]})}]}]}/>
        <View style={authDesign.newYearCopy}>
          <Text style={authDesign.newYearDigits}>2027</Text>
          <Text style={authDesign.newYearGreeting}>HAPPY NEW YEAR</Text>
        </View>
        <Animated.View pointerEvents="none" style={[authDesign.newYearPlusCard,{transform:[{translateY:authWaveMotion.interpolate({inputRange:[0,1],outputRange:[3,-3]})},{rotate:authWaveMotion.interpolate({inputRange:[0,1],outputRange:["8deg","-8deg"]})}]}]}>
          <Text style={authDesign.newYearPlus}>+</Text>
        </Animated.View>
      </View>
    );
    const hero=(title,subtitle,showBack=false)=>(
      <View style={authDesign.signupHero}>
        <Animated.View pointerEvents="none" style={{position:"absolute",top:0,bottom:0,left:-24,right:-24,transform:[{translateX:authWaveMotion.interpolate({inputRange:[0,1],outputRange:[-19,19]})}]}}>
          <View style={authDesign.signupWaveOne}/>
          <View style={authDesign.signupWaveTwo}/>
          <View style={authDesign.signupWaveThree}/>
          <View style={authDesign.signupWaveFour}/>
          <View style={authDesign.signupWaveFive}/>
        </Animated.View>
        <View style={authDesign.signupBrandRow}>
          {showBack&&<TouchableOpacity onPress={goToLogin} style={authDesign.signupBack} accessibilityLabel="Back to login"><Ionicons name="arrow-back" size={21} color="#fff"/></TouchableOpacity>}
          <Image source={require("./assets/icon.png")} style={authDesign.signupLogo} resizeMode="contain"/>
          <View style={authDesign.signupBrandCopy}>
            <Text style={authDesign.signupBrandTitle}>GEN VIDEO LIVE</Text>
            <Text style={authDesign.signupTagline}>WATCH • CREATE • CONNECT</Text>
          </View>
        </View>
        {!showBack&&newYearCelebration}
        <View style={authDesign.signupHeroCopy}>
          <Text style={authDesign.signupHeroTitle}>{title}</Text>
          {!!subtitle&&<Text style={authDesign.signupHeroText}>{subtitle}</Text>}
        </View>
      </View>
    );
    const socialOptions=(
      <>
        <View style={authDesign.signupDivider}><View style={authDesign.signupDividerLine}/><Text style={authDesign.signupOr}>or continue with</Text><View style={authDesign.signupDividerLine}/></View>
        <View style={authDesign.signupSocialRow}>
          <TouchableOpacity onPress={signInWithGoogle} disabled={loading} style={authDesign.signupSocialIcon} accessibilityLabel="Continue with Google"><Ionicons name="logo-google" size={21} color="#4285F4"/></TouchableOpacity>
          <TouchableOpacity onPress={signInWithFacebook} disabled={loading} style={authDesign.signupSocialIcon} accessibilityLabel="Continue with Facebook"><Ionicons name="logo-facebook" size={22} color="#1877F2"/></TouchableOpacity>
          <TouchableOpacity onPress={()=>Alert.alert("Apple sign-in","Apple sign-in abhi app mein configured nahi hai.")} style={authDesign.signupSocialIcon} accessibilityLabel="Apple sign-in unavailable"><Ionicons name="logo-apple" size={22} color="#171525"/></TouchableOpacity>
          <TouchableOpacity onPress={()=>Alert.alert("Discord sign-in","Discord sign-in abhi app mein configured nahi hai.")} style={authDesign.signupSocialIcon} accessibilityLabel="Discord sign-in unavailable"><Ionicons name="logo-discord" size={22} color="#5865F2"/></TouchableOpacity>
          <TouchableOpacity onPress={()=>Alert.alert("TikTok sign-in","TikTok sign-in abhi app mein configured nahi hai.")} style={authDesign.signupSocialIcon} accessibilityLabel="TikTok sign-in unavailable"><Ionicons name="logo-tiktok" size={21} color="#171525"/></TouchableOpacity>
        </View>
      </>
    );
    return (
      <KeyboardAvoidingView collapsable={false} style={isLegacy?authDesign.screen:authDesign.signupScreen} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={0}>
        {!isProviderUsername&&<AuthIntroAnimation/>}
        <StatusBar backgroundColor={isLegacy?"#000000":"#332fc9"} barStyle="light-content"/>
        <ScrollView removeClippedSubviews={false} contentContainerStyle={isLegacy?authDesign.scrollContent:authDesign.signupScrollContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
          {isSignup?(
            <View style={authDesign.signupPage}>
              <View style={authDesign.signupHero}>
                <Animated.View pointerEvents="none" style={{position:"absolute",top:0,bottom:0,left:-24,right:-24,transform:[{translateX:authWaveMotion.interpolate({inputRange:[0,1],outputRange:[-19,19]})}]}}>
                  <View style={authDesign.signupWaveOne}/>
                  <View style={authDesign.signupWaveTwo}/>
                  <View style={authDesign.signupWaveThree}/>
                  <View style={authDesign.signupWaveFour}/>
                  <View style={authDesign.signupWaveFive}/>
                </Animated.View>
                <View style={authDesign.signupBrandRow}>
                  <TouchableOpacity onPress={goToLogin} style={authDesign.signupBack} accessibilityLabel="Back to login"><Ionicons name="arrow-back" size={21} color="#fff"/></TouchableOpacity>
                  <Image source={require("./assets/icon.png")} style={authDesign.signupLogo} resizeMode="contain"/>
                  <View style={authDesign.signupBrandCopy}>
                    <Text style={authDesign.signupBrandTitle}>GEN VIDEO LIVE</Text>
                    <Text style={authDesign.signupTagline}>WATCH • CREATE • CONNECT</Text>
                  </View>
                </View>
                {newYearCelebration}
                <View style={authDesign.signupHeroCopy}>
                  <Text style={authDesign.signupHeroTitle}>Create{"\n"}Something New</Text>
                  <Text style={authDesign.signupHeroText}>Share your world. Create your story.</Text>
                </View>
              </View>
              <View style={authDesign.signupCard}>
                <Text style={authDesign.signupFormTitle}>Create Account</Text>
                <Text style={authDesign.signupFormHint}>Join Gen Video Live and start creating today.</Text>
                <View style={authDesign.signupFieldRow}><Ionicons name="person-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="Full Name" placeholderTextColor="#9695a5" value={signupFullName} onChangeText={setSignupFullName} autoCapitalize="words" autoCorrect={false} textContentType="name"/></View>
                <View style={authDesign.signupFieldRow}><Ionicons name="mail-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="Email" placeholderTextColor="#9695a5" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress"/></View>
                <View style={authDesign.signupFieldRow}><Ionicons name="lock-closed-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="Password" placeholderTextColor="#9695a5" value={password} onChangeText={setPassword} selectionColor="#5146cf" secureTextEntry={!signupPasswordVisible} textContentType="newPassword"/><TouchableOpacity onPress={()=>setSignupPasswordVisible(value=>!value)} accessibilityLabel={signupPasswordVisible?"Hide password":"Show password"}><Ionicons name={signupPasswordVisible?"eye-off-outline":"eye-outline"} size={18} color="#77758a"/></TouchableOpacity></View>
                <View style={authDesign.signupFieldRow}><Ionicons name="lock-closed-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="Confirm Password" placeholderTextColor="#9695a5" value={signupConfirmPassword} onChangeText={setSignupConfirmPassword} selectionColor="#5146cf" secureTextEntry={!signupPasswordVisible} textContentType="newPassword" returnKeyType="done"/></View>
                <TouchableOpacity style={authDesign.signupButton} onPress={authenticate} disabled={loading}><Text style={authDesign.signupButtonText}>{loading?"Please wait...":"Create Account"}</Text></TouchableOpacity>
                {loading&&<ActivityIndicator color="#5146cf" style={{marginTop:10}}/>}
                {socialOptions}
                <TouchableOpacity onPress={goToLogin} style={authDesign.signupLoginAction}><Text style={authDesign.signupLoginLink}>Already have an account? <Text style={authDesign.signupLoginAccent}>Log in</Text></Text></TouchableOpacity>
              </View>
            </View>
          ):isRecovery?(
            <View style={authDesign.signupPage}>
              {hero("Reset Your\nPassword","Securely restore access to your account.",true)}
              <View style={authDesign.signupCard}>
                <Text style={authDesign.signupFormTitle}>{recoveryStep==="email"?"Forgot Password?":"Create New Password"}</Text>
                <Text style={authDesign.signupFormHint}>{recoveryStep==="email"?"Enter your registered email to receive a 6-digit code.":"Enter the code sent to your email and choose a new password."}</Text>
                {recoveryStep==="email"?(
                  <View style={authDesign.signupFieldRow}><Ionicons name="mail-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="Registered email address" placeholderTextColor="#9695a5" value={recoveryEmail} onChangeText={setRecoveryEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress"/></View>
                ):(
                  <>
                    <View style={authDesign.signupFieldRow}><Ionicons name="key-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="6-digit email code" placeholderTextColor="#9695a5" value={recoveryCode} onChangeText={setRecoveryCode} keyboardType="number-pad" maxLength={6}/></View>
                    <View style={authDesign.signupFieldRow}><Ionicons name="lock-closed-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="New password" placeholderTextColor="#9695a5" value={recoveryPassword} onChangeText={setRecoveryPassword} secureTextEntry textContentType="newPassword"/></View>
                    <View style={authDesign.signupFieldRow}><Ionicons name="lock-closed-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="Confirm new password" placeholderTextColor="#9695a5" value={recoveryConfirmPassword} onChangeText={setRecoveryConfirmPassword} secureTextEntry textContentType="newPassword"/></View>
                  </>
                )}
                <TouchableOpacity style={authDesign.signupButton} onPress={recoveryStep==="email"?sendRecoveryCode:verifyRecoveryCodeAndReset} disabled={loading}><Text style={authDesign.signupButtonText}>{loading?"Please wait...":recoveryStep==="email"?"Send 6-Digit Code":"Verify Code & Reset Password"}</Text></TouchableOpacity>
                {loading&&<ActivityIndicator color="#5146cf" style={{marginTop:10}}/>}
                {recoveryStep!=="email"&&<TouchableOpacity onPress={sendRecoveryCode} disabled={loading} style={{marginTop:14,alignItems:"center"}}><Text style={authDesign.signupLoginLink}>Resend Code</Text></TouchableOpacity>}
                <TouchableOpacity onPress={goToLogin} style={authDesign.signupLoginAction}><Text style={authDesign.signupLoginLink}>Back to <Text style={authDesign.signupLoginAccent}>Log In</Text></Text></TouchableOpacity>
              </View>
            </View>
          ):isWelcome?(
            <View style={authDesign.signupPage}>
              {hero("Welcome\nBack!","Watch, create and connect with Gen Video Live.")}
              <View style={authDesign.signupCard}>
                <Text style={authDesign.signupFormTitle}>Welcome to Gen Video Live</Text>
                <Text style={authDesign.signupFormHint}>Sign in to continue or create a new account.</Text>
                <TouchableOpacity style={authDesign.signupButton} onPress={goToLogin}><Text style={authDesign.signupButtonText}>Log In</Text></TouchableOpacity>
                <TouchableOpacity style={[authDesign.signupButton,{backgroundColor:"#fff",borderWidth:1,borderColor:"#5146cf"}]} onPress={goToSignup}><Text style={[authDesign.signupButtonText,{color:"#5146cf"}]}>Create Account</Text></TouchableOpacity>
              </View>
            </View>
          ):!isLegacy?(
            <View style={authDesign.signupPage}>
              {hero("Welcome\nBack!","")}
              <View style={authDesign.signupCard}>
                <Text style={authDesign.signupFormTitle}>Log In</Text>
                <Text style={authDesign.signupFormHint}>Continue to your Gen Video Live account.</Text>
                <View style={authDesign.signupFieldRow}><Ionicons name="mail-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="Email address" placeholderTextColor="#9695a5" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress" selectionColor="#5146cf"/></View>
                <View style={authDesign.signupFieldRow}><Ionicons name="lock-closed-outline" size={17} color="#5146cf" style={{marginRight:9}}/><TextInput style={authDesign.signupFieldInput} placeholder="Password" placeholderTextColor="#9695a5" value={password} onChangeText={setPassword} secureTextEntry={!signupPasswordVisible} textContentType="password" selectionColor="#5146cf"/><TouchableOpacity onPress={()=>setSignupPasswordVisible(value=>!value)} accessibilityLabel={signupPasswordVisible?"Hide password":"Show password"}><Ionicons name={signupPasswordVisible?"eye-off-outline":"eye-outline"} size={18} color="#77758a"/></TouchableOpacity></View>
                <TouchableOpacity onPress={goToRecovery} style={{alignSelf:"flex-end",marginTop:5,marginBottom:17}}><Text style={{color:"#6948d3",fontSize:12,fontWeight:"800"}}>Forgot Password?</Text></TouchableOpacity>
                <TouchableOpacity style={authDesign.signupButton} onPress={authenticate} disabled={loading}><Text style={authDesign.signupButtonText}>{loading?"Please wait...":"Log In"}</Text></TouchableOpacity>
                {loading&&<ActivityIndicator color="#5146cf" style={{marginTop:10}}/>}
                {socialOptions}
                <TouchableOpacity onPress={goToSignup} style={authDesign.signupLoginAction}><Text style={authDesign.signupLoginLink}>Don't have an account? <Text style={authDesign.signupLoginAccent}>Sign Up</Text></Text></TouchableOpacity>
              </View>
            </View>
          ):(
            <>
              <View style={authDesign.brand}>
                <Image source={require("./assets/icon.png")} style={authDesign.logo} resizeMode="contain"/>
                <Text style={authDesign.brandTitle}>GEN VIDEO LIVE</Text>
                <Text style={authDesign.brandTagline}>WATCH • CREATE • CONNECT</Text>
              </View>
              <View style={authDesign.panel}>
                <View pointerEvents="none" style={authDesign.cyanSlant}/>
                <View style={authDesign.panelContent}>
                  <View style={authDesign.formColumn}>
                    <Text style={authDesign.formTitle}>{isWelcome?"Welcome":"Choose Username"}</Text>
                    {isWelcome?(
                      <>
                        <Text style={authDesign.helper}>Welcome to Gen Video Live</Text>
                        <TouchableOpacity style={authDesign.cyanButton} onPress={goToLogin}><Text style={authDesign.cyanButtonText}>Login</Text></TouchableOpacity>
                        <TouchableOpacity style={authDesign.outlineButton} onPress={goToSignup}><Text style={authDesign.outlineButtonText}>Sign Up</Text></TouchableOpacity>
                        <TouchableOpacity onPress={goToRecovery} style={{marginTop:16}}><Text style={authDesign.linkText}>Recover Account</Text></TouchableOpacity>
                      </>
                    ):(
                      <>
                        <Text style={authDesign.helper}>Google account connect ho gaya. Apna username banayein.</Text>
                        {field("person-outline","Username",providerUsername,setProviderUsername,{autoCapitalize:"none",autoCorrect:false})}
                        <TouchableOpacity style={authDesign.cyanButton} onPress={completeGoogleUsername} disabled={loading}><Text style={authDesign.cyanButtonText}>{loading?"Please wait...":"Continue"}</Text></TouchableOpacity>
                        <TouchableOpacity onPress={async()=>{setPendingProviderUser(null);setAuthPage("signup");await signOut(getAuth()).catch(()=>{});}}><Text style={authDesign.linkText}>Back</Text></TouchableOpacity>
                      </>
                    )}
                  </View>
                  <View pointerEvents="none" style={authDesign.welcomeSide}><Text style={authDesign.welcomeSideText}>{isWelcome?"WELCOME":"ACCOUNT"}</Text></View>
                </View>
              </View>
              <Text style={authDesign.footer}>Urdu • English</Text>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  function renderHome() {
    return (
      <View collapsable={false} style={styles.screen}>
        {renderHeader()}

        {feedTab==="Live" ? (
          <View style={[styles.reelScroll,{flex:1}]}>
            <LiveScreen user={user} username={username} profileImage={profileImage} allowStart={false} onBack={()=>setFeedTab("For You")}/>
          </View>
        ) : (
          <View
            collapsable={false}
            style={styles.reelScroll}
            onLayout={event=>{
              const height=event.nativeEvent.layout.height;
              if(height>0&&Math.abs(height-feedHeight)>1) {
                setFeedHeight(height);
              }
            }}
          >
          <ScrollView
            ref={feedScrollRef}
            style={{flex:1}}
            // Avoid Android Fabric ReactClippingViewManager child-index race during feed mounting.
            removeClippedSubviews={false}
            pagingEnabled
            snapToInterval={reelHeight}
            snapToAlignment="start"
            decelerationRate="fast"
            disableIntervalMomentum
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAllFeeds} tintColor={C.magenta} colors={[C.pink,C.magenta]} />}
            onMomentumScrollEnd={event=>{
              const index=Math.round(event.nativeEvent.contentOffset.y/reelHeight);
              setActiveReelIndex(Math.max(0,Math.min(index,visibleReels.length-1)));
            }}
            onScrollEndDrag={event=>{
              const index=Math.round(event.nativeEvent.contentOffset.y/reelHeight);
              setActiveReelIndex(Math.max(0,Math.min(index,visibleReels.length-1)));
            }}
            scrollEventThrottle={16}
          >
            {visibleReels.map((reel,index)=>{
              // Keep only the current reel and its immediate neighbours mounted.
              // The next reel is prepared in advance; distant videos do not all
              // create native players or compete for network/RAM resources.
              const shouldMountPlayer=Math.abs(index-activeReelIndex)<=1;
              return shouldMountPlayer?(
                <ReelCard
                  key={reel.id}
                  reel={reel}
                  height={reelHeight}
                  showViews={false}
                  isActive={page==="Home"&&index===activeReelIndex}
                  autoplayEnabled={!guestMode&&!dataSaver&&autoPlayVideos}
                  guestMode={guestMode}
                  liked={!!liked[reel.id]}
                  saved={!!saved[reel.id]}
                  likeCount={likeCounts[reel.id]??Number(reel.likes||0)}
                  commentCount={commentCounts[reel.id]||0}
                  saveCount={saveCounts[reel.id]||0}
                  following={!!(reel.ownerId&&following[reel.ownerId])}
                  onLike={()=>toggleLike(reel.id)}
                  onDoubleLike={()=>{if(!liked[reel.id]) toggleLike(reel.id);}}
                  onSave={()=>toggleSave(reel.id)}
                  onFollow={()=>toggleFollow(reel)}
                  onComment={()=>openComments(reel)}
                  onQuickReaction={(emoji)=>postQuickReaction(reel,emoji)}
                  shareCount={shareCounts[reel.id]||0}
                  repostCount={repostCounts[reel.id]||0}
                  reposted={!!myReposts[reel.id]}
                  onShare={()=>shareReel(reel)}
                  onRepost={()=>toggleRepost(reel)}
                  onSound={()=>openSound(reel)}
                  onOpenProfile={openUserProfile}
                  onOpenVideo={()=>{if(guestMode&&reel.videoUrl)setPlayingPost(reel);}}
                  isOwner={reel.ownerId===user?.id}
                  onDelete={()=>openVideoDetails(reel)}
                />
              ):(
                <View key={reel.id} style={{height:reelHeight,backgroundColor:"#000"}}/>
              );
            })}

            {visibleReels.length===0&&(
              <View style={[styles.emptyFeed,{height:reelHeight}]}>
                <Text style={{fontSize:42}} translate>👥</Text>
                <Text style={styles.emptyText} translate>Following feed mein abhi videos nahi hain. Creators ko follow karein.</Text>
              </View>
            )}
          </ScrollView>
          </View>
        )}
      </View>
    );
  }

  function renderExplore() {
    const friendIds=new Set(mutualFriends.map(friend=>friend.id));
    const friendReels=allReels.filter(reel=>reel.ownerId&&friendIds.has(reel.ownerId));

    return (
      <View style={styles.screen}>
        <View style={styles.friendsHeader}>
          <Text style={styles.pageTitle} translate>Friends</Text>
          <TouchableOpacity onPress={()=>setPage("Explore")}><Text style={styles.searchIcon} translate>⌕</Text></TouchableOpacity>
        </View>
        <ScrollView removeClippedSubviews={false}
          style={styles.pageScroll}
          contentContainerStyle={styles.friendsContent}
          refreshControl={Platform.OS === "android" ? undefined : <RefreshControl refreshing={refreshing} onRefresh={refreshAllFeeds} tintColor={C.magenta} colors={[C.pink,C.magenta]} />}
          onScroll={event=>{
            const y=event.nativeEvent.contentOffset.y;
            const center=y+event.nativeEvent.layoutMeasurement.height*0.52;
            const entries=Object.entries(friendReelLayoutsRef.current);
            let next=0,best=Number.POSITIVE_INFINITY;
            for(const [key,layout] of entries){
              const distance=center<layout.y?layout.y-center:center>layout.y+layout.height?center-(layout.y+layout.height):0;
              if(distance<best){best=distance;next=Number(key);}
            }
            setActiveFriendReelIndex(current=>current===next?current:next);
          }}
          scrollEventThrottle={100}
        >
          <Text style={styles.friendsSectionTitle} translate>Friends</Text>
          <ScrollView removeClippedSubviews={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.friendAvatarsRow}>
            {mutualFriends.map(friend=>(
              <TouchableOpacity key={friend.id} style={styles.friendAvatarItem} onPress={()=>openUserProfile(friend.id)}>
                <View style={styles.friendAvatarRing}>
                  {friend.profileImage
                    ? <Image source={{uri:friend.profileImage}} style={styles.friendAvatarImage}/>
                    : <Text style={styles.friendAvatarFallback} translate>👤</Text>}
                </View>
                <Text numberOfLines={1} style={styles.friendAvatarName}>{friend.username}</Text>
              </TouchableOpacity>
            ))}
            {mutualFriends.length===0&&<Text style={styles.smallMuted} translate>Follow back karne wale friends yahan dikhai denge.</Text>}
          </ScrollView>
          <Text style={styles.friendsSectionTitle} translate>Friends' Reels</Text>
          {friendReels.map((reel,index)=>(
            <View
              key={reel.id}
              style={[styles.friendReelCard,{height:reelHeight,width:"100%",marginHorizontal:0,marginTop:0,borderRadius:0}]}
              onLayout={event=>{friendReelLayoutsRef.current[index]={y:event.nativeEvent.layout.y,height:event.nativeEvent.layout.height};}}
            >
              <ReelCard
                reel={{...reel,avatarUrl:userProfiles[reel.ownerId]?.profileImage||reel.avatarUrl||""}}
                height={560}
                isActive={false}
                autoplayEnabled={false}
                liked={!!liked[reel.id]}
                saved={!!saved[reel.id]}
                likeCount={likeCounts[reel.id]??Number(reel.likes||0)}
                following={!!following[reel.ownerId]}
                onLike={()=>toggleLike(reel.id)}
                onDoubleLike={()=>{if(!liked[reel.id]) toggleLike(reel.id);}}
                onSave={()=>toggleSave(reel.id)}
                onFollow={()=>toggleFollow(reel)}
                onComment={()=>openComments(reel)}
                onQuickReaction={(emoji)=>postQuickReaction(reel,emoji)}
                shareCount={shareCounts[reel.id]||0}
                repostCount={repostCounts[reel.id]||0}
                reposted={!!myReposts[reel.id]}
                onShare={()=>shareReel(reel)}
                onRepost={()=>toggleRepost(reel)}
                onSound={()=>openSound(reel)}
                onOpenProfile={openUserProfile}
                isOwner={reel.ownerId===user?.id}
              />
            </View>
          ))}
          {friendReels.length===0&&(
            <View style={styles.friendsEmpty}>
              <Text style={{fontSize:42}} translate>👥</Text>
              <Text style={styles.emptyText} translate>Aapke friends ki uploaded Reels yahan nazar aayengi.</Text>
              <Text style={styles.smallMuted} translate>Friends tabhi bante hain jab dono users ek doosre ko follow karte hain.</Text>
            </View>
          )}
        </ScrollView>
      </View>
    );
  }

  function renderInbox() {
    if(selectedChat)return (
      <KeyboardAvoidingView style={styles.inboxPage} behavior={Platform.OS==="ios"?"padding":"padding"} keyboardVerticalOffset={0}>
        <View style={styles.inboxHeader}><TouchableOpacity onPress={()=>{setChatInputFocused(false);setSelectedChat(null);}}><Text style={styles.inboxBack} translate>‹</Text></TouchableOpacity><TouchableOpacity style={{flex:1}} onPress={()=>openUserProfile(selectedChat.otherUserId)}><Text style={styles.inboxTitle} numberOfLines={1}>@{selectedChat.otherUsername||"User"}</Text></TouchableOpacity><View style={{flexDirection:"row",alignItems:"center",gap:9}}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Audio call" onPress={()=>startOutgoingCall("audio")} style={styles.callHeaderButton}><Ionicons name="call-outline" size={23} color={C.magenta}/></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel="Video call" onPress={()=>startOutgoingCall("video")} style={styles.callHeaderButton}><Ionicons name="videocam-outline" size={24} color={C.magenta}/></TouchableOpacity><TouchableOpacity onPress={()=>openInboxConversation(selectedChat)}><Text style={styles.recipientSend} translate>↻</Text></TouchableOpacity></View></View>
        {conversationLoading?<ActivityIndicator color={C.magenta} style={{marginTop:24}}/>:<ScrollView removeClippedSubviews={false} ref={messageScrollRef} style={styles.messageList} contentContainerStyle={styles.messageListContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="none" onContentSizeChange={()=>messageScrollRef.current?.scrollToEnd({animated:true})}>
          {conversationMessages.map(message=><TouchableOpacity key={message.id} activeOpacity={1} onLongPress={String(message.senderId)===String(user.id)?()=>showMessageDeleteOptions(message):undefined} style={[styles.messageBubble,message.senderId===user.id?styles.myMessageBubble:styles.theirMessageBubble]}>
            {!message.deletedForEveryone&&<>
            {message.type==="video"&&message.post&&<TouchableOpacity style={styles.messageVideoCard} onPress={()=>{const item=allReels.find(p=>p.id===message.post.postId);if(item){addToWatchHistory(item);recordPostView(item);setPlayingPost(item);setPage("Home");}else Alert.alert("Video unavailable","Original video abhi load nahi hui.");}}>
              <Text style={styles.messageVideoIcon} translate>▶</Text><View style={{flex:1}}><Text style={styles.messageVideoCreator}>@{message.post.creator||"Creator"}</Text><TranslatableText numberOfLines={2} text={message.post.caption||"Shared a video"} style={styles.messageVideoCaption}/></View>
            </TouchableOpacity>}
            {message.type==="call"&&<View style={styles.inboxCallEvent}>
              <Ionicons name={message.callMode==="video"?"videocam":"call"} size={23} color={C.magenta}/>
              <View style={{flex:1}}><Text style={styles.inboxCallEventTitle}>{message.callMode==="video"?"Video missed call":"Audio missed call"}</Text><Text style={styles.inboxCallEventSub}>Call ka jawab nahi mila</Text></View>
            </View>}
            {message.type==="voice"&&message.audioUrl&&<View style={styles.inboxVoiceCard}><VoiceMessagePlayer uri={message.audioUrl} durationMs={message.durationMs||0}/></View>}
            {message.type==="media"&&message.mediaUrl&&<View style={styles.inboxMediaCard}>
              {message.mediaType==="video"?<Video source={{uri:message.mediaUrl}} style={styles.inboxMediaPreview} useNativeControls resizeMode={ResizeMode.CONTAIN} shouldPlay={false}/>:<Image source={{uri:message.mediaUrl}} style={styles.inboxMediaPreview} resizeMode="contain"/>}
              <View style={styles.inboxMediaActions}>
                <TouchableOpacity onPress={()=>downloadInboxMedia(message)} style={styles.inboxMediaAction}><Text style={styles.inboxMediaActionText}>↓ Download</Text></TouchableOpacity>
                <TouchableOpacity onPress={()=>copyInboxMediaLink(message)} style={styles.inboxMediaAction}><Text style={styles.inboxMediaActionText}>Copy Link</Text></TouchableOpacity>
              </View>
            </View>}
            {!!message.text&&<TranslatableText text={message.text} style={styles.messageText} onLongPress={async()=>{try{await Clipboard.setStringAsync(String(message.text||""));Alert.alert("Copied","Message text copied.");}catch(error){Alert.alert("Copy failed","Message text copy nahi ho saka.");}}}/>}<Text style={styles.messageTime}>{message.createdAt?new Date(message.createdAt).toLocaleString():""}</Text>
            </>}
          </TouchableOpacity>)}
          {!conversationMessages.length&&<Text style={styles.smallMuted} translate>Abhi koi message nahi.</Text>}
        </ScrollView>}
        {!!inboxMediaDraft&&<View style={styles.inboxMediaDraftRow}>
          {inboxMediaDraft.mediaType==="video"?<View style={styles.inboxMediaDraftVideo}><Text style={{color:C.white,fontSize:24}}>▶</Text></View>:inboxMediaDraft.mediaType==="audio"?<View style={styles.inboxMediaDraftVideo}><Text style={{color:C.magenta,fontSize:23}}>🎙️</Text></View>:<Image source={{uri:inboxMediaDraft.uri}} style={styles.inboxMediaDraftImage}/>}
          <Text style={{color:C.gray,flex:1,fontSize:12}}>{inboxMediaDraft.mediaType==="video"?"Video attached":inboxMediaDraft.mediaType==="audio"?"Voice note ready • tap Send":"Photo attached"}</Text>
          <TouchableOpacity onPress={()=>setInboxMediaDraft(null)} disabled={messageSendingText}><Text style={{color:C.pink,fontSize:22,fontWeight:"900"}}>×</Text></TouchableOpacity>
        </View>}
        <View style={styles.messageComposer}>
          <TouchableOpacity onPress={chooseInboxMedia} disabled={messageSendingText||inboxMediaBusy} style={styles.inboxPlusButton}><Text style={styles.inboxPlusText}>+</Text></TouchableOpacity>
          <TextInput value={messageDraft} onChangeText={setMessageDraft} onFocus={()=>setChatInputFocused(true)} onBlur={()=>setChatInputFocused(false)} placeholder="Message likhein..." placeholderTextColor={C.gray} style={styles.messageComposerInput} multiline blurOnSubmit={false} returnKeyType="default" onContentSizeChange={()=>messageScrollRef.current?.scrollToEnd({animated:true})}/>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={voiceRecording?"Stop voice recording":"Record voice message"} onPress={toggleVoiceRecording} disabled={messageSendingText||inboxMediaBusy||!!inboxMediaDraft} style={[styles.voiceRecordButton,voiceRecording&&styles.voiceRecordButtonActive]}><Ionicons name={voiceRecording?"stop-circle":"mic"} size={24} color={voiceRecording?"#fff":C.magenta}/></TouchableOpacity>
          <TouchableOpacity style={[styles.messageSendButton,((!messageDraft.trim()&&!inboxMediaDraft)||messageSendingText||inboxMediaBusy||voiceRecording)&&{opacity:0.55}]} onPress={sendDirectMessage} disabled={messageSendingText||inboxMediaBusy||voiceRecording||(!messageDraft.trim()&&!inboxMediaDraft)}><Text style={styles.messageSendText}>{messageSendingText||inboxMediaBusy?"...":"Send"}</Text></TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    );
    const chats=Object.entries(userChats).map(([chatId,item])=>({chatId,...item})).sort((a,b)=>(b.lastMessageAt||0)-(a.lastMessageAt||0));
    const filteredChats=chats.filter(chat=>{
      const matches=String(chat.otherUsername||"").toLowerCase().includes(inboxSearch.trim().toLowerCase().replace(/^@/,""));
      const unread=chat.lastMessageSenderId&&chat.lastMessageSenderId!==user.id;
      return matches&&(inboxFilter!=="Unread"||unread);
    });
    const people=mutualFriends.slice(0,12);
    return <View style={styles.inboxPage}>
      <View style={styles.inboxHeader}>
        <TouchableOpacity style={styles.inboxHeaderAction} onPress={()=>{setInboxSearchOpen(v=>!v);setInboxSearch("");}}><Text style={styles.inboxHeaderIcon} translate>⌕</Text></TouchableOpacity>
        <View style={styles.inboxHeaderCenter}><Text style={styles.inboxTitle} translate>Inbox</Text><View style={styles.inboxStatus}><View style={styles.inboxStatusDot}/><Text style={styles.inboxStatusText} translate>Messages</Text></View></View>
        <TouchableOpacity style={styles.inboxHeaderAction} onPress={loadSocialRecords}><Text style={styles.inboxHeaderIcon} translate>•••</Text></TouchableOpacity>
      </View>
      {inboxSearchOpen&&<View style={styles.inboxSearchWrap}><TextInput value={inboxSearch} onChangeText={setInboxSearch} placeholder="Search chats..." placeholderTextColor={C.gray} style={styles.inboxSearchInput}/><TouchableOpacity onPress={()=>{setInboxSearchOpen(false);setInboxSearch("");}}><Text style={styles.inboxSearchClose} translate>✕</Text></TouchableOpacity></View>}
      <ScrollView removeClippedSubviews={false} contentContainerStyle={styles.inboxList} showsVerticalScrollIndicator={false}>
        <View style={styles.inboxPeopleSection}>
          <View style={styles.inboxPeopleHeading}><Text style={styles.inboxSectionTitle} translate>People</Text><Text style={styles.inboxSectionHint} translate>Your friends</Text></View>
          <ScrollView removeClippedSubviews={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.inboxPeopleRow}>
            <TouchableOpacity style={styles.inboxPersonItem} onPress={()=>{setPage("Explore");}}>
              <View style={styles.inboxCreateCircle}><Text style={styles.inboxCreatePlus} translate>＋</Text></View><Text numberOfLines={1} style={styles.inboxPersonName} translate>Find people</Text>
            </TouchableOpacity>
            {people.map(person=><TouchableOpacity key={person.id} style={styles.inboxPersonItem} onPress={()=>openUserProfile(person.id)}>
              <View style={styles.inboxStoryRing}><View style={styles.inboxPersonAvatar}>{person.profileImage?<Image source={{uri:person.profileImage}} style={styles.inboxPersonAvatarImage}/>:<Text style={styles.inboxPersonFallback} translate>👤</Text>}</View></View>
              <Text numberOfLines={1} style={styles.inboxPersonName}>{person.username||"Friend"}</Text>
            </TouchableOpacity>)}
          </ScrollView>
        </View>
        <View style={styles.inboxFilters}>
          {["Main","Requests","Unread","Notifications"].map(tab=><TouchableOpacity key={tab} onPress={()=>setInboxFilter(tab)} style={[styles.inboxFilterChip,inboxFilter===tab&&styles.inboxFilterActive]}><Text style={[styles.inboxFilterText,inboxFilter===tab&&styles.inboxFilterTextActive]}>{tab}{tab==="Notifications"&&Object.values(inboxNotifications).some(item=>!item?.read)?` (${Object.values(inboxNotifications).filter(item=>!item?.read).length})`:""}</Text></TouchableOpacity>)}
          <TouchableOpacity style={styles.inboxFilterIcon} onPress={loadSocialRecords}><Text style={styles.inboxFilterIconText} translate>☷</Text></TouchableOpacity>
        </View>
        {inboxFilter==="Notifications"?<>{Object.entries(inboxNotifications).sort((a,b)=>(b[1]?.createdAt||0)-(a[1]?.createdAt||0)).map(([id,item])=><TouchableOpacity key={id} style={[styles.inboxChatRow,!item?.read&&{backgroundColor:"#241d35"}]} onPress={()=>openInboxNotification({...item,id})}><View style={styles.inboxAvatar}>{item?.actorProfileImage?<Image source={{uri:item.actorProfileImage}} style={styles.inboxAvatarImage}/>:<Text translate>🔔</Text>}</View><View style={{flex:1}}><Text style={styles.inboxChatName}>@{item?.actorUsername||"Gen Video Live"}</Text><Text numberOfLines={2} style={styles.inboxPreview}>{item?.type==="follow"?"Aapko follow kiya.":item?.type==="like"?"Aapki video like ki.":item?.type==="comment"?"Aapki video par comment kiya.":item?.type==="message"?"Aapko message bheja.":item?.text||"Nayi notification"}</Text><Text style={styles.inboxTime}>{item?.createdAt?new Date(item.createdAt).toLocaleString():""}</Text></View>{!item?.read&&<View style={styles.inboxUnreadDot}/>}</TouchableOpacity>)}{!Object.keys(inboxNotifications).length&&<View style={styles.inboxEmpty}><Text style={styles.inboxEmptyIcon} translate>🔔</Text><Text style={styles.inboxEmptyTitle}>Notifications</Text><Text style={styles.inboxEmptyText}>Follow, likes, comments aur messages ki notifications yahan nazar aayengi.</Text></View>}</>:inboxFilter==="Requests"?<>{Object.entries(messageRequests).map(([senderId,request])=><View key={senderId} style={styles.inboxRequestRow}>
          <View style={styles.inboxAvatar}><Text translate>👤</Text></View>
          <View style={{flex:1}}><Text style={styles.inboxChatName}>{request.requesterUsername||"User"}</Text><Text numberOfLines={2} style={styles.inboxPreview}>{request.type==="video"?"🎬 Video message request":request.text||"Wants to message you"}</Text>
          <View style={styles.inboxRequestActions}><TouchableOpacity style={styles.inboxAcceptButton} onPress={()=>acceptMessageRequest(request)}><Text style={styles.inboxAcceptText} translate>Accept</Text></TouchableOpacity><TouchableOpacity style={styles.inboxIgnoreButton} onPress={()=>ignoreMessageRequest(request)}><Text style={styles.inboxIgnoreText} translate>Ignore</Text></TouchableOpacity></View></View>
        </View>)}{!Object.keys(messageRequests).length&&<View style={styles.inboxEmpty}><Text style={styles.inboxEmptyIcon} translate>✉</Text><Text style={styles.inboxEmptyTitle} translate>Message requests</Text><Text style={styles.inboxEmptyText} translate>Abhi koi message request nahi hai.</Text></View>}</>:<>
          {filteredChats.map(chat=>{
            const profile=userProfiles[chat.otherUserId]||people.find(person=>person.id===chat.otherUserId)||{};
            const unread=chat.lastMessageSenderId&&chat.lastMessageSenderId!==user.id;
            return <TouchableOpacity key={chat.chatId} style={styles.inboxChatRow} onPress={()=>openInboxConversation(chat)}>
              <View style={styles.inboxAvatar}>{profile.profileImage?<Image source={{uri:profile.profileImage}} style={styles.inboxAvatarImage}/>:<Text translate>👤</Text>}</View>
              <View style={{flex:1}}><Text style={styles.inboxChatName}>{chat.otherUsername||profile.username||"User"}</Text><Text numberOfLines={1} style={styles.inboxPreview}>{chat.lastMessageType==="video"?"🎬 Shared a video":chat.lastMessageType==="call"?(chat.lastMessageText||"📞 Call"):chat.lastMessageType==="voice"?"🎙️ Voice message":chat.lastMessageType==="media"?(chat.lastMessageText||"📎 Media"):chat.lastMessageText||"Start a conversation"}</Text></View>
              <View style={styles.inboxChatMeta}>{unread&&<View style={styles.inboxUnreadDot}/>}<Text style={styles.inboxTime}>{chat.lastMessageAt?new Date(chat.lastMessageAt).toLocaleDateString():""}</Text></View>
            </TouchableOpacity>;
          })}
          {!filteredChats.length&&<View style={styles.inboxEmpty}><Text style={styles.inboxEmptyIcon} translate>✉</Text><Text style={styles.inboxEmptyTitle}>{inboxFilter==="Unread"?"No unread messages":"Your messages"}</Text><Text style={styles.inboxEmptyText}>{inboxFilter==="Unread"?"Aapke unread messages yahan nazar aayenge.":"Video par Share dabakar kisi user ko bhejein; chats yahan nazar aayengi."}</Text></View>}
        </>}
      </ScrollView>
    </View>;
  }

  function renderCreate() {
    if(createStep==="gallery") {
      const visibleAssets=galleryAssets.filter(asset=>galleryTab==="All"||(galleryTab==="Videos"?asset.mediaType==="video":galleryTab==="Photos"?asset.mediaType==="photo":false));
      const rows=[]; for(let i=0;i<visibleAssets.length;i+=3) rows.push(visibleAssets.slice(i,i+3));
      const selectedAssets=gallerySelectedIds.map(id=>galleryAssets.find(asset=>(asset.id||asset.uri)===id)).filter(Boolean);
      return (
        <View style={{flex:1,backgroundColor:"#fff"}}>
          <View style={{height:58,paddingHorizontal:18,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:"#eee"}}>
            <TouchableOpacity onPress={()=>setCreateStep("camera")} style={{width:38,height:44,alignItems:"flex-start",justifyContent:"center"}}><Text style={{fontSize:30,color:"#111",lineHeight:34}} translate>×</Text></TouchableOpacity>
            <TouchableOpacity onPress={openSystemFileManager} style={{flexDirection:"row",alignItems:"center",gap:6}}><Text style={{fontSize:19,fontWeight:"800",color:"#111"}} translate>Recents</Text><Text style={{fontSize:18,color:"#111"}} translate>⌄</Text></TouchableOpacity>
            <TouchableOpacity onPress={()=>Alert.alert("Text","Text option aglay editor step mein set karenge.")} style={{paddingHorizontal:12,paddingVertical:8,borderRadius:18,backgroundColor:"#f3f3f3"}}><Text style={{fontSize:13,fontWeight:"800",color:"#222"}} translate>✎ Text</Text></TouchableOpacity>
          </View>
          <View style={{height:48,flexDirection:"row",borderBottomWidth:1,borderBottomColor:"#eee"}}>
            {["All","Videos","Photos","AI Gallery"].map(tab=><TouchableOpacity key={tab} onPress={()=>setGalleryTab(tab)} style={{flex:1,alignItems:"center",justifyContent:"center",borderBottomWidth:galleryTab===tab?2:0,borderBottomColor:"#111"}}><Text numberOfLines={1} style={{fontSize:14,fontWeight:galleryTab===tab?"900":"600",color:galleryTab===tab?"#111":"#888"}}>{tab}</Text></TouchableOpacity>)}
          </View>
          {galleryLoading?<View style={{flex:1,alignItems:"center",justifyContent:"center"}}><ActivityIndicator size="large" color={C.pink}/><Text style={{color:"#555",marginTop:12}} translate>Gallery load ho rahi hai...</Text></View>:<ScrollView removeClippedSubviews={false} style={{flex:1}} contentContainerStyle={{paddingBottom:8}}>
            {galleryTab==="AI Gallery"&&!visibleAssets.length?<View style={{flex:1,alignItems:"center",justifyContent:"center",paddingTop:55}}><Text style={{fontSize:15,color:"#777",fontWeight:"700"}} translate>AI Gallery mein abhi media nahi hai</Text></View>:rows.map((row,index)=><View key={index} style={{flexDirection:"row",gap:2,marginBottom:2}}>
              {row.map(asset=>{const key=asset.id||asset.uri,selectedIndex=gallerySelectedIds.indexOf(key);return <TouchableOpacity key={key} onPress={()=>toggleGalleryAsset(asset)} style={{width:"33.05%",aspectRatio:1,backgroundColor:"#ddd"}}>
                <Image source={{uri:asset.uri}} style={{width:"100%",height:"100%"}} resizeMode="cover"/>
                {asset.mediaType==="video"&&<View style={{position:"absolute",bottom:5,right:5,backgroundColor:"#0009",paddingHorizontal:5,paddingVertical:2,borderRadius:5}}><Text style={{color:"#fff",fontSize:10}}>{Math.floor((asset.duration||0)/60)>0?Math.floor((asset.duration||0)/60)+":":""}{String(Math.round((asset.duration||0)%60)).padStart(2,"0")}</Text></View>}
                <View style={{position:"absolute",top:7,right:7,width:24,height:24,borderRadius:12,backgroundColor:selectedIndex>=0?C.pink:"#0002",borderWidth:1.5,borderColor:"#fff",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontWeight:"900",fontSize:12}}>{selectedIndex>=0?selectedIndex+1:""}</Text></View>
              </TouchableOpacity>;})}
              {row.length<3&&Array.from({length:3-row.length}).map((_,i)=><View key={"empty"+i} style={{width:"33.05%",aspectRatio:1}}/>)}
            </View>)}
            {!visibleAssets.length&&galleryTab!=="AI Gallery"&&<View style={{alignItems:"center",paddingHorizontal:24,paddingTop:40}}>
              <Text style={{textAlign:"center",color:"#777",marginBottom:16}} translate>Is category mein media nahi mila.</Text>
              <TouchableOpacity onPress={refreshGalleryAccess} style={{paddingHorizontal:20,paddingVertical:12,borderRadius:24,backgroundColor:C.pink}}>
                <Text style={{color:"#fff",fontWeight:"900"}} translate>Allow All Photos & Videos / Refresh</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={openSystemFileManager} style={{paddingHorizontal:20,paddingVertical:12,marginTop:8}}>
                <Text style={{color:C.pink,fontWeight:"800"}} translate>Browse phone folders</Text>
              </TouchableOpacity>
            </View>}
            {galleryTab!=="AI Gallery"&&galleryHasNextPage&&<TouchableOpacity onPress={loadMoreGalleryAssets} disabled={galleryLoadingMore} style={{margin:16,height:46,borderRadius:24,backgroundColor:"#f1f1f1",alignItems:"center",justifyContent:"center"}}>
              {galleryLoadingMore?<ActivityIndicator color={C.pink}/>:<Text style={{color:"#222",fontWeight:"900"}} translate>Load More Photos & Videos</Text>}
            </TouchableOpacity>}
            {galleryTab!=="AI Gallery"&&!galleryHasNextPage&&galleryAssets.length>0&&<Text style={{textAlign:"center",color:"#999",fontSize:11,marginVertical:12}} translate>All available gallery media loaded</Text>}
          </ScrollView>}
          <View style={{backgroundColor:"#fff",borderTopWidth:1,borderTopColor:"#eee",paddingTop:7,paddingBottom:Platform.OS==="android"?42:10}}> 
            <TouchableOpacity onPress={()=>setGalleryUseLayout(v=>!v)} style={{height:28,flexDirection:"row",alignItems:"center",paddingHorizontal:20,gap:7}}>
              <View style={{width:17,height:17,borderRadius:9,borderWidth:1.5,borderColor:galleryUseLayout?C.pink:"#aaa",backgroundColor:galleryUseLayout?C.pink:"#fff",alignItems:"center",justifyContent:"center"}}>{galleryUseLayout&&<Text style={{color:"#fff",fontSize:10,fontWeight:"900"}} translate>✓</Text>}</View>
              <Text style={{fontSize:12,color:"#555",fontWeight:"600"}} translate>Use layout</Text>
              <Text style={{marginLeft:"auto",fontSize:11,color:"#999"}}>{gallerySelectedIds.length}/15 selected</Text>
            </TouchableOpacity>
            <ScrollView removeClippedSubviews={false} horizontal showsHorizontalScrollIndicator={false} style={{height:76}} contentContainerStyle={{paddingHorizontal:14,alignItems:"center",gap:8}}>
              {selectedAssets.map((asset,index)=><View key={asset.id||asset.uri} style={{width:66,height:66,borderRadius:9,overflow:"hidden",backgroundColor:"#eee"}}>
                <Image source={{uri:asset.uri}} style={{width:"100%",height:"100%"}} resizeMode="cover"/>
                <View style={{position:"absolute",left:3,bottom:3,backgroundColor:"#0009",paddingHorizontal:5,borderRadius:8}}><Text style={{color:"#fff",fontSize:10,fontWeight:"800"}}>{index+1}</Text></View>
                <TouchableOpacity onPress={()=>toggleGalleryAsset(asset)} style={{position:"absolute",right:2,top:2,width:20,height:20,borderRadius:10,backgroundColor:"#0009",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:15,lineHeight:17}} translate>×</Text></TouchableOpacity>
              </View>)}
            </ScrollView>
            <View style={{height:64,flexDirection:"row",alignItems:"center",paddingHorizontal:14,paddingTop:5,gap:10}}>
              <TouchableOpacity onPress={()=>Alert.alert("AutoCut","AutoCut ka editing workflow aglay step mein connect karenge.")} style={{height:48,flex:1,borderRadius:28,backgroundColor:"#f1f1f1",alignItems:"center",justifyContent:"center",flexDirection:"row",gap:8}}>
                <Text style={{fontSize:18,color:C.pink}} translate>▣</Text><Text style={{fontSize:16,fontWeight:"900",color:"#161616"}} translate>AutoCut</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={continueFromGallery} disabled={!gallerySelectedIds.length} style={{height:48,flex:1,borderRadius:28,backgroundColor:gallerySelectedIds.length?C.pink:"#e5e5e5",alignItems:"center",justifyContent:"center"}}>
                <Text style={{color:"#fff",fontSize:17,fontWeight:"900"}}>Next ({gallerySelectedIds.length})</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      );
    }
    if(createStep==="editor" && selectedVideo?.uri) {
      return (
        <View style={{flex:1,backgroundColor:"#10101a"}}>
          <EditorEngineScreen
            initialVideo={{uri:selectedVideo.uri,name:selectedVideo.fileName||"Video",duration:selectedVideo.durationMs||selectedVideo.duration||0}}
            selectedLibrarySong={selectedLibrarySong}
            onPickAudio={()=>{setMusicLibraryReturnPage("Editor");setPage("MusicLibrary");}}
            onClose={()=>{setCameraRecordingComplete(false);setCreateStep("camera");}}
            onComplete={result=>{
              const outputUri=typeof result==="string"?result:result?.uri;
              if(outputUri){
                const edited={...selectedVideo,uri:outputUri,fileName:"gen-live-edited-"+Date.now()+".mp4",mimeType:"video/mp4",type:"video",durationMs:selectedVideo.durationMs};
                setSelectedVideo(edited);
                setSelectedCreateMedia(old=>[edited,...old.filter(item=>item.type!=="video"&&!item.mimeType?.startsWith("video/"))]);
                setCameraRecordingComplete(false);
                setCreateStep("post");
                setPage("Create");
              } else {
                RNAlert.alert("Editor Export", "Edited video ka output nahi mila. Dobara Next dabayein.");
              }
            }}
          />
        </View>
      );
    }
    if(createStep==="camera") {
      const firstMedia=selectedCreateMedia[0];
      const firstIsPhoto=firstMedia&&(firstMedia.type==="image"||firstMedia.mimeType?.startsWith("image/"));
      return (
        <View style={{flex:1,backgroundColor:"#000"}}>
          {cameraPermissionGranted ? (
            liveHostOverlay ? <LiveScreen user={user} username={username} profileImage={profileImage} embedded autoStart onBack={()=>setLiveHostOverlay(false)}/> : <CameraView ref={cameraRef} style={{flex:1}} facing={cameraFacing} mode={cameraCaptureMode==="photo"?"picture":"video"} mute={!!selectedSound} enableTorch={torchEnabled&&cameraFacing==="back"} onCameraReady={()=>{setTimeout(async()=>{try{if(!cameraFilterThumbUri&&cameraRef.current){const snap=await cameraRef.current.takePictureAsync({quality:0.35,skipProcessing:true});if(snap?.uri)setCameraFilterThumbUri(snap.uri);}}catch(e){console.log("Filter thumbnail capture:",e?.message||e);}},700)}}>
              {cameraRecordingComplete && selectedVideo?.uri && <Video source={{uri:selectedVideo.uri}} style={{position:"absolute",top:0,left:0,right:0,bottom:0}} resizeMode={ResizeMode.CONTAIN} shouldPlay isLooping isMuted useNativeControls={false}/> }
              <View style={{flex:1,justifyContent:"space-between",paddingTop:12,paddingBottom:12,paddingHorizontal:14}}>
                <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
                  <TouchableOpacity onPress={()=>{if(isRecording)stopCameraRecording();setPage("Home");}} style={{width:44,height:44,borderRadius:22,backgroundColor:"#0009",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:28}} translate>‹</Text></TouchableOpacity>
                  <Text style={{color:"#fff",fontSize:16,fontWeight:"900",letterSpacing:1}} translate>GEN-LIVE</Text>
                  <View style={{flexDirection:"row",alignItems:"center",gap:9}}>
                    <TouchableOpacity onPress={()=>{setMusicLibraryReturnPage("Create");setPage("MusicLibrary");}} style={{height:40,maxWidth:148,paddingHorizontal:11,borderRadius:20,backgroundColor:"#0009",borderWidth:1,borderColor:selectedSound?C.magenta:"#ffffff66",alignItems:"center",justifyContent:"center",flexDirection:"row",gap:4}}><Text style={{color:C.magenta,fontSize:17}}>♫</Text><Text numberOfLines={1} style={{color:"#fff",fontSize:10,fontWeight:"900",maxWidth:108}}>{selectedSound||"Add sound"}</Text></TouchableOpacity>
                    <TouchableOpacity onPress={()=>setCameraFacing(v=>{if(v==="back")setTorchEnabled(false);return v==="back"?"front":"back";})} style={{width:44,height:44,borderRadius:22,backgroundColor:"#0009",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:22}} translate>↻</Text></TouchableOpacity>
                  </View>
                </View>
                <View style={{flex:1,flexDirection:"row",alignItems:"center",justifyContent:"flex-end"}}>
                  <View style={{position:"absolute",right:0,top:"10%",alignItems:"center",gap:13,backgroundColor:"#080710B8",paddingVertical:12,paddingHorizontal:9,borderRadius:24}}>
                    {showCameraTools&&<TouchableOpacity onPress={()=>{if(cameraFacing!=="back")return Alert.alert("Flash unavailable","Flash sirf back camera par available hai.");setTorchEnabled(v=>!v);}} style={{alignItems:"center",width:38}}><Text style={{fontSize:25,color:torchEnabled?"#ffd76a":"#fff"}} translate>ϟ</Text><Text style={{fontSize:9,color:"#fff"}}>{torchEnabled?"ON":"FLASH"}</Text></TouchableOpacity>}
                    <TouchableOpacity onPress={()=>setShowCameraFilters(v=>!v)} style={{alignItems:"center",width:42}}><Text style={{fontSize:23,color:showCameraFilters?"#d94cff":"#fff"}}>✦</Text><Text style={{fontSize:9,color:"#fff"}}>FILTER</Text></TouchableOpacity>
                    <TouchableOpacity onPress={()=>{if(cameraTimerEnabled){setCameraTimerEnabled(false);setShowCameraTimerMenu(false);}else{setShowCameraTimerMenu(v=>!v);}}} style={{alignItems:"center",width:42}}><Text style={{fontSize:23,color:cameraTimerEnabled||showCameraTimerMenu?C.pink:"#fff"}}>◷</Text><Text style={{fontSize:9,color:"#fff"}}>TIMER {cameraTimerEnabled?"ON":"OFF"}</Text></TouchableOpacity>
                    <TouchableOpacity onPress={()=>setShowBrightnessControl(v=>!v)} style={{alignItems:"center",width:42,paddingVertical:3}}>
                      <Text style={{fontSize:25,color:showBrightnessControl?"#ffd76a":"#fff"}} translate>☀</Text><Text style={{fontSize:9,color:"#fff"}}>LIGHT</Text>
                    </TouchableOpacity>
                    {showCameraTimerMenu&&<View style={{position:"absolute",right:54,top:92,width:142,backgroundColor:"#10101af2",borderRadius:16,borderWidth:1,borderColor:C.pink,padding:10,zIndex:30}}>
                      <Text style={{color:"#fff",fontWeight:"900",fontSize:12,marginBottom:8}}>RECORD TIMER</Text>
                      {[3,5,10].map(seconds=><TouchableOpacity key={seconds} onPress={()=>{setCameraTimerDelay(seconds);setCameraTimerEnabled(true);setShowCameraTimerMenu(false);}} style={{paddingVertical:8,paddingHorizontal:9,borderRadius:10,backgroundColor:cameraTimerDelay===seconds?"#ff315f":"#29283d",marginBottom:5}}><Text style={{color:"#fff",fontWeight:"800",fontSize:12}}>{seconds} seconds {cameraTimerDelay===seconds?"✓":""}</Text></TouchableOpacity>)}
                    </View>}
                    {showBrightnessControl&&<View onStartShouldSetResponder={()=>true} onMoveShouldSetResponder={()=>true} onResponderGrant={e=>setCameraBrightness(Math.max(-0.45,Math.min(0.45,0.45-e.nativeEvent.locationY/130*0.9)))} onResponderMove={e=>setCameraBrightness(Math.max(-0.45,Math.min(0.45,0.45-e.nativeEvent.locationY/130*0.9)))} style={{height:126,width:27,borderRadius:15,backgroundColor:"#ffffff66",alignItems:"center",justifyContent:"center"}}>
                      <View style={{width:24,height:8,borderRadius:5,backgroundColor:"#fff",borderWidth:1,borderColor:"#333",transform:[{translateY:-cameraBrightness/0.9*63}]}}/>
                    </View>}
                    <TouchableOpacity onPress={()=>setShowCameraTools(v=>!v)} style={{width:38,height:30,alignItems:"center",justifyContent:"center"}}>
                      <Text style={{fontSize:22,color:"#fff"}}>{showCameraTools?"⌄":"⌃"}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={{alignItems:"center",paddingBottom:7}}>
                    {cameraScreenMode==="camera"&&<>
                      {!isRecording&&!cameraRecordingComplete&&<View style={{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7,marginBottom:7,flexWrap:"wrap"}}>{[10,15,20,25,30].map(seconds=><TouchableOpacity key={seconds} onPress={()=>setCameraCaptureMode("video")||setRecordingDurationLimit(seconds)} style={{paddingHorizontal:10,paddingVertical:7,borderRadius:16,backgroundColor:cameraCaptureMode==="video"&&recordingDurationLimit===seconds?C.pink:"#0009",borderWidth:1,borderColor:cameraCaptureMode==="video"&&recordingDurationLimit===seconds?"#fff":"#ffffff66"}}><Text style={{color:"#fff",fontSize:12,fontWeight:"900"}}>{seconds}s</Text></TouchableOpacity>)}<TouchableOpacity onPress={()=>setCameraCaptureMode("photo")} style={{paddingHorizontal:12,paddingVertical:7,borderRadius:16,backgroundColor:cameraCaptureMode==="photo"?C.pink:"#0009",borderWidth:1,borderColor:cameraCaptureMode==="photo"?"#fff":"#ffffff66"}}><Text style={{color:"#fff",fontSize:12,fontWeight:"900"}}>PHOTO</Text></TouchableOpacity></View>}
                    </>}
                    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"center",width:"100%",paddingTop:3}}>
                      <View style={{width:104,alignItems:"center"}}>{cameraRecordingComplete && selectedVideo?.uri ? <TouchableOpacity onPress={async()=>{await stopCameraSelectedSound();setCreateStep("selected");}} style={{height:48,paddingHorizontal:16,borderRadius:24,backgroundColor:C.pink,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontWeight:"900",fontSize:15}}>NEXT ›</Text></TouchableOpacity> : <Text style={{color:"#fff",fontSize:10,fontWeight:"800"}}>{cameraScreenMode==="live"?"LIVE":cameraCaptureMode==="photo"?"PHOTO":isRecording?"● REC":"VIDEO"}</Text>}</View>
                      {cameraScreenMode==="live" ? <TouchableOpacity onPress={()=>setLiveHostOverlay(true)} activeOpacity={0.85} style={{height:66,minWidth:220,paddingHorizontal:30,borderRadius:34,backgroundColor:C.pink,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:18,fontWeight:"900"}}>🔴  GO LIVE</Text></TouchableOpacity> : cameraRecordingComplete && selectedVideo?.uri ? <View style={{width:10,height:10}}/> : <TouchableOpacity onPress={()=>cameraCaptureMode==="photo"?captureCameraPhoto():(isRecording?stopCameraRecording():recordVideo())} activeOpacity={0.8} style={{width:86,height:86,borderRadius:43,borderWidth:6,borderColor:"#fff",alignItems:"center",justifyContent:"center",backgroundColor:isRecording?C.pink:"#ffffff33"}}><View style={{width:isRecording?28:60,height:isRecording?28:60,borderRadius:isRecording?6:30,backgroundColor:isRecording?C.white:C.pink}}/></TouchableOpacity>}
                      <View style={{width:104,alignItems:"center"}}>{cameraRecordingComplete && selectedVideo?.uri ? <TouchableOpacity onPress={()=>{setCameraRecordingComplete(false);setSelectedVideo(null);setSelectedCreateMedia(old=>old.filter(item=>item.type!=="video"&&!item.mimeType?.startsWith("video/")));setRecordingSeconds(0);}} style={{height:48,paddingHorizontal:16,borderRadius:24,backgroundColor:"#25253a",borderWidth:1,borderColor:"#ffffff88",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontWeight:"900",fontSize:15}}>‹ BACK</Text></TouchableOpacity> : <Text style={{color:"#fff",fontSize:10,fontWeight:"800"}}>{cameraScreenMode==="live"?"DEVICE CAMERA":cameraCaptureMode==="video"&&!isRecording?`${recordingDurationLimit}s MAX`:(cameraFilters.find(x=>x.slug===cameraFilter)?.name||"CLEAR").toUpperCase()}</Text>}</View>
                    </View>
                  </View>
                  {cameraCountdown!==null&&<Text style={{color:"#fff",fontWeight:"900",fontSize:48,backgroundColor:"#0009",paddingHorizontal:24,paddingVertical:12,borderRadius:18,marginTop:5}}>{cameraCountdown}</Text>}
                  {isRecording&&<Text style={{color:"#fff",fontWeight:"900",backgroundColor:"#0009",paddingHorizontal:12,paddingVertical:5,borderRadius:12,marginTop:5}}>{`● REC  00:${String(Math.max(0,recordingDurationLimit-recordingSeconds)).padStart(2,"0")} LEFT`}</Text>}
                  {showCameraFilters&&<View style={{width:"100%",backgroundColor:"#101020F2",borderTopLeftRadius:26,borderTopRightRadius:26,borderWidth:1.5,borderColor:"#a83cff",paddingTop:9,paddingBottom:8,marginTop:8}}>
                    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:12,marginBottom:7}}>
                      <Text style={{color:"#fff",fontWeight:"900",fontSize:15}}>✦  ALL FILTERS</Text>
                      <TouchableOpacity onPress={()=>setShowCameraFilters(false)}><Text style={{color:"#ff4fc8",fontWeight:"900"}}>CLOSE  ⌄</Text></TouchableOpacity>
                    </View>
                    <ScrollView removeClippedSubviews={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7,paddingHorizontal:10,paddingBottom:8}}>
                      {["All Filters",...cameraFilterCategories.map(c=>c.category)].map((name,index)=><TouchableOpacity key={name} onPress={()=>{if(index===0){setActiveCameraFilterCategory("Life / Daily");setCameraFilter("clear");}else{const c=cameraFilterCategories[index-1];setActiveCameraFilterCategory(c.category);setCameraFilter(c.filters[0]?.slug||"clear");}}} style={{paddingHorizontal:12,paddingVertical:8,borderRadius:18,backgroundColor:(index===0?cameraFilter==="clear":activeCameraFilterCategory===name)? "#a800ef":"#29283d",borderWidth:1,borderColor:"#9a65c9"}}><Text style={{color:"#fff",fontWeight:"900",fontSize:10}}>{name.toUpperCase()}</Text></TouchableOpacity>)}
                    </ScrollView>
                    <ScrollView removeClippedSubviews={false} style={{maxHeight:250}} showsVerticalScrollIndicator={true} nestedScrollEnabled contentContainerStyle={{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",rowGap:8,paddingHorizontal:10,paddingBottom:9}}>
                      {cameraFilters.filter(item=>cameraFilterCategories.find(category=>category.category===activeCameraFilterCategory)?.filters.some(filter=>filter.slug===item.slug)).map(item=><TouchableOpacity key={item.slug} activeOpacity={0.85} onPress={()=>setCameraFilter(item.slug)} style={{width:"31.5%",borderRadius:13,overflow:"hidden",borderWidth:cameraFilter===item.slug?3:1,borderColor:cameraFilter===item.slug?"#d94cff":"#69627e",backgroundColor:"#29283d"}}>
                        <View style={{height:76,backgroundColor:"#36364b",overflow:"hidden"}}>
                          <Image source={{uri:cameraFilterPortraitUri}} style={{width:"100%",height:"100%"}} resizeMode="cover"/>
                          <View pointerEvents="none" style={{position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:(item.slug==="clear"?"transparent":item.slug==="warm"||item.slug==="sunset"||item.slug==="retro"?"rgba(255,135,35,0.30)":item.slug==="cool"||item.slug==="midnight"||item.slug==="cyber-night"?"rgba(35,115,255,0.34)":item.slug==="grayscale"||item.slug==="noir"||item.slug==="monochrome"?"rgba(25,25,25,0.62)":item.slug==="neon"||item.slug==="cyberpunk"?"rgba(190,25,255,0.36)":item.slug==="dreamy"?"rgba(255,180,220,0.30)":item.slug==="vivid"||item.slug==="fresh"?"rgba(25,255,120,0.22)":item.tint||"rgba(255,255,255,0.10)")}}/>
                          {cameraFilter===item.slug&&<View style={{position:"absolute",right:5,top:5,width:22,height:22,borderRadius:11,backgroundColor:"#a800ef",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontWeight:"900"}}>✓</Text></View>}
                        </View>
                        <Text numberOfLines={1} style={{color:"#fff",fontWeight:"900",fontSize:11,textAlign:"center",paddingVertical:5}}>{item.label}</Text>
                      </TouchableOpacity>)}
                    </ScrollView>
                    <View style={{flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:10,paddingTop:3}}>
                      <Text style={{color:"#fff",fontSize:11,fontWeight:"900"}}>QUALITY</Text>
                      {["HD","Full HD"].map(q=><TouchableOpacity key={q} onPress={()=>setCameraQuality(q)} style={{borderWidth:1,borderColor:cameraQuality===q?"#ff4fc8":"#777",borderRadius:18,paddingHorizontal:10,paddingVertical:6,backgroundColor:cameraQuality===q?"#7020a5":"transparent"}}><Text style={{color:"#fff",fontWeight:"800",fontSize:10}}>{q}</Text></TouchableOpacity>)}
                      <View style={{flex:1}}/>
                      <TouchableOpacity onPress={()=>setShowCameraFilters(false)} style={{backgroundColor:"#a800ef",borderRadius:20,paddingHorizontal:14,paddingVertical:9}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>✓ APPLY FILTER</Text></TouchableOpacity>
                    </View>
                  </View>}

                <View style={{height:66,backgroundColor:"#050505",borderRadius:14,flexDirection:"row",alignItems:"center",justifyContent:"space-around",marginBottom:3}}>
                  <TouchableOpacity onPress={chooseVideoFromGallery} style={{flex:1,alignItems:"center",justifyContent:"center",height:"100%"}}>{firstIsPhoto?<Image source={{uri:firstMedia.uri}} style={{width:34,height:34,borderRadius:6}}/>:<Text style={{fontSize:21,color:"#fff"}} translate>▧</Text>}<Text style={{color:"#fff",fontSize:12,fontWeight:"800"}} translate>GALLERY</Text>{selectedCreateMedia.length>0&&<Text style={{position:"absolute",top:1,right:20,color:C.pink,fontSize:10,fontWeight:"900"}}>{selectedCreateMedia.length}</Text>}</TouchableOpacity>
                  <TouchableOpacity onPress={()=>{setCameraScreenMode("camera");if(isRecording)stopCameraRecording();else {setSelectedVideo(null);setSelectedCreateMedia([]);setCreatePhotos([]);stopCameraSelectedSound();}}} style={{flex:1,alignItems:"center",justifyContent:"center",height:"100%"}}><Text style={{color:cameraScreenMode==="camera"?"#fff":C.gray,fontSize:14,fontWeight:"900"}} translate>CAMERA</Text></TouchableOpacity>
                  <TouchableOpacity onPress={()=>{if(isRecording)stopCameraRecording();setCameraScreenMode("live");}} style={{flex:1,alignItems:"center",justifyContent:"center",height:"100%"}}><Text style={{color:cameraScreenMode==="live"?C.pink:C.gray,fontSize:14,fontWeight:"900"}}>LIVE</Text></TouchableOpacity>
                  
                </View>
              </View>
              {(cameraFilters.find(x=>x.slug===cameraFilter)?.tint||cameraBrightness!==0)&&<View pointerEvents="none" style={{position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:cameraBrightness>0.08?"rgba(255,255,255,0.14)":cameraBrightness< -0.08?"rgba(0,0,0,0.18)":(cameraFilters.find(x=>x.slug===cameraFilter)?.tint||"transparent")}}/>}
            </CameraView>
          ) : (
            <View style={{flex:1,alignItems:"center",justifyContent:"center",padding:24}}>
              <Text style={{color:"#fff",fontSize:18,fontWeight:"800",textAlign:"center"}} translate>Camera permission required</Text>
              <Text style={{color:C.gray,textAlign:"center",marginTop:8}} translate>Camera preview ke liye permission allow karein.</Text>
              <Button title="Allow Camera" onPress={async()=>{const result=await Camera.requestCameraPermissionsAsync();setCameraPermissionGranted(!!result.granted);}}/>
              <Button title="Open Gallery" secondary onPress={chooseVideoFromGallery}/>
              <TouchableOpacity onPress={()=>setPage("Home")} style={{marginTop:18}}><Text style={{color:C.magenta}} translate>‹ Back</Text></TouchableOpacity>
            </View>
          )}
        </View>
      );
    }
    if(createStep==="selected"||createStep==="location"||createStep==="post") {
      const directVideo=selectedVideo||selectedCreateMedia.find(item=>item.type==="video"||item.mimeType?.startsWith("video/"))||null;
      const addHashtag=()=>setPostHashtags(value=>value.endsWith("#")?value:value+(value.trim()?" #":"#"));
      const toggleRow=(label,value,onChange)=>(
        <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingVertical:12,borderBottomWidth:1,borderBottomColor:C.border}}>
          <View style={{flex:1,paddingRight:12}}><Text style={{color:C.white,fontWeight:"800",fontSize:14}}>{label}</Text></View>
          <TouchableOpacity onPress={()=>onChange(!value)} style={{width:58,height:32,borderRadius:18,backgroundColor:value?C.green:"#555568",padding:3,justifyContent:"center"}}>
            <View style={{width:26,height:26,borderRadius:13,backgroundColor:"#fff",alignSelf:value?"flex-end":"flex-start"}}/>
          </TouchableOpacity>
          <Text style={{color:value?C.green:C.gray,fontWeight:"900",width:38,textAlign:"right"}}>{value?"ON":"OFF"}</Text>
        </View>
      );
      const runEnabledChecks=()=>{
        if(!audioCopyrightCheckEnabled&&!videoQualityCheckEnabled) return Alert.alert("Checks OFF","Dono checks OFF hain. Post karne par video seedha publish hogi.");
        if(!videoQualityCheckEnabled&&audioCopyrightCheckEnabled) return Alert.alert("Copyright check","Copyright fingerprint check video upload ke baad automatically chalega.");
        runUploadPrechecks();
      };
      const checkStatus=(result,label)=>{
        if(!result) return "Abhi check nahi hua";
        if(result.status==="error"||result.status==="warning") return "Warning: "+(result.message||label+" mein masla");
        if(result.status==="unavailable") return "Unavailable: "+(result.message||"Checker available nahi");
        return "Technical check complete";
      };
      return (
        <KeyboardAvoidingView style={{flex:1,backgroundColor:"#fff"}} behavior={Platform.OS==="ios"?"padding":undefined}>
          <ScrollView removeClippedSubviews={false} style={{flex:1}} contentContainerStyle={{paddingHorizontal:16,paddingTop:12,paddingBottom:35}} keyboardShouldPersistTaps="handled">
            <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
              <TouchableOpacity onPress={()=>setCreateStep("gallery")}><Text style={{color:"#111",fontSize:30}} translate>‹</Text></TouchableOpacity>
              <Text style={{color:"#111",fontSize:21,fontWeight:"900"}} translate>Post</Text>
              <TouchableOpacity onPress={()=>setCreateStep("gallery")}><Text style={{color:C.pink,fontSize:14,fontWeight:"800"}} translate>Change</Text></TouchableOpacity>
            </View>
            <View style={{flexDirection:"row",gap:12,alignItems:"flex-start"}}>
              <View style={{flex:1,minHeight:205,borderWidth:2,borderColor:"#111",borderRadius:10,padding:10}}>
                <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:4}}>
                  <Text style={{color:"#222",fontSize:11,fontWeight:"900"}}>TITLE & DESCRIPTION</Text>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="AI generate title and description" onPress={generatePostDescription} disabled={generatingDescription} style={{height:32,minWidth:66,paddingHorizontal:12,borderRadius:18,backgroundColor:generatingDescription?"#777":C.magenta,alignItems:"center",justifyContent:"center",flexDirection:"row",gap:5,opacity:generatingDescription?0.7:1}}>
                    {generatingDescription?<ActivityIndicator size="small" color="#fff"/>:<Text style={{color:"#fff",fontWeight:"900"}}>✦</Text>}
                    <Text style={{color:"#fff",fontSize:12,fontWeight:"900"}}>{generatingDescription?"AI...":"AI"}</Text>
                  </TouchableOpacity>
                </View>
                <TextInput value={postTitle} onChangeText={setPostTitle} placeholder="Video title name" placeholderTextColor="#888" style={{color:"#111",fontSize:16,fontWeight:"800",paddingVertical:7}}/>
                <TextInput value={caption} onChangeText={setCaption} placeholder="Description..." placeholderTextColor="#888" multiline style={{color:"#111",fontSize:15,minHeight:90,textAlignVertical:"top",paddingVertical:7}}/>
                <Text style={{color:"#111",fontSize:16,fontWeight:"800"}}>{postHashtags.trim()||"# hashtag"}</Text>
              </View>
              <TouchableOpacity onPress={choosePostCoverImage} style={{width:112,height:170,borderRadius:14,backgroundColor:"#ddd",overflow:"hidden",alignItems:"center",justifyContent:"center"}}>
                {postCoverImage?<Image source={{uri:postCoverImage}} style={{width:"100%",height:"100%"}} resizeMode="cover"/>:directVideo?.uri?<Video source={{uri:directVideo.uri}} style={{width:"100%",height:"100%"}} resizeMode={ResizeMode.COVER} shouldPlay={false}/>:createPhotos[0]?.uri?<Image source={{uri:createPhotos[0].uri}} style={{width:"100%",height:"100%"}} resizeMode="cover"/>:<Text style={{color:"#333",fontWeight:"800"}} translate>Preview</Text>}
                <View style={{position:"absolute",bottom:8,left:7,right:7,backgroundColor:"#0009",padding:7,borderRadius:8}}><Text style={{color:"#fff",textAlign:"center",fontWeight:"800"}} translate>Edit cover</Text></View>
              </TouchableOpacity>
            </View>
            <View style={{flexDirection:"row",gap:8,marginTop:12,marginBottom:16}}>
              <TouchableOpacity onPress={addHashtag} style={{backgroundColor:"#eee",borderRadius:22,paddingHorizontal:18,paddingVertical:12}}><Text style={{color:"#111",fontWeight:"800"}} translate># Hashtags</Text></TouchableOpacity>
              <TouchableOpacity onPress={()=>setPostMention(v=>v+(v.trim()?" ":"")+"@")} style={{backgroundColor:"#eee",borderRadius:22,paddingHorizontal:18,paddingVertical:12}}><Text style={{color:"#111",fontWeight:"800"}} translate>@ Mention</Text></TouchableOpacity>
            </View>
            <TextInput value={postHashtags} onChangeText={setPostHashtags} placeholder="Apne hashtags likhein: #fun #video" placeholderTextColor="#888" style={{borderWidth:1,borderColor:"#ddd",borderRadius:12,padding:12,color:"#111",marginBottom:9}}/>
            <TextInput value={postMention} onChangeText={setPostMention} placeholder="@username mention karein" placeholderTextColor="#888" style={{borderWidth:1,borderColor:"#ddd",borderRadius:12,padding:12,color:"#111",marginBottom:14}}/>
            <TouchableOpacity onPress={()=>setOpenPostSection(v=>v==="disclosure"?"":"disclosure")} style={{paddingVertical:17,borderBottomWidth:1,borderColor:"#ddd",flexDirection:"row",justifyContent:"space-between"}}><Text style={{color:"#111",fontSize:16,fontWeight:"800"}} translate>▣  Content disclosure and ads</Text><Text style={{color:"#777"}} translate>›</Text></TouchableOpacity>
            {openPostSection==="disclosure"&&<View style={{padding:12,backgroundColor:"#f5f5f5",borderRadius:10}}><TouchableOpacity onPress={()=>setAiGenerated(v=>!v)}><Text style={{color:"#111",padding:8}}>{aiGenerated?"✓":"○"} AI-generated content</Text></TouchableOpacity><TouchableOpacity onPress={()=>setAiAssistedEditing(v=>!v)}><Text style={{color:"#111",padding:8}}>{aiAssistedEditing?"✓":"○"} AI-assisted editing / enhancement</Text></TouchableOpacity><Text style={{color:"#666",fontSize:11,lineHeight:16}}>AI se video ka koi hissa generate, replace, enhance ya alter kiya ho to disclosure select karein. Normal cuts, transitions aur color filters AI-assisted editing nahi hain.</Text></View>}
            <TouchableOpacity onPress={()=>setOpenPostSection(v=>v==="location"?"":"location")} style={{paddingVertical:17,borderBottomWidth:1,borderColor:"#ddd",flexDirection:"row",justifyContent:"space-between"}}><Text style={{color:"#111",fontSize:16,fontWeight:"800"}} translate>⌖  Location</Text><Text style={{color:"#777"}} translate>›</Text></TouchableOpacity>
            {openPostSection==="location"&&<TextInput value={postLocation} onChangeText={setPostLocation} placeholder="Enter location" placeholderTextColor="#888" style={{borderWidth:1,borderColor:"#ddd",borderRadius:12,padding:12,color:"#111",marginTop:8}}/>}
            <Text style={{color:"#111",fontWeight:"900",fontSize:16,marginTop:18,marginBottom:8}} translate>Who can view this post?</Text>
            <View style={{flexDirection:"row",gap:7}}>{["Public","Friends","Private"].map(v=><TouchableOpacity key={v} onPress={()=>setPrivacy(v)} style={{flex:1,paddingVertical:13,borderRadius:11,alignItems:"center",backgroundColor:privacy===v?C.pink:"#eee"}}><Text style={{color:privacy===v?"#fff":"#111",fontWeight:"900"}}>{v}</Text></TouchableOpacity>)}</View>
            <TouchableOpacity onPress={()=>setOpenPostSection(v=>v==="more"?"":"more")} style={{paddingVertical:18,marginTop:8,borderBottomWidth:1,borderColor:"#ddd",flexDirection:"row",justifyContent:"space-between"}}><Text style={{color:"#111",fontSize:16,fontWeight:"900"}} translate>⚙ More options</Text><Text style={{color:"#777"}}>{openPostSection==="more"?"⌄":"›"}</Text></TouchableOpacity>
            {openPostSection==="more"&&<View style={{backgroundColor:"#f5f5f5",borderRadius:13,paddingHorizontal:12,marginTop:8}}>
              <Text style={{color:"#111",fontWeight:"900",marginTop:10}} translate>Automatic video checks</Text>
               <Text style={{color:"#555",fontSize:12,lineHeight:17,marginTop:6}} translate>Har uploaded video publish hone se pehle AI-generated/deepfake detection aur unsafe-content scan se guzregi. Unclear result admin review mein jayega. Live Broadcast is check ka hissa nahi.</Text>
              {toggleRow("Video quality check",videoQualityCheckEnabled,(value)=>{
                setVideoQualityCheckEnabled(value);
                if(value) runUploadPrechecks({copyright:false,videoQuality:true});
                else setVideoPrecheck(null);
              })}
              {toggleRow("Copyright check",audioCopyrightCheckEnabled,(value)=>{
                setAudioCopyrightCheckEnabled(value);
                if(!value) setAudioPrecheck(null);
              })}
              <Text style={{color:"#666",fontSize:11,lineHeight:16,marginTop:8}} translate>Copyright ON par upload ke baad fingerprint service se scan hoga. Video quality ON par post se pehle resolution, duration aur file details check hongi.</Text>
              {toggleRow("Allow comments",allowComments,setAllowComments)}
              {toggleRow("Allow reuse / remix",allowReuse,setAllowReuse)}
              <Text style={{color:"#111",fontWeight:"800",marginTop:12}} translate>Video language</Text>
              <View style={{flexDirection:"row",gap:6,marginTop:8,marginBottom:12}}>{["English","Urdu","Other"].map(v=><TouchableOpacity key={v} onPress={()=>setVideoLanguage(v)} style={{flex:1,padding:10,borderRadius:9,backgroundColor:videoLanguage===v?C.pink:"#ddd",alignItems:"center"}}><Text style={{color:videoLanguage===v?"#fff":"#111",fontWeight:"800"}}>{v}</Text></TouchableOpacity>)}</View>
              <TextInput value={postLink} onChangeText={setPostLink} placeholder="Add link (optional)" placeholderTextColor="#888" style={{borderWidth:1,borderColor:"#ddd",borderRadius:10,padding:11,color:"#111",marginBottom:12}}/>
            </View>}
            {precheckRunning&&<ActivityIndicator color={C.pink} style={{marginTop:8}}/>}
            {uploadFailed&&<Text style={{color:"#d9305f",fontSize:12,fontWeight:"800",marginTop:12}}>{uploadError||"Upload fail ho gayi. Dobara try karein."}</Text>}
            {uploading&&<View style={{backgroundColor:"#f3f3f3",padding:12,borderRadius:12,marginTop:12}}><Text style={{color:"#111",fontWeight:"800"}}>{uploadStage} · {uploadProgress}%</Text><View style={{height:8,backgroundColor:"#ddd",borderRadius:8,marginTop:8,overflow:"hidden"}}><View style={{height:8,width:`${uploadProgress}%`,backgroundColor:C.pink}}/></View></View>}
            <TouchableOpacity onPress={()=>{if(!caption.trim())return Alert.alert("Description required","Video ki description likhein.");if(directVideo?.uri&&videoQualityCheckEnabled&&!videoPrecheck)return Alert.alert("Video check required","Post se pehle Video Quality Check chalayein.");if(directVideo?.uri&&audioCopyrightCheckEnabled&&!audioPrecheck)return Alert.alert("Audio check required","Post se pehle Audio / Copyright Check chalayein.");uploadVideoPost();}} disabled={uploading||precheckRunning||(!directVideo?.uri&&!createPhotos.length)} style={{height:60,borderRadius:30,backgroundColor:C.pink,alignItems:"center",justifyContent:"center",marginTop:18,opacity:uploading||precheckRunning?0.6:1}}><Text style={{color:"#fff",fontSize:19,fontWeight:"900"}}>{uploading?"Uploading...":"Uploading"}</Text></TouchableOpacity>
            <TouchableOpacity onPress={saveCurrentDraft} disabled={uploading} style={{height:50,borderRadius:25,backgroundColor:"#eee",alignItems:"center",justifyContent:"center",marginTop:10}}><Text style={{color:"#111",fontWeight:"900"}} translate>Save as Draft</Text></TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      );
    }
    const pageTitle={camera:"Create Video",gallery:"Select Video",selected:"Video Preview",location:"Add Location",post:"Post Video"}[createStep]||"Create Video";
    const stepNumber={camera:"1/4",gallery:"2/4",selected:"3/4",location:"4/4",post:"4/4"}[createStep]||"1/4";
    const goBack=()=>{
      const prev={gallery:"camera",selected:"gallery",location:"selected",post:"location"}[createStep];
      if(prev)setCreateStep(prev);else setPage("Home");
    };
    const action=(label,onPress,secondary=false)=><Button title={label} onPress={onPress} secondary={secondary}/>;
    return (
      <ScrollView removeClippedSubviews={false} style={styles.pageScroll} contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled">
        <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
          <TouchableOpacity onPress={goBack}><Text style={{color:C.magenta,fontSize:16,fontWeight:"800"}} translate>‹ Back</Text></TouchableOpacity>
          {createStep==="gallery" ? <TouchableOpacity onPress={openSystemFileManager}><Text style={[styles.pageTitle,{fontSize:20,marginBottom:0}]} translate>Recents ⌄</Text></TouchableOpacity> : <Text style={[styles.pageTitle,{fontSize:20,marginBottom:0}]}>{pageTitle}</Text>}
          <Text style={{color:C.gray,fontSize:12}}>{stepNumber}</Text>
        </View>



        {createStep==="gallery"&&<View style={styles.card}>
          <Text style={styles.sectionTitle} translate>🖼 Select Photos & Videos</Text>
          <Text style={styles.helpText} translate>Phone ki Gallery se photos aur videos ek saath select karein. Aap maximum 15 files select kar sakte hain.</Text>
          <View style={{backgroundColor:"#21172b",borderRadius:14,padding:14,marginBottom:14,alignItems:"center"}}>
            <Text style={{color:C.magenta,fontSize:26,fontWeight:"900"}}>{selectedCreateMedia.length}/15</Text>
            <Text style={styles.helpText} translate>Selected photos & videos</Text>
          </View>
          <Button title="▣ Open Phone Gallery" onPress={chooseVideoFromGallery}/>
          <Button title="📁 Open File Manager" secondary onPress={openSystemFileManager}/>
          {selectedCreateMedia.length>0&&<View style={{marginTop:14}}>
            <Text style={styles.selectedTitle}>✓ {selectedCreateMedia.length} files selected</Text>
            {selectedCreateMedia.map((asset,index)=>(
              <View key={asset.assetId||asset.uri||String(index)} style={{paddingVertical:9,borderBottomWidth:1,borderBottomColor:C.border}}>
                <Text style={{color:C.text,fontSize:13}}>{index+1}. {asset.type==="video"||asset.mimeType?.startsWith("video/")?"🎬 Video":"🖼 Photo"} · {asset.fileName||"Selected media"}</Text>
              </View>
            ))}
          </View>}
          <Button title="Continue" onPress={()=>{if(!selectedCreateMedia.length&&!selectedVideo?.uri&&!createPhotos.length)return Alert.alert("Select media","Pehle photo ya video select karein.");setCreateStep("selected");}}/>
        </View>}

        {createStep==="selected"&&<View style={styles.card}>
          <Text style={styles.sectionTitle} translate>▶ Video Preview</Text>
          {selectedVideo?.uri?<Video source={{uri:selectedVideo.uri}} style={{width:"100%",height:360,backgroundColor:"#000",borderRadius:14}} useNativeControls resizeMode={ResizeMode.CONTAIN}/>:<Text style={styles.helpText} translate>Pehle video select karein.</Text>}
          <Button title="Change Video" secondary onPress={()=>setCreateStep("gallery")}/>
          {selectedSound ? <View style={{backgroundColor:C.card,borderRadius:14,padding:14,marginTop:14,gap:12}}>
            <Text style={{color:C.white,fontSize:16,fontWeight:"900"}} translate>🎵 Sound Mix</Text>
            <View style={{gap:7}}>
              <Text style={{color:C.white,fontWeight:"800"}}>Selected Sound · {selectedSoundVolume}%</Text>
              <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
                <TouchableOpacity onPress={()=>setSelectedSoundVolume(v=>Math.max(0,v-5))} style={{width:38,height:38,borderRadius:10,backgroundColor:C.card2,alignItems:"center",justifyContent:"center"}}><Text style={{color:C.white,fontSize:22}} translate>−</Text></TouchableOpacity>
                <View style={{flex:1,height:9,borderRadius:9,backgroundColor:C.card2,overflow:"hidden"}}><View style={{width:`${selectedSoundVolume}%`,height:9,backgroundColor:C.pink}}/></View>
                <TouchableOpacity onPress={()=>setSelectedSoundVolume(v=>Math.min(100,v+5))} style={{width:38,height:38,borderRadius:10,backgroundColor:C.card2,alignItems:"center",justifyContent:"center"}}><Text style={{color:C.white,fontSize:22}} translate>＋</Text></TouchableOpacity>
              </View>
            </View>
            <View style={{gap:7}}>
              <Text style={{color:C.white,fontWeight:"800"}}>Original Video Sound · 0% (Off)</Text>
              <View style={{height:9,borderRadius:9,backgroundColor:C.card2,overflow:"hidden"}}>
                <View style={{width:"0%",height:9,backgroundColor:C.green}}/>
              </View>
            </View>
            <Text style={{color:C.gray,fontSize:11}} translate>Selected sound chalega; aapki nayi video ki original awaaz band rahegi.</Text>
          </View> : null}
          <View style={{flexDirection:"row",gap:12,marginTop:16}}><TouchableOpacity onPress={saveCurrentDraft} style={{flex:1,height:54,borderRadius:27,backgroundColor:C.card2,borderWidth:1,borderColor:C.magenta,alignItems:"center",justifyContent:"center"}}><Text style={{color:C.white,fontSize:16,fontWeight:"900"}}>DRAFT</Text></TouchableOpacity><TouchableOpacity onPress={()=>{if(!selectedVideo?.uri)return Alert.alert("Video required","Pehle video select karein.");setCreateStep("location");}} style={{flex:1,height:54,borderRadius:27,backgroundColor:C.pink,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:17,fontWeight:"900"}}>NEXT  ›</Text></TouchableOpacity></View>
        </View>}

        {createStep==="location"&&<View style={styles.card}>
          <Text style={styles.sectionTitle} translate>📍 Add Location</Text>
          <Text style={styles.helpText} translate>Apni video ki location likhein. Aap isay khaali bhi chhor sakte hain.</Text>
          <TextInput style={styles.input} placeholder="Enter location" placeholderTextColor={C.gray} value={postLocation} onChangeText={setPostLocation}/>
          <Button title="Continue to Post" onPress={()=>setCreateStep("post")}/>
        </View>}

        {createStep==="post"&&<View style={styles.card}>
          <Text style={styles.sectionTitle} translate>📝 Post Video</Text>
          {selectedVideo?.uri&&<Video source={{uri:selectedVideo.uri}} style={{width:"100%",height:240,backgroundColor:"#000",borderRadius:14}} useNativeControls resizeMode={ResizeMode.CONTAIN}/>}
          {selectedVideo?.uri&&<View style={{backgroundColor:"#171729",borderRadius:13,padding:13,marginBottom:14,borderWidth:1,borderColor:"#39334d"}}>
            <Text style={{color:C.white,fontSize:15,fontWeight:"900"}} translate>🛡 Upload Safety & Quality Pre-check</Text>
            <Text style={{color:C.gray,fontSize:11,lineHeight:17,marginTop:5}} translate>Pehle audio track check, phir video technical quality check hota hai. Copyright fingerprint scan ke liye abhi external provider connect nahi hai—score copyright clearance nahi hai.</Text>
            <View style={{padding:10,backgroundColor:C.card2,borderRadius:10,marginTop:10}}>
              <Text style={{color:C.white,fontWeight:"800"}} translate>1. Copyright fingerprint check</Text>
              <Text style={{color:audioPrecheck?.status==="passed"?C.green:C.gray,fontSize:12,marginTop:5}}>{audioPrecheck?.score!=null?`Audio technical score: ${audioPrecheck.score}/100`:audioPrecheck?.message||"Abhi check nahi hua"}</Text>
              {!!audioPrecheck?.message&&<Text style={{color:C.gray,fontSize:11,marginTop:4}}>{audioPrecheck.message}</Text>}
              <Text style={{color:"#f0c46a",fontSize:10,marginTop:5}} translate>Copyright fingerprint scan upload ke baad chalega</Text>
            </View>
            <View style={{padding:10,backgroundColor:C.card2,borderRadius:10,marginTop:8}}>
              <Text style={{color:C.white,fontWeight:"800"}} translate>2. Video quality check</Text>
              <Text style={{color:videoPrecheck?.status==="passed"?C.green:C.gray,fontSize:12,marginTop:5}}>{videoPrecheck?.score!=null?`Technical quality score: ${videoPrecheck.score}/100`:videoPrecheck?.message||"Audio check ke baad chalega"}</Text>
              {!!videoPrecheck?.message&&<Text style={{color:C.gray,fontSize:11,marginTop:4}}>{videoPrecheck.message}</Text>}
            </View>
            <Button title={precheckRunning?"Checking...":audioPrecheck&&videoPrecheck?"Recheck Audio & Video":"Start Audio then Video Check"} secondary onPress={runUploadPrechecks} disabled={precheckRunning}/>
            {precheckRunning&&<ActivityIndicator color={C.magenta} style={{marginTop:8}}/>}
          </View>}
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:2,marginBottom:6}}>
            <Text style={styles.fieldLabel} translate>Caption / Description</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Generate title and description with AI" onPress={generatePostDescription} disabled={generatingDescription} style={{minWidth:76,height:34,borderRadius:18,backgroundColor:generatingDescription?"#55506a":C.magenta,paddingHorizontal:13,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,opacity:generatingDescription?0.75:1}}>
              {generatingDescription?<ActivityIndicator size="small" color="#fff"/>:<Text style={{color:"#fff",fontSize:14,fontWeight:"900"}}>✦</Text>}
              <Text style={{color:"#fff",fontSize:12,fontWeight:"900"}}>{generatingDescription?"Writing...":"AI"}</Text>
            </TouchableOpacity>
          </View>
          <TextInput style={[styles.input,styles.captionInput]} placeholder="Video ka idea ya short description likhein..." placeholderTextColor={C.gray} multiline value={caption} onChangeText={setCaption}/>
          <Text style={styles.fieldLabel} translate>Hashtags</Text>
          <TextInput style={styles.input} placeholder="#video #fun" placeholderTextColor={C.gray} value={postHashtags} onChangeText={setPostHashtags}/>
          <Text style={styles.fieldLabel} translate>Mention</Text>
          <TextInput style={styles.input} placeholder="@username" placeholderTextColor={C.gray} value={postMention} onChangeText={setPostMention}/>
          <Text style={styles.fieldLabel} translate>Location</Text>
          <TextInput style={styles.input} placeholder="Enter location" placeholderTextColor={C.gray} value={postLocation} onChangeText={setPostLocation}/>
          <Text style={styles.fieldLabel} translate>Who can watch?</Text>
          {["Public","Friends","Private"].map(v=><TouchableOpacity key={v} style={styles.selectedBox} onPress={()=>setPrivacy(v)}><Text style={styles.selectedTitle}>{privacy===v?"🔘":"◯"}  {v}</Text></TouchableOpacity>)}
          <Text style={styles.fieldLabel} translate>Allow comments</Text>
          <TouchableOpacity style={styles.selectedBox} onPress={()=>setAllowComments(v=>!v)}><Text style={styles.selectedTitle}>{allowComments?"✓":"○"}  {allowComments?"Comments On":"Comments Off"}</Text></TouchableOpacity>
          <Text style={styles.fieldLabel} translate>Allow reuse / remix</Text>
          <TouchableOpacity style={styles.selectedBox} onPress={()=>setAllowReuse(v=>!v)}><Text style={styles.selectedTitle}>{allowReuse?"✓":"○"}  {allowReuse?"Reuse On":"Reuse Off"}</Text></TouchableOpacity>
          <Text style={styles.fieldLabel} translate>Video language</Text>
          <View style={styles.buttonRow}>{["English","Urdu","Other"].map(v=><Button key={v} title={v} secondary={videoLanguage!==v} onPress={()=>setVideoLanguage(v)} style={{flex:1}}/>)}</View>
          <Text style={styles.fieldLabel}>AI Captions · Automatic ON</Text>
          <View style={[styles.selectedBox,{borderColor:C.magenta,marginBottom:10}]}><Text style={styles.selectedTitle}>✓  AI Captions ON — Every video</Text><Text style={styles.helpText}>Har uploaded video ki awaaz se Urdu, English ya mixed-language subtitles khud banenge. Captions video ke saath synchronized honge aur viewers ki app language ke mutabiq translate honge.</Text></View>
          <Text style={styles.fieldLabel} translate>Add link</Text>
          <TextInput style={styles.input} placeholder="https://..." placeholderTextColor={C.gray} value={postLink} onChangeText={setPostLink} autoCapitalize="none"/>
          <Button title={uploading?"Uploading...":"🚀 Publish Video"} onPress={uploadVideoPost} disabled={uploading}/>
          <Button title="Save as Draft" secondary onPress={saveCurrentDraft}/>
          {uploading&&<View style={styles.uploadProgressBox}><View style={styles.uploadProgressHeader}><Text style={styles.uploadProgressTitle}>{uploadStage}</Text><Text style={styles.uploadPercent}>{uploadProgress}%</Text></View><View style={styles.progressTrack}><View style={[styles.progressFill,{width:`${uploadProgress}%`}]}/></View><ActivityIndicator color={C.magenta} style={{marginTop:12}}/><Text style={styles.uploadHint} translate>Upload ke dauran app band na karein.</Text></View>}
        </View>}
      </ScrollView>
    );
  }

    async function openUserProfile(profileId) {
    if(!user?.token){Alert.alert("Login required","Creator profile dekhne ke liye Login ya Sign Up karein.");setGuestMode(false);return;}
    if(!profileId||profileId===user?.id){setSelectedProfileId(null);setSelectedProfileData(null);setProfileTab("Videos");setPage("Profile");return;}
    setSelectedProfileId(profileId);setSelectedProfileData(userProfiles[profileId]||null);setSelectedProfileFollowerCount(0);setProfileTab("Videos");setPage("Profile");
    try{const [pr,fr,fg]=await Promise.all([fetch(`${DATABASE_URL}/users/${encodeURIComponent(profileId)}.json?auth=${encodeURIComponent(user.token)}`),fetch(`${DATABASE_URL}/followers/${encodeURIComponent(profileId)}.json?auth=${encodeURIComponent(user.token)}`),fetch(`${DATABASE_URL}/following/${encodeURIComponent(profileId)}.json?auth=${encodeURIComponent(user.token)}`)]);const p=await pr.json(),f=await fr.json(),g=await fg.json();if(!pr.ok)throw new Error(p?.error||"Profile load nahi hui.");const clean={...(p&&typeof p==="object"?p:{}),followingCount:g&&typeof g==="object"?Object.keys(g).length:0};setSelectedProfileData(clean);setUserProfiles(old=>({...old,[profileId]:clean}));setSelectedProfileFollowerCount(f&&typeof f==="object"?Object.keys(f).length:0);}catch(error){Alert.alert("Profile",error.message||"Profile load nahi hui.");}
  }

  async function openDirectMessage(profileId,profile) {
    if(!profileId||profileId===user?.id)return;const other=profile||userProfiles[profileId]||{};const chatId=[String(user.id),String(profileId)].sort().join("__");const chat={chatId,otherUserId:profileId,otherUsername:other.username||"User",lastMessageType:"text",lastMessageText:"",lastMessageAt:Date.now(),lastMessageSenderId:""};
    try{if(await isBlockedBetweenUsers(user.id,profileId))throw new Error("Is user ke saath messaging block hai.");const a=await fetch(`${DATABASE_URL}/userChats/${user.id}/${encodeURIComponent(chatId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(chat)});if(!a.ok)throw new Error("Chat open nahi hui. Firebase Rules check karein.");const b=await fetch(`${DATABASE_URL}/userChats/${profileId}/${encodeURIComponent(chatId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({...chat,otherUserId:user.id,otherUsername:username||"User"})});if(!b.ok)throw new Error("Doosre user ki Inbox update nahi hui.");setUserChats(old=>({...old,[chatId]:chat}));setSelectedChat(chat);setConversationMessages([]);setMessageDraft("");setPage("Inbox");await openInboxConversation(chat);}catch(error){Alert.alert("Message",error.message||"Chat open nahi hui.");}
  }

  async function chooseInboxMedia() {
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted) return Alert.alert("Permission","Gallery permission allow karein.");
      const result=await ImagePicker.launchImageLibraryAsync({
        mediaTypes:["images","videos"],
        allowsEditing:false,
        quality:0.9,
        videoMaxDuration:300
      });
      if(!result.canceled&&result.assets?.length) {
        const asset=result.assets[0];
        const isVideo=asset.type==="video"||asset.mimeType?.startsWith("video/");
        const isImage=asset.type==="image"||asset.mimeType?.startsWith("image/");
        if(!isVideo&&!isImage) return Alert.alert("Media","Sirf photo ya video select karein.");
        setInboxMediaDraft({...asset,mediaType:isVideo?"video":"image"});
      }
    } catch(error) {
      Alert.alert("Gallery Error",error?.message||"Photo ya video select nahi hui.");
    }
  }

  async function uploadInboxMediaToCloudinary(asset) {
    const isVideo=asset.mediaType==="video";
    const isAudio=asset.mediaType==="audio";
    const endpoint=(isVideo||isAudio)?"video":"image";
    const mimeType=asset.mimeType||(isVideo?"video/mp4":isAudio?"audio/mp4":"image/jpeg");
    const extension=(String(asset.fileName||"").split(".").pop()|| (isVideo?"mp4":isAudio?"m4a":"jpg")).toLowerCase();
    const formData=new FormData();
    formData.append("file",{
      uri:asset.uri,
      name:asset.fileName||("inbox-"+Date.now()+"."+extension),
      type:mimeType
    });
    formData.append("upload_preset",UPLOAD_PRESET);
    const response=await fetch("https://api.cloudinary.com/v1_1/"+CLOUD_NAME+"/"+endpoint+"/upload",{method:"POST",body:formData});
    const data=await response.json();
    if(!response.ok||!data?.secure_url) throw new Error(data?.error?.message||"Photo/video upload nahi hui.");
    return data.secure_url;
  }

  async function copyInboxMediaLink(message) {
    try {
      if(!message?.mediaUrl) throw new Error("Media link available nahi hai.");
      await Clipboard.setStringAsync(String(message.mediaUrl));
      Alert.alert("Copied","Photo/video ka link copy ho gaya.");
    } catch(error) {
      Alert.alert("Copy failed",error?.message||"Media link copy nahi hua.");
    }
  }

  async function downloadInboxMedia(message) {
    try {
      if(!message?.mediaUrl) throw new Error("Media download link available nahi hai.");
      const permission=await MediaLibrary.requestPermissionsAsync();
      if(!permission.granted) throw new Error("Gallery permission allow karein.");
      const isVideo=message.mediaType==="video";
      const extension=isVideo?"mp4":"jpg";
      const localPath=FileSystem.cacheDirectory+"gen-live-inbox-"+Date.now()+"."+extension;
      const downloaded=await FileSystem.downloadAsync(message.mediaUrl,localPath);
      const info=await FileSystem.getInfoAsync(downloaded?.uri||localPath);
      if(downloaded?.status!==200||!downloaded?.uri||!info?.exists||Number(info.size||0)<1) throw new Error("Media download complete nahi hui.");
      await MediaLibrary.saveToLibraryAsync(downloaded.uri);
      Alert.alert("Saved",isVideo?"Video Gallery mein save ho gayi.":"Photo Gallery mein save ho gayi.");
    } catch(error) {
      Alert.alert("Download failed",error?.message||"Photo/video save nahi hui.");
    }
  }


  async function startVoiceRecording() {
    try {
      const permission=await Audio.requestPermissionsAsync();
      if(!permission.granted)throw new Error("Voice message record karne ke liye microphone permission allow karein.");
      await Audio.setAudioModeAsync({allowsRecordingIOS:true,playsInSilentModeIOS:true,shouldDuckAndroid:true});
      const recording=new Audio.Recording();
      await recording.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      await recording.startAsync();
      voiceRecordingRef.current=recording;
      setVoiceRecording(true);
    } catch(error) {
      Alert.alert("Voice Message",error?.message||"Recording start nahi hui.");
    }
  }

  async function stopVoiceRecording() {
    const recording=voiceRecordingRef.current;
    if(!recording)return;
    try {
      const status=await recording.getStatusAsync();
      await recording.stopAndUnloadAsync();
      const uri=recording.getURI();
      voiceRecordingRef.current=null;
      setVoiceRecording(false);
      await Audio.setAudioModeAsync({allowsRecordingIOS:false,playsInSilentModeIOS:true});
      if(!uri)throw new Error("Voice recording file nahi mili.");
      setInboxMediaDraft({uri,mediaType:"audio",mimeType:"audio/mp4",fileName:"voice-"+Date.now()+".m4a",durationMs:status.durationMillis||0});
    } catch(error) {
      voiceRecordingRef.current=null;setVoiceRecording(false);
      Alert.alert("Voice Message",error?.message||"Recording save nahi hui.");
    }
  }

  async function toggleVoiceRecording() {
    if(messageSendingText||inboxMediaBusy)return;
    if(voiceRecording)await stopVoiceRecording();
    else if(inboxMediaDraft)Alert.alert("Attachment","Pehle mojooda attachment hata dein.");
    else await startVoiceRecording();
  }

  async function updateCallRecords(call,status) {
    const updated={...call,status,updatedAt:Date.now()};
    const url=uid=>`${DATABASE_URL}/calls/${encodeURIComponent(uid)}/${encodeURIComponent(call.callId)}.json?auth=${encodeURIComponent(user.token)}`;
    const responses=await Promise.all([
      fetch(url(call.callerId),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(updated)}),
      fetch(url(call.recipientId),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(updated)})
    ]);
    if(responses.some(response=>!response.ok))throw new Error("Call status Firebase mein save nahi hua. Database Rules check karein.");
    return updated;
  }

  async function startOutgoingCall(mode) {
    if(!selectedChat||callState!=="idle")return;
    try {
      if(await isBlockedBetweenUsers(user.id,selectedChat.otherUserId))throw new Error("Is user ke saath call allowed nahi hai.");
      const callId="glv_"+Date.now()+"_"+Math.random().toString(36).slice(2,8);
      const call={
        callId,roomId:callId,mode,
        callerId:String(user.id),callerName:username||"User",
        recipientId:String(selectedChat.otherUserId),recipientName:selectedChat.otherUsername||"User",
        chatId:selectedChat.chatId,
        callerProfileImage:profileImage||"",
        recipientProfileImage:userProfiles[selectedChat.otherUserId]?.profileImage||"",
        status:"ringing",createdAt:Date.now()
      };
      if(!call.recipientProfileImage){
        try{
          const profileResponse=await fetch(`${DATABASE_URL}/users/${encodeURIComponent(call.recipientId)}.json?auth=${encodeURIComponent(user.token)}`);
          const profileData=await profileResponse.json();
          if(profileResponse.ok&&profileData?.profileImage)call.recipientProfileImage=profileData.profileImage;
        }catch(error){}
      }
      activeCallRef.current=call;setCallInfo(call);setCallState("calling");setCallMuted(false);setCallCameraOn(true);
      await updateCallRecords(call,"ringing");
       await sendRemotePush(call.recipientId,mode==="video"?"video_call":"audio_call",{
         title:mode==="video"?"Incoming video call":"Incoming audio call",
         body:(username||"A user")+" is calling you"
       });
    } catch(error) {
      activeCallRef.current=null;setCallInfo(null);setCallState("idle");
      Alert.alert("Call",error?.message||"Call start nahi hui.");
    }
  }

  async function joinZegoCall(call) {
    if(!call||joinedCallRef.current===call.callId)return;
    joinedCallRef.current=call.callId;
    setCallInfo(call);setCallState("connecting");setCallRemoteStream("");
    try {
      const microphonePermission=await Audio.requestPermissionsAsync();
      if(!microphonePermission.granted)throw new Error("Call ke liye microphone permission allow karein.");
      if(call.mode==="video") {
        const cameraPermission=await Camera.requestCameraPermissionsAsync();
        if(!cameraPermission.granted)throw new Error("Video call ke liye camera permission allow karein.");
      }
      const tokenResponse=await fetch(HELP_CHAT_API_URL+"/zego/token",{method:"POST",headers:{"Authorization":"Bearer "+user.token,"Content-Type":"application/json"},body:JSON.stringify({})});
      const tokenData=await tokenResponse.json();
      if(!tokenResponse.ok||!tokenData?.token||!tokenData?.appId)throw new Error(tokenData?.error||"Secure ZEGO token nahi mila.");
      const engine=await ZegoExpressEngine.createEngineWithProfile({appID:Number(tokenData.appId),scenario:0});
      zegoEngineRef.current=engine;
      await engine.setAudioRouteToSpeaker(call.mode==="video");
      setCallSpeakerOn(call.mode==="video");
      setCallFrontCamera(true);
      const waitForCallView=async(ref)=>{
        for(let attempt=0;attempt<30;attempt++){
          const tag=findNodeHandle(ref.current);
          if(tag)return tag;
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        return null;
      };
      engine.on("roomStreamUpdate",async(roomID,updateType,streamList)=>{
        if(roomID!==call.roomId||!Array.isArray(streamList))return;
        for(const stream of streamList){
          if(!stream?.streamID||(stream.user&&String(stream.user.userID)===String(user.id)))continue;
          if(Number(updateType)===1){
            try{await engine.stopPlayingStream(stream.streamID);}catch(e){}
            setCallRemoteStream("");
            continue;
          }
          try{
            if(call.mode==="video"){
              const tag=await waitForCallView(remoteCallViewRef);
              if(!tag)throw new Error("Remote video screen tayyar nahi hui. Call dobara try karein.");
              await engine.startPlayingStream(stream.streamID,{reactTag:tag,viewMode:0,backgroundColor:0});
            }else{
              await engine.startPlayingStream(stream.streamID);
            }
          }catch(error){
            console.warn("ZEGO remote stream error:",error?.message||error);
          }
        }
      });
      engine.on("playerRecvVideoFirstFrame",(streamID)=>{
        if(call.mode==="video")setCallRemoteStream(streamID||"connected");
      });
      engine.on("roomStateUpdate",(roomID,state,errorCode)=>{
        if(roomID===call.roomId&&Number(state)===0&&Number(errorCode)!==0)Alert.alert("Call","Network ya ZEGO connection mein masla aa gaya.");
      });
      await engine.enableCamera(call.mode==="video");
      const roomConfig={token:tokenData.token,isUserStatusNotify:true};
      await engine.loginRoom(call.roomId,{userID:String(user.id),userName:String(username||"User")},roomConfig);
      if(call.mode==="video") {
        const localTag=await waitForCallView(localCallViewRef);
        if(!localTag)throw new Error("Aapki camera screen tayyar nahi hui. Camera permission check karein.");
        await engine.startPreview({reactTag:localTag,viewMode:0,backgroundColor:0});
      }
      await engine.startPublishingStream("stream_"+call.callId+"_"+String(user.id).replace(/[^A-Za-z0-9_]/g,""));
      setCallState("active");
    } catch(error) {
      joinedCallRef.current="";
      try{await ZegoExpressEngine.destroyEngine();}catch(e){}
      zegoEngineRef.current=null;
      Alert.alert("Call connect nahi hui",error?.message||"ZEGO connection fail hui.");
      await finishCallLocal();
    }
  }

  async function flipCallCamera() {
    const engine=zegoEngineRef.current;if(!engine)return;
    const next=!callFrontCamera;
    try{await engine.useFrontCamera(next);setCallFrontCamera(next);}catch(error){Alert.alert("Call","Camera switch nahi hua.");}
  }

  async function toggleCallSpeaker() {
    const engine=zegoEngineRef.current;if(!engine)return;
    const next=!callSpeakerOn;
    try{await engine.setAudioRouteToSpeaker(next);setCallSpeakerOn(next);}catch(error){Alert.alert("Call","Speaker setting change nahi hui.");}
  }

  async function finishCallLocal() {
    const engine=zegoEngineRef.current;
    zegoEngineRef.current=null;
    joinedCallRef.current="";
    if(engine) {
      try{await engine.stopPublishingStream();}catch(e){}
      try{await engine.stopPreview();}catch(e){}
      try{if(activeCallRef.current?.roomId)await engine.logoutRoom(activeCallRef.current.roomId);}catch(e){}
      try{await ZegoExpressEngine.destroyEngine();}catch(e){}
    }
    activeCallRef.current=null;
    setCallInfo(null);setCallState("idle");setCallRemoteStream("");setCallMuted(false);setCallCameraOn(true);
  }

  async function saveMissedCallToInbox(call) {
    if(!call?.chatId||!user?.token)return;
    const now=Date.now();
    const isVideo=call.mode==="video";
    const label=isVideo?"Video missed call":"Audio missed call";
    const event={
      type:"call",callMode:call.mode,callStatus:"missed",
      senderId:String(user.id),senderUsername:username||"User",
      recipientId:String(call.recipientId),recipientUsername:call.recipientName||"User",
      text:label,createdAt:now,seen:false
    };
    const messageId="call_"+call.callId;
    const messageResponse=await fetch(`${DATABASE_URL}/messages/${encodeURIComponent(call.chatId)}/${encodeURIComponent(messageId)}.json?auth=${encodeURIComponent(user.token)}`,{
      method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(event)
    });
    const messageResult=await messageResponse.json();
    if(!messageResponse.ok)throw new Error(messageResult?.error||"Missed call message save nahi hua.");
     await sendRemotePush(call.recipientId,isVideo?"missed_video_call":"missed_audio_call",{
       title:label,body:(username||"User")+" ki missed call"
     });
    const patch={
      lastMessageType:"call",lastMessageText:(isVideo?"📹 ":"📞 ")+label,
      lastMessageAt:now,lastMessageSenderId:String(user.id)
    };
    const updates=await Promise.all([
      fetch(`${DATABASE_URL}/userChats/${encodeURIComponent(user.id)}/${encodeURIComponent(call.chatId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch)}),
      fetch(`${DATABASE_URL}/userChats/${encodeURIComponent(call.recipientId)}/${encodeURIComponent(call.chatId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch)})
    ]);
    if(updates.some(response=>!response.ok))console.log("MISSED CALL CHAT PREVIEW UPDATE FAILED");
    setUserChats(old=>({...old,[call.chatId]:{...(old[call.chatId]||{}),...patch}}));
  }

  async function acceptIncomingCall() {
    const call=activeCallRef.current;
    if(!call)return;
    try {
      const updated=await updateCallRecords(call,"accepted");
      activeCallRef.current=updated;
      await joinZegoCall(updated);
    } catch(error){Alert.alert("Call",error?.message||"Call accept nahi hui.");await finishCallLocal();}
  }

  async function rejectIncomingCall() {
    const call=activeCallRef.current;
    try{if(call)await updateCallRecords(call,"rejected");}catch(error){}
    await finishCallLocal();
  }

  async function endActiveCall() {
    const call=activeCallRef.current;
    try{if(call)await updateCallRecords(call,"ended");}catch(error){}
    await finishCallLocal();
  }

  async function toggleCallMute() {
    const engine=zegoEngineRef.current;if(!engine)return;
    const next=!callMuted;
    try{await engine.muteMicrophone(next);setCallMuted(next);}catch(error){Alert.alert("Call","Microphone setting change nahi hui.");}
  }

  async function toggleCallCamera() {
    const engine=zegoEngineRef.current;if(!engine)return;
    const next=!callCameraOn;
    try{await engine.enableCamera(next);setCallCameraOn(next);}catch(error){Alert.alert("Call","Camera setting change nahi hui.");}
  }

  useEffect(()=>{
    if(!user?.id||!user?.token||page!=="Inbox")return;
    let active=true,busy=false;
    const refreshInbox=async()=>{
      if(!active||busy)return;
      busy=true;
      try{
        await loadSocialRecords();
        if(selectedChat?.chatId){
          const response=await fetch(`${DATABASE_URL}/messages/${encodeURIComponent(selectedChat.chatId)}.json?auth=${encodeURIComponent(user.token)}`);
          const data=await response.json();
          if(active&&response.ok){
            setConversationMessages(data&&typeof data==="object"?Object.entries(data).map(([id,item])=>({id,...item})).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)):[]);
          }
        }
      }catch(error){console.log("INBOX AUTO REFRESH:",error?.message||error);}
      finally{busy=false;}
    };
    refreshInbox();
    const timer=setInterval(refreshInbox,3500);
    return ()=>{active=false;clearInterval(timer);};
  },[page,user?.id,user?.token,selectedChat?.chatId]);

  useEffect(()=>{
    if(!user?.id||!user?.token)return;
    let active=true;
    const poll=async()=>{
      if(!active||callPollBusyRef.current)return;
      callPollBusyRef.current=true;
      try {
        const response=await fetch(`${DATABASE_URL}/calls/${encodeURIComponent(user.id)}.json?auth=${encodeURIComponent(user.token)}`);
        const data=await response.json();
        if(!response.ok)throw new Error("Call notifications load nahi huin.");
        const records=Object.entries(data||{}).map(([id,item])=>({callId:id,...item}));
        const incoming=records.filter(item=>item.recipientId===String(user.id)&&item.status==="ringing").sort((x,y)=>(y.createdAt||0)-(x.createdAt||0))[0];
        if(incoming&&handledIncomingCallRef.current!==incoming.callId&&callState==="idle"&&!activeCallRef.current) {
          handledIncomingCallRef.current=incoming.callId;
          activeCallRef.current=incoming;setCallInfo(incoming);setCallState("incoming");
        }
        const current=activeCallRef.current;
        if(current) {
          const own=records.find(item=>item.callId===current.callId);
          if(own?.status==="accepted"&&current.callerId===String(user.id)&&joinedCallRef.current!==current.callId) {
            activeCallRef.current=own;await joinZegoCall(own);
          } else if(own&&["rejected","ended","missed"].includes(own.status)) {
            if(current.callerId===String(user.id)&&own.status==="rejected")Alert.alert("Call","Doosre user ne call reject kar di.");
            await finishCallLocal();
          } else if(own?.status==="ringing"&&current.callerId===String(user.id)&&Date.now()-(own.createdAt||Date.now())>35000) {
            try{
              await updateCallRecords(own,"missed");
              await saveMissedCallToInbox(own);
            }catch(e){console.log("MISSED CALL SAVE:",e?.message||e);}
            Alert.alert("Call","Jawab nahi mila. Call missed ho gayi.");
            await finishCallLocal();
          }
        }
      } catch(error){console.log("CALL POLL:",error?.message||error);}
      finally{callPollBusyRef.current=false;}
    };
    poll();
    const timer=setInterval(poll,2200);
    return ()=>{active=false;clearInterval(timer);};
  },[user?.id,user?.token,callState,username]);

  useEffect(()=>{
    const call=callInfo;
    if(!user?.id||!user?.token||!call?.chatId||!["active","connecting"].includes(callState)){setCallChatMessages([]);return;}
    let active=true,busy=false;
    const refreshCallChat=async()=>{
      if(!active||busy)return;busy=true;
      try{
        const response=await fetch(`${DATABASE_URL}/messages/${encodeURIComponent(call.chatId)}.json?auth=${encodeURIComponent(user.token)}`);
        const data=await response.json();
        if(active&&response.ok){
          const items=data&&typeof data==="object"?Object.entries(data).map(([id,item])=>({id,...item})).filter(item=>String(item.senderId)===String(call.callerId)||String(item.senderId)===String(call.recipientId)).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)):[];
          setCallChatMessages(items.slice(-60));
        }
      }catch(error){console.log("CALL CHAT:",error?.message||error);}finally{busy=false;}
    };
    refreshCallChat();const timer=setInterval(refreshCallChat,1600);
    return ()=>{active=false;clearInterval(timer);};
  },[user?.id,user?.token,callInfo?.callId,callInfo?.chatId,callState]);

  async function sendCallChatMessage(){
    const call=activeCallRef.current||callInfo,textValue=callChatDraft.trim();
    if(!textValue||!call?.chatId||!user?.id||callState!=="active")return;
    const now=Date.now(),mine=String(call.callerId)===String(user.id);
    const message={type:"text",senderId:String(user.id),senderUsername:username||"User",recipientId:mine?String(call.recipientId):String(call.callerId),recipientUsername:mine?(call.recipientName||"User"):(call.callerName||"User"),text:textValue,createdAt:now,seen:false,callId:call.callId};
    const messageId="callmsg_"+now+"_"+Math.random().toString(36).slice(2,8);
    try{
      const response=await fetch(`${DATABASE_URL}/messages/${encodeURIComponent(call.chatId)}/${encodeURIComponent(messageId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(message)});
      const result=await response.json();if(!response.ok)throw new Error(result?.error||"Message send nahi hua.");
      setCallChatMessages(old=>[...old,{id:messageId,...message}].slice(-60));setCallChatDraft("");
    }catch(error){Alert.alert("Call chat",error?.message||"Message send nahi hua.");}
  }

  async function deleteMessageForMe(message) {
    if(!selectedChat||!message?.id||!user?.token||String(message.senderId)!==String(user.id)) return;
    try {
      const url=`${DATABASE_URL}/messages/${encodeURIComponent(selectedChat.chatId)}/${encodeURIComponent(message.id)}/hiddenFor/${encodeURIComponent(user.id)}.json?auth=${encodeURIComponent(user.token)}`;
      const response=await fetch(url,{method:"PUT",headers:{"Content-Type":"application/json"},body:"true"});
      const result=await response.json();
      if(!response.ok) throw new Error(result?.error||"Message aapki chat se delete nahi hua.");
      setConversationMessages(old=>old.filter(item=>item.id!==message.id));
    } catch(error) {
      RNAlert.alert("Delete message",error.message||"Message delete nahi hua.");
    }
  }

  async function deleteMessageForEveryone(message) {
    if(!selectedChat||!message?.id||!user?.token||String(message.senderId)!==String(user.id)) return;
    try {
      const url=`${DATABASE_URL}/messages/${encodeURIComponent(selectedChat.chatId)}/${encodeURIComponent(message.id)}/deletedForEveryone.json?auth=${encodeURIComponent(user.token)}`;
      const response=await fetch(url,{method:"PUT",headers:{"Content-Type":"application/json"},body:"true"});
      const result=await response.json();
      if(!response.ok) throw new Error(result?.error||"Message dono Inbox se delete nahi hua.");
      setConversationMessages(old=>old.filter(item=>item.id!==message.id));
    } catch(error) {
      RNAlert.alert("Delete message",error.message||"Message delete nahi hua.");
    }
  }

  function showMessageDeleteOptions(message) {
    if(!message?.id||String(message.senderId)!==String(user?.id)||message.deletedForEveryone) return;
    RNAlert.alert("Delete message","Apne bheje hue message ke liye delete option chunein.",[
      {text:"Cancel",style:"cancel"},
      {text:"Delete for Me",onPress:()=>deleteMessageForMe(message)},
      {text:"Delete for Everyone",style:"destructive",onPress:()=>RNAlert.alert("Delete for Everyone","Kya aap is message ko dono users ki chat se delete karna chahte hain?",[
        {text:"Cancel",style:"cancel"},
        {text:"Delete",style:"destructive",onPress:()=>deleteMessageForEveryone(message)}
      ])}
    ]);
  }

  async function sendDirectMessage() {
    const text=messageDraft.trim();
    if((!text&&!inboxMediaDraft)||!selectedChat||messageSendingText||inboxMediaBusy||voiceRecording)return;
    setMessageSendingText(true);
    try {
      if(await isBlockedBetweenUsers(user.id,selectedChat.otherUserId)) throw new Error("Is user ke saath messaging block hai.");
      let mediaUrl=null;
      if(inboxMediaDraft) {
        setInboxMediaBusy(true);
        mediaUrl=await uploadInboxMediaToCloudinary(inboxMediaDraft);
      }
      const mediaType=inboxMediaDraft?.mediaType||null;
      const isVoice=mediaType==="audio";
      const previewText=isVoice?"🎙️ Voice message":mediaType==="video"?"🎬 Video":mediaType==="image"?"📷 Photo":text;
      const now=Date.now();
      const message={
        type:isVoice?"voice":mediaType?"media":"text",
        ...(mediaUrl?(isVoice?{audioUrl:mediaUrl,durationMs:inboxMediaDraft?.durationMs||0}:{mediaUrl,mediaType}):{}),
        senderId:user.id,
        senderUsername:username||"User",
        recipientId:selectedChat.otherUserId,
        recipientUsername:selectedChat.otherUsername||"User",
        text,createdAt:now,seen:false
      };
      const messageId="m_"+now+"_"+Math.random().toString(36).slice(2,10);
      const r=await fetch(`${DATABASE_URL}/messages/${encodeURIComponent(selectedChat.chatId)}/${messageId}.json?auth=${encodeURIComponent(user.token)}`,{
        method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(message)
      });
      const result=await r.json();
      if(!r.ok) throw new Error("Firebase message save error: "+(result?.error||r.status));
      const updated={...selectedChat,lastMessageType:isVoice?"voice":mediaType?"media":"text",lastMessageText:previewText,lastMessageAt:now,lastMessageSenderId:user.id};
      await createInboxNotification(selectedChat.otherUserId,"message",{targetChatId:selectedChat.chatId,text:(text||previewText).slice(0,120)});
       await sendRemotePush(selectedChat.otherUserId,"message",{
         title:username||"New message",body:(text||previewText).slice(0,120)
       });
      await Promise.all([
        fetch(`${DATABASE_URL}/userChats/${user.id}/${encodeURIComponent(selectedChat.chatId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({lastMessageType:updated.lastMessageType,lastMessageText:updated.lastMessageText,lastMessageAt:now,lastMessageSenderId:user.id})}),
        fetch(`${DATABASE_URL}/userChats/${selectedChat.otherUserId}/${encodeURIComponent(selectedChat.chatId)}.json?auth=${encodeURIComponent(user.token)}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({lastMessageType:updated.lastMessageType,lastMessageText:updated.lastMessageText,lastMessageAt:now,lastMessageSenderId:user.id})})
      ]);
      setConversationMessages(old=>[...old,{id:messageId,...message}]);
      setSelectedChat(updated);
      setUserChats(old=>({...old,[updated.chatId]:updated}));
      setMessageDraft("");
      setInboxMediaDraft(null);
    } catch(error) {
      Alert.alert("Message",error?.message||"Message send nahi hua.");
    } finally {
      setInboxMediaBusy(false);
      setMessageSendingText(false);
    }
  }

  async function openConnections(initialTab="Followers",profileId=selectedProfileId||user?.id) {
    setConnectionsTab(initialTab);
    setConnectionsUsers([]);
    setConnectionsLoading(true);
    setPage("Connections");
    if(!user?.token||!profileId) { setConnectionsLoading(false); return; }
    try {
      const auth=encodeURIComponent(user.token);
      const [followersResponse,followingResponse,usersResponse]=await Promise.all([
        fetch(`${DATABASE_URL}/followers/${profileId}.json?auth=${auth}`),
        fetch(`${DATABASE_URL}/following/${profileId}.json?auth=${auth}`),
        fetch(`${DATABASE_URL}/users.json?auth=${auth}`)
      ]);
      const [followersData,followingData,usersData]=await Promise.all([
        followersResponse.json(),followingResponse.json(),usersResponse.json()
      ]);
      if(!followersResponse.ok) throw new Error("Followers list load nahi hui.");
      if(!followingResponse.ok) throw new Error("Following list load nahi hui.");
      if(!usersResponse.ok) throw new Error("User directory load nahi hui. Firebase Rules mein authenticated users ke liye public users list read permission chahiye.");
      const followers=followersData&&typeof followersData==="object"?followersData:{};
      const follows=followingData&&typeof followingData==="object"?followingData:{};
      const allUsers=usersData&&typeof usersData==="object"?usersData:{};
      const ids=Object.keys(allUsers).filter(id=>id!==String(user.id));
      const selected=ids.filter(id=>{
        const isFollower=!!followers[id],isFollowing=!!follows[id];
        if(initialTab==="Followers") return isFollower;
        if(initialTab==="Following") return isFollowing;
        if(initialTab==="Friends") return isFollower&&isFollowing;
        return !isFollower&&!isFollowing;
      });
      const list=selected.map(id=>({id,...allUsers[id]})).filter(item=>!blockedUsers.some(blocked=>blocked.id===item.id)&&!blockedByUsers[item.id]);
      setConnectionsUsers(list);
      setUserProfiles(old=>({...old,...Object.fromEntries(list.map(item=>[item.id,item]))}));
    } catch(error) {
      Alert.alert("Connections",error.message||"Users load nahi ho sake.");
    } finally {
      setConnectionsLoading(false);
    }
  }

  function renderConnections() {
    const tabs=["Followers","Following","Friends","Discover"];
    return (
      <View style={{flex:1,backgroundColor:C.bg}}>
        <View style={{height:54,flexDirection:"row",alignItems:"center",paddingHorizontal:16,borderBottomWidth:1,borderBottomColor:C.card2}}>
          <TouchableOpacity onPress={()=>setPage("Profile")}><Text style={{color:C.white,fontSize:28,marginRight:18}}>‹</Text></TouchableOpacity>
          <Text style={{color:C.white,fontSize:18,fontWeight:"900"}}>Connections</Text>
        </View>
        <View style={{flexDirection:"row",paddingHorizontal:8,borderBottomWidth:1,borderBottomColor:C.card2}}>
          {tabs.map(tab=><TouchableOpacity key={tab} onPress={()=>openConnections(tab)} style={{flex:1,alignItems:"center",paddingVertical:14,borderBottomWidth:connectionsTab===tab?3:0,borderBottomColor:C.pink}}>
            <Text style={{color:connectionsTab===tab?C.white:C.gray,fontSize:12,fontWeight:"900"}}>{tab}</Text>
          </TouchableOpacity>)}
        </View>
        {connectionsLoading?<ActivityIndicator color={C.magenta} size="large" style={{marginTop:35}}/>:
        <ScrollView removeClippedSubviews={false} contentContainerStyle={{padding:12,paddingBottom:35}}>
          {connectionsUsers.length===0?<Text style={{color:C.gray,textAlign:"center",marginTop:40}}>{connectionsTab==="Discover"?"Abhi discover karne ke liye koi naya user nahi hai.":`Abhi koi ${connectionsTab.toLowerCase()} nahi hai.`}</Text>:
          connectionsUsers.map(item=><TouchableOpacity key={item.id} onPress={()=>{setSelectedProfileId(item.id);setSelectedProfileData(item);setSelectedProfileFollowerCount(0);setPage("Profile");loadPosts();}} style={{flexDirection:"row",alignItems:"center",padding:11,marginBottom:8,backgroundColor:C.card,borderRadius:13}}>
            <View style={{width:48,height:48,borderRadius:24,overflow:"hidden",backgroundColor:C.card2,alignItems:"center",justifyContent:"center",marginRight:12}}>
              {item.profileImage?<Image source={{uri:item.profileImage}} style={{width:48,height:48}}/>:<Text style={{fontSize:22}}>👤</Text>}
            </View>
            <View style={{flex:1}}>
              <Text style={{color:C.white,fontSize:14,fontWeight:"900"}}>{item.username||"User"}</Text>
              {!!item.bio&&<Text numberOfLines={1} style={{color:C.gray,fontSize:11,marginTop:3}}>{item.bio}</Text>}
            </View>
            <Text style={{color:C.magenta,fontSize:20}}>›</Text>
          </TouchableOpacity>)}
        </ScrollView>}
      </View>
    );
  }

  function renderProfile() {
    const viewingOther=!!selectedProfileId&&selectedProfileId!==user?.id;
    const shownProfile=viewingOther?(selectedProfileData||userProfiles[selectedProfileId]||{}):{...(userProfiles[user?.id]||{}),username,bio,location,profileImage,coverImage,coverVideoUrl};
    const shownUsername=shownProfile.username||"User";
    const copyProfileUsername=()=>{
      const handle="@"+String(shownUsername||"").trim().replace(/^@/,"");
      if(!handle||handle==="@") return;
      Clipboard.setStringAsync(handle).then(()=>{
        if(Platform.OS==="android") ToastAndroid.show("Username copied",ToastAndroid.SHORT);
        else RNAlert.alert("Copied",handle);
      }).catch(()=>RNAlert.alert("Copy failed","Username copy nahi ho saka."));
    };
    const profileIsBlocked=viewingOther&&(blockedUsers.some(item=>item.id===selectedProfileId)||!!blockedByUsers[selectedProfileId]);
    const shownPosts=viewingOther?(profileIsBlocked?[]:posts.filter(post=>post.ownerId===selectedProfileId&&post.privacy!=="Private"&&isRealVideoPost(post))):myPosts;
    const profileVideos=viewingOther?shownPosts:(profileTab==="Videos"?myPublicPosts:profileTab==="Private"?privatePosts:profileTab==="Reposted"?myRepostedPosts:profileTab==="Drafts"?[]:allReels.filter(post=>!!liked[post.id]&&isRealVideoPost(post)));

    if(viewingOther) {
      const otherYoutube=String(shownProfile.youtubeLink||"").trim();
      const openOtherYoutube=()=>{
        if(!otherYoutube)return Alert.alert("YouTube","Is user ne abhi YouTube channel link add nahi kiya.");
        const url=otherYoutube.startsWith("http")?otherYoutube:`https://${otherYoutube}`;
        Linking.openURL(url).catch(()=>Alert.alert("YouTube","YouTube channel open nahi hua."));
      };
      const otherFollowing=!!following[selectedProfileId];
      const otherLikes=shownPosts.reduce((total,post)=>total+(likeCounts[post.id]||0),0);
      return (
        <ScrollView removeClippedSubviews={false} style={styles.pageScroll} contentContainerStyle={{paddingBottom:24}}>
          <View style={{height:52,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:16}}>
            <TouchableOpacity onPress={()=>{setSelectedProfileId(null);setSelectedProfileData(null);setPage("Home");}}><Text style={styles.profileTopIcon} translate>‹</Text></TouchableOpacity>
            <Text style={styles.profileTopUsername} onLongPress={copyProfileUsername}>@{shownUsername}</Text>
            <TouchableOpacity onPress={()=>{const link=getGenVideoShareUrl("profile",selectedProfileId,shownUsername);if(!link)return Alert.alert("Share Profile","Permanent profile link available nahi.");Share.share({message:`Check out @${shownUsername} on Gen Video Live!\n${link}`,url:link});}}><Text style={{fontSize:24,color:C.white}} translate>↗</Text></TouchableOpacity>
          </View>
          {shownProfile.coverVideoUrl?<Video source={{uri:shownProfile.coverVideoUrl}} style={{width:"100%",height:118}} resizeMode={ResizeMode.COVER} isLooping shouldPlay isMuted useNativeControls={false}/>:shownProfile.coverImage?<Image source={{uri:shownProfile.coverImage}} style={{width:"100%",height:118,resizeMode:"cover"}}/>:null}
          <View style={{paddingHorizontal:18,paddingTop:18}}>
            <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
              <View style={{flex:1,paddingRight:12}}>
                <Text style={{color:C.white,fontSize:23,fontWeight:"900"}} onLongPress={copyProfileUsername}>{shownUsername}</Text>
                <Text style={{color:C.gray,fontSize:13,marginTop:4}} onLongPress={copyProfileUsername}>@{String(shownUsername).replace(/^@/,"")}</Text>
              </View>
              <View style={{width:92,height:92,borderRadius:46,backgroundColor:C.card2,borderWidth:1,borderColor:C.magenta,overflow:"hidden",alignItems:"center",justifyContent:"center"}}>
                {shownProfile.profileImage?<Image source={{uri:shownProfile.profileImage}} style={{width:"100%",height:"100%"}}/>:<Text style={{fontSize:34}} translate>👤</Text>}
              </View>
            </View>
            <View style={{flexDirection:"row",justifyContent:"space-between",marginTop:22,marginBottom:18}}>
              <View style={{flex:1}}><Text style={{color:C.white,fontSize:20,fontWeight:"900"}}>{Number(shownProfile.followingCount||0)}</Text><Text style={{color:C.gray,fontSize:12}} translate>Following</Text></View>
              <View style={{flex:1}}><Text style={{color:C.white,fontSize:20,fontWeight:"900"}}>{selectedProfileFollowerCount}</Text><Text style={{color:C.gray,fontSize:12}} translate>Followers</Text></View>
              <View style={{flex:1}}><Text style={{color:C.white,fontSize:20,fontWeight:"900"}}>{otherLikes}</Text><Text style={{color:C.gray,fontSize:12}} translate>Likes</Text></View>
            </View>
<View style={{flexDirection:"row",gap:8,marginBottom:17}}>
              <TouchableOpacity style={[styles.profileActionButton,styles.profileActionButtonRed,{paddingVertical:12}]} onPress={()=>toggleFollow({ownerId:selectedProfileId,creator:shownUsername})}><Text style={styles.profileActionText}>{otherFollowing?"Following":"Follow"}</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.profileActionButton,{backgroundColor:"#efeff2",paddingVertical:12}]} onPress={()=>openDirectMessage(selectedProfileId,shownProfile)}><Text style={{color:"#111",fontSize:12,fontWeight:"900"}} translate>Message</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.profileActionButton,{backgroundColor:"#efeff2",paddingVertical:12}]} onPress={openOtherYoutube}><Text style={{color:"#111",fontSize:12,fontWeight:"900"}} translate>▶ YouTube</Text></TouchableOpacity>
            </View>
            {!!shownProfile.bio&&<Text style={{color:C.white,fontSize:14,lineHeight:20,marginBottom:10}}>{shownProfile.bio}</Text>}
            {!!shownProfile.location&&<Text style={{color:C.gray,fontSize:12,marginBottom:12}}>📍 {shownProfile.location}</Text>}
          {(Array.isArray(shownProfile.profileLinks)?shownProfile.profileLinks:[]).filter(item=>item&&item.url).map((item,index)=>{
            const raw=String(item.url).trim(),lower=raw.toLowerCase();
            const kind=lower.includes("wa.me")||lower.includes("whatsapp.com")?"whatsapp":lower.includes("facebook.com")||lower.includes("fb.com")?"facebook":lower.includes("instagram.com")?"instagram":lower.includes("youtube.com")||lower.includes("youtu.be")?"youtube":lower.includes("tiktok.com")?"tiktok":lower.includes("x.com")||lower.includes("twitter.com")?"x":lower.includes("linkedin.com")?"linkedin":lower.includes("t.me")||lower.includes("telegram.me")?"telegram":"website";
            const icon=kind==="whatsapp"?"logo-whatsapp":kind==="facebook"?"logo-facebook":kind==="instagram"?"logo-instagram":kind==="youtube"?"logo-youtube":kind==="tiktok"?"musical-note":kind==="x"?"logo-twitter":kind==="linkedin"?"logo-linkedin":kind==="telegram"?"paper-plane":"globe-outline";
            const label=String(item.label||"").trim()||({whatsapp:"WhatsApp",facebook:"Facebook",instagram:"Instagram",youtube:"YouTube",tiktok:"TikTok",x:"X",linkedin:"LinkedIn",telegram:"Telegram",website:"Website"}[kind]);
            const target=raw.startsWith("http://")||raw.startsWith("https://")?raw:"https://"+raw;
            return <TouchableOpacity key={"public-profile-link-"+index} onPress={()=>Linking.openURL(target).catch(()=>Alert.alert("Open link","Yeh link open nahi ho saka."))} style={{flexDirection:"row",alignItems:"center",gap:10,backgroundColor:C.card,borderWidth:1,borderColor:C.card2,borderRadius:12,padding:12,marginBottom:8}}>
              <Ionicons name={icon} size={22} color={kind==="whatsapp"?"#25D366":kind==="facebook"?"#1877F2":kind==="instagram"?"#E1306C":C.gold}/>
              <View style={{flex:1}}><Text style={{color:C.white,fontWeight:"900",fontSize:13}}>{label}</Text><Text numberOfLines={1} style={{color:C.gray,fontSize:10,marginTop:3}}>{raw}</Text></View>
              <Ionicons name="open-outline" size={17} color={C.gray}/>
            </TouchableOpacity>;
          })}
          </View>
          <View style={{flexDirection:"row",borderBottomWidth:1,borderBottomColor:"#302d43",marginTop:4}}>
            <View style={{flex:1,alignItems:"center",paddingVertical:12,borderBottomWidth:3,borderBottomColor:C.pink}}><Text style={{color:C.white,fontSize:13,fontWeight:"800"}} translate>▦ Videos</Text></View>
          </View>
          {profileVideos.length>0?(
            <View style={styles.videoGrid}>
              {profileVideos.map(item=>(
                <TouchableOpacity key={item.id} style={styles.videoGridItem} onPress={()=>{if(item.videoUrl){addToWatchHistory(item);recordPostView(item);setPlayingPost(item);}else Alert.alert("Video unavailable","Yeh video abhi play nahi ho sakti.");}}>
                  <View style={styles.videoGridPlaceholder}>
                    {getVideoThumbnail(item)?<Image source={{uri:getVideoThumbnail(item)}} style={styles.videoGridThumbnail}/>:<View style={styles.videoGridNoThumbnail}/>}
                    <View style={styles.videoGridOverlay}><View style={styles.videoGridViewBadge}><Text style={styles.videoGridViewText}>▷ {Object.keys(item.viewsByUser||{}).length}</Text></View></View>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          ):(
            <View style={styles.emptyProfileVideos}><Text style={styles.emptyProfileTitle} translate>No public videos yet</Text><Text style={styles.emptyText} translate>Is user ki public videos yahan nazar aayengi.</Text></View>
          )}
        </ScrollView>
      );
    }

    return (
      <ScrollView removeClippedSubviews={false} style={styles.pageScroll} contentContainerStyle={styles.profilePageContent}>
        <View style={styles.profileCoverWrap}>
          {shownProfile.coverVideoUrl ? (
            <Video source={{uri:shownProfile.coverVideoUrl}} style={styles.profileCoverImage} resizeMode={ResizeMode.COVER} isLooping shouldPlay isMuted useNativeControls={false}/>
          ) : shownProfile.coverImage ? (
            <Image source={{uri:shownProfile.coverImage}} style={styles.profileCoverImage}/>
          ) : (
            <View style={styles.profileCoverPlaceholder}/>
          )}
          <View style={styles.profileCoverShade}/>
        </View>
        <View style={styles.profileTopBar}>
          <TouchableOpacity onPress={()=>{setSelectedProfileId(null);setSelectedProfileData(null);setPage("Home");}}><Text style={styles.profileTopIcon} translate>‹</Text></TouchableOpacity>
          <Text style={styles.profileTopUsername}>@{shownUsername}</Text>
          {!viewingOther&&<TouchableOpacity accessibilityRole="button" accessibilityLabel="Open Settings" style={styles.gearButton} onPress={()=>setPage("Settings")}><Text style={{fontSize:25,color:C.white}} translate>☰</Text></TouchableOpacity>}
        </View>

        <View style={styles.profileMain}>
          <View style={styles.profileAvatarBig}>
            {shownProfile.profileImage ? (
              <Image source={{uri:shownProfile.profileImage}} style={styles.profileAvatarImage}/>
            ) : (
              <Text style={{fontSize:42}} translate>👤</Text>
            )}
          </View>
          <Text style={styles.profileName} onLongPress={copyProfileUsername}>@{shownUsername}</Text>
          {shownProfile.location ? <Text style={styles.profileLocation}>📍 {shownProfile.location}</Text> : null}
          {(Array.isArray(shownProfile.profileLinks)?shownProfile.profileLinks:[]).filter(item=>item&&item.url).map((item,index)=>{
            const raw=String(item.url).trim(),lower=raw.toLowerCase();
            const kind=lower.includes("wa.me")||lower.includes("whatsapp.com")?"whatsapp":lower.includes("facebook.com")||lower.includes("fb.com")?"facebook":lower.includes("instagram.com")?"instagram":lower.includes("youtube.com")||lower.includes("youtu.be")?"youtube":lower.includes("tiktok.com")?"tiktok":lower.includes("x.com")||lower.includes("twitter.com")?"x":lower.includes("linkedin.com")?"linkedin":lower.includes("t.me")||lower.includes("telegram.me")?"telegram":"website";
            const icon=kind==="whatsapp"?"logo-whatsapp":kind==="facebook"?"logo-facebook":kind==="instagram"?"logo-instagram":kind==="youtube"?"logo-youtube":kind==="tiktok"?"musical-note":kind==="x"?"logo-twitter":kind==="linkedin"?"logo-linkedin":kind==="telegram"?"paper-plane":"globe-outline";
            const label=String(item.label||"").trim()||({whatsapp:"WhatsApp",facebook:"Facebook",instagram:"Instagram",youtube:"YouTube",tiktok:"TikTok",x:"X",linkedin:"LinkedIn",telegram:"Telegram",website:"Website"}[kind]);
            const target=raw.startsWith("http://")||raw.startsWith("https://")?raw:"https://"+raw;
            return <TouchableOpacity key={"social-link-"+index} onPress={()=>Linking.openURL(target).catch(()=>Alert.alert("Open link","Yeh link open nahi ho saka."))} style={{flexDirection:"row",alignItems:"center",gap:9,backgroundColor:C.card,borderWidth:1,borderColor:C.card2,borderRadius:11,padding:11,marginTop:7}}>
              <Ionicons name={icon} size={21} color={kind==="whatsapp"?"#25D366":kind==="facebook"?"#1877F2":kind==="instagram"?"#E1306C":C.gold}/>
              <View style={{flex:1}}><Text style={{color:C.white,fontWeight:"900",fontSize:12}}>{label}</Text><Text numberOfLines={1} style={{color:C.gray,fontSize:10,marginTop:2}}>{raw}</Text></View>
              <Ionicons name="open-outline" size={16} color={C.gray}/>
            </TouchableOpacity>;
          })}
          <Text style={styles.profileBio}>{shownProfile.bio||"Welcome to my Gen Video Live profile! 👑"}</Text>

          <View style={styles.statsRow}>
            <View style={styles.stat}><Text style={styles.statNumber}>{shownPosts.length}</Text><Text style={styles.statLabel} translate>Posts</Text></View>
            <View style={styles.statDivider}/>
            <TouchableOpacity style={styles.stat} onPress={()=>openConnections("Followers")}><Text style={styles.statNumber}>{viewingOther?selectedProfileFollowerCount:followerCount}</Text><Text style={styles.statLabel} translate>Followers</Text></TouchableOpacity>
            <View style={styles.statDivider}/>
            <TouchableOpacity style={styles.stat} onPress={()=>openConnections("Following")}><Text style={styles.statNumber}>{viewingOther?Number(shownProfile.followingCount||0):Object.keys(following).length}</Text><Text style={styles.statLabel} translate>Following</Text></TouchableOpacity>
            <View style={styles.statDivider}/>
            <View style={styles.stat}><Text style={styles.statNumber}>{shownPosts.reduce((total,post)=>total+(likeCounts[post.id]||0),0)}</Text><Text style={styles.statLabel} translate>Likes</Text></View>
          </View>
<View style={styles.profileButtons}>
            {viewingOther ? (
              <>
                <TouchableOpacity style={[styles.profileActionButton,styles.profileActionButtonRed]} onPress={()=>openDirectMessage(selectedProfileId,shownProfile)}><Text style={styles.profileActionText} translate>Message</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.profileActionButton,styles.profileActionButtonRed]} onPress={()=>toggleFollow({ownerId:selectedProfileId,creator:shownUsername})}><Text style={styles.profileActionText}>{following[selectedProfileId]?"Following":"Follow"}</Text></TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity style={[styles.profileActionButton,styles.profileActionButtonRed]} onPress={()=>{setEditUsername(username);setEditBio(bio);setEditLocation(location);setEditProfileImage(profileImage);setEditCoverImage(coverImage);setEditYoutubeLink(youtubeLink);setEditProfileLinks(Array.isArray(shownProfile.profileLinks)?shownProfile.profileLinks:[]);setPage("EditProfile");}}><Text style={styles.profileActionText} translate>Edit Profile</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.profileActionButton,styles.profileActionButtonRed]} onPress={()=>youtubeLink?Linking.openURL(youtubeLink.startsWith("http")?youtubeLink:`https://${youtubeLink}`).catch(()=>Alert.alert("YouTube","YouTube link open nahi hua.")):Alert.alert("YouTube","Edit Profile mein pehle apna YouTube channel link save karein.")}>
                  <Text style={styles.profileActionText} translate>▶ YouTube</Text>
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity style={[styles.profileActionButton,styles.profileActionButtonRed]} onPress={()=>{const link=getGenVideoShareUrl("profile",user?.id,shownUsername);if(!link)return Alert.alert("Share Profile","Permanent profile link available nahi.");Share.share({message:`Check out @${shownUsername} on Gen Video Live!\n${link}`,url:link});}}><Text style={styles.profileActionText} translate>Share Profile</Text></TouchableOpacity>
          </View>
        </View>

        
        {!viewingOther&&<View style={styles.profileTabBar}>
          {["Videos","Drafts","Reposted","Liked","Private"].map(tab=>(
            <TouchableOpacity
              key={tab}
              style={styles.profileTab}
              onPress={()=>setProfileTab(tab)}
            >
              <Text style={[styles.profileTabText,profileTab===tab&&styles.profileTabActive]}>
                {tab==="Videos"?"▦ Videos":tab==="Drafts"?"📝 Drafts":tab==="Reposted"?"🔁 Reposted":tab==="Liked"?"♡ Liked":"🔒 Private"}
              </Text>
              {profileTab===tab&&<View style={styles.profileTabUnderline}/>}
            </TouchableOpacity>
          ))}
        </View>}

        {profileTab==="Drafts" ? (drafts.length>0 ? <View style={{padding:14,gap:12}}>{drafts.map(draft=><View key={draft.id} style={{backgroundColor:C.card,borderRadius:14,padding:12,borderWidth:1,borderColor:C.border,flexDirection:"row",gap:12,alignItems:"center"}}><View style={{width:76,height:92,borderRadius:9,backgroundColor:"#080810",overflow:"hidden",alignItems:"center",justifyContent:"center"}}>{draft.video?.uri?<Video source={{uri:draft.video.uri}} style={{width:76,height:92}} resizeMode={ResizeMode.COVER} shouldPlay={false} isMuted/>:<Text style={{color:C.white,fontSize:25}}>🎬</Text>}</View><View style={{flex:1,gap:7}}><Text numberOfLines={2} style={{color:C.white,fontWeight:"900"}}>{draft.caption?.trim()||draft.video?.fileName||"Untitled draft"}</Text><Text style={{color:C.gray,fontSize:11}}>DRAFT · {new Date(draft.savedAt||Date.now()).toLocaleDateString()}</Text><TouchableOpacity onPress={()=>{setSelectedVideo(draft.video||null);setCaption(draft.caption||"");setPrivacy("Public");setCreatePhotos(draft.photos||[]);setPostCoverImage(draft.cover||null);setPostHashtags(draft.hashtags||"");setPostMention(draft.mention||"");setPostLocation(draft.postLocation||"");setPostLink(draft.link||"");setSelectedSound(draft.sound||"");setCreateStep("post");setPage("Create");}} style={{alignSelf:"flex-start",backgroundColor:C.pink,borderRadius:18,paddingHorizontal:14,paddingVertical:8}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>MAKE PUBLIC  →</Text></TouchableOpacity></View></View>)}</View> : <View style={styles.emptyProfileVideos}><Text style={{fontSize:42}}>📝</Text><Text style={styles.emptyProfileTitle}>No drafts yet</Text><Text style={styles.smallMuted}>Camera se Draft save karne par video yahan nazar aayegi.</Text></View>) : profileVideos.length>0?(
          <View style={styles.videoGrid}>
            {profileVideos.map(item=>(
              <TouchableOpacity
                key={item.id}
                style={styles.videoGridItem}
                onPress={()=>{
                  if(item.videoUrl) { addToWatchHistory(item); recordPostView(item); setPlayingPost(item); }
                  else Alert.alert("Sample Reel","Yeh demo video player se nahi chalegi.");
                }}
              >
                <View style={styles.videoGridPlaceholder}>
                  {getVideoThumbnail(item) ? (
                    <Image source={{uri:getVideoThumbnail(item)}} style={styles.videoGridThumbnail}/>
                  ) : (
                    <View style={styles.videoGridNoThumbnail}/>
                  )}
                  <View style={styles.videoGridOverlay}>
                    {item.ownerId===user?.id&&profileTab!=="Liked"&&profileTab!=="Reposted"&&(
                      <TouchableOpacity
                        style={styles.profileDeleteButton}
                        onPress={()=>confirmDeletePost(item)}
                        accessibilityRole="button"
                        accessibilityLabel="Delete your post"
                      >
                        <Text style={styles.profileDeleteText} translate>•••</Text>
                      </TouchableOpacity>
                    )}
                    <View style={styles.videoGridViewBadge}>
                      <Text style={styles.videoGridViewText}>▷ {Object.keys(item.viewsByUser||{}).length}</Text>
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        ):(
          <View style={styles.emptyProfileVideos}>
            <Text style={{fontSize:42}}>
              {profileTab==="Private"?"🔒":profileTab==="Liked"?"❤️":profileTab==="Reposted"?"🔁":"🎬"}
            </Text>
            <Text style={styles.emptyProfileTitle}>
              {profileTab==="Videos"?"No videos yet":profileTab==="Liked"?"No liked videos":profileTab==="Reposted"?"No reposts yet":"No private videos"}
            </Text>
            <Text style={styles.smallMuted}>
              {profileTab==="Liked"?"Videos you like will appear here.":profileTab==="Reposted"?"Videos you repost will appear here.":"Your uploaded videos will appear here."}
            </Text>
            {profileTab==="Videos"&&<Button title="＋ Create Video" onPress={()=>{setCreateStep("camera");setPage("Create");}}/>}
          </View>
        )}
      </ScrollView>
    );
  }

  function renderVideoPlayer() {
    if(!playingPost) return null;
    const reel=playingPost;
    return (
      <View style={styles.playerScreen}>
        <ReelCard
          reel={reel}
          height={SCREEN_HEIGHT-58}
          isActive={true}
          guestMode={guestMode}
          liked={!!liked[reel.id]}
          saved={!!saved[reel.id]}
          likeCount={likeCounts[reel.id]??Number(reel.likes||0)}
          following={!!(reel.ownerId&&following[reel.ownerId])}
          onLike={()=>toggleLike(reel.id)}
          onDoubleLike={()=>{if(!liked[reel.id]) toggleLike(reel.id);}}
          onSave={()=>toggleSave(reel.id)}
          onFollow={()=>toggleFollow(reel)}
          onComment={()=>openComments(reel)}
          onQuickReaction={(emoji)=>postQuickReaction(reel,emoji)}
          shareCount={shareCounts[reel.id]||0}
          repostCount={repostCounts[reel.id]||0}
          reposted={!!myReposts[reel.id]}
          onShare={()=>shareReel(reel)}
          onRepost={()=>toggleRepost(reel)}
          onSound={()=>openSound(reel)}
          isOwner={reel.ownerId===user?.id}
          onDelete={()=>confirmDeletePost(reel)}
        />
        <TouchableOpacity onPress={()=>setPlayingPost(null)} style={styles.playerBackOverlay}>
          <Text style={styles.playerBackOverlayText} translate>‹</Text>
        </TouchableOpacity>
        <View style={styles.playerViewsBar}>
          <Text style={styles.playerViewsText}>▷ {Object.keys(reel.viewsByUser||{}).length.toLocaleString()} views</Text>
          {reel.ownerId===user?.id&&(
            <TouchableOpacity style={styles.playerInsightsButton} onPress={()=>Alert.alert("Video insights", "Total views: "+Object.keys(reel.viewsByUser||{}).length)}>
              <Text style={styles.playerInsightsText} translate>▣ More insights</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  function renderEditProfile() {
    return (
      <KeyboardAvoidingView style={styles.pageScroll} behavior={Platform.OS==="ios"?"padding":undefined}>
        <ScrollView removeClippedSubviews={false} contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={()=>setPage("Profile")}><Text style={styles.backText} translate>‹ Back</Text></TouchableOpacity>
          <Text style={styles.pageTitle} translate>Edit Profile</Text>

          <Text style={styles.fieldLabel} translate>Cover Image</Text>
          <TouchableOpacity style={styles.editCoverPreview} onPress={chooseCoverImage}>
            {editCoverVideoUrl ? (
              <Video source={{uri:editCoverVideoUrl}} style={styles.editCoverImage} resizeMode={ResizeMode.COVER} isLooping shouldPlay isMuted useNativeControls={false}/>
            ) : editCoverImage ? (
              <Image source={{uri:editCoverImage}} style={styles.editCoverImage}/>
            ) : (
              <Text style={styles.imagePickerText} translate>＋ Choose Cover Image</Text>
            )}
          </TouchableOpacity>
          <Button title="Choose Cover Image (Gallery)" secondary onPress={chooseCoverImage}/>
          <Button title="Choose Cover Video (Gallery)" secondary onPress={chooseCoverVideo}/>
          <Button title="Use My Profile Video" secondary onPress={chooseCoverFromMyVideos}/>

          <Text style={styles.fieldLabel} translate>Profile Image</Text>
          <TouchableOpacity style={styles.editAvatarPreview} onPress={chooseProfileImage}>
            {editProfileImage ? (
              <Image source={{uri:editProfileImage}} style={styles.editAvatarImage}/>
            ) : (
              <Text style={{fontSize:38}} translate>👤</Text>
            )}
          </TouchableOpacity>
          <Button title="Change Profile Image" secondary onPress={chooseProfileImage}/>

          <Text style={styles.fieldLabel} translate>Username</Text>
          <Text style={{color:C.gray,fontSize:11,lineHeight:17,marginBottom:8}} translate>Username change karne ke baad dobara change karne ke liye 60 din intezar karna hoga. Profile photo, cover photo aur bio kabhi bhi update kar sakte hain.</Text>
          <TextInput style={styles.input} value={editUsername} onChangeText={setEditUsername} placeholder="Your username" placeholderTextColor={C.gray} autoCapitalize="none"/>

          <Text style={styles.fieldLabel} translate>Bio</Text>
          <TextInput style={[styles.input,{height:100,textAlignVertical:"top"}]} value={editBio} onChangeText={setEditBio} multiline placeholder="Your bio" placeholderTextColor={C.gray}/>

          <Text style={styles.fieldLabel} translate>Location</Text>
          <TextInput style={styles.input} value={editLocation} onChangeText={setEditLocation} placeholder="Your location" placeholderTextColor={C.gray}/>

          <Text style={styles.fieldLabel} translate>YouTube Channel Link</Text>
          <TextInput style={styles.input} value={editYoutubeLink} onChangeText={setEditYoutubeLink} placeholder="https://www.youtube.com/@YourChannel" placeholderTextColor={C.gray} autoCapitalize="none" autoCorrect={false} keyboardType="url"/>

          <Text style={[styles.fieldLabel,{marginTop:22}]}>Social & Website Links</Text>
          <Text style={{color:C.gray,fontSize:11,marginBottom:10}}>WhatsApp, Facebook, Instagram, TikTok ya kisi bhi website ke multiple links add karein.</Text>
          {editProfileLinks.map((item,index)=>(
            <View key={"profile-link-"+index} style={{backgroundColor:C.card,borderRadius:12,padding:10,marginBottom:10,borderWidth:1,borderColor:C.card2}}>
              <View style={{flexDirection:"row",alignItems:"center",marginBottom:8}}>
                <Text style={{color:C.gold,fontSize:12,fontWeight:"900",flex:1}}>LINK {index+1}</Text>
                <TouchableOpacity onPress={()=>setEditProfileLinks(old=>old.filter((_,i)=>i!==index))}><Text style={{color:"#ff718b",fontWeight:"900"}}>Remove ×</Text></TouchableOpacity>
              </View>
              <TextInput style={[styles.input,{marginBottom:8}]} value={item.label||""} onChangeText={value=>setEditProfileLinks(old=>old.map((entry,i)=>i===index?{...entry,label:value}:entry))} placeholder="Name (optional)" placeholderTextColor={C.gray}/>
              <TextInput style={styles.input} value={item.url||""} onChangeText={value=>setEditProfileLinks(old=>old.map((entry,i)=>i===index?{...entry,url:value}:entry))} placeholder="https://... or https://wa.me/..." placeholderTextColor={C.gray} autoCapitalize="none" autoCorrect={false} keyboardType="url"/>
            </View>
          ))}
          <TouchableOpacity disabled={editProfileLinks.length>=10} onPress={()=>setEditProfileLinks(old=>[...old,{label:"",url:""}])} style={{padding:14,borderRadius:12,borderWidth:1,borderColor:C.gold,alignItems:"center",marginBottom:18,opacity:editProfileLinks.length>=10?0.5:1}}>
            <Text style={{color:C.gold,fontWeight:"900"}}>＋ Add Another Link ({editProfileLinks.length}/10)</Text>
          </TouchableOpacity>

          <Button title={loading?"Saving...":"Save Profile"} onPress={saveProfile} disabled={loading}/>
          {loading&&<ActivityIndicator color={C.magenta} style={{marginTop:12}}/>}
          <Button title="Cancel" secondary onPress={()=>setPage("Profile")}/>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  function renderSound() {
    const soundReels=allReels.filter(reel=>soundSourcePostId ? (reel.id===soundSourcePostId||reel.soundSourcePostId===soundSourcePostId) : (reel.music||"Original Sound")===soundTitle);
    const filteredSoundReels=soundReels.filter(reel=>{
      const q=soundSearchText.trim().toLowerCase();
      return !q || (reel.caption||"").toLowerCase().includes(q) || (reel.creator||"").toLowerCase().includes(q);
    });
    const sourceReel=soundReels.find(reel=>reel.id===soundSourcePostId)||soundReels[0];
    const soundDuration=sourceReel?.duration ? Math.round(Number(sourceReel.duration))+"s" : "Original sound";
    const soundImage=soundAvatarUrl||sourceReel?.coverUrl||"";

    return (
      <View style={{flex:1,backgroundColor:"#fff"}}>
        <ScrollView removeClippedSubviews={false} style={{flex:1}} contentContainerStyle={{paddingBottom:18}}>
          <View style={{height:62,flexDirection:"row",alignItems:"center",paddingHorizontal:16,gap:12}}>
            <TouchableOpacity onPress={()=>setPage(soundReturnPage)} style={{width:34,height:42,justifyContent:"center"}}><Text style={{fontSize:34,color:"#111",lineHeight:38}} translate>‹</Text></TouchableOpacity>
            <View style={{flex:1,height:44,borderWidth:1.5,borderColor:"#999",borderRadius:13,flexDirection:"row",alignItems:"center",paddingHorizontal:12,gap:8}}>
              <Text style={{fontSize:22,color:"#555"}} translate>⌕</Text>
              <TextInput value={soundSearchText} onChangeText={setSoundSearchText} placeholder={soundTitle} placeholderTextColor="#888" style={{flex:1,color:"#111",fontSize:15,padding:0}}/>
            </View>
            <TouchableOpacity onPress={()=>Share.share({message:`${soundTitle} by @${soundCreator} on Gen Video Live`})} style={{width:34,alignItems:"center"}}><Text style={{fontSize:27,color:"#111"}} translate>↗</Text></TouchableOpacity>
          </View>

          <View style={{paddingHorizontal:22,paddingTop:20,paddingBottom:14}}>
            <View style={{flexDirection:"row",alignItems:"center",gap:18}}>
              <View style={{width:116,height:116,borderRadius:58,borderWidth:5,borderColor:"#12c9df",padding:4,backgroundColor:"#fff"}}>
                <View style={{flex:1,borderRadius:50,borderWidth:4,borderColor:"#19d5a6",overflow:"hidden",backgroundColor:"#292033",alignItems:"center",justifyContent:"center"}}>
                  {soundImage?<Image source={{uri:soundImage}} style={{width:"100%",height:"100%"}}/>:<Text style={{fontSize:38}} translate>🎵</Text>}
                </View>
              </View>
              <View style={{flex:1}}>
                <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
                  <Text style={{color:"#111",fontSize:22,fontWeight:"900",lineHeight:28,flex:1}} numberOfLines={3}>{soundTitle}</Text>
                  {sourceReel&&(sourceReel.ownerId===user?.id||sourceReel.userId===user?.id)?<TouchableOpacity onPress={()=>{setRenameSoundText(soundTitle);setRenameSoundOpen(v=>!v);}} style={{width:36,height:36,borderRadius:18,backgroundColor:"#f0f0f0",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:19,color:"#111"}} translate>✎</Text></TouchableOpacity>:null}
                </View>
                <Text style={{color:"#888",fontSize:16,marginTop:7}}>{soundCreator}</Text>
              </View>
            </View>
            {renameSoundOpen?<View style={{marginTop:14,padding:12,borderRadius:12,backgroundColor:"#f3f3f3",gap:9}}>
              <Text style={{color:"#111",fontSize:14,fontWeight:"800"}} translate>Sound ka naya naam</Text>
              <TextInput value={renameSoundText} onChangeText={setRenameSoundText} placeholder="Sound name" placeholderTextColor="#888" maxLength={60} style={{height:46,borderRadius:10,borderWidth:1,borderColor:"#bbb",paddingHorizontal:12,color:"#111",backgroundColor:"#fff"}}/>
              <View style={{flexDirection:"row",gap:8}}>
                <TouchableOpacity onPress={()=>setRenameSoundOpen(false)} style={{flex:1,height:42,borderRadius:10,backgroundColor:"#ddd",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#111",fontWeight:"800"}} translate>Cancel</Text></TouchableOpacity>
                <TouchableOpacity disabled={renamingSound||!renameSoundText.trim()} onPress={async()=>{
                  const nextName=renameSoundText.trim();
                  if(!nextName)return;
                  setRenamingSound(true);
                  try {
                    const sourceId=sourceReel?.id||soundSourcePostId;
                    if(sourceId&&user?.token) {
                      const response=await fetch(DATABASE_URL+"/posts/"+sourceId+".json?auth="+encodeURIComponent(user.token),{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({music:nextName})});
                      if(!response.ok)throw new Error("Sound ka naam save nahi ho saka.");
                      setPosts(old=>old.map(post=>post.id===sourceId?{...post,music:nextName}:post));
                    }
                    setSoundTitle(nextName);
                    setRenameSoundOpen(false);
                    Alert.alert("Saved","Sound ka naya naam save ho gaya.");
                  } catch(error){Alert.alert("Save Error",error.message||"Sound name save nahi hua.");}
                  finally{setRenamingSound(false);}
                }} style={{flex:1,height:42,borderRadius:10,backgroundColor:"#ff2458",alignItems:"center",justifyContent:"center",opacity:renamingSound||!renameSoundText.trim()?0.55:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{renamingSound?"Saving...":"Save Name"}</Text></TouchableOpacity>
              </View>
            </View>:null}
            <View style={{flexDirection:"row",alignItems:"center",marginTop:28,gap:9}}>
              <Text style={{color:"#111",fontSize:16}}>▶ {soundDuration}</Text>
              <View style={{height:24,width:1,backgroundColor:"#ccc"}}/>
              <Text style={{color:"#111",fontSize:15,flex:1}} numberOfLines={1}>Original sound by: <Text style={{fontWeight:"800"}}>{soundCreator}</Text></Text>
              <Text style={{color:"#888",fontSize:13}}>{soundReels.length} posts</Text>
            </View>
            <View style={{flexDirection:"row",gap:10,marginTop:23}}>
              <TouchableOpacity onPress={()=>Alert.alert("Jam Sound","Jam Sound feature abhi available nahi hai.")} style={{flex:1,height:52,borderRadius:28,backgroundColor:"#f0f0f0",alignItems:"center",justifyContent:"center",flexDirection:"row",gap:7}}>
                <Text style={{fontSize:21,color:"#111"}} translate>♫</Text><Text style={{fontSize:15,fontWeight:"800",color:"#111"}} translate>Jam Sound</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={()=>setSoundSaved(v=>!v)} style={{flex:1,height:52,borderRadius:28,backgroundColor:"#f0f0f0",alignItems:"center",justifyContent:"center",flexDirection:"row",gap:7}}>
                <Text style={{fontSize:21,color:"#111"}}>{soundSaved?"♥":"♧"}</Text><Text style={{fontSize:15,fontWeight:"800",color:"#111"}}>{soundSaved?"Saved":"Save"}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={{height:1,backgroundColor:"#eee",marginTop:4}}/>
          <View style={{paddingHorizontal:12,paddingTop:16}}>
            <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:3,paddingBottom:12}}>
              <Text style={{fontSize:18,fontWeight:"900",color:"#111"}} translate>Videos using this sound</Text>
              <Text style={{fontSize:12,color:"#888"}}>{filteredSoundReels.length} videos</Text>
            </View>
            {filteredSoundReels.length>0?<View style={{flexDirection:"row",flexWrap:"wrap",gap:2}}>
              {filteredSoundReels.map(reel=>(
                <TouchableOpacity key={reel.id} onPress={()=>{addToWatchHistory(reel);recordPostView(reel);setPlayingPost(reel);setPage("Home");setFeedTab("For You");}} style={{width:"32.9%",aspectRatio:0.72,backgroundColor:"#ddd",overflow:"hidden"}}>
                  {getVideoThumbnail(reel)?<Image source={{uri:getVideoThumbnail(reel)}} style={{width:"100%",height:"100%"}} resizeMode="cover"/>:<View style={{flex:1,alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:30}} translate>🎬</Text></View>}
                  {reel.id===soundSourcePostId?<View style={{position:"absolute",top:7,left:6,backgroundColor:"#ff315f",paddingHorizontal:7,paddingVertical:3,borderRadius:5}}><Text style={{color:"#fff",fontSize:10,fontWeight:"900"}} translate>Original</Text></View>:null}
                  <View style={{position:"absolute",left:6,bottom:7,flexDirection:"row",alignItems:"center",gap:4}}><Text style={{color:"#fff",fontSize:12,fontWeight:"900",textShadowColor:"#000",textShadowRadius:4}}>▶ {reel.views||0}</Text></View>
                </TouchableOpacity>
              ))}
            </View>:<Text style={{color:"#777",textAlign:"center",paddingVertical:35}} translate>Is sound ke saath videos yahan show hongi.</Text>}
          </View>
        </ScrollView>
        <View style={{height:Platform.OS==="android"?104:84,backgroundColor:"#fff",borderTopWidth:1,borderTopColor:"#eee",paddingHorizontal:16,paddingTop:10,paddingBottom:Platform.OS==="android"?30:8,flexDirection:"row",gap:10}}>
          <TouchableOpacity onPress={()=>setSoundSaved(v=>!v)} style={{flex:1,borderRadius:28,backgroundColor:"#f1f1f1",alignItems:"center",justifyContent:"center",flexDirection:"row",gap:7}}>
            <Text style={{fontSize:19,color:"#111"}} translate>♫</Text><Text style={{fontSize:16,fontWeight:"900",color:"#111"}} translate>Jam Sound</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={()=>{setSelectedSound(soundTitle);setSelectedSoundVolume(100);setOriginalVideoVolume(0);setSelectedVideo(null);setSelectedCreateMedia([]);setPage("Create");setCreateStep("camera");}} style={{flex:1,borderRadius:28,backgroundColor:"#ff2458",alignItems:"center",justifyContent:"center",flexDirection:"row",gap:7}}>
            <Text style={{fontSize:19,color:"#fff"}} translate>▣</Text><Text style={{fontSize:16,fontWeight:"900",color:"#fff"}} translate>Use sound</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  async function saveDataStoragePrefs(next) {
    try { await AsyncStorage.setItem("genVideoLive.dataStorage.v1",JSON.stringify(next)); }
    catch(e) { Alert.alert("Settings","Preference save nahi ho saki."); }
  }

  async function measureCacheBytes(uri) {
    if(!uri)return 0;
    let total=0;
    try{
      const names=await FileSystem.readDirectoryAsync(uri);
      for(const name of names){
        const child=uri+name;
        const info=await FileSystem.getInfoAsync(child);
        if(info.isDirectory) total+=await measureCacheBytes(child);
        else total+=Number(info.size||0);
      }
    }catch(e){}
    return total;
  }

  async function clearAppCache() {
    if(!FileSystem.cacheDirectory)return;
    Alert.alert("Clear cache","Temporary cached files clear ho jayengi. Aapke uploaded posts aur account delete nahi honge.",[
      {text:"Cancel",style:"cancel"},
      {text:"Clear",style:"destructive",onPress:async()=>{
        setCacheClearing(true);
        try{
          const root=FileSystem.cacheDirectory;
          const names=await FileSystem.readDirectoryAsync(root);
          for(const name of names){try{await FileSystem.deleteAsync(root+name,{idempotent:true});}catch(e){}}
          setCacheBytes(0);
          Alert.alert("Cache cleared","Temporary cache clear ho gayi.");
        }catch(e){Alert.alert("Cache","Cache clear nahi ho saki.");}
        finally{setCacheClearing(false);}
      }}
    ]);
  }

  function renderDataStorage() {
    const bytes=cacheBytes<1024*1024?(cacheBytes/1024).toFixed(0)+" KB":(cacheBytes/(1024*1024)).toFixed(1)+" MB";
    const toggle=(value,onPress)=> <TouchableOpacity onPress={onPress} style={[styles.storageSwitch,{backgroundColor:value?C.green:"#555"}]}><View style={[styles.storageSwitchKnob,{alignSelf:value?"flex-end":"flex-start"}]}/></TouchableOpacity>;
    return (
      <ScrollView removeClippedSubviews={false} style={styles.pageScroll} contentContainerStyle={styles.pageContent}>
        <TouchableOpacity onPress={()=>setPage("Settings")}><Text style={styles.backText} translate>‹ Back to Settings</Text></TouchableOpacity>
        <Text style={styles.pageTitle} translate>Data & Storage</Text>
        <Text style={styles.pageSubtitle} translate>Video playback aur temporary storage control karein</Text>
        <View style={styles.storageCard}>
          <Text style={styles.storageSectionTitle} translate>📶 Data usage</Text>
          <View style={styles.storageOption}>
            <View style={{flex:1,paddingRight:12}}>
              <Text style={styles.storageOptionTitle} translate>Data Saver</Text>
              <Text style={styles.storageOptionHint} translate>On karne par videos automatic play nahi hongi</Text>
            </View>
            {toggle(dataSaver,()=>{const next=!dataSaver;setDataSaver(next);saveDataStoragePrefs({dataSaver:next,autoPlayVideos});})}
          </View>
          <View style={styles.storageOption}>
            <View style={{flex:1,paddingRight:12}}>
              <Text style={styles.storageOptionTitle} translate>Auto-play videos</Text>
              <Text style={styles.storageOptionHint} translate>Feed mein video khud chalne dein</Text>
            </View>
            {toggle(autoPlayVideos,()=>{const next=!autoPlayVideos;setAutoPlayVideos(next);saveDataStoragePrefs({dataSaver,autoPlayVideos:next});})}
          </View>
        </View>
        <View style={styles.storageCard}>
          <Text style={styles.storageSectionTitle} translate>🗂 Storage</Text>
          <View style={styles.storageOption}>
            <View style={{flex:1}}>
              <Text style={styles.storageOptionTitle} translate>Temporary cache</Text>
              <Text style={styles.storageOptionHint} translate>App ke temporary files ka istemal</Text>            </View>
            <Text style={styles.storageBytes}>{bytes}</Text>
          </View>
          <TouchableOpacity style={styles.clearCacheButton} onPress={clearAppCache} disabled={cacheClearing}>
            {cacheClearing?<ActivityIndicator color="#fff"/>:<Text style={styles.clearCacheText} translate>Clear cache</Text>}
          </TouchableOpacity>
          <Text style={styles.storageFootnote} translate>Clear cache se account, uploaded videos, likes ya messages delete nahi honge.</Text>
        </View>
      </ScrollView>
    );
  }

  async function openPrivacySecurity() {
    setPage("PrivacySecurity");
    if(!user?.token)return;
    try {
      const response=await fetch(`${DATABASE_URL}/users/${encodeURIComponent(user.id)}/privacySettings.json?auth=${encodeURIComponent(user.token)}`);
      const data=await response.json();
      if(response.ok&&data&&typeof data==="object")setPrivacySettings(old=>({...old,...data}));
    } catch(error) { console.log("PRIVACY SETTINGS LOAD ERROR:",error.message); }
  }

  async function savePrivacyChoice(key,value) {
    const next={...privacySettings,[key]:value};
    setPrivacySettings(next);
    if(!user?.token)return;
    setPrivacySaving(true);
    try {
      const response=await fetch(`${DATABASE_URL}/users/${encodeURIComponent(user.id)}/privacySettings.json?auth=${encodeURIComponent(user.token)}`,{
        method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(next)
      });
      if(!response.ok)throw new Error("Privacy setting save nahi hui.");
    } catch(error) { Alert.alert("Privacy & Security",error.message||"Setting save nahi hui."); }
    finally { setPrivacySaving(false); }
  }

  async function changeAccountPassword() {
    if(!currentPassword||!newPassword||!confirmNewPassword)return Alert.alert("Password","Tamam password fields fill karein.");
    if(newPassword.length<6)return Alert.alert("Password","Naya password kam az kam 6 characters ka hona chahiye.");
    if(newPassword!==confirmNewPassword)return Alert.alert("Password","New password aur confirm password match nahi karte.");
    if(!user?.token)return;
    setPasswordChanging(true);
    try {
      const signInResponse=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({email:user.email,password:currentPassword,returnSecureToken:true})
      });
      const signInData=await signInResponse.json();
      if(!signInResponse.ok)throw new Error(signInData.error?.message||"Current password sahi nahi hai.");
      const response=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:update?key=${API_KEY}`,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({idToken:signInData.idToken,password:newPassword,returnSecureToken:true})
      });
      const data=await response.json();
      if(!response.ok)throw new Error(data.error?.message||"Password change nahi hua.");
      const updatedUser={...user,token:data.idToken||signInData.idToken,refreshToken:data.refreshToken||signInData.refreshToken||user.refreshToken};
      setUser(updatedUser);
      await AsyncStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify(updatedUser));
      setCurrentPassword("");setNewPassword("");setConfirmNewPassword("");
      setPage("PrivacySecurity");
      Alert.alert("Password Changed","Aapka password successfully change ho gaya.");
    } catch(error) { Alert.alert("Password Error",error.message||"Password change nahi hua."); }
    finally { setPasswordChanging(false); }
  }

  function renderPrivacySecurity() {
    const groups=[
      {key:"messages",title:"Who can message me?",options:["Everyone","Only Me","Friends","Publicly"]},
      {key:"comments",title:"Who can comment?",options:["Everyone","Only Friends","Followers"]},
      {key:"tagMe",title:"Who can tag me?",options:["Everyone","Friends","Followers"]}
    ];
    return (
      <ScrollView removeClippedSubviews={false} style={styles.pageScroll} contentContainerStyle={[styles.pageContent,{paddingBottom:100}]}>
        <TouchableOpacity onPress={()=>setPage("Settings")}><Text style={styles.backText} translate>‹ Back to Settings</Text></TouchableOpacity>
        <Text style={styles.pageTitle}>Privacy & Security</Text>
        {groups.map(group=>(
          <View key={group.key} style={{backgroundColor:C.card,borderRadius:14,padding:14,marginBottom:13,borderWidth:1,borderColor:C.card2}}>
            <Text style={{color:C.white,fontSize:15,fontWeight:"900",marginBottom:12}}>{group.title}</Text>
            <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
              {group.options.map(option=>(
                <TouchableOpacity key={option} onPress={()=>savePrivacyChoice(group.key,option)} style={{paddingHorizontal:12,paddingVertical:9,borderRadius:20,backgroundColor:privacySettings[group.key]===option?C.magenta:C.card2,borderWidth:1,borderColor:privacySettings[group.key]===option?C.magenta:"#484257"}}>
                  <Text style={{color:C.white,fontSize:12,fontWeight:"800"}}>{option}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}
        <View style={{backgroundColor:C.card,borderRadius:14,padding:14,marginBottom:13,borderWidth:1,borderColor:C.card2,flexDirection:"row",alignItems:"center"}}>
          <View style={{flex:1}}>
            <Text style={{color:C.white,fontSize:15,fontWeight:"900"}}>Active Status</Text>
            <Text style={{color:C.gray,fontSize:12,marginTop:4}}>Show when you are active</Text>
          </View>
          <TouchableOpacity onPress={()=>savePrivacyChoice("activeStatus",!privacySettings.activeStatus)} style={{width:54,height:30,borderRadius:18,padding:3,justifyContent:"center",backgroundColor:privacySettings.activeStatus?C.green:"#555"}}>
            <View style={{width:24,height:24,borderRadius:12,backgroundColor:"#fff",alignSelf:privacySettings.activeStatus?"flex-end":"flex-start"}}/>
          </TouchableOpacity>
          <Text style={{color:C.white,marginLeft:9,fontWeight:"800"}}>{privacySettings.activeStatus?"ON":"OFF"}</Text>
        </View>
        <TouchableOpacity onPress={()=>setPage("PasswordChange")} style={{backgroundColor:C.card,borderRadius:14,padding:16,borderWidth:1,borderColor:C.card2,flexDirection:"row",alignItems:"center"}}>
          <Text style={{fontSize:20,marginRight:12}}>🔑</Text><Text style={{color:C.white,fontSize:15,fontWeight:"900",flex:1}}>Change Password</Text><Text style={{color:C.gray,fontSize:22}}>›</Text>
        </TouchableOpacity>
        {privacySaving&&<Text style={{color:C.gray,fontSize:11,marginTop:10}}>Saving privacy settings…</Text>}
      </ScrollView>
    );
  }

  function renderPasswordChange() {
    const fieldStyle={backgroundColor:C.card,borderWidth:1,borderColor:C.card2,borderRadius:12,padding:14,color:C.white,marginBottom:12,fontSize:14};
    return (
      <ScrollView removeClippedSubviews={false} style={styles.pageScroll} contentContainerStyle={[styles.pageContent,{paddingBottom:100}]}>
        <TouchableOpacity onPress={()=>setPage("PrivacySecurity")}><Text style={styles.backText} translate>‹ Back to Privacy & Security</Text></TouchableOpacity>
        <Text style={styles.pageTitle}>Change Password</Text>
        <TextInput style={fieldStyle} value={currentPassword} onChangeText={setCurrentPassword} placeholder="Current password" placeholderTextColor={C.gray} secureTextEntry autoCapitalize="none"/>
        <TextInput style={fieldStyle} value={newPassword} onChangeText={setNewPassword} placeholder="New password (minimum 6 characters)" placeholderTextColor={C.gray} secureTextEntry autoCapitalize="none"/>
        <TextInput style={fieldStyle} value={confirmNewPassword} onChangeText={setConfirmNewPassword} placeholder="Confirm new password" placeholderTextColor={C.gray} secureTextEntry autoCapitalize="none"/>
        <TouchableOpacity disabled={passwordChanging} onPress={changeAccountPassword} style={{backgroundColor:C.magenta,padding:15,borderRadius:12,alignItems:"center",marginTop:6,opacity:passwordChanging?0.6:1}}>
          {passwordChanging?<ActivityIndicator color="#fff"/>:<RNText style={{color:"#fff",fontWeight:"900"}}>Update Password</RNText>}
        </TouchableOpacity>
      </ScrollView>
    );
  }

  async function loadAdminSupportInbox() {
    if(!user?.token){setAdminSupportError("Admin session expire ho gaya. Dobara login karein.");return;}
    setAdminSupportLoading(true);setAdminSupportError("");
    try {
      const response=await fetch(`${HELP_CHAT_API_URL}/admin/support/threads`,{method:"GET",headers:{"Authorization":`Bearer ${user.token}`,"Accept":"application/json"}});
      const raw=await response.text();let data={};
      try{data=raw?JSON.parse(raw):{};}catch{throw new Error("Server ka response samajh nahi aaya.");}
      if(!response.ok) throw new Error(data?.error||"Support Inbox load nahi hua.");
      setAdminSupportThreads(Array.isArray(data.items)?data.items:[]);
    } catch(error){setAdminSupportError(error?.message||"Support Inbox load nahi hua.");}
    finally{setAdminSupportLoading(false);}
  }

  async function sendAdminSupportReply(uid) {
    const message=String(adminSupportReplies[uid]||"").trim();
    if(!message||adminSupportSending[uid])return;
    setAdminSupportSending(previous=>({...previous,[uid]:true}));
    try {
      const response=await fetch(`${HELP_CHAT_API_URL}/admin/support/reply`,{method:"POST",headers:{"Authorization":`Bearer ${user.token}`,"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({uid,message})});
      const raw=await response.text();let data={};
      try{data=raw?JSON.parse(raw):{};}catch{throw new Error("Server ka response samajh nahi aaya.");}
      if(!response.ok||!data.ok)throw new Error(data?.error||"Reply send nahi hua.");
      setAdminSupportReplies(previous=>({...previous,[uid]:""}));
      await loadAdminSupportInbox();
      RNAlert.alert("Reply sent","Aapka jawab user ko bhej diya gaya hai.");
    } catch(error){RNAlert.alert("Support Inbox",error?.message||"Reply send nahi hua.");}
    finally{setAdminSupportSending(previous=>({...previous,[uid]:false}));}
  }

  function renderAdminPanel() {
    return <View style={{flex:1,backgroundColor:C.bg}}>
      <View style={{height:58,paddingHorizontal:15,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.card2}}>
        <TouchableOpacity onPress={()=>setPage("Settings")}><Text style={{color:C.magenta,fontSize:29,marginRight:14}}>‹</Text></TouchableOpacity>
        <Text style={{color:C.white,fontSize:18,fontWeight:"900",flex:1}}>Admin Panel</Text>
        <TouchableOpacity onPress={()=>{setMusicLibraryReturnPage("AdminPanel");setPage("MusicLibrary");}} style={{paddingHorizontal:10,paddingVertical:8,marginRight:4,backgroundColor:C.pink,borderRadius:10}}><Text style={{color:C.white,fontWeight:"900",fontSize:11}}>＋ MP3 UPLOAD</Text></TouchableOpacity>
        <TouchableOpacity onPress={()=>setAdminPanelReload(value=>value+1)} style={{padding:8}}><Text style={{color:C.magenta,fontWeight:"800"}}>Refresh</Text></TouchableOpacity>
      </View>
      <WebView
        key={adminPanelReload}
        source={{uri:"https://gen-video-live-moderation.sijawalk333.workers.dev/admin"}}
        style={{flex:1,backgroundColor:C.bg}}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        startInLoadingState
        renderLoading={()=> <View style={{flex:1,backgroundColor:C.bg,alignItems:"center",justifyContent:"center"}}><ActivityIndicator color={C.magenta} size="large"/><Text style={{color:C.gray,marginTop:10}}>Admin Panel load ho raha hai...</Text></View>}
        onError={()=>RNAlert.alert("Admin Panel","Admin Panel load nahi hua. Internet check karke Refresh dabayein.")}
      />
    </View>;
  }

  function renderAdminSupportInbox() {
    return <View style={{flex:1,backgroundColor:C.bg}}>
      <View style={{height:58,paddingHorizontal:15,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.card2}}>
        <TouchableOpacity onPress={()=>setPage("Settings")}><Text style={{color:C.magenta,fontSize:29,marginRight:14}}>‹</Text></TouchableOpacity>
        <Text style={{color:C.white,fontSize:18,fontWeight:"900",flex:1}}>Support Inbox</Text>
        <TouchableOpacity onPress={()=>setPage("AdminAICalls")} style={{paddingHorizontal:10,paddingVertical:8,backgroundColor:C.pink,borderRadius:9}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>AI CALLS</Text></TouchableOpacity>
        <TouchableOpacity onPress={loadAdminSupportInbox} style={{padding:8}}><Text style={{color:C.magenta,fontWeight:"800"}}>Refresh</Text></TouchableOpacity>
      </View>
      {adminSupportError? <TouchableOpacity onPress={loadAdminSupportInbox} style={{margin:12,padding:12,backgroundColor:C.card,borderRadius:10}}><Text style={{color:"#ff8a8a"}}>{adminSupportError}</Text><Text style={{color:C.magenta,marginTop:6}}>Dobara try karein</Text></TouchableOpacity>:null}
      {adminSupportLoading&&adminSupportThreads.length===0?<ActivityIndicator color={C.magenta} size="large" style={{marginTop:35}}/>:
      <ScrollView removeClippedSubviews={false} style={{flex:1}} contentContainerStyle={{padding:12,paddingBottom:30}}>
        {!adminSupportLoading&&adminSupportThreads.length===0&&!adminSupportError?<Text style={{color:C.gray,textAlign:"center",marginTop:40}}>Abhi koi Support message nahi hai.</Text>:null}
        {adminSupportThreads.map(thread=><View key={thread.uid} style={{backgroundColor:C.card,borderRadius:14,padding:12,marginBottom:12}}>
          <Text style={{color:C.gold,fontSize:14,fontWeight:"900"}}>{thread.username||"User"}</Text>
          <Text style={{color:C.gray,fontSize:10,marginTop:3}}>User ID: {thread.uid}</Text>
          {!!thread.ticket&&<View style={{backgroundColor:C.card2,padding:9,borderRadius:9,marginTop:8}}><Text style={{color:C.gold,fontWeight:"900",fontSize:12}}>Ticket {thread.ticket.ticketNumber||""}</Text><Text style={{color:C.gray,fontSize:11,marginTop:3}}>Status: {thread.ticket.status||"Pending"} • {thread.ticket.expectedResponse||"1–2 days"}</Text><Text style={{color:C.gray,fontSize:11,marginTop:3}}>{thread.ticket.subject||""}</Text></View>}
          {(thread.messages||[]).map(message=><View key={message.id} style={{alignSelf:message.senderType==="user"?"flex-start":"flex-end",maxWidth:"94%",backgroundColor:message.senderType==="user"?"#303047":"#472044",padding:10,borderRadius:10,marginTop:8}}>
            <Text style={{color:C.white,fontSize:13,lineHeight:19}}>{message.text||message.message||""}</Text>
            <Text style={{color:"#aaa",fontSize:9,marginTop:4}}>{message.createdAt?new Date(message.createdAt).toLocaleString():""}</Text>
          </View>)}
          <TextInput value={adminSupportReplies[thread.uid]||""} onChangeText={value=>setAdminSupportReplies(previous=>({...previous,[thread.uid]:value}))} placeholder="User ko jawab likhein..." placeholderTextColor={C.gray} multiline maxLength={2000} style={{marginTop:12,minHeight:44,maxHeight:100,backgroundColor:C.card2,borderRadius:10,padding:11,color:C.white}}/>
          <TouchableOpacity disabled={!String(adminSupportReplies[thread.uid]||"").trim()||!!adminSupportSending[thread.uid]} onPress={()=>sendAdminSupportReply(thread.uid)} style={{marginTop:8,backgroundColor:C.pink,padding:12,borderRadius:10,alignItems:"center",opacity:!String(adminSupportReplies[thread.uid]||"").trim()||adminSupportSending[thread.uid]?0.5:1}}>
            {adminSupportSending[thread.uid]?<ActivityIndicator color="#fff"/>:<Text style={{color:"#fff",fontWeight:"900"}}>Send Reply</Text>}
          </TouchableOpacity>
        </View>)}
      </ScrollView>}
    </View>;
  }

  function renderWatchHistory() {
    return (
      <View style={{flex:1,backgroundColor:APPEARANCE_THEMES[appearanceTheme]?.bg||C.bg}}>
        <View style={{height:60,paddingHorizontal:15,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.card2}}>
          <TouchableOpacity onPress={()=>setPage("Settings")} style={{paddingRight:14,paddingVertical:8}}>
            <Text style={{color:C.magenta,fontSize:29}}>‹</Text>
          </TouchableOpacity>
          <Text style={{color:C.white,fontSize:19,fontWeight:"900",flex:1}}>Watch History</Text>
          <TouchableOpacity onPress={()=>RNAlert.alert("Watch History","History options",[
            {text:"Clear All History",style:"destructive",onPress:confirmClearWatchHistory},
            {text:"Cancel",style:"cancel"}
          ])} style={{width:42,height:44,alignItems:"center",justifyContent:"center"}}>
            <Ionicons name="ellipsis-vertical" size={23} color={C.white}/>
          </TouchableOpacity>
        </View>
        {!watchHistoryLoaded ? (
          <View style={{flex:1,alignItems:"center",justifyContent:"center"}}>
            <ActivityIndicator color={C.magenta}/>
            <Text style={{color:C.gray,marginTop:10}}>Loading History...</Text>
          </View>
        ) : watchHistory.length===0 ? (
          <View style={{flex:1,alignItems:"center",justifyContent:"center",padding:28}}>
            <Ionicons name="time-outline" size={58} color={C.magenta}/>
            <Text style={{color:C.white,fontSize:17,fontWeight:"900",marginTop:14}}>No Watch History Yet</Text>
            <Text style={{color:C.gray,fontSize:12,textAlign:"center",marginTop:7,lineHeight:18}}>Aap jo videos dekhenge, woh yahan nazar aayengi.</Text>
          </View>
        ) : (
          <ScrollView removeClippedSubviews={false} contentContainerStyle={{paddingHorizontal:9,paddingTop:8,paddingBottom:35}}>
            <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"flex-start",gap:3}}>
              {watchHistory.map(item=>{
                const tileWidth=(Dimensions.get("window").width-24)/3;
                const thumbnail=getVideoThumbnail(item);
                return <TouchableOpacity key={item.id} activeOpacity={0.86} onPress={()=>{addToWatchHistory(item);recordPostView(item);setPlayingPost(item);setPage("Home");}} style={{width:tileWidth,aspectRatio:0.68,backgroundColor:C.card,borderRadius:5,overflow:"hidden"}}>
                  {thumbnail?<Image source={{uri:thumbnail}} style={{width:"100%",height:"100%"}} resizeMode="cover"/>:<View style={{flex:1,alignItems:"center",justifyContent:"center"}}><Ionicons name="play-circle" size={36} color={C.magenta}/></View>}
                  <View style={{position:"absolute",left:5,right:5,bottom:5}}>
                    <Text numberOfLines={2} style={{color:"#fff",fontSize:10,fontWeight:"800",textShadowColor:"#000",textShadowRadius:4}}>@{item.creator||"Creator"}</Text>
                    <Text numberOfLines={1} style={{color:"#fff",fontSize:9,textShadowColor:"#000",textShadowRadius:4}}>{item.caption||"Video"}</Text>
                  </View>
                  <View style={{position:"absolute",top:5,right:5,backgroundColor:"#0009",borderRadius:12,padding:4}}><Ionicons name="play" size={12} color="#fff"/></View>
                </TouchableOpacity>;
              })}
            </View>
          </ScrollView>
        )}
      </View>
    );
  }

  function renderSettings() {
    return (
      <ScrollView removeClippedSubviews={false} style={[styles.pageScroll,{backgroundColor:APPEARANCE_THEMES[appearanceTheme]?.bg||C.bg}]} contentContainerStyle={[styles.pageContent,{paddingBottom:90}]}>
        <TouchableOpacity onPress={()=>setPage("Profile")}><Text style={styles.backText} translate>‹ Back to Profile</Text></TouchableOpacity>
        <Text style={styles.pageTitle} translate>Settings</Text>

        <View style={styles.accountCard}>
          <TouchableOpacity style={styles.settingsAvatar} onPress={()=>{setSelectedProfileId(null);setSelectedProfileData(null);setPage("Profile");loadMyProfile();loadPosts();loadLikeSave();}}>
            {profileImage?<Image source={{uri:profileImage}} style={{width:"100%",height:"100%",borderRadius:30}}/>:<Text style={{fontSize:28}} translate>👤</Text>}
          </TouchableOpacity>
          <View style={{flex:1}}>
            <TouchableOpacity onPress={()=>{setSelectedProfileId(null);setSelectedProfileData(null);setPage("Profile");loadMyProfile();loadPosts();loadLikeSave();}}>
              <Text style={styles.accountName}>{username}</Text>
            </TouchableOpacity>
            <Text style={styles.accountEmail}>{user?.email}</Text>
          </View>
        </View>

        {[
          ["💰","My Wallet"],
          ["🧬","DNA"],
          ["🔐","Privacy & Security"],
          ["🚫","Blocked Users"],
          ["🌙","Appearance / Dark Mode"],
          ["🌐","App Language"],
          ["📦","Data & Storage"],
          ["🕘","Watch History"],
          ["❓","Help & Support"],
          ...(String(user?.id||"")==="GZ4WxlpK8cdlKKOFAHZ1pbMi9Wn1"?[["🛡️","Admin Panel"],["📥","Support Inbox"]]:[])
        ].map(item=>(
          <TouchableOpacity key={item[1]} style={styles.settingRow} onPress={()=>item[1]==="Admin Panel"?setPage("AdminPanel"):item[1]==="Support Inbox"?(setPage("AdminSupportInbox"),loadAdminSupportInbox()):item[1]==="My Wallet"?setPage("Wallet"):item[1]==="DNA"?setPage("DNA"):item[1]==="Watch History"?setPage("WatchHistory"):item[1]==="App Language"?openLanguagePicker():item[1]==="Appearance / Dark Mode"?setPage("Appearance"):item[1]==="Help & Support"?setPage("HelpSupport"):item[1]==="Data & Storage"?setPage("DataStorage"):item[1]==="Blocked Users"?openBlockedUsers():item[1]==="Privacy & Security"?openPrivacySecurity():showPlaceholder(item[1])}>
            <Text style={styles.settingIcon}>{item[0]}</Text>
            <View style={{flex:1}}>
              <Text style={styles.settingTitle}>{translateUI(item[1])}</Text>
              {item[1]==="App Language"&&<Text style={styles.smallMuted}>{appLanguage==="auto"?"Automatic (device)":appLanguage}</Text>}
            </View>
            <Text style={styles.settingArrow} translate>›</Text>
          </TouchableOpacity>
        ))}

        <TouchableOpacity style={styles.logoutButton} onPress={logout}>
          <Text style={styles.logoutText} translate>🚪 Log Out</Text>
        </TouchableOpacity>
        <Text style={styles.smallMuted} translate>Gen Video Live • Version 1.0</Text>
      </ScrollView>
    );
  }

  // Keep the same native root containers during splash -> language -> login -> app.
  // Replacing the root View type during authentication can race Fabric's Android
  // child-mount batches and trigger addViewAt(index=1, count=0) on some devices.
  const renderStableRoot = (content) => (
    <GestureHandlerRootView collapsable={false} style={{flex:1}}>
      <SafeAreaView collapsable={false} style={styles.app} edges={["bottom"]}>
        {content}
      </SafeAreaView>
    </GestureHandlerRootView>
  );

  if(sessionLoading) return renderStableRoot(
    <View collapsable={false} style={{flex:1,backgroundColor:"#3734d0",alignItems:"center",justifyContent:"center",overflow:"hidden"}}>
      <StatusBar backgroundColor="#3734d0" barStyle="light-content"/>
      <View pointerEvents="none" style={{position:"absolute",width:"150%",height:150,borderRadius:100,backgroundColor:"#a36cff",opacity:.55,transform:[{rotate:"-24deg"},{translateY:-95}]}}/>
      <View pointerEvents="none" style={{position:"absolute",width:"150%",height:115,borderRadius:100,borderWidth:28,borderColor:"#ff9bcf",opacity:.72,transform:[{rotate:"-24deg"},{translateY:85}]}}/>
      <ActivityIndicator size="large" color="#ffffff"/>
      <Text style={{color:"#ffffff",fontSize:19,fontWeight:"900",letterSpacing:1.1,marginTop:20}}>GEN VIDEO LIVE</Text>
      <Text style={{color:"#e7dcff",fontSize:9,fontWeight:"800",letterSpacing:2,marginTop:6}}>WATCH • CREATE • CONNECT</Text>
    </View>
  );

  if(!languageReady) return renderStableRoot(
    <View collapsable={false} style={{flex:1,backgroundColor:"#3734d0",alignItems:"center",justifyContent:"center",overflow:"hidden"}}>
      <StatusBar backgroundColor="#3734d0" barStyle="light-content"/>
      <View pointerEvents="none" style={{position:"absolute",width:"150%",height:150,borderRadius:100,backgroundColor:"#a36cff",opacity:.55,transform:[{rotate:"-24deg"},{translateY:-95}]}}/>
      <View pointerEvents="none" style={{position:"absolute",width:"150%",height:115,borderRadius:100,borderWidth:28,borderColor:"#ff9bcf",opacity:.72,transform:[{rotate:"-24deg"},{translateY:85}]}}/>
      <ActivityIndicator size="large" color="#ffffff"/>
      <Text style={{color:"#fff",fontSize:19,fontWeight:"900",letterSpacing:1.1,marginTop:20}}>GEN VIDEO LIVE</Text>
      <Text style={{color:"#e7dcff",fontSize:9,fontWeight:"800",letterSpacing:2,marginTop:6}}>WATCH • CREATE • CONNECT</Text>
    </View>
  );

  if(!user&&!guestMode&&!languageSetupDone) return renderStableRoot(renderLanguageSelection(true));
  if(!user&&!guestMode) return renderStableRoot(renderLogin());
  if(guestMode&&page!=="Home") return renderStableRoot(renderLogin());

  if(playingPost) return (
    <SafeAreaView style={[styles.app,{backgroundColor:APPEARANCE_THEMES[appearanceTheme]?.bg||C.bg}]} edges={["bottom"]}>
      <StatusBar backgroundColor="#000" barStyle="light-content" hidden={true}/>
      {renderVideoPlayer()}
      <Modal visible={!!callState&&callState!=="idle"} animationType="slide" onRequestClose={()=>callState==="incoming"?rejectIncomingCall():endActiveCall()}>
        <SafeAreaView style={{flex:1,backgroundColor:"#100019"}} edges={["top","bottom"]}><View style={styles.callModal}>
          <View style={{width:"100%",flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
            <Text style={{color:C.magenta,fontSize:13,fontWeight:"900"}}>GEN VIDEO LIVE</Text>
            <Text style={{color:C.gray,fontSize:12}}>{callInfo?.mode==="video"?"Video Call":"Audio Call"}</Text>
          </View>
          {callState==="incoming"?<View style={styles.callVideoStage}>
            <View style={styles.callAvatar}>{callInfo?.callerProfileImage?<Image source={{uri:callInfo.callerProfileImage}} style={styles.callAvatarImage}/>:<Ionicons name="person" size={58} color="#d8c5df"/>}</View>
            <Text style={styles.callName}>{callInfo?.callerName||"User"}</Text>
            <Text style={styles.callStatus}>Incoming {callInfo?.mode==="video"?"video":"audio"} call...</Text>
          </View>:<View style={styles.callVideoStage}>
            {callInfo?.mode==="video"?<>
              <View style={styles.callRemoteView}><ZegoTextureView ref={remoteCallViewRef} style={{width:"100%",height:"100%"}}/></View>
              <View style={styles.callLocalView}><ZegoTextureView ref={localCallViewRef} style={{width:"100%",height:"100%"}}/></View>
              {!callRemoteStream&&<View style={styles.callVideoPlaceholder}>
                {callInfo?.callerId===String(user.id)&&callInfo?.recipientProfileImage?<Image source={{uri:callInfo.recipientProfileImage}} style={styles.callPlaceholderImage}/>:callInfo?.callerId!==String(user.id)&&callInfo?.callerProfileImage?<Image source={{uri:callInfo.callerProfileImage}} style={styles.callPlaceholderImage}/>:<Ionicons name="person" size={58} color="#d8c5df"/>}
                <Text style={styles.callName}>{callInfo?.callerId===String(user.id)?callInfo?.recipientName||"User":callInfo?.callerName||"User"}</Text>
                <Text style={styles.callStatus}>{callState==="calling"?"Calling...":callState==="connecting"?"Connecting securely...":"Doosre user ka video connect ho raha hai..."}</Text>
              </View>}
            </>:<>
              <View style={styles.callAvatar}>{(callInfo?.callerId===String(user.id)?callInfo?.recipientProfileImage:callInfo?.callerProfileImage)?<Image source={{uri:callInfo?.callerId===String(user.id)?callInfo?.recipientProfileImage:callInfo?.callerProfileImage}} style={styles.callAvatarImage}/>:<Ionicons name="person" size={58} color="#d8c5df"/>}</View>
              <Text style={styles.callName}>{callInfo?.callerId===String(user.id)?callInfo?.recipientName||"User":callInfo?.callerName||"User"}</Text>
              <Text style={styles.callStatus}>{callState==="calling"?"Calling...":callState==="connecting"?"Connecting securely...":"Call connected"}</Text>
            </>}
          </View>}
                    {callChatVisible&&callState==="active"&&<View style={styles.callChatPanel}>
            <View style={styles.callChatHeader}><Text style={styles.callChatTitle}>Call chat</Text><TouchableOpacity onPress={()=>setCallChatVisible(false)}><Text style={styles.callChatClose}>×</Text></TouchableOpacity></View>
            <ScrollView removeClippedSubviews={false} style={styles.callChatList} contentContainerStyle={{paddingVertical:5}} keyboardShouldPersistTaps="handled">
              {callChatMessages.map(item=><View key={item.id} style={[styles.callChatBubble,String(item.senderId)===String(user.id)?styles.callChatMine:styles.callChatTheirs]}><Text style={styles.callChatSender}>{String(item.senderId)===String(user.id)?"You":(item.senderUsername||"User")}</Text><Text style={styles.callChatText}>{item.text||""}</Text></View>)}
              {!callChatMessages.length&&<Text style={styles.callChatEmpty}>Call ke dauran yahan message bhejein.</Text>}
            </ScrollView>
            <View style={styles.callChatComposer}><TextInput value={callChatDraft} onChangeText={setCallChatDraft} placeholder="Message..." placeholderTextColor={C.gray} style={styles.callChatInput} returnKeyType="send" onSubmitEditing={sendCallChatMessage}/><TouchableOpacity style={styles.callChatSend} onPress={sendCallChatMessage}><Text style={styles.callChatSendText}>Send</Text></TouchableOpacity></View>
          </View>}

          {callState==="incoming" ? (
            <View style={styles.callControls}>
              <TouchableOpacity style={[styles.callControl,styles.callEndControl]} onPress={rejectIncomingCall}>
                <Text style={{color:"#fff",fontSize:25}}>✕</Text>
                <Text style={styles.callControlText}>Reject</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.callControl,styles.callAcceptControl]} onPress={acceptIncomingCall}>
                <Text style={{color:"#10101a",fontSize:25}}>☎</Text>
                <Text style={[styles.callControlText,{color:"#10101a"}]}>Accept</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.callControls}>
              {callState==="active"&&<TouchableOpacity style={styles.callControl} onPress={()=>setCallChatVisible(v=>!v)}><Text style={{color:"#fff",fontSize:22}}>💬</Text><Text style={styles.callControlText}>Chat</Text></TouchableOpacity>}
              {callState==="active"&&<TouchableOpacity style={styles.callControl} onPress={toggleCallMute}><Text style={{color:"#fff",fontSize:23}}>{callMuted?"🔇":"🎙"}</Text><Text style={styles.callControlText}>{callMuted?"Unmute":"Mute"}</Text></TouchableOpacity>}
              {callState==="active"&&callInfo?.mode==="video"&&<TouchableOpacity style={styles.callControl} onPress={toggleCallCamera}><Text style={{color:"#fff",fontSize:23}}>{callCameraOn?"📷":"🚫"}</Text><Text style={styles.callControlText}>{callCameraOn?"Camera On":"Camera Off"}</Text></TouchableOpacity>}
              {callState==="active"&&<TouchableOpacity style={styles.callControl} onPress={()=>Alert.alert("Call settings","Additional call controls",[
                ...(callInfo?.mode==="video"?[{text:"Switch camera",onPress:flipCallCamera}]:[]),
                {text:callSpeakerOn?"Earpiece":"Speakerphone",onPress:toggleCallSpeaker},
                {text:"Cancel",style:"cancel"}
              ])}><Text style={{color:"#fff",fontSize:23}}>⋯</Text><Text style={styles.callControlText}>More</Text></TouchableOpacity>}
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="End call" style={[styles.callControl,styles.callEndControl]} onPress={endActiveCall}><Ionicons name="call" size={25} color="#fff" style={{transform:[{rotate:"135deg"}]}}/><Text style={styles.callControlText}>End Call</Text></TouchableOpacity>
            </View>
          )}
        </View></SafeAreaView>
      </Modal>

      <Modal visible={shareModalVisible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent={true} onRequestClose={()=>setShareModalVisible(false)}>
        <KeyboardAvoidingView style={styles.shareModalRoot} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={0}>
          <TouchableOpacity style={styles.shareBackdrop} activeOpacity={1} onPress={()=>setShareModalVisible(false)}/>
          <View style={styles.shareSheet}>{renderShareSheetContent()}</View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={commentsVisible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent={true} onRequestClose={()=>setCommentsVisible(false)}>
        <View style={styles.commentsModalRoot}>
          <TouchableOpacity style={styles.commentsBackdrop} activeOpacity={1} onPress={()=>setCommentsVisible(false)}/>
          <KeyboardAvoidingView style={styles.commentsKeyboard} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={Platform.OS==="ios"?24:0}>
            <View style={styles.commentsSheet}>
              <View style={styles.commentsHeader}>
                <Text style={styles.commentsTitle}>{comments.length} comments</Text>
                <TouchableOpacity onPress={()=>setCommentsVisible(false)} style={styles.commentsClose}><Text style={styles.commentsCloseText} translate>×</Text></TouchableOpacity>
              </View>
              {commentsLoading ? <View style={styles.commentsLoading}><ActivityIndicator color={C.magenta}/><Text style={styles.commentsMuted} translate>Loading comments...</Text></View> : (
                <ScrollView removeClippedSubviews={false} style={styles.commentsList} contentContainerStyle={styles.commentsListContent} keyboardShouldPersistTaps="handled">
                  {comments.map(comment=>(
                    <View key={comment.id} style={styles.commentRow}>
                      {comment.profileImage ? <Image source={{uri:comment.profileImage}} style={styles.commentAvatar}/> : <View style={styles.commentAvatarFallback}><Text translate>👤</Text></View>}
                      <View style={styles.commentBody}>
                        <View style={styles.commentNameRow}>
                          <Text style={styles.commentUsername}>{comment.username||"User"}</Text>
                          {comment.userId===commentPost?.ownerId&&<Text style={styles.commentCreatorBadge} translate>Creator</Text>}
                        </View>
                        {!!comment.text&&<TranslatableText text={comment.text} style={styles.commentMessage}/> }
                        {!!comment.imageUrl&&<Image source={{uri:comment.imageUrl}} style={styles.commentImage}/>}
                        <View style={styles.commentActions}>
                          <Text style={styles.commentDate}>{comment.createdAt?new Date(comment.createdAt).toLocaleDateString():""}</Text>
                          <TouchableOpacity onPress={()=>{setCommentText("@"+(comment.username||"User")+" ");commentInputRef.current?.focus();}}><Text style={styles.commentActionText} translate>Reply</Text></TouchableOpacity>
                          {comment.userId===user?.id&&<TouchableOpacity onPress={()=>deleteComment(comment)}><Text style={styles.commentDeleteText} translate>Delete</Text></TouchableOpacity>}
                        </View>
                      </View>
                    </View>
                  ))}
                  {!comments.length&&<View style={styles.commentsEmpty}><Text style={{fontSize:34}} translate>💬</Text><Text style={styles.commentsMuted} translate>Abhi koi comment nahi. Pehla comment aap karein!</Text></View>}
                </ScrollView>
              )}
              <View style={styles.commentComposer}>
                {commentImage&&<View style={styles.commentImagePreviewRow}><Image source={{uri:commentImage.uri}} style={styles.commentImagePreview}/><TouchableOpacity onPress={()=>setCommentImage(null)}><Text style={styles.commentRemoveImage} translate>×</Text></TouchableOpacity></View>}
                <View style={styles.commentInputRow}>
                  {profileImage ? <Image source={{uri:profileImage}} style={styles.commentMyAvatar}/> : <View style={styles.commentMyAvatarFallback}><Text translate>👤</Text></View>}
                  <TextInput ref={commentInputRef} style={styles.commentInput} value={commentText} onChangeText={setCommentText} placeholder="Add comment..." placeholderTextColor="#92929c" multiline maxLength={1000} returnKeyType="default"/>
                  <TouchableOpacity style={styles.commentToolButton} onPress={chooseCommentImage}><Text style={styles.commentToolIcon} translate>▧</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.commentToolButton} onPress={()=>setCommentText(old=>old+"@")}><Text style={styles.commentToolIcon} translate>@</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.commentSendButton,(!commentText.trim()&&!commentImage)&&styles.commentSendDisabled]} onPress={()=>submitComment()} disabled={commentSending||(!commentText.trim()&&!commentImage)}>
                    {commentSending?<ActivityIndicator color="#fff" size="small"/>:<Text style={styles.commentSendText} translate>↑</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );

  return (
    <GestureHandlerRootView collapsable={false} style={{flex:1}}>
    <SafeAreaView collapsable={false} style={styles.app} edges={["bottom"]}>
      <StatusBar backgroundColor={C.bg} barStyle={appearanceTheme===15?"dark-content":"light-content"} hidden={page==="Create"&&createStep==="camera"}/>

      {page==="Home"&&renderHome()}
      {page==="Home"&&(uploading||uploadFailed)&&<View pointerEvents="box-none" style={{position:"absolute",top:98,right:12,zIndex:10000,elevation:30,alignItems:"center"}}>
        <View style={{width:44,height:44,borderRadius:22,borderWidth:1.5,borderColor:C.gold,backgroundColor:"#171729",alignItems:"center",justifyContent:"center"}}>
          {Array.from({length:48},(_,i)=>{
            const angle=(i/48)*Math.PI*2-Math.PI/2;
            const activeCount=Math.ceil(Math.max(0,Math.min(100,Number(uploadProgress)||0))*48/100);
            const active=uploadFailed||i<activeCount;
            return <View key={i} style={{position:"absolute",left:22+Math.cos(angle)*18-1.25,top:22+Math.sin(angle)*18-1.25,width:2.5,height:2.5,borderRadius:1.25,backgroundColor:active?C.pink:"#51445a"}}/>;
          })}
          <Text style={{color:"#fff",fontSize:uploadFailed?9:10,fontWeight:"900"}}>{uploadFailed?"!":Math.max(0,Math.min(100,Number(uploadProgress)||0))+"%"}</Text>
        </View>
        {uploadFailed&&<TouchableOpacity onPress={()=>{setCreateStep("post");setPage("Create");}} style={{marginTop:6,paddingHorizontal:10,paddingVertical:6,borderRadius:14,backgroundColor:C.pink}}>
          <Text style={{color:"#fff",fontSize:10,fontWeight:"900"}}>Try Again</Text>
        </TouchableOpacity>}
      </View>}
      {page==="Explore"&&renderExplore()}
      {page==="Inbox"&&renderInbox()}
      {page==="Create"&&renderCreate()}
      {page==="Live"&&<LiveScreen user={user} username={username} profileImage={profileImage} allowStart={liveReturnPage==="Create"} onBack={()=>setPage(liveReturnPage||"Home")}/>}
      {page==="Profile"&&renderProfile()}
      {page==="Connections"&&renderConnections()}
      {page==="EditProfile"&&renderEditProfile()}
      {page==="Sound"&&renderSound()}
      {page==="MusicLibrary"&&<MusicLibraryScreen user={user} cloudName={CLOUD_NAME} uploadPreset={AUDIO_UPLOAD_PRESET} adminMode={musicLibraryReturnPage==="AdminPanel"} onBack={()=>setPage(musicLibraryReturnPage==="Editor"?"Create":(musicLibraryReturnPage||"Create"))} onSelectSong={song=>{setSelectedSound(song.title);setSelectedSoundAudioUrl(song.audioUrl||"");setSelectedSoundTrackId(song.id||"");setSoundCreator(song.artist||"Gen Video Live");setSoundTitle(song.title);setSelectedSoundVolume(100);setOriginalVideoVolume(0);if(musicLibraryReturnPage==="Editor"){setSelectedLibrarySong({id:(song.id||song.audioUrl)+"_"+Date.now(),title:song.title,audioUrl:song.audioUrl,duration:song.duration||song.durationMs||0});setPage("Create");return;}setSelectedVideo(null);setSelectedCreateMedia([]);setCreateStep("camera");setPage("Create");}}/>}
      {page==="Wallet"&&<WalletEngineScreen user={user} onBack={()=>setPage("Settings")} onBuyCoins={()=>setPage("BuyCoins")}/>}
      {page==="BuyCoins"&&<BuyCoinsScreen user={user} onBack={()=>setPage("Wallet")}/>}
      {page==="Settings"&&renderSettings()}
      {page==="DNA"&&<ScrollView style={styles.pageScroll} contentContainerStyle={{paddingBottom:90}}><TouchableOpacity onPress={()=>setPage("Settings")} style={{paddingHorizontal:16,paddingTop:12}}><Text style={styles.backText}>‹ Back to Settings</Text></TouchableOpacity>{user?.id?<CreatorDnaSection user={user} username={username} databaseUrl="https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app"/>:null}</ScrollView>}
      {page==="WatchHistory"&&renderWatchHistory()}
      {page==="AdminPanel"&&renderAdminPanel()}
      {page==="AdminSupportInbox"&&renderAdminSupportInbox()}
      {page==="AdminAICalls"&&<View style={{flex:1,backgroundColor:C.bg}}><View style={{height:58,paddingHorizontal:15,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.card2}}><TouchableOpacity onPress={()=>setPage("AdminSupportInbox")}><Text style={{color:C.magenta,fontSize:29,marginRight:14}}>‹</Text></TouchableOpacity><Text style={{color:C.white,fontSize:17,fontWeight:"900",flex:1}}>AI Calling Agent</Text></View><WebView source={{uri:"https://gen-video-live-moderation.sijawalk333.workers.dev/admin/ai-calls"}} style={{flex:1,backgroundColor:C.bg}} javaScriptEnabled domStorageEnabled startInLoadingState renderLoading={()=> <ActivityIndicator color={C.magenta} size="large" style={{marginTop:30}}/>} onError={()=>RNAlert.alert("AI Calling Agent","Admin controls load nahi huay. Internet check karein.")}/></View>}
      {page==="PrivacySecurity"&&renderPrivacySecurity()}
      {page==="PasswordChange"&&renderPasswordChange()}
      {page==="Appearance"&&renderAppearance()}
      {page==="BlockedUsers"&&renderBlockedUsers()}
      {page==="DataStorage"&&renderDataStorage()}
      {page==="HelpSupport"&&renderHelpSupport()}
      {page==="ForYouHelp"&&renderForYouHelp()}
      {page==="HelpTopic"&&renderHelpTopic()}
      {page==="SafetyEngine"&&renderSafetyReportPage()}
      {page==="AICallingAgent"&&renderAICallingAgent()}
      {page==="HelpSupportChat"&&renderHelpChat()}
      {page==="VideoDetails"&&renderVideoDetails()}


      <Modal visible={!!callState&&callState!=="idle"} animationType="slide" onRequestClose={()=>callState==="incoming"?rejectIncomingCall():endActiveCall()}>
        <SafeAreaView style={{flex:1,backgroundColor:"#100019"}} edges={["top","bottom"]}><View style={styles.callModal}>
          <View style={{width:"100%",flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
            <Text style={{color:C.magenta,fontSize:13,fontWeight:"900"}}>GEN VIDEO LIVE</Text>
            <Text style={{color:C.gray,fontSize:12}}>{callInfo?.mode==="video"?"Video Call":"Audio Call"}</Text>
          </View>
          {callState==="incoming"?<View style={styles.callVideoStage}>
            <View style={styles.callAvatar}>{callInfo?.callerProfileImage?<Image source={{uri:callInfo.callerProfileImage}} style={styles.callAvatarImage}/>:<Ionicons name="person" size={58} color="#d8c5df"/>}</View>
            <Text style={styles.callName}>{callInfo?.callerName||"User"}</Text>
            <Text style={styles.callStatus}>Incoming {callInfo?.mode==="video"?"video":"audio"} call...</Text>
          </View>:<View style={styles.callVideoStage}>
            {callInfo?.mode==="video"?<>
              <View style={styles.callRemoteView}><ZegoTextureView ref={remoteCallViewRef} style={{width:"100%",height:"100%"}}/></View>
              <View style={styles.callLocalView}><ZegoTextureView ref={localCallViewRef} style={{width:"100%",height:"100%"}}/></View>
              {!callRemoteStream&&<View style={styles.callVideoPlaceholder}>
                {callInfo?.callerId===String(user.id)&&callInfo?.recipientProfileImage?<Image source={{uri:callInfo.recipientProfileImage}} style={styles.callPlaceholderImage}/>:callInfo?.callerId!==String(user.id)&&callInfo?.callerProfileImage?<Image source={{uri:callInfo.callerProfileImage}} style={styles.callPlaceholderImage}/>:<Ionicons name="person" size={58} color="#d8c5df"/>}
                <Text style={styles.callName}>{callInfo?.callerId===String(user.id)?callInfo?.recipientName||"User":callInfo?.callerName||"User"}</Text>
                <Text style={styles.callStatus}>{callState==="calling"?"Calling...":callState==="connecting"?"Connecting securely...":"Doosre user ka video connect ho raha hai..."}</Text>
              </View>}
            </>:<>
              <View style={styles.callAvatar}>{(callInfo?.callerId===String(user.id)?callInfo?.recipientProfileImage:callInfo?.callerProfileImage)?<Image source={{uri:callInfo?.callerId===String(user.id)?callInfo?.recipientProfileImage:callInfo?.callerProfileImage}} style={styles.callAvatarImage}/>:<Ionicons name="person" size={58} color="#d8c5df"/>}</View>
              <Text style={styles.callName}>{callInfo?.callerId===String(user.id)?callInfo?.recipientName||"User":callInfo?.callerName||"User"}</Text>
              <Text style={styles.callStatus}>{callState==="calling"?"Calling...":callState==="connecting"?"Connecting securely...":"Call connected"}</Text>
            </>}
          </View>}
                    {callChatVisible&&callState==="active"&&<View style={styles.callChatPanel}>
            <View style={styles.callChatHeader}><Text style={styles.callChatTitle}>Call chat</Text><TouchableOpacity onPress={()=>setCallChatVisible(false)}><Text style={styles.callChatClose}>×</Text></TouchableOpacity></View>
            <ScrollView removeClippedSubviews={false} style={styles.callChatList} contentContainerStyle={{paddingVertical:5}} keyboardShouldPersistTaps="handled">
              {callChatMessages.map(item=><View key={item.id} style={[styles.callChatBubble,String(item.senderId)===String(user.id)?styles.callChatMine:styles.callChatTheirs]}><Text style={styles.callChatSender}>{String(item.senderId)===String(user.id)?"You":(item.senderUsername||"User")}</Text><Text style={styles.callChatText}>{item.text||""}</Text></View>)}
              {!callChatMessages.length&&<Text style={styles.callChatEmpty}>Call ke dauran yahan message bhejein.</Text>}
            </ScrollView>
            <View style={styles.callChatComposer}><TextInput value={callChatDraft} onChangeText={setCallChatDraft} placeholder="Message..." placeholderTextColor={C.gray} style={styles.callChatInput} returnKeyType="send" onSubmitEditing={sendCallChatMessage}/><TouchableOpacity style={styles.callChatSend} onPress={sendCallChatMessage}><Text style={styles.callChatSendText}>Send</Text></TouchableOpacity></View>
          </View>}

          {callState==="incoming"?<View style={styles.callControls}>
            <TouchableOpacity style={[styles.callControl,styles.callEndControl]} onPress={rejectIncomingCall}><Text style={{color:"#fff",fontSize:25}}>✕</Text><Text style={styles.callControlText}>Reject</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.callControl,styles.callAcceptControl]} onPress={acceptIncomingCall}><Text style={{color:"#10101a",fontSize:25}}>☎</Text><Text style={[styles.callControlText,{color:"#10101a"}]}>Accept</Text></TouchableOpacity>
          </View>:<View style={styles.callControls}>
            {callState==="active"&&<TouchableOpacity style={styles.callControl} onPress={toggleCallMute}><Text style={{color:"#fff",fontSize:23}}>{callMuted?"🔇":"🎙"}</Text><Text style={styles.callControlText}>{callMuted?"Unmute":"Mute"}</Text></TouchableOpacity>}
            {callState==="active"&&callInfo?.mode==="video"&&<TouchableOpacity style={styles.callControl} onPress={toggleCallCamera}><Text style={{color:"#fff",fontSize:23}}>{callCameraOn?"📷":"🚫"}</Text><Text style={styles.callControlText}>{callCameraOn?"Camera On":"Camera Off"}</Text></TouchableOpacity>}
            {callState==="active"&&<TouchableOpacity style={styles.callControl} onPress={()=>Alert.alert("Call settings","Additional call controls",[
              ...(callInfo?.mode==="video"?[{text:"Switch camera",onPress:flipCallCamera}]:[]),
              {text:callSpeakerOn?"Earpiece":"Speakerphone",onPress:toggleCallSpeaker},
              {text:"Cancel",style:"cancel"}
            ])}><Text style={{color:"#fff",fontSize:23}}>⋯</Text><Text style={styles.callControlText}>More</Text></TouchableOpacity>}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="End call" style={[styles.callControl,styles.callEndControl]} onPress={endActiveCall}><Ionicons name="call" size={25} color="#fff" style={{transform:[{rotate:"135deg"}]}}/><Text style={styles.callControlText}>End Call</Text></TouchableOpacity>
          </View>}
        </View></SafeAreaView>
      </Modal>

      <Modal visible={languagePickerVisible} animationType="slide" statusBarTranslucent navigationBarTranslucent={true} onRequestClose={()=>setLanguagePickerVisible(false)}>
        {renderLanguageSelection(false)}
      </Modal>

      <Modal visible={shareModalVisible} transparent animationType="slide" statusBarTranslucent onRequestClose={()=>setShareModalVisible(false)}>
        <View style={styles.shareModalRoot}>
          <TouchableOpacity style={styles.shareBackdrop} activeOpacity={1} onPress={()=>setShareModalVisible(false)}/>
          <View style={styles.shareSheet}>{renderShareSheetContent()}</View>
        </View>
      </Modal>

      <Modal visible={commentsVisible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent={true} onRequestClose={()=>setCommentsVisible(false)}>
        <View style={styles.commentsModalRoot}>
          <TouchableOpacity style={styles.commentsBackdrop} activeOpacity={1} onPress={()=>setCommentsVisible(false)}/>
          <KeyboardAvoidingView style={styles.commentsKeyboard} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={Platform.OS==="ios"?24:0}>
            <View style={styles.commentsSheet}>
              <View style={styles.commentsHeader}>
                <Text style={styles.commentsTitle}>{comments.length} comments</Text>
                <TouchableOpacity onPress={()=>setCommentsVisible(false)} style={styles.commentsClose}><Text style={styles.commentsCloseText} translate>×</Text></TouchableOpacity>
              </View>
              {commentsLoading ? <View style={styles.commentsLoading}><ActivityIndicator color={C.magenta}/><Text style={styles.commentsMuted} translate>Loading comments...</Text></View> : (
                <ScrollView removeClippedSubviews={false} style={styles.commentsList} contentContainerStyle={styles.commentsListContent} keyboardShouldPersistTaps="handled">
                  {comments.map(comment=>(
                    <View key={comment.id} style={styles.commentRow}>
                      {comment.profileImage ? <Image source={{uri:comment.profileImage}} style={styles.commentAvatar}/> : <View style={styles.commentAvatarFallback}><Text translate>👤</Text></View>}
                      <View style={styles.commentBody}>
                        <View style={styles.commentNameRow}>
                          <Text style={styles.commentUsername}>{comment.username||"User"}</Text>
                          {comment.userId===commentPost?.ownerId&&<Text style={styles.commentCreatorBadge} translate>Creator</Text>}
                        </View>
                        {!!comment.text&&<TranslatableText text={comment.text} style={styles.commentMessage}/> }
                        {!!comment.imageUrl&&<Image source={{uri:comment.imageUrl}} style={styles.commentImage}/>}
                        <View style={styles.commentActions}>
                          <Text style={styles.commentDate}>{comment.createdAt?new Date(comment.createdAt).toLocaleDateString():""}</Text>
                          <TouchableOpacity onPress={()=>{setCommentText("@"+(comment.username||"User")+" ");commentInputRef.current?.focus();}}><Text style={styles.commentActionText} translate>Reply</Text></TouchableOpacity>
                          {comment.userId===user?.id&&<TouchableOpacity onPress={()=>deleteComment(comment)}><Text style={styles.commentDeleteText} translate>Delete</Text></TouchableOpacity>}
                        </View>
                      </View>
                    </View>
                  ))}
                  {!comments.length&&<View style={styles.commentsEmpty}><Text style={{fontSize:34}} translate>💬</Text><Text style={styles.commentsMuted} translate>Abhi koi comment nahi. Pehla comment aap karein!</Text></View>}
                </ScrollView>
              )}
              <View style={styles.commentComposer}>
                {commentImage&&<View style={styles.commentImagePreviewRow}><Image source={{uri:commentImage.uri}} style={styles.commentImagePreview}/><TouchableOpacity onPress={()=>setCommentImage(null)}><Text style={styles.commentRemoveImage} translate>×</Text></TouchableOpacity></View>}
                <View style={styles.commentInputRow}>
                  {profileImage ? <Image source={{uri:profileImage}} style={styles.commentMyAvatar}/> : <View style={styles.commentMyAvatarFallback}><Text translate>👤</Text></View>}
                  <TextInput ref={commentInputRef} style={styles.commentInput} value={commentText} onChangeText={setCommentText} placeholder="Add comment..." placeholderTextColor="#92929c" multiline maxLength={1000} returnKeyType="default"/>
                  <TouchableOpacity style={styles.commentToolButton} onPress={chooseCommentImage}><Text style={styles.commentToolIcon} translate>▧</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.commentToolButton} onPress={()=>setCommentText(old=>old+"@")}><Text style={styles.commentToolIcon} translate>@</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.commentSendButton,(!commentText.trim()&&!commentImage)&&styles.commentSendDisabled]} onPress={()=>submitComment()} disabled={commentSending||(!commentText.trim()&&!commentImage)}>
                    {commentSending?<ActivityIndicator color="#fff" size="small"/>:<Text style={styles.commentSendText} translate>↑</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {!!uploadToastMessage&&(
        <View pointerEvents="none" style={{position:"absolute",left:20,right:20,bottom:Platform.OS==="android"?34:18,alignItems:"center",zIndex:9999,elevation:20}}>
          <View style={{backgroundColor:"#252333",borderRadius:24,paddingHorizontal:20,paddingVertical:13,borderWidth:1,borderColor:"#51445f",maxWidth:"100%"}}>
            <Text style={{color:"#fff",fontSize:14,fontWeight:"800",textAlign:"center"}}>{uploadToastMessage}</Text>
          </View>
        </View>
      )}

      {page!=="Live"&&page!=="EditProfile"&&page!=="Sound"&&page!=="MusicLibrary"&&page!=="Settings"&&page!=="Appearance"&&page!=="DataStorage"&&page!=="HelpSupport"&&page!=="VideoDetails"&&!(page==="Inbox"&&selectedChat&&chatInputFocused)&&!(page==="Create"&&(createStep==="gallery"||createStep==="camera"||createStep==="selected"||createStep==="editor"))&&(
        <View style={styles.bottomNav}>
          <NavItem icon="home" label="Home" active={page==="Home"} onPress={()=>setPage("Home")}/>
          <NavItem icon="search" label="Search" active={page==="Explore"} onPress={()=>setPage("Explore")}/>
          <NavItem icon="create" label="Create" active={page==="Create"} onPress={()=>{setCreateStep("camera");setPage("Create");}}/>
          <NavItem icon="inbox" label="Inbox" active={page==="Inbox"} onPress={()=>{setPage("Inbox");loadSocialRecords();}}/>
          <NavItem
            icon="profile"
            label="Profile"
            active={page==="Profile"}
            onPress={()=>{
              setSelectedProfileId(null);
              setSelectedProfileData(null);
              setPage("Profile");
              loadMyProfile();
              loadPosts();
              loadLikeSave();
            }}
          />
        </View>
      )}
    </SafeAreaView>
    </GestureHandlerRootView>
  );
}

// STYLES
const createStyles=()=>StyleSheet.create({
  app:{flex:1,backgroundColor:C.bg,paddingTop:Platform.OS==="android"?(StatusBar.currentHeight||24):0,paddingBottom:0},
  launchScreen:{flex:1,backgroundColor:"#100019",alignItems:"center",justifyContent:"center",padding:24},
  launchLogo:{width:150,height:150,marginBottom:18},
  launchTitle:{color:C.white,fontSize:24,fontWeight:"900",letterSpacing:2},
  launchSubtitle:{color:C.magenta,fontSize:11,fontWeight:"800",letterSpacing:2,marginTop:9},
  introWord:{color:"#ffffff",fontSize:34,fontWeight:"900",letterSpacing:7,marginTop:2,textShadowColor:"#258dff",textShadowRadius:16},
  screen:{flex:1,backgroundColor:C.bg},
  authScreen:{flex:1,backgroundColor:"#000000"},
  crown:{fontSize:54,textAlign:"center",marginBottom:8},
  authTitle:{color:C.white,fontSize:30,fontWeight:"900",textAlign:"center"},
  authSubtitle:{color:C.magenta,textAlign:"center",marginTop:7,marginBottom:28},
  authCard:{backgroundColor:"#000000",borderRadius:18,padding:20,borderWidth:1,borderColor:"#222222"},
  sectionTitle:{color:C.white,fontSize:18,fontWeight:"800",marginBottom:14},
  input:{backgroundColor:"#080808",color:C.white,borderRadius:12,borderWidth:1,borderColor:"#37334a",paddingHorizontal:14,paddingVertical:13,marginBottom:13,fontSize:15},
  button:{backgroundColor:C.pink,borderRadius:13,paddingVertical:14,paddingHorizontal:16,alignItems:"center",justifyContent:"center",marginTop:10},
  secondaryButton:{backgroundColor:C.card2,borderWidth:1,borderColor:"#51435f"},
  buttonText:{color:C.white,fontWeight:"800",fontSize:15},
  switchText:{color:C.magenta,textAlign:"center",fontWeight:"700"},
  smallMuted:{color:C.gray,fontSize:12,marginTop:5},
  header:{height:62,paddingHorizontal:9,backgroundColor:C.bg,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:"#29283a"},
  headerOverlay:{position:"absolute",top:0,left:0,right:0,zIndex:10,backgroundColor:"transparent",borderBottomWidth:0},
  logo:{color:C.white,fontSize:14,fontWeight:"900"},
  headerTabs:{flex:1,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:10,marginHorizontal:5},
  headerTabTouch:{alignItems:"center",justifyContent:"center"},
  headerTab:{color:C.gray,fontSize:11,fontWeight:"700",paddingVertical:10},
  headerTabActive:{color:C.white,fontSize:12},
  tabUnderline:{height:3,backgroundColor:C.pink,borderRadius:3,width:"75%"},
  searchButton:{width:27,alignItems:"center",justifyContent:"center"},
  searchIcon:{color:C.white,fontSize:27,fontWeight:"400",lineHeight:30},
  liveButton:{backgroundColor:"#321b31",borderRadius:9,paddingHorizontal:7,paddingVertical:8},
  liveText:{color:C.magenta,fontWeight:"900",fontSize:10},
  reelScroll:{flex:1},
  reelViewBadge:{position:"absolute",right:12,bottom:18,zIndex:5,backgroundColor:"rgba(0,0,0,0.48)",paddingHorizontal:7,paddingVertical:4,borderRadius:12},
  reelViewText:{color:C.white,fontSize:10,fontWeight:"800"},
  reelPage:{width:"100%",position:"relative",justifyContent:"center",overflow:"hidden"},
  reelVideo:{width:"100%",height:"100%",backgroundColor:"#000"},
  doubleTapArea:{position:"absolute",left:0,top:0,bottom:0,right:78,zIndex:1},
  doubleTapHeart:{position:"absolute",left:"38%",top:"39%",fontSize:92,zIndex:2,textShadowColor:"rgba(255,49,95,0.55)",textShadowOffset:{width:0,height:3},textShadowRadius:16},
  reelCenter:{flex:1,alignItems:"center",justifyContent:"center"},
  reelEmoji:{fontSize:100},
  demoLabel:{color:"rgba(255,255,255,0.78)",fontSize:13,fontWeight:"700",marginTop:10},
  reelBottom:{position:"absolute",left:15,right:88,bottom:25,zIndex:3},
  creatorName:{color:C.white,fontSize:15,fontWeight:"900"},
  caption:{color:C.white,fontSize:13,lineHeight:19,marginTop:8,marginBottom:11},
  audioLine:{flexDirection:"row",alignItems:"center",backgroundColor:"rgba(0,0,0,0.62)",alignSelf:"flex-start",paddingHorizontal:10,paddingVertical:7,borderRadius:20,maxWidth:"100%",marginTop:1},
  musicNote:{color:C.magenta,fontSize:17,marginRight:7},
  music:{color:C.white,fontSize:12,fontWeight:"700",maxWidth:185},
  audioArrow:{color:C.white,marginLeft:8,fontSize:18},
  actionStack:{position:"absolute",right:8,bottom:18,alignItems:"center",gap:9,zIndex:4},
  postMoreButton:{width:34,height:30,borderRadius:15,backgroundColor:"rgba(0,0,0,0.58)",alignItems:"center",justifyContent:"center",marginBottom:2},
  postMoreText:{color:C.white,fontSize:16,fontWeight:"900",letterSpacing:1,lineHeight:18},
  profileDeleteButton:{position:"absolute",top:5,right:5,zIndex:5,width:27,height:25,borderRadius:13,backgroundColor:"rgba(0,0,0,0.72)",alignItems:"center",justifyContent:"center"},
  profileDeleteText:{color:C.white,fontSize:13,fontWeight:"900",letterSpacing:1},
  reactionDismissArea:{position:"absolute",top:-2000,left:-1000,right:-1000,bottom:-1000,zIndex:5},
  quickReactionPicker:{position:"absolute",right:58,bottom:235,zIndex:7,flexDirection:"row",alignItems:"center",backgroundColor:"#fff",borderRadius:40,paddingHorizontal:8,paddingVertical:7,elevation:12,shadowColor:"#000",shadowOpacity:0.25,shadowRadius:12,shadowOffset:{width:0,height:4}},
  quickReactionButton:{width:48,height:52,alignItems:"center",justifyContent:"center"},
  quickReactionEmoji:{fontSize:34},
  commentsModalRoot:{flex:1,justifyContent:"flex-end",paddingBottom:Platform.OS==="android"?30:0},
  commentsBackdrop:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(0,0,0,0.58)"},
  commentsKeyboard:{width:"100%",maxHeight:"82%"},
  commentsSheet:{height:SCREEN_HEIGHT*0.68,maxHeight:SCREEN_HEIGHT*0.82,backgroundColor:"#fff",borderTopLeftRadius:22,borderTopRightRadius:22,overflow:"hidden"},
  commentsHeader:{height:52,alignItems:"center",justifyContent:"center",borderBottomWidth:1,borderBottomColor:"#eee"},
  commentsTitle:{color:"#171717",fontSize:16,fontWeight:"800"},
  commentsClose:{position:"absolute",right:12,top:7,width:36,height:36,alignItems:"center",justifyContent:"center"},
  commentsCloseText:{color:"#777",fontSize:29,lineHeight:32},
  commentsList:{flex:1},
  commentsListContent:{paddingHorizontal:15,paddingTop:14,paddingBottom:10},
  commentsLoading:{flex:1,alignItems:"center",justifyContent:"center"},
  commentsMuted:{color:"#777",fontSize:13,marginTop:7,textAlign:"center"},
  commentsEmpty:{paddingVertical:35,alignItems:"center",justifyContent:"center"},
  commentRow:{flexDirection:"row",alignItems:"flex-start",marginBottom:19,gap:10},
  commentAvatar:{width:40,height:40,borderRadius:20,backgroundColor:"#ddd"},
  commentAvatarFallback:{width:40,height:40,borderRadius:20,backgroundColor:"#eee",alignItems:"center",justifyContent:"center"},
  commentBody:{flex:1},
  commentNameRow:{flexDirection:"row",alignItems:"center",gap:7},
  commentUsername:{color:"#777",fontSize:13,fontWeight:"800"},
  commentCreatorBadge:{color:C.pink,fontSize:10,fontWeight:"800"},
  commentMessage:{color:"#171717",fontSize:15,lineHeight:21,marginTop:5},
  commentImage:{width:180,height:180,borderRadius:9,marginTop:8,resizeMode:"cover"},
  commentActions:{flexDirection:"row",alignItems:"center",gap:18,marginTop:9},
  commentDate:{color:"#999",fontSize:11},
  commentActionText:{color:"#777",fontSize:12,fontWeight:"800"},
  commentDeleteText:{color:"#d83b5c",fontSize:12,fontWeight:"800"},
  commentComposer:{backgroundColor:"#fff",borderTopWidth:1,borderTopColor:"#eee",paddingBottom:Platform.OS==="android"?10:18},
  commentEmojiRow:{paddingHorizontal:14,paddingTop:10,paddingBottom:8,justifyContent:"space-between",alignItems:"center",width:"100%"},
  commentEmojiButton:{width:48,height:42,alignItems:"center",justifyContent:"center"},
  commentEmoji:{fontSize:27},
  commentImagePreviewRow:{flexDirection:"row",alignItems:"center",paddingHorizontal:15,paddingBottom:8,gap:10},
  commentImagePreview:{width:55,height:55,borderRadius:8},
  commentRemoveImage:{color:C.pink,fontSize:25,fontWeight:"800"},
  commentInputRow:{flexDirection:"row",alignItems:"center",paddingHorizontal:12,gap:7},
  commentMyAvatar:{width:38,height:38,borderRadius:19},
  commentMyAvatarFallback:{width:38,height:38,borderRadius:19,backgroundColor:"#eee",alignItems:"center",justifyContent:"center"},
  commentInput:{flex:1,minHeight:48,maxHeight:100,backgroundColor:"#f1f1f1",borderRadius:23,paddingHorizontal:15,paddingVertical:12,color:"#111",fontSize:14,textAlignVertical:"center"},
  commentToolButton:{width:27,alignItems:"center",justifyContent:"center"},
  commentToolIcon:{color:"#111",fontSize:22,fontWeight:"800"},
  commentSendButton:{width:43,height:43,borderRadius:22,backgroundColor:C.pink,alignItems:"center",justifyContent:"center"},
  commentSendDisabled:{backgroundColor:"#e6a5b4"},
  commentSendText:{color:"#fff",fontSize:25,fontWeight:"900",lineHeight:28},
  creatorFollow:{alignItems:"center",marginBottom:2},
  creatorAvatarRing:{width:43,height:43,borderRadius:22,borderWidth:2,borderColor:C.gold,padding:2,backgroundColor:"#151522",alignItems:"center",justifyContent:"center",overflow:"hidden"},
  creatorAvatarImage:{width:"100%",height:"100%",borderRadius:20},
  creatorAvatarFallback:{width:"100%",height:"100%",borderRadius:20,backgroundColor:"#39334d",alignItems:"center",justifyContent:"center"},
  avatarEmoji:{fontSize:21},
  followPlus:{width:21,height:21,borderRadius:11,backgroundColor:C.pink,alignItems:"center",justifyContent:"center",marginTop:-8,borderWidth:2,borderColor:C.bg,zIndex:2},
  followedButton:{backgroundColor:"#292638"},
  followPlusText:{color:C.white,fontSize:16,fontWeight:"900",lineHeight:18},
  actionButton:{alignItems:"center",minWidth:40},
  actionIcon:{fontSize:22,color:C.white},
  actionCount:{color:C.white,fontSize:9,fontWeight:"800",marginTop:2},
  bookmarkIcon:{width:16,height:20,borderWidth:2,borderBottomWidth:0,borderTopLeftRadius:2,borderTopRightRadius:2,position:"relative",marginTop:1},
  bookmarkCutLeft:{position:"absolute",width:9,height:2,bottom:1,left:-1,transform:[{rotate:38}]},
  bookmarkCutRight:{position:"absolute",width:9,height:2,bottom:1,right:-1,transform:[{rotate:-38}]},
  audioDiscButton:{width:54,height:54,borderRadius:27,backgroundColor:"rgba(0,0,0,0.72)",borderWidth:2,borderColor:"rgba(255,255,255,0.65)",alignItems:"center",justifyContent:"center",marginTop:3,elevation:5},
  disc:{width:46,height:46,borderRadius:23,backgroundColor:"#15151d",borderWidth:4,borderColor:"#393944",alignItems:"center",justifyContent:"center"},
  discCenter:{width:25,height:25,borderRadius:13,backgroundColor:C.magenta,alignItems:"center",justifyContent:"center",overflow:"hidden"},
  discAvatar:{width:25,height:25,borderRadius:13},
  emptyFeed:{alignItems:"center",justifyContent:"center",padding:25,backgroundColor:C.bg},
  emptyText:{color:C.gray,textAlign:"center",marginTop:15,fontSize:14},
  bottomNav:{height:Platform.OS==="android"?60:62,minHeight:60,paddingBottom:Platform.OS==="android"?2:3,marginHorizontal:Platform.OS==="android"?34:38,marginBottom:Platform.OS==="android"?4:8,backgroundColor:"rgba(37,32,36,0.96)",borderWidth:1,borderColor:"rgba(194,255,229,0.30)",borderRadius:30,flexDirection:"row",justifyContent:"space-around",alignItems:"center",paddingHorizontal:5,shadowColor:"#72ffc6",shadowOpacity:0.22,shadowRadius:7,elevation:7},
  navItem:{alignItems:"center",justifyContent:"center",flex:1,height:"100%",borderRadius:27,position:"relative"},
  navItemActive:{transform:[{translateY:-2}]},
  navActiveGlow:{position:"absolute",width:46,height:46,borderRadius:23,backgroundColor:"rgba(74,255,190,0.11)",borderWidth:1,borderColor:"rgba(119,255,211,0.28)",shadowColor:"#68ffc5",shadowOpacity:0.72,shadowRadius:10,elevation:7,top:6},

  navItem:{alignItems:"center",justifyContent:"center",flex:1},
  navLabel:{fontSize:8,marginTop:3,fontWeight:"700"},
  navHomeIcon:{width:23,height:22,alignItems:"center",justifyContent:"flex-end"},
  navHomeRoof:{position:"absolute",top:1,width:15,height:15,borderLeftWidth:2,borderTopWidth:2,transform:[{rotate:45}],borderRadius:2},
  navHomeBody:{width:18,height:13,borderWidth:2,borderTopWidth:0,borderRadius:3,alignItems:"center",justifyContent:"flex-end"},
  navHomeDoor:{width:5,height:9,borderTopLeftRadius:2,borderTopRightRadius:2},
  navPeopleIcon:{width:25,height:23,position:"relative"},
  navPersonHead:{position:"absolute",top:1,width:9,height:9,borderRadius:5},
  navPersonHeadSmall:{position:"absolute",top:4,width:7,height:7,borderRadius:4,opacity:0.8},
  navPersonBody:{position:"absolute",bottom:0,width:18,height:12,borderTopLeftRadius:10,borderTopRightRadius:10},
  navPersonBodySmall:{position:"absolute",bottom:0,width:12,height:9,borderTopLeftRadius:8,borderTopRightRadius:8,opacity:0.8},
  navInboxIcon:{width:22,height:19,borderWidth:2,borderRadius:5,alignItems:"center",justifyContent:"center",overflow:"hidden"},
  navInboxFlap:{position:"absolute",top:-7,width:15,height:15,borderLeftWidth:2,borderBottomWidth:2,transform:[{rotate:-45}]},
  navProfileIcon:{width:24,height:24,alignItems:"center",justifyContent:"flex-end"},
  navProfileHead:{position:"absolute",top:0,width:10,height:10,borderRadius:6,borderWidth:2.2},
  navProfileShoulders:{width:23,height:13,borderWidth:2.2,borderBottomWidth:0,borderTopLeftRadius:14,borderTopRightRadius:14},
  createNavIcon:{width:33,height:24,alignItems:"center",justifyContent:"center"},
  createNavBlue:{position:"absolute",width:30,height:22,borderRadius:7,backgroundColor:"#25f4ee",left:0,top:1},
  createNavPink:{position:"absolute",width:30,height:22,borderRadius:7,backgroundColor:"#fe2c55",right:0,top:1},
  createNavWhite:{width:30,height:22,borderRadius:7,backgroundColor:"#ffffff",alignItems:"center",justifyContent:"center"},
  createNavPlus:{fontSize:22,lineHeight:24,color:"#111111",fontWeight:"500",marginTop:-2},
  pageScroll:{flex:1,backgroundColor:C.bg},
  pageContent:{padding:16,paddingBottom:(Platform.OS==="android"?90:45)},
  pageTitle:{color:C.white,fontSize:26,fontWeight:"900",marginBottom:7},
  pageSubtitle:{color:C.gray,marginBottom:18},
  card:{backgroundColor:C.card,borderRadius:18,padding:16,marginTop:14,borderWidth:1,borderColor:"#302d43"},
  buttonRow:{flexDirection:"row",gap:10,alignItems:"center"},
  galleryTab:{flex:1,paddingVertical:11,paddingHorizontal:5,borderRadius:10,backgroundColor:C.card2,alignItems:"center",borderWidth:1,borderColor:"#39334d"},
  galleryTabActive:{backgroundColor:"#48223f",borderColor:C.magenta},
  galleryTabText:{color:C.gray,fontSize:11,fontWeight:"700"},
  galleryTabTextActive:{color:C.white},
  selectedBox:{backgroundColor:"#172c2a",borderRadius:12,padding:12,marginTop:13},
  selectedTitle:{color:C.green,fontWeight:"800"},
  helpText:{color:C.gray,fontSize:12,lineHeight:18,marginTop:12},
  captionInput:{minHeight:90,textAlignVertical:"top"},
  soundSelect:{backgroundColor:"#121220",borderRadius:12,padding:14,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
  soundSelectText:{color:C.white,fontWeight:"700"},
  fieldLabel:{color:C.gray,fontSize:13,fontWeight:"700",marginBottom:8,marginTop:15},
  uploadProgressBox:{backgroundColor:"#171729",borderRadius:13,padding:14,marginTop:15,borderWidth:1,borderColor:"#59304f"},
  uploadProgressHeader:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:12},
  uploadProgressTitle:{color:C.white,fontSize:12,fontWeight:"700",flex:1,marginRight:8},
  uploadPercent:{color:C.magenta,fontSize:17,fontWeight:"900"},
  progressTrack:{height:9,backgroundColor:"#39334d",borderRadius:10,overflow:"hidden"},
  progressFill:{height:9,backgroundColor:C.magenta,borderRadius:10},
  uploadHint:{color:C.gray,fontSize:11,textAlign:"center",marginTop:8},
  profilePageContent:{paddingBottom:22},
  profileTopBar:{height:54,position:"absolute",top:0,left:0,right:0,zIndex:8,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:15,backgroundColor:"rgba(10,8,20,0.16)"},
  profileTopIcon:{color:C.white,fontSize:32,width:38,textShadowColor:"#000",textShadowRadius:5},
  profileTopUsername:{color:C.white,fontWeight:"900",fontSize:16,textShadowColor:"#000",textShadowRadius:5},
  gearButton:{width:42,height:42,borderRadius:21,backgroundColor:"rgba(16,16,26,0.68)",borderWidth:1,borderColor:C.magenta,alignItems:"center",justifyContent:"center"},
  profileCoverWrap:{height:205,width:"100%",backgroundColor:C.card2,overflow:"hidden"},
  profileCoverImage:{width:"100%",height:"100%",resizeMode:"cover"},
  profileCoverPlaceholder:{flex:1,backgroundColor:C.card2},
  profileCoverShade:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(10,8,20,0.12)"},
  profileMain:{alignItems:"flex-start",paddingHorizontal:18,paddingTop:10,position:"relative"},
  profileAvatarBig:{position:"absolute",right:20,top:-62,width:104,height:104,borderRadius:52,backgroundColor:C.card2,borderWidth:3,borderColor:C.magenta,alignItems:"center",justifyContent:"center",overflow:"hidden",marginTop:0},
  profileAvatarImage:{width:"100%",height:"100%",resizeMode:"cover"},
  profileName:{color:C.white,fontSize:21,fontWeight:"900",marginTop:4,maxWidth:"65%"},
  profileEmail:{color:"#77778e",fontSize:11,marginTop:5},
  profileLocation:{color:C.gray,fontSize:12,marginTop:7},
  profileBio:{color:C.white,textAlign:"left",marginTop:9,lineHeight:20,paddingRight:8},
  statsRow:{flexDirection:"row",justifyContent:"space-around",alignItems:"center",width:"100%",backgroundColor:C.card,borderRadius:15,paddingVertical:14,marginTop:16,borderWidth:1,borderColor:C.magenta+"55"},
  stat:{alignItems:"center",flex:1},
  statNumber:{color:C.white,fontSize:18,fontWeight:"900"},
  statLabel:{color:C.gray,fontSize:10,marginTop:4},
  statDivider:{height:27,width:1,backgroundColor:"#39364c"},
  profileButtons:{flexDirection:"row",width:"100%",gap:7,marginTop:14},
  profileActionButton:{flex:1,backgroundColor:C.card2,borderRadius:12,paddingVertical:11,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:C.magenta},
  profileActionButtonRed:{backgroundColor:C.magenta,borderColor:C.pink},
  profileActionText:{color:C.white,fontSize:11,fontWeight:"900"},
  profileTabBar:{flexDirection:"row",borderBottomWidth:1,borderBottomColor:C.magenta,marginTop:20,backgroundColor:C.card},
  profileTab:{flex:1,alignItems:"center",paddingVertical:12},
  profileTabText:{color:C.gray,fontSize:12,fontWeight:"700"},
  profileTabActive:{color:C.white},
  profileTabUnderline:{position:"absolute",bottom:0,height:3,width:"55%",backgroundColor:C.magenta,borderRadius:3},
  videoGrid:{flexDirection:"row",flexWrap:"wrap"},
  videoGridItem:{width:"33.333%",height:190,padding:1},
  videoGridPlaceholder:{flex:1,backgroundColor:C.card2,alignItems:"center",justifyContent:"center",overflow:"hidden"},
  videoGridThumbnail:{...StyleSheet.absoluteFillObject,width:"100%",height:"100%",resizeMode:"cover"},
  videoGridNoThumbnail:{...StyleSheet.absoluteFillObject,backgroundColor:"#25253a"},
  videoGridOverlay:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(0,0,0,0.04)",alignItems:"center",justifyContent:"center",padding:5},
  videoGridPlay:{color:C.white,fontSize:27,textShadowColor:"#000",textShadowRadius:5},
  videoGridCaption:{color:C.white,fontSize:9,textAlign:"center",marginTop:5},
  videoGridViews:{color:C.magenta,fontSize:9,marginTop:4},
  videoGridViewBadge:{position:"absolute",left:6,bottom:6,backgroundColor:"rgba(0,0,0,0.48)",paddingHorizontal:5,paddingVertical:3,borderRadius:8},
  videoGridViewText:{color:C.white,fontSize:10,fontWeight:"900"},
  emptyProfileVideos:{alignItems:"center",justifyContent:"center",padding:35,minHeight:220},
  emptyProfileTitle:{color:C.white,fontSize:17,fontWeight:"900",marginTop:12,marginBottom:5},
  backText:{color:C.magenta,fontSize:18,fontWeight:"800",marginBottom:15},
  editCoverPreview:{height:130,width:"100%",backgroundColor:C.card2,borderRadius:12,overflow:"hidden",alignItems:"center",justifyContent:"center"},
  editCoverImage:{width:"100%",height:"100%",resizeMode:"cover"},
  imagePickerText:{color:C.white,fontWeight:"700"},
  editAvatarPreview:{width:112,height:112,borderRadius:56,backgroundColor:C.card2,borderWidth:2,borderColor:C.magenta,alignItems:"center",justifyContent:"center",overflow:"hidden",alignSelf:"center"},
  editAvatarImage:{width:"100%",height:"100%",resizeMode:"cover"},
  soundHero:{backgroundColor:"#21172d",borderRadius:22,padding:23,alignItems:"center",marginVertical:18,borderWidth:1,borderColor:"#59304f"},
  soundTitle:{color:C.white,fontSize:22,fontWeight:"900",marginTop:20,textAlign:"center"},
  soundCreator:{color:C.gray,marginTop:6,marginBottom:12},
  soundCreatorRow:{flexDirection:"row",alignItems:"center",justifyContent:"center"},
  soundCreatorAvatar:{width:25,height:25,borderRadius:13,marginRight:7},
  soundVideoRow:{flexDirection:"row",alignItems:"center",backgroundColor:C.card,borderRadius:13,padding:12,marginTop:9,gap:12},
  exploreRow:{flexDirection:"row",alignItems:"center",backgroundColor:C.card,borderRadius:14,padding:10,marginTop:10,gap:12},
  friendsHeader:{height:58,backgroundColor:C.bg,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:17,borderBottomWidth:1,borderBottomColor:"#29283a"},
  friendsContent:{paddingBottom:24},
  friendsSectionTitle:{color:C.white,fontSize:17,fontWeight:"900",paddingHorizontal:15,paddingTop:17,paddingBottom:10},
  friendAvatarsRow:{paddingHorizontal:12,gap:13,alignItems:"flex-start"},
  friendAvatarItem:{width:68,alignItems:"center"},
  friendAvatarRing:{width:60,height:60,borderRadius:30,borderWidth:2,borderColor:C.magenta,backgroundColor:C.card2,alignItems:"center",justifyContent:"center",overflow:"hidden"},
  friendAvatarImage:{width:"100%",height:"100%",borderRadius:30},
  friendAvatarFallback:{fontSize:28},
  friendAvatarName:{color:C.white,fontSize:10,marginTop:5,maxWidth:66},
  friendReelCard:{height:560,marginHorizontal:9,marginTop:10,borderRadius:16,overflow:"hidden",backgroundColor:"#000"},
  friendsEmpty:{alignItems:"center",justifyContent:"center",padding:28,minHeight:210},
  exploreThumb:{width:65,height:75,borderRadius:10,alignItems:"center",justifyContent:"center"},
  exploreMusic:{color:C.magenta,fontSize:11,marginTop:5},
  storageCard:{backgroundColor:C.card,borderRadius:16,padding:16,marginTop:16,borderWidth:1,borderColor:"#343044"},
  storageSectionTitle:{color:C.white,fontSize:16,fontWeight:"900",marginBottom:8},
  storageOption:{flexDirection:"row",alignItems:"center",paddingVertical:15,borderBottomWidth:1,borderBottomColor:"#373346"},
  storageOptionTitle:{color:C.white,fontSize:14,fontWeight:"800"},
  storageOptionHint:{color:C.gray,fontSize:11,lineHeight:16,marginTop:5},
  storageSwitch:{width:48,height:28,borderRadius:16,padding:3,justifyContent:"center"},
  storageSwitchKnob:{width:22,height:22,borderRadius:11,backgroundColor:"#fff"},
  storageBytes:{color:C.green,fontSize:14,fontWeight:"900"},
  clearCacheButton:{backgroundColor:"#3a1c2b",borderRadius:10,padding:13,alignItems:"center",marginTop:15},
  clearCacheText:{color:"#ff7892",fontSize:14,fontWeight:"900"},
  storageFootnote:{color:C.gray,fontSize:11,lineHeight:16,marginTop:10},
  settingRow:{flexDirection:"row",alignItems:"center",paddingVertical:15,borderBottomWidth:1,borderBottomColor:"#333044"},
  settingIcon:{fontSize:19,width:38},
  settingTitle:{color:C.white,flex:1,fontWeight:"700"},
  settingArrow:{color:C.gray,fontSize:23},
  logoutButton:{marginTop:22,backgroundColor:"#3a1c2b",borderRadius:12,padding:15,alignItems:"center"},
  logoutText:{color:"#ff6b87",fontSize:15,fontWeight:"900"},
  accountCard:{flexDirection:"row",alignItems:"center",backgroundColor:C.card,borderWidth:1,borderColor:"#49304e",borderRadius:17,padding:15,marginTop:15},
  settingsAvatar:{width:60,height:60,borderRadius:30,borderWidth:2,borderColor:C.pink,backgroundColor:C.card2,justifyContent:"center",alignItems:"center",marginRight:14},
  accountName:{color:C.white,fontSize:16,fontWeight:"bold"},
  accountEmail:{color:C.gray,fontSize:11,marginTop:5},
  centerPage:{flex:1,backgroundColor:C.bg,alignItems:"center",justifyContent:"center",padding:25},
  playerScreen:{flex:1,backgroundColor:"#000",overflow:"hidden"},
  playerViewsBar:{height:58,backgroundColor:"#050505",paddingHorizontal:18,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  playerViewsText:{color:"#bfc0c8",fontSize:14,fontWeight:"700"},
  playerInsightsButton:{backgroundColor:"#292932",borderRadius:22,paddingHorizontal:15,paddingVertical:10},
  playerInsightsText:{color:C.white,fontSize:13,fontWeight:"700"},
  playerBackOverlay:{position:"absolute",top:12,left:14,width:42,height:42,zIndex:20,justifyContent:"center",alignItems:"center",backgroundColor:"rgba(0,0,0,0.18)",borderRadius:22},
  playerBackOverlayText:{color:C.white,fontSize:34,fontWeight:"300",lineHeight:38},
  repostAttribution:{color:C.magenta,fontSize:11,fontWeight:"800",marginBottom:5},
  inboxPage:{flex:1,backgroundColor:C.bg},
  inboxHeader:{height:66,paddingHorizontal:18,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  inboxHeaderAction:{width:42,height:42,alignItems:"center",justifyContent:"center"},
  inboxHeaderIcon:{color:C.white,fontSize:29,fontWeight:"800"},
  inboxHeaderCenter:{flexDirection:"row",alignItems:"center",gap:9},
  inboxStatus:{flexDirection:"row",alignItems:"center",gap:5,backgroundColor:C.card,borderRadius:12,paddingHorizontal:8,paddingVertical:5},
  inboxStatusDot:{width:8,height:8,borderRadius:4,backgroundColor:"#28d17c"},
  inboxStatusText:{color:C.gray,fontSize:10,fontWeight:"700"},
  inboxBack:{color:C.magenta,fontSize:34,marginRight:14},
  inboxTitle:{color:C.white,fontSize:21,fontWeight:"900"},
  inboxList:{paddingBottom:28},
  inboxSearchWrap:{marginHorizontal:16,marginBottom:10,flexDirection:"row",alignItems:"center",backgroundColor:C.card,borderRadius:13,paddingHorizontal:12},
  inboxSearchInput:{flex:1,color:C.white,paddingVertical:11,fontSize:14},
  inboxSearchClose:{color:C.gray,fontSize:18,padding:8},
  inboxPeopleSection:{paddingTop:10,paddingBottom:16},
  inboxPeopleHeading:{paddingHorizontal:18,flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:12},
  inboxSectionTitle:{color:C.white,fontSize:15,fontWeight:"900"},
  inboxSectionHint:{color:C.gray,fontSize:11},
  inboxPeopleRow:{paddingHorizontal:14,gap:13},
  inboxPersonItem:{width:76,alignItems:"center"},
  inboxCreateCircle:{width:62,height:62,borderRadius:31,backgroundColor:C.card2,borderWidth:1.5,borderColor:C.magenta,alignItems:"center",justifyContent:"center"},
  inboxCreatePlus:{color:C.magenta,fontSize:34,lineHeight:38},
  inboxStoryRing:{width:68,height:68,borderRadius:34,borderWidth:2.5,borderColor:C.magenta,alignItems:"center",justifyContent:"center"},
  inboxPersonAvatar:{width:58,height:58,borderRadius:29,backgroundColor:C.card2,alignItems:"center",justifyContent:"center",overflow:"hidden"},
  inboxPersonAvatarImage:{width:58,height:58,borderRadius:29},
  inboxPersonFallback:{fontSize:23},
  inboxPersonName:{color:C.white,fontSize:11,fontWeight:"700",marginTop:7,maxWidth:74,textAlign:"center"},
  inboxFilters:{flexDirection:"row",alignItems:"center",paddingHorizontal:14,paddingVertical:12,gap:8,borderBottomWidth:1,borderBottomColor:"#302b40"},
  inboxFilterChip:{backgroundColor:C.card,borderRadius:13,paddingHorizontal:16,paddingVertical:10},
  inboxFilterActive:{backgroundColor:"#263c4b"},
  inboxFilterText:{color:C.white,fontSize:13,fontWeight:"700"},
  inboxFilterTextActive:{color:"#67d7f0"},
  inboxFilterIcon:{marginLeft:"auto",width:38,height:38,alignItems:"center",justifyContent:"center"},
  inboxFilterIconText:{color:C.white,fontSize:25},
  inboxRequestRow:{flexDirection:"row",alignItems:"flex-start",paddingHorizontal:17,paddingVertical:14,borderBottomWidth:1,borderBottomColor:"#242032",gap:12},
  inboxRequestActions:{flexDirection:"row",gap:9,marginTop:10},
  inboxAcceptButton:{backgroundColor:C.magenta,borderRadius:9,paddingHorizontal:15,paddingVertical:8},
  inboxAcceptText:{color:"#fff",fontSize:12,fontWeight:"900"},
  inboxIgnoreButton:{backgroundColor:C.card2,borderRadius:9,paddingHorizontal:15,paddingVertical:8},
  inboxIgnoreText:{color:C.white,fontSize:12,fontWeight:"800"},
  inboxChatRow:{flexDirection:"row",alignItems:"center",paddingHorizontal:17,paddingVertical:14,borderBottomWidth:1,borderBottomColor:"#242032",gap:12},
  inboxAvatar:{width:58,height:58,borderRadius:29,backgroundColor:C.card2,alignItems:"center",justifyContent:"center",overflow:"hidden"},
  inboxAvatarImage:{width:58,height:58,borderRadius:29},
  inboxChatName:{color:C.white,fontSize:15,fontWeight:"800"},
  inboxPreview:{color:C.gray,fontSize:12,marginTop:5},
  inboxChatMeta:{alignItems:"flex-end",gap:7},
  inboxUnreadDot:{width:9,height:9,borderRadius:5,backgroundColor:C.magenta},
  inboxTime:{color:C.gray,fontSize:10},
  inboxEmpty:{alignItems:"center",paddingHorizontal:28,paddingVertical:55},
  inboxEmptyIcon:{color:C.magenta,fontSize:42,marginBottom:10},
  inboxEmptyTitle:{color:C.white,fontSize:16,fontWeight:"900"},
  inboxEmptyText:{color:C.gray,fontSize:12,textAlign:"center",marginTop:7,lineHeight:18},
  inboxChatRow:{flexDirection:"row",alignItems:"center",paddingVertical:13,borderBottomWidth:1,borderBottomColor:"#302b40",gap:12},
  inboxAvatar:{width:46,height:46,borderRadius:23,backgroundColor:C.card2,alignItems:"center",justifyContent:"center",overflow:"hidden"},
  inboxAvatarImage:{width:46,height:46,borderRadius:23},
  inboxChatName:{color:C.white,fontSize:14,fontWeight:"800"},
  inboxPreview:{color:C.gray,fontSize:12,marginTop:5},
  inboxTime:{color:C.gray,fontSize:10},
  messageList:{flex:1},
  messageListContent:{padding:14,gap:12,flexGrow:1,justifyContent:"flex-end"},
  messageBubble:{maxWidth:"88%",padding:11,borderRadius:15},
  myMessageBubble:{alignSelf:"flex-end",backgroundColor:"#472044"},
  theirMessageBubble:{alignSelf:"flex-start",backgroundColor:C.card},
  messageVideoCard:{flexDirection:"row",alignItems:"center",gap:10,backgroundColor:"#161622",borderRadius:11,padding:10,minWidth:210},
  messageVideoIcon:{color:C.magenta,fontSize:25},
  messageVideoCreator:{color:C.white,fontWeight:"900",fontSize:12},
  messageVideoCaption:{color:C.gray,fontSize:11,marginTop:4},
  inboxMediaCard:{width:240,maxWidth:"100%",marginTop:3},
  inboxMediaPreview:{width:240,height:220,borderRadius:11,backgroundColor:"#090910"},
  inboxMediaActions:{flexDirection:"row",gap:8,marginTop:7},
  inboxMediaAction:{backgroundColor:"#30263c",paddingHorizontal:11,paddingVertical:7,borderRadius:9},
  inboxMediaActionText:{color:C.white,fontSize:11,fontWeight:"800"},
  inboxMediaDraftRow:{flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:14,paddingTop:8},
  inboxMediaDraftImage:{width:54,height:54,borderRadius:8},
  inboxMediaDraftVideo:{width:54,height:54,borderRadius:8,backgroundColor:"#30263c",alignItems:"center",justifyContent:"center"},
  inboxPlusButton:{width:42,height:42,borderRadius:21,backgroundColor:C.card2,alignItems:"center",justifyContent:"center"},
  inboxPlusText:{color:C.white,fontSize:28,fontWeight:"500",lineHeight:30},
  messageText:{color:C.white,fontSize:14,marginTop:7},
  messageTime:{color:"#aaa",fontSize:9,textAlign:"right",marginTop:7},
  messageComposer:{flexDirection:"row",alignItems:"center",paddingHorizontal:12,paddingVertical:9,borderTopWidth:1,borderTopColor:"#302b40",gap:8},
  callHeaderButton:{width:34,height:34,borderRadius:17,backgroundColor:"#30203d",borderWidth:1,borderColor:C.magenta,alignItems:"center",justifyContent:"center"},
  callHeaderIcon:{color:C.magenta,fontSize:17,fontWeight:"900"},
  voiceRecordButton:{width:38,height:38,borderRadius:19,backgroundColor:C.card2,alignItems:"center",justifyContent:"center"},
  voiceRecordButtonActive:{backgroundColor:C.pink},
  voiceRecordIcon:{color:C.white,fontSize:19,fontWeight:"900"},
  inboxVoiceCard:{minWidth:200,backgroundColor:"#30263c",borderRadius:12,paddingHorizontal:8,marginTop:4},
  callModal:{flex:1,backgroundColor:"#100019",paddingHorizontal:18,paddingTop:14,paddingBottom:12,justifyContent:"space-between",alignItems:"center"},
  callVideoStage:{flex:1,width:"100%",minHeight:0,justifyContent:"center",alignItems:"center",gap:12},
  callRemoteView:{width:"100%",height:"100%",backgroundColor:"#21172d",borderRadius:18,overflow:"hidden"},
  callLocalView:{position:"absolute",right:14,top:18,width:108,height:150,borderRadius:14,overflow:"hidden",backgroundColor:"#30263c",zIndex:5},
  callAvatar:{width:112,height:112,borderRadius:56,backgroundColor:"#30263c",alignItems:"center",justifyContent:"center",borderWidth:2,borderColor:C.magenta,overflow:"hidden"},
  callAvatarImage:{width:"100%",height:"100%",borderRadius:56},
  callVideoPlaceholder:{...StyleSheet.absoluteFillObject,alignItems:"center",justifyContent:"center",backgroundColor:"#21162b"},
  callPlaceholderImage:{width:112,height:112,borderRadius:56,borderWidth:2,borderColor:C.magenta,marginBottom:14},
  inboxCallEvent:{minWidth:190,flexDirection:"row",alignItems:"center",gap:12,backgroundColor:"#30263c",borderRadius:13,padding:12,marginTop:4},
  inboxCallEventTitle:{color:C.white,fontSize:14,fontWeight:"900"},
  inboxCallEventSub:{color:C.gray,fontSize:11,marginTop:4},
  callName:{color:C.white,fontSize:22,fontWeight:"900",marginTop:16},
  callStatus:{color:C.gray,fontSize:13,marginTop:8},
  callChatPanel:{width:"100%",height:174,backgroundColor:"#21172d",borderRadius:14,borderWidth:1,borderColor:"#56345f",paddingHorizontal:10,paddingTop:7,paddingBottom:8},
  callChatHeader:{height:25,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  callChatTitle:{color:C.white,fontSize:12,fontWeight:"900"},
  callChatClose:{color:C.white,fontSize:24,lineHeight:24,paddingHorizontal:5},
  callChatList:{flex:1},
  callChatBubble:{maxWidth:"85%",paddingHorizontal:9,paddingVertical:5,borderRadius:10,marginVertical:3},
  callChatMine:{alignSelf:"flex-end",backgroundColor:"#6b285c"},
  callChatTheirs:{alignSelf:"flex-start",backgroundColor:"#393047"},
  callChatSender:{fontSize:9,color:"#e9a6df",fontWeight:"800",marginBottom:2},
  callChatText:{fontSize:12,color:C.white},
  callChatEmpty:{fontSize:11,color:C.gray,textAlign:"center",marginTop:15},
  callChatComposer:{flexDirection:"row",alignItems:"center",gap:7,paddingTop:5},
  callChatInput:{flex:1,height:34,borderRadius:17,backgroundColor:"#30263c",paddingHorizontal:12,color:C.white,fontSize:12},
  callChatSend:{height:34,paddingHorizontal:13,borderRadius:17,backgroundColor:C.pink,alignItems:"center",justifyContent:"center"},
  callChatSendText:{fontSize:11,color:"#fff",fontWeight:"900"},
  callControls:{width:"100%",flexDirection:"row",justifyContent:"center",alignItems:"center",gap:10,paddingTop:10,paddingBottom:4},
  callControl:{width:60,height:60,borderRadius:30,backgroundColor:"#30263c",alignItems:"center",justifyContent:"center"},
  callControlText:{color:C.white,fontSize:12,fontWeight:"800",marginTop:4},
  callEndControl:{backgroundColor:C.pink},
  callAcceptControl:{backgroundColor:C.green},
  messageComposerInput:{flex:1,minHeight:42,maxHeight:100,backgroundColor:C.card,borderRadius:20,paddingHorizontal:14,paddingVertical:9,color:C.white,fontSize:14},
  messageSendButton:{backgroundColor:"#d92f4b",borderRadius:18,paddingHorizontal:15,paddingVertical:11},
  messageSendText:{color:C.white,fontSize:12,fontWeight:"900"},
  shareModalRoot:{flex:1,justifyContent:"flex-end"},
  shareBackdrop:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(0,0,0,0.65)"},
  shareSheet:{backgroundColor:"#fff",borderTopLeftRadius:28,borderTopRightRadius:28,paddingHorizontal:16,paddingTop:14,paddingBottom:28,height:"88%",maxHeight:"88%"},
  tiktokShareHeader:{height:42,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  shareSearchIcon:{fontSize:32,color:"#111",width:38},
  tiktokShareTitle:{fontSize:20,fontWeight:"900",color:"#111"},
  tiktokShareClose:{fontSize:34,color:"#111",width:38,textAlign:"right"},
  tiktokSearchInput:{height:40,backgroundColor:"#f3f3f3",borderRadius:10,paddingHorizontal:14,color:"#111",marginTop:6,marginBottom:10},
  shareFriendsRow:{gap:14,paddingVertical:8,minHeight:112},
  shareFriend:{width:76,alignItems:"center",gap:7},
  shareFriendAvatar:{width:68,height:68,borderRadius:34},
  shareFriendAvatarFallback:{width:68,height:68,borderRadius:34,backgroundColor:"#e6e6e6",alignItems:"center",justifyContent:"center"},
  shareFriendName:{color:"#111",fontSize:12,maxWidth:76,textAlign:"center"},
  shareDivider:{height:1,backgroundColor:"#e7e7e7",marginVertical:10},
  shareActionRow:{flexDirection:"row",justifyContent:"space-between",gap:5,marginVertical:12},
  shareActionItem:{flex:1,alignItems:"center",minWidth:0,gap:7},
  shareActionCircle:{width:54,height:54,borderRadius:27,alignItems:"center",justifyContent:"center"},
  shareActionGlyph:{fontSize:29,color:"#fff",fontWeight:"700"},
  shareActionLabel:{fontSize:10,color:"#111",textAlign:"center"},
  shareUtilityCircle:{width:54,height:54,borderRadius:27,backgroundColor:"#f1f1f1",alignItems:"center",justifyContent:"center"},
  shareUtilityGlyph:{fontSize:23,color:"#555",fontWeight:"800"},
  shareMessageInput:{height:42,borderRadius:10,backgroundColor:"#f4f4f4",paddingHorizontal:12,color:"#111",marginTop:8},
  shareSheetScroll:{flex:1},
  shareSheetScrollContent:{flexGrow:1,paddingBottom:32},
  shareSheetHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:10},
  shareSheetTitle:{color:C.white,fontSize:19,fontWeight:"900"},
  shareClose:{color:C.white,fontSize:30},
  recipientRow:{flexDirection:"row",alignItems:"center",paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#302b40",gap:10},
  recipientName:{color:C.white,fontSize:14,fontWeight:"700",flex:1},
  recipientSend:{color:C.magenta,fontSize:13,fontWeight:"900"}
});
const authDesign = StyleSheet.create({

    signupScreen:{flex:1,backgroundColor:"#332fc9"},
    signupScrollContent:{flexGrow:1,paddingHorizontal:0,paddingTop:0,paddingBottom:0},
    signupPage:{flexGrow:1,backgroundColor:"#332fc9"},
    signupHero:{height:326,overflow:"hidden",backgroundColor:"#3430c9",paddingHorizontal:25,paddingTop:42,paddingBottom:56,justifyContent:"space-between"},
    signupWaveOne:{position:"absolute",width:650,height:310,borderRadius:220,backgroundColor:"#4944d9",top:-174,right:-220,transform:[{rotate:"-24deg"}]},
    signupWaveTwo:{position:"absolute",width:650,height:240,borderRadius:190,backgroundColor:"#6964e8",top:-112,right:-230,transform:[{rotate:"-24deg"}],opacity:0.98},
    signupWaveThree:{position:"absolute",width:640,height:172,borderRadius:150,backgroundColor:"#9b72e8",top:-43,right:-255,transform:[{rotate:"-24deg"}],opacity:0.94},
    signupWaveFour:{position:"absolute",width:620,height:112,borderRadius:120,backgroundColor:"#d77edc",top:18,right:-278,transform:[{rotate:"-24deg"}],opacity:0.86},
    signupWaveFive:{position:"absolute",width:590,height:65,borderRadius:90,backgroundColor:"#a7a0ff",top:70,right:-280,transform:[{rotate:"-24deg"}],opacity:0.78},
    signupBrandRow:{flexDirection:"row",alignItems:"center",gap:9,zIndex:2},
    signupBack:{width:30,height:36,alignItems:"flex-start",justifyContent:"center"},
    signupLogo:{width:34,height:34},
    signupBrandCopy:{justifyContent:"center"},
    signupBrandTitle:{color:"#fff",fontSize:12,fontWeight:"900",letterSpacing:0.9},
    signupTagline:{color:"#f6c8f0",fontSize:7,fontWeight:"900",letterSpacing:1,marginTop:3},
    newYearWrap:{height:112,marginTop:4,marginBottom:0,alignItems:"center",justifyContent:"center",position:"relative"},
    newYearOrbit:{position:"absolute",width:236,height:70,borderRadius:38,borderWidth:2,borderColor:"#f8c65b",borderTopColor:"#fff0a0",borderBottomColor:"#ff4fc8",shadowColor:"#ffbd45",shadowOpacity:0.9,shadowRadius:12,elevation:7},
    newYearCopy:{alignItems:"center",justifyContent:"center",zIndex:2},
    newYearDigits:{color:"#ffe08a",fontSize:48,lineHeight:53,fontWeight:"900",letterSpacing:2,textShadowColor:"#ff9d22",textShadowOffset:{width:1,height:3},textShadowRadius:10},
    newYearGreeting:{color:"#fff0bd",fontSize:12,fontWeight:"900",letterSpacing:2.2,marginTop:0,textShadowColor:"#ff4fc8",textShadowRadius:9},
    newYearPlusCard:{position:"absolute",right:"13%",top:2,width:35,height:35,borderRadius:9,alignItems:"center",justifyContent:"center",backgroundColor:"#8a36d9",borderWidth:1.5,borderColor:"#ffd66e",shadowColor:"#ff4fc8",shadowOpacity:0.9,shadowRadius:9,elevation:8},
    newYearPlus:{color:"#fff",fontSize:25,lineHeight:29,fontWeight:"900",textShadowColor:"#ffd66e",textShadowRadius:5},
    signupHeroCopy:{zIndex:2,marginBottom:0},
    signupHeroTitle:{color:"#fff",fontSize:36,lineHeight:43,fontWeight:"400",letterSpacing:-0.8},
    signupHeroText:{color:"#f0eaff",fontSize:12,marginTop:7,fontWeight:"500"},
    signupCard:{flexGrow:1,marginTop:-35,marginHorizontal:0,zIndex:3,backgroundColor:"#fff",borderTopLeftRadius:36,borderTopRightRadius:36,borderBottomLeftRadius:0,borderBottomRightRadius:0,paddingHorizontal:25,paddingTop:27,paddingBottom:32,minHeight:560,shadowColor:"#17104b",shadowOpacity:0.18,shadowRadius:18,elevation:10},
    signupFormTitle:{color:"#171525",fontSize:22,fontWeight:"900",letterSpacing:-0.3},
    signupFormHint:{color:"#858294",fontSize:11,marginTop:4,marginBottom:13},
    signupFieldRow:{height:51,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:"#e7e5ee",backgroundColor:"#fff",marginBottom:7,paddingHorizontal:3},
    signupFieldInput:{flex:1,color:"#191727",fontSize:13,paddingVertical:8},
    signupButton:{height:49,borderRadius:11,backgroundColor:"#5142dc",alignItems:"center",justifyContent:"center",marginTop:13,shadowColor:"#5142dc",shadowOpacity:0.24,shadowRadius:9,elevation:4},
    signupButtonText:{color:"#fff",fontSize:14,fontWeight:"800",letterSpacing:0.2},
    signupDivider:{flexDirection:"row",alignItems:"center",gap:10,marginTop:19},
    signupDividerLine:{height:1,flex:1,backgroundColor:"#e5e3eb"},
    signupOr:{color:"#858294",fontSize:10,fontWeight:"600"},
    signupSocialRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:15,gap:8},
    signupSocialIcon:{width:40,height:40,borderRadius:20,backgroundColor:"#fff",borderWidth:1,borderColor:"#eeedf3",alignItems:"center",justifyContent:"center"},
    signupLoginAction:{marginTop:21,alignItems:"center"},
    signupLoginLink:{color:"#777587",fontSize:11,fontWeight:"600",textAlign:"center"},
    signupLoginAccent:{color:"#5146cf",fontWeight:"900"},
    signupFooter:{color:"#aaa7b6",fontSize:9,textAlign:"center",marginTop:17,lineHeight:14},
    screen:{flex:1,backgroundColor:"#000000"},
    scrollContent:{flexGrow:1,justifyContent:"center",paddingHorizontal:18,paddingTop:18,paddingBottom:28},
    brand:{alignItems:"center",marginBottom:17},
    logo:{width:58,height:58,marginBottom:5},
    brandTitle:{color:"#ffffff",fontSize:20,fontWeight:"900",letterSpacing:1.5},
    brandTagline:{color:"#00d9e8",fontSize:10,fontWeight:"800",letterSpacing:2,marginTop:4},
    panel:{width:"100%",minHeight:470,borderWidth:2,borderColor:"#00d9e8",borderRadius:4,overflow:"hidden",backgroundColor:"#19182c",shadowColor:"#00d9e8",shadowOpacity:0.55,shadowRadius:14,elevation:8},
    cyanSlant:{position:"absolute",top:-110,right:-115,width:245,height:690,backgroundColor:"#00bfcf",transform:[{rotate:"-28deg"}],opacity:0.95},
    panelContent:{flex:1,minHeight:466,flexDirection:"row",paddingVertical:24,paddingLeft:20,paddingRight:10},
    formColumn:{width:"76%",zIndex:2,justifyContent:"center"},
    formTitle:{color:"#ffffff",fontSize:24,fontWeight:"900",marginBottom:20},
    helper:{color:"#c1c4d1",fontSize:12,lineHeight:18,marginBottom:15},
    emailLabel:{color:"#00d9e8",fontSize:9,fontWeight:"900",letterSpacing:1.2,marginBottom:8,marginTop:2},
    fieldRow:{height:47,flexDirection:"row",alignItems:"center",borderBottomWidth:1.5,borderBottomColor:"#a8a8b6",marginBottom:14,paddingHorizontal:2},
    fieldInput:{flex:1,color:"#ffffff",fontSize:13,paddingVertical:8},
    cyanButton:{height:43,borderRadius:24,backgroundColor:"#00c7d8",borderWidth:1,borderColor:"#61f5ff",alignItems:"center",justifyContent:"center",marginTop:9,shadowColor:"#00d9e8",shadowOpacity:0.4,shadowRadius:7,elevation:4},
    cyanButtonText:{color:"#ffffff",fontSize:13,fontWeight:"900",letterSpacing:0.3},
    outlineButton:{height:42,borderRadius:22,borderWidth:1,borderColor:"#00d9e8",alignItems:"center",justifyContent:"center",marginTop:12,backgroundColor:"rgba(0,0,0,0.22)"},
    outlineButtonText:{color:"#ffffff",fontWeight:"800",fontSize:13},
    linkText:{color:"#00e6f2",fontSize:10,fontWeight:"800",textAlign:"center",marginTop:12},
    socialDivider:{flexDirection:"row",alignItems:"center",gap:8,marginTop:16},
    dividerLine:{height:1,flex:1,backgroundColor:"rgba(255,255,255,0.35)"},
    orText:{color:"#c6c6d0",fontSize:9,fontWeight:"800"},
    socialRow:{flexDirection:"row",gap:9,marginTop:11},
    socialButton:{flex:1,minHeight:37,borderRadius:9,backgroundColor:"rgba(255,255,255,0.95)",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6},
    socialText:{color:"#202033",fontSize:10,fontWeight:"900"},
    welcomeSide:{position:"absolute",right:0,top:0,bottom:0,width:"27%",justifyContent:"center",alignItems:"center",paddingHorizontal:2},
    welcomeSideText:{color:"#ffffff",fontSize:14,fontWeight:"900",textAlign:"center",lineHeight:19,textShadowColor:"#006a75",textShadowRadius:5},
    footer:{color:"#9292a3",fontSize:10,textAlign:"center",marginTop:14}
});
let styles=createStyles();

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}
