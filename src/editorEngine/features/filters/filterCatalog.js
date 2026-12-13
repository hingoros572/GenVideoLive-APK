export const FILTER_PRESETS = [
  { id:"original", label:"Original", values:{} },
  { id:"cinema", label:"Cinema", values:{ contrast:12, saturation:-8, temperature:5 } },
  { id:"vivid", label:"Vivid", values:{ contrast:8, saturation:24 } },
  { id:"warm", label:"Warm", values:{ temperature:18, saturation:8 } },
  { id:"mono", label:"Mono", values:{ saturation:-100, contrast:10 } },
  { id:"fade", label:"Fade", values:{ contrast:-12, saturation:-10, brightness:5 } }
];
export function applyFilterPreset(preset, strength = 100) {
  const amount = Math.max(0, Math.min(100, strength)) / 100;
  return Object.fromEntries(Object.entries(preset.values).map(([key, value]) => [key, value * amount]));
}
