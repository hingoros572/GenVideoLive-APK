import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Audio } from "expo-av";
import GIFT_SOUND from "./assets/sounds/gift-chime.wav";

const PINK = "#ff315f";
const GOLD = "#e7b94b";
const GIFTS = [
  { id:"diamond", emoji:"💎", name:"Diamond", coins:10, category:"Popular", color:"#43c8ff", effect:"sparkle" },
  { id:"megaphone", emoji:"📣", name:"Megaphone", coins:20, category:"Popular", color:"#ff9d42", effect:"wave" },
  { id:"bird", emoji:"🐦", name:"Bird", coins:30, category:"Popular", color:"#65d6a6", effect:"float" },
  { id:"rose", emoji:"🌹", name:"Rose", coins:50, category:"Popular", color:"#ff5d83", effect:"petals" },
  { id:"heart", emoji:"❤️", name:"Heart", coins:100, category:"Popular", color:"#ff416c", effect:"pulse" },
  { id:"bunny", emoji:"🐰", name:"Bunny", coins:150, category:"Popular", color:"#e9a8ff", effect:"bounce" },
  { id:"crown", emoji:"👑", name:"Crown", coins:300, category:"Premium", color:"#ffd34e", effect:"shine" },
  { id:"car", emoji:"🏎️", name:"Car", coins:600, category:"Premium", color:"#ff8a45", effect:"speed" },
  { id:"rocket", emoji:"🚀", name:"Rocket", coins:1200, category:"Premium", color:"#8b83ff", effect:"launch" },
  { id:"castle", emoji:"🏰", name:"Castle", coins:6000, category:"Premium", color:"#c7a6ff", effect:"glow" },
  { id:"king", emoji:"🤴", name:"King", coins:12000, category:"Premium", color:"#f6ca55", effect:"royal" },
  { id:"lion", emoji:"🦁", name:"Lion", coins:99999, category:"Luxury", color:"#ffb02e", effect:"legendary" }
];

const formatCoins = value => Number(value || 0).toLocaleString("en-US");

export default function LiveGiftingPage({ onClose, onSend, coinBalance = 0, onNeedCoins, initialGift = "rose" }) {
  const [selectedId, setSelectedId] = useState(initialGift);
  const [category, setCategory] = useState("All");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const previewScale = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0.35)).current;
  const soundRef = useRef(null);
  const selectedGift = useMemo(() => GIFTS.find(g => g.id === selectedId) || GIFTS[3], [selectedId]);
  const visibleGifts = useMemo(() => category === "All" ? GIFTS : GIFTS.filter(g => g.category === category), [category]);

  useEffect(() => {
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 850, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0.35, duration: 850, useNativeDriver: true })
    ]));
    pulse.start();
    let alive = true;
    Audio.Sound.createAsync(GIFT_SOUND, { shouldPlay:false, volume:0.82 })
      .then(({ sound }) => { if (alive) soundRef.current = sound; else sound.unloadAsync(); })
      .catch(() => {});
    return () => {
      alive = false;
      pulse.stop();
      if (soundRef.current) { soundRef.current.unloadAsync().catch(() => {}); soundRef.current = null; }
    };
  }, [glow]);

  const chooseGift = gift => {
    setSelectedId(gift.id);
    setNotice("");
    previewScale.setValue(0.72);
    Animated.spring(previewScale, { toValue:1, speed:15, bounciness:12, useNativeDriver:true }).start();
  };

  const playGiftSound = async () => {
    try {
      if (!soundRef.current) return;
      await soundRef.current.setPositionAsync(0);
      await soundRef.current.replayAsync();
    } catch (_) {}
  };

  const sendSelectedGift = async () => {
    if (sending) return;
    if (Number(coinBalance) < selectedGift.coins) {
      setNotice("Coins kam hain. Wallet se coins add karein.");
      if (onNeedCoins) onNeedCoins(selectedGift);
      else Alert.alert("Insufficient coins", "Is gift ke liye " + formatCoins(selectedGift.coins) + " coins chahiye.");
      return;
    }
    if (typeof onSend !== "function") {
      Alert.alert("Gifting setup", "Gift sending ko Live Screen ke wallet/backend se connect karna abhi baqi hai.");
      return;
    }
    setSending(true);
    setNotice("");
    try {
      const result = await onSend(selectedGift);
      if (result === false || result?.success === false) throw new Error(result?.message || "Gift send nahi hua.");
      await playGiftSound();
      setNotice(selectedGift.name + " gift successfully sent!");
      previewScale.setValue(0.65);
      Animated.sequence([
        Animated.spring(previewScale, { toValue:1.35, speed:12, bounciness:14, useNativeDriver:true }),
        Animated.spring(previewScale, { toValue:1, speed:16, bounciness:8, useNativeDriver:true })
      ]).start();
    } catch (error) {
      Alert.alert("Gift", error?.message || "Gift send nahi hua. Dobara try karein.");
    } finally {
      setSending(false);
    }
  };

  const categories = ["All", "Popular", "Premium", "Luxury"];

  return (
    <View style={{ flex:1, backgroundColor:"#10101a", paddingTop:10 }}>
      <View style={{ flexDirection:"row", alignItems:"center", paddingHorizontal:16, paddingBottom:12 }}>
        <TouchableOpacity onPress={onClose} style={{ width:40, height:40, borderRadius:20, backgroundColor:"#252538", alignItems:"center", justifyContent:"center" }}>
          <Text style={{ color:"#fff", fontSize:27, lineHeight:30 }}>‹</Text>
        </TouchableOpacity>
        <View style={{ flex:1, alignItems:"center" }}>
          <Text style={{ color:"#fff", fontSize:19, fontWeight:"900" }}>LIVE GIFTING</Text>
          <Text style={{ color:"#aaaabd", fontSize:10, marginTop:2 }}>Send love to your creator</Text>
        </View>
        <View style={{ minWidth:76, paddingHorizontal:10, paddingVertical:8, borderRadius:18, backgroundColor:"#30283a", alignItems:"center" }}>
          <Text style={{ color:GOLD, fontSize:10, fontWeight:"800" }}>🪙 YOUR COINS</Text>
          <Text style={{ color:"#fff", fontSize:13, fontWeight:"900" }}>{formatCoins(coinBalance)}</Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal:14, paddingBottom:18 }}>
        <View style={{ backgroundColor:"#1c1c2b", borderRadius:20, padding:15, alignItems:"center", borderWidth:1, borderColor:"#49334e", overflow:"hidden" }}>
          <Animated.View style={{ position:"absolute", width:190, height:190, borderRadius:95, backgroundColor:selectedGift.color, opacity:glow, top:-75 }} />
          <Text style={{ color:"#c9b8d4", fontSize:10, fontWeight:"900", letterSpacing:2 }}>GIFT PREVIEW</Text>
          <Animated.View style={{ marginTop:12, width:112, height:112, borderRadius:56, backgroundColor:"#ffffff12", borderWidth:2, borderColor:selectedGift.color, alignItems:"center", justifyContent:"center", transform:[{scale:previewScale}] }}>
            <Text style={{ fontSize:64 }}>{selectedGift.emoji}</Text>
          </Animated.View>
          <Text style={{ color:"#fff", fontSize:18, fontWeight:"900", marginTop:10 }}>{selectedGift.name}</Text>
          <Text style={{ color:GOLD, fontSize:13, fontWeight:"900", marginTop:3 }}>🪙 {formatCoins(selectedGift.coins)} coins</Text>
          <Text style={{ color:"#bcb4c5", fontSize:10, marginTop:5 }}>Animated gift • Sound effect on successful send</Text>
        </View>

        <View style={{ flexDirection:"row", gap:8, marginTop:15, marginBottom:12 }}>
          {categories.map(item => (
            <TouchableOpacity key={item} onPress={() => setCategory(item)} style={{ flex:1, paddingVertical:9, borderRadius:18, backgroundColor:category===item?"#5a234c":"#242436", borderWidth:1, borderColor:category===item?PINK:"#38384b", alignItems:"center" }}>
              <Text style={{ color:"#fff", fontSize:10, fontWeight:"900" }}>{item}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={{ flexDirection:"row", flexWrap:"wrap", justifyContent:"space-between", rowGap:10 }}>
          {visibleGifts.map(gift => {
            const active = selectedId === gift.id;
            return (
              <TouchableOpacity key={gift.id} onPress={() => chooseGift(gift)} activeOpacity={0.82} style={{ width:"31.7%", minHeight:112, borderRadius:15, paddingVertical:10, paddingHorizontal:5, alignItems:"center", justifyContent:"center", backgroundColor:active?"#46203f":"#1c1c2b", borderWidth:active?2:1, borderColor:active?gift.color:"#343447" }}>
                <Text style={{ fontSize:34 }}>{gift.emoji}</Text>
                <Text numberOfLines={1} style={{ color:"#fff", fontSize:11, fontWeight:"900", marginTop:5 }}>{gift.name}</Text>
                <Text style={{ color:GOLD, fontSize:10, fontWeight:"900", marginTop:4 }}>🪙 {formatCoins(gift.coins)}</Text>
                {active && <View style={{ position:"absolute", top:5, right:6, width:7, height:7, borderRadius:4, backgroundColor:gift.color }} />}
              </TouchableOpacity>
            );
          })}
        </View>

        {!!notice && <Text style={{ color:notice.includes("successfully")?"#38d996":"#ff9cae", textAlign:"center", fontSize:11, fontWeight:"800", marginTop:14 }}>{notice}</Text>}

        <TouchableOpacity onPress={sendSelectedGift} disabled={sending} activeOpacity={0.85} style={{ marginTop:15, backgroundColor:sending?"#7c2946":PINK, borderRadius:28, paddingVertical:15, alignItems:"center", flexDirection:"row", justifyContent:"center", gap:9 }}>
          {sending ? <ActivityIndicator color="#fff" /> : <Text style={{ fontSize:18 }}>🎁</Text>}
          <Text style={{ color:"#fff", fontSize:15, fontWeight:"900" }}>{sending?"SENDING...":"SEND "+selectedGift.name.toUpperCase()+"  •  "+formatCoins(selectedGift.coins)+" COINS"}</Text>
        </TouchableOpacity>
        <Text style={{ color:"#858599", fontSize:10, textAlign:"center", marginTop:9 }}>Gift prices are shown in coins. Balance is checked before sending.</Text>
      </ScrollView>
    </View>
  );
}
