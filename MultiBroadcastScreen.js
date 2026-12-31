import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Image, ImageBackground, KeyboardAvoidingView, Share, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { AudioSession, LiveKitRoom, VideoTrack, useTracks, useRoomContext, isTrackReference } from "@livekit/react-native";
import { Track, RoomEvent } from "livekit-client";
import { Audio, Video } from "expo-av";
import LION_GIFT_VIDEO from "./assets/videos/lion-gift.mp4";
import DRAGON_GIFT_VIDEO from "./assets/videos/dragon-gift.mp4";
import LiveGiftingPage from "./LiveGiftingPage";

const API="https://gen-live-background-api.vercel.app";
const DATABASE_URL="https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app";
const PINK="#ff315f", BG="#10101a", CARD="#1c1c2b", MUTED="#aaaabd";
function Button({title,onPress,color=PINK,disabled=false}) {
  return <TouchableOpacity disabled={disabled} onPress={onPress} style={{backgroundColor:disabled?"#555568":color,padding:12,borderRadius:12,alignItems:"center",opacity:disabled?0.65:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{title}</Text></TouchableOpacity>;
}
async function jsonResponse(response,label) {
  const raw=await response.text();
  let data={}; try{data=raw?JSON.parse(raw):{};}catch(_){throw new Error(label+" (HTTP "+response.status+"): invalid server response.");}
  if(!response.ok)throw new Error(data.error||label);
  return data;
}
function encode(value){return new TextEncoder().encode(JSON.stringify(value));}
function decode(value){try{return JSON.parse(new TextDecoder().decode(value));}catch(_){return null;}}
function parseMeta(value){try{return typeof value==="string"?JSON.parse(value||"{}"):(value||{});}catch(_){return {};}}
async function playIncomingGiftSound(){try{const {sound}=await Audio.Sound.createAsync(GIFT_SOUND,{shouldPlay:true,volume:0.95,rate:0.96,shouldCorrectPitch:true});let pass=0;sound.setOnPlaybackStatusUpdate(async status=>{if(status?.didJustFinish){pass+=1;if(pass===1){try{await sound.setRateAsync(1.2,true);await sound.setPositionAsync(0);await sound.replayAsync();}catch(_){sound.unloadAsync().catch(()=>{});}}else sound.unloadAsync().catch(()=>{});}});}catch(_){}}
function FloatingMultiEvent({item}) {
  const y=React.useRef(new Animated.Value(0)).current;
  const opacity=React.useRef(new Animated.Value(1)).current;
  useEffect(()=>{Animated.parallel([Animated.timing(y,{toValue:-86,duration:3000,useNativeDriver:true}),Animated.sequence([Animated.delay(2200),Animated.timing(opacity,{toValue:0,duration:650,useNativeDriver:true})])]).start();},[y,opacity]);
  return <Animated.View pointerEvents="none" style={{alignSelf:"flex-start",maxWidth:"92%",marginBottom:5,opacity,transform:[{translateY:y}]}}>
    <View style={{flexDirection:"row",alignItems:"center",backgroundColor:item.kind==="gift"?"#382448ee":"#10101aeb",borderWidth:1,borderColor:item.kind==="gift"?"#ffcf63":"#ffffff55",borderRadius:20,paddingVertical:5,paddingHorizontal:9,gap:7}}>
      {item.image?<Image source={{uri:item.image}} style={{width:25,height:25,borderRadius:13}}/>:<View style={{width:25,height:25,borderRadius:13,backgroundColor:"#51405d",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontWeight:"900"}}>{(item.name||"U").slice(0,1).toUpperCase()}</Text></View>}
      <View style={{flexShrink:1}}><Text numberOfLines={1} style={{color:item.kind==="gift"?"#ffd36a":"#fff",fontSize:10,fontWeight:"900"}}>{item.name||"Viewer"}</Text><Text numberOfLines={2} style={{color:"#fff",fontSize:12,fontWeight:"700"}}>{item.kind==="gift"?"sent "+(item.gift||"Gift"):item.text}</Text></View>
      {item.kind==="gift"&&<Text style={{fontSize:34}}>{item.emoji||"🎁"}</Text>}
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
}function MultiRoom({user,username,profileImage,active,onEnd,onLeave}) {
  const room=useRoomContext();
  useEffect(()=>{const startAudio=async()=>{try{await AudioSession.startAudioSession();}catch(error){console.log("MULTI BROADCAST AUDIO SESSION:",error?.message||error);}};startAudio();return()=>{try{AudioSession.stopAudioSession();}catch(_){}};},[]);
  const tracks=useTracks([Track.Source.Camera]).filter(isTrackReference);
  const localVideo=tracks.find(x=>x.participant?.isLocal);
  const remoteParticipants=Array.from(room.remoteParticipants.values());
  const [tick,setTick]=useState(0),[pending,setPending]=useState([]),[invite,setInvite]=useState(null);
  const [micOn,setMicOn]=useState(active.role==="host"),[cameraOn,setCameraOn]=useState(active.role==="host");
  const [isGuestSeat,setIsGuestSeat]=useState(false);
  const [busy,setBusy]=useState(false),[messages,setMessages]=useState([]),[comment,setComment]=useState("");
  const [mutedAudio,setMutedAudio]=useState({});
  const [floatingEvents,setFloatingEvents]=useState([]);
  const floatingId=React.useRef(0);
  const pushFloating=useCallback(event=>{const item={...event,id:++floatingId.current};setFloatingEvents(old=>[...old.slice(-5),item]);setTimeout(()=>setFloatingEvents(old=>old.filter(x=>x.id!==item.id)),3200);},[]);
  const [coinBalance,setCoinBalance]=useState(0);
  const [giftOpen,setGiftOpen]=useState(false),[giftBusy,setGiftBusy]=useState(false),[giftNotice,setGiftNotice]=useState("");
  const [lionGiftKey,setLionGiftKey]=useState(0);
  const [pendingGift,setPendingGift]=useState(null);
  const [guestPanelOpen,setGuestPanelOpen]=useState(false);
  const [menuOpen,setMenuOpen]=useState(false);
  const levelPulse=React.useRef(new Animated.Value(1)).current;
  useEffect(()=>{const loop=Animated.loop(Animated.sequence([Animated.timing(levelPulse,{toValue:1.055,duration:900,useNativeDriver:true}),Animated.timing(levelPulse,{toValue:1,duration:900,useNativeDriver:true})]));loop.start();return()=>loop.stop();},[levelPulse]);
  const [heartBursts,setHeartBursts]=useState([]);
  const [likeCount,setLikeCount]=useState(Number(active?.likeCount)||0);
  const lastTap=React.useRef({}),heartId=React.useRef(0);
  const isHost=active.role==="host";
  useEffect(()=>{let alive=true;const load=async()=>{if(!user?.id||!user?.token)return;try{const response=await fetch(`${DATABASE_URL}/wallets/${encodeURIComponent(user.id)}.json?auth=${encodeURIComponent(user.token)}`,{headers:{"Cache-Control":"no-cache"}});const data=await response.json().catch(()=>null);if(response.ok&&alive)setCoinBalance(Math.max(0,Number(data?.coinsBalance??data?.coins??0)||0));}catch(_){}};load();return()=>{alive=false;};},[user?.id,user?.token]);
  const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
  const send=useCallback(async(message,identity)=>{
    if(!room?.localParticipant || (room.state && room.state!=="connected")) throw new Error("LIVE connection reconnect ho rahi hai. 2-3 second baad dobara SEND karein.");
    try {
      await room.localParticipant.publishData(encode(message),{reliable:true,...(identity?{destinationIdentities:[identity]}:{})},"gvl-multi-broadcast");
    } catch(error) {
      const detail=String(error?.message||error||"");
      if(/pc manager is closed|peer.?connection.*closed|not connected/i.test(detail)) throw new Error("LIVE connection temporarily band ho gayi hai. LIVE reconnect hone dein, phir gift dobara SEND karein.");
      throw error;
    }
  },[room]);
  const control=useCallback(async(identity,action,trackSid,trackKind)=>{
    const response=await fetch(API+"/api/live/guest-control",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName,identity,action,trackSid,trackKind})});
    return jsonResponse(response,"Guest control apply nahi hua.");
  },[active.roomName,headers]);
  useEffect(()=>{
    const onData=(payload,participant)=>{
      const message=decode(payload); if(!message||!participant)return;
      if(message.type==="join_request"&&isHost){let meta={};try{meta=participant.metadata?JSON.parse(participant.metadata):{};}catch(_){}setPending(old=>old.some(x=>x.identity===participant.identity)?old:[...old,{identity:participant.identity,name:message.name||participant.name||"Guest",profileImage:meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""}]);}
      if(message.type==="invite"&&!isHost)setInvite({identity:participant.identity,name:message.name||"Host"});
      if(message.type==="invite_accepted"&&isHost)setPending(old=>old.some(x=>x.identity===participant.identity)?old:[...old,{identity:participant.identity,name:message.name||participant.name||"Guest"}]);
      if(message.type==="join_accepted"&&!isHost){setIsGuestSeat(true);setInvite(null);room.localParticipant.setMicrophoneEnabled(true).then(()=>setMicOn(true)).catch(()=>{});room.localParticipant.setCameraEnabled(true).then(()=>setCameraOn(true)).catch(()=>{});}
      if(message.type==="join_rejected"&&!isHost)Alert.alert("Guest request","Host ne aapki guest request reject kar di.");
      if(message.type==="guest_removed"&&!isHost){Alert.alert("Multi Broadcast","Host ne aapko broadcast se remove kar diya.");onLeave();}
      if(message.type==="guest_left"&&isHost){setTick(v=>v+1);}
      if(message.type==="comment"||message.type==="live_comment"){const name=message.name||participant.name||"Viewer";const text=message.text||"";const meta=parseMeta(participant.metadata);setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name,text}]);pushFloating({kind:"comment",name,text,image:message.image||meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""});}
      if(message.type==="live_heart"){showHearts(participant.identity);setLikeCount(value=>value+1);}
      if(message.type==="live_demo_gift"){const name=message.name||participant.name||"Viewer";const gift=message.gift||"Demo Gift";if(/lion|sher/i.test(gift))setLionGiftKey(value=>value+1);const meta=parseMeta(participant.metadata);pushFloating({kind:"gift",name,gift,emoji:message.emoji||"🎁",image:message.image||meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""});}if(message.type==="live_gift"){if(message.giftId==="lion"||message.giftId==="dragon")setLionGiftKey(value=>value+1);const name=message.name||participant.name||"Viewer";const gift=message.gift||"a gift";const meta=parseMeta(participant.metadata);setGiftNotice(name+" sent "+gift+" 🎁");setTimeout(()=>setGiftNotice(""),2600);setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name,text:"sent "+gift+" 🎁"}]);pushFloating({kind:"gift",name,gift,emoji:message.emoji||"🎁",image:message.image||meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""});pushFloating({kind:"comment",name,text:"sent "+gift+" ×1",image:message.image||meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||""});}
    };
    const changed=()=>setTick(v=>v+1);
    room.on(RoomEvent.DataReceived,onData);
    room.on(RoomEvent.ParticipantConnected,changed);room.on(RoomEvent.ParticipantDisconnected,changed);
    room.on(RoomEvent.TrackPublished,changed);room.on(RoomEvent.TrackUnpublished,changed);
    return()=>{room.off(RoomEvent.DataReceived,onData);room.off(RoomEvent.ParticipantConnected,changed);room.off(RoomEvent.ParticipantDisconnected,changed);room.off(RoomEvent.TrackPublished,changed);room.off(RoomEvent.TrackUnpublished,changed);};
  },[room,isHost,onLeave,pushFloating]);
  const showHearts=(identity)=>{const burst=Array.from({length:7},(_,i)=>({id:++heartId.current,identity,x:(i-3)*17,y:new Animated.Value(0),opacity:new Animated.Value(1)}));setHeartBursts(old=>[...old,...burst]);burst.forEach((h,i)=>Animated.parallel([Animated.timing(h.y,{toValue:-95-(i%3)*20,duration:900,useNativeDriver:true}),Animated.timing(h.opacity,{toValue:0,duration:900,useNativeDriver:true})]).start());setTimeout(()=>setHeartBursts(old=>old.filter(h=>!burst.some(b=>b.id===h.id))),950);};
  const onTileTap=(identity)=>{const now=Date.now();if(now-(lastTap.current[identity]||0)<300){lastTap.current[identity]=0;showHearts(identity);setLikeCount(value=>value+1);send({type:"live_heart"}).catch(()=>{});}else lastTap.current[identity]=now;};
  const toggleVolume=(participant)=>{const id=participant.identity;const next=!mutedAudio[id];const publication=participant.getTrackPublication(Track.Source.Microphone);const track=publication?.track;try{if(typeof track?.setVolume==="function")track.setVolume(next?0:1);else if(track&&"volume" in track)track.volume=next?0:1;}catch(_){}setMutedAudio(old=>({...old,[id]:next}));};
  const sendGift=async(gift)=>{if(!user?.token||!active?.roomName)throw new Error("Live session ya login token available nahi.");if(room.state&&room.state!=="connected")throw new Error("LIVE connection reconnect ho rahi hai. Connection wapas aane ke baad gift dobara SEND karein; coins abhi deduct nahi kiye gaye.");const requestId=("gift_"+Date.now()+"_"+Math.random().toString(36).slice(2,12)).replace(/[^A-Za-z0-9_-]/g,"_");const response=await fetch("https://asia-southeast1-gen-video-live.cloudfunctions.net/sendLiveGift",{method:"POST",headers:{"Authorization":"Bearer "+user.token,"Content-Type":"application/json"},body:JSON.stringify({roomName:active.roomName,giftId:gift.id,requestId})});const data=await response.json().catch(()=>({}));if(!response.ok||data.success!==true)throw new Error(data.error||"Secure gift transaction abhi available nahi.");setCoinBalance(Math.max(0,Number(data.senderBalance)||0));await send({type:"live_gift",name:username||"Viewer",image:profileImage||"",gift:gift.name,emoji:gift.emoji||"🎁",giftId:gift.id,coins:gift.coins,receiptId:data.receiptId});pushFloating({kind:"gift",name:username||"You",gift:gift.name,emoji:gift.emoji||"🎁",image:profileImage||""});if(gift.id==="lion"||gift.id==="dragon")setLionGiftKey(value=>value+1);setGiftNotice("You sent "+gift.name+" 🎁");setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:username||"You",text:"sent "+gift.name+" 🎁"}]);setTimeout(()=>setGiftNotice(""),2600);return {success:true};};
  const accept=async(item)=>{
    const approvedGuests=remoteParticipants.filter(p=>{const role=parseMeta(p.metadata).role;return role==="multi-guest"||role==="guest";});
    if(approvedGuests.length>=11){Alert.alert("12-seat limit","Is LIVE mein host ke ilawa sirf 11 guests aa sakte hain.");return;}
    setBusy(true);
    try{await control(item.identity,"grant");await send({type:"join_accepted",hostName:username||"Host"},item.identity);setPending(old=>old.filter(x=>x.identity!==item.identity));if(pending.length<=1)setGuestPanelOpen(false);}
    catch(e){Alert.alert("Guest invite",e.message||"Guest join nahi ho saka.");}
    finally{setBusy(false);}
  };
  const reject=async(item)=>{
    try{await send({type:"join_rejected"},item.identity);setPending(old=>old.filter(x=>x.identity!==item.identity));if(pending.length<=1)setGuestPanelOpen(false);}
    catch(e){Alert.alert("Reject request",e.message||"Request reject nahi ho saki.");}
  };
  const remove=async(participant)=>{
    setBusy(true);
    try{await control(participant.identity,"remove");await send({type:"guest_removed"},participant.identity);setTick(v=>v+1);}
    catch(e){Alert.alert("Remove guest",e.message||"Guest remove nahi hua.");}
    finally{setBusy(false);}
  };
  const toggleRemote=async(participant,kind)=>{
    const source=kind==="audio"?Track.Source.Microphone:Track.Source.Camera;
    const publication=participant.getTrackPublication(source);
    if(!publication?.trackSid){Alert.alert("Control",kind==="audio"?"Guest microphone track nahi mila.":"Guest camera track nahi mila.");return;}
    const muted=!!publication.isMuted;
    try{await control(participant.identity,kind==="audio"?(muted?"unmute":"mute"):(muted?"unmute_camera":"mute_camera"),publication.trackSid,kind);}
    catch(e){Alert.alert("Control",e.message||"Control apply nahi hua.");}
  };
  const toggleLocal=async(kind)=>{
    try{
      if(kind==="audio"){await room.localParticipant.setMicrophoneEnabled(!micOn);setMicOn(v=>!v);}
      else{await room.localParticipant.setCameraEnabled(!cameraOn);setCameraOn(v=>!v);}
    }catch(e){Alert.alert("Device control",e.message||"Device setting change nahi hui.");}
  };
  const request=async()=>{try{await send({type:"join_request",name:username||"Viewer"});Alert.alert("Request sent","Host ko guest banne ki request bhej di gayi hai.");}catch(e){Alert.alert("Request",e.message||"Request nahi bheji ja saki.");}};
  const acceptInvite=async()=>{if(!invite)return;try{await send({type:"invite_accepted",name:username||"Guest"},invite.identity);setInvite(null);}catch(e){Alert.alert("Invite",e.message||"Invite accept nahi hua.");}};
  const postComment=async()=>{const value=comment.trim();if(!value||busy)return;const gift=pendingGift;setBusy(true);try{if(gift){if(gift.demo){await send({type:"comment",name:username||"Viewer",image:profileImage||"",text:value,giftComment:true});await send({type:"live_demo_gift",name:username||"Viewer",image:profileImage||"",gift:gift.name,emoji:gift.emoji||"🎁"});pushFloating({kind:"gift",name:username||"You",gift:gift.name,emoji:gift.emoji||"🎁",image:profileImage||"",demo:true});if(/lion|sher/i.test(gift.name))setLionGiftKey(value=>value+1);setGiftNotice("DEMO GIFT · "+gift.name);}else{await sendGift(gift);await send({type:"comment",name:username||"Viewer",image:profileImage||"",text:value,giftComment:true});}setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:username||"You",text:value}]);pushFloating({kind:"gift_comment",name:username||"You",text:value,image:profileImage||""});setPendingGift(null);}else{await send({type:"comment",name:username||"Viewer",image:profileImage||"",text:value});setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:username||"You",text:value}]);pushFloating({kind:"comment",name:username||"You",text:value,image:profileImage||""});}setComment("");}catch(e){Alert.alert("Send",e?.message||"Comment/gift send nahi hua.");}finally{setBusy(false);}};
  const shareBroadcast=async()=>{try{await Share.share({message:"Gen Video Live par live broadcast chal raha hai! App mein Multi Broadcast join karein. Broadcast code: "+active.roomName+"\nhttps://genvideolive.online"});}catch(e){Alert.alert("Share",e?.message||"Broadcast share nahi ho saka.");}};
  const renderTile=(participant,ref,label,local=false)=>{
    const meta=parseMeta(participant?.metadata),guest=meta.role==="multi-guest"||meta.role==="guest";
    const mic=participant?.getTrackPublication(Track.Source.Microphone),cam=participant?.getTrackPublication(Track.Source.Camera);
    const micMuted=!!mic?.isMuted,camMuted=!!cam?.isMuted,volumeMuted=!!mutedAudio[participant?.identity];
    const avatarUri=local?(profileImage||""):(meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl||"");
    const cameraUnavailable=camMuted||!ref;
    const tileName=label||participant?.name||"Guest";
    return <View key={participant?.identity||"host"} style={{width:"23.8%",aspectRatio:0.69,backgroundColor:"#08080e",borderRadius:11,overflow:"hidden",borderWidth:1,borderColor:local?"#ff315f":"#343447",marginBottom:7}}>
      {ref?<VideoTrack trackRef={ref} style={{width:"100%",height:"100%"}} objectFit="cover"/>:<View style={{flex:1,alignItems:"center",justifyContent:"center",padding:5,backgroundColor:"#171725"}}>{avatarUri.length>5?<Image source={{uri:avatarUri}} style={{width:68,height:68,borderRadius:34,borderWidth:2,borderColor:"#e7b94b"}}/>:<View style={{width:68,height:68,borderRadius:34,backgroundColor:"#343447",alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#e7b94b"}}><Text style={{color:"#fff",fontSize:27,fontWeight:"900"}}>{tileName.slice(0,1).toUpperCase()}</Text></View>}<Text style={{color:MUTED,fontSize:9,textAlign:"center",marginTop:6}}>{cameraUnavailable?"Camera off":"Waiting for video"}</Text></View>}
      <TouchableOpacity activeOpacity={1} onPress={()=>onTileTap(participant?.identity||"host")} style={{position:"absolute",top:0,left:0,right:0,bottom:0}} />
      <View style={{position:"absolute",top:3,left:3,right:3,flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
        <TouchableOpacity onPress={()=>local?toggleLocal("audio"):isHost&&guest?toggleRemote(participant,"audio"):null} style={{width:19,height:19,borderRadius:10,backgroundColor:micMuted?"#a32242":"#101018d9",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:10,color:"#fff"}}>{micMuted?"🔇":"🎙"}</Text></TouchableOpacity>
        <TouchableOpacity onPress={()=>toggleVolume(participant)} style={{width:19,height:19,borderRadius:10,backgroundColor:volumeMuted?"#a32242":"#101018d9",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:10,color:"#fff"}}>{volumeMuted?"🔈":"🔊"}</Text></TouchableOpacity>
        <TouchableOpacity onPress={()=>local?toggleLocal("video"):isHost&&guest?toggleRemote(participant,"video"):null} style={{width:19,height:19,borderRadius:10,backgroundColor:camMuted?"#a32242":"#101018d9",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:10,color:"#fff"}}>{camMuted?"🚫":"📷"}</Text></TouchableOpacity>
      </View>
      <View pointerEvents="none" style={{position:"absolute",left:3,right:3,bottom:3,backgroundColor:"#000b",paddingHorizontal:4,paddingVertical:3,borderRadius:5}}>
        <Text numberOfLines={1} style={{color:"#fff",fontSize:9,fontWeight:"900"}}>{label}{local?" · HOST":""}</Text>
        <Text style={{color:"#ddd",fontSize:8}}>{micMuted?"Mic off":"Mic on"} · {camMuted?"Cam off":"Cam on"}</Text>
      </View>
      {heartBursts.filter(h=>h.identity===(participant?.identity||"host")).map(h=><Animated.Text key={h.id} pointerEvents="none" style={{position:"absolute",left:"40%",top:"48%",fontSize:24,transform:[{translateX:h.x},{translateY:h.y}],opacity:h.opacity}}>❤️</Animated.Text>)}
      {isHost&&!local&&guest&&<View style={{position:"absolute",right:3,bottom:35,flexDirection:"row",gap:3}}>
        <TouchableOpacity onPress={()=>toggleRemote(participant,"audio")} style={{backgroundColor:"#343447dd",padding:3,borderRadius:4}}><Text style={{color:"#fff",fontSize:8}}>Mic</Text></TouchableOpacity>
        <TouchableOpacity onPress={()=>toggleRemote(participant,"video")} style={{backgroundColor:"#343447dd",padding:3,borderRadius:4}}><Text style={{color:"#fff",fontSize:8}}>Cam</Text></TouchableOpacity>
        <TouchableOpacity onPress={()=>remove(participant)} style={{backgroundColor:"#8e203ddd",padding:3,borderRadius:4}}><Text style={{color:"#fff",fontSize:8}}>×</Text></TouchableOpacity>
      </View>}
      {isHost&&!local&&!guest&&<TouchableOpacity onPress={()=>send({type:"invite",name:username||"Host"},participant.identity).catch(()=>{})} style={{position:"absolute",right:3,bottom:35,backgroundColor:"#3d2a53ee",paddingHorizontal:5,paddingVertical:4,borderRadius:5}}><Text style={{color:"#fff",fontSize:8,fontWeight:"900"}}>Invite</Text></TouchableOpacity>}
    </View>;
  };
  const hostParticipant=isHost?room.localParticipant:(remoteParticipants.find(p=>parseMeta(p.metadata).role==="host")||remoteParticipants[0]);
  const hostRef=isHost?localVideo:tracks.find(x=>x.participant?.identity===hostParticipant?.identity);
  const guestParticipants=[...(isGuestSeat?[room.localParticipant]:[]),...remoteParticipants.filter(p=>p.identity!==hostParticipant?.identity&&["multi-guest","guest"].includes(parseMeta(p.metadata).role))];
  const shownLevel = isHost ? (user?.giftingLevel ?? user?.giftLevel ?? user?.receiverLevel ?? 1) : (active.giftingLevel ?? 1);
  const shownScore = Number(isHost ? (user?.giftScore ?? user?.giftingScore ?? user?.receiverScore ?? 0) : (active.giftScore ?? 0)) || 0;
  const shownNextLevelScore = Math.max(1, Number(isHost ? (user?.nextGiftLevelScore ?? 100) : (active.nextGiftLevelScore ?? 100)) || 100);
  const levelProgressWidth = Math.max(4, Math.min(100, (shownScore / shownNextLevelScore) * 100)) + "%";
  return <KeyboardAvoidingView style={{flex:1,backgroundColor:BG}} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={0} enabled>
    <View style={{paddingTop:9,paddingHorizontal:10,paddingBottom:10}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"flex-start",gap:8,marginBottom:8}}>
        <TouchableOpacity onPress={isHost?onEnd:onLeave} style={{width:27,height:27,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:25}}>×</Text></TouchableOpacity>
        <TouchableOpacity onPress={()=>setMenuOpen(v=>!v)} style={{width:29,height:27,borderRadius:9,backgroundColor:"#29293b",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:21,fontWeight:"900",lineHeight:24}}>⋮</Text></TouchableOpacity>
      </View>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",minHeight:62}}>
        <View style={{flex:1.15,flexDirection:"row",alignItems:"center",minWidth:0}}>
          {((isHost?profileImage:active.profileImage)||"").length>5?<Image source={{uri:isHost?profileImage:active.profileImage}} style={{width:39,height:39,borderRadius:20,borderWidth:2,borderColor:"#e7b94b",marginRight:7}}/>:<View style={{width:39,height:39,borderRadius:20,borderWidth:2,borderColor:"#e7b94b",backgroundColor:"#343447",alignItems:"center",justifyContent:"center",marginRight:7}}><Text style={{color:"#fff",fontWeight:"900"}}>{(isHost?username:active.ownerName||"H").slice(0,1).toUpperCase()}</Text></View>}
          <View style={{flex:1,minWidth:0}}>
            <Text numberOfLines={1} style={{color:"#fff",fontSize:12,fontWeight:"900"}}>{isHost?(username||"Host"):(active.ownerName||"Host")}</Text>
            <Animated.View style={{alignSelf:"flex-start",marginTop:4,transform:[{perspective:500},{scale:levelPulse},{rotateX:"-7deg"}]}}>
              <View style={{paddingHorizontal:8,paddingVertical:4,borderRadius:8,backgroundColor:"#4b3510",borderWidth:1,borderColor:"#f5cf62",shadowColor:"#ffcf4a",shadowOpacity:0.75,shadowRadius:7,elevation:7}}>
                <Text style={{color:"#ffe28a",fontSize:9,fontWeight:"900"}}>✦ LV {shownLevel}  ·  SCORE {shownScore}</Text>
                <View style={{height:3,backgroundColor:"#6d572b",borderRadius:3,marginTop:3,overflow:"hidden"}}><View style={{height:3,width:levelProgressWidth,backgroundColor:"#ffd45e",borderRadius:3}}/></View>
              </View>
            </Animated.View>
          </View>
        </View>
        <View style={{flex:0.8,alignItems:"center",justifyContent:"center"}}>
          <Text style={{color:"#fff",fontSize:14,fontWeight:"900",letterSpacing:1.1}}>BROADCAST</Text>
          <Text style={{color:PINK,fontSize:9,fontWeight:"900",marginTop:3}}>● LIVE · 12 SEATS</Text>
        </View>
        <View style={{flex:0.9,alignItems:"flex-end",justifyContent:"center"}}>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"flex-end"}}>
            {guestParticipants.slice(0,4).map((p,i)=>{const meta=parseMeta(p.metadata);const uri=meta.profileImage||meta.avatarUrl||meta.photoURL||meta.photoUrl;return <View key={p.identity} style={{width:27,height:27,borderRadius:14,marginLeft:i===0?0:-7,borderWidth:1.5,borderColor:BG,backgroundColor:"#39394d",alignItems:"center",justifyContent:"center",overflow:"hidden"}}>{uri?<Image source={{uri}} style={{width:"100%",height:"100%"}}/>:<Text style={{color:"#fff",fontSize:9,fontWeight:"900"}}>{(p.name||"U").slice(0,1).toUpperCase()}</Text>}</View>;})}
            {guestParticipants.length>4&&<View style={{marginLeft:3,paddingHorizontal:4,paddingVertical:3,borderRadius:8,backgroundColor:"#343447"}}><Text style={{color:"#fff",fontSize:8,fontWeight:"900"}}>+{guestParticipants.length-4}</Text></View>}
          </View>
          <Text style={{color:MUTED,fontSize:8,marginTop:4}}>{remoteParticipants.length} viewers</Text>
        </View>
      </View>
    </View>
    {menuOpen&&<View style={{marginHorizontal:12,marginBottom:8,padding:10,borderRadius:13,backgroundColor:"#25253a",borderWidth:1,borderColor:"#45455d",gap:8}}>
      <View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Button title={micOn?"🎙 Mic ON":"🔇 Mic OFF"} color={micOn?"#276c56":"#555568"} onPress={()=>toggleLocal("audio")}/></View><View style={{flex:1}}><Button title={cameraOn?"📷 Camera ON":"🚫 Camera OFF"} color={cameraOn?"#276c56":"#555568"} onPress={()=>toggleLocal("video")}/></View></View>
      {isHost&&<Button title="End Broadcast" color="#8e203d" onPress={()=>{setMenuOpen(false);onEnd();}}/>}
      {!isHost&&<Button title="Leave Broadcast" color="#555568" onPress={()=>{setMenuOpen(false);onLeave();}}/>}
    </View>}
    <ScrollView contentContainerStyle={{paddingHorizontal:10,paddingBottom:10}}>
      {!!giftNotice&&<View style={{alignSelf:"center",backgroundColor:"#6b285c",paddingHorizontal:13,paddingVertical:7,borderRadius:18,marginBottom:5}}><Text style={{color:"#fff",fontWeight:"900",fontSize:12}}>{giftNotice}</Text></View>}

      <ImageBackground source={require("./assets/icon.png")} resizeMode="cover" imageStyle={{opacity:0.22,borderRadius:16}} style={{borderRadius:16,overflow:"hidden",padding:8,backgroundColor:BG}}>
      <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between"}}>
        {renderTile(hostParticipant,hostRef,isHost?(username||"Host"):(hostParticipant?.name||active.ownerName||"Host"),isHost)}
        {guestParticipants.slice(0,11).map(p=>{const local=p.identity===room.localParticipant.identity;const ref=tracks.find(x=>x.participant?.identity===p.identity);return renderTile(p,ref,local?(username||"You"):(p.name||"Guest"),local);})}
        {Array.from({length:Math.max(0,11-guestParticipants.length)},(_,i)=><View key={"empty-"+i} style={{width:"23.8%",aspectRatio:0.69,backgroundColor:"#171725",borderRadius:11,marginBottom:7,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#343447"}}><Text style={{color:"#77778b",fontSize:20}}>＋</Text><Text style={{color:"#77778b",fontSize:9}}>Guest {guestParticipants.length+i+1}</Text></View>)}
      </View>
      </ImageBackground>

      {!isHost&&invite&&<View style={{backgroundColor:CARD,padding:12,borderRadius:12,marginTop:8,gap:8}}><Text style={{color:"#fff"}}>{invite.name} ne aapko guest banne ki invitation bheji hai.</Text><Button title="Accept invitation" onPress={acceptInvite}/></View>}
      {!isHost&&<View style={{marginTop:8}}><Button title="Request to join as guest" onPress={request}/></View>}
    </ScrollView>
    <View pointerEvents="none" style={{position:"absolute",left:12,right:12,bottom:112,height:145,justifyContent:"flex-end",zIndex:8}}>{floatingEvents.filter(item=>item.kind!=="gift").map(item=><FloatingMultiEvent key={item.id} item={item}/>)}</View>
    <View pointerEvents="none" style={{position:"absolute",left:0,right:0,bottom:58,height:190,zIndex:22,alignItems:"center",justifyContent:"flex-end"}}>{floatingEvents.filter(item=>item.kind==="gift").map(item=><FloatingGiftCelebration key={item.id} item={item}/>)}</View>
    
    <View pointerEvents="none" style={{position:"absolute",left:12,bottom:112,zIndex:9,backgroundColor:"#090910b8",borderRadius:18,paddingHorizontal:10,paddingVertical:6}}><Text style={{color:"#ff5c86",fontSize:13,fontWeight:"900"}}>♥ {likeCount.toLocaleString("en-US")}</Text></View>
    {!!messages.length&&<View style={{paddingHorizontal:12,paddingTop:4,paddingBottom:3,maxHeight:92,justifyContent:"flex-end"}}>{messages.slice(-4).map(m=><Text key={String(m.id)} numberOfLines={1} style={{color:"#f1edf4",fontSize:11,marginBottom:3,textShadowColor:"#000",textShadowRadius:4}}><Text style={{color:"#ffd36a",fontWeight:"900"}}>{m.name}: </Text>{m.text}</Text>)}</View>}
    <View style={{paddingHorizontal:10,paddingTop:6,paddingBottom:Platform.OS==="ios"?10:7,backgroundColor:"#10101a",borderTopWidth:1,borderTopColor:"#29293b"}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
        <TextInput value={comment} onChangeText={setComment} onFocus={()=>setMenuOpen(false)} onSubmitEditing={postComment} returnKeyType="send" blurOnSubmit={false} placeholder="Comment..." placeholderTextColor="#aaa" style={{flex:1,color:"#fff",backgroundColor:"#25253a",borderRadius:22,paddingHorizontal:14,minHeight:41,maxHeight:80}}/>
        {!!pendingGift&&<TouchableOpacity onPress={postComment} disabled={busy} style={{backgroundColor:PINK,borderRadius:21,paddingHorizontal:12,minHeight:41,alignItems:"center",justifyContent:"center",opacity:busy?0.6:1}}><Text style={{color:"#fff",fontSize:11,fontWeight:"900"}}>{busy?"SENDING...":"SEND GIFT"}</Text></TouchableOpacity>}
        {isHost&&<TouchableOpacity onPress={()=>{setGuestPanelOpen(v=>!v);setGiftOpen(false);}} style={{width:41,height:41,borderRadius:21,backgroundColor:"#285b68",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:20}}>👥</Text>{pending.length>0&&<View style={{position:"absolute",top:-3,right:-3,minWidth:17,height:17,borderRadius:9,backgroundColor:PINK,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:9,fontWeight:"900"}}>{pending.length>9?"9+":pending.length}</Text></View>}</TouchableOpacity>}
        <TouchableOpacity onPress={()=>{setGuestPanelOpen(false);setGiftOpen(v=>!v);}} style={{width:41,height:41,borderRadius:21,backgroundColor:"#70418b",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:20}}>🎁</Text></TouchableOpacity>
        <TouchableOpacity onPress={shareBroadcast} style={{width:41,height:41,borderRadius:21,backgroundColor:"#303d5b",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:19,color:"#fff"}}>↗</Text></TouchableOpacity>
      </View>
    </View>
    {guestPanelOpen&&isHost&&<View style={{position:"absolute",left:10,right:10,bottom:58,maxHeight:350,backgroundColor:"#1c1c2b",borderRadius:16,borderWidth:1,borderColor:"#38d996",padding:12,gap:9,zIndex:30}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={{color:"#fff",fontSize:15,fontWeight:"900"}}>👥 GUEST REQUESTS ({pending.length})</Text><TouchableOpacity onPress={()=>setGuestPanelOpen(false)}><Text style={{color:"#fff",fontSize:23,fontWeight:"900"}}>×</Text></TouchableOpacity></View>
      {pending.length>0?<ScrollView style={{maxHeight:275}} keyboardShouldPersistTaps="always" contentContainerStyle={{gap:8}}>
        {pending.map(item=><View key={item.identity} style={{flexDirection:"row",alignItems:"center",gap:8,backgroundColor:"#29293b",padding:8,borderRadius:11}}>
          {item.profileImage?.length>5?<Image source={{uri:item.profileImage}} style={{width:38,height:38,borderRadius:19}}/>:<View style={{width:38,height:38,borderRadius:19,backgroundColor:"#45445b",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontWeight:"900"}}>{(item.name||"G").slice(0,1).toUpperCase()}</Text></View>}
          <Text numberOfLines={1} style={{color:"#fff",fontWeight:"800",flex:1}}>{item.name}</Text>
          <TouchableOpacity onPress={()=>accept(item)} disabled={busy} style={{backgroundColor:PINK,paddingHorizontal:10,paddingVertical:8,borderRadius:8,opacity:busy?0.6:1}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>Accept</Text></TouchableOpacity>
          <TouchableOpacity onPress={()=>reject(item)} style={{backgroundColor:"#555568",paddingHorizontal:10,paddingVertical:8,borderRadius:8}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>Reject</Text></TouchableOpacity>
        </View>)}
      </ScrollView>:<Text style={{color:"#aaaabd",fontSize:12}}>Abhi koi guest request nahi aayi.</Text>}
    </View>}
    {giftOpen&&<View style={{position:"absolute",left:8,right:8,bottom:58,maxHeight:300}}><LiveGiftingPage embedded onClose={()=>setGiftOpen(false)} coinBalance={coinBalance} initialGift="rose" recipientProfile={{name:active.role==="host"?(username||"Host"):(active.ownerName||"Host"),image:active.role==="host"?(profileImage||""):(active.profileImage||""),level:active.giftingLevel??user?.giftingLevel??user?.giftLevel??user?.receiverLevel,score:active.giftScore??user?.giftScore??user?.giftingScore??user?.receiverScore,nextLevelScore:active.nextGiftLevelScore??user?.nextGiftLevelScore}} onNeedCoins={gift=>Alert.alert("Coins kam hain","Is gift ke liye "+Number(gift?.coins||0).toLocaleString("en-US")+" coins chahiye. Wallet se coins add karein.")} onPrepareGift={gift=>{setPendingGift({...gift,demo:false});setComment("🎁 "+gift.name+" ×1");setGiftOpen(false);}} onPrepareDemoGift={gift=>{setPendingGift({...gift,demo:true});setComment("🎁 "+gift.name+" ×1 (DEMO)");setGiftOpen(false);}}/></View>}
  </KeyboardAvoidingView>;
}
export default function MultiBroadcastScreen({user,username,profileImage,onBack,initialSession=null}) {
  const [active,setActive]=useState(null),[loading,setLoading]=useState(false),[connected,setConnected]=useState(false);
  const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
  const getToken=async(role,roomName)=>{
    const response=await fetch(API+"/api/live/token",{method:"POST",headers,body:JSON.stringify({role,roomName,broadcastType:"multi-broadcast",displayName:username||"User",ownerName:username||"Creator",profileImage:profileImage||"",giftingLevel:user?.giftingLevel??user?.giftLevel??user?.receiverLevel??1,giftScore:user?.giftScore??user?.giftingScore??user?.receiverScore??0,nextGiftLevelScore:user?.nextGiftLevelScore??100})});
    return jsonResponse(response,"Multi Broadcast token nahi mila.");
  };
  const start=async()=>{
    if(!user?.id||!user?.token){Alert.alert("Login required","Multi Broadcast ke liye login karein.");return;}
    setLoading(true);
    try{const suffix=String(user.id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,18)||"creator";const roomName="gvl_multi_"+suffix+"_"+Date.now();const data=await getToken("host",roomName);setActive({...data,role:"host"});}
    catch(e){Alert.alert("Multi Broadcast",e.message||"Broadcast start nahi hua.");}
    finally{setLoading(false);}
  };
  const join=async()=>{
    if(!initialSession)return;
    setLoading(true);
    try{const data=await getToken("viewer",initialSession.roomName);setActive({...data,role:"viewer",ownerName:initialSession.ownerName,profileImage:initialSession.profileImage});}
    catch(e){Alert.alert("Join Broadcast",e.message||"Broadcast join nahi hua.");}
    finally{setLoading(false);}
  };
  const end=async()=>{
    if(!active?.roomName)return;
    try{const response=await fetch(API+"/api/live/end",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName})});await jsonResponse(response,"Broadcast end nahi hua.");setActive(null);setConnected(false);onBack?.();}
    catch(e){Alert.alert("End Broadcast",e.message||"Broadcast end nahi hua.");}
  };
  const leave=()=>{setActive(null);setConnected(false);onBack?.();};
  if(active)return <View style={{flex:1,backgroundColor:BG}}><LiveKitRoom serverUrl={active.serverUrl} token={active.token} connect audio={active.role==="host"} video={active.role==="host"} options={{adaptiveStream:true,dynacast:true}} onConnected={()=>setConnected(true)} onDisconnected={()=>{setConnected(false);if(active.role!=="host")leave();}}><MultiRoom user={user} username={username} profileImage={profileImage} active={active} onEnd={end} onLeave={leave}/></LiveKitRoom>{!connected&&<View pointerEvents="none" style={{position:"absolute",top:70,left:0,right:0,alignItems:"center"}}><Text style={{color:"#fff",backgroundColor:"#000b",padding:8,borderRadius:9}}>Connecting Multi Broadcast...</Text></View>}</View>;
  return <View style={{flex:1,backgroundColor:BG,padding:18,justifyContent:"center",gap:14}}>
    <TouchableOpacity onPress={onBack}><Text style={{color:"#fff",fontSize:28}}>‹</Text></TouchableOpacity>
    <Text style={{color:"#fff",fontSize:24,fontWeight:"900",textAlign:"center"}}>MULTI BROADCAST</Text>
    <Text style={{color:MUTED,textAlign:"center",lineHeight:22}}>12 boxes · 1 Host + maximum 11 Guests. Har participant ka apna microphone aur camera control.</Text>
    {initialSession?<Button title={loading?"Connecting...":"JOIN BROADCAST"} onPress={join} disabled={loading}/>:<Button title={loading?"Starting...":"START MULTI BROADCAST"} onPress={start} disabled={loading}/>}
    {loading&&<ActivityIndicator color={PINK}/>}
  </View>;
}
