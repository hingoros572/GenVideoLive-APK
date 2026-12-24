import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { LiveKitRoom, VideoTrack, useTracks, useRoomContext, isTrackReference } from "@livekit/react-native";
import { Track, RoomEvent } from "livekit-client";

const API="https://gen-live-background-api.vercel.app";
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
function MultiRoom({user,username,profileImage,active,onEnd,onLeave}) {
  const room=useRoomContext();
  const tracks=useTracks([Track.Source.Camera]).filter(isTrackReference);
  const localVideo=tracks.find(x=>x.participant?.isLocal);
  const remoteParticipants=Array.from(room.remoteParticipants.values());
  const [tick,setTick]=useState(0),[pending,setPending]=useState([]),[invite,setInvite]=useState(null);
  const [micOn,setMicOn]=useState(active.role==="host"),[cameraOn,setCameraOn]=useState(active.role==="host");
  const [busy,setBusy]=useState(false),[messages,setMessages]=useState([]),[comment,setComment]=useState("");
  const isHost=active.role==="host";
  const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
  const send=useCallback(async(message,identity)=>room.localParticipant.publishData(encode(message),{reliable:true,...(identity?{destinationIdentities:[identity]}:{})},"gvl-multi-broadcast"),[room]);
  const control=useCallback(async(identity,action,trackSid,trackKind)=>{
    const response=await fetch(API+"/api/live/guest-control",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName,identity,action,trackSid,trackKind})});
    return jsonResponse(response,"Guest control apply nahi hua.");
  },[active.roomName,headers]);
  useEffect(()=>{
    const onData=(payload,participant)=>{
      const message=decode(payload); if(!message||!participant)return;
      if(message.type==="join_request"&&isHost)setPending(old=>old.some(x=>x.identity===participant.identity)?old:[...old,{identity:participant.identity,name:message.name||participant.name||"Guest"}]);
      if(message.type==="invite"&&!isHost)setInvite({identity:participant.identity,name:message.name||"Host"});
      if(message.type==="invite_accepted"&&isHost)setPending(old=>old.some(x=>x.identity===participant.identity)?old:[...old,{identity:participant.identity,name:message.name||participant.name||"Guest"}]);
      if(message.type==="join_accepted"&&!isHost){setInvite(null);room.localParticipant.setMicrophoneEnabled(true).then(()=>setMicOn(true)).catch(()=>{});room.localParticipant.setCameraEnabled(true).then(()=>setCameraOn(true)).catch(()=>{});}
      if(message.type==="guest_removed"&&!isHost){Alert.alert("Multi Broadcast","Host ne aapko broadcast se remove kar diya.");onLeave();}
      if(message.type==="guest_left"&&isHost){setTick(v=>v+1);}
      if(message.type==="comment")setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:message.name||participant.name||"Viewer",text:message.text||""}]);
    };
    const changed=()=>setTick(v=>v+1);
    room.on(RoomEvent.DataReceived,onData);
    room.on(RoomEvent.ParticipantConnected,changed);room.on(RoomEvent.ParticipantDisconnected,changed);
    room.on(RoomEvent.TrackPublished,changed);room.on(RoomEvent.TrackUnpublished,changed);
    return()=>{room.off(RoomEvent.DataReceived,onData);room.off(RoomEvent.ParticipantConnected,changed);room.off(RoomEvent.ParticipantDisconnected,changed);room.off(RoomEvent.TrackPublished,changed);room.off(RoomEvent.TrackUnpublished,changed);};
  },[room,isHost,onLeave]);
  const accept=async(item)=>{
    setBusy(true);
    try{await control(item.identity,"grant");await send({type:"join_accepted",hostName:username||"Host"},item.identity);setPending(old=>old.filter(x=>x.identity!==item.identity));}
    catch(e){Alert.alert("Guest invite",e.message||"Guest join nahi ho saka.");}
    finally{setBusy(false);}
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
  const postComment=async()=>{const value=comment.trim();if(!value)return;setComment("");setMessages(old=>[...old.slice(-35),{id:Date.now()+Math.random(),name:username||"You",text:value}]);try{await send({type:"comment",name:username||"Viewer",text:value});}catch(_){}};
  const renderTile=(participant,ref,label,local=false)=>{
    const meta=parseMeta(participant?.metadata),guest=meta.role==="multi-guest"||meta.role==="guest";
    const mic=participant?.getTrackPublication(Track.Source.Microphone),cam=participant?.getTrackPublication(Track.Source.Camera);
    return <View key={participant?.identity||"host"} style={{width:"31.7%",height:148,backgroundColor:"#08080e",borderRadius:12,overflow:"hidden",borderWidth:1,borderColor:local?"#ff315f":"#343447",marginBottom:7}}>
      {ref?<VideoTrack trackRef={ref} style={{width:"100%",height:"100%"}} objectFit="cover"/>:<View style={{flex:1,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff",fontSize:24}}>👤</Text><Text style={{color:MUTED,fontSize:10}}>{cam?.isMuted?"Camera off":"Waiting for camera"}</Text></View>}
      <View style={{position:"absolute",left:4,right:4,bottom:4,backgroundColor:"#000b",padding:4,borderRadius:6}}>
        <Text numberOfLines={1} style={{color:"#fff",fontSize:10,fontWeight:"900"}}>{label}{local?" (Host)":""}</Text>
        <Text style={{color:"#ddd",fontSize:9}}>{mic?.isMuted?"Mic off":"Mic on"} · {cam?.isMuted?"Cam off":"Cam on"}</Text>
        {isHost&&!local&&guest&&<View style={{flexDirection:"row",gap:3,marginTop:3}}>
          <TouchableOpacity onPress={()=>toggleRemote(participant,"audio")} style={{backgroundColor:"#343447",padding:4,borderRadius:5}}><Text style={{color:"#fff",fontSize:8}}>Mic</Text></TouchableOpacity>
          <TouchableOpacity onPress={()=>toggleRemote(participant,"video")} style={{backgroundColor:"#343447",padding:4,borderRadius:5}}><Text style={{color:"#fff",fontSize:8}}>Cam</Text></TouchableOpacity>
          <TouchableOpacity onPress={()=>remove(participant)} style={{backgroundColor:"#8e203d",padding:4,borderRadius:5}}><Text style={{color:"#fff",fontSize:8}}>Remove</Text></TouchableOpacity>
        </View>}
        {isHost&&!local&&!guest&&<TouchableOpacity onPress={()=>send({type:"invite",name:username||"Host"},participant.identity).catch(()=>{})} style={{backgroundColor:"#3d2a53",padding:4,borderRadius:5,marginTop:3}}><Text style={{color:"#fff",fontSize:8,textAlign:"center"}}>Invite as guest</Text></TouchableOpacity>}
      </View>
    </View>;
  };
  const hostRef=localVideo;
  return <KeyboardAvoidingView style={{flex:1,backgroundColor:BG}} behavior={Platform.OS==="ios"?"padding":"height"}>
    <View style={{paddingTop:12,paddingHorizontal:12,paddingBottom:9,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
      <TouchableOpacity onPress={isHost?onEnd:onLeave}><Text style={{color:"#fff",fontSize:27}}>×</Text></TouchableOpacity>
      <View style={{flex:1,marginLeft:10}}><Text style={{color:"#fff",fontSize:17,fontWeight:"900"}}>MULTI BROADCAST</Text><Text style={{color:MUTED,fontSize:10}}>12 seats · 1 Host + 11 Guests</Text></View>
      <Text style={{color:PINK,fontWeight:"900"}}>● LIVE</Text>
    </View>
    <View style={{paddingHorizontal:12,flexDirection:"row",gap:8,marginBottom:8}}>
      <View style={{flex:1}}><Button title={micOn?"Mic ON":"Mic OFF"} color={micOn?"#276c56":"#555568"} onPress={()=>toggleLocal("audio")}/></View>
      <View style={{flex:1}}><Button title={cameraOn?"Camera ON":"Camera OFF"} color={cameraOn?"#276c56":"#555568"} onPress={()=>toggleLocal("video")}/></View>
      {isHost&&<View style={{flex:1}}><Button title="End" color="#8e203d" onPress={onEnd}/></View>}
    </View>
    <ScrollView contentContainerStyle={{paddingHorizontal:10,paddingBottom:10}}>
      <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between"}}>
        {renderTile(room.localParticipant,hostRef,username||"Host",true)}
        {remoteParticipants.map(p=>{const ref=tracks.find(x=>x.participant?.identity===p.identity);return renderTile(p,ref,p.name||"Guest");})}
        {Array.from({length:Math.max(0,11-remoteParticipants.length)},(_,i)=><View key={"empty-"+i} style={{width:"31.7%",height:148,backgroundColor:"#171725",borderRadius:12,marginBottom:7,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#343447"}}><Text style={{color:"#77778b",fontSize:22}}>＋</Text><Text style={{color:"#77778b",fontSize:10}}>Guest {remoteParticipants.length+i+1}</Text></View>)}
      </View>
      {isHost&&pending.length>0&&<View style={{backgroundColor:CARD,borderRadius:12,padding:10,gap:7,marginTop:8}}><Text style={{color:"#fff",fontWeight:"900"}}>Guest requests</Text>{pending.map(item=><View key={item.identity} style={{flexDirection:"row",alignItems:"center",gap:8}}><Text style={{color:"#fff",flex:1}}>{item.name}</Text><TouchableOpacity onPress={()=>accept(item)} disabled={busy} style={{backgroundColor:PINK,padding:8,borderRadius:8}}><Text style={{color:"#fff",fontWeight:"900"}}>Accept</Text></TouchableOpacity></View>)}</View>}
      {!isHost&&invite&&<View style={{backgroundColor:CARD,padding:12,borderRadius:12,marginTop:8,gap:8}}><Text style={{color:"#fff"}}>{invite.name} ne aapko guest banne ki invitation bheji hai.</Text><Button title="Accept invitation" onPress={acceptInvite}/></View>}
      {!isHost&&<View style={{marginTop:8}}><Button title="Request to join as guest" onPress={request}/></View>}
      <View style={{marginTop:10,backgroundColor:CARD,borderRadius:12,padding:10}}>
        <Text style={{color:"#fff",fontWeight:"900",marginBottom:6}}>Live comments</Text>
        {messages.slice(-8).map(m=><Text key={String(m.id)} style={{color:"#eee",fontSize:12,marginBottom:4}}><Text style={{color:"#ffd36a",fontWeight:"900"}}>{m.name}: </Text>{m.text}</Text>)}
        <View style={{flexDirection:"row",gap:7,marginTop:7}}><TextInput value={comment} onChangeText={setComment} placeholder="Comment..." placeholderTextColor="#aaa" style={{flex:1,color:"#fff",backgroundColor:"#10101a",borderRadius:20,paddingHorizontal:12}}/><TouchableOpacity onPress={postComment} style={{backgroundColor:PINK,padding:10,borderRadius:18}}><Text style={{color:"#fff",fontWeight:"900"}}>Send</Text></TouchableOpacity></View>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}
export default function MultiBroadcastScreen({user,username,profileImage,onBack,initialSession=null}) {
  const [active,setActive]=useState(null),[loading,setLoading]=useState(false),[connected,setConnected]=useState(false);
  const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
  const getToken=async(role,roomName)=>{
    const response=await fetch(API+"/api/live/token",{method:"POST",headers,body:JSON.stringify({role,roomName,broadcastType:"multi-broadcast",displayName:username||"User",ownerName:username||"Creator",profileImage:profileImage||""})});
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
