import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Share, Text, TextInput, TouchableOpacity, View } from "react-native";
import LiveGiftingPage from "./LiveGiftingPage";
import * as ScreenOrientation from "expo-screen-orientation";
import { LiveKitRoom, VideoTrack, useTracks, useRoomContext, isTrackReference } from "@livekit/react-native";
import { Track, RoomEvent } from "livekit-client";

const API="https://gen-live-background-api.vercel.app";
const PINK="#ff315f", BG="#10101a", CARD="#1c1c2b", MUTED="#aaaabd";
function Button({title,onPress,color=PINK,disabled=false}){return <TouchableOpacity onPress={onPress} disabled={disabled} style={{backgroundColor:disabled?"#555568":color,padding:13,borderRadius:12,alignItems:"center",opacity:disabled?0.65:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{title}</Text></TouchableOpacity>;}
async function jsonResponse(response,label){const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{};}catch(_){throw new Error(label+" (HTTP "+response.status+"): invalid response.");}if(!response.ok)throw new Error(data.error||label);return data;}
function encode(value){return new TextEncoder().encode(JSON.stringify(value));}
function decode(value){try{return JSON.parse(new TextDecoder().decode(value));}catch(_){return null;}}
function GamingRoom({active,user,username,profileImage,onEnd,onLeave}){
 const room=useRoomContext();
 const tracks=useTracks([Track.Source.ScreenShare]).filter(isTrackReference);
 const remote=Array.from(room.remoteParticipants.values());
 const [sharing,setSharing]=useState(false),[micOn,setMicOn]=useState(active.role==="host"),[messages,setMessages]=useState([]),[comment,setComment]=useState(""),[busy,setBusy]=useState(false),[giftOpen,setGiftOpen]=useState(false),[coinBalance,setCoinBalance]=useState(0),[giftNotice,setGiftNotice]=useState("");
 const isHost=active.role==="host";
 useEffect(()=>{let alive=true;const load=async()=>{if(!user?.id||!user?.token)return;try{const r=await fetch("https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app/wallets/"+encodeURIComponent(user.id)+".json?auth="+encodeURIComponent(user.token));const d=await r.json().catch(()=>null);if(alive&&r.ok)setCoinBalance(Math.max(0,Number(d?.coinsBalance??d?.coins??0)||0));}catch(_){}};load();return()=>{alive=false;};},[user?.id,user?.token]);
 const shareBroadcast=async()=>{try{await Share.share({message:"Gen Video Live par Mobile Gaming LIVE chal rahi hai! Join karein: "+active.roomName+"\\nhttps://genvideolive.online"});}catch(e){Alert.alert("Share",e?.message||"Share nahi ho saka.");}};
 const sendGift=async(gift)=>{if(!user?.token||!active?.roomName)throw new Error("Login ya live session available nahi.");const requestId=("gift_"+Date.now()+"_"+Math.random().toString(36).slice(2,12)).replace(/[^A-Za-z0-9_-]/g,"_");const r=await fetch("https://asia-southeast1-gen-video-live.cloudfunctions.net/sendLiveGift",{method:"POST",headers:{"Authorization":"Bearer "+user.token,"Content-Type":"application/json"},body:JSON.stringify({roomName:active.roomName,giftId:gift.id,requestId})});const d=await r.json().catch(()=>({}));if(!r.ok||d.success!==true)throw new Error(d.error||"Gift send nahi hua.");setCoinBalance(Math.max(0,Number(d.senderBalance)||0));await send({type:"live_gift",name:username||"Viewer",gift:gift.name,giftId:gift.id,coins:gift.coins,receiptId:d.receiptId});setGiftNotice((username||"You")+" sent "+gift.name+" 🎁");setTimeout(()=>setGiftNotice(""),2800);return {success:true};};

 const send=useCallback(async(message)=>room.localParticipant.publishData(encode(message),{reliable:true},"gvl-mobile-gaming"),[room]);
 useEffect(()=>{
  const onData=(payload,participant)=>{const m=decode(payload);if(m?.type==="comment")setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:m.name||participant?.name||"Viewer",text:m.text||""}]);};
  room.on(RoomEvent.DataReceived,onData);return()=>room.off(RoomEvent.DataReceived,onData);
 },[room]);
 const toggleMic=async()=>{try{await room.localParticipant.setMicrophoneEnabled(!micOn);setMicOn(v=>!v);}catch(e){Alert.alert("Microphone",e.message||"Mic change nahi hua.");}};
 const startShare=async()=>{
  setBusy(true);
  try{
   await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
   await room.localParticipant.setScreenShareEnabled(true);
   setSharing(true);
  }
  catch(e){try{await ScreenOrientation.unlockAsync();}catch(_){} Alert.alert("Screen capture permission",e.message||"Android screen capture permission nahi mili.");}
  finally{setBusy(false);}
 };
 const stopShare=async()=>{setBusy(true);try{await room.localParticipant.setScreenShareEnabled(false);setSharing(false);await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);}catch(e){Alert.alert("Screen broadcast",e.message||"Screen sharing stop nahi hui.");}finally{setBusy(false);}};
 const post=async()=>{const value=comment.trim();if(!value)return;setComment("");setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:username||"You",text:value}]);try{await send({type:"comment",name:username||"Viewer",text:value});}catch(_){}};
 const screenTrack=tracks.find(x=>!x.participant?.isLocal)||tracks.find(x=>x.participant?.isLocal);
 return <KeyboardAvoidingView style={{flex:1,backgroundColor:"#000"}} behavior={Platform.OS==="ios"?"padding":"height"} keyboardVerticalOffset={0}>
  <View style={{flex:1,backgroundColor:"#000",minHeight:0}}>
   {screenTrack?<VideoTrack trackRef={screenTrack} style={{width:"100%",height:"100%"}} objectFit="contain"/>:<View style={{flex:1,alignItems:"center",justifyContent:"center",padding:20}}><Text style={{fontSize:44}}>🎮</Text><Text style={{color:"#fff",fontWeight:"900",marginTop:8}}>{isHost?"START SCREEN BROADCAST":"Waiting for game screen..."}</Text><Text style={{color:MUTED,textAlign:"center",marginTop:5}}>Game video yahan chalegi.</Text></View>}
   <View pointerEvents="box-none" style={{position:"absolute",top:7,left:9,right:9,flexDirection:"row",alignItems:"center",gap:8}}>
    <TouchableOpacity onPress={isHost?onEnd:onLeave} style={{width:32,height:32,borderRadius:17,backgroundColor:"#000b",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:23}}>×</Text></TouchableOpacity>
    <View style={{flex:1}}><Text style={{color:"#fff",fontWeight:"900",fontSize:13,textShadowColor:"#000",textShadowRadius:8}}>MOBILE GAMING · {remote.length+1} connected</Text></View>
    <Text style={{color:PINK,fontWeight:"900"}}>● LIVE</Text>
    {isHost&&<TouchableOpacity onPress={toggleMic} style={{backgroundColor:micOn?"#276c56":"#8e203d",paddingHorizontal:10,paddingVertical:7,borderRadius:18}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>{micOn?"MIC ON":"MIC OFF"}</Text></TouchableOpacity>}
    {isHost&&<TouchableOpacity onPress={onEnd} style={{backgroundColor:"#8e203d",paddingHorizontal:10,paddingVertical:7,borderRadius:18}}><Text style={{color:"#fff",fontWeight:"900",fontSize:11}}>END</Text></TouchableOpacity>}
   </View>
   {isHost&&!sharing&&<View style={{position:"absolute",bottom:8,left:12,right:12}}><Button title={busy?"PLEASE WAIT...":"START SCREEN BROADCAST"} onPress={startShare} disabled={busy}/></View>}
  </View>
  <View style={{backgroundColor:"#10101a",borderTopWidth:1,borderTopColor:"#303044",paddingHorizontal:10,paddingTop:5,paddingBottom:Platform.OS==="ios"?8:5}}>
   <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{maxHeight:43}} contentContainerStyle={{alignItems:"center",gap:10,paddingBottom:4}}>
    {messages.slice(-5).map(m=><Text key={String(m.id)} style={{color:"#f1edf4",fontSize:11,maxWidth:230}} numberOfLines={1}><Text style={{color:"#ffd36a",fontWeight:"900"}}>{m.name}: </Text>{m.text}</Text>)}
    {!!giftNotice&&<Text style={{color:"#ffd36a",fontWeight:"900",fontSize:12}}>{giftNotice}</Text>}
   </ScrollView>
   <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
    <TextInput value={comment} onChangeText={setComment} onSubmitEditing={post} returnKeyType="send" placeholder="Comment..." placeholderTextColor="#aaa" style={{flex:1,minHeight:40,maxHeight:70,color:"#fff",backgroundColor:"#25253a",borderRadius:22,paddingHorizontal:14,paddingVertical:7}}/>
    <TouchableOpacity onPress={post} style={{backgroundColor:PINK,paddingHorizontal:12,paddingVertical:10,borderRadius:20}}><Text style={{color:"#fff",fontWeight:"900"}}>Send</Text></TouchableOpacity>
    <TouchableOpacity onPress={()=>setGiftOpen(v=>!v)} style={{width:40,height:40,borderRadius:21,backgroundColor:"#70418b",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:20}}>🎁</Text></TouchableOpacity>
    <TouchableOpacity onPress={shareBroadcast} style={{width:40,height:40,borderRadius:21,backgroundColor:"#303d5b",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:20,color:"#fff"}}>↗</Text></TouchableOpacity>
   </View>
  </View>
  {giftOpen&&<View style={{position:"absolute",left:8,right:8,bottom:58,maxHeight:460,zIndex:20}}><LiveGiftingPage embedded onClose={()=>setGiftOpen(false)} coinBalance={coinBalance} initialGift="rose" recipientProfile={{name:active.role==="host"?(username||"Host"):(active.ownerName||"Host"),image:active.role==="host"?(profileImage||""):(active.profileImage||""),level:active.giftingLevel??user?.giftingLevel??user?.giftLevel??user?.receiverLevel,score:active.giftScore??user?.giftScore??user?.giftingScore??user?.receiverScore,nextLevelScore:active.nextGiftLevelScore??user?.nextGiftLevelScore}} onNeedCoins={gift=>Alert.alert("Coins kam hain","Is gift ke liye "+Number(gift?.coins||0).toLocaleString("en-US")+" coins chahiye. Wallet se coins add karein.")} onSend={sendGift}/></View>}
  {busy&&<View style={{position:"absolute",top:"45%",left:0,right:0,alignItems:"center"}}><ActivityIndicator color={PINK} size="large"/></View>}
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
 if(active)return <View style={{flex:1,backgroundColor:BG}}><LiveKitRoom serverUrl={active.serverUrl} token={active.token} connect audio={active.role==="host"} video={false} options={{adaptiveStream:true,dynacast:true}} onConnected={()=>setConnected(true)} onDisconnected={()=>{setConnected(false);if(active.role!=="host")leave();}}><GamingRoom active={active} user={user} username={username} profileImage={profileImage} onEnd={end} onLeave={leave}/></LiveKitRoom>{!connected&&<View pointerEvents="none" style={{position:"absolute",top:65,left:0,right:0,alignItems:"center"}}><Text style={{color:"#fff",backgroundColor:"#000b",padding:8,borderRadius:9}}>Connecting Mobile Gaming...</Text></View>}</View>;
 return <View style={{flex:1,backgroundColor:BG,padding:18,justifyContent:"center",gap:14}}>
  <TouchableOpacity onPress={onBack}><Text style={{color:"#fff",fontSize:28}}>‹</Text></TouchableOpacity>
  <Text style={{color:"#fff",fontSize:24,fontWeight:"900",textAlign:"center"}}>MOBILE GAMING</Text>
  <Text style={{color:MUTED,textAlign:"center",lineHeight:22}}>Apne phone ki screen broadcast karein. Kisi bhi installed game, video ya app ko khol sakte hain. Koi game list ya selection page nahi hoga.</Text>
  {initialSession?<Button title={loading?"Connecting...":"JOIN SCREEN BROADCAST"} onPress={join} disabled={loading}/>:<Button title={loading?"Starting...":"START MOBILE GAMING LIVE"} onPress={start} disabled={loading}/>}
  {loading&&<ActivityIndicator color={PINK}/>}
 </View>;
}
