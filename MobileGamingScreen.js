import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Audio, Video } from "expo-av";
import LION_GIFT_VIDEO from "./assets/videos/lion-gift.mp4";
import DRAGON_GIFT_VIDEO from "./assets/videos/dragon-gift.mp4";
import LINER_GIFT_VIDEO from "./assets/videos/liner-gift.mp4";
import GOLDEN_DRAGON_GIFT_VIDEO from "./assets/videos/golden-dragon-gift.mp4";
import { ActivityIndicator, Alert, Animated, Image, KeyboardAvoidingView, Platform, ScrollView, Share, Text, TextInput, TouchableOpacity, View } from "react-native";
import LiveGiftingPage from "./LiveGiftingPage";
import * as ScreenOrientation from "expo-screen-orientation";
import { LiveKitRoom, VideoTrack, useTracks, useRoomContext, isTrackReference } from "@livekit/react-native";
import { Track, RoomEvent, VideoPresets } from "livekit-client";

const API="https://gen-live-background-api.vercel.app";
const PINK="#ff315f", BG="#10101a", CARD="#1c1c2b", MUTED="#aaaabd";
function Button({title,onPress,color=PINK,disabled=false}){return <TouchableOpacity onPress={onPress} disabled={disabled} style={{backgroundColor:disabled?"#555568":color,padding:13,borderRadius:12,alignItems:"center",opacity:disabled?0.65:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{title}</Text></TouchableOpacity>;}
async function jsonResponse(response,label){const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{};}catch(_){throw new Error(label+" (HTTP "+response.status+"): invalid response.");}if(!response.ok)throw new Error(data.error||label);return data;}
function encode(value){return new TextEncoder().encode(JSON.stringify(value));}
function decode(value){try{return JSON.parse(new TextDecoder().decode(value));}catch(_){return null;}}
function parseMeta(value){try{return typeof value==="string"?JSON.parse(value||"{}"):(value||{});}catch(_){return {};}}

function FloatingLiveEvent({item,onDone}) {
 const rise=React.useRef(new Animated.Value(0)).current;
 const fade=React.useRef(new Animated.Value(1)).current;
 useEffect(()=>{const a=Animated.parallel([Animated.timing(rise,{toValue:1,duration:4200,useNativeDriver:true}),Animated.sequence([Animated.delay(3000),Animated.timing(fade,{toValue:0,duration:1100,useNativeDriver:true})])]);a.start(({finished})=>{if(finished)onDone(item.id);});return()=>a.stop();},[rise,fade,item.id,onDone]);
 return <Animated.View pointerEvents="none" style={{position:"absolute",left:item.left??8,bottom:item.bottom??3,maxWidth:"88%",opacity:fade,transform:[{translateY:rise.interpolate({inputRange:[0,1],outputRange:[0,-178]})},{scale:rise.interpolate({inputRange:[0,0.12,1],outputRange:[0.92,1,0.94]})}]}}>
  <View style={{flexDirection:"row",alignItems:"center",backgroundColor:item.kind==="gift"?"#382448ee":item.kind==="gift_comment"?"#4a1835ee":item.kind==="join"?"#183c32ee":"#10101aeb",borderColor:item.kind==="gift"?"#ffcf63":item.kind==="gift_comment"?"#ff4fc8":item.kind==="join"?"#38d996":"#ffffff55",borderWidth:1,borderRadius:22,paddingVertical:5,paddingHorizontal:8,gap:7}}>
   {item.image?<Image source={{uri:item.image}} style={{width:28,height:28,borderRadius:15,borderWidth:1,borderColor:"#ffd36a"}}/>:<View style={{width:28,height:28,borderRadius:15,backgroundColor:"#4a3b5c",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>{(item.name||"U").slice(0,1).toUpperCase()}</Text></View>}
   <View style={{flexShrink:1}}>
    <Text numberOfLines={1} style={{color:item.kind==="join"?"#62efb4":"#ffd36a",fontSize:10,fontWeight:"900"}}>{item.name||"Viewer"}{item.kind==="join"?" joined":item.demo?" · DEMO":""}</Text>
    {!!(item.text||item.kind==="gift")&&<Text numberOfLines={2} style={{color:item.kind==="gift_comment"?"#ff82c8":"#fff",fontSize:12,fontWeight:"800"}}>{item.kind==="gift"?(item.gift||"Gift")+" sent":item.text}</Text>}
   </View>
   {item.kind==="gift"&&<Animated.Text style={{fontSize:34,transform:[{scale:1.08}]}}>{item.emoji||"🎁"}</Animated.Text>}
  </View>
 </Animated.View>;
}

function FloatingGiftCelebration({item}) {
  const y=useRef(new Animated.Value(0)).current;
  const scale=useRef(new Animated.Value(0.94)).current;
  const opacity=useRef(new Animated.Value(0)).current;
  const spin=useRef(new Animated.Value(0)).current;
  const giftName=String(item.gift||"");
  const isLion=/lion|sher/i.test(giftName);
  const isDragon=/dragon/i.test(giftName);
  const isLiner=/liner/i.test(giftName);
  const isGoldenDragon=/golden dragon/i.test(giftName);
  useEffect(()=>{
    const ring=Animated.loop(Animated.timing(spin,{toValue:1,duration:2200,useNativeDriver:true}));
    ring.start();
    Animated.parallel([
      Animated.sequence([Animated.timing(opacity,{toValue:1,duration:180,useNativeDriver:true}),Animated.delay(isLiner?8000:Math.max(2500,Number(item.durationMs)||5000)),Animated.timing(opacity,{toValue:0,duration:350,useNativeDriver:true})]),
      Animated.spring(scale,{toValue:1,useNativeDriver:true}),
      Animated.timing(y,{toValue:-8,duration:isLiner?8000:Math.max(2500,Number(item.durationMs)||5000),useNativeDriver:true})
    ]).start();
    return()=>ring.stop();
  },[opacity,scale,y,spin]);
  const rotation=spin.interpolate({inputRange:[0,1],outputRange:["0deg","360deg"]});
  const isVideoGift=isLion||isDragon||isLiner||isGoldenDragon;
  return <Animated.View pointerEvents="none" style={{position:"absolute",left:0,right:0,bottom:0,alignItems:"center",opacity,transform:[{translateY:y},{scale}]}}>
    {isVideoGift?<View style={{width:300,height:205,alignItems:"center",justifyContent:"center",backgroundColor:"transparent"}}>
      <Animated.View style={{position:"absolute",width:286,height:176,borderRadius:1000,borderWidth:5,borderColor:"#ff315f",transform:[{rotate:rotation}]}}/>
      <Animated.View style={{position:"absolute",width:286,height:176,borderRadius:1000,borderWidth:3,borderTopColor:"#ffb02e",borderRightColor:"#38d996",borderBottomColor:"#36baff",borderLeftColor:"#ff4fc8",transform:[{rotate:rotation}]}}/>
      <Video source={isGoldenDragon?GOLDEN_DRAGON_GIFT_VIDEO:isLiner?LINER_GIFT_VIDEO:isDragon?DRAGON_GIFT_VIDEO:LION_GIFT_VIDEO} shouldPlay isLooping={false} isMuted={false} volume={1} resizeMode="contain" useNativeControls={false} style={{width:280,height:185,backgroundColor:"transparent"}}/>
    </View>:<Animated.Text style={{fontSize:64}}>{item.emoji||"🎁"}</Animated.Text>}
  </Animated.View>;
}function FloatingHeart({item}) {
 const y=React.useRef(new Animated.Value(0)).current;
 const opacity=React.useRef(new Animated.Value(1)).current;
 const scale=React.useRef(new Animated.Value(0.55)).current;
 useEffect(()=>{Animated.parallel([Animated.timing(y,{toValue:-125,duration:1500,useNativeDriver:true}),Animated.sequence([Animated.spring(scale,{toValue:1.15,useNativeDriver:true}),Animated.delay(650),Animated.timing(scale,{toValue:0.85,duration:400,useNativeDriver:true})]),Animated.sequence([Animated.delay(850),Animated.timing(opacity,{toValue:0,duration:600,useNativeDriver:true})])]).start();},[y,opacity,scale]);
 return <Animated.Text pointerEvents="none" style={{position:"absolute",bottom:0,fontSize:40,color:"#ff3b72",textShadowColor:"#ff4f8b",textShadowRadius:12,opacity,transform:[{translateX:item.x},{translateY:y},{scale}]}}>❤️</Animated.Text>;
}
function GamingRoom({active,user,username,profileImage,onEnd,onLeave}){
 const room=useRoomContext();
 const tracks=useTracks([Track.Source.ScreenShare]).filter(isTrackReference);
 const cameraTracks=useTracks([Track.Source.Camera]).filter(isTrackReference);
 const remote=Array.from(room.remoteParticipants.values());
 const [sharing,setSharing]=useState(false),[messages,setMessages]=useState([]),[likeCount,setLikeCount]=useState(Number(active?.likeCount)||0),[floatingEvents,setFloatingEvents]=useState([]),[heartEvents,setHeartEvents]=useState([]),[comment,setComment]=useState(""),[busy,setBusy]=useState(false),[giftOpen,setGiftOpen]=useState(false),[pendingGift,setPendingGift]=useState(null),[coinBalance,setCoinBalance]=useState(0),[giftNotice,setGiftNotice]=useState(""), [lionGiftKey,setLionGiftKey]=useState(0),[menuOpen,setMenuOpen]=useState(false),[micOn,setMicOn]=useState(active.role==="host"),[cameraOn,setCameraOn]=useState(false);
 const levelPulse=React.useRef(new Animated.Value(1)).current;
 const addFloating=useCallback(item=>setFloatingEvents(old=>[...old.slice(-4),{...item,id:Date.now()+Math.random(),left:8,bottom:3+((old.length%4)*39)}]),[]);
 const addHearts=useCallback(()=>{const id=Date.now()+Math.random();setHeartEvents(old=>[...old.slice(-5),{id,x:(Math.random()-.5)*64}]);setTimeout(()=>setHeartEvents(old=>old.filter(h=>h.id!==id)),1800);},[]);
 const lastTap=React.useRef(0);
 const handleGameDoubleTap=()=>{const now=Date.now();if(now-lastTap.current<330){lastTap.current=0;addHearts();setLikeCount(value=>value+1);send({type:"live_heart",name:username||"Viewer"}).catch(()=>{});}else{lastTap.current=now;}};
 const removeFloating=useCallback(id=>setFloatingEvents(old=>old.filter(x=>x.id!==id)),[]);

 useEffect(()=>{const loop=Animated.loop(Animated.sequence([Animated.timing(levelPulse,{toValue:1.07,duration:850,useNativeDriver:true}),Animated.timing(levelPulse,{toValue:1,duration:850,useNativeDriver:true})]));loop.start();return()=>loop.stop();},[levelPulse]);
 const isHost=active.role==="host";
 useEffect(()=>{let alive=true;const load=async()=>{if(!user?.id||!user?.token)return;try{const r=await fetch("https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app/wallets/"+encodeURIComponent(user.id)+".json?auth="+encodeURIComponent(user.token));const d=await r.json().catch(()=>null);if(alive&&r.ok)setCoinBalance(Math.max(0,Number(d?.coinsBalance??d?.coins??0)||0));}catch(_){}};load();return()=>{alive=false;};},[user?.id,user?.token]);
 const shareBroadcast=async()=>{try{await Share.share({message:"Gen Video Live par Mobile Gaming LIVE chal rahi hai! Join karein: "+active.roomName+"\
https://genvideolive.online"});}catch(e){Alert.alert("Share",e?.message||"Share nahi ho saka.");}};
 const sendGift=async(gift,commentText)=>{if(!user?.token||!active?.roomName)throw new Error("Login ya live session available nahi.");const requestId=("gift_"+Date.now()+"_"+Math.random().toString(36).slice(2,12)).replace(/[^A-Za-z0-9_-]/g,"_");const r=await fetch("https://asia-southeast1-gen-video-live.cloudfunctions.net/sendLiveGift",{method:"POST",headers:{"Authorization":"Bearer "+user.token,"Content-Type":"application/json"},body:JSON.stringify({roomName:active.roomName,giftId:gift.id,requestId})});const d=await r.json().catch(()=>({}));if(!r.ok||d.success!==true)throw new Error(d.error||"Gift send nahi hua.");setCoinBalance(Math.max(0,Number(d.senderBalance)||0));if(commentText)await send({type:"comment",name:username||"Viewer",image:profileImage||"",text:commentText,giftComment:true});await send({type:"live_gift",name:username||"Viewer",image:profileImage||"",gift:gift.name,emoji:gift.emoji||"🎁",giftId:gift.id,coins:gift.coins,receiptId:d.receiptId});addFloating({kind:"gift",name:username||"You",image:profileImage||"",gift:gift.name,emoji:gift.emoji||"🎁"});if(gift.id==="lion"||gift.id==="dragon"||gift.id==="golden-dragon")setLionGiftKey(value=>value+1);setGiftNotice((username||"You")+" sent "+gift.name+" 🎁");setTimeout(()=>setGiftNotice(""),2800);return {success:true};};

 const send=useCallback(async(message)=>room.localParticipant.publishData(encode(message),{reliable:true},"gvl-mobile-gaming"),[room]);
 useEffect(()=>{
  const onData=(payload,participant)=>{const m=decode(payload);const meta=parseMeta(participant?.metadata);const who=m?.name||participant?.name||"Viewer";const image=m?.image||meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||"";if(m?.type==="comment"||m?.type==="live_comment"){const item={id:Date.now()+Math.random(),name:who,text:m.text||""};setMessages(old=>[...old.slice(-35),item]);addFloating({kind:m.giftComment?"gift_comment":"comment",name:who,image,text:m.text||""});}if(m?.type==="live_demo_gift"){const gift=m.gift||"Demo Gift";if(/lion|sher|dragon|liner/i.test(gift))setLionGiftKey(value=>value+1);addFloating({kind:"gift",name:who,image,gift,emoji:m.emoji||"🎁",demo:true});setGiftNotice(who+" sent "+gift+" · DEMO");setTimeout(()=>setGiftNotice(""),2800);}if(m?.type==="live_gift"){if(m.giftId==="lion"||m.giftId==="dragon"||m.giftId==="golden-dragon")setLionGiftKey(value=>value+1);const gift=m.gift||"Gift";addFloating({kind:"gift",name:who,image,gift,emoji:m.emoji||"🎁"});addFloating({kind:"comment",name:who,image,text:"sent "+gift+" ×1"});setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:who,text:"sent "+gift+" 🎁"}]);setGiftNotice(who+" sent "+gift+" 🎁");setTimeout(()=>setGiftNotice(""),2800);}if(m?.type==="live_heart"){addHearts();setLikeCount(value=>value+1);}};
  room.on(RoomEvent.DataReceived,onData);return()=>room.off(RoomEvent.DataReceived,onData);
 },[room,addFloating,addHearts]);

 const ensureHostMic=useCallback(async()=>{if(!isHost)return true;try{const enabled=await room.localParticipant.setMicrophoneEnabled(true);if(enabled===false)throw new Error("Android ne microphone ko LIVE ke liye enable nahi kiya.");setMicOn(true);return true;}catch(e){setMicOn(false);Alert.alert("Microphone ON nahi hua",e?.message||"Microphone permission check karein aur dobara koshish karein.");return false;}},[room,isHost]);
 useEffect(()=>{if(!isHost)return;let alive=true;const enable=async()=>{try{const enabled=await room.localParticipant.setMicrophoneEnabled(true);if(alive)setMicOn(enabled!==false);}catch(_){if(alive)setMicOn(false);}};if(room.state==="connected")enable();room.on(RoomEvent.Connected,enable);return()=>{alive=false;room.off(RoomEvent.Connected,enable);};},[room,isHost]);
 const toggleMic=async()=>{try{const next=!micOn;const enabled=await room.localParticipant.setMicrophoneEnabled(next);if(enabled===false)throw new Error("Microphone state change nahi hui.");setMicOn(next);}catch(e){Alert.alert("Microphone",e.message||"Mic setting change nahi hui.");}};
 const toggleCamera=async()=>{try{const next=!cameraOn;await room.localParticipant.setCameraEnabled(next);setCameraOn(next);}catch(e){Alert.alert("Camera",e.message||"Camera setting change nahi hui.");}};
 const startShare=async()=>{
  setBusy(true);
  try{
   // Screen sharing must not depend on microphone permission. Viewers can watch
   // the game even when the host keeps the microphone muted.
   // Keep the Gen Video Live interface in portrait; only the captured game content may be landscape.
   await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
   const started=await room.localParticipant.setScreenShareEnabled(true);
   if(started===false)throw new Error("Android screen broadcast start nahi hua.");
   setSharing(true);
  }
  catch(e){try{await ScreenOrientation.unlockAsync();}catch(_){} Alert.alert("Screen capture permission",e.message||"Android screen capture permission nahi mili.");}
  finally{setBusy(false);}
 };
 const stopShare=async()=>{setBusy(true);try{await room.localParticipant.setScreenShareEnabled(false);setSharing(false);}catch(e){Alert.alert("Screen broadcast",e.message||"Screen sharing stop nahi hui.");}finally{setBusy(false);}};
 const post=async()=>{const value=comment.trim();if(!value||busy)return;const giftToSend=pendingGift;setBusy(true);try{if(giftToSend){if(giftToSend.demo){await send({type:"comment",name:username||"Viewer",image:profileImage||"",text:value,giftComment:true});await send({type:"live_demo_gift",name:username||"Viewer",image:profileImage||"",gift:giftToSend.name,emoji:giftToSend.emoji||"🎁"});addFloating({kind:"gift",name:username||"You",image:profileImage||"",gift:giftToSend.name,emoji:giftToSend.emoji||"🎁",demo:true});if(/lion|sher|dragon|golden dragon/i.test(giftToSend.name))setLionGiftKey(value=>value+1);setGiftNotice("DEMO GIFT · "+giftToSend.name);}else{await sendGift(giftToSend,value);}}else{await send({type:"comment",name:username||"Viewer",image:profileImage||"",text:value});}setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:username||"You",text:value}]);addFloating({kind:giftToSend?"gift_comment":"comment",name:username||"You",image:profileImage||"",text:value});setComment("");setPendingGift(null);}catch(e){Alert.alert("Send",e?.message||"Comment/gift send nahi hua.");}finally{setBusy(false);}};

 const screenTrack=tracks.find(x=>!x.participant?.isLocal)||tracks.find(x=>x.participant?.isLocal);
 const hostCameraTrack=cameraTracks.find(x=>!x.participant?.isLocal)||cameraTracks.find(x=>x.participant?.isLocal);
 const viewerCount=remote.length;
 const hostName=isHost?(username||"Host"):(active.ownerName||"Host");
 const hostImage=isHost?(profileImage||""):(active.profileImage||"");
 const shownLevel=isHost?(user?.giftingLevel??user?.giftLevel??user?.receiverLevel??1):(active.giftingLevel??1);
 const shownScore=Number(isHost?(user?.giftScore??user?.giftingScore??user?.receiverScore??0):(active.giftScore??0))||0;
 const nextScore=Math.max(1,Number(isHost?(user?.nextGiftLevelScore??100):(active.nextGiftLevelScore??100))||100);
 const progress=Math.max(4,Math.min(100,shownScore/nextScore*100))+"%";
 const viewerParticipants=remote.filter(p=>p.identity!==active.identity);

 return <KeyboardAvoidingView style={{flex:1,backgroundColor:"#000"}} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={0}>
  <View style={{flex:1,backgroundColor:"#000",minHeight:0,justifyContent:"flex-start",paddingTop:116}}>
   <View style={{flex:1,width:"100%",minHeight:0,alignSelf:"center",backgroundColor:"#000",overflow:"hidden",borderTopWidth:1,borderBottomWidth:1,borderColor:"#343044"}}>
    {screenTrack?<VideoTrack trackRef={screenTrack} style={{width:"100%",height:"100%"}} objectFit="contain"/>:<View style={{flex:1,alignItems:"center",justifyContent:"center",padding:20}}><Text style={{fontSize:44}}>🎮</Text><Text style={{color:"#fff",fontWeight:"900",marginTop:8}}>{isHost?"START SCREEN BROADCAST":"Waiting for game screen..."}</Text><Text style={{color:MUTED,textAlign:"center",marginTop:5}}>Game video yahan chalegi.</Text></View>}
    <TouchableOpacity activeOpacity={1} onPress={handleGameDoubleTap} style={{position:"absolute",top:0,left:0,right:0,bottom:0}} />
    <View pointerEvents="none" style={{position:"absolute",left:12,bottom:68,zIndex:12,backgroundColor:"#090910b8",borderRadius:18,paddingHorizontal:10,paddingVertical:6}}><Text style={{color:"#ff5c86",fontSize:13,fontWeight:"900"}}>♥ {likeCount.toLocaleString("en-US")}</Text></View>
    <View pointerEvents="none" style={{position:"absolute",left:0,right:0,bottom:0,height:"100%",overflow:"hidden"}}>{floatingEvents.filter(item=>item.kind!=="gift").map(item=><FloatingLiveEvent key={item.id} item={item} onDone={removeFloating}/>)}</View>
    <View pointerEvents="none" style={{position:"absolute",left:0,right:0,bottom:8,height:230,zIndex:22,alignItems:"center",justifyContent:"flex-end"}}>{floatingEvents.filter(item=>item.kind==="gift").map(item=><FloatingGiftCelebration key={item.id} item={item}/>)}</View>
    
    <View pointerEvents="none" style={{position:"absolute",right:20,bottom:20,width:80,height:130,alignItems:"center",justifyContent:"center"}}>{heartEvents.map(h=><FloatingHeart key={h.id} item={h}/>)}</View>
   </View>
   <View pointerEvents="box-none" style={{position:"absolute",top:8,left:9,right:9,flexDirection:"row",alignItems:"center",gap:8}}>
    <View style={{flex:1,flexDirection:"row",alignItems:"center",gap:8,backgroundColor:"#08080dcc",padding:7,borderRadius:15}}>
     {hostImage.length>5?<Image source={{uri:hostImage}} style={{width:38,height:38,borderRadius:20,borderWidth:2,borderColor:"#e7b94b"}}/>:<View style={{width:38,height:38,borderRadius:20,backgroundColor:"#343447",borderWidth:2,borderColor:"#e7b94b",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontWeight:"900"}}>{hostName.slice(0,1).toUpperCase()}</Text></View>}
     <View style={{flex:1,minWidth:0}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
       <Text numberOfLines={1} style={{color:"#fff",fontWeight:"900",fontSize:12,flexShrink:1}}>{hostName}</Text>
       {!isHost&&<TouchableOpacity onPress={()=>Alert.alert("Follow", "Creator profile follow action ko existing account follow system se connect karna baqi hai.")} style={{backgroundColor:PINK,borderRadius:12,paddingHorizontal:9,paddingVertical:4,flexDirection:"row",alignItems:"center",gap:3}}><Text style={{color:"#fff",fontWeight:"900",fontSize:10}}>＋ Follow</Text></TouchableOpacity>}
      </View>
      <Animated.View style={{alignSelf:"flex-start",marginTop:3,transform:[{perspective:500},{scale:levelPulse},{rotateX:"-8deg"}]}}>
       <View style={{paddingHorizontal:9,paddingVertical:5,borderRadius:9,backgroundColor:"#4b3510",borderWidth:1,borderColor:"#f5cf62",shadowColor:"#ffcf4a",shadowOpacity:0.9,shadowRadius:9,elevation:9}}>
        <Text style={{color:"#ffe28a",fontSize:10,fontWeight:"900"}}>👑 GIFT LV {shownLevel} · SCORE {shownScore.toLocaleString("en-US")}</Text>
        <View style={{height:4,backgroundColor:"#6d572b",borderRadius:4,marginTop:4,overflow:"hidden"}}><View style={{height:4,width:progress,backgroundColor:"#ffd45e",borderRadius:4}}/></View>
       </View>
      </Animated.View>
     </View>
    </View>
    <View style={{alignItems:"flex-end",gap:5}}>
     <View style={{flexDirection:"row",alignItems:"center",gap:6}}><Text style={{color:"#fff",fontWeight:"900",backgroundColor:PINK,paddingHorizontal:9,paddingVertical:5,borderRadius:12}}>● LIVE</Text><View style={{flexDirection:"row",alignItems:"center",gap:4,backgroundColor:"#08080ddd",paddingHorizontal:9,paddingVertical:6,borderRadius:14}}><Text style={{color:"#fff",fontSize:12}}>👁</Text><Text style={{color:"#fff",fontWeight:"900",fontSize:12}}>{viewerCount.toLocaleString("en-US")}</Text></View></View>
     <TouchableOpacity onPress={()=>setMenuOpen(v=>!v)} style={{width:36,height:36,borderRadius:19,backgroundColor:"#08080ddd",alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#ffffff55"}}><Text style={{color:"#fff",fontSize:22,fontWeight:"900"}}>⋮</Text></TouchableOpacity>
     {isHost?<TouchableOpacity onPress={onEnd} style={{backgroundColor:"#a51f42",paddingHorizontal:14,paddingVertical:9,borderRadius:18,borderWidth:1,borderColor:"#ff7591"}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>END</Text></TouchableOpacity>:<TouchableOpacity onPress={onLeave} style={{backgroundColor:"#08080dcc",paddingHorizontal:12,paddingVertical:8,borderRadius:18}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>LEAVE</Text></TouchableOpacity>}
    </View>
   </View>
   {menuOpen&&<View style={{position:"absolute",top:54,right:52,zIndex:30,width:178,backgroundColor:"#1c1c2b",borderWidth:1,borderColor:"#55556b",borderRadius:13,padding:8,elevation:12}}>
    <TouchableOpacity onPress={toggleMic} style={{paddingVertical:11,paddingHorizontal:9,borderRadius:9,backgroundColor:"#29293b",marginBottom:6}}><Text style={{color:"#fff",fontWeight:"800"}}>{micOn?"🎙  MIC ON":"🔇  MIC OFF"}</Text></TouchableOpacity>
    <TouchableOpacity onPress={toggleCamera} style={{paddingVertical:11,paddingHorizontal:9,borderRadius:9,backgroundColor:"#29293b"}}><Text style={{color:"#fff",fontWeight:"800"}}>{cameraOn?"📷  CAMERA ON":"📷  CAMERA OFF"}</Text></TouchableOpacity>
   </View>}
   <View pointerEvents="none" style={{position:"absolute",right:9,top:112,alignItems:"center",gap:7}}>
    {viewerParticipants.slice(0,7).map((p,i)=>{const meta=parseMeta(p.metadata);const uri=meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl;return <View key={p.identity} style={{width:34,height:34,borderRadius:18,borderWidth:1.5,borderColor:"#e7b94b",backgroundColor:"#28283a",alignItems:"center",justifyContent:"center",overflow:"hidden"}}>{uri?<Image source={{uri}} style={{width:"100%",height:"100%"}}/>:<Text style={{color:"#fff",fontWeight:"900",fontSize:12}}>{(p.name||meta.username||"U").slice(0,1).toUpperCase()}</Text>}</View>;})}
    {viewerParticipants.length>7&&<Text style={{color:"#fff",backgroundColor:"#000b",fontSize:10,fontWeight:"900",padding:5,borderRadius:12}}>+{viewerParticipants.length-7}</Text>}
   </View>
   {hostCameraTrack&&<View style={{position:"absolute",right:10,bottom:10,width:112,height:150,borderRadius:15,borderWidth:2,borderColor:"#ff4fc8",overflow:"hidden",backgroundColor:"#25253a"}}><VideoTrack trackRef={hostCameraTrack} style={{width:"100%",height:"100%"}} objectFit="cover"/></View>}
   {!hostCameraTrack&&hostImage.length>5&&<View style={{position:"absolute",right:10,bottom:10,width:76,height:76,borderRadius:40,borderWidth:2,borderColor:"#ff4fc8",overflow:"hidden",backgroundColor:"#25253a"}}><Image source={{uri:hostImage}} style={{width:"100%",height:"100%"}}/></View>}
   {isHost&&!sharing&&<View style={{position:"absolute",bottom:8,left:12,right:12,gap:6}}><Text style={{color:"#fff",fontSize:10,textAlign:"center",backgroundColor:"#0009",paddingHorizontal:8,paddingVertical:5,borderRadius:9}}>Tap karein, phir Android ke popup mein “Start now” allow karein aur apni game/app khol dein.</Text><Button title={busy?"PLEASE WAIT...":"START SCREEN BROADCAST"} onPress={startShare} disabled={busy}/></View>}
  </View>
  <View style={{backgroundColor:"#10101a",borderTopWidth:1,borderTopColor:"#303044",paddingHorizontal:10,paddingTop:5,paddingBottom:Platform.OS==="ios"?8:5}}>
   {isHost&&<View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",paddingVertical:5,gap:4}}>
    <TouchableOpacity onPress={toggleMic} style={{flex:1,alignItems:"center",paddingVertical:6,borderRadius:10,backgroundColor:"#25253a"}}><Text style={{fontSize:18}}>{micOn?"🎙":"🔇"}</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"900"}}>{micOn?"MIC ON":"MIC OFF"}</Text></TouchableOpacity>
    <TouchableOpacity onPress={toggleCamera} style={{flex:1,alignItems:"center",paddingVertical:6,borderRadius:10,backgroundColor:"#25253a"}}><Text style={{fontSize:18}}>📷</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"900"}}>{cameraOn?"CAMERA ON":"CAMERA"}</Text></TouchableOpacity>
    <TouchableOpacity onPress={()=>setMenuOpen(v=>!v)} style={{flex:1,alignItems:"center",paddingVertical:6,borderRadius:10,backgroundColor:"#25253a"}}><Text style={{fontSize:18}}>💬</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"900"}}>CHAT</Text></TouchableOpacity>
    <TouchableOpacity onPress={()=>setGiftOpen(v=>!v)} style={{flex:1,alignItems:"center",paddingVertical:6,borderRadius:10,backgroundColor:"#25253a"}}><Text style={{fontSize:18}}>🎁</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"900"}}>GIFT</Text></TouchableOpacity>
    <TouchableOpacity onPress={sharing?stopShare:startShare} disabled={busy} style={{flex:1,alignItems:"center",paddingVertical:6,borderRadius:10,backgroundColor:"#25253a",opacity:busy?0.5:1}}><Text style={{fontSize:18}}>{sharing?"⏸":"▶️"}</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"900"}}>{sharing?"PAUSE":"RESUME"}</Text></TouchableOpacity>
    <TouchableOpacity onPress={onEnd} style={{flex:1,alignItems:"center",paddingVertical:6,borderRadius:10,backgroundColor:"#a51f42"}}><Text style={{fontSize:18}}>✖</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"900"}}>END</Text></TouchableOpacity>
   </View>}
   <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
    <TextInput value={comment} onChangeText={setComment} onSubmitEditing={post} returnKeyType="send" placeholder="Comment..." placeholderTextColor="#aaa" style={{flex:1,minHeight:40,maxHeight:70,color:"#fff",backgroundColor:"#25253a",borderRadius:22,paddingHorizontal:14,paddingVertical:7}}/>
    <TouchableOpacity onPress={post} disabled={busy} style={{backgroundColor:PINK,paddingHorizontal:12,paddingVertical:10,borderRadius:20,opacity:busy?0.7:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{busy?(pendingGift?"Sending gift...":"Sending"):(pendingGift?"SEND GIFT":"Send")}</Text></TouchableOpacity>
    <TouchableOpacity onPress={()=>setGiftOpen(v=>!v)} style={{width:40,height:40,borderRadius:21,backgroundColor:"#70418b",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:20}}>🎁</Text></TouchableOpacity>
    <TouchableOpacity onPress={shareBroadcast} style={{width:40,height:40,borderRadius:21,backgroundColor:"#303d5b",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:20,color:"#fff"}}>↗</Text></TouchableOpacity>
   </View>
  </View>
  {giftOpen&&<View style={{position:"absolute",left:8,right:8,bottom:118,maxHeight:300,zIndex:20}}><LiveGiftingPage embedded onClose={()=>setGiftOpen(false)} coinBalance={coinBalance} initialGift="rose" recipientProfile={{name:active.role==="host"?(username||"Host"):(active.ownerName||"Host"),image:active.role==="host"?(profileImage||""):(active.profileImage||""),level:active.giftingLevel??user?.giftingLevel??user?.giftLevel??user?.receiverLevel,score:active.giftScore??user?.giftScore??user?.giftingScore??user?.receiverScore,nextLevelScore:active.nextGiftLevelScore??user?.nextGiftLevelScore}} onNeedCoins={gift=>Alert.alert("Coins kam hain","Is gift ke liye "+Number(gift?.coins||0).toLocaleString("en-US")+" coins chahiye. Wallet se coins add karein.")} onPrepareGift={gift=>{setPendingGift({...gift,demo:false});setComment("🎁 "+gift.name+" ×1");setGiftOpen(false);}} onPrepareDemoGift={gift=>{setPendingGift({...gift,demo:true});setComment("🎁 "+gift.name+" ×1 (DEMO)");setGiftOpen(false);}}/></View>}
  {busy&&<View style={{position:"absolute",top:"45%",left:0,right:0,alignItems:"center",backgroundColor:"#10101add",paddingVertical:14}}><ActivityIndicator color={PINK} size="large"/><Text style={{color:"#fff",fontWeight:"900",marginTop:8}}>{pendingGift?"Sending gift...":"Sending comment..."}</Text></View>}
 </KeyboardAvoidingView>;
}
export default function MobileGamingScreen({user,username,profileImage,onBack,initialSession=null}){
 const [active,setActive]=useState(null),[loading,setLoading]=useState(false),[connected,setConnected]=useState(false);
 const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
 const getToken=async(role,roomName)=>{const r=await fetch(API+"/api/live/token",{method:"POST",headers,body:JSON.stringify({role,roomName,broadcastType:"mobile-gaming",displayName:username||"User",ownerName:username||"Creator",profileImage:profileImage||""})});return jsonResponse(r,"Mobile Gaming token nahi mila.");};
 const start=async()=>{if(!user?.id||!user?.token){Alert.alert("Login required","Mobile Gaming ke liye login karein.");return;}setLoading(true);try{const uid=String(user.id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,18)||"creator";const roomName="gvl_game_"+uid+"_"+Date.now();const data=await getToken("host",roomName);setActive({...data,role:"host"});}catch(e){Alert.alert("Mobile Gaming",e.message||"Broadcast start nahi hua.");}finally{setLoading(false);}};
 const join=async()=>{if(!initialSession)return;setLoading(true);try{const data=await getToken("viewer",initialSession.roomName);setActive({...data,role:"viewer"});}catch(e){Alert.alert("Join Mobile Gaming",e.message||"Live join nahi hui.");}finally{setLoading(false);}};
 const end=async()=>{try{await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);}catch(_){} if(!active?.roomName)return;try{const r=await fetch(API+"/api/live/end",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName})});await jsonResponse(r,"Broadcast end nahi hua.");setActive(null);setConnected(false);onBack?.();}catch(e){Alert.alert("End Broadcast",e.message||"Broadcast end nahi hua.");}};
 const leave=async()=>{try{await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);}catch(_){} setActive(null);setConnected(false);onBack?.();};
 if(active)return <View style={{flex:1,backgroundColor:BG}}><LiveKitRoom serverUrl={active.serverUrl} token={active.token} connect audio={active.role==="host"} video={active.role==="host"} options={{adaptiveStream:{pixelDensity:"screen"},dynacast:true,videoCaptureDefaults:{facingMode:"user",resolution:VideoPresets.h720.resolution},publishDefaults:{videoEncoding:VideoPresets.h720.encoding,videoSimulcastLayers:[VideoPresets.h540,VideoPresets.h360]}}} onConnected={()=>setConnected(true)} onDisconnected={()=>{setConnected(false);if(active.role!=="host")leave();}}><GamingRoom active={active} user={user} username={username} profileImage={profileImage} onEnd={end} onLeave={leave}/></LiveKitRoom>{!connected&&<View pointerEvents="none" style={{position:"absolute",top:65,left:0,right:0,alignItems:"center"}}><Text style={{color:"#fff",backgroundColor:"#000b",padding:8,borderRadius:9}}>Connecting Mobile Gaming...</Text></View>}</View>;
 return <View style={{flex:1,backgroundColor:BG,padding:18,justifyContent:"center",gap:14}}>
  <TouchableOpacity onPress={onBack}><Text style={{color:"#fff",fontSize:28}}>‹</Text></TouchableOpacity>
  <Text style={{color:"#fff",fontSize:24,fontWeight:"900",textAlign:"center"}}>MOBILE GAMING</Text>
  <Text style={{color:MUTED,textAlign:"center",lineHeight:22}}>Apne phone ki screen broadcast karein. Kisi bhi installed game, video ya app ko khol sakte hain. Koi game list ya selection page nahi hoga.</Text>
  {initialSession?<Button title={loading?"Connecting...":"JOIN SCREEN BROADCAST"} onPress={join} disabled={loading}/>:<Button title={loading?"Starting...":"START MOBILE GAMING LIVE"} onPress={start} disabled={loading}/>}
  {loading&&<ActivityIndicator color={PINK}/>}
 </View>;
}
