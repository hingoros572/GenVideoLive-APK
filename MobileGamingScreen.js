import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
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
  try{await room.localParticipant.setScreenShareEnabled(true);setSharing(true);}
  catch(e){Alert.alert("Screen capture permission",e.message||"Android screen capture permission nahi mili.");}
  finally{setBusy(false);}
 };
 const stopShare=async()=>{setBusy(true);try{await room.localParticipant.setScreenShareEnabled(false);setSharing(false);}catch(e){Alert.alert("Screen broadcast",e.message||"Screen sharing stop nahi hui.");}finally{setBusy(false);}};
 const post=async()=>{const value=comment.trim();if(!value)return;setComment("");setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:username||"You",text:value}]);try{await send({type:"comment",name:username||"Viewer",text:value});}catch(_){}};
 const screenTrack=tracks.find(x=>!x.participant?.isLocal)||tracks.find(x=>x.participant?.isLocal);
 return <KeyboardAvoidingView style={{flex:1,backgroundColor:BG}} behavior={Platform.OS==="ios"?"padding":"height"}>
  <View style={{padding:13,flexDirection:"row",alignItems:"center",gap:10}}><TouchableOpacity onPress={isHost?onEnd:onLeave}><Text style={{color:"#fff",fontSize:27}}>×</Text></TouchableOpacity><View style={{flex:1}}><Text style={{color:"#fff",fontSize:18,fontWeight:"900"}}>MOBILE GAMING</Text><Text style={{color:MUTED,fontSize:10}}>Phone screen live broadcast · {remote.length+1} connected</Text></View><Text style={{color:PINK,fontWeight:"900"}}>● LIVE</Text></View>
  <View style={{flex:1,margin:10,backgroundColor:"#050509",borderRadius:14,overflow:"hidden",alignItems:"center",justifyContent:"center"}}>
   {screenTrack?<VideoTrack trackRef={screenTrack} style={{width:"100%",height:"100%"}} objectFit="contain"/>:<View style={{alignItems:"center",padding:20}}><Text style={{fontSize:48}}>📱</Text><Text style={{color:"#fff",fontWeight:"900",marginTop:10}}>{isHost?"Start screen broadcast":"Waiting for streamer screen..."}</Text><Text style={{color:MUTED,textAlign:"center",marginTop:7}}>Streamer ka phone screen yahan live nazar aayega.</Text></View>}
  </View>
  {isHost&&<View style={{paddingHorizontal:12,gap:8}}>
   <Button title={busy?"Please wait...":sharing?"PAUSE SCREEN BROADCAST":"START SCREEN BROADCAST"} onPress={sharing?stopShare:startShare} disabled={busy} color={sharing?"#8e203d":PINK}/>
   <View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Button title={micOn?"MIC ON":"MIC OFF"} color={micOn?"#276c56":"#555568"} onPress={toggleMic}/></View><View style={{flex:1}}><Button title="END BROADCAST" color="#8e203d" onPress={onEnd}/></View></View>
   <Text style={{color:MUTED,fontSize:10,textAlign:"center"}}>Permission allow karne ke baad Home button dabakar koi bhi game ya app khol sakte hain. Screen par jo nazar aayega woh live stream hoga.</Text>
  </View>}
  <View style={{padding:12,maxHeight:160}}>
   <Text style={{color:"#fff",fontWeight:"900",marginBottom:5}}>Live comments</Text>
   <ScrollView>{messages.slice(-5).map(m=><Text key={String(m.id)} style={{color:"#eee",fontSize:12,marginBottom:4}}><Text style={{color:"#ffd36a",fontWeight:"900"}}>{m.name}: </Text>{m.text}</Text>)}</ScrollView>
   <View style={{flexDirection:"row",gap:7,marginTop:6}}><TextInput value={comment} onChangeText={setComment} placeholder="Add comment..." placeholderTextColor="#aaa" style={{flex:1,color:"#fff",backgroundColor:CARD,borderRadius:20,paddingHorizontal:12}}/><TouchableOpacity onPress={post} style={{backgroundColor:PINK,padding:10,borderRadius:18}}><Text style={{color:"#fff",fontWeight:"900"}}>Send</Text></TouchableOpacity></View>
  </View>
 </KeyboardAvoidingView>;
}
export default function MobileGamingScreen({user,username,profileImage,onBack,initialSession=null}){
 const [active,setActive]=useState(null),[loading,setLoading]=useState(false),[connected,setConnected]=useState(false);
 const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
 const getToken=async(role,roomName)=>{const r=await fetch(API+"/api/live/token",{method:"POST",headers,body:JSON.stringify({role,roomName,broadcastType:"mobile-gaming",displayName:username||"User",ownerName:username||"Creator",profileImage:profileImage||""})});return jsonResponse(r,"Mobile Gaming token nahi mila.");};
 const start=async()=>{if(!user?.id||!user?.token){Alert.alert("Login required","Mobile Gaming ke liye login karein.");return;}setLoading(true);try{const uid=String(user.id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,18)||"creator";const roomName="gvl_game_"+uid+"_"+Date.now();const data=await getToken("host",roomName);setActive({...data,role:"host"});}catch(e){Alert.alert("Mobile Gaming",e.message||"Broadcast start nahi hua.");}finally{setLoading(false);}};
 const join=async()=>{if(!initialSession)return;setLoading(true);try{const data=await getToken("viewer",initialSession.roomName);setActive({...data,role:"viewer"});}catch(e){Alert.alert("Join Mobile Gaming",e.message||"Live join nahi hui.");}finally{setLoading(false);}};
 const end=async()=>{if(!active?.roomName)return;try{const r=await fetch(API+"/api/live/end",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName})});await jsonResponse(r,"Broadcast end nahi hua.");setActive(null);setConnected(false);onBack?.();}catch(e){Alert.alert("End Broadcast",e.message||"Broadcast end nahi hua.");}};
 const leave=()=>{setActive(null);setConnected(false);onBack?.();};
 if(active)return <View style={{flex:1,backgroundColor:BG}}><LiveKitRoom serverUrl={active.serverUrl} token={active.token} connect audio={active.role==="host"} video={false} options={{adaptiveStream:true,dynacast:true}} onConnected={()=>setConnected(true)} onDisconnected={()=>{setConnected(false);if(active.role!=="host")leave();}}><GamingRoom active={active} username={username} onEnd={end} onLeave={leave}/></LiveKitRoom>{!connected&&<View pointerEvents="none" style={{position:"absolute",top:65,left:0,right:0,alignItems:"center"}}><Text style={{color:"#fff",backgroundColor:"#000b",padding:8,borderRadius:9}}>Connecting Mobile Gaming...</Text></View>}</View>;
 return <View style={{flex:1,backgroundColor:BG,padding:18,justifyContent:"center",gap:14}}>
  <TouchableOpacity onPress={onBack}><Text style={{color:"#fff",fontSize:28}}>‹</Text></TouchableOpacity>
  <Text style={{color:"#fff",fontSize:24,fontWeight:"900",textAlign:"center"}}>MOBILE GAMING</Text>
  <Text style={{color:MUTED,textAlign:"center",lineHeight:22}}>Apne phone ki screen broadcast karein. Kisi bhi installed game, video ya app ko khol sakte hain. Koi game list ya selection page nahi hoga.</Text>
  {initialSession?<Button title={loading?"Connecting...":"JOIN SCREEN BROADCAST"} onPress={join} disabled={loading}/>:<Button title={loading?"Starting...":"START MOBILE GAMING LIVE"} onPress={start} disabled={loading}/>}
  {loading&&<ActivityIndicator color={PINK}/>}
 </View>;
}
