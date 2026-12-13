export const DEFAULT_ADJUSTMENTS = Object.freeze({ brightness: 0, contrast: 0, saturation: 0, sharpness: 0, temperature: 0, tint: 0 });
export function updateAdjustment(current, key, value) {
  if (!(key in DEFAULT_ADJUSTMENTS)) throw new Error("Unknown adjustment: " + key);
  return { ...current, [key]: Math.max(-100, Math.min(100, Number(value) || 0)) };
}
