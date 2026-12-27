import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as ScreenOrientation from "expo-screen-orientation";
import { LiveKitRoom, VideoTrack, useTracks, useRoomContext, isTrackReference } from "@livekit/react-native";
import { Track, RoomEvent } from "livekit-client";

const API="https://gen-live-background-api.vercel.app";
const PINK="#ff315f", BG="#10101a", CARD="#1c1c2b", MUTED="#aaaabd";
function Button({title,onPress,color=PINK,disabled=false}){return <TouchableOpacity onPress={onPress} disabled={disabled} style={{backgroundColor:disabled?"#555568":color,padding:13,borderRadius:12,alignItems:"center",opacity:disabled?0.65:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{title}</Text></TouchableOpacity>;}
async function jsonResponse(response,label){const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{};}catch(_){throw new Error(label+" (HTTP "+response.status+"): invalid response.");}if(!response.ok)throw new Error(data.error||label);return data;}
function encode(value){return new TextEncoder().encode(JSON.stringify(value));}
function decode(value){try{return JSON.parse(new TextDecoder().decode(value));}catch(_){return null;}}
function GamingRoom({active,username,onEnd,onLeave}){
 const room=useRoomContext();
 const tracks=useTracks([Track.Source.ScreenShare]).filter(isTrackReference);
 const remote=Array.from(room.remoteParticipants.values());
 const [sharing,setSharing]=useState(false),[micOn,setMicOn]=useState(active.role==="host"),[messages,setMessages]=useState([]),[comment,setComment]=useState(""),[busy,setBusy]=useState(false);
 const isHost=active.role==="host";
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
 return <View style={{flex:1,backgroundColor:"#000",overflow:"hidden"}}>
  <View style={{position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:"#000",alignItems:"center",justifyContent:"center"}}>
   {screenTrack?<VideoTrack trackRef={screenTrack} style={{width:"100%",height:"100%"}} objectFit="contain"/>:<View style={{alignItems:"center",padding:24}}><Text style={{fontSize:48}}>📱</Text><Text style={{color:"#fff",fontWeight:"900",marginTop:10}}>{isHost?"Start screen broadcast":"Waiting for streamer screen..."}</Text><Text style={{color:MUTED,textAlign:"center",marginTop:7}}>Game ya app ki screen yahan full-screen live nazar aayegi.</Text></View>}
  </View>
  <View pointerEvents="box-none" style={{position:"absolute",top:10,left:12,right:12,flexDirection:"row",alignItems:"center",gap:10}}>
   <TouchableOpacity onPress={isHost?onEnd:onLeave} style={{width:38,height:38,borderRadius:20,backgroundColor:"#0009",alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:25}}>×</Text></TouchableOpacity>
   <View style={{flex:1}}><Text style={{color:"#fff",fontSize:16,fontWeight:"900",textShadowColor:"#000",textShadowRadius:8}}>MOBILE GAMING</Text><Text style={{color:"#ddd",fontSize:10,textShadowColor:"#000",textShadowRadius:8}}>Phone screen live broadcast · {remote.length+1} connected</Text></View>
   <Text style={{color:PINK,fontWeight:"900",textShadowColor:"#000",textShadowRadius:8}}>● LIVE</Text>
  </View>
  {isHost&&<View pointerEvents="box-none" style={{position:"absolute",bottom:12,left:12,right:12,flexDirection:"row",gap:8,justifyContent:"flex-end"}}>
   {!sharing&&<View style={{flex:1}}><Button title={busy?"PLEASE WAIT...":"START SCREEN BROADCAST"} onPress={startShare} disabled={busy}/></View>}
   {sharing&&<Text style={{color:"#fff",backgroundColor:"#0009",padding:9,borderRadius:10,alignSelf:"center",flex:1}}>Screen share ON · Game open karne ke liye Home dabayein</Text>}
   <Button title={micOn?"MIC ON":"MIC OFF"} color={micOn?"#276c56":"#555568"} onPress={toggleMic}/>
   <Button title="END" color="#8e203d" onPress={onEnd}/>
  </View>}
  {!!messages.length&&<View pointerEvents="none" style={{position:"absolute",bottom:isHost?70:18,left:14,right:14,maxHeight:110,backgroundColor:"#0005",borderRadius:12,padding:8}}>
   {messages.slice(-4).map(m=><Text key={String(m.id)} style={{color:"#fff",fontSize:12,marginBottom:3,textShadowColor:"#000",textShadowRadius:5}}><Text style={{color:"#ffd36a",fontWeight:"900"}}>{m.name}: </Text>{m.text}</Text>)}
  </View>}
  {busy&&<View style={{position:"absolute",top:"48%",left:0,right:0,alignItems:"center"}}><ActivityIndicator color={PINK} size="large"/></View>}
 </View>;
}
export default function MobileGamingScreen({user,username,profileImage,onBack,initialSession=null}){
 const [active,setActive]=useState(null),[loading,setLoading]=useState(false),[connected,setConnected]=useState(false);
 const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
 const getToken=async(role,roomName)=>{const r=await fetch(API+"/api/live/token",{method:"POST",headers,body:JSON.stringify({role,roomName,broadcastType:"mobile-gaming",displayName:username||"User",ownerName:username||"Creator",profileImage:profileImage||""})});return jsonResponse(r,"Mobile Gaming token nahi mila.");};
 const start=async()=>{if(!user?.id||!user?.token){Alert.alert("Login required","Mobile Gaming ke liye login karein.");return;}setLoading(true);try{const uid=String(user.id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,18)||"creator";const roomName="gvl_game_"+uid+"_"+Date.now();const data=await getToken("host",roomName);setActive({...data,role:"host"});}catch(e){Alert.alert("Mobile Gaming",e.message||"Broadcast start nahi hua.");}finally{setLoading(false);}};
 const join=async()=>{if(!initialSession)return;setLoading(true);try{const data=await getToken("viewer",initialSession.roomName);setActive({...data,role:"viewer"});}catch(e){Alert.alert("Join Mobile Gaming",e.message||"Live join nahi hui.");}finally{setLoading(false);}};
 const end=async()=>{try{await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);}catch(_){} if(!active?.roomName)return;try{const r=await fetch(API+"/api/live/end",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName})});await jsonResponse(r,"Broadcast end nahi hua.");setActive(null);setConnected(false);onBack?.();}catch(e){Alert.alert("End Broadcast",e.message||"Broadcast end nahi hua.");}};
 const leave=async()=>{try{await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);}catch(_){} setActive(null);setConnected(false);onBack?.();};
 if(active)return <View style={{flex:1,backgroundColor:BG}}><LiveKitRoom serverUrl={active.serverUrl} token={active.token} connect audio={active.role==="host"} video={false} options={{adaptiveStream:true,dynacast:true}} onConnected={()=>setConnected(true)} onDisconnected={()=>{setConnected(false);if(active.role!=="host")leave();}}><GamingRoom active={active} username={username} onEnd={end} onLeave={leave}/></LiveKitRoom>{!connected&&<View pointerEvents="none" style={{position:"absolute",top:65,left:0,right:0,alignItems:"center"}}><Text style={{color:"#fff",backgroundColor:"#000b",padding:8,borderRadius:9}}>Connecting Mobile Gaming...</Text></View>}</View>;
 return <View style={{flex:1,backgroundColor:BG,padding:18,justifyContent:"center",gap:14}}>
  <TouchableOpacity onPress={onBack}><Text style={{color:"#fff",fontSize:28}}>‹</Text></TouchableOpacity>
  <Text style={{color:"#fff",fontSize:24,fontWeight:"900",textAlign:"center"}}>MOBILE GAMING</Text>
  <Text style={{color:MUTED,textAlign:"center",lineHeight:22}}>Apne phone ki screen broadcast karein. Kisi bhi installed game, video ya app ko khol sakte hain. Koi game list ya selection page nahi hoga.</Text>
  {initialSession?<Button title={loading?"Connecting...":"JOIN SCREEN BROADCAST"} onPress={join} disabled={loading}/>:<Button title={loading?"Starting...":"START MOBILE GAMING LIVE"} onPress={start} disabled={loading}/>}
  {loading&&<ActivityIndicator color={PINK}/>}
 </View>;
}
