import React, { useReducer, useState, useCallback } from "react";
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, Alert, ScrollView, Dimensions } from "react-native";
import { Video, ResizeMode } from "expo-av";
import * as ImagePicker from "expo-image-picker";
import { createInitialEditorState, editorReducer } from "../state/editorReducer";
import { EDITOR_TOOLS } from "../config/toolRegistry";
import InlineToolRail from "../components/InlineToolRail";
import TimelineTrack from "../components/TimelineTrack";
import { EXPORT_ENGINE_READY, exportTimeline } from "../export/exportAdapter";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

export default function EditorEngineScreen({ onClose, onComplete, initialVideo = null, onPickAudio }) {
  const [state, dispatch] = useReducer(editorReducer, undefined, createInitialEditorState);
  const [playing, setPlaying] = useState(false);
  const [selectedAction, setSelectedAction] = useState(null);
  const [videoRef, setVideoRef] = useState(null);

  const addVideos = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission", "Gallery permission allow karein.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"],
      allowsMultipleSelection: true,
      selectionLimit: 0,
      quality: 1
    });
    if (result.canceled || !result.assets?.length) return;
    const clips = result.assets.map((asset, index) => ({
      id: "clip_" + Date.now() + "_" + index,
      uri: asset.uri,
      name: asset.fileName || "Video " + (index + 1),
      durationMs: asset.duration || 0,
      sourceStartMs: 0,
      speed: 1,
      width: asset.width,
      height: asset.height
    }));
    dispatch({ type: "ADD_CLIPS", clips });
  }, []);

  React.useEffect(() => {
    if (initialVideo?.uri && state.clips.length === 0) {
      dispatch({ type:"ADD_CLIPS", clips:[{ id:"initial_"+Date.now(), uri:initialVideo.uri, name:initialVideo.name || "Video", durationMs:initialVideo.duration || 0, sourceStartMs:0, speed:1 }] });
    }
  }, [initialVideo, state.clips.length]);

  const activeTool = EDITOR_TOOLS.find(tool => tool.id === state.activeTool) || EDITOR_TOOLS[0];
  const activeClip = state.clips.find(clip => clip.id === state.selectedClipId) || state.clips[0] || null;

  const handleTool = tool => {
    dispatch({ type:"SET_TOOL", tool:tool.id, firstSubTool:tool.actions[0]?.id });
    setSelectedAction(null);
  };
  const handleSubTool = action => {
    dispatch({ type:"SET_SUB_TOOL", subTool:action.id });
    setSelectedAction(action);
    if (action.id === "addAudio" || action.id === "multiAudio") {
      if (onPickAudio) onPickAudio({ multiple:true, action:action.id });
      else Alert.alert("Audio import", "Audio picker adapter aglay marhalay mein connect hoga.");
    } else if (action.id === "addText") {
      Alert.alert("Text", "Text layer controls aglay marhalay mein connect honge.");
    } else if (action.id === "filterList") {
      Alert.alert("Filters", "Filter preview controls aglay marhalay mein connect honge.");
    }
  };

  const handleExport = async () => {
    try {
      if (!EXPORT_ENGINE_READY) throw new Error("Real MP4 rendering engine abhi connect nahi hua. Export ko fake nahi dikhaya jayega.");
      const output = await exportTimeline(state);
      onComplete?.(output);
    } catch (error) {
      Alert.alert("Export unavailable", error.message);
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar hidden={false} backgroundColor="#10101a" barStyle="light-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.headerButton}><Text style={styles.headerText}>‹</Text></TouchableOpacity>
        <Text style={styles.heading}>VIDEO EDITOR</Text>
        <TouchableOpacity onPress={handleExport} style={styles.exportButton}><Text style={styles.exportText}>Export</Text></TouchableOpacity>
      </View>

      <View style={styles.previewArea}>
        {activeClip?.uri ? (
          <Video ref={ref => setVideoRef(ref)} source={{ uri:activeClip.uri }} style={styles.preview}
            resizeMode={ResizeMode.CONTAIN} shouldPlay={playing} isLooping={false} useNativeControls={false} />
        ) : (
          <TouchableOpacity style={styles.emptyPreview} onPress={addVideos}>
            <Text style={styles.plus}>＋</Text>
            <Text style={styles.emptyText}>Gallery se multiple videos select karein</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.transport}>
        <TouchableOpacity onPress={() => setPlaying(!playing)}><Text style={styles.transportText}>{playing ? "Ⅱ" : "▶"}</Text></TouchableOpacity>
        <Text style={styles.time}>00:00:00 / {Math.floor(state.durationMs/60000).toString().padStart(2,"0")}:{Math.floor((state.durationMs%60000)/1000).toString().padStart(2,"0")}</Text>
        <TouchableOpacity onPress={addVideos}><Text style={styles.addVideo}>＋ Video</Text></TouchableOpacity>
      </View>

      <View style={styles.timeline}>
        <View style={styles.ruler}><Text style={styles.rulerText}>00:00</Text><Text style={styles.rulerText}>00:05</Text><Text style={styles.rulerText}>00:10</Text><Text style={styles.rulerText}>00:15</Text><Text style={styles.rulerText}>00:20</Text></View>
        <TimelineTrack title="VIDEO" items={state.clips} tint="#5b477b" />
        {state.audioTracks.map((track, index) => <TimelineTrack key={track.id} title={"AUDIO " + (index+1)} items={[track]} tint={index % 2 ? "#57406b" : "#245a50"} />)}
        {!state.audioTracks.length && <TimelineTrack title="AUDIO" items={[]} tint="#245a50" />}
      </View>

      <InlineToolRail activeTool={state.activeTool} selectedSubTool={state.selectedSubTool} onToolPress={handleTool} onSubToolPress={handleSubTool} />
      <View style={styles.systemHint}><Text style={styles.systemHintText}>Preview aur timeline export mein aayenge — editor ke buttons nahi.</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  root:{flex:1,backgroundColor:"#10101a",paddingTop:0},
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
  timeline:{height:156,backgroundColor:"#0c0c13",borderTopWidth:1,borderTopColor:"#29283a",justifyContent:"flex-start"},
  ruler:{height:25,flexDirection:"row",justifyContent:"space-around",alignItems:"center"},
  rulerText:{color:"#77778e",fontSize:8},
  systemHint:{height:19,alignItems:"center",justifyContent:"center",backgroundColor:"#10101a"},
  systemHintText:{color:"#77778e",fontSize:8}
});
