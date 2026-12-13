import React, { useRef } from "react";
import { ScrollView, Text, View, StyleSheet } from "react-native";

const distance = touches => {
  if (!touches || touches.length < 2) return 0;
  const dx = touches[0].pageX - touches[1].pageX;
  const dy = touches[0].pageY - touches[1].pageY;
  return Math.sqrt(dx * dx + dy * dy);
};

export default function TimelineTrack({ title, items = [], tint = "#454565", onSelect, selectedId, pixelsPerSecond = 48, onZoomChange }) {
  const pinchStart = useRef(null);
  const initialZoom = useRef(pixelsPerSecond);
  const lastZoom = useRef(pixelsPerSecond);
  const startPinch = event => {
    const d = distance(event.nativeEvent.touches);
    if (d > 0) { pinchStart.current = d; initialZoom.current = lastZoom.current; }
  };
  const movePinch = event => {
    const d = distance(event.nativeEvent.touches);
    if (pinchStart.current && d > 0) {
      const next = Math.max(12, Math.min(240, initialZoom.current * d / pinchStart.current));
      lastZoom.current = next;
      onZoomChange?.(next);
    }
  };
  const endPinch = () => { pinchStart.current = null; };
  return (
    <View style={styles.track}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.timelineArea} onTouchStart={startPinch} onTouchMove={movePinch} onTouchEnd={endPinch} onTouchCancel={endPinch}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items} scrollEventThrottle={16}>
          {items.length ? items.map((item, index) => {
            const duration = Math.max(500, Number(item.durationMs) || 3000);
            const width = Math.max(44, duration / 1000 * pixelsPerSecond);
            return (
              <View key={item.id || index} onTouchEnd={() => onSelect?.(item)}
                style={[styles.clip, { backgroundColor:tint, width }, selectedId === item.id && styles.selected]}>
                <Text numberOfLines={1} style={styles.clipText}>{item.name || item.label || (index + 1)}</Text>
                <Text style={styles.duration}>{(duration / 1000).toFixed(1)}s</Text>
              </View>
            );
          }) : <Text style={styles.empty}>+ Add {title}</Text>}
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
  clip:{height:46,borderRadius:8,justifyContent:"center",paddingHorizontal:9,marginRight:4,borderWidth:1,borderColor:"transparent"},
  selected:{borderColor:"#ff4fc8",borderWidth:2},
  clipText:{color:"#fff",fontSize:10,fontWeight:"800"},
  duration:{color:"#f4d9ef",fontSize:9,marginTop:3},
  empty:{color:"#77778e",fontSize:11,paddingHorizontal:8}
});
