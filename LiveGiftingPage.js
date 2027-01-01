import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Image, ScrollView, Text, TouchableOpacity, View } from "react-native";
import GiftAnimationVideo from "./GiftAnimationVideo";
import LION_GIFT_VIDEO from "./assets/videos/lion-gift.webm";
import DRAGON_GIFT_VIDEO from "./assets/videos/dragon-gift.mp4";
import LINER_GIFT_VIDEO from "./assets/videos/liner-gift.mp4";
import GOLDEN_DRAGON_GIFT_VIDEO from "./assets/videos/golden-dragon-gift.webm";
import ROYAL_ELEPHANT_GIFT_VIDEO from "./assets/videos/royal-elephant-gift.webm";

const PINK = "#ff315f";
const GOLD = "#e7b94b";
import { LIVE_GIFTS as GIFTS } from "./src/wallet/giftCatalog";

const formatCoins = value => Number(value || 0).toLocaleString("en-US");
const DEMO_GIFTS = [
  { id:"demo_rose", name:"Demo Rose", emoji:"🌹", color:"#ff6b9d" },
  { id:"demo_heart", name:"Demo Heart", emoji:"💖", color:"#ff4f88" },
  { id:"demo_star", name:"Demo Star", emoji:"⭐", color:"#ffd45e" },
  { id:"demo_crown", name:"Demo Crown", emoji:"👑", color:"#e7b94b" },
  { id:"demo_diamond", name:"Demo Diamond", emoji:"💎", color:"#65d9ff" },
  { id:"demo_lion", name:"Lion / Sher", emoji:"🦁", color:"#e7b94b" },
  { id:"demo_liner", name:"Liner", emoji:"✈️", color:"#65d9ff" },
  { id:"demo_dragon", name:"Dragon", emoji:"🐉", color:"#ff704d" },
  { id:"demo_golden_dragon", name:"Golden Dragon", emoji:"🐲", color:"#f2bd45" },
  { id:"demo_royal_elephant", name:"Royal Elephant", emoji:"🐘", color:"#b9a4ff" }
];



export default function LiveGiftingPage({ onClose, onSend, onDemoGift, onPrepareGift, onPrepareDemoGift, coinBalance = 0, onNeedCoins, initialGift = "rose", embedded = false, recipientProfile = {} }) {
  const [selectedId, setSelectedId] = useState(initialGift);
  const [category, setCategory] = useState("All");
  const [demoMode, setDemoMode] = useState(false);
  const [selectedDemoId, setSelectedDemoId] = useState("demo_lion");
  const [demoVideoKey, setDemoVideoKey] = useState(0);
  const selectedDemo = DEMO_GIFTS.find(item => item.id === selectedDemoId) || DEMO_GIFTS[0];
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const previewScale = useRef(new Animated.Value(1)).current;
  const demoScale = useRef(new Animated.Value(1)).current;
  const demoY = useRef(new Animated.Value(0)).current;
  const demoRotate = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0.35)).current;
  const slideY = useRef(new Animated.Value(embedded?480:0)).current;
  const closingRef = useRef(false);
  const closeTimer = useRef(null);
  const closePanel = () => { if(closingRef.current)return; closingRef.current=true; if(embedded){Animated.timing(slideY,{toValue:480,duration:190,useNativeDriver:true}).start(()=>onClose?.());}else onClose?.(); };
  const selectedGift = useMemo(() => GIFTS.find(g => g.id === selectedId) || GIFTS[3], [selectedId]);
  const visibleGifts = useMemo(() => category === "All" ? GIFTS : GIFTS.filter(g => g.category === category), [category]);

  useEffect(() => {
    if(embedded) Animated.spring(slideY,{toValue:0,speed:20,bounciness:3,useNativeDriver:true}).start();
    return () => { if(closeTimer.current) clearTimeout(closeTimer.current); };
  }, []);

  useEffect(() => {
    demoScale.stopAnimation();
    demoY.stopAnimation();
    demoRotate.stopAnimation();
    demoScale.setValue(1);
    demoY.setValue(0);
    demoRotate.setValue(0);
    const premium = selectedGift.category === "Premium";
    const luxury = selectedGift.category === "Luxury";
    const motion = Animated.loop(Animated.sequence([
      Animated.parallel([
        Animated.timing(demoScale, { toValue: luxury ? 1.28 : premium ? 1.18 : 1.12, duration: 650, useNativeDriver: true }),
        Animated.timing(demoY, { toValue: luxury ? -18 : premium ? -12 : -7, duration: 650, useNativeDriver: true }),
        Animated.timing(demoRotate, { toValue: 1, duration: 650, useNativeDriver: true })
      ]),
      Animated.parallel([
        Animated.timing(demoScale, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(demoY, { toValue: 0, duration: 650, useNativeDriver: true }),
        Animated.timing(demoRotate, { toValue: 0, duration: 650, useNativeDriver: true })
      ])
    ]));
    motion.start();
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 850, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0.35, duration: 850, useNativeDriver: true })
    ]));
    pulse.start();
    return () => {
      pulse.stop();
      motion.stop();
    };
  }, [glow, selectedGift.id]);

  const chooseGift = gift => {
    setSelectedId(gift.id);
    setNotice("");
    previewScale.setValue(0.72);
    Animated.spring(previewScale, { toValue:1, speed:15, bounciness:12, useNativeDriver:true }).start();
  };

  const playDemoGift = () => {
    if (sending) return;
    if (selectedDemoId === "demo_lion" || selectedDemoId === "demo_dragon" || selectedDemoId === "demo_liner" || selectedDemoId === "demo_golden_dragon" || selectedDemoId === "demo_royal_elephant") setDemoVideoKey(value => value + 1);
    if (typeof onPrepareDemoGift === "function") { onPrepareDemoGift(selectedDemo); closePanel(); return; }
    if (typeof onDemoGift === "function") onDemoGift(selectedDemo);
    setNotice(selectedDemo.name + " ready · press Send in the comment box");
  };

  const sendSelectedGift = async () => {
    if (sending) return;
    if (typeof onPrepareGift === "function") { onPrepareGift(selectedGift); closePanel(); return; }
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
      setNotice(selectedGift.name + " gift successfully sent!");
      previewScale.setValue(0.65);
      Animated.sequence([
        Animated.spring(previewScale, { toValue:1.35, speed:12, bounciness:14, useNativeDriver:true }),
        Animated.spring(previewScale, { toValue:1, speed:16, bounciness:8, useNativeDriver:true })
      ]).start();
      closeTimer.current=setTimeout(closePanel,420);
    } catch (error) {
      Alert.alert("Gift", error?.message || "Gift send nahi hua. Dobara try karein.");
    } finally {
      setSending(false);
    }
  };

  const categories = ["All", "Popular", "Premium", "Luxury"];

  return (
    <Animated.View style={{ flexGrow:0, height:embedded?300:undefined, backgroundColor:"#10101a", paddingTop:10, borderRadius:16, borderWidth:embedded?1:0, borderColor:"#51412b", overflow:"hidden", transform:[{translateY:slideY}] }}>
      <View style={{ flexDirection:"row", alignItems:"center", paddingHorizontal:16, paddingBottom:12 }}>
        {embedded?<TouchableOpacity onPress={closePanel} style={{ width:34, height:34, borderRadius:17, backgroundColor:"#252538", alignItems:"center", justifyContent:"center" }}><Text style={{ color:"#fff", fontSize:22 }}>×</Text></TouchableOpacity>:<TouchableOpacity onPress={closePanel} style={{ width:40, height:40, borderRadius:20, backgroundColor:"#252538", alignItems:"center", justifyContent:"center" }}><Text style={{ color:"#fff", fontSize:27, lineHeight:30 }}>‹</Text></TouchableOpacity>}
        <View style={{ flex:1, alignItems:"center" }}>
          <Text style={{ color:"#fff", fontSize:embedded?16:19, fontWeight:"900" }}>LIVE GIFTING</Text>
          <Text style={{ color:"#aaaabd", fontSize:10, marginTop:2 }}>Send a gift without leaving LIVE</Text>
        </View>
        <View style={{ minWidth:76, paddingHorizontal:10, paddingVertical:8, borderRadius:18, backgroundColor:"#30283a", alignItems:"center" }}>
          <Text style={{ color:GOLD, fontSize:10, fontWeight:"800" }}>🪙 YOUR COINS</Text>
          <Text style={{ color:"#fff", fontSize:13, fontWeight:"900" }}>{formatCoins(coinBalance)}</Text>
        </View>
      </View>

      {embedded&&<View style={{marginHorizontal:14,marginBottom:8,padding:9,borderRadius:13,backgroundColor:"#1c1c2b",flexDirection:"row",alignItems:"center",gap:9,borderWidth:1,borderColor:"#574323"}}>
        {recipientProfile.image?<Image source={{uri:recipientProfile.image}} style={{width:42,height:42,borderRadius:21,backgroundColor:"#333"}}/>:<View style={{width:42,height:42,borderRadius:21,backgroundColor:"#343447",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:20}}>👤</Text></View>}
        <View style={{flex:1}}>
          <Text numberOfLines={1} style={{color:"#fff",fontWeight:"900",fontSize:13}}>{recipientProfile.name||"LIVE Creator"}</Text>
          <Text style={{color:GOLD,fontSize:10,fontWeight:"900",marginTop:2}}>GIFT LEVEL {recipientProfile.level!==undefined?recipientProfile.level:"—"}  ·  SCORE {recipientProfile.score!==undefined?formatCoins(recipientProfile.score):"—"}</Text>
          <View style={{height:5,backgroundColor:"#4a4030",borderRadius:5,marginTop:5,overflow:"hidden"}}><View style={{height:5,width:recipientProfile.score!==undefined&&Number(recipientProfile.nextLevelScore)>0?Math.min(100,Math.max(0,Number(recipientProfile.score)/Number(recipientProfile.nextLevelScore)*100))+"%":"0%",backgroundColor:GOLD,borderRadius:5}}/></View>
        </View>
      </View>}
      <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} style={embedded?{flex:1}:undefined} contentContainerStyle={{ paddingHorizontal:14, paddingBottom:18 }}>
        <View style={{ backgroundColor:"#1c1c2b", borderRadius:20, padding:embedded?10:15, alignItems:"center", borderWidth:1, borderColor:"#49334e", overflow:"hidden" }}>
          <Animated.View style={{ position:"absolute", width:190, height:190, borderRadius:95, backgroundColor:demoMode?selectedDemo.color:selectedGift.color, opacity:glow, top:-75 }} />
          <Text style={{ color:"#c9b8d4", fontSize:10, fontWeight:"900", letterSpacing:2 }}>{demoMode?"DEMO GIFT PREVIEW":"GIFT PREVIEW"}</Text>
          <Animated.View style={{ marginTop:12, width:112, height:112, borderRadius:56, backgroundColor:"#ffffff12", borderWidth:2, borderColor:demoMode?selectedDemo.color:selectedGift.color, alignItems:"center", justifyContent:"center", overflow:"hidden", transform:[{scale:previewScale}] }}>
            {demoMode && (selectedDemoId === "demo_lion" || selectedDemoId === "demo_dragon" || selectedDemoId === "demo_liner" || selectedDemoId === "demo_golden_dragon" || selectedDemoId === "demo_royal_elephant") ? <GiftAnimationVideo key={"demo-preview-"+demoVideoKey} source={selectedDemoId === "demo_royal_elephant" ? ROYAL_ELEPHANT_GIFT_VIDEO : selectedDemoId === "demo_golden_dragon" ? GOLDEN_DRAGON_GIFT_VIDEO : selectedDemoId === "demo_dragon" ? DRAGON_GIFT_VIDEO : selectedDemoId === "demo_liner" ? LINER_GIFT_VIDEO : LION_GIFT_VIDEO} shouldPlay isLooping isMuted resizeMode="contain" style={{width:104,height:104}} /> : !demoMode && (selectedGift.id === "lion" || selectedGift.id === "dragon" || selectedGift.id === "golden-dragon" || selectedGift.id === "royal-elephant") ? <GiftAnimationVideo source={selectedGift.id === "royal-elephant" ? ROYAL_ELEPHANT_GIFT_VIDEO : selectedGift.id === "golden-dragon" ? GOLDEN_DRAGON_GIFT_VIDEO : selectedGift.id === "dragon" ? DRAGON_GIFT_VIDEO : LION_GIFT_VIDEO} shouldPlay isLooping isMuted resizeMode="contain" style={{width:104,height:104}} /> : <Animated.Text style={{ fontSize:64, transform:[{translateY:demoY},{scale:demoScale},{rotate:demoRotate.interpolate({inputRange:[0,1],outputRange:["-7deg","7deg"]})}] }}>{demoMode?selectedDemo.emoji:selectedGift.emoji}</Animated.Text>}
          </Animated.View>
          <Text style={{ color:"#fff", fontSize:18, fontWeight:"900", marginTop:10 }}>{demoMode?selectedDemo.name:selectedGift.name}</Text>
          {demoMode?<Text style={{color:"#38d996",fontSize:11,fontWeight:"900",marginTop:3}}>FREE DEMO · NO COINS DEDUCTED</Text>:<Text style={{ color:GOLD, fontSize:13, fontWeight:"900", marginTop:3 }}>🪙 {formatCoins(selectedGift.coins)} coins</Text>}
        </View>

        <View style={{flexDirection:"row",gap:8,marginTop:embedded?8:15,marginBottom:10}}>
          <TouchableOpacity onPress={()=>setDemoMode(false)} style={{flex:1,paddingVertical:9,borderRadius:18,backgroundColor:!demoMode?"#5a234c":"#242436",borderWidth:1,borderColor:!demoMode?PINK:"#38384b",alignItems:"center"}}><Text style={{color:"#fff",fontSize:10,fontWeight:"900"}}>REAL GIFTS</Text></TouchableOpacity>
          <TouchableOpacity onPress={()=>{setDemoMode(true);setNotice("");}} style={{flex:1,paddingVertical:9,borderRadius:18,backgroundColor:demoMode?"#24523e":"#242436",borderWidth:1,borderColor:demoMode?"#38d996":"#38384b",alignItems:"center"}}><Text style={{color:"#fff",fontSize:10,fontWeight:"900"}}>✨ DEMO GIFTS (10)</Text></TouchableOpacity>
        </View>
        {!demoMode&&<View style={{ flexDirection:"row", gap:8, marginTop:0, marginBottom:12 }}>
          {categories.map(item => (
            <TouchableOpacity key={item} onPress={() => setCategory(item)} style={{ flex:1, paddingVertical:9, borderRadius:18, backgroundColor:category===item?"#5a234c":"#242436", borderWidth:1, borderColor:category===item?PINK:"#38384b", alignItems:"center" }}>
              <Text style={{ color:"#fff", fontSize:10, fontWeight:"900" }}>{item}</Text>
            </TouchableOpacity>
          ))}
        </View>}

        {demoMode && <Text style={{color:"#aaaabd",fontSize:10,textAlign:"center",marginBottom:7}}>Swipe up to view all 10 demo gifts</Text>}
        <View style={{ flexDirection:"row", flexWrap:"wrap", justifyContent:"space-between", rowGap:10 }}>
          {(demoMode?DEMO_GIFTS:visibleGifts).map(gift => {
            const active = demoMode ? selectedDemoId === gift.id : selectedId === gift.id;
            return (
              <TouchableOpacity key={gift.id} onPress={() => {if(demoMode){setSelectedDemoId(gift.id);setNotice("");}else chooseGift(gift);}} activeOpacity={0.82} style={{ width:"31.7%", minHeight:112, borderRadius:15, paddingVertical:10, paddingHorizontal:5, alignItems:"center", justifyContent:"center", backgroundColor:active?"#46203f":"#1c1c2b", borderWidth:active?2:1, borderColor:active?gift.color:"#343447" }}>
                {gift.id === "lion" || gift.id === "demo_lion" || gift.id === "dragon" || gift.id === "demo_dragon" || gift.id === "demo_liner" || gift.id === "golden-dragon" || gift.id === "demo_golden_dragon" || gift.id === "royal-elephant" || gift.id === "demo_royal_elephant" ? <GiftAnimationVideo source={gift.id === "dragon" || gift.id === "demo_dragon" ? DRAGON_GIFT_VIDEO : gift.id === "demo_liner" ? LINER_GIFT_VIDEO : gift.id === "royal-elephant" || gift.id === "demo_royal_elephant" ? ROYAL_ELEPHANT_GIFT_VIDEO : gift.id === "golden-dragon" || gift.id === "demo_golden_dragon" ? GOLDEN_DRAGON_GIFT_VIDEO : LION_GIFT_VIDEO} shouldPlay isLooping isMuted resizeMode="contain" style={{width:76,height:48}} /> : <Text style={{ fontSize:34 }}>{gift.emoji}</Text>}
                <Text numberOfLines={1} style={{ color:"#fff", fontSize:11, fontWeight:"900", marginTop:5 }}>{gift.name}</Text>
                {demoMode?<Text style={{color:"#38d996",fontSize:10,fontWeight:"900",marginTop:4}}>FREE DEMO</Text>:<Text style={{ color:GOLD, fontSize:10, fontWeight:"900", marginTop:4 }}>🪙 {formatCoins(gift.coins)}</Text>}
                {active && <View style={{ position:"absolute", top:5, right:6, width:7, height:7, borderRadius:4, backgroundColor:gift.color }} />}
              </TouchableOpacity>
            );
          })}
        </View>

        {!!notice && <Text style={{ color:notice.includes("successfully")?"#38d996":"#ff9cae", textAlign:"center", fontSize:11, fontWeight:"800", marginTop:14 }}>{notice}</Text>}

        <TouchableOpacity onPress={demoMode?playDemoGift:sendSelectedGift} disabled={sending} activeOpacity={0.85} style={{ marginTop:15, backgroundColor:sending?"#7c2946":PINK, borderRadius:28, paddingVertical:15, alignItems:"center", flexDirection:"row", justifyContent:"center", gap:9 }}>
          {sending ? <ActivityIndicator color="#fff" /> : <Text style={{ fontSize:18 }}>🎁</Text>}
          <Text style={{ color:"#fff", fontSize:15, fontWeight:"900" }}>{demoMode?"PLAY "+selectedDemo.name.toUpperCase()+" · FREE DEMO":sending?"SENDING...":"SEND "+selectedGift.name.toUpperCase()+"  •  "+formatCoins(selectedGift.coins)+" COINS"}</Text>
        </TouchableOpacity>
        <Text style={{ color:"#858599", fontSize:10, textAlign:"center", marginTop:9 }}>{demoMode?"Demo animations only. No wallet, coins, score or payment changes.":"Gift prices are shown in coins. Balance is checked before sending."}</Text>
      </ScrollView>
    </Animated.View>
  );
}
