import React from "react";
import { ScrollView, Text, TouchableOpacity, View, StyleSheet } from "react-native";
import { EDITOR_TOOLS } from "../config/toolRegistry";

export default function InlineToolRail({ activeTool, selectedSubTool, onToolPress, onSubToolPress }) {
  return (
    <View style={styles.wrap}>
      <ScrollView removeClippedSubviews={false} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {EDITOR_TOOLS.map(tool => (
          <React.Fragment key={tool.id}>
            <TouchableOpacity onPress={() => onToolPress(tool)} style={[styles.item, activeTool === tool.id && styles.active]}>
              <Text style={[styles.icon, activeTool === tool.id && styles.activeText]}>{tool.icon}</Text>
              <Text style={[styles.label, activeTool === tool.id && styles.activeText]}>{tool.label}</Text>
            </TouchableOpacity>
            {activeTool === tool.id && tool.actions.map(action => (
              <TouchableOpacity key={action.id} onPress={() => onSubToolPress(action)} style={[styles.subItem, selectedSubTool === action.id && styles.subActive]}>
                <Text style={[styles.subText, selectedSubTool === action.id && styles.activeText]}>{action.label}</Text>
              </TouchableOpacity>
            ))}
          </React.Fragment>
        ))}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  wrap:{height:64,backgroundColor:"#08080d",borderTopWidth:1,borderTopColor:"#302d43",justifyContent:"center"},
  row:{alignItems:"center",paddingHorizontal:7},
  item:{height:52,minWidth:57,paddingHorizontal:7,alignItems:"center",justifyContent:"center",borderRadius:9,marginHorizontal:2},
  active:{backgroundColor:"#45223f",borderWidth:1,borderColor:"#ff4fc8"},
  icon:{fontSize:19,color:"#ffffff",fontWeight:"700"},
  label:{fontSize:9,color:"#aaaabd",marginTop:2,fontWeight:"700"},
  activeText:{color:"#ff70d4"},
  subItem:{height:38,paddingHorizontal:11,justifyContent:"center",borderRadius:18,backgroundColor:"#25253a",marginHorizontal:3,borderWidth:1,borderColor:"#39364c"},
  subActive:{backgroundColor:"#59304f",borderColor:"#ff4fc8"},
  subText:{fontSize:10,color:"#ffffff",fontWeight:"700"}
});