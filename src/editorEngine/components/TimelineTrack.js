import React, { useMemo } from "react";
import { Text, View, StyleSheet, PanResponder } from "react-native";

function makeDragHandlers({ onStart, onMove }) {
  const last = { dx: 0 };
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2,
    onPanResponderGrant: () => { last.dx = 0; onStart?.(); },
    onPanResponderMove: (_, g) => {
      const delta = g.dx - last.dx;
      last.dx = g.dx;
      if (Math.abs(delta) > 0.5) onMove?.(delta);
    },
    onPanResponderRelease: () => { last.dx = 0; },
    onPanResponderTerminate: () => { last.dx = 0; }
  });
}

function TimelineClip({ item, index, tint, selected, width, duration, onSelect, onResize, onMove }) {
  const left = useMemo(() => makeDragHandlers({ onStart: () => onSelect?.(item), onMove: dx => onResize?.(item, "left", dx) }), [item, onSelect, onResize]);
  const right = useMemo(() => makeDragHandlers({ onStart: () => onSelect?.(item), onMove: dx => onResize?.(item, "right", dx) }), [item, onSelect, onResize]);
  const body = useMemo(() => makeDragHandlers({ onStart: () => onSelect?.(item), onMove: dx => onMove?.(item, dx) }), [item, onSelect, onMove]);
  return (
    <View style={[styles.clip, { backgroundColor:tint, width }, selected && styles.selected]}>
      <View {...left.panHandlers} style={styles.trimHandle}><View style={styles.handleLine}/></View>
      <View {...body.panHandlers} style={styles.clipBody}>
        <Text numberOfLines={1} style={styles.clipText}>{item.name || item.label || (index + 1)}</Text>
        <Text style={styles.duration}>{(duration / 1000).toFixed(1)}s</Text>
      </View>
      <View {...right.panHandlers} style={styles.trimHandle}><View style={styles.handleLine}/></View>
    </View>
  );
}

export default function TimelineTrack({ title, items = [], tint = "#454565", onSelect, selectedId, pixelsPerSecond = 48, onResize, onMove, onEmptyPress, contentWidth = 260 }) {
  const isAudio = title.startsWith("AUDIO");
  const normalized = items.map((item,index) => {
    const startMs = isAudio ? Math.max(0, Number(item.startAtMs) || 0) : Math.max(0, Number(item.timelineStartMs) || 0);
    const duration = isAudio
      ? Math.max(0, Number(item.trimEndMs ?? item.durationMs ?? 0) - Number(item.trimStartMs || 0))
      : Math.max(0, Number(item.durationMs) || 0);
    return { item, index, duration, left: startMs / 1000 * pixelsPerSecond, width: Math.max(18, duration / 1000 * pixelsPerSecond) };
  });
  return (
    <View style={styles.track}>
      <Text style={styles.title}>{title}</Text>
      <View style={[styles.timelineArea,{width:contentWidth}]}>
        {normalized.length ? normalized.map(({item,index,left,width,duration}) => (
          <View key={item.id || index} style={{position:"absolute",left,top:8}}>
            <TimelineClip item={item} index={index} tint={tint} selected={selectedId===item.id} width={width} duration={duration} onSelect={onSelect} onResize={onResize} onMove={onMove}/>
          </View>
        )) : <Text onPress={onEmptyPress} style={styles.empty}>+ Add {title}</Text>}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  track:{height:62,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:"#29283a",paddingHorizontal:7},
  title:{width:76,color:"#aaaabd",fontSize:10,fontWeight:"800"},
  timelineArea:{height:58,position:"relative",justifyContent:"center"},
  clip:{height:48,borderRadius:8,flexDirection:"row",alignItems:"stretch",borderWidth:1,borderColor:"transparent",overflow:"hidden"},
  selected:{borderColor:"#ff4fc8",borderWidth:2},
  clipBody:{flex:1,minWidth:0,justifyContent:"center",paddingHorizontal:4},
  clipText:{color:"#fff",fontSize:10,fontWeight:"800"},
  duration:{color:"#f4d9ef",fontSize:9,marginTop:3},
  trimHandle:{width:9,backgroundColor:"#ff4fc8",alignItems:"center",justifyContent:"center"},
  handleLine:{width:2,height:22,borderRadius:2,backgroundColor:"#fff"},
  empty:{color:"#77778e",fontSize:11,paddingHorizontal:8}
});