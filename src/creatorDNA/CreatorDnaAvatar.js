import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

const DEFAULT_PALETTE = {
  primary: "#e7b94b",
  secondary: "#ff315f",
  accent: "#ff4fc8"
};

function seedNumber(seed) {
  const parsed = parseInt(String(seed || "0").replace(/[^0-9a-f]/gi, "").slice(0, 8), 16);
  return Number.isFinite(parsed) ? parsed >>> 0 : 0;
}

/**
 * Deterministic animated Creator DNA emblem.
 * The same avatarSeed/palette always renders the same visual identity.
 */
export default function CreatorDnaAvatar({
  avatarSeed,
  palette = DEFAULT_PALETTE,
  size = 88,
  label = "DNA",
  animated = true
}) {
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const safePalette = palette || DEFAULT_PALETTE;
  const seed = seedNumber(avatarSeed);
  const nodeAngles = useMemo(
    () => Array.from({ length: 6 }, (_, index) => ((index * 60) + (seed % 29)) * Math.PI / 180),
    [seed]
  );

  useEffect(() => {
    if (!animated) return undefined;
    const rotation = Animated.loop(Animated.timing(spin, {
      toValue: 1, duration: 12000, easing: Easing.linear, useNativeDriver: true
    }));
    const breathing = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 1250, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 1250, easing: Easing.inOut(Easing.ease), useNativeDriver: true })
    ]));
    rotation.start();
    breathing.start();
    return () => { rotation.stop(); breathing.stop(); };
  }, [animated, pulse, spin]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const counterRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-360deg"] });
  const glowScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.045] });
  const orbitSize = size * 0.78;
  const nodeSize = Math.max(5, size * 0.085);

  return (
    <View style={[styles.root, { width: size, height: size }]}>
      <Animated.View style={[
        styles.orbit,
        {
          width: orbitSize, height: orbitSize, borderRadius: orbitSize / 2,
          borderColor: safePalette.secondary || DEFAULT_PALETTE.secondary,
          transform: [{ rotate }]
        }
      ]}>
        {nodeAngles.map((angle, index) => {
          const radius = orbitSize / 2 - nodeSize / 2;
          const left = orbitSize / 2 + Math.cos(angle) * radius - nodeSize / 2;
          const top = orbitSize / 2 + Math.sin(angle) * radius - nodeSize / 2;
          return (
            <Animated.View key={index} style={[
              styles.node,
              {
                width: nodeSize, height: nodeSize, borderRadius: nodeSize / 2,
                left, top,
                backgroundColor: index % 2 ? safePalette.accent : safePalette.primary
              }
            ]} />
          );
        })}
      </Animated.View>
      <Animated.View style={[
        styles.core,
        {
          width: size * 0.48, height: size * 0.48, borderRadius: size * 0.24,
          borderColor: safePalette.primary,
          transform: [{ scale: animated ? glowScale : 1 }]
        }
      ]}>
        <Animated.View style={[
          styles.innerRing,
          {
            borderColor: safePalette.accent,
            transform: [{ rotate: counterRotate }]
          }
        ]}>
          <View style={[styles.center, { backgroundColor: safePalette.secondary || DEFAULT_PALETTE.secondary }]}>
            <Text style={[styles.label, { fontSize: Math.max(9, size * 0.15) }]}>{label}</Text>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", justifyContent: "center" },
  orbit: { position: "absolute", borderWidth: 1.5, borderStyle: "dashed", opacity: 0.95 },
  node: { position: "absolute", borderWidth: 1, borderColor: "rgba(255,255,255,0.75)" },
  core: {
    alignItems: "center", justifyContent: "center",
    borderWidth: 2, backgroundColor: "rgba(18,16,31,0.94)",
    shadowColor: "#ff4fc8", shadowOpacity: 0.45, shadowRadius: 10, elevation: 7
  },
  innerRing: {
    width: "78%", height: "78%", borderRadius: 999, borderWidth: 1.5,
    alignItems: "center", justifyContent: "center", padding: 3
  },
  center: {
    width: "100%", height: "100%", borderRadius: 999,
    alignItems: "center", justifyContent: "center"
  },
  label: { color: "#ffffff", fontWeight: "900", letterSpacing: 0.7 }
});
