import React, { useReducer, useState, useCallback, useEffect, useRef } from "react";
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, Alert, Dimensions, Modal, ScrollView } from "react-native";
import { Video, Audio, ResizeMode } from "expo-av";
import * as ImagePicker from "expo-image-picker";
import { createInitialEditorState, editorReducer } from "../state/editorReducer";
import { EDITOR_TOOLS } from "../config/toolRegistry";
import InlineToolRail from "../components/InlineToolRail";
import TimelineTrack from "../components/TimelineTrack";
import { splitClip, trimClip, duplicateClip } from "../features/cut/cutEngine";
import { pickAudioGalleryTracks } from "../features/audio/audioPicker";
import { createAudioTrack, updateAudioTrack } from "../features/audio/audioEngine";
import { trimAudioTrack, splitAudioTrackAt, setAudioFade, getAudioTimelineRange, getAudioGainAt } from "../features/audio/audioTimeline";
import { EXPORT_ENGINE_READY, exportTimeline } from "../export/exportAdapter";

const { height: SCREEN_HEIGHT, width: SCREEN_WIDTH } = Dimensions.get("window");
const uid = prefix => prefix + "_" + Date.now() + "_" + Math.floor(Math.random()*10000);
const EFFECT_LABELS = {grayscale:"Grayscale",sepia:"Sepia",vignette:"Vignette",invert:"Invert",brightness:"Brightness",contrast:"Contrast",saturation:"Saturation",warm:"Warm",cool:"Cool"};
const ANIMATION_LABELS = {fadeIn:"Fade In",fadeOut:"Fade Out",zoomIn:"Zoom In",zoomOut:"Zoom Out",slideLeft:"Slide Left",slideRight:"Slide Right",bounce:"Bounce",shake:"Shake",rotate:"Rotate",pulse:"Pulse"};
const ADJUST_LABELS = {brightness:"Brightness",contrast:"Contrast",saturation:"Saturation",sharpness:"Sharpness",temperature:"Temperature",tint:"Tint",highlights:"Highlights",shadows:"Shadows"};
const formatTime = ms => {
  const seconds = Math.floor(Math.max(0,ms)/1000);
  return String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");
};

function AdjustmentSlider({ value=0, onChange }) {
  const [width,setWidth] = useState(1);
  const update = event => { const x=Math.max(0,Math.min(width,event.nativeEvent.locationX)); onChange(Math.round((x/Math.max(1,width))*200-100)); };
  return <View onLayout={event=>setWidth(event.nativeEvent.layout.width)} onTouchStart={update} onTouchMove={update} style={styles.sliderTouch}><View style={styles.sliderTrack}><View style={[styles.sliderFill,{width:Math.max(0,Math.min(100,(Number(value)+100)/2))+"%"}]}/><View style={[styles.sliderThumb,{left:Math.max(0,Math.min(100,(Number(value)+100)/2))+"%"}]}/></View></View>;
}

export default function EditorEngineScreen({ onClose, onComplete, initialVideo = null, onPickAudio, selectedLibrarySong = null }) {
  const [state, dispatch] = useReducer(editorReducer, undefined, createInitialEditorState);
  const [playing, setPlaying] = useState(false);
  const videoPlayer = useRef(null);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [settingsTab, setSettingsTab] = useState("legacy");
  const [adjustMode, setAdjustMode] = useState("smart");
  const [selectedAdjustment, setSelectedAdjustment] = useState("brightness");
  const [exportResolution, setExportResolution] = useState("1080p");
  const [deviceAudioVisible, setDeviceAudioVisible] = useState(false);
  const [playbackPosition, setPlaybackPosition] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [audioTrimStart, setAudioTrimStart] = useState(0);
  const [audioTrimEnd, setAudioTrimEnd] = useState(0);
  const [pixelsPerSecond, setPixelsPerSecond] = useState(48);
  const timelineScrollRef = useRef(null);
  const timelineViewportWidth = Math.max(1, Dimensions.get("window").width - 14);
  const timelineCenterPadding = 0;
  const lastLibrarySongId = useRef(null);
  const videoMoveAccum = useRef({});
  const audioSounds = useRef(new Map());
  const activeAudioIds = useRef(new Set());
  useEffect(() => () => {
    const sounds = Array.from(audioSounds.current.values());
    audioSounds.current.clear();
    activeAudioIds.current.clear();
    sounds.forEach(sound => sound.unloadAsync().catch(() => {}));
  }, []);

  const addVideos = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert("Permission", "Gallery permission allow karein.");
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"], allowsMultipleSelection: true, selectionLimit: 0, quality: 1
    });
    if (result.canceled || !result.assets?.length) return;
    const clips = result.assets.map((asset,index) => ({
      id:uid("clip"), uri:asset.uri, name:asset.fileName || "Video "+(index+1),
      durationMs:asset.duration || 0, originalDurationMs:asset.duration || 0, sourceStartMs:0, speed:1, width:asset.width, height:asset.height
    }));
    dispatch({ type:"ADD_CLIPS", clips });
  }, []);

  const addAudioFromGallery = useCallback(async () => {
    try {
      const tracks = await pickAudioGalleryTracks();
      if (tracks.length) dispatch({ type:"ADD_AUDIO_TRACKS", tracks });
    } catch (error) {
      Alert.alert("Audio Gallery", error.message || "Audio ya video file import nahi ho saki.");
    }
  }, []);

  useEffect(() => {
    if (initialVideo?.uri && state.clips.length === 0) {
      dispatch({ type:"ADD_CLIPS", clips:[{ id:uid("initial"), uri:initialVideo.uri, name:initialVideo.name || "Video", durationMs:initialVideo.duration || 0, originalDurationMs:initialVideo.duration || 0, sourceStartMs:0, speed:1 }] });
    }
  }, [initialVideo, state.clips.length]);

  useEffect(() => {
    if (!selectedLibrarySong?.audioUrl || !selectedLibrarySong?.id || lastLibrarySongId.current === selectedLibrarySong.id) return;
    lastLibrarySongId.current = selectedLibrarySong.id;
    const rawDuration = Number(selectedLibrarySong.duration || selectedLibrarySong.durationMs || 0);
    const durationMs = selectedLibrarySong.durationMs ? rawDuration : (rawDuration > 0 && rawDuration < 10000 ? rawDuration * 1000 : rawDuration);
    const track = createAudioTrack({
      id: "library_" + selectedLibrarySong.id + "_" + Date.now(),
      uri: selectedLibrarySong.audioUrl,
      name: selectedLibrarySong.title || "Audio Library Song",
      durationMs,
      startAtMs: 0
    });
    dispatch({ type:"ADD_AUDIO_TRACKS", tracks:[track] });
    dispatch({ type:"SET_TOOL", tool:"audio", firstSubTool:"volume" });
  }, [selectedLibrarySong]);

  const activeClip = state.clips.find(clip => clip.id === state.selectedClipId) || state.clips[0] || null;
  const previewClip = state.clips.find(clip => state.playheadMs >= clip.timelineStartMs && state.playheadMs < clip.timelineEndMs) || (state.playheadMs >= state.durationMs ? state.clips[state.clips.length - 1] : state.clips[0]) || null;
  const activeAudio = state.audioTracks.find(track => track.id === state.selectedAudioId) || state.audioTracks[0] || null;
  const activeTool = EDITOR_TOOLS.find(tool => tool.id === state.activeTool) || EDITOR_TOOLS[0];
  const timelineDurationMs = Math.max(state.durationMs, ...state.audioTracks.map(track => (Number(track.startAtMs) || 0) + Math.max(0, Number(track.trimEndMs ?? track.durationMs ?? 0) - Number(track.trimStartMs || 0))));
  const timelineTrackWidth = timelineCenterPadding + timelineDurationMs / 1000 * pixelsPerSecond + Math.max(0,timelineViewportWidth-76);
  const updatePlayheadFromScroll = event => {
    const offset = Math.max(0, Number(event?.nativeEvent?.contentOffset?.x) || 0);
    const timeMs = Math.min(timelineDurationMs, Math.round(offset / Math.max(1, pixelsPerSecond) * 1000));
    setPlaybackPosition(timeMs);
    dispatch({ type:"SET_PLAYHEAD", timeMs });
  };
  useEffect(() => {
    if (playing) {
      const x = Math.max(0, Math.min(timelineDurationMs / 1000 * pixelsPerSecond, playbackPosition / 1000 * pixelsPerSecond));
      timelineScrollRef.current?.scrollTo({ x, y:0, animated:false });
    }
  }, [playing, playbackPosition, pixelsPerSecond, timelineDurationMs]);
  // Load one native audio player for each imported timeline track.
  useEffect(() => {
    let cancelled = false;
    const created = [];
    const loadTracks = async () => {
      const entries = await Promise.all(state.audioTracks.map(async track => {
        if (!track.uri) return null;
        try {
          const result = await Audio.Sound.createAsync({ uri: track.uri }, { shouldPlay: false, volume: 0, progressUpdateIntervalMillis: 100 });
          created.push(result.sound);
          return [track.id, result.sound];
        } catch (error) {
          console.warn("Audio track load failed:", track.name, error?.message);
          return null;
        }
      }));
      if (cancelled) {
        await Promise.all(created.map(sound => sound.unloadAsync().catch(() => {})));
        return;
      }
      const previous = Array.from(audioSounds.current.values());
      audioSounds.current = new Map(entries.filter(Boolean));
      activeAudioIds.current.clear();
      await Promise.all(previous.map(sound => sound.unloadAsync().catch(() => {})));
      syncAudioAt(playbackPosition, playing);
    };
    loadTracks();
    return () => { cancelled = true; };
  }, [state.audioTracks]);

  const syncAudioAt = useCallback(async (timelineMs, shouldPlay) => {
    for (const track of state.audioTracks) {
      const sound = audioSounds.current.get(track.id);
      if (!sound) continue;
      const range = getAudioTimelineRange(track);
      const inRange = timelineMs >= range.startMs && timelineMs < range.endMs;
      const wasActive = activeAudioIds.current.has(track.id);
      if (!shouldPlay || !inRange) {
        if (wasActive) {
          await sound.pauseAsync().catch(() => {});
          activeAudioIds.current.delete(track.id);
        }
        if (!shouldPlay && inRange) {
          const sourceMs = (track.trimStartMs || 0) + Math.max(0, timelineMs - range.startMs);
          await sound.setPositionAsync(sourceMs).catch(() => {});
        }
        continue;
      }
      const sourceMs = (track.trimStartMs || 0) + Math.max(0, timelineMs - range.startMs);
      await sound.setVolumeAsync(getAudioGainAt(track, sourceMs)).catch(() => {});
      if (!wasActive) {
        await sound.setPositionAsync(sourceMs).catch(() => {});
        await sound.playAsync().catch(() => {});
        activeAudioIds.current.add(track.id);
      }
    }
  }, [state.audioTracks]);

  useEffect(() => { syncAudioAt(playbackPosition, playing); }, [playing, playbackPosition, syncAudioAt]);


  const handleTool = tool => {
    dispatch({ type:"SET_TOOL", tool:tool.id, firstSubTool:tool.actions[0]?.id });
    if (tool.id === "adjust") { setSettingsTab("adjust"); setSelectedAdjustment("brightness"); setSettingsVisible(true); }
    else if (tool.id === "filters") { setSettingsTab("filters"); setSettingsVisible(true); }
    else { setSettingsTab("legacy"); setSettingsVisible(false); }
  };

  const handleSubTool = async action => {
    setSettingsTab("legacy");
    dispatch({ type:"SET_SUB_TOOL", subTool:action.id });
    const clip = state.clips.find(c => c.id === state.selectedClipId) || state.clips[0];
    const audio = state.audioTracks.find(a => a.id === state.selectedAudioId) || state.audioTracks[0];
    try {
      if (action.id.startsWith("effect_")) { if (!clip) return Alert.alert("Effects","Pehle video clip select karein."); const id=action.id.slice(7); dispatch({type:"UPDATE_CLIP",id:clip.id,patch:{videoEffect:{id,intensity:100}}}); setSettingsVisible(true); return; }
      if (action.id.startsWith("anim_")) { if (!clip) return Alert.alert("Animation","Pehle video clip select karein."); const id=action.id.slice(5); dispatch({type:"UPDATE_CLIP",id:clip.id,patch:{videoAnimation:id==="none"?null:{id,durationMs:1000}}}); setSettingsVisible(true); return; }
      if (["brightness","contrast","saturation","sharpness","temperature","tint","highlights","shadows"].includes(action.id)) { if (!clip) return Alert.alert("Adjust","Pehle video clip select karein."); setSettingsTab("adjust"); setAdjustMode("customize"); setSelectedAdjustment(action.id); setSettingsVisible(true); return; }
      if (action.id === "filterList" || action.id === "filterStrength") { if (!clip) return Alert.alert("Filters","Pehle video clip select karein."); setSettingsTab("filters"); setSettingsVisible(true); return; }
      if (action.id === "addAudio") { setDeviceAudioVisible(true); return; }
      if (action.id === "split" && state.activeTool === "audio") {
        if (!audio) return Alert.alert("Audio Split", "Pehle audio track select karein.");
        const range = getAudioTimelineRange(audio);
        if (playbackPosition <= range.startMs || playbackPosition >= range.endMs) return Alert.alert("Audio Split", "Playhead ko selected audio track ke andar rakhein, phir Split dabayein.");
        const sourceSplitMs = (audio.trimStartMs || 0) + (playbackPosition - range.startMs);
        const pieces = splitAudioTrackAt(audio, sourceSplitMs, uid("audio"));
        dispatch({ type:"REPLACE_AUDIO_WITH_SPLIT", id:audio.id, tracks:pieces });
        dispatch({ type:"SELECT_AUDIO", id:pieces[1].id });
        dispatch({ type:"SET_SUB_TOOL", subTool:"audioTrim" });
        setAudioTrimStart(pieces[1].trimStartMs);
        setAudioTrimEnd(pieces[1].trimEndMs);
        setSettingsVisible(true);
        return;
      }
      if (action.id === "split") {
        if (!clip) return Alert.alert("Cut", "Pehle video select karein.");
        const localPosition = playbackPosition - (clip.timelineStartMs || 0);
        if (localPosition <= 0 || localPosition >= clip.durationMs) return Alert.alert("Cut", "Playhead ko selected video ke andar rakhein.");
        const pieces = splitClip(clip, localPosition);
        dispatch({ type:"REPLACE_CLIP_WITH_SPLIT", id:clip.id, clips:pieces });
        return;
      }
      if (action.id === "delete") {
        if (!clip) return Alert.alert("Cut", "Pehle video select karein.");
        dispatch({ type:"REMOVE_CLIP", id:clip.id }); return;
      }
      if (action.id === "duplicate") {
        if (!clip) return Alert.alert("Cut", "Pehle video select karein.");
        dispatch({ type:"ADD_CLIPS", clips:[duplicateClip(clip,uid("copy"))] }); return;
      }
      if (action.id === "trim") {
        if (!clip) return Alert.alert("Cut", "Pehle video select karein.");
        setTrimStart(0); setTrimEnd(clip.durationMs); setSettingsVisible(true); return;
      }
      if (state.activeTool === "audio" && ["volume","fade","sync","audioTrim"].includes(action.id)) {
        if (!audio) return Alert.alert("Audio", "Pehle audio track add karein.");
        dispatch({ type:"SELECT_AUDIO", id:audio.id });
        setAudioTrimStart(audio.trimStartMs || 0);
        setAudioTrimEnd(audio.trimEndMs || audio.durationMs || 0);
        setSettingsVisible(true); return;
      }
      if (action.id === "volume" && clip) { setSettingsVisible(true); return; }
      if (action.id === "volume" || action.id === "fade" || action.id === "sync" || action.id === "audioTrim") {
        if (!audio) return Alert.alert("Audio", "Pehle audio track add karein.");
        setAudioTrimStart(audio.trimStartMs || 0);
        setAudioTrimEnd(audio.trimEndMs || audio.durationMs || 0);
        setSettingsVisible(true); return;
      }
      if (action.id === "removeAudio") {
        if (audio) dispatch({ type:"REMOVE_AUDIO", id:audio.id });
        return;
      }
      setSettingsVisible(true);
    } catch (error) {
      Alert.alert("Editor", error.message || "Yeh action abhi complete nahi ho saka.");
    }
  };

  const updateClipSetting = (key, value) => { if (activeClip) dispatch({type:"UPDATE_CLIP",id:activeClip.id,patch:{[key]:value}}); };
  const changeClipAdjustment = (key, delta) => { if (!activeClip) return; const current=Number(activeClip.colorAdjustments?.[key]??0); updateClipSetting("colorAdjustments",{...(activeClip.colorAdjustments||{}),[key]:Math.max(-100,Math.min(100,current+delta))}); };

  const updateVideoTrim = (nextStart, nextEnd) => {
    if (!activeClip) return;
    try {
      const trimmed = trimClip(activeClip, nextStart, nextEnd);
      dispatch({ type:"UPDATE_CLIP", id:activeClip.id, patch:trimmed });
    } catch (error) { Alert.alert("Trim", error.message); }
  };

  const changeVideoVolume = amount => {
    if (!activeClip) return;
    dispatch({ type:"UPDATE_CLIP", id:activeClip.id, patch:{ volume:Math.max(0,Math.min(1,Number(activeClip.volume ?? 1)+amount)) } });
  };

  const togglePlayback = async () => {
    if (playing) { setPlaying(false); return; }
    if (state.durationMs > 0 && playbackPosition >= state.durationMs - 80) {
      const first = state.clips[0];
      const startAt = first?.timelineStartMs || 0;
      setPlaybackPosition(startAt);
      dispatch({ type:"SET_PLAYHEAD", timeMs:startAt });
      if (first?.id) dispatch({ type:"SELECT_CLIP", id:first.id });
      await videoPlayer.current?.setPositionAsync(first?.sourceStartMs || 0).catch(() => {});
      await syncAudioAt(startAt, true);
    }
    setPlaying(true);
  };

  const changeAudioVolume = amount => {
    if (!activeAudio) return;
    const next = updateAudioTrack(activeAudio, { volume:Math.max(0,Math.min(1,(activeAudio.volume ?? 1)+amount)) });
    dispatch({ type:"UPDATE_AUDIO", id:activeAudio.id, patch:next });
  };

  const changeAudioOffset = amount => {
    if (!activeAudio) return;
    const next = updateAudioTrack(activeAudio, { startAtMs:Math.max(0,(activeAudio.startAtMs || 0)+amount) });
    dispatch({ type:"UPDATE_AUDIO", id:activeAudio.id, patch:next });
  };

  const updateAudioTrim = (nextStart, nextEnd) => {
    if (!activeAudio) return;
    try {
      const patch = trimAudioTrack(activeAudio, nextStart, nextEnd);
      dispatch({ type:"UPDATE_AUDIO", id:activeAudio.id, patch });
    } catch (error) { Alert.alert("Audio Trim", error.message); }
  };

  const applyAudioFade = (key, delta) => {
    if (!activeAudio) return;
    try {
      const fadeIn = Math.max(0, (activeAudio.fadeInMs || 0) + (key === "in" ? delta : 0));
      const fadeOut = Math.max(0, (activeAudio.fadeOutMs || 0) + (key === "out" ? delta : 0));
      const patch = setAudioFade(activeAudio, fadeIn, fadeOut);
      dispatch({ type:"UPDATE_AUDIO", id:activeAudio.id, patch });
    } catch (error) { Alert.alert("Audio Fade", error.message); }
  };

  const handleExport = async () => {
    try {
      if (!EXPORT_ENGINE_READY) throw new Error("Real MP4 rendering engine abhi connect nahi hua. Export ko fake nahi dikhaya jayega.");
      const output = await exportTimeline(state, { resolution:exportResolution });
      onComplete?.(output);
    } catch (error) { Alert.alert("Export unavailable", error.message); }
  };

  return (
    <View collapsable={false} style={styles.root}>
      <StatusBar hidden={false} backgroundColor="#10101a" barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.headerButton}><Text style={styles.headerText}>‹</Text></TouchableOpacity>
        <Text style={styles.heading}>VIDEO EDITOR</Text>
        <TouchableOpacity onPress={handleExport} style={styles.exportButton}><Text style={styles.exportText}>Export</Text></TouchableOpacity>
      </View>

      <View style={styles.previewArea}>
        {previewClip?.uri ? (
          <Video ref={videoPlayer} key={previewClip.id} source={{ uri:previewClip.uri }} volume={Math.max(0,Math.min(1,Number(previewClip.volume ?? 1)))} style={styles.preview} resizeMode={ResizeMode.CONTAIN}
            onLoad={status => { const actualDuration = Number(status?.durationMillis || 0); if (actualDuration > 0) { const supplied = Number(previewClip.durationMs || 0); const normalized = supplied > 0 && supplied < actualDuration / 100 ? supplied * 1000 : supplied; const correctedDuration = normalized > 0 ? Math.min(actualDuration, normalized) : actualDuration; const shouldAdoptActualDuration = !previewClip.isTrimmed && Number(previewClip.sourceStartMs || 0) === 0; const finalDuration = shouldAdoptActualDuration ? actualDuration : correctedDuration; if (Number(previewClip.originalDurationMs || 0) !== actualDuration || Number(previewClip.durationMs || 0) !== finalDuration) dispatch({ type:"UPDATE_CLIP", id:previewClip.id, patch:{ originalDurationMs:actualDuration, durationMs:finalDuration } }); } }}
            initialStatus={{ positionMillis:previewClip.sourceStartMs || 0 }}
            shouldPlay={playing} isLooping={false} useNativeControls={false}
            onPlaybackStatusUpdate={status => {
              if (status.isLoaded && typeof status.positionMillis === "number") {
                const localMs = Math.max(0, status.positionMillis - (previewClip.sourceStartMs || 0));
                const globalMs = Math.min(state.durationMs, (previewClip.timelineStartMs || 0) + localMs);
                setPlaybackPosition(globalMs);
                dispatch({ type:"SET_PLAYHEAD", timeMs:globalMs });
                syncAudioAt(globalMs, playing);
                const sourceEndMs = (previewClip.sourceStartMs || 0) + (previewClip.durationMs || 0);
                if (status.didJustFinish || (sourceEndMs > 0 && status.positionMillis >= sourceEndMs)) {
                  const next = state.clips.find(clip => clip.timelineStartMs === previewClip.timelineEndMs);
                  if (next) {
                    dispatch({ type:"SELECT_CLIP", id:next.id });
                    dispatch({ type:"SET_PLAYHEAD", timeMs:next.timelineStartMs });
                    setPlaybackPosition(next.timelineStartMs);
                  } else {
                    setPlaying(false);
                    syncAudioAt(state.durationMs, false);
                    dispatch({ type:"SET_PLAYHEAD", timeMs:state.durationMs });
                  }
                }
              }
            }} />
        ) : (
          <TouchableOpacity style={styles.emptyPreview} onPress={addVideos}>
            <Text style={styles.plus}>＋</Text><Text style={styles.emptyText}>Gallery se multiple videos select karein</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.transport}>
        <TouchableOpacity onPress={togglePlayback}><Text style={styles.transportText}>{playing ? "Ⅱ" : "▶"}</Text></TouchableOpacity>
        <Text style={styles.time}>{formatTime(playbackPosition)} / {formatTime(state.durationMs)}</Text>
        <TouchableOpacity onPress={addVideos}><Text style={styles.addVideo}>＋ Video</Text></TouchableOpacity>
      </View>

      <View style={styles.timeline}>
        <ScrollView
          removeClippedSubviews={false}
          ref={timelineScrollRef}
          horizontal
          scrollEnabled
          directionalLockEnabled
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          onScroll={updatePlayheadFromScroll}
          scrollEventThrottle={16}
          onMomentumScrollEnd={async event => {
            updatePlayheadFromScroll(event);
            const timeMs = Math.min(timelineDurationMs, Math.max(0, Math.round((Number(event?.nativeEvent?.contentOffset?.x)||0) / Math.max(1,pixelsPerSecond) * 1000)));
            setPlaying(false);
            const target = state.clips.find(item => timeMs >= (item.timelineStartMs||0) && timeMs < (item.timelineEndMs||0));
            if (target) {
              dispatch({type:"SELECT_CLIP",id:target.id});
              await videoPlayer.current?.setPositionAsync(Math.max(0,(target.sourceStartMs||0)+(timeMs-(target.timelineStartMs||0)))).catch(()=>{});
            }
            await syncAudioAt(timeMs,false);
          }}
          contentContainerStyle={{width:76+timelineTrackWidth,flexGrow:0}}
        >
          <View style={{width:76+timelineTrackWidth,flexGrow:0}}>
            <View style={[styles.ruler,{width:76+timelineTrackWidth}]}>
              {Array.from({length:Math.max(5,Math.ceil(timelineDurationMs/5000)+1)},(_,i)=>(
                <Text key={i} style={[styles.rulerText,{position:"absolute",left:76+timelineCenterPadding+i*5*pixelsPerSecond}]}>{formatTime(i*5000)}</Text>
              ))}
            </View>
            <TimelineTrack title="VIDEO" items={state.clips} tint="#5b477b" selectedId={activeClip?.id} pixelsPerSecond={pixelsPerSecond} contentWidth={timelineTrackWidth}
              onResize={(clip,side,dx)=>{const delta=dx/pixelsPerSecond*1000;if(side==="left"){const maxStart=Math.max(0,(clip.originalDurationMs||clip.durationMs)-500);const oldStart=clip.sourceStartMs||0;const start=Math.max(0,Math.min(maxStart,oldStart+delta));const used=start-oldStart;dispatch({type:"UPDATE_CLIP",id:clip.id,patch:{sourceStartMs:start,durationMs:Math.max(500,Math.min((clip.originalDurationMs||clip.durationMs)-start,clip.durationMs-used)),isTrimmed:true}});}else{dispatch({type:"UPDATE_CLIP",id:clip.id,patch:{durationMs:Math.max(500,Math.min((clip.originalDurationMs||clip.durationMs)-(clip.sourceStartMs||0),clip.durationMs+delta)),isTrimmed:true}});}}}
              onMove={(clip,dx)=>{const next=(videoMoveAccum.current[clip.id]||0)+dx;if(Math.abs(next)>=pixelsPerSecond*0.8){dispatch({type:"REORDER_CLIP",id:clip.id,direction:next>0?1:-1});videoMoveAccum.current[clip.id]=0;}else videoMoveAccum.current[clip.id]=next;}} onSelect={clip=>{dispatch({type:"SELECT_CLIP",id:clip.id});dispatch({type:"SET_TOOL",tool:"cut",firstSubTool:"volume"});dispatch({type:"SET_PLAYHEAD",timeMs:clip.timelineStartMs||0});setPlaybackPosition(clip.timelineStartMs||0);setPlaying(false);syncAudioAt(clip.timelineStartMs||0,false);setSettingsVisible(true);}} />
            {state.audioTracks.map((track,index)=><TimelineTrack key={track.id} title={"AUDIO "+(index+1)} items={[track]} tint={index%2?"#57406b":"#245a50"} selectedId={activeAudio?.id} pixelsPerSecond={pixelsPerSecond} contentWidth={timelineTrackWidth}
              onResize={(audio,side,dx)=>{const delta=dx/pixelsPerSecond*1000;if(side==="left"){const start=Math.max(0,Math.min((audio.trimEndMs||audio.durationMs)-250,(audio.trimStartMs||0)+delta));dispatch({type:"UPDATE_AUDIO",id:audio.id,patch:{trimStartMs:start}});}else{const end=Math.max((audio.trimStartMs||0)+250,Math.min(audio.durationMs,(audio.trimEndMs||audio.durationMs)+delta));dispatch({type:"UPDATE_AUDIO",id:audio.id,patch:{trimEndMs:end}});}}}
              onMove={(item,dx)=>dispatch({type:"UPDATE_AUDIO",id:item.id,patch:{startAtMs:Math.max(0,(item.startAtMs||0)+dx/pixelsPerSecond*1000)}})} onSelect={item=>{dispatch({type:"SELECT_AUDIO",id:item.id});dispatch({type:"SET_TOOL",tool:"audio",firstSubTool:"volume"});setAudioTrimStart(item.trimStartMs||0);setAudioTrimEnd(item.trimEndMs||item.durationMs||0);setSettingsVisible(true);}}/>)}
            {!state.audioTracks.length&&<TimelineTrack title="AUDIO" items={[]} pixelsPerSecond={pixelsPerSecond} contentWidth={timelineTrackWidth} onEmptyPress={()=>{dispatch({type:"SET_TOOL",tool:"audio",firstSubTool:"library"});onPickAudio?.();}}/>}
          </View>
        </ScrollView>
        <View pointerEvents="none" style={styles.playheadOverlay}>
          <View style={styles.playheadLine}/>
        </View>
      </View>
            {settingsVisible && (
        <View style={styles.settings}>
          <View style={styles.settingsHeader}>
            <View style={styles.settingsTabs}>
              {[["presets","Presets"],["filters","Filters"],["adjust","Adjust"],["quality","Video quality"]].map(([id,label])=><TouchableOpacity key={id} onPress={()=>setSettingsTab(id)} style={[styles.settingsTab,settingsTab===id&&styles.settingsTabActive]}><Text style={[styles.settingsTabText,settingsTab===id&&styles.settingsTabTextActive]}>{label}</Text></TouchableOpacity>)}
            </View>
            <TouchableOpacity onPress={()=>setSettingsVisible(false)}><Text style={styles.close}>✓</Text></TouchableOpacity>
          </View>
          {settingsTab === "adjust" && <>
            <View style={styles.adjustModeTabs}>{[["smart","Smart"],["customize","Customize"]].map(([id,label])=><TouchableOpacity key={id} onPress={()=>setAdjustMode(id)} style={[styles.adjustModeTab,adjustMode===id&&styles.adjustModeActive]}><Text style={[styles.adjustModeText,adjustMode===id&&styles.adjustModeTextActive]}>{label}</Text></TouchableOpacity>)}</View>
            {adjustMode === "smart" ? <>
              <View style={styles.smartAdjustRail}>{[["brightness","☼","Brightness"],["contrast","◐","Contrast"],["saturation","◉","Saturation"],["brilliance","☀","Brilliance"],["sharpness","△","Sharpen"]].map(([key,icon,label])=><TouchableOpacity key={key} onPress={()=>setSelectedAdjustment(key==="brilliance"?"highlights":key==="sharpness"?"sharpness":key)} style={styles.smartAdjustItem}><View style={[styles.smartAdjustIcon,selectedAdjustment===(key==="brilliance"?"highlights":key==="sharpness"?"sharpness":key)&&styles.smartAdjustIconActive]}><Text style={styles.smartAdjustGlyph}>{icon}</Text></View><Text style={[styles.smartAdjustLabel,selectedAdjustment===(key==="brilliance"?"highlights":key==="sharpness"?"sharpness":key)&&styles.smartAdjustLabelActive]}>{label}</Text></TouchableOpacity>)}</View>
              <View style={styles.sliderBlock}><Text style={styles.sliderValueLabel}>{ADJUST_LABELS[selectedAdjustment] || "Brightness"}: {activeClip?.colorAdjustments?.[selectedAdjustment] ?? 0}</Text><AdjustmentSlider value={Number(activeClip?.colorAdjustments?.[selectedAdjustment] ?? 0)} onChange={value=>{if(activeClip)updateClipSetting("colorAdjustments",{...(activeClip.colorAdjustments||{}),[selectedAdjustment]:value});}}/><TouchableOpacity onPress={()=>{if(activeClip)updateClipSetting("colorAdjustments",{...(activeClip.colorAdjustments||{}),[selectedAdjustment]:0});}} style={styles.resetInline}><Text style={styles.resetInlineText}>↶ Reset</Text></TouchableOpacity></View>
            </> : <ScrollView removeClippedSubviews={false} style={styles.customAdjustList} nestedScrollEnabled showsVerticalScrollIndicator={false}>{Object.entries(ADJUST_LABELS).map(([key,label])=><View key={key} style={styles.customAdjustRow}><View style={styles.customAdjustTop}><Text style={styles.customAdjustName}>{label}</Text><Text style={styles.customAdjustNumber}>{activeClip?.colorAdjustments?.[key] ?? 0}</Text><TouchableOpacity onPress={()=>activeClip&&updateClipSetting("colorAdjustments",{...(activeClip.colorAdjustments||{}),[key]:0})}><Text style={styles.customReset}>Reset</Text></TouchableOpacity></View><AdjustmentSlider value={Number(activeClip?.colorAdjustments?.[key] ?? 0)} onChange={value=>{if(activeClip)updateClipSetting("colorAdjustments",{...(activeClip.colorAdjustments||{}),[key]:value});}}/></View>)}</ScrollView>}
          </>}
          {settingsTab === "filters" && <View style={styles.filterPanel}><Text style={styles.panelHint}>Choose a filter and adjust its strength</Text><View style={styles.filterGrid}>{[["none","Original"],["grayscale","Mono"],["sepia","Sepia"],["vignette","Vignette"],["warm","Warm"],["cool","Cool"],["invert","Invert"],["brightness","Bright"],["contrast","Contrast"],["saturation","Vivid"]].map(([id,label])=><TouchableOpacity key={id} onPress={()=>activeClip&&updateClipSetting("videoEffect",id==="none"?null:{id,intensity:activeClip.videoEffect?.intensity??75})} style={[styles.filterChip,((activeClip?.videoEffect?.id||"none")===id)&&styles.filterChipActive]}><Text style={[styles.filterChipText,((activeClip?.videoEffect?.id||"none")===id)&&styles.filterChipTextActive]}>{label}</Text></TouchableOpacity>)}</View><View style={styles.filterStrengthRow}><Text style={styles.customAdjustName}>Strength</Text><Text style={styles.customAdjustNumber}>{activeClip?.videoEffect?.intensity ?? 75}%</Text></View><AdjustmentSlider value={Number(activeClip?.videoEffect?.intensity ?? 75)-50} onChange={value=>activeClip&&updateClipSetting("videoEffect",{...(activeClip.videoEffect||{id:"sepia"}),intensity:Math.max(0,Math.min(100,value+50))})}/></View>}
          {settingsTab === "presets" && <View style={styles.filterPanel}><Text style={styles.panelHint}>Apply a complete light and color look</Text><View style={styles.filterGrid}>{[["natural","Natural"],["cinematic","Cinematic"],["vivid","Vivid"],["warm","Warm"],["cool","Cool"],["mono","B&W"]].map(([id,label])=><TouchableOpacity key={id} style={styles.filterChip} onPress={()=>{if(!activeClip)return;const presets={natural:{},cinematic:{contrast:18,saturation:-8,temperature:-12,highlights:-18,shadows:12},vivid:{contrast:12,saturation:28,sharpness:18},warm:{temperature:30,tint:8,saturation:10},cool:{temperature:-28,tint:-6,contrast:8},mono:{contrast:12,saturation:-100}};const effect=id==="mono"?{id:"grayscale",intensity:100}:null;updateClipSetting("colorAdjustments",presets[id]);updateClipSetting("videoEffect",effect);}}><Text style={styles.filterChipText}>{label}</Text></TouchableOpacity>)}</View><TouchableOpacity style={styles.resetAllButton} onPress={()=>{if(activeClip){updateClipSetting("colorAdjustments",{});updateClipSetting("videoEffect",null);}}}><Text style={styles.resetAllText}>Reset all adjustments</Text></TouchableOpacity></View>}
          {settingsTab === "quality" && <View style={styles.qualityPanel}><Text style={styles.panelHint}>Export resolution</Text><View style={styles.qualityOptions}>{[["720p","HD 720p"],["1080p","Full HD 1080p"],["4k","4K UHD"]].map(([id,label])=><TouchableOpacity key={id} onPress={()=>setExportResolution(id)} style={[styles.qualityOption,exportResolution===id&&styles.qualityOptionActive]}><Text style={[styles.qualityOptionText,exportResolution===id&&styles.qualityOptionTextActive]}>{label}</Text></TouchableOpacity>)}</View></View>}
          {settingsTab !== "legacy" ? null : state.selectedAudioId && activeAudio && ["volume","sync"].includes(state.selectedSubTool) ? (
            <View style={styles.settingRow}>
              <Text style={styles.settingText}>Audio Volume {Math.round((activeAudio.volume ?? 1)*100)}%</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeAudioVolume(-0.1)}><Text style={styles.settingText}>−</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeAudioVolume(0.1)}><Text style={styles.settingText}>+</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>dispatch({type:"UPDATE_AUDIO",id:activeAudio.id,patch:updateAudioTrack(activeAudio,{volume:0})})}><Text style={styles.settingText}>Mute</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>dispatch({type:"UPDATE_AUDIO",id:activeAudio.id,patch:updateAudioTrack(activeAudio,{volume:1})})}><Text style={styles.settingText}>100%</Text></TouchableOpacity>
              <Text style={styles.settingText}>Fade In {formatTime(activeAudio.fadeInMs||0)}</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>applyAudioFade("in",-500)}><Text style={styles.settingText}>−</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>applyAudioFade("in",500)}><Text style={styles.settingText}>+</Text></TouchableOpacity>
              <Text style={styles.settingText}>Fade Out {formatTime(activeAudio.fadeOutMs||0)}</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>applyAudioFade("out",-500)}><Text style={styles.settingText}>−</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>applyAudioFade("out",500)}><Text style={styles.settingText}>+</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>{Alert.alert("Delete audio track","Is audio track ko delete karein?",[{text:"Cancel",style:"cancel"},{text:"Delete",style:"destructive",onPress:()=>{dispatch({type:"REMOVE_AUDIO",id:activeAudio.id});setSettingsVisible(false);}}]);}}><Text style={styles.settingText}>Delete Audio</Text></TouchableOpacity>
            </View>
          ) : !state.selectedAudioId && state.selectedClipId && activeClip && state.selectedSubTool === "volume" ? (
            <View style={styles.settingRow}>
              <Text style={styles.settingText}>Video Volume {Math.round((activeClip.volume ?? 1)*100)}%</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeVideoVolume(-0.1)}><Text style={styles.settingText}>−</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeVideoVolume(0.1)}><Text style={styles.settingText}>+</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>dispatch({type:"UPDATE_CLIP",id:activeClip.id,patch:{volume:0}})}><Text style={styles.settingText}>Mute</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>dispatch({type:"UPDATE_CLIP",id:activeClip.id,patch:{volume:1}})}><Text style={styles.settingText}>100%</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>{const at=playbackPosition-(activeClip.timelineStartMs||0);const cut=at>0&&at<activeClip.durationMs?at:Math.floor(activeClip.durationMs/2);dispatch({type:"REPLACE_CLIP_WITH_SPLIT",id:activeClip.id,clips:splitClip(activeClip,cut)});}}><Text style={styles.settingText}>Cut / Split</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>{setTrimStart(0);setTrimEnd(activeClip.durationMs);dispatch({type:"SET_SUB_TOOL",subTool:"trim"});}}><Text style={styles.settingText}>Trim</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>Alert.alert("Delete video clip","Is selected video clip ko delete karein?",[{text:"Cancel",style:"cancel"},{text:"Delete",style:"destructive",onPress:()=>{dispatch({type:"REMOVE_CLIP",id:activeClip.id});setSettingsVisible(false);}}])}><Text style={styles.settingText}>Delete</Text></TouchableOpacity>
            </View>
          ) : state.selectedSubTool === "volume" && !state.selectedAudioId && activeClip ? (
            <View style={styles.settingRow}>
              <Text style={styles.settingText}>Video Volume {Math.round((activeClip.volume ?? 1)*100)}%</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeVideoVolume(-0.1)}><Text style={styles.settingText}>−</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeVideoVolume(0.1)}><Text style={styles.settingText}>+</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>dispatch({type:"UPDATE_CLIP",id:activeClip.id,patch:{volume:0}})}><Text style={styles.settingText}>Mute</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>dispatch({type:"UPDATE_CLIP",id:activeClip.id,patch:{volume:1}})}><Text style={styles.settingText}>100%</Text></TouchableOpacity>
            </View>
          ) : state.selectedSubTool === "trim" && activeClip ? (
            <View style={styles.settingRow}>
              <Text style={styles.settingText}>Start {formatTime(trimStart)}</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>setTrimStart(v=>{const n=Math.max(0,Math.min(trimEnd-500,v-500));updateVideoTrim(n,trimEnd);return n;})}><Text style={styles.settingText}>−0.5s</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>setTrimStart(v=>{const n=Math.min(trimEnd-500,v+500);updateVideoTrim(n,trimEnd);return n;})}><Text style={styles.settingText}>+0.5s</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>setTrimEnd(v=>{const n=Math.max(trimStart+500,v-500);updateVideoTrim(trimStart,n);return n;})}><Text style={styles.settingText}>End −</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>setTrimEnd(v=>{const n=Math.min(activeClip.durationMs,v+500);updateVideoTrim(trimStart,n);return n;})}><Text style={styles.settingText}>End +</Text></TouchableOpacity>
            </View>
          ) : (["volume","sync"].includes(state.selectedSubTool) && activeAudio) ? (
            <View style={styles.settingRow}>
              <Text style={styles.settingText}>Volume {Math.round((activeAudio.volume ?? 1)*100)}%</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeAudioVolume(-0.1)}><Text style={styles.settingText}>−</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeAudioVolume(0.1)}><Text style={styles.settingText}>+</Text></TouchableOpacity>
              <Text style={styles.settingText}>Start {formatTime(activeAudio.startAtMs || 0)}</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeAudioOffset(-500)}><Text style={styles.settingText}>◀</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>changeAudioOffset(500)}><Text style={styles.settingText}>▶</Text></TouchableOpacity>
            </View>
          ) : state.selectedSubTool === "audioTrim" && activeAudio ? (
            <View style={styles.settingRow}>
              <Text style={styles.settingText}>Start {formatTime(activeAudio.trimStartMs||0)}</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>{const n=Math.max(0,(activeAudio.trimStartMs||0)-500);updateAudioTrim(n,activeAudio.trimEndMs??activeAudio.durationMs);setAudioTrimStart(n);}}><Text style={styles.settingText}>−0.5s</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>{const n=Math.min((activeAudio.trimEndMs??activeAudio.durationMs)-100,(activeAudio.trimStartMs||0)+500);updateAudioTrim(n,activeAudio.trimEndMs??activeAudio.durationMs);setAudioTrimStart(n);}}><Text style={styles.settingText}>+0.5s</Text></TouchableOpacity>
              <Text style={styles.settingText}>End {formatTime(activeAudio.trimEndMs??activeAudio.durationMs)}</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>{const n=Math.max((activeAudio.trimStartMs||0)+100,(activeAudio.trimEndMs??activeAudio.durationMs)-500);updateAudioTrim(activeAudio.trimStartMs||0,n);setAudioTrimEnd(n);}}><Text style={styles.settingText}>−0.5s</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>{const n=Math.min(activeAudio.durationMs,(activeAudio.trimEndMs??activeAudio.durationMs)+500);updateAudioTrim(activeAudio.trimStartMs||0,n);setAudioTrimEnd(n);}}><Text style={styles.settingText}>+0.5s</Text></TouchableOpacity>
            </View>
          ) : state.selectedSubTool === "fade" && activeAudio ? (
            <View style={styles.settingRow}>
              <Text style={styles.settingText}>Fade In {formatTime(activeAudio.fadeInMs||0)}</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>applyAudioFade("in",-500)}><Text style={styles.settingText}>−</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>applyAudioFade("in",500)}><Text style={styles.settingText}>+</Text></TouchableOpacity>
              <Text style={styles.settingText}>Fade Out {formatTime(activeAudio.fadeOutMs||0)}</Text>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>applyAudioFade("out",-500)}><Text style={styles.settingText}>−</Text></TouchableOpacity>
              <TouchableOpacity style={styles.adjustButton} onPress={()=>applyAudioFade("out",500)}><Text style={styles.settingText}>+</Text></TouchableOpacity>
            </View>
          ) : state.activeTool === "effects" && activeClip ? (
            <View style={styles.settingColumn}>
              <Text style={styles.settingText}>Video Effects · {EFFECT_LABELS[activeClip.videoEffect?.id] || "None"}</Text>
              <View style={styles.settingRow}>{Object.entries(EFFECT_LABELS).map(([id,label])=><TouchableOpacity key={id} style={[styles.adjustButton,activeClip.videoEffect?.id===id&&styles.activeAdjustButton]} onPress={()=>updateClipSetting("videoEffect",{id,intensity:activeClip.videoEffect?.intensity??100})}><Text style={styles.settingText}>{label}</Text></TouchableOpacity>)}
                <TouchableOpacity style={styles.adjustButton} onPress={()=>updateClipSetting("videoEffect",null)}><Text style={styles.settingText}>Reset</Text></TouchableOpacity></View>
              <View style={styles.settingRow}><Text style={styles.settingText}>Intensity {activeClip.videoEffect?.intensity??100}%</Text>
                <TouchableOpacity style={styles.adjustButton} onPress={()=>updateClipSetting("videoEffect",{...(activeClip.videoEffect||{id:"grayscale"}),intensity:Math.max(0,(activeClip.videoEffect?.intensity??100)-10)})}><Text style={styles.settingText}>−</Text></TouchableOpacity>
                <TouchableOpacity style={styles.adjustButton} onPress={()=>updateClipSetting("videoEffect",{...(activeClip.videoEffect||{id:"grayscale"}),intensity:Math.min(100,(activeClip.videoEffect?.intensity??100)+10)})}><Text style={styles.settingText}>+</Text></TouchableOpacity></View>
            </View>
          ) : state.activeTool === "animation" && activeClip ? (
            <View style={styles.settingColumn}><Text style={styles.settingText}>Animation · {ANIMATION_LABELS[activeClip.videoAnimation?.id] || "None"}</Text>
              <View style={styles.settingRow}>{Object.entries(ANIMATION_LABELS).map(([id,label])=><TouchableOpacity key={id} style={[styles.adjustButton,activeClip.videoAnimation?.id===id&&styles.activeAdjustButton]} onPress={()=>updateClipSetting("videoAnimation",{id,durationMs:activeClip.videoAnimation?.durationMs??1000})}><Text style={styles.settingText}>{label}</Text></TouchableOpacity>)}
                <TouchableOpacity style={styles.adjustButton} onPress={()=>updateClipSetting("videoAnimation",null)}><Text style={styles.settingText}>None</Text></TouchableOpacity></View>
              <View style={styles.settingRow}><Text style={styles.settingText}>Duration {((activeClip.videoAnimation?.durationMs??1000)/1000).toFixed(1)}s</Text>
                <TouchableOpacity style={styles.adjustButton} onPress={()=>updateClipSetting("videoAnimation",{...(activeClip.videoAnimation||{id:"fadeIn"}),durationMs:Math.max(200,(activeClip.videoAnimation?.durationMs??1000)-200)})}><Text style={styles.settingText}>−</Text></TouchableOpacity>
                <TouchableOpacity style={styles.adjustButton} onPress={()=>updateClipSetting("videoAnimation",{...(activeClip.videoAnimation||{id:"fadeIn"}),durationMs:Math.min(5000,(activeClip.videoAnimation?.durationMs??1000)+200)})}><Text style={styles.settingText}>+</Text></TouchableOpacity></View>
            </View>
          ) : state.activeTool === "adjust" && activeClip && ADJUST_LABELS[state.selectedSubTool] ? (
            <View style={styles.settingColumn}><Text style={styles.settingText}>Color & Light · {ADJUST_LABELS[state.selectedSubTool]}</Text>
              {Object.entries(ADJUST_LABELS).map(([key,label])=><View key={key} style={styles.settingRow}><Text style={styles.settingText}>{label}: {activeClip.colorAdjustments?.[key]??0}</Text>
                <TouchableOpacity style={styles.adjustButton} onPress={()=>changeClipAdjustment(key,-5)}><Text style={styles.settingText}>−</Text></TouchableOpacity>
                <TouchableOpacity style={styles.adjustButton} onPress={()=>changeClipAdjustment(key,5)}><Text style={styles.settingText}>+</Text></TouchableOpacity>
                <TouchableOpacity style={styles.adjustButton} onPress={()=>changeClipAdjustment(key,-(activeClip.colorAdjustments?.[key]??0))}><Text style={styles.settingText}>Reset</Text></TouchableOpacity></View>)}
              <TouchableOpacity style={styles.adjustButton} onPress={()=>updateClipSetting("colorAdjustments",{})}><Text style={styles.settingText}>Reset All</Text></TouchableOpacity>
            </View>
          ) : (
            <Text style={styles.pendingText}>Is tool ke detailed controls aglay implementation step mein connect honge.</Text>
          )}
        </View>
      )}


      <Modal visible={deviceAudioVisible} transparent animationType="slide" onRequestClose={() => setDeviceAudioVisible(false)}>
        <View style={styles.audioModalBackdrop}>
          <View style={styles.audioModal}>
            <View style={styles.audioModalHeader}>
              <Text style={styles.audioModalTitle}>DEVICE AUDIO</Text>
              <TouchableOpacity onPress={() => setDeviceAudioVisible(false)}><Text style={styles.audioModalClose}>✕</Text></TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.audioChoice} onPress={() => { setDeviceAudioVisible(false); onPickAudio?.(); }}>
              <Text style={styles.audioChoiceIcon}>♫</Text>
              <View style={styles.audioChoiceCopy}><Text style={styles.audioChoiceTitle}>Audio Library</Text><Text style={styles.audioChoiceHint}>App ke songs sun kar select karein</Text></View>
              <Text style={styles.audioChoiceArrow}>›</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.audioChoice} onPress={() => { setDeviceAudioVisible(false); addAudioFromGallery(); }}>
              <Text style={styles.audioChoiceIcon}>▣</Text>
              <View style={styles.audioChoiceCopy}><Text style={styles.audioChoiceTitle}>Audio Gallery</Text><Text style={styles.audioChoiceHint}>Mobile se audio ya video file select karein</Text></View>
              <Text style={styles.audioChoiceArrow}>›</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <View style={styles.systemHint}><Text style={styles.systemHintText}>Editor controls screen par hain — exported video ka hissa nahi.</Text></View>
      <InlineToolRail activeTool={state.activeTool} selectedSubTool={state.selectedSubTool} onToolPress={handleTool} onSubToolPress={handleSubTool} />
    </View>
  );
}

const styles = StyleSheet.create({
  settingsTabs:{flex:1,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  settingsTab:{paddingHorizontal:7,paddingVertical:8,borderBottomWidth:2,borderBottomColor:"transparent"},
  settingsTabActive:{borderBottomColor:"#ff4fc8"},
  settingsTabText:{fontSize:10,color:"#9696a9",fontWeight:"700"},
  settingsTabTextActive:{color:"#fff"},
  adjustModeTabs:{height:42,flexDirection:"row",alignItems:"center",gap:22,paddingHorizontal:12},
  adjustModeTab:{height:36,justifyContent:"center",borderBottomWidth:2,borderBottomColor:"transparent",paddingHorizontal:3},
  adjustModeActive:{borderBottomColor:"#ff4fc8"},
  adjustModeText:{fontSize:12,color:"#9696a9",fontWeight:"700"},
  adjustModeTextActive:{color:"#fff"},
  smartAdjustRail:{height:112,flexDirection:"row",justifyContent:"space-around",alignItems:"center"},
  smartAdjustItem:{width:SCREEN_WIDTH/5-4,alignItems:"center",justifyContent:"center"},
  smartAdjustIcon:{width:48,height:48,borderRadius:24,borderWidth:1,borderColor:"#414157",alignItems:"center",justifyContent:"center"},
  smartAdjustIconActive:{borderColor:"#00cce8",backgroundColor:"#092b36"},
  smartAdjustGlyph:{color:"#fff",fontSize:25},
  smartAdjustLabel:{color:"#c4c4d0",fontSize:9,fontWeight:"700",marginTop:7},
  smartAdjustLabelActive:{color:"#00d3ee"},
  sliderBlock:{paddingHorizontal:15,paddingTop:4,paddingBottom:8},
  sliderValueLabel:{color:"#fff",fontSize:11,fontWeight:"700",marginBottom:9},
  sliderTouch:{height:36,justifyContent:"center",paddingHorizontal:8},
  sliderTrack:{height:4,backgroundColor:"#38384b",borderRadius:4,position:"relative"},
  sliderFill:{height:4,backgroundColor:"#00cde8",borderRadius:4},
  sliderThumb:{position:"absolute",top:-8,marginLeft:-9,width:20,height:20,borderRadius:10,backgroundColor:"#fff",borderWidth:2,borderColor:"#00cde8"},
  resetInline:{alignSelf:"flex-start",paddingVertical:6},
  resetInlineText:{color:"#c6c6d2",fontSize:11},
  customAdjustList:{maxHeight:220,paddingHorizontal:12},
  customAdjustRow:{paddingVertical:5},
  customAdjustTop:{flexDirection:"row",alignItems:"center",gap:12},
  customAdjustName:{flex:1,color:"#fff",fontSize:10,fontWeight:"700"},
  customAdjustNumber:{width:28,color:"#bdbdca",fontSize:10,textAlign:"right"},
  customReset:{color:"#ff70d4",fontSize:10,fontWeight:"700"},
  filterPanel:{padding:12},
  panelHint:{color:"#a6a6b7",fontSize:10,marginBottom:10},
  filterGrid:{flexDirection:"row",flexWrap:"wrap",gap:7},
  filterChip:{backgroundColor:"#29293d",borderWidth:1,borderColor:"#3b3b50",borderRadius:9,paddingHorizontal:12,paddingVertical:10,minWidth:"28%",alignItems:"center"},
  filterChipActive:{backgroundColor:"#42243f",borderColor:"#ff4fc8"},
  filterChipText:{color:"#dddde8",fontSize:10,fontWeight:"700"},
  filterChipTextActive:{color:"#ff70d4"},
  filterStrengthRow:{flexDirection:"row",justifyContent:"space-between",marginTop:12},
  resetAllButton:{marginTop:14,alignSelf:"flex-start",padding:8,backgroundColor:"#303047",borderRadius:8},
  resetAllText:{color:"#fff",fontSize:10,fontWeight:"700"},
  qualityPanel:{padding:14},
  qualityOptions:{flexDirection:"row",gap:8},
  qualityOption:{flex:1,padding:12,borderRadius:9,backgroundColor:"#29293d",borderWidth:1,borderColor:"#3b3b50",alignItems:"center"},
  qualityOptionActive:{borderColor:"#ff4fc8",backgroundColor:"#42243f"},
  qualityOptionText:{color:"#d6d6e2",fontSize:9,fontWeight:"700"},
  qualityOptionTextActive:{color:"#ff70d4"},
  root:{flex:1,backgroundColor:"#10101a"},
  header:{height:48,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:10,backgroundColor:"#151522"},
  headerButton:{width:36,alignItems:"flex-start"},headerText:{fontSize:32,color:"#fff",lineHeight:36},
  heading:{color:"#fff",fontWeight:"900",fontSize:13,letterSpacing:1},
  exportButton:{backgroundColor:"#ff315f",paddingHorizontal:13,paddingVertical:7,borderRadius:8},
  exportText:{color:"#fff",fontWeight:"800",fontSize:11},
  previewArea:{flex:1,minHeight:120,maxHeight:SCREEN_HEIGHT*0.43,backgroundColor:"#050508",alignItems:"center",justifyContent:"center"},
  preview:{width:"100%",height:"100%"},
  emptyPreview:{alignItems:"center",justifyContent:"center",width:"100%",height:"100%"},
  plus:{fontSize:40,color:"#ff4fc8"},emptyText:{color:"#aaaabd",fontSize:12,marginTop:7},
  transport:{height:38,backgroundColor:"#11111b",flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:14},
  transportText:{color:"#fff",fontSize:18},time:{color:"#fff",fontSize:10,fontVariant:["tabular-nums"]},
  addVideo:{color:"#ff70d4",fontSize:11,fontWeight:"800"},
  timeline:{height:226,backgroundColor:"#0c0c13",borderTopWidth:1,borderTopColor:"#29283a"},
  playheadOverlay:{position:"absolute",left:83,top:0,bottom:0,width:2,marginLeft:-1,alignItems:"center",zIndex:20},
  playheadLine:{width:2,flex:1,backgroundColor:"#fff",opacity:0.95},
  ruler:{height:34,position:"relative",alignItems:"center",justifyContent:"center",borderBottomWidth:1,borderBottomColor:"#242333"},
  rulerText:{color:"#77778e",fontSize:8},
  settings:{backgroundColor:"#1b1b2b",paddingHorizontal:9,paddingVertical:7,borderTopWidth:1,borderTopColor:"#39364c"},
  settingsHeader:{height:24,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
  settingsTitle:{color:"#fff",fontSize:10,fontWeight:"800"},close:{color:"#ff70d4",fontSize:10,fontWeight:"800"},
  settingRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:4},
  settingText:{color:"#fff",fontSize:9,fontWeight:"700"},
  adjustButton:{backgroundColor:"#34344b",paddingHorizontal:8,paddingVertical:7,borderRadius:6},
  activeAdjustButton:{backgroundColor:"#69345f",borderWidth:1,borderColor:"#ff4fc8"},
  settingColumn:{gap:8},

  pendingText:{color:"#aaaabd",fontSize:10,paddingVertical:7},
  audioModalBackdrop:{flex:1,backgroundColor:"#000000aa",justifyContent:"flex-end"},
  audioModal:{backgroundColor:"#1c1c2b",borderTopLeftRadius:20,borderTopRightRadius:20,padding:16,paddingBottom:28,borderTopWidth:1,borderColor:"#ff4fc8"},
  audioModalHeader:{height:42,flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:8},
  audioModalTitle:{color:"#fff",fontSize:13,fontWeight:"900",letterSpacing:1},
  audioModalClose:{color:"#ff70d4",fontSize:20,padding:6},
  audioChoice:{minHeight:72,backgroundColor:"#25253a",borderRadius:12,borderWidth:1,borderColor:"#39364c",marginTop:9,paddingHorizontal:13,flexDirection:"row",alignItems:"center"},
  audioChoiceIcon:{width:42,color:"#ff70d4",fontSize:25,fontWeight:"900"},
  audioChoiceCopy:{flex:1},
  audioChoiceTitle:{color:"#fff",fontSize:13,fontWeight:"800"},
  audioChoiceHint:{color:"#aaaabd",fontSize:10,marginTop:4},
  audioChoiceArrow:{color:"#ff70d4",fontSize:25,paddingHorizontal:5},
  systemHint:{height:12,alignItems:"center",justifyContent:"center",backgroundColor:"#08080d"},
  systemHintText:{color:"#77778e",fontSize:7}
});
