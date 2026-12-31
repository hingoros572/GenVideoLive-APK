import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Image, ScrollView, Share, Text, TextInput, TouchableOpacity, View, KeyboardAvoidingView, Platform } from "react-native";
import { AudioSession, LiveKitRoom, VideoTrack, useTracks, useRoomContext, registerGlobals, isTrackReference } from "@livekit/react-native";
import { Audio, Video } from "expo-av";
import LION_GIFT_VIDEO from "./assets/videos/lion-gift.mp4";
import DRAGON_GIFT_VIDEO from "./assets/videos/dragon-gift.mp4";
import { useWindowDimensions } from "react-native";
import { Track, RoomEvent } from "livekit-client";
import { CameraView } from "expo-camera";
import LiveGiftingPage from "./LiveGiftingPage";
import MultiBroadcastScreen from "./MultiBroadcastScreen";
import MobileGamingScreen from "./MobileGamingScreen";

registerGlobals();
const API = "https://gen-live-background-api.vercel.app";
const DATABASE_URL = "https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app";
const BG="#10101a", CARD="#1c1c2b", PINK="#ff315f", GOLD="#e7b94b", MUTED="#aaaabd";
const TOPIC = "gvl-live-guest";
function Btn({title,onPress,color=PINK,disabled=false}) {
  return <TouchableOpacity onPress={onPress} disabled={disabled} style={{backgroundColor:disabled?"#555568":color,padding:13,borderRadius:13,alignItems:"center",opacity:disabled?0.6:1}}><Text style={{color:"#fff",fontWeight:"900",textAlign:"center"}}>{title}</Text></TouchableOpacity>;
}
function encodeMessage(value) { return new TextEncoder().encode(JSON.stringify(value)); }
function decodeMessage(value) { try { return JSON.parse(new TextDecoder().decode(value)); } catch (_) { return null; } }
async function playIncomingGiftSound(){try{const {sound}=await Audio.Sound.createAsync(GIFT_SOUND,{shouldPlay:true,volume:0.95,rate:0.96,shouldCorrectPitch:true});let pass=0;sound.setOnPlaybackStatusUpdate(async status=>{if(status?.didJustFinish){pass+=1;if(pass===1){try{await sound.setRateAsync(1.2,true);await sound.setPositionAsync(0);await sound.replayAsync();}catch(_){sound.unloadAsync().catch(()=>{});}}else sound.unloadAsync().catch(()=>{});}});}catch(_){}}
async function readLiveApiJson(response,fallback) {
  const raw=await response.text();
  if(!raw.trim()) return {};
  try { return JSON.parse(raw); }
  catch (_) {
    const detail=raw.replace(/\\s+/g," ").trim().slice(0,180);
    throw new Error(fallback+" (HTTP "+response.status+"): "+(detail||"Server ne JSON ke bajaye invalid response bheja."));
  }
}

function LiveFeedVideo({previewData,ownerName}) {
  const tracks=useTracks([Track.Source.Camera]);
  const refs=tracks.filter(isTrackReference).filter(x=>!x.participant?.isLocal);
  const video=refs[0];
  return <View pointerEvents="none" style={{position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:"#08080d",alignItems:"center",justifyContent:"center"}}>
    {video?<VideoTrack trackRef={video} style={{width:"100%",height:"100%"}} objectFit="cover"/>:<View style={{alignItems:"center",gap:10}}><Text style={{color:"#fff",fontSize:20,fontWeight:"900"}}>{ownerName||"LIVE Creator"}</Text><ActivityIndicator color={PINK} size="large"/><Text style={{color:"#ddd",fontSize:12}}>LIVE video connect ho rahi hai...</Text></View>}
  </View>;
}


function FloatingLiveEvent({item}) {
  const y=useRef(new Animated.Value(38)).current;
  const opacity=useRef(new Animated.Value(0)).current;
  const scale=useRef(new Animated.Value(0.92)).current;
  useEffect(()=>{
    Animated.parallel([
      Animated.sequence([Animated.timing(opacity,{toValue:1,duration:180,useNativeDriver:true}),Animated.delay(2100),Animated.timing(opacity,{toValue:0,duration:520,useNativeDriver:true})]),
      Animated.timing(y,{toValue:-82,duration:2800,useNativeDriver:true}),
      Animated.sequence([Animated.spring(scale,{toValue:1,useNativeDriver:true}),Animated.delay(2200),Animated.timing(scale,{toValue:0.96,duration:500,useNativeDriver:true})])
    ]).start();
  },[opacity,y,scale]);
  return <Animated.View pointerEvents="none" style={{alignSelf:"flex-start",maxWidth:"96%",marginBottom:6,opacity,transform:[{translateY:y},{scale}]}}>
    <View style={{flexDirection:"row",alignItems:"center",backgroundColor:item.kind==="join"?"#183c32dd":"#090910cc",borderRadius:22,borderWidth:1,borderColor:item.kind==="join"?"#38d99666":"#ffffff25",paddingVertical:6,paddingHorizontal:9}}>
      {item.image?<Image source={{uri:item.image}} style={{width:25,height:25,borderRadius:13,marginRight:7}}/>:<View style={{width:25,height:25,borderRadius:13,marginRight:7,backgroundColor:"#51405d",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:11,fontWeight:"900"}}>{(item.name||"U").slice(0,1).toUpperCase()}</Text></View>}
      <View style={{flexShrink:1}}>
        <Text style={{color:item.kind==="join"?"#65efb5":"#ffd36a",fontSize:10,fontWeight:"900"}}>{item.name||"Viewer"}{item.kind==="join"?" joined":""}</Text>
        {!!item.text&&<Text numberOfLines={2} style={{color:"#fff",fontSize:12,fontWeight:"600"}}>{item.text}</Text>}
      </View>
      {item.kind==="gift"&&<Text style={{fontSize:32,marginLeft:5}}>{item.emoji||"🎁"}</Text>}
    </View>
  </Animated.View>;
}

function FloatingGiftCelebration({item}) {
  const y=useRef(new Animated.Value(8)).current;
  const scale=useRef(new Animated.Value(0.9)).current;
  const opacity=useRef(new Animated.Value(0)).current;
  const rainbow=useRef(new Animated.Value(0)).current;
  const giftName=String(item.gift||"");
  const isLion=/lion|sher/i.test(giftName);
  const isDragon=/dragon/i.test(giftName);
  useEffect(()=>{
    const colors=Animated.loop(Animated.timing(rainbow,{toValue:1,duration:2600,useNativeDriver:false}));colors.start();
    Animated.parallel([
      Animated.sequence([Animated.timing(opacity,{toValue:1,duration:180,useNativeDriver:true}),Animated.delay(2350),Animated.timing(opacity,{toValue:0,duration:500,useNativeDriver:true})]),
      Animated.sequence([Animated.spring(scale,{toValue:1,useNativeDriver:true}),Animated.delay(2300),Animated.timing(scale,{toValue:.94,duration:500,useNativeDriver:true})]),
      Animated.timing(y,{toValue:-16,duration:2850,useNativeDriver:true})
    ]).start();
    return()=>colors.stop();
  },[opacity,scale,y,rainbow]);
  const rainbowColor=rainbow.interpolate({inputRange:[0,.17,.34,.51,.68,.85,1],outputRange:["#ff315f","#ffb02e","#38d996","#36baff","#8b5cf6","#ff4fc8","#ff315f"]});
  return <Animated.View pointerEvents="none" style={{position:"absolute",left:0,right:0,bottom:0,alignItems:"center",opacity,transform:[{translateY:y},{scale}]}}>
    {isLion?<Animated.View style={{padding:3,borderRadius:24,borderWidth:4,borderColor:rainbowColor,backgroundColor:"#10101acc",shadowColor:"#ff4fc8",shadowOpacity:.5,shadowRadius:16,elevation:12}}>
      <Video source={isDragon?DRAGON_GIFT_VIDEO:LION_GIFT_VIDEO} shouldPlay isLooping={false} isMuted={false} volume={1} resizeMode="contain" useNativeControls={false} style={{width:220,height:148,backgroundColor:"transparent"}}/>
    </Animated.View>:<Animated.Text style={{fontSize:64,textShadowColor:"#ffb84d",textShadowRadius:18,transform:[{scale}]}}>{item.emoji||"🎁"}</Animated.Text>}
    <View style={{backgroundColor:"#10101acc",borderWidth:1,borderColor:"#ffffff30",borderRadius:18,paddingHorizontal:14,paddingVertical:6,marginTop:5}}>
      <Text style={{color:"#ffd36a",fontSize:11,fontWeight:"900",textAlign:"center"}}>{item.name||"Viewer"} sent {item.gift||"a gift"} ×1 ✨</Text>
    </View>
  </Animated.View>;
}function RoomContent({role,displayName,profileImage,active,headers,user,onEnd,onLeave,embedded=false}) {
  const tracks=useTracks([Track.Source.Camera]);
  const room=useRoomContext();
  const [coinBalance,setCoinBalance]=useState(0);
  useEffect(()=>{
    let alive=true;
    const loadBalance=async()=>{
      if(!user?.id||!user?.token){if(alive)setCoinBalance(0);return;}
      try{
        const response=await fetch(`${DATABASE_URL}/wallets/${encodeURIComponent(user.id)}.json?auth=${encodeURIComponent(user.token)}`,{headers:{"Cache-Control":"no-cache"}});
        const data=await response.json().catch(()=>null);
        if(!response.ok)throw new Error(data?.error||"Wallet balance unavailable.");
        if(alive)setCoinBalance(Math.max(0,Number(data?.coinsBalance??data?.coins??0)||0));
      }catch(_){if(alive)setCoinBalance(0);}
    };
    loadBalance();
    return()=>{alive=false;};
  },[user?.id,user?.token]);
  const [micOn,setMicOn]=useState(role==="host");
  const [cameraOn,setCameraOn]=useState(role==="host");
  const [frontFacing,setFrontFacing]=useState(true);
  const [busy,setBusy]=useState(false);
  const [guestMode,setGuestMode]=useState(false);
  const [guestIdentity,setGuestIdentity]=useState("");
  const [guestName,setGuestName]=useState("");
  const [guestMicMuted,setGuestMicMuted]=useState(false);
  const [pending,setPending]=useState([]);
  const [incomingInvite,setIncomingInvite]=useState(null);
  const [inviteNotice,setInviteNotice]=useState("");
  const [matchMode,setMatchMode]=useState(active?.matchMode||"");
  const [matchBusy,setMatchBusy]=useState(false);
  const [matchNotice,setMatchNotice]=useState("");
  const [messages,setMessages]=useState([]);
  const [likeCount,setLikeCount]=useState(Number(active?.likeCount)||0);
  const [floatingEvents,setFloatingEvents]=useState([]);
  const floatingId=useRef(0);
  const pushFloating=useCallback((event)=>{const item={...event,id:++floatingId.current};setFloatingEvents(old=>[...old.slice(-5),item]);setTimeout(()=>setFloatingEvents(old=>old.filter(x=>x.id!==item.id)),3100);},[]);
  const [heartBursts,setHeartBursts]=useState([]);
  const burstHearts=useCallback(()=>{const colors=["#ff1744","#ff4d6d","#ff8fab","#ffbe0b","#fb5607","#c77dff","#4cc9f0","#80ed99","#f72585","#ffd166"];const burst=Array.from({length:12},(_,i)=>({id:++heartId.current,color:colors[i%colors.length],y:new Animated.Value(0),opacity:new Animated.Value(1),scale:new Animated.Value(0.45),x:(i-5.5)*10}));setHeartBursts(prev=>[...prev,...burst]);burst.forEach((h,i)=>Animated.parallel([Animated.timing(h.y,{toValue:-240-(i%4)*28,duration:760,useNativeDriver:true}),Animated.timing(h.opacity,{toValue:0,duration:760,useNativeDriver:true}),Animated.spring(h.scale,{toValue:1.2,speed:24,useNativeDriver:true})]).start());setTimeout(()=>setHeartBursts(prev=>prev.filter(h=>!burst.some(b=>b.id===h.id))),820);},[]);
  const lastLikeTap=useRef(0);
  const heartId=useRef(0);
  const [commentText,setCommentText]=useState("");
  const [pendingGift,setPendingGift]=useState(null);
  const [giftNotice,setGiftNotice]=useState("");
  const [lionGiftKey,setLionGiftKey]=useState(0);
  const [guestPanelOpen,setGuestPanelOpen]=useState(false);
  const [hostControlsOpen,setHostControlsOpen]=useState(false);
  const [giftLevelDashboardOpen,setGiftLevelDashboardOpen]=useState(false);
  const [giftLevelDashboard,setGiftLevelDashboard]=useState({sender:null,receiver:null,loading:false,error:""});
  const [giftPanelOpen,setGiftPanelOpen]=useState(false);
  const [selectedGift,setSelectedGift]=useState("Rose");
  const giftScale=useRef(new Animated.Value(0.6)).current;
  const levelPulse=useRef(new Animated.Value(1)).current;
  useEffect(()=>{const loop=Animated.loop(Animated.sequence([Animated.timing(levelPulse,{toValue:1.055,duration:900,useNativeDriver:true}),Animated.timing(levelPulse,{toValue:1,duration:900,useNativeDriver:true})]));loop.start();return()=>loop.stop();},[levelPulse]);
  const sentJoinRef=useRef(false);
  const videoRefs=tracks.filter(isTrackReference);
  const localVideo=videoRefs.find(x=>x.participant?.isLocal);
  const remoteVideos=videoRefs.filter(x=>!x.participant?.isLocal);
  const count=1+(room?.remoteParticipants?.size||0);

  const loadGiftLevelDashboard=useCallback(async()=>{
    if(!user?.id||!user?.token){setGiftLevelDashboard({sender:null,receiver:null,loading:false,error:"Login required to load gift levels."});return;}
    setGiftLevelDashboard(previous=>({...previous,loading:true,error:""}));
    try{
      const response=await fetch(`${DATABASE_URL}/users/${encodeURIComponent(user.id)}/giftLevels.json?auth=${encodeURIComponent(user.token)}`,{headers:{"Cache-Control":"no-cache"}});
      const data=await response.json().catch(()=>null);
      if(!response.ok)throw new Error(data?.error||"Gift levels load nahi ho sake.");
      setGiftLevelDashboard({sender:data?.sender||{},receiver:data?.receiver||{},loading:false,error:""});
    }catch(error){setGiftLevelDashboard(previous=>({...previous,loading:false,error:error?.message||"Gift levels load nahi ho sake."}));}
  },[user?.id,user?.token]);
  useEffect(()=>{if(role==="host")loadGiftLevelDashboard();},[role,loadGiftLevelDashboard]);

  const send=useCallback(async(message,identity)=> {
    if(!room?.localParticipant || (room.state && room.state!=="connected")) throw new Error("LIVE connection reconnect ho rahi hai. 2-3 second baad dobara SEND karein.");
    try {
      await room.localParticipant.publishData(encodeMessage(message),{
        reliable:true,
        ...(identity?{destinationIdentities:[identity]}:{})
      },TOPIC);
    } catch(error) {
      const detail=String(error?.message||error||"");
      if(/pc manager is closed|peer.?connection.*closed|not connected/i.test(detail)) {
        throw new Error("LIVE connection temporarily band ho gayi hai. LIVE reconnect hone dein, phir gift dobara SEND karein.");
      }
      throw error;
    }
  },[room]);

  const callGuestControl=useCallback(async(action,identity,trackSid)=> {
    const response=await fetch(API+"/api/live/guest-control",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName,identity,action,trackSid})});
    const data=await readLiveApiJson(response,"Guest control response invalid hai.");
    if(!response.ok) throw new Error(data.error||"Guest control apply nahi hua.");
    return data;
  },[active?.roomName,headers]);

  const configureMatch=useCallback(async(mode)=> {
    if(role!=="host" || !active?.roomName || matchBusy) return;
    setMatchBusy(true);setMatchNotice("");
    try {
      const response=await fetch(API+"/api/live/match-mode",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName,mode})});
      const raw=await response.text();
      let data={};
      try { data=raw?JSON.parse(raw):{}; }
      catch (_) { throw new Error("LIVE Match server se valid response nahi mila. Match request complete nahi ho saki."); }
      if(!response.ok) throw new Error(data.error||data.message||"Match mode set nahi hua.");
      setMatchMode(data.mode);
      setMatchNotice(data.mode==="1v1"?"1 vs 1 Match ready hai.":"2 vs 2 Match ready hai. Ab partner invitations ke liye agla step zaroori hai.");
    } catch(error) {
      setMatchNotice(error.message||"Match mode set nahi hua.");
    } finally { setMatchBusy(false); }
  },[role,active?.roomName,matchBusy,headers]);

  const approveGuest=useCallback(async(identity,name)=> {
    if(guestIdentity&&guestIdentity!==identity){setInviteNotice("Ek waqt mein sirf ek guest screen par aa sakta hai. Pehle current guest remove karein.");return;}
    try {
      await callGuestControl("grant",identity);
      await send({type:"join_accepted",identity,hostName:displayName||"Host"},identity);
      setGuestIdentity(identity);setGuestName(name||"Guest");setPending(old=>old.filter(item=>item.identity!==identity));setGuestPanelOpen(false);setInviteNotice("Guest Live mein join ho gaya.");
    } catch(e) { Alert.alert("Guest approval",e.message||"Guest approve nahi hua."); }
  },[callGuestControl,send,displayName,guestIdentity]);

  useEffect(()=>{
    const handler=(payload,participant)=> {
      const message=decodeMessage(payload);
      if(!message||!participant)return;
      const sender=participant.identity;
      if(message.type==="join_request"&&role==="host") {
        let meta={};try{meta=participant.metadata?JSON.parse(participant.metadata):{};}catch(_){}
        setPending(old=>old.some(item=>item.identity===sender)?old:[...old,{identity:sender,name:message.name||participant.name||"Viewer",profileImage:meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""}]);
      }
      if(message.type==="invite"&&role!=="host") setIncomingInvite({identity:sender,name:message.hostName||"Host"});
      if(message.type==="invite_accepted"&&role==="host") approveGuest(sender,message.name||participant.name||"Guest");
      if(message.type==="join_accepted"&&role!=="host") {
        setGuestMode(true);setGuestIdentity(sender);setGuestName(message.hostName||"Host");
        setInviteNotice("Host ne aapki request accept kar li.");
        setTimeout(async()=>{try{await room.localParticipant.setMicrophoneEnabled(true);await room.localParticipant.setCameraEnabled(true);setMicOn(true);setCameraOn(true);}catch(e){Alert.alert("Guest camera",e.message||"Camera/mic start nahi hua.");}},350);
      }
      if(message.type==="join_rejected"&&role!=="host") {sentJoinRef.current=false;setInviteNotice("Host ne JOIN request accept nahi ki.");}
      if(message.type==="invite_rejected"&&role==="host") setInviteNotice("User ne invitation reject kar di.");
      if(message.type==="guest_removed"&&role!=="host") {sentJoinRef.current=false;setGuestMode(false);setMicOn(false);setCameraOn(false);setGuestIdentity("");Alert.alert("Live","Host ne aapko guest broadcast se remove kar diya.");}
      if(message.type==="guest_left"&&role==="host") {setGuestIdentity("");setGuestName("");setGuestMicMuted(false);}
      if(message.type==="live_heart") {burstHearts();setLikeCount(value=>value+1);}
      if(message.type==="live_comment"||message.type==="comment") {const name=message.name||participant.name||"Viewer";const text=message.text||"";let meta={};try{meta=participant.metadata?JSON.parse(participant.metadata):{};}catch(_){}setMessages(prev=>[...prev.slice(-35),{id:Date.now()+Math.random(),name,text}]);pushFloating({kind:"comment",name,text,image:meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""});}
      if(message.type==="live_join") pushFloating({kind:"join",name:message.name||participant.name||"Viewer",image:message.image||""});
      if(message.type==="live_demo_gift"){const sender=message.name||participant.name||"Viewer";const gift=message.gift||"Demo Gift";if(/lion|sher/i.test(gift))setLionGiftKey(value=>value+1);let meta={};try{meta=participant.metadata?JSON.parse(participant.metadata):{};}catch(_){}pushFloating({kind:"gift",name:sender,gift,emoji:message.emoji||"🎁",image:meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""});}if(message.type==="live_gift") {if(message.giftId==="lion"||message.giftId==="dragon")setLionGiftKey(value=>value+1);const sender=message.name||participant.name||"Viewer";const gift=message.gift||"a gift";let meta={};try{meta=participant.metadata?JSON.parse(participant.metadata):{};}catch(_){}setMessages(prev=>[...prev.slice(-35),{id:Date.now()+Math.random(),name:sender,text:"sent "+gift+" 🎁"}]);pushFloating({kind:"gift",name:sender,gift,text:"sent "+gift,emoji:message.emoji||"🎁",image:meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""});pushFloating({kind:"comment",name:sender,text:"sent "+gift+" ×1",image:meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""});setGiftNotice(sender+" sent "+gift);giftScale.setValue(0.55);Animated.spring(giftScale,{toValue:1,useNativeDriver:true}).start();setTimeout(()=>setGiftNotice(""),2600);}
    };
    room.on(RoomEvent.DataReceived,handler);
    return()=>{room.off(RoomEvent.DataReceived,handler);};
  },[room,role,approveGuest,burstHearts,pushFloating]);

  useEffect(()=>{try{AudioSession.startAudioSession();}catch(_){}return()=>{try{AudioSession.stopAudioSession();}catch(_){}};},[]);
  useEffect(()=>{const timer=setTimeout(()=>{if(room?.localParticipant)send({type:"live_join",name:displayName||"Viewer",image:profileImage||""}).catch(()=>{});},650);return()=>clearTimeout(timer);},[room,send,displayName,profileImage]);
  const requestJoin=async()=>{if(sentJoinRef.current)return;sentJoinRef.current=true;try{await send({type:"join_request",name:displayName||"Viewer"});setInviteNotice("JOIN request host ko bhej di gayi hai.");}catch(e){sentJoinRef.current=false;Alert.alert("JOIN",e.message||"Request send nahi hui.");}};
  const acceptInvite=async()=>{if(!incomingInvite)return;try{await send({type:"invite_accepted",name:displayName||"Guest"},incomingInvite.identity);setInviteNotice("Invitation accept kar di. Host approval ka intezar karein.");setIncomingInvite(null);}catch(e){Alert.alert("Invitation",e.message||"Accept nahi hua.");}};
  const rejectInvite=async()=>{if(!incomingInvite)return;try{await send({type:"invite_rejected"},incomingInvite.identity);}catch(_){}setIncomingInvite(null);};
  const rejectRequest=async(identity)=>{if(!identity)return;try{await send({type:"join_rejected"},identity);}catch(_){}setPending(old=>old.filter(item=>item.identity!==identity));};
  const inviteViewer=async(identity,name)=>{try{await send({type:"invite",hostName:displayName||"Host"},identity);setInviteNotice((name||"Viewer")+" ko invitation bhej di.");}catch(e){Alert.alert("Invite",e.message||"Invitation send nahi hui.");}};
  const toggleGuestMute=async()=>{if(!guestIdentity)return;setBusy(true);try{const participant=room.remoteParticipants.get(guestIdentity);const publication=participant?.getTrackPublication(Track.Source.Microphone);if(!publication?.trackSid)throw new Error("Guest ka microphone track available nahi.");const action=guestMicMuted?"unmute":"mute";await callGuestControl(action,guestIdentity,publication.trackSid);setGuestMicMuted(!guestMicMuted);}catch(e){Alert.alert("Guest microphone",e.message||"Mic control nahi hua.");}finally{setBusy(false);}};
  const removeGuest=async()=>{if(!guestIdentity)return;setBusy(true);try{await callGuestControl("remove",guestIdentity);await send({type:"guest_removed"},guestIdentity);setGuestIdentity("");setGuestName("");setGuestMicMuted(false);}catch(e){Alert.alert("Remove guest",e.message||"Guest remove nahi hua.");}finally{setBusy(false);}};
  const leaveGuest=async()=>{try{await room.localParticipant.setMicrophoneEnabled(false);await room.localParticipant.setCameraEnabled(false);await send({type:"guest_left"},guestIdentity||undefined);}catch(_){}setGuestMode(false);setMicOn(false);setCameraOn(false);setGuestIdentity("");onLeave();};
  const mic=async()=>{if((role!=="host"&&!guestMode)||busy)return;setBusy(true);try{await room.localParticipant.setMicrophoneEnabled(!micOn);setMicOn(!micOn);}catch(e){Alert.alert("Microphone",e.message||"Mic change nahi hua.");}finally{setBusy(false);}};
  const cam=async()=>{if((role!=="host"&&!guestMode)||busy)return;setBusy(true);try{await room.localParticipant.setCameraEnabled(!cameraOn);setCameraOn(!cameraOn);}catch(e){Alert.alert("Camera",e.message||"Camera change nahi hua.");}finally{setBusy(false);}};
  const flipCamera=async()=>{if((role!=="host"&&!guestMode)||busy||!cameraOn)return;setBusy(true);const nextFront=!frontFacing;try{const publication=room.localParticipant.getTrackPublication(Track.Source.Camera);const track=publication?.videoTrack||publication?.track;if(!track?.restartTrack)throw new Error("Camera switch abhi available nahi hai.");await track.restartTrack({facingMode:nextFront?"user":"environment"});setFrontFacing(nextFront);}catch(e){Alert.alert("Camera switch",e?.message||"Camera switch nahi hua.");}finally{setBusy(false);}};
  const isHost=role==="host";
  const creatorImage=isHost?(profileImage||""):(active?.profileImage||"");
  const creatorName=isHost?(displayName||"Creator"):(active?.ownerName||"Creator");
  const shownGiftLevel=Number(isHost?(user?.giftingLevel??user?.giftLevel??user?.receiverLevel??1):(active?.giftingLevel??1))||1;
  const shownGiftScore=Number(isHost?(user?.giftScore??user?.giftingScore??user?.receiverScore??0):(active?.giftScore??0))||0;
  const nextGiftScore=Math.max(1,Number(isHost?(user?.nextGiftLevelScore??100):(active?.nextGiftLevelScore??100))||100);
  const giftProgress=Math.max(4,Math.min(100,shownGiftScore/nextGiftScore*100))+"%";
  const giftCardPulse=useRef(new Animated.Value(1)).current;
  useEffect(()=>{const loop=Animated.loop(Animated.sequence([Animated.timing(giftCardPulse,{toValue:1.055,duration:900,useNativeDriver:true}),Animated.timing(giftCardPulse,{toValue:1,duration:900,useNativeDriver:true})]));loop.start();return()=>loop.stop();},[giftCardPulse]);
  const canPublish=isHost||guestMode;
  const hostRemote=remoteVideos.find(x=>x.participant?.metadata&&String(x.participant.metadata).includes('"role":"host"'))||remoteVideos[0];
  const guestRemote=remoteVideos.find(x=>x!==hostRemote);
  const tile=(ref,label,mirror=false)=> <View style={{flex:1,minHeight:220,backgroundColor:"#090910",borderRadius:14,overflow:"hidden",alignItems:"center",justifyContent:"center"}}>{ref?<VideoTrack trackRef={ref} style={{width:"100%",height:"100%"}} objectFit="cover" mirror={mirror}/>:<Text style={{color:MUTED,fontWeight:"800"}}>{label}</Text>}<Text style={{position:"absolute",bottom:10,left:10,color:"#fff",backgroundColor:"#000a",paddingHorizontal:9,paddingVertical:5,borderRadius:8,fontWeight:"800"}}>{label}</Text></View>;

  const handleVideoTap=()=>{const now=Date.now();if(now-lastLikeTap.current<360){lastLikeTap.current=0;burstHearts();setLikeCount(value=>value+1);send({type:"live_heart"}).catch(()=>{});}else{lastLikeTap.current=now;}};
  const postComment=async()=>{const text=commentText.trim();if(!text||busy)return;const gift=pendingGift;setBusy(true);try{if(gift){if(gift.demo){await send({type:"live_comment",name:displayName||"Viewer",image:profileImage||"",text,giftComment:true});await send({type:"live_demo_gift",name:displayName||"Viewer",image:profileImage||"",gift:gift.name,emoji:gift.emoji||"🎁"});pushFloating({kind:"gift",name:displayName||"You",gift:gift.name,emoji:gift.emoji||"🎁",image:profileImage||"",demo:true});if(/lion|sher/i.test(gift.name))setLionGiftKey(value=>value+1);setGiftNotice("DEMO GIFT · "+gift.name);}else{await sendGift(gift,text);}setMessages(prev=>[...prev.slice(-35),{id:Date.now()+Math.random(),name:displayName||"You",text}]);pushFloating({kind:"gift_comment",name:displayName||"You",text,image:profileImage||""});setPendingGift(null);}else{await send({type:"live_comment",name:displayName||"Viewer",image:profileImage||"",text});setMessages(prev=>[...prev.slice(-35),{id:Date.now()+Math.random(),name:displayName||"You",text}]);pushFloating({kind:"comment",name:displayName||"You",text,image:profileImage||""});}setCommentText("");}catch(e){Alert.alert("Send",e.message||"Comment/gift send nahi hua.");}finally{setBusy(false);}};
  const sendGift=async(gift,comment)=>{if(!user?.token||!active?.roomName)throw new Error("Live session ya login token available nahi.");if(room.state&&room.state!=="connected")throw new Error("LIVE connection reconnect ho rahi hai. Connection wapas aane ke baad gift dobara SEND karein; coins abhi deduct nahi kiye gaye.");const requestId=("gift_"+Date.now()+"_"+Math.random().toString(36).slice(2,12)).replace(/[^A-Za-z0-9_-]/g,"_");const response=await fetch("https://asia-southeast1-gen-video-live.cloudfunctions.net/sendLiveGift",{method:"POST",headers:{"Authorization":"Bearer "+user.token,"Content-Type":"application/json"},body:JSON.stringify({roomName:active.roomName,giftId:gift.id,requestId})});const data=await response.json().catch(()=>({}));if(!response.ok||data.success!==true)throw new Error(data.error||"Secure gift transaction abhi available nahi.");setCoinBalance(Math.max(0,Number(data.senderBalance)||0));await send({type:"live_gift",name:displayName||"Viewer",image:profileImage||"",gift:gift.name,emoji:gift.emoji||"🎁",giftId:gift.id,coins:gift.coins,receiptId:data.receiptId});await send({type:"live_comment",name:displayName||"Viewer",image:profileImage||"",text:comment,giftComment:true});pushFloating({kind:"gift",name:displayName||"You",gift:gift.name,emoji:gift.emoji||"🎁",image:profileImage||""});if(gift.id==="lion")setLionGiftKey(value=>value+1);setGiftNotice("You sent "+gift.name+" 🎁");giftScale.setValue(0.55);Animated.spring(giftScale,{toValue:1,useNativeDriver:true}).start();setTimeout(()=>setGiftNotice(""),2600);return {success:true};};
  const fullTile=(ref,label,avatarUri="",mirror=false)=> <View style={{position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:"#08080d",alignItems:"center",justifyContent:"center"}}>{ref?<VideoTrack trackRef={ref} style={{width:"100%",height:"100%"}} objectFit="cover" mirror={mirror}/>:avatarUri?.length>5?<Image source={{uri:avatarUri}} style={{width:154,height:154,borderRadius:77,borderWidth:3,borderColor:"#e7b94b"}}/>:<View style={{width:154,height:154,borderRadius:77,backgroundColor:"#29293b",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:58,fontWeight:"900"}}>{(label||"U").slice(0,1).toUpperCase()}</Text></View>}</View>;
  const miniTile=(ref,label,avatarUri="",mirror=false)=> <View style={{width:112,height:154,borderRadius:14,overflow:"hidden",borderWidth:1.5,borderColor:"#fff",backgroundColor:"#171721",alignItems:"center",justifyContent:"center"}}>{ref?<VideoTrack trackRef={ref} style={{width:"100%",height:"100%"}} objectFit="cover" mirror={mirror}/>:avatarUri?.length>5?<Image source={{uri:avatarUri}} style={{width:"100%",height:"100%"}} resizeMode="cover"/>:<Text style={{color:"#fff",fontSize:28,fontWeight:"900"}}>{(label||"U").slice(0,1).toUpperCase()}</Text>}<Text style={{position:"absolute",bottom:5,left:6,color:"#fff",fontSize:11,fontWeight:"900",backgroundColor:"#0009",paddingHorizontal:5,borderRadius:5}}>{label}</Text></View>;
;
  return <KeyboardAvoidingView style={{flex:1,backgroundColor:"#000"}} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={0}>
    {isHost?fullTile(localVideo,displayName||"Host",profileImage||"",frontFacing):fullTile(hostRemote,active.ownerName||"Host",parseMeta(hostRemote?.participant?.metadata).profileImage||active.profileImage||"")}
    <TouchableOpacity activeOpacity={1} onPress={handleVideoTap} style={{position:"absolute",top:0,left:0,right:0,bottom:0}} />
    <View pointerEvents="none" style={{position:"absolute",left:14,bottom:122,zIndex:21,backgroundColor:"#090910b8",borderRadius:18,paddingHorizontal:10,paddingVertical:6}}><Text style={{color:"#ff5c86",fontSize:13,fontWeight:"900"}}>♥ {likeCount.toLocaleString("en-US")}</Text></View>
    <View pointerEvents="none" style={{position:"absolute",bottom:112,right:32,width:58,height:90,alignItems:"center",justifyContent:"center",zIndex:20}}>{heartBursts.map(h=><Animated.Text key={h.id} style={{position:"absolute",fontSize:42,color:h.color,textShadowColor:"#0008",textShadowRadius:5,transform:[{translateX:h.x},{translateY:h.y},{scale:h.scale}],opacity:h.opacity}}>❤️</Animated.Text>)}</View>
    <View pointerEvents="none" style={{position:"absolute",left:12,right:88,bottom:112,height:190,justifyContent:"flex-end",overflow:"visible",zIndex:19}}>{floatingEvents.filter(item=>item.kind!=="gift").map(item=><FloatingLiveEvent key={item.id} item={item}/>)}</View>
    <View pointerEvents="none" style={{position:"absolute",left:0,right:0,bottom:58,height:190,zIndex:22,alignItems:"center",justifyContent:"flex-end"}}>{floatingEvents.filter(item=>item.kind==="gift").map(item=><FloatingGiftCelebration key={item.id} item={item}/>)}</View>
    
    {isHost&&guestIdentity&&<View style={{position:"absolute",top:76,right:12}}>{(()=>{const guestTrack=remoteVideos.find(x=>x.participant?.identity===guestIdentity);return miniTile(guestTrack,guestName||"Guest",parseMeta(guestTrack?.participant?.metadata).profileImage||"");})()}</View>}
    {!isHost&&guestMode&&<View style={{position:"absolute",top:76,right:12}}>{miniTile(localVideo,displayName||"You",profileImage||"",frontFacing)}</View>}
    <View style={{position:"absolute",top:0,left:0,right:0,paddingTop:12,paddingHorizontal:12,paddingBottom:13,backgroundColor:"#0006"}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
        <TouchableOpacity onPress={isHost?onEnd:onLeave} style={{padding:5}}><Text style={{color:"#fff",fontSize:25,fontWeight:"900"}}>×</Text></TouchableOpacity>
        {creatorImage?<Image source={{uri:creatorImage}} style={{width:38,height:38,borderRadius:19,borderWidth:1.5,borderColor:"#fff"}}/>:<View style={{width:38,height:38,borderRadius:19,backgroundColor:"#555",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:18}}>👤</Text></View>}
        <View style={{flex:1}}>
          <Text numberOfLines={1} style={{color:"#fff",fontWeight:"900",fontSize:13}}>{creatorName}</Text>
          <Text style={{color:"#eee",fontSize:10}}>Gen-Live Creator</Text>
          <Animated.View style={{alignSelf:"flex-start",marginTop:5,transform:[{perspective:500},{scale:giftCardPulse},{rotateX:"-7deg"}]}}>
            <View style={{paddingHorizontal:9,paddingVertical:5,borderRadius:9,backgroundColor:"#4b3510",borderWidth:1,borderColor:"#f5cf62",shadowColor:"#ffcf4a",shadowOpacity:0.9,shadowRadius:9,elevation:9}}>
              <Text style={{color:"#ffe28a",fontSize:10,fontWeight:"900"}}>👑 GIFT LV {shownGiftLevel} · SCORE {shownGiftScore.toLocaleString("en-US")}</Text>
              <View style={{height:4,backgroundColor:"#6d572b",borderRadius:4,marginTop:4,overflow:"hidden"}}><View style={{height:4,width:giftProgress,backgroundColor:"#ffd45e",borderRadius:4}}/></View>
            </View>
          </Animated.View>
        </View>
        <View style={{backgroundColor:"#e51d45",borderRadius:16,paddingHorizontal:10,paddingVertical:7}}><Text style={{color:"#fff",fontSize:11,fontWeight:"900"}}>● LIVE</Text></View>
        <View style={{backgroundColor:"#0009",borderRadius:18,paddingHorizontal:10,paddingVertical:7}}><Text style={{color:"#fff",fontWeight:"900",fontSize:12}}>👁 {count}</Text></View>
        {isHost&&<TouchableOpacity onPress={()=>setHostControlsOpen(v=>!v)} style={{width:34,height:36,borderRadius:18,backgroundColor:"#0009",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:23,fontWeight:"900",lineHeight:25}}>⋮</Text></TouchableOpacity>}
      </View>
      <View style={{flexDirection:"row",alignItems:"center",gap:8,marginTop:9,marginLeft:42}}>
        <View style={{backgroundColor:"#ffffff25",borderRadius:13,paddingHorizontal:9,paddingVertical:5}}><Text style={{color:"#fff",fontSize:10,fontWeight:"800"}}>LIVE BROADCAST</Text></View>
        <View style={{backgroundColor:"#ffffff25",borderRadius:13,paddingHorizontal:9,paddingVertical:5}}><Text style={{color:"#fff",fontSize:10,fontWeight:"800"}}>Viewers {count}</Text></View>
      </View>
    </View>
    
    {!!giftNotice&&<Animated.View style={{position:"absolute",top:"42%",alignSelf:"center",backgroundColor:"#000b",borderRadius:20,paddingHorizontal:22,paddingVertical:14,transform:[{scale:giftScale}]}}><Text style={{color:"#fff",fontSize:20,fontWeight:"900",textAlign:"center"}}>🎁 {giftNotice} ✨</Text></Animated.View>}
    {!!inviteNotice&&<View style={{position:"absolute",top:62,left:12,right:12,backgroundColor:"#302033",borderRadius:12,padding:10}}><Text style={{color:GOLD,textAlign:"center",fontWeight:"800"}}>{inviteNotice}</Text></View>}

    {!isHost&&incomingInvite&&<View style={{position:"absolute",top:108,left:12,right:12,backgroundColor:"#302033",borderRadius:13,padding:12,gap:8}}><Text style={{color:"#fff",fontWeight:"900"}}>{incomingInvite.name} invited you to LIVE.</Text><View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Btn title="ACCEPT INVITE" onPress={acceptInvite}/></View><View style={{flex:1}}><Btn title="REJECT" color="#555568" onPress={rejectInvite}/></View></View></View>}
    {canPublish&&<TouchableOpacity onPress={flipCamera} disabled={busy||!cameraOn} style={{position:"absolute",right:12,top:112,alignItems:"center",backgroundColor:"#0006",borderRadius:18,padding:8}}><Text style={{fontSize:22,color:"#fff"}}>🔄</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"800"}}>Flip</Text></TouchableOpacity>}
    {!!hostControlsOpen&&isHost&&<View style={{position:"absolute",top:76,right:12,backgroundColor:"#17131eee",borderRadius:14,padding:10,gap:8,minWidth:142}}>
      <TouchableOpacity onPress={mic} style={{padding:7}}><Text style={{color:"#fff",fontWeight:"800"}}>{micOn?"🎙 Mute mic":"🔇 Unmute mic"}</Text></TouchableOpacity>
      <TouchableOpacity onPress={cam} style={{padding:7}}><Text style={{color:"#fff",fontWeight:"800"}}>{cameraOn?"📷 Camera off":"📷 Camera on"}</Text></TouchableOpacity>
      <TouchableOpacity onPress={()=>setGuestPanelOpen(v=>!v)} style={{padding:7}}><Text style={{color:"#fff",fontWeight:"800"}}>👥 Guest controls</Text></TouchableOpacity>
      <TouchableOpacity onPress={()=>{setGiftLevelDashboardOpen(v=>!v);setHostControlsOpen(false);loadGiftLevelDashboard();}} style={{padding:7}}><Text style={{color:"#ffd36a",fontWeight:"900"}}>🎁 Gift Levels Dashboard</Text></TouchableOpacity>
      <TouchableOpacity onPress={onEnd} style={{padding:7}}><Text style={{color:"#ff6680",fontWeight:"900"}}>End LIVE</Text></TouchableOpacity>
    </View>}
    {!!giftLevelDashboardOpen&&isHost&&<View style={{position:"absolute",top:82,left:12,right:12,maxHeight:360,backgroundColor:"#17131ef5",borderRadius:18,borderWidth:1,borderColor:"#8d5acb",padding:14,gap:10,zIndex:30}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={{color:"#fff",fontSize:16,fontWeight:"900"}}>🎁 LIVE GIFT LEVELS</Text><TouchableOpacity onPress={()=>setGiftLevelDashboardOpen(false)}><Text style={{color:"#fff",fontSize:22,fontWeight:"900"}}>×</Text></TouchableOpacity></View>
      <Text style={{color:"#aaaabd",fontSize:11}}>Host dashboard · aapke gift activity levels</Text>
      {giftLevelDashboard.loading&&<Text style={{color:"#e7b94b",fontSize:12}}>Loading levels…</Text>}
      {!!giftLevelDashboard.error&&<Text style={{color:"#ff8ca3",fontSize:11}}>{giftLevelDashboard.error}</Text>}
      {[
        {key:"sender",label:"🎁 GIFT SENDER",color:"#b78cff"},
        {key:"receiver",label:"🏆 GIFT RECEIVER",color:"#e7b94b"}
      ].map(track=>{const item=giftLevelDashboard[track.key]||{};const progress=Math.max(0,Math.min(100,Number(item.progressPercent||0)));return <View key={track.key} style={{backgroundColor:"#25253a",borderRadius:13,padding:11,borderWidth:1,borderColor:track.color,gap:5}}>
        <Text style={{color:"#aaaabd",fontSize:10,fontWeight:"900"}}>{track.label}</Text>
        <Text style={{color:"#fff",fontSize:15,fontWeight:"900"}}>Level {Number(item.level||1)} · {item.category||"Starter"}</Text>
        <Text style={{color:track.color,fontSize:12,fontWeight:"800"}}>{Number(item.totalCoins||0).toLocaleString("en-US")} gift coins</Text>
        <View style={{height:6,backgroundColor:"#11101a",borderRadius:5,overflow:"hidden"}}><View style={{height:6,width:progress+"%",backgroundColor:track.color,borderRadius:5}}/></View>
        <Text style={{color:"#aaaabd",fontSize:10}}>{item.nextLevelCoins?Math.max(0,Number(item.nextLevelCoins)-Number(item.totalCoins||0)).toLocaleString("en-US")+" coins to next level":"Maximum level reached"} · {progress}%</Text>
      </View>;})}
      <TouchableOpacity onPress={loadGiftLevelDashboard} style={{backgroundColor:"#ff315f",padding:10,borderRadius:11,alignItems:"center"}}><Text style={{color:"#fff",fontWeight:"900"}}>↻ Refresh levels</Text></TouchableOpacity>
    </View>}
    {!!guestPanelOpen&&isHost&&<View style={{position:"absolute",left:10,right:10,bottom:158,maxHeight:310,backgroundColor:"#17131ef5",borderRadius:16,borderWidth:1,borderColor:"#8d5acb",padding:12,gap:9,zIndex:35}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={{color:"#fff",fontWeight:"900",fontSize:15}}>👥 GUESTS · {pending.length} requests</Text><TouchableOpacity onPress={()=>setGuestPanelOpen(false)}><Text style={{color:"#fff",fontSize:22,fontWeight:"900"}}>×</Text></TouchableOpacity></View>
      {guestIdentity&&<View style={{backgroundColor:"#292438",borderRadius:11,padding:9,gap:7}}>
        <Text style={{color:GOLD,fontWeight:"900"}}>{guestName} is LIVE as guest</Text>
        <View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Btn title={guestMicMuted?"UNMUTE GUEST":"MUTE GUEST"} color="#45445b" onPress={toggleGuestMute}/></View><View style={{flex:1}}><Btn title="REMOVE GUEST" color="#a32242" onPress={removeGuest}/></View></View>
      </View>}
      {pending.length>0?<ScrollView style={{maxHeight:190}} keyboardShouldPersistTaps="always" contentContainerStyle={{gap:8}}>
        {pending.map(item=><View key={item.identity} style={{flexDirection:"row",alignItems:"center",gap:8,backgroundColor:"#292438",borderRadius:11,padding:8}}>
          {item.profileImage?.length>5?<Image source={{uri:item.profileImage}} style={{width:38,height:38,borderRadius:19}}/>:<View style={{width:38,height:38,borderRadius:19,backgroundColor:"#45445b",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontWeight:"900"}}>{(item.name||"G").slice(0,1).toUpperCase()}</Text></View>}
          <Text numberOfLines={1} style={{color:"#fff",fontWeight:"800",flex:1}}>{item.name}</Text>
          <TouchableOpacity disabled={!!guestIdentity||busy} onPress={()=>approveGuest(item.identity,item.name)} style={{backgroundColor:guestIdentity?"#555568":PINK,paddingHorizontal:10,paddingVertical:8,borderRadius:8}}><Text style={{color:"#fff",fontSize:11,fontWeight:"900"}}>Accept</Text></TouchableOpacity>
          <TouchableOpacity onPress={()=>rejectRequest(item.identity)} style={{backgroundColor:"#555568",paddingHorizontal:10,paddingVertical:8,borderRadius:8}}><Text style={{color:"#fff",fontSize:11,fontWeight:"900"}}>Reject</Text></TouchableOpacity>
        </View>)}
      </ScrollView>:<Text style={{color:"#bbb",fontSize:12}}>Abhi koi guest request nahi aayi.</Text>}
      <Text style={{color:"#aaaabd",fontSize:10}}>Viewers ko invite bhi kar sakte hain:</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}>
        {Array.from(room.remoteParticipants.values()).filter(p=>p.identity!==guestIdentity&&!pending.some(item=>item.identity===p.identity)).map(p=><TouchableOpacity key={p.identity} onPress={()=>inviteViewer(p.identity,p.name)} style={{backgroundColor:"#343447",padding:8,borderRadius:8}}><Text style={{color:"#fff",fontSize:11}}>＋ {p.name||"Viewer"}</Text></TouchableOpacity>)}
      </ScrollView>
    </View>}
    <View style={{position:"absolute",left:10,right:10,bottom:15,gap:9}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
        <TextInput value={commentText} onChangeText={setCommentText} blurOnSubmit={false} placeholder="Add a comment..." placeholderTextColor="#ddd" returnKeyType="send" onSubmitEditing={postComment} style={{flex:1,color:"#fff",backgroundColor:"#0009",borderWidth:1,borderColor:"#ffffff55",borderRadius:22,paddingHorizontal:15,paddingVertical:10,fontSize:13}}/>
        <TouchableOpacity onPress={postComment} style={{backgroundColor:PINK,borderRadius:20,paddingHorizontal:15,paddingVertical:11}}><Text style={{color:"#fff",fontWeight:"900"}}>{pendingGift?"SEND GIFT":"Send"}</Text></TouchableOpacity>
      </View>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-around",backgroundColor:"#0005",borderRadius:18,paddingVertical:6}}>
        <TouchableOpacity onPress={()=>setInviteNotice("Emoji reactions coming soon.")} style={{alignItems:"center",paddingHorizontal:8}}><Text style={{fontSize:23}}>😊</Text></TouchableOpacity>
        <TouchableOpacity onPress={()=>isHost?setGuestPanelOpen(v=>!v):requestJoin()} style={{alignItems:"center",paddingHorizontal:8}}><View><Text style={{fontSize:23}}>👥</Text>{isHost&&pending.length>0&&<View style={{position:"absolute",top:-4,right:-8,minWidth:16,height:16,borderRadius:8,backgroundColor:PINK,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:9,fontWeight:"900"}}>{pending.length>9?"9+":pending.length}</Text></View>}</View><Text style={{color:"#fff",fontSize:9,fontWeight:"800"}}>{isHost?"Guests":"Join"}</Text></TouchableOpacity>
        <TouchableOpacity onPress={()=>setGiftPanelOpen(true)} style={{alignItems:"center",paddingHorizontal:8}}><Text style={{fontSize:23}}>🌹</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"800"}}>Rose</Text></TouchableOpacity>
        <TouchableOpacity onPress={()=>setGiftPanelOpen(v=>!v)} style={{alignItems:"center",paddingHorizontal:8}}><Text style={{fontSize:23}}>🎁</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"800"}}>Gift</Text></TouchableOpacity>
        <TouchableOpacity onPress={async()=>{try{await Share.share({message:"Join "+creatorName+"'s LIVE on Gen-Live!"});}catch(e){Alert.alert("Share",e.message||"Share nahi hua.");}}} style={{alignItems:"center",paddingHorizontal:8}}><Text style={{fontSize:23}}>➤</Text><Text style={{color:"#fff",fontSize:9,fontWeight:"800"}}>Share</Text></TouchableOpacity>
      </View>
      {canPublish&&!isHost&&<View style={{alignSelf:"flex-start",backgroundColor:"#0009",borderRadius:16,paddingHorizontal:10,paddingVertical:6}}><Text style={{color:"#fff",fontSize:10,fontWeight:"800"}}>{micOn?"Mic on":"Mic off"} • {cameraOn?"Camera on":"Camera off"}</Text></View>}
    </View>
    {giftPanelOpen&&<View style={{position:"absolute",left:10,right:10,bottom:12,zIndex:90,elevation:30}}><LiveGiftingPage embedded onClose={()=>setGiftPanelOpen(false)} coinBalance={coinBalance} initialGift="rose" recipientProfile={{name:creatorName,image:creatorImage}} onNeedCoins={gift=>Alert.alert("Coins kam hain","Is gift ke liye "+Number(gift?.coins||0).toLocaleString("en-US")+" coins chahiye. Google Play coin purchase abhi integrate nahi hui.")} onPrepareGift={gift=>{setPendingGift({...gift,demo:false});setCommentText("🎁 "+gift.name+" ×1");setGiftPanelOpen(false);}} onPrepareDemoGift={gift=>{setPendingGift({...gift,demo:true});setCommentText("🎁 "+gift.name+" ×1 (DEMO)");setGiftPanelOpen(false);}}/>}</View>}
  </KeyboardAvoidingView>;
}

export default function LiveScreen({user,username,profileImage,onBack,allowStart=true,embedded=false,autoStart=false}) {
  const [sessions,setSessions]=useState([]),[loading,setLoading]=useState(false),[joining,setJoining]=useState(false),[role,setRole]=useState(null),[active,setActive]=useState(null),[connected,setConnected]=useState(false),[refreshing,setRefreshing]=useState(false),[startError,setStartError]=useState("");
  const {height:windowHeight}=useWindowDimensions();
  const [feedIndex,setFeedIndex]=useState(0),[previewData,setPreviewData]=useState(null),[feedHeight,setFeedHeight]=useState(windowHeight);
  const autoStartedRef=useRef(false);
  const [previewFacing,setPreviewFacing]=useState("front");
  const [broadcastMode,setBroadcastMode]=useState(null);
  const [selectedSession,setSelectedSession]=useState(null);
  const [preLivePanel,setPreLivePanel]=useState("");
  const [beautifyOn,setBeautifyOn]=useState(false);
  const [liveTitle,setLiveTitle]=useState("Welcome to my LIVE");
  const [liveGoalOn,setLiveGoalOn]=useState(true);
  const errorText=(value,fallback)=>{if(typeof value==="string"&&value.trim())return value;if(value&&typeof value==="object")return String(value.message||value.error_description||value.error||value.details||value.code||fallback);return fallback;};
  const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
  const loadSessions=useCallback(async()=>{if(!user?.token)return;setRefreshing(true);try{const r=await fetch(API+"/api/live/list",{headers});const d=await readLiveApiJson(r,"Live list ka server response invalid hai.");if(!r.ok)throw new Error(errorText(d.error||d.message,"Live list nahi hui."));setSessions((d.sessions||[]).filter(x=>x.ownerId!==user.id));}catch(e){Alert.alert("Live",e.message||"Live list nahi hui.");}finally{setRefreshing(false);}},[headers,user?.token,user?.id]);
  useEffect(()=>{if(embedded)return;loadSessions();const timer=setInterval(loadSessions,10000);return()=>clearInterval(timer);},[loadSessions,embedded]);
  const token=async(nextRole,roomName,broadcastType="camera-live")=>{const r=await fetch(API+"/api/live/token",{method:"POST",headers,body:JSON.stringify({role:nextRole,roomName,broadcastType,displayName:username||"User",ownerName:username||"Creator",profileImage:profileImage||""})});const d=await readLiveApiJson(r,"LIVE token server response invalid hai.");if(!r.ok)throw new Error(errorText(d.error||d.message,"Live token nahi mila."));return d;};
  const currentFeedSession=sessions[feedIndex]||null;
  useEffect(()=>{
    let alive=true;
    setPreviewData(null);
    if(!currentFeedSession||!user?.token||active)return;
    (async()=>{
      try{
        const data=await token("viewer",currentFeedSession.roomName,currentFeedSession.broadcastType||"camera-live");
        if(alive&&data?.serverUrl&&data?.token)setPreviewData(data);
      }catch(_){if(alive)setPreviewData(null);}
    })();
    return()=>{alive=false;};
  },[currentFeedSession?.roomName,currentFeedSession?.broadcastType,user?.token,active?.roomName]);

  const start=async()=>{if(!user?.token||!user?.id){const message="Live ke liye login karein.";setStartError(message);if(!embedded)Alert.alert("Login required",message);return;}setLoading(true);setStartError("");try{const id=String(user.id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,18)||"creator";const d=await token("host","gvl_"+id+"_"+Date.now());if(!d?.serverUrl||!d?.token)throw new Error(errorText(d?.error||d?.message,"Live server se valid connection details nahi mile."));setRole("host");setActive({...d,ownerName:username||"Creator",profileImage:profileImage||""});setConnected(false);}catch(e){const message=errorText(e?.message||e,"Live start nahi hui.");setStartError(message);if(!embedded)Alert.alert("Go Live",message);}finally{setLoading(false);}};
  useEffect(()=>{if(embedded&&autoStart&&!autoStartedRef.current){autoStartedRef.current=true;setStartError("");}},[embedded,autoStart]);
  const join=async(item)=>{if(item.broadcastType==="multi-broadcast"){setSelectedSession(item);setBroadcastMode("multi");return;}if(item.broadcastType==="mobile-gaming"){setSelectedSession(item);setBroadcastMode("mobile");return;}setJoining(true);try{const d=await token("viewer",item.roomName,item.broadcastType||"camera-live");setRole("viewer");setActive({...d,ownerName:item.ownerName||"Creator",profileImage:item.profileImage||""});setConnected(false);}catch(e){Alert.alert("Join Live",e.message||"Live join nahi hui.");loadSessions();}finally{setJoining(false);}};
  const end=async()=>{if(!active?.roomName)return;try{const r=await fetch(API+"/api/live/end",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName})});const d=await readLiveApiJson(r,"LIVE end server response invalid hai.");if(!r.ok)throw new Error(errorText(d.error||d.message,"Live end nahi hui."));setActive(null);setRole(null);setConnected(false);if(embedded){onBack?.();return;}loadSessions();}catch(e){Alert.alert("End Live",errorText(e?.message||e,"Live end nahi hui."));}};
  const leave=()=>{setActive(null);setRole(null);setConnected(false);loadSessions();};
  if(broadcastMode==="multi")return <MultiBroadcastScreen user={user} username={username} profileImage={profileImage} initialSession={selectedSession} onBack={()=>{setBroadcastMode(null);setSelectedSession(null);loadSessions();}}/>;
  if(broadcastMode==="mobile")return <MobileGamingScreen user={user} username={username} profileImage={profileImage} initialSession={selectedSession} onBack={()=>{setBroadcastMode(null);setSelectedSession(null);loadSessions();}}/>;
  if(active)return <View style={{flex:1,backgroundColor:BG}}><LiveKitRoom serverUrl={active.serverUrl} token={active.token} connect audio={role==="host"} video={role==="host"} options={{adaptiveStream:true,dynacast:true}} onConnected={()=>setConnected(true)} onDisconnected={()=>{setConnected(false);if(role==="viewer"){setActive(null);setRole(null);}}}><RoomContent role={role} displayName={username||"User"} profileImage={profileImage} active={active} headers={headers} user={user} onEnd={end} onLeave={leave} embedded={embedded}/></LiveKitRoom>{!connected&&<View pointerEvents="none" style={{position:"absolute",top:60,left:0,right:0,alignItems:"center"}}><Text style={{color:"#fff",backgroundColor:"#000b",padding:8,borderRadius:9}}>Connecting to Live Engine...</Text></View>}</View>;
  if(embedded)return <View style={{flex:1,backgroundColor:"#08080d"}}>
    <CameraView style={{position:"absolute",top:0,left:0,right:0,bottom:0}} facing={previewFacing} mode="video" mute />
    <View style={{flex:1,backgroundColor:"#0005",paddingTop:18,paddingHorizontal:18,paddingBottom:12,justifyContent:"space-between"}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
        <TouchableOpacity onPress={onBack} style={{width:42,height:42,borderRadius:22,backgroundColor:"#0009",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:25}}>×</Text></TouchableOpacity>
        <View style={{backgroundColor:"#17131dcc",borderRadius:18,paddingHorizontal:14,paddingVertical:9}}><Text style={{color:"#fff",fontWeight:"900"}}>♢ Scaled LIVE Rewards</Text></View>
        <TouchableOpacity onPress={()=>setPreLivePanel(preLivePanel==="Rewards"?"":"Rewards")} style={{width:42,height:42,borderRadius:22,backgroundColor:"#0009",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:22}}>♛</Text></TouchableOpacity>
      </View>
      <View style={{alignItems:"center",paddingHorizontal:18}}>
        <Text style={{color:"#fff",fontSize:19,fontWeight:"900",textAlign:"center",textShadowColor:"#000",textShadowRadius:8}}>Collect Diamonds from Gifts or Star Comments!</Text>
        <View style={{height:170}}/>
        <TextInput value={liveTitle} onChangeText={setLiveTitle} placeholder="Welcome to my LIVE" placeholderTextColor="#eee" style={{width:"100%",backgroundColor:"#0009",borderRadius:14,padding:13,color:"#fff",fontWeight:"800",textAlign:"center",borderWidth:1,borderColor:"#ffffff55"}}/>
        <TouchableOpacity onPress={()=>setLiveGoalOn(v=>!v)} style={{marginTop:10,alignSelf:"flex-end",backgroundColor:"#0009",borderRadius:18,paddingHorizontal:13,paddingVertical:8}}><Text style={{color:"#fff",fontWeight:"800"}}>{liveGoalOn?"🎯 LIVE goal  ON":"🎯 LIVE goal  OFF"}</Text></TouchableOpacity>
      </View>
      <View style={{backgroundColor:"#111019eF",borderRadius:22,padding:14,gap:13}}>
        <View style={{flexDirection:"row",justifyContent:"space-around"}}>
          {[
            ["↻","Flip",()=>setPreviewFacing(v=>v==="front"?"back":"front")],
            ["✧",beautifyOn?"Beautify ON":"Beautify",()=>setBeautifyOn(v=>!v)],
            ["◇","Effects",()=>setPreLivePanel(preLivePanel==="Effects"?"":"Effects")],
            ["⚙","Settings",()=>setPreLivePanel(preLivePanel==="Settings"?"":"Settings")],
            ["♡","Fan Club",()=>setPreLivePanel(preLivePanel==="Fan Club"?"":"Fan Club")]
          ].map(([ico,label,action])=><TouchableOpacity key={label} onPress={action} style={{alignItems:"center",flex:1,gap:5}}><Text style={{color:"#fff",fontSize:23}}>{ico}</Text><Text style={{color:"#fff",fontSize:10,fontWeight:"800"}}>{label}</Text></TouchableOpacity>)}
        </View>
        <View style={{flexDirection:"row",justifyContent:"space-around"}}>
          {[
            ["↗","Service+",()=>setPreLivePanel(preLivePanel==="Service+"?"":"Service+")],
            ["▣","Interact",()=>setPreLivePanel(preLivePanel==="Interact"?"":"Interact")],
            ["➤","Share",()=>setPreLivePanel(preLivePanel==="Share"?"":"Share")],
            ["♨","Promote",()=>setPreLivePanel(preLivePanel==="Promote"?"":"Promote")]
          ].map(([ico,label,action])=><TouchableOpacity key={label} onPress={action} style={{alignItems:"center",flex:1,gap:5}}><Text style={{color:"#fff",fontSize:23}}>{ico}</Text><Text style={{color:"#fff",fontSize:10,fontWeight:"800"}}>{label}</Text></TouchableOpacity>)}
        </View>
        {!!preLivePanel&&<View style={{backgroundColor:"#292638",borderRadius:12,padding:10}}><Text style={{color:"#fff",fontWeight:"900",textAlign:"center"}}>{preLivePanel}</Text><Text style={{color:"#ddd",fontSize:11,textAlign:"center",marginTop:4}}>{preLivePanel==="Effects"?"LIVE effects and face filters":preLivePanel==="Settings"?"Camera, comment and LIVE preferences":preLivePanel==="Rewards"?"LIVE rewards and creator diamonds":preLivePanel==="Fan Club"?"Fan Club tools":preLivePanel==="Interact"?"Viewer interaction tools":preLivePanel==="Share"?"Share your LIVE invitation":preLivePanel==="Promote"?"Promote your LIVE broadcast":"LIVE support tools"}</Text></View>}
        {!!startError&&<Text style={{color:"#ff9bad",textAlign:"center",fontSize:12}}>{startError}</Text>}
        <TouchableOpacity onPress={start} disabled={loading} style={{backgroundColor:loading?"#9d2445":PINK,borderRadius:30,paddingVertical:17,alignItems:"center"}}><Text style={{color:"#fff",fontSize:17,fontWeight:"900"}}>{loading?"CONNECTING...":"Go LIVE"}</Text></TouchableOpacity>
        <View style={{flexDirection:"row",justifyContent:"space-around",paddingTop:2}}>
          <TouchableOpacity onPress={()=>{setSelectedSession(null);setBroadcastMode("multi");}}><Text style={{color:"#bbb",fontSize:11}}>☎ Voice chat</Text></TouchableOpacity>
          <Text style={{color:"#fff",fontSize:11,fontWeight:"900"}}>▣ Device camera</Text>
          <TouchableOpacity onPress={()=>{setSelectedSession(null);setBroadcastMode("mobile");}}><Text style={{color:"#fff",fontSize:11,fontWeight:"900"}}>▣ Mobile gaming</Text></TouchableOpacity>
        </View>
      </View>
    </View>
    {loading&&<View style={{position:"absolute",top:"48%",left:0,right:0,alignItems:"center"}}><ActivityIndicator color={PINK} size="large"/><Text style={{color:"#fff",marginTop:8,fontWeight:"900"}}>LIVE CONNECT HO RAHI HAI...</Text></View>}
  </View>;
  return <View style={{flex:1,backgroundColor:"#08080d"}} onLayout={e=>setFeedHeight(e.nativeEvent.layout.height)}>
    {!!previewData&&!!currentFeedSession&&<View pointerEvents="none" style={{position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:0}}><LiveKitRoom serverUrl={previewData.serverUrl} token={previewData.token} connect audio={false} video={false} options={{adaptiveStream:true,dynacast:true}}><LiveFeedVideo previewData={previewData} ownerName={currentFeedSession.ownerName}/></LiveKitRoom></View>}
    <ScrollView
      key={"live-feed-"+sessions.length}
      pagingEnabled
      snapToInterval={feedHeight||windowHeight}
      decelerationRate="fast"
      showsVerticalScrollIndicator={false}
      onMomentumScrollEnd={e=>{const next=Math.max(0,Math.min(sessions.length-1,Math.round(e.nativeEvent.contentOffset.y/(feedHeight||windowHeight))));setFeedIndex(next);}}
      scrollEventThrottle={16}
      style={{flex:1,zIndex:1}}
      contentContainerStyle={{flexGrow:1}}
    >
      {!sessions.length?<View style={{height:feedHeight||windowHeight,alignItems:"center",justifyContent:"center",padding:28,backgroundColor:"#10101a"}}><Text style={{color:"#fff",fontSize:20,fontWeight:"900",textAlign:"center"}}>{refreshing?"LIVE creators dhoonde ja rahe hain...":"Abhi koi creator LIVE nahi hai."}</Text>{refreshing&&<ActivityIndicator color={PINK} style={{marginTop:16}}/>}</View>:
      sessions.map((item,index)=><View key={item.roomName} style={{height:feedHeight||windowHeight,justifyContent:"flex-end",paddingHorizontal:18,paddingBottom:34,backgroundColor:"transparent"}}>
        <View style={{backgroundColor:"#0008",borderRadius:16,padding:14,gap:8}}>
          <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
            {item.profileImage?<Image source={{uri:item.profileImage}} style={{width:46,height:46,borderRadius:23,borderWidth:1.5,borderColor:"#fff"}}/>:<View style={{width:46,height:46,borderRadius:23,backgroundColor:"#39394d",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:20}}>👤</Text></View>}
            <View style={{flex:1}}><Text style={{color:"#fff",fontWeight:"900",fontSize:16}}>{item.ownerName||"Creator"}</Text><Text style={{color:PINK,fontSize:12,fontWeight:"900"}}>● LIVE</Text></View>
          </View>
          <TouchableOpacity onPress={()=>join(item)} disabled={joining} style={{backgroundColor:PINK,paddingVertical:14,borderRadius:28,alignItems:"center",opacity:joining?0.7:1}}><Text style={{color:"#fff",fontSize:16,fontWeight:"900"}}>{joining?"CONNECTING...":"JOIN"}</Text></TouchableOpacity>
        </View>
        {index===0&&allowStart&&<TouchableOpacity onPress={start} disabled={loading} style={{alignSelf:"center",marginTop:12,backgroundColor:"#17131dcc",paddingHorizontal:18,paddingVertical:10,borderRadius:22}}><Text style={{color:"#fff",fontWeight:"900"}}>{loading?"CONNECTING...":"＋ GO LIVE"}</Text></TouchableOpacity>}
      </View>)}
    </ScrollView>
    <View pointerEvents="box-none" style={{position:"absolute",top:12,left:12,right:12,zIndex:5,flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
      <TouchableOpacity onPress={onBack} style={{backgroundColor:"#0009",width:40,height:40,borderRadius:20,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:27}}>‹</Text></TouchableOpacity>
      <Text style={{color:"#fff",fontWeight:"900",fontSize:16,textShadowColor:"#000",textShadowRadius:8}}>GEN-LIVE</Text>
      <TouchableOpacity onPress={()=>{setFeedIndex(0);loadSessions();}} style={{backgroundColor:"#0009",paddingHorizontal:13,paddingVertical:10,borderRadius:20}}><Text style={{color:GOLD,fontWeight:"900"}}>{refreshing?"...":"Refresh"}</Text></TouchableOpacity>
    </View>
    {!!startError&&<Text style={{position:"absolute",top:62,left:18,right:18,color:"#ff9bad",backgroundColor:"#000b",padding:8,borderRadius:8,textAlign:"center"}}>{startError}</Text>}
  </View>;
}
