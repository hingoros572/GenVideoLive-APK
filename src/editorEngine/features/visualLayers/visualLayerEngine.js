export const VISUAL_LAYER_CATEGORIES = Object.freeze([
  { id:"adjustment", label:"ADJUSTMENT", tint:"#d69b43", tools:["brightness","contrast","saturation","sharpness"] },
  { id:"color", label:"COLOR GRADING", tint:"#a879e8", tools:["temperature","tint","hue","vibrance"] },
  { id:"lighting", label:"LIGHTING", tint:"#e7b94b", tools:["exposure","highlights","shadows","glow"] },
  { id:"effects", label:"EFFECTS", tint:"#ff4fc8", tools:["blur","vignette","grain","glitch","lensFlare"] },
  { id:"filters", label:"FILTERS", tint:"#4ca9e8", tools:["cinema","vivid","warm","mono","fade"] }
]);
export const VISUAL_LAYER_DEFAULTS = Object.freeze({ intensity:100, enabled:true });
export function createVisualLayer({id,category,toolId,startMs=0,endMs,intensity=100,settings={},thumbnailUri=null}) {
  const categoryInfo=VISUAL_LAYER_CATEGORIES.find(item=>item.id===category);
  if(!categoryInfo) throw new Error("Unknown visual layer category: "+category);
  const start=Math.max(0,Number(startMs)||0), end=Number(endMs);
  if(!Number.isFinite(end)||end<=start) throw new Error("Visual layer duration must be greater than zero.");
  if(!categoryInfo.tools.includes(toolId)) throw new Error("Tool does not belong to the selected visual category.");
  return {id:String(id),category,toolId,startMs:start,endMs:end,intensity:Math.max(0,Math.min(100,Number(intensity)||0)),settings:{...settings},thumbnailUri,enabled:true};
}
export function updateVisualLayer(layer,patch) {
  const next={...layer,...patch};
  if(Number(next.endMs)<=Number(next.startMs)) throw new Error("Visual layer duration must be greater than zero.");
  return {...next,intensity:Math.max(0,Math.min(100,Number(next.intensity)||0)),settings:{...(next.settings||{})}};
}
export function moveVisualLayer(layer,deltaMs,totalDurationMs) {
  const duration=layer.endMs-layer.startMs, start=Math.max(0,Math.min(Math.max(0,totalDurationMs-duration),layer.startMs+deltaMs));
  return {...layer,startMs:start,endMs:start+duration};
}
export function trimVisualLayer(layer,edge,deltaMs,totalDurationMs) {
  const minDuration=100, next={...layer};
  if(edge==="left") next.startMs=Math.max(0,Math.min(layer.endMs-minDuration,layer.startMs+deltaMs));
  else next.endMs=Math.min(totalDurationMs,Math.max(layer.startMs+minDuration,layer.endMs+deltaMs));
  return next;
}
