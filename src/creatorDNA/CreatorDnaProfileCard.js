import React from "react";
import { StyleSheet, Text, View } from "react-native";
import CreatorDnaAvatar from "./CreatorDnaAvatar";
import { getDnaEvolution } from "./evolution";

/**
 * Profile-ready Creator DNA card.
 * Pass the authenticated creator's loaded DNA record; never pass another user's private record.
 */
export default function CreatorDnaProfileCard({
  record,
  compact = false,
  onPress
}) {
  if (!record?.dnaId || !record?.identity) return null;
  const evolution = getDnaEvolution(record.evolution?.xp);
  const palette = record.identity.palette || {};
  const nextXp = evolution.xpForNextLevel;
  const progressPercent = Math.round(evolution.progress * 100);

  return (
    <View style={[styles.card, compact && styles.compact]}>
      <View style={styles.top}>
        <CreatorDnaAvatar
          avatarSeed={record.identity.avatarSeed}
          palette={palette}
          size={compact ? 54 : 70}
          label="DNA"
        />
        <View style={styles.copy}>
          <Text style={styles.eyebrow}>GEN VIDEO LIVE • CREATOR DNA</Text>
          <Text style={styles.stage}>{evolution.stage}</Text>
          <Text style={styles.id} numberOfLines={1}>{record.dnaId}</Text>
        </View>
        <View style={styles.levelPill}>
          <Text style={styles.levelText}>LV {evolution.level}</Text>
        </View>
      </View>
      {record.privacy?.showEvolution !== false ? (
        <View style={styles.progressArea}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressLabel}>DNA EVOLUTION</Text>
            <Text style={styles.xp}>{evolution.xp} XP</Text>
          </View>
          <View style={styles.track}>
            <View style={[
              styles.fill,
              { width: progressPercent + "%", backgroundColor: palette.primary || "#e7b94b" }
            ]} />
          </View>
          <Text style={styles.next}>
            {nextXp === null ? "Maximum evolution reached" : (nextXp - evolution.xp) + " XP to next level"}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 14,
    marginVertical: 10,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,79,200,0.42)",
    backgroundColor: "#1c1c2b"
  },
  compact: { padding: 10, marginVertical: 6 },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  copy: { flex: 1, minWidth: 0 },
  eyebrow: { color: "#ff4fc8", fontSize: 8, fontWeight: "900", letterSpacing: 1 },
  stage: { color: "#ffffff", fontSize: 17, fontWeight: "900", marginTop: 3 },
  id: { color: "#aaaabd", fontSize: 9, marginTop: 4, letterSpacing: 0.45 },
  levelPill: {
    paddingHorizontal: 9, paddingVertical: 6, borderRadius: 12,
    backgroundColor: "rgba(231,185,75,0.15)", borderWidth: 1, borderColor: "#e7b94b"
  },
  levelText: { color: "#e7b94b", fontSize: 10, fontWeight: "900" },
  progressArea: { marginTop: 13 },
  progressHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  progressLabel: { color: "#aaaabd", fontSize: 9, fontWeight: "900", letterSpacing: 0.8 },
  xp: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
  track: { height: 6, borderRadius: 4, overflow: "hidden", backgroundColor: "#353548", marginTop: 7 },
  fill: { height: "100%", borderRadius: 4 },
  next: { color: "#aaaabd", fontSize: 9, marginTop: 6 }
});
