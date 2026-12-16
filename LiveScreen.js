import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { AudioSession, LiveKitRoom, VideoTrack, useTracks, useRoomContext, registerGlobals, isTrackReference } from "@livekit/react-native";
import { Track, RoomEvent } from "livekit-client";

registerGlobals();
const API = "https://gen-live-background-api.vercel.app";
const BG="#10101a", CARD="#1c1c2b", PINK="#ff315f", GOLD="#e7b94b", MUTED="#aaaabd";
const TOPIC = "gvl-live-guest";
function Btn({title,onPress,color=PINK,disabled=false}) {
  return <TouchableOpacity onPress={onPress} disabled={disabled} style={{backgroundColor:disabled?"#555568":color,padding:13,borderRadius:13,alignItems:"center",opacity:disabled?0.6:1}}><Text style={{color:"#fff",fontWeight:"900",textAlign:"center"}}>{title}</Text></TouchableOpacity>;
}
function encodeMessage(value) { return new TextEncoder().encode(JSON.stringify(value)); }
function decodeMessage(value) { try { return JSON.parse(new TextDecoder().decode(value)); } catch (_) { return null; } }

function RoomContent({role,displayName,active,headers,onEnd,onLeave}) {
  const tracks=useTracks([Track.Source.Camera]);
  const room=useRoomContext();
  const [micOn,setMicOn]=useState(role==="host");
  const [cameraOn,setCameraOn]=useState(role==="host");
  const [frontFacing,setFrontFacing]=useState(true);
  const [busy,setBusy]=useState(false);
  const [guestMode,setGuestMode]=useState(false);
  const [guestIdentity,setGuestIdentity]=useState("");
  const [guestName,setGuestName]=useState("");
  const [guestMicMuted,setGuestMicMuted]=useState(false);
  const [pending,setPending]=useState(null);
  const [incomingInvite,setIncomingInvite]=useState(null);
  const [inviteNotice,setInviteNotice]=useState("");
  const [matchMode,setMatchMode]=useState(active?.matchMode||"");
  const [matchBusy,setMatchBusy]=useState(false);
  const [matchNotice,setMatchNotice]=useState("");
  const sentJoinRef=useRef(false);
  const videoRefs=tracks.filter(isTrackReference);
  const localVideo=videoRefs.find(x=>x.participant?.isLocal);
  const remoteVideos=videoRefs.filter(x=>!x.participant?.isLocal);
  const count=1+(room?.remoteParticipants?.size||0);

  const send=useCallback(async(message,identity)=> {
    if(!room?.localParticipant) return;
    await room.localParticipant.publishData(encodeMessage(message),{
      reliable:true,
      ...(identity?{destinationIdentities:[identity]}:{})
    },TOPIC);
  },[room]);

  const callGuestControl=useCallback(async(action,identity,trackSid)=> {
    const response=await fetch(API+"/api/live/guest-control",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName,identity,action,trackSid})});
    const data=await response.json();
    if(!response.ok) throw new Error(data.error||"Guest control apply nahi hua.");
    return data;
  },[active?.roomName,headers]);

  const configureMatch=useCallback(async(mode)=> {
    if(role!=="host" || !active?.roomName || matchBusy) return;
    setMatchBusy(true);setMatchNotice("");
    try {
      const response=await fetch(API+"/api/live/match-mode",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName,mode})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"Match mode set nahi hua.");
      setMatchMode(data.mode);
      setMatchNotice(data.mode==="1v1"?"1 vs 1 Match ready hai.":"2 vs 2 Match ready hai. Ab partner invitations ke liye agla step zaroori hai.");
    } catch(error) {
      setMatchNotice(error.message||"Match mode set nahi hua.");
    } finally { setMatchBusy(false); }
  },[role,active?.roomName,matchBusy,headers]);

  const approveGuest=useCallback(async(identity,name)=> {
    try {
      await callGuestControl("grant",identity);
      await send({type:"join_accepted",identity,hostName:displayName||"Host"},identity);
      setGuestIdentity(identity);setGuestName(name||"Guest");setPending(null);setInviteNotice("Guest Live mein join ho gaya.");
    } catch(e) { Alert.alert("Guest approval",e.message||"Guest approve nahi hua."); }
  },[callGuestControl,send,displayName]);

  useEffect(()=>{
    const handler=(payload,participant)=> {
      const message=decodeMessage(payload);
      if(!message||!participant)return;
      const sender=participant.identity;
      if(message.type==="join_request"&&role==="host") setPending({identity:sender,name:message.name||participant.name||"Viewer",kind:"request"});
      if(message.type==="invite"&&role!=="host") setIncomingInvite({identity:sender,name:message.hostName||"Host"});
      if(message.type==="invite_accepted"&&role==="host") approveGuest(sender,message.name||participant.name||"Guest");
      if(message.type==="join_accepted"&&role!=="host") {
        setGuestMode(true);setGuestIdentity(sender);setGuestName(message.hostName||"Host");
        setInviteNotice("Host ne aapki request accept kar li.");
        setTimeout(async()=>{try{await room.localParticipant.setMicrophoneEnabled(true);await room.localParticipant.setCameraEnabled(true);setMicOn(true);setCameraOn(true);}catch(e){Alert.alert("Guest camera",e.message||"Camera/mic start nahi hua.");}},350);
      }
      if(message.type==="join_rejected"&&role!=="host") {setInviteNotice("Host ne JOIN request accept nahi ki.");}
      if(message.type==="invite_rejected"&&role==="host") setInviteNotice("User ne invitation reject kar di.");
      if(message.type==="guest_removed"&&role!=="host") {setGuestMode(false);setMicOn(false);setCameraOn(false);setGuestIdentity("");Alert.alert("Live","Host ne aapko guest broadcast se remove kar diya.");}
      if(message.type==="guest_left"&&role==="host") {setGuestIdentity("");setGuestName("");setGuestMicMuted(false);}
    };
    room.on(RoomEvent.DataReceived,handler);
    return()=>{room.off(RoomEvent.DataReceived,handler);};
  },[room,role,approveGuest]);

  useEffect(()=>{try{AudioSession.startAudioSession();}catch(_){}return()=>{try{AudioSession.stopAudioSession();}catch(_){}};},[]);
  const requestJoin=async()=>{if(sentJoinRef.current)return;sentJoinRef.current=true;try{await send({type:"join_request",name:displayName||"Viewer"});setInviteNotice("JOIN request host ko bhej di gayi hai.");}catch(e){sentJoinRef.current=false;Alert.alert("JOIN",e.message||"Request send nahi hui.");}};
  const acceptInvite=async()=>{if(!incomingInvite)return;try{await send({type:"invite_accepted",name:displayName||"Guest"},incomingInvite.identity);setInviteNotice("Invitation accept kar di. Host approval ka intezar karein.");setIncomingInvite(null);}catch(e){Alert.alert("Invitation",e.message||"Accept nahi hua.");}};
  const rejectInvite=async()=>{if(!incomingInvite)return;try{await send({type:"invite_rejected"},incomingInvite.identity);}catch(_){}setIncomingInvite(null);};
  const rejectRequest=async()=>{if(!pending)return;try{await send({type:"join_rejected"},pending.identity);}catch(_){}setPending(null);};
  const inviteViewer=async(identity,name)=>{try{await send({type:"invite",hostName:displayName||"Host"},identity);setInviteNotice((name||"Viewer")+" ko invitation bhej di.");}catch(e){Alert.alert("Invite",e.message||"Invitation send nahi hui.");}};
  const toggleGuestMute=async()=>{if(!guestIdentity)return;setBusy(true);try{const participant=room.remoteParticipants.get(guestIdentity);const publication=participant?.getTrackPublication(Track.Source.Microphone);if(!publication?.trackSid)throw new Error("Guest ka microphone track available nahi.");const action=guestMicMuted?"unmute":"mute";await callGuestControl(action,guestIdentity,publication.trackSid);setGuestMicMuted(!guestMicMuted);}catch(e){Alert.alert("Guest microphone",e.message||"Mic control nahi hua.");}finally{setBusy(false);}};
  const removeGuest=async()=>{if(!guestIdentity)return;setBusy(true);try{await callGuestControl("remove",guestIdentity);await send({type:"guest_removed"},guestIdentity);setGuestIdentity("");setGuestName("");setGuestMicMuted(false);}catch(e){Alert.alert("Remove guest",e.message||"Guest remove nahi hua.");}finally{setBusy(false);}};
  const leaveGuest=async()=>{try{await room.localParticipant.setMicrophoneEnabled(false);await room.localParticipant.setCameraEnabled(false);await send({type:"guest_left"},guestIdentity||undefined);}catch(_){}setGuestMode(false);setMicOn(false);setCameraOn(false);setGuestIdentity("");onLeave();};
  const mic=async()=>{if((role!=="host"&&!guestMode)||busy)return;setBusy(true);try{await room.localParticipant.setMicrophoneEnabled(!micOn);setMicOn(!micOn);}catch(e){Alert.alert("Microphone",e.message||"Mic change nahi hua.");}finally{setBusy(false);}};
  const cam=async()=>{if((role!=="host"&&!guestMode)||busy)return;setBusy(true);try{await room.localParticipant.setCameraEnabled(!cameraOn);setCameraOn(!cameraOn);}catch(e){Alert.alert("Camera",e.message||"Camera change nahi hua.");}finally{setBusy(false);}};
  const flipCamera=async()=>{if((role!=="host"&&!guestMode)||busy||!cameraOn)return;setBusy(true);const nextFront=!frontFacing;try{const publication=room.localParticipant.getTrackPublication(Track.Source.Camera);const track=publication?.videoTrack||publication?.track;if(!track?.restartTrack)throw new Error("Camera switch abhi available nahi hai.");await track.restartTrack({facingMode:nextFront?"user":"environment"});setFrontFacing(nextFront);}catch(e){Alert.alert("Camera switch",e?.message||"Camera switch nahi hua.");}finally{setBusy(false);}};
  const isHost=role==="host";
  const canPublish=isHost||guestMode;
  const hostRemote=remoteVideos.find(x=>x.participant?.metadata&&String(x.participant.metadata).includes('"role":"host"'))||remoteVideos[0];
  const guestRemote=remoteVideos.find(x=>x!==hostRemote);
  const tile=(ref,label,mirror=false)=> <View style={{flex:1,minHeight:220,backgroundColor:"#090910",borderRadius:14,overflow:"hidden",alignItems:"center",justifyContent:"center"}}>{ref?<VideoTrack trackRef={ref} style={{width:"100%",height:"100%"}} objectFit="cover" mirror={mirror}/>:<Text style={{color:MUTED,fontWeight:"800"}}>{label}</Text>}<Text style={{position:"absolute",bottom:10,left:10,color:"#fff",backgroundColor:"#000a",paddingHorizontal:9,paddingVertical:5,borderRadius:8,fontWeight:"800"}}>{label}</Text></View>;

  return <View style={{flex:1,backgroundColor:"#000"}}>
    <View style={{padding:14,backgroundColor:BG,flexDirection:"row",justifyContent:"space-between"}}><Text style={{color:"#fff",fontWeight:"900"}}>{isHost?"🔴 LIVE BROADCAST":guestMode?"🎙️ LIVE GUEST":"🔴 WATCHING LIVE"}</Text><Text style={{color:GOLD,fontWeight:"900"}}>👁 {count}</Text></View>
    {isHost&&pending&&<View style={{margin:10,padding:12,backgroundColor:"#302033",borderRadius:13,gap:9}}><Text style={{color:"#fff",fontWeight:"900"}}>{pending.name} Live par guest banna chahta hai.</Text><View style={{flexDirection:"row",gap:9}}><View style={{flex:1}}><Btn title="ACCEPT" onPress={()=>approveGuest(pending.identity,pending.name)}/></View><View style={{flex:1}}><Btn title="REJECT" color="#555568" onPress={rejectRequest}/></View></View></View>}
    {!isHost&&incomingInvite&&<View style={{margin:10,padding:12,backgroundColor:"#302033",borderRadius:13,gap:9}}><Text style={{color:"#fff",fontWeight:"900"}}>{incomingInvite.name} ne aapko Live par invite kiya hai.</Text><View style={{flexDirection:"row",gap:9}}><View style={{flex:1}}><Btn title="ACCEPT INVITE" onPress={acceptInvite}/></View><View style={{flex:1}}><Btn title="REJECT" color="#555568" onPress={rejectInvite}/></View></View></View>}
    <View style={{flex:1,padding:8,gap:8}}>
      {isHost? <>{tile(localVideo,displayName||"Host",frontFacing)}{guestIdentity?tile(remoteVideos.find(x=>x.participant?.identity===guestIdentity),guestName||"Guest"): <View style={{flex:1,borderWidth:1,borderColor:"#35354a",borderStyle:"dashed",borderRadius:14,alignItems:"center",justifyContent:"center"}}><Text style={{color:MUTED}}>Guest yahan nazar aayega</Text></View>}</>
      : guestMode?<>{tile(hostRemote,active.ownerName||"Host")}{tile(localVideo,displayName||"You",frontFacing)}</>:tile(hostRemote,active.ownerName||"Host")}
    </View>
    {!!inviteNotice&&<Text style={{color:GOLD,textAlign:"center",paddingHorizontal:12,paddingBottom:6}}>{inviteNotice}</Text>}
    <View style={{padding:12,backgroundColor:BG,gap:10}}>
      <Text style={{color:"#fff",fontWeight:"800"}}>{displayName||active.ownerName||"Gen Video Live"}</Text>
      {isHost&&<View style={{backgroundColor:CARD,borderRadius:13,padding:10,gap:8}}>
        <Text style={{color:"#fff",fontWeight:"900"}}>⚔️ LIVE MATCH</Text>
        <Text style={{color:MUTED,fontSize:12}}>Match shuru karne se pehle format select karein.</Text>
        <View style={{flexDirection:"row",gap:8}}>
          <View style={{flex:1}}><Btn title={matchMode==="1v1"?"✓ 1 vs 1":"1 vs 1"} color={matchMode==="1v1"?GOLD:"#39394d"} onPress={()=>configureMatch("1v1")} disabled={matchBusy}/></View>
          <View style={{flex:1}}><Btn title={matchMode==="2v2"?"✓ 2 vs 2":"2 vs 2"} color={matchMode==="2v2"?GOLD:"#39394d"} onPress={()=>configureMatch("2v2")} disabled={matchBusy}/></View>
        </View>
        {!!matchNotice&&<Text style={{color:GOLD,fontSize:12}}>{matchNotice}</Text>}
        {!!matchMode&&<Text style={{color:"#fff",fontSize:12,fontWeight:"800"}}>Selected: {matchMode==="1v1"?"1 creator vs 1 creator":"2 creators vs 2 creators"}</Text>}
      </View>}
      {isHost?<><View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Btn title={micOn?"MIC ON":"MIC OFF"} color="#39394d" onPress={mic} disabled={busy}/></View><View style={{flex:1}}><Btn title={cameraOn?"CAMERA ON":"CAMERA OFF"} color="#39394d" onPress={cam} disabled={busy}/></View><View style={{flex:1}}><Btn title="END LIVE" color="#b91c3c" onPress={onEnd}/></View></View>
        {guestIdentity?<View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Btn title={guestMicMuted?"UNMUTE GUEST":"MUTE GUEST"} color="#555568" onPress={toggleGuestMute} disabled={busy}/></View><View style={{flex:1}}><Btn title="REMOVE GUEST" color="#b91c3c" onPress={removeGuest} disabled={busy}/></View></View>:null}
        {room.remoteParticipants.size>0&&!guestIdentity?<View style={{backgroundColor:CARD,borderRadius:12,padding:10,gap:8}}><Text style={{color:"#fff",fontWeight:"900"}}>Invite a viewer</Text>{Array.from(room.remoteParticipants.values()).filter(p=>p.identity!==guestIdentity).map(p=><View key={p.identity} style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}><Text style={{color:"#fff",flex:1}}>{p.name||"Viewer"}</Text><TouchableOpacity onPress={()=>inviteViewer(p.identity,p.name)} style={{backgroundColor:PINK,padding:9,borderRadius:9}}><Text style={{color:"#fff",fontWeight:"900"}}>INVITE</Text></TouchableOpacity></View>)}</View>:null}
      </>:guestMode?<View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Btn title={micOn?"MIC ON":"MIC OFF"} color="#39394d" onPress={mic} disabled={busy}/></View><View style={{flex:1}}><Btn title={cameraOn?"CAMERA ON":"CAMERA OFF"} color="#39394d" onPress={cam} disabled={busy}/></View><View style={{flex:1}}><Btn title="LEAVE GUEST" color="#b91c3c" onPress={leaveGuest}/></View></View>
      :<><Btn title={sentJoinRef.current?"REQUEST SENT":"JOIN AS GUEST"} onPress={requestJoin} disabled={sentJoinRef.current}/><Btn title="LEAVE LIVE" color="#44445a" onPress={onLeave}/></>}
      {canPublish&&<TouchableOpacity onPress={flipCamera} disabled={busy||!cameraOn} style={{alignSelf:"center",padding:7}}><Text style={{color:GOLD,fontWeight:"900"}}>↻ SWITCH CAMERA</Text></TouchableOpacity>}
    </View>
  </View>;
}

export default function LiveScreen({user,username,profileImage,onBack,allowStart=true,embedded=false,autoStart=false}) {
  const [sessions,setSessions]=useState([]),[loading,setLoading]=useState(false),[joining,setJoining]=useState(false),[role,setRole]=useState(null),[active,setActive]=useState(null),[connected,setConnected]=useState(false),[refreshing,setRefreshing]=useState(false),[startError,setStartError]=useState("");
  const autoStartedRef=useRef(false);
  const errorText=(value,fallback)=>{if(typeof value==="string"&&value.trim())return value;if(value&&typeof value==="object")return String(value.message||value.error_description||value.error||value.details||value.code||fallback);return fallback;};
  const headers=useMemo(()=>({Authorization:"Bearer "+(user?.token||""),"Content-Type":"application/json"}),[user?.token]);
  const loadSessions=useCallback(async()=>{if(!user?.token)return;setRefreshing(true);try{const r=await fetch(API+"/api/live/list",{headers});const d=await r.json();if(!r.ok)throw new Error(d.error||"Live list nahi hui.");setSessions((d.sessions||[]).filter(x=>x.ownerId!==user.id));}catch(e){Alert.alert("Live",e.message||"Live list nahi hui.");}finally{setRefreshing(false);}},[headers,user?.token,user?.id]);
  useEffect(()=>{if(embedded)return;loadSessions();const timer=setInterval(loadSessions,10000);return()=>clearInterval(timer);},[loadSessions,embedded]);
  const token=async(nextRole,roomName)=>{const r=await fetch(API+"/api/live/token",{method:"POST",headers,body:JSON.stringify({role:nextRole,roomName,displayName:username||"User",ownerName:username||"Creator",profileImage:profileImage||""})});const d=await r.json();if(!r.ok)throw new Error(errorText(d.error||d.message,"Live token nahi mila."));return d;};
  const start=async()=>{if(!user?.token||!user?.id){const message="Live ke liye login karein.";setStartError(message);if(!embedded)Alert.alert("Login required",message);return;}setLoading(true);setStartError("");try{const id=String(user.id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,18)||"creator";const d=await token("host","gvl_"+id+"_"+Date.now());if(!d?.serverUrl||!d?.token)throw new Error(errorText(d?.error||d?.message,"Live server se valid connection details nahi mile."));setRole("host");setActive({...d,ownerName:username||"Creator"});setConnected(false);}catch(e){const message=errorText(e?.message||e,"Live start nahi hui.");setStartError(message);if(!embedded)Alert.alert("Go Live",message);}finally{setLoading(false);}};
  useEffect(()=>{if(embedded&&autoStart&&!autoStartedRef.current){autoStartedRef.current=true;start();}},[embedded,autoStart]);
  const join=async(item)=>{setJoining(true);try{const d=await token("viewer",item.roomName);setRole("viewer");setActive({...d,ownerName:item.ownerName||"Creator"});setConnected(false);}catch(e){Alert.alert("Join Live",e.message||"Live join nahi hui.");loadSessions();}finally{setJoining(false);}};
  const end=async()=>{if(!active?.roomName)return;try{const r=await fetch(API+"/api/live/end",{method:"POST",headers,body:JSON.stringify({roomName:active.roomName})});const d=await r.json();if(!r.ok)throw new Error(errorText(d.error||d.message,"Live end nahi hui."));setActive(null);setRole(null);setConnected(false);if(embedded){onBack?.();return;}loadSessions();}catch(e){Alert.alert("End Live",errorText(e?.message||e,"Live end nahi hui."));}};
  const leave=()=>{setActive(null);setRole(null);setConnected(false);loadSessions();};
  if(active)return <View style={{flex:1,backgroundColor:BG}}><LiveKitRoom serverUrl={active.serverUrl} token={active.token} connect audio={role==="host"} video={role==="host"} options={{adaptiveStream:true,dynacast:true}} onConnected={()=>setConnected(true)} onDisconnected={()=>{setConnected(false);if(role==="viewer"){setActive(null);setRole(null);}}}><RoomContent role={role} displayName={username||"User"} active={active} headers={headers} onEnd={end} onLeave={leave}/></LiveKitRoom>{!connected&&<View pointerEvents="none" style={{position:"absolute",top:60,left:0,right:0,alignItems:"center"}}><Text style={{color:"#fff",backgroundColor:"#000b",padding:8,borderRadius:9}}>Connecting to Live Engine...</Text></View>}</View>;
  if(embedded)return <View style={{flex:1,backgroundColor:"#000",alignItems:"center",justifyContent:"center",padding:24}}>{loading?<><ActivityIndicator color={PINK} size="large"/><Text style={{color:"#fff",fontWeight:"900",marginTop:14}}>LIVE CONNECT HO RAHI HAI...</Text><Text style={{color:MUTED,marginTop:6}}>Camera aur microphone start ho rahe hain.</Text></>:<><Text style={{color:"#fff",fontSize:18,fontWeight:"900",textAlign:"center"}}>LIVE START NAHI HO SAKI</Text><Text style={{color:"#ffb4c0",textAlign:"center",marginTop:12}}>{startError||"Connection dobara try karein."}</Text><View style={{width:"100%",marginTop:22}}><Btn title="RETRY GO LIVE" onPress={start}/></View><TouchableOpacity onPress={onBack} style={{padding:16}}><Text style={{color:"#fff",fontWeight:"800"}}>BACK TO CAMERA</Text></TouchableOpacity></>}</View>;
  return <View style={{flex:1,backgroundColor:BG,paddingTop:12}}>
    <View style={{paddingHorizontal:16,paddingBottom:14,flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}><TouchableOpacity onPress={onBack}><Text style={{color:"#fff",fontSize:28}}>‹</Text></TouchableOpacity><Text style={{color:"#fff",fontSize:19,fontWeight:"900"}}>LIVE CREATORS</Text><TouchableOpacity onPress={loadSessions}><Text style={{color:GOLD,fontWeight:"800"}}>Refresh</Text></TouchableOpacity></View>
    <ScrollView contentContainerStyle={{padding:16,gap:16}}>
      {allowStart&&<View style={{backgroundColor:CARD,borderRadius:18,padding:18,gap:12}}><Text style={{color:"#fff",fontSize:20,fontWeight:"900"}}>Start your Live</Text><Text style={{color:MUTED,lineHeight:20}}>Apne camera aur microphone se live broadcast shuru karein.</Text><View style={{backgroundColor:"#382033",borderRadius:12,padding:12}}><Text style={{color:"#fff",fontWeight:"800",textAlign:"center"}}>📷 Device Camera</Text></View><View style={{opacity:0.5,backgroundColor:"#29293b",borderRadius:12,padding:10}}><Text style={{color:MUTED,textAlign:"center",fontWeight:"800"}}>🎮 Mobile Gaming — Coming soon</Text></View><Btn title={loading?"CONNECTING...":"🔴 GO LIVE"} onPress={start} disabled={loading}/>{loading&&<ActivityIndicator color={PINK}/>}</View>}
      <View style={{gap:12}}><Text style={{color:"#fff",fontSize:18,fontWeight:"900"}}>Live Now</Text>{refreshing&&<ActivityIndicator color={PINK}/>}{!sessions.length&&!refreshing&&<View style={{backgroundColor:CARD,padding:18,borderRadius:15}}><Text style={{color:MUTED,textAlign:"center"}}>Abhi koi creator live nahi hai.</Text></View>}{sessions.map(item=><View key={item.roomName} style={{backgroundColor:CARD,borderRadius:14,padding:12,flexDirection:"row",alignItems:"center",gap:12}}>{item.profileImage?<Image source={{uri:item.profileImage}} style={{width:48,height:48,borderRadius:24}}/>:<View style={{width:48,height:48,borderRadius:24,backgroundColor:"#39394d",alignItems:"center",justifyContent:"center"}}><Text>👤</Text></View>}<View style={{flex:1}}><Text style={{color:"#fff",fontWeight:"900"}}>{item.ownerName||"Creator"}</Text><Text style={{color:PINK,fontSize:11,fontWeight:"900"}}>● LIVE</Text></View><TouchableOpacity onPress={()=>join(item)} disabled={joining} style={{backgroundColor:PINK,paddingVertical:10,paddingHorizontal:15,borderRadius:11}}><Text style={{color:"#fff",fontWeight:"900"}}>{joining?"...":"JOIN"}</Text></TouchableOpacity></View>)}</View>
    </ScrollView>
  </View>;
}
