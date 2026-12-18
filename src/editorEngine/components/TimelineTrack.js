import React, { useMemo, useEffect, useState } from "react";
import { Text, View, StyleSheet, PanResponder, Image } from "react-native";
import * as VideoThumbnails from "expo-video-thumbnails";

function makeDragHandlers({ onStart, onMove, cumulative = false }) {
  const last = { dx: 0 };
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2,
    onPanResponderGrant: () => { last.dx = 0; onStart?.(); },
    onPanResponderMove: (_, g) => {
      const delta = cumulative ? g.dx : g.dx - last.dx; last.dx = g.dx;
      if (Math.abs(delta) > 0.5) onMove?.(delta);
    },
    onPanResponderRelease: () => { last.dx = 0; },
    onPanResponderTerminate: () => { last.dx = 0; }
  });
}

function Filmstrip({ uri, durationMs, width }) {
  const [frames, setFrames] = useState([]);
  useEffect(() => {
    let cancelled = false;
    setFrames([]);
    if (!uri || !durationMs || durationMs < 1) return () => { cancelled = true; };
    const count = Math.max(2, Math.min(24, Math.ceil(durationMs / 1500)));
    (async () => {
      const next = [];
      for (let i = 0; i < count; i++) {
        try {
          const time = Math.min(Math.max(0, durationMs - 80), Math.round((durationMs * i) / count));
          const result = await VideoThumbnails.getThumbnailAsync(uri, { time, quality: 0.35 });
          if (result?.uri) next.push(result.uri);
        } catch (error) { /* retain remaining frames if a source frame cannot be decoded */ }
        if (cancelled) return;
      }
      if (!cancelled) setFrames(next);
    })();
    return () => { cancelled = true; };
  }, [uri, durationMs]);
  if (!frames.length) return <View style={[styles.filmstripPlaceholder,{width:Math.max(1,width)}]}/>;
  const frameWidth = Math.max(22, width / frames.length);
  return <View style={[styles.filmstrip,{width}]}>
    {frames.map((frame,index)=><Image key={index} source={{uri:frame}} resizeMode="cover" style={{width:frameWidth,height:44}}/>)}
  </View>;
}

function TimelineClip({ item, index, tint, selected, width, duration, onSelect, onResize, onMove, filmstrip, cumulativeDrag = false }) {
  const left = useMemo(() => makeDragHandlers({ onStart: () => onSelect?.(item), onMove: dx => onResize?.(item, "left", dx), cumulative: cumulativeDrag }), [item, onSelect, onResize]);
  const right = useMemo(() => makeDragHandlers({ onStart: () => onSelect?.(item), onMove: dx => onResize?.(item, "right", dx), cumulative: cumulativeDrag }), [item, onSelect, onResize]);
  const body = useMemo(() => makeDragHandlers({ onStart: () => onSelect?.(item), onMove: dx => onMove?.(item, dx), cumulative: cumulativeDrag }), [item, onSelect, onMove]);
  return (
    <View style={[styles.clip,{width},selected&&styles.selected]}>
      {filmstrip ? <Filmstrip uri={item.uri} durationMs={item.originalDurationMs || item.durationMs} width={Math.max(1,width-18)}/> : <View style={[styles.audioFill,{backgroundColor:tint,width:Math.max(1,width-18)}]}/>}
      <View {...body.panHandlers} style={styles.bodyHit}>
        {!filmstrip && <Text numberOfLines={1} style={styles.clipText}>{item.name || item.label || (index+1)}</Text>}
        <View style={styles.durationPill}><Text style={styles.duration}>{(duration/1000).toFixed(1)}s</Text></View>
      </View>
      <View {...left.panHandlers} style={styles.trimHandle}><View style={styles.handleLine}/></View>
      <View {...right.panHandlers} style={[styles.trimHandle,styles.rightHandle]}><View style={styles.handleLine}/></View>
    </View>
  );
}

export default function TimelineTrack({ title, items = [], tint = "#454565", onSelect, selectedId, pixelsPerSecond = 48, onResize, onMove, onEmptyPress, contentWidth = 260 }) {
  const isAudio = title.startsWith("AUDIO");
  const normalized = items.map((item,index) => {
    const startMs = isAudio ? Math.max(0,Number(item.startAtMs)||0) : Math.max(0,Number(item.timelineStartMs)||0);
    const duration = isAudio ? Math.max(0,Number(item.trimEndMs ?? item.durationMs ?? 0)-Number(item.trimStartMs||0)) : Math.max(0,Number(item.durationMs)||0);
    return {item,index,duration,left:startMs/1000*pixelsPerSecond,width:Math.max(18,duration/1000*pixelsPerSecond)};
  });
  return (
    <View style={styles.track}>
      <Text style={styles.title}>{title}</Text>
      <View style={[styles.timelineArea,{width:contentWidth}]}>
        {normalized.length ? normalized.map(({item,index,left,width,duration})=>(
          <View key={item.id||index} style={{position:"absolute",left,top:6}}>
            <TimelineClip item={item} index={index} tint={tint} selected={selectedId===item.id} width={width} duration={duration} onSelect={onSelect} onResize={onResize} onMove={onMove} filmstrip={title === "VIDEO"} cumulativeDrag={title !== "VIDEO" && !isAudio}/>
          </View>
        )) : <Text onPress={onEmptyPress} style={styles.empty}>+ Add {title}</Text>}
      </View>
    </View>
  );
}
const styles=StyleSheet.create({
 track:{height:54,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:"#29283a",paddingHorizontal:7},
 title:{width:76,color:"#aaaabd",fontSize:10,fontWeight:"800"},
 timelineArea:{height:50,position:"relative",justifyContent:"center"},
 clip:{height:40,borderRadius:7,flexDirection:"row",alignItems:"center",overflow:"hidden",borderWidth:2,borderColor:"transparent",backgroundColor:"#28243a"},
 selected:{borderColor:"#ff4fc8"},
 filmstrip:{height:36,flexDirection:"row",overflow:"hidden"},
 filmstripPlaceholder:{height:36,backgroundColor:"#4a3b60"},
 audioFill:{height:36,backgroundColor:"#245a50"},
 bodyHit:{position:"absolute",left:9,right:9,top:0,bottom:0,justifyContent:"center"},
 clipText:{color:"#fff",fontSize:9,fontWeight:"800"},
 durationPill:{alignSelf:"flex-start",backgroundColor:"#10101acc",paddingHorizontal:3,borderRadius:3,position:"absolute",bottom:1,left:1},
 duration:{color:"#fff",fontSize:8,fontWeight:"700"},
 trimHandle:{position:"absolute",left:0,top:0,bottom:0,width:9,backgroundColor:"#ff4fc8",alignItems:"center",justifyContent:"center",zIndex:2},
 rightHandle:{left:undefined,right:0},
 handleLine:{width:2,height:18,borderRadius:2,backgroundColor:"#fff"},
 empty:{color:"#77778e",fontSize:11,paddingHorizontal:8}
});