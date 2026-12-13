import React, { useRef, useMemo } from "react";
import { ScrollView, Text, View, StyleSheet, PanResponder } from "react-native";

const distance = touches => {
  if (!touches || touches.length < 2) return 0;
  const dx = touches[0].pageX - touches[1].pageX;
  const dy = touches[0].pageY - touches[1].pageY;
  return Math.sqrt(dx * dx + dy * dy);
};

function TimelineClip({ item, index, tint, selected, width, duration, onSelect, onResize }) {
  const startX = useRef(0);
  const makeHandle = side => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: evt => { startX.current = evt.nativeEvent.pageX; },
    onPanResponderMove: (evt, gesture) => {
      const dx = gesture.dx;
      if (Math.abs(dx) >= 2) onResize?.(item, side, dx);
    },
    onPanResponderRelease: () => { startX.current = 0; }
  });
  const left = useMemo(() => makeHandle("left"), [item.id, width]);
  const right = useMemo(() => makeHandle("right"), [item.id, width]);
  return (
    <View style={[styles.clip, { backgroundColor:tint, width }, selected && styles.selected]}>
      <View {...left.panHandlers} style={styles.trimHandle}><View style={styles.handleLine}/></View>
      <View style={styles.clipBody} onTouchEnd={() => onSelect?.(item)}>
        <Text numberOfLines={1} style={styles.clipText}>{item.name || item.label || (index + 1)}</Text>
        <Text style={styles.duration}>{(duration / 1000).toFixed(1)}s</Text>
      </View>
      <View {...right.panHandlers} style={styles.trimHandle}><View style={styles.handleLine}/></View>
    </View>
  );
}

export default function TimelineTrack({ title, items = [], tint = "#454565", onSelect, selectedId, pixelsPerSecond = 48, onZoomChange, onResize, onEmptyPress }) {
  const pinchStart = useRef(null);
  const initialZoom = useRef(pixelsPerSecond);
  const startPinch = event => {
    const d = distance(event.nativeEvent.touches);
    if (d > 0) { pinchStart.current = d; initialZoom.current = pixelsPerSecond; }
  };
  const movePinch = event => {
    const d = distance(event.nativeEvent.touches);
    if (pinchStart.current && d > 0) onZoomChange?.(Math.max(12, Math.min(240, initialZoom.current * d / pinchStart.current)));
  };
  const endPinch = () => { pinchStart.current = null; };
  return (
    <View style={styles.track}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.timelineArea} onTouchStart={startPinch} onTouchMove={movePinch} onTouchEnd={endPinch} onTouchCancel={endPinch}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items} scrollEventThrottle={16}>
          {items.length ? items.map((item,index) => {
            const duration = title.startsWith("AUDIO")
              ? Math.max(0, (Number(item.trimEndMs ?? item.durationMs) || 0) - (Number(item.trimStartMs) || 0))
              : Math.max(0, Number(item.durationMs) || 0);
            const width = Math.max(18, duration / 1000 * pixelsPerSecond);
            return <TimelineClip key={item.id || index} item={item} index={index} tint={tint} selected={selectedId===item.id} width={width} duration={duration} onSelect={onSelect} onResize={onResize}/>;
          }) : <Text onPress={onEmptyPress} style={styles.empty}>+ Add {title}</Text>}
        </ScrollView>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  track:{minHeight:62,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:"#29283a",paddingHorizontal:7},
  title:{width:76,color:"#aaaabd",fontSize:10,fontWeight:"800"},
  timelineArea:{flex:1,minHeight:58,justifyContent:"center"},
  items:{alignItems:"center",paddingVertical:8,paddingRight:24},
  clip:{height:48,borderRadius:8,flexDirection:"row",alignItems:"stretch",marginRight:4,borderWidth:1,borderColor:"transparent",overflow:"hidden"},
  selected:{borderColor:"#ff4fc8",borderWidth:2},
  clipBody:{flex:1,minWidth:0,justifyContent:"center",paddingHorizontal:4},
  clipText:{color:"#fff",fontSize:10,fontWeight:"800"},
  duration:{color:"#f4d9ef",fontSize:9,marginTop:3},
  trimHandle:{width:9,backgroundColor:"#ff4fc8",alignItems:"center",justifyContent:"center"},
  handleLine:{width:2,height:22,borderRadius:2,backgroundColor:"#fff"},
  empty:{color:"#77778e",fontSize:11,paddingHorizontal:8}
});
