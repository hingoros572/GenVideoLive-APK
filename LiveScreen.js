import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { AudioSession, LiveKitRoom, VideoTrack, useTracks, useRoomContext, registerGlobals, isTrackReference } from "@livekit/react-native";
import { Track } from "livekit-client";

registerGlobals();
const API = "https://gen-live-background-gf4lnuu1l-gen-video-live1.vercel.app";
const BG="#10101a", CARD="#1c1c2b", PINK="#ff315f", GOLD="#e7b94b", MUTED="#aaaabd";
function Btn({title,onPress,color=PINK,disabled=false}) {
  return <TouchableOpacity onPress={onPress} disabled={disabled} style={{backgroundColor:disabled?"#555568":color,padding:14,borderRadius:13,alignItems:"center",opacity:disabled?0.6:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{title}</Text></TouchableOpacity>;
}
function RoomContent({role,displayName,onEnd,onLeave}) {
  const tracks=useTracks([Track.Source.Camera]);
  const room=useRoomContext();
  const [micOn,setMicOn]=useState(role==="host");
  const [cameraOn,setCameraOn]=useState(role==="host");
  const [busy,setBusy]=useState(false);
  const video=tracks.find(x=>isTrackReference(x)&&x.participant?.identity?.startsWith("host-"))||tracks.find(isTrackReference);
  const count=1+(room?.remoteParticipants?.size||0);
  useEffect(()=>{try{AudioSession.startAudioSession();}catch(_){}return()=>{try{AudioSession.stopAudioSession();}catch(_){}};},[]);
  const mic=async()=>{if(role!=="host"||busy)return;setBusy(true);try{await room.localParticipant.setMicrophoneEnabled(!micOn);setMicOn(!micOn);}catch(e){Alert.alert("Microphone",e.message||"Mic change nahi hua.");}finally{setBusy(false);}};
  const cam=async()=>{if(role!=="host"||busy)return;setBusy(true);try{await room.localParticipant.setCameraEnabled(!cameraOn);setCameraOn(!cameraOn);}catch(e){Alert.alert("Camera",e.message||"Camera change nahi hua.");}finally{setBusy(false);}};
  return <View style={{flex:1,backgroundColor:"#000"}}>
    <View style={{padding:14,backgroundColor:BG,flexDirection:"row",justifyContent:"space-between"}}><Text style={{color:"#fff",fontWeight:"900"}}>{role==="host"?"🔴 LIVE BROADCAST":"🔴 WATCHING LIVE"}</Text><Text style={{color:GOLD,fontWeight:"900"}}>👁 {count}</Text></View>
    <View style={{flex:1,backgroundColor:"#08080d",alignItems:"center",justifyContent:"center"}}>{video?<VideoTrack trackRef={video} style={{width:"100%",height:"100%"}}/>:<View style={{alignItems:"center",gap:10}}><ActivityIndicator color={PINK}/><Text style={{color:"#fff"}}>Live video connect ho rahi hai...</Text></View>}</View>
    <View style={{padding:14,backgroundColor:BG,gap:12}}><Text style={{color:"#fff",fontWeight:"800"}}>{displayName||"Gen Video Live"}</Text>
    {role==="host"?<View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Btn title={micOn?"MIC ON":"MIC OFF"} color="#39394d" onPress={mic} disabled={busy}/></View><View style={{flex:1}}><Btn title={cameraOn?"CAMERA ON":"CAMERA OFF"} color="#39394d" onPress={cam} disabled={busy}/></View><View style={{flex:1}}><Btn title="END LIVE" color="#b91c3c" onPress={onEnd}/></View></View>:<Btn title="LEAVE LIVE" color="#44445a" onPress={onLeave}/>}</View>
  </View>;
}
export default function LiveScreen({user,username,profileImage,onBack,allowStart=true}) {
  const [sessions,setSessions]=useState([]),[loading,setLoading]=useState(false),[joining,setJoining]=useState(false),[role,setRole]=useState(null),[active,setActive]=useState(null),[connected,setConnected]=useState(false),[refreshing,setRefreshing]=useState(false);
  const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
  const loadSessions=useCallback(async()=>{if(!user?.token)return;setRefreshing(true);try{const r=await fetch(API+"/api/live/list",{headers});const d=await r.json();if(!r.ok)throw new Error(d.error||"Live list load nahi hui.");setSessions((d.sessions||[]).filter(x=>x.ownerId!==user.id));}catch(e){Alert.alert("Live",e.message||"Live list load nahi hui.");}finally{setRefreshing(false);}},[headers,user?.token,user?.id]);
  useEffect(()=>{loadSessions();const timer=setInterval(loadSessions,10000);return()=>clearInterval(timer);},[loadSessions]);
  const token=async(nextRole,roomName)=>{const r=await fetch(API+"/api/live/token",{method:"POST",headers,body:JSON.stringify({role:nextRole,roomName,displayName:username||"User",ownerName:username||"Creator",profileImage:profileImage||""})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Live token nahi mila.");return d;};
  const start=async()=>{if(!user?.token||!user?.id)return Alert.alert("Login required","Live ke liye login karein.");setLoading(true);try{const id=String(user.id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,18)||"creator";const d=await token("host","gvl_"+id+"_"+Date.now());setRole("host");setActive({...d,ownerName:username||"Creator"});setConnected(false);}catch(e){Alert.alert("Go Live",e.message||"Live start nahi hui.");}finally{setLoading(false);}};
  const join=async(item)=>{setJoining(true);try{const d=await token("viewer",item.roomName);setRole("viewer");setActive({...d,ownerName:item.ownerName||"Creator"});setConnected(false);}catch(e){Alert.alert("Join Live",e.message||"Live join nahi hui.");loadSessions();}finally{setJoining(false);}};
  const end=async()=>{if(!active?.roomName)return;try{const r=await fetch(API+"/api/live/end",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Live end nahi hui.");setActive(null);setRole(null);setConnected(false);loadSessions();}catch(e){Alert.alert("End Live",e.message||"Live end nahi hui.");}};
  const leave=()=>{setActive(null);setRole(null);setConnected(false);loadSessions();};
  if(active)return <View style={{flex:1,backgroundColor:BG}}><LiveKitRoom serverUrl={active.serverUrl} token={active.token} connect audio={role==="host"} video={role==="host"} options={{adaptiveStream:true,dynacast:true}} onConnected={()=>setConnected(true)} onDisconnected={()=>{setConnected(false);if(role==="viewer"){setActive(null);setRole(null);}}}><RoomContent role={role} displayName={active.ownerName} onEnd={end} onLeave={leave}/></LiveKitRoom>{!connected&&<View pointerEvents="none" style={{position:"absolute",top:60,left:0,right:0,alignItems:"center"}}><Text style={{color:"#fff",backgroundColor:"#000b",padding:8,borderRadius:9}}>Connecting to Live Engine...</Text></View>}</View>;
  return <View style={{flex:1,backgroundColor:BG,paddingTop:12}}>
    <View style={{paddingHorizontal:16,paddingBottom:14,flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}><TouchableOpacity onPress={onBack}><Text style={{color:"#fff",fontSize:28}}>‹</Text></TouchableOpacity><Text style={{color:"#fff",fontSize:19,fontWeight:"900"}}>LIVE CREATORS</Text><TouchableOpacity onPress={loadSessions}><Text style={{color:GOLD,fontWeight:"800"}}>Refresh</Text></TouchableOpacity></View>
    <ScrollView contentContainerStyle={{padding:16,gap:16}}>
      {allowStart&&<View style={{backgroundColor:CARD,borderRadius:18,padding:18,gap:12}}><Text style={{color:"#fff",fontSize:20,fontWeight:"900"}}>Start your Live</Text><Text style={{color:MUTED,lineHeight:20}}>Apne camera aur microphone se live broadcast shuru karein.</Text><View style={{backgroundColor:"#382033",borderRadius:12,padding:12}}><Text style={{color:"#fff",fontWeight:"800",textAlign:"center"}}>📷 Device Camera</Text></View><View style={{opacity:0.5,backgroundColor:"#29293b",borderRadius:12,padding:10}}><Text style={{color:MUTED,textAlign:"center",fontWeight:"800"}}>🎮 Mobile Gaming — Coming soon</Text></View><Btn title={loading?"CONNECTING...":"🔴 GO LIVE"} onPress={start} disabled={loading}/>{loading&&<ActivityIndicator color={PINK}/>}</View>}
      <View style={{gap:12}}><Text style={{color:"#fff",fontSize:18,fontWeight:"900"}}>Live Now</Text>{refreshing&&<ActivityIndicator color={PINK}/>}{!sessions.length&&!refreshing&&<View style={{backgroundColor:CARD,padding:18,borderRadius:15}}><Text style={{color:MUTED,textAlign:"center"}}>Abhi koi creator live nahi hai.</Text></View>}{sessions.map(item=><View key={item.roomName} style={{backgroundColor:CARD,borderRadius:14,padding:12,flexDirection:"row",alignItems:"center",gap:12}}>{item.profileImage?<Image source={{uri:item.profileImage}} style={{width:48,height:48,borderRadius:24}}/>:<View style={{width:48,height:48,borderRadius:24,backgroundColor:"#39394d",alignItems:"center",justifyContent:"center"}}><Text>👤</Text></View>}<View style={{flex:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{item.ownerName||"Creator"}</Text><Text style={{color:PINK,fontSize:11,fontWeight:"900"}}>● LIVE</Text></View><TouchableOpacity onPress={()=>join(item)} disabled={joining} style={{backgroundColor:PINK,paddingVertical:10,paddingHorizontal:15,borderRadius:11}}><Text style={{color:"#fff",fontWeight:"900"}}>{joining?"...":"JOIN"}</Text></TouchableOpacity></View>)}</View>
    </ScrollView>
  </View>;
}
