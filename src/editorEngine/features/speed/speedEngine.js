export const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
export function setClipSpeed(clip, speed) {
  const value = Number(speed);
  if (!SPEED_PRESETS.includes(value)) throw new Error("Unsupported speed preset.");
  return { ...clip, speed: value, durationMs: Math.round(clip.durationMs / value) };
}
