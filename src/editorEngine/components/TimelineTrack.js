import React from "react";
import { ScrollView, Text, View, StyleSheet, TouchableOpacity } from "react-native";

export default function TimelineTrack({ title, items = [], tint = "#454565", onSelect, selectedId }) {
  return (
    <View style={styles.track}>
      <Text style={styles.title}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items}>
        {items.length ? items.map((item, index) => (
          <TouchableOpacity key={item.id || index} onPress={() => onSelect?.(item)} activeOpacity={0.8}
            style={[styles.clip, { backgroundColor:tint, width:Math.max(62, Math.min(170, (item.durationMs || 3000) / 90)) }, selectedId === item.id && styles.selected]}>
            <Text numberOfLines={1} style={styles.clipText}>{item.name || item.label || (index + 1)}</Text>
          </TouchableOpacity>
        )) : <Text style={styles.empty}>+ Add {title}</Text>}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  track:{height:43,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:"#29283a",paddingHorizontal:7},
  title:{width:76,color:"#aaaabd",fontSize:9,fontWeight:"800"},
  items:{alignItems:"center",gap:4},
  clip:{height:30,borderRadius:5,justifyContent:"center",paddingHorizontal:7,marginRight:4,borderWidth:1,borderColor:"transparent"},
  selected:{borderColor:"#ff4fc8"},
  clipText:{color:"#fff",fontSize:9,fontWeight:"700"},
  empty:{color:"#77778e",fontSize:10,paddingHorizontal:8}
});
