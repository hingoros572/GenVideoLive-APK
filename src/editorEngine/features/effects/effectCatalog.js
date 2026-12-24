export const EFFECT_CATEGORIES = [
  { id: "basic", title: "Basic", effects: ["Blur", "Glow", "Vignette", "Grain"] },
  { id: "light", title: "Light", effects: ["Flash", "Lens Flare", "Light Leak", "Flicker"] },
  { id: "motion", title: "Motion", effects: ["Shake", "Zoom", "Pulse", "Motion Blur"] },
  { id: "glitch", title: "Glitch", effects: ["RGB Split", "Digital Glitch", "Distortion"] }
];
export function createEffectLayer(id, effectId, startMs, endMs, settings = {}) {
  if (endMs <= startMs) throw new Error("Effect duration durust nahi.");
  return { id, effectId, startMs, endMs, settings, enabled: true };
}
