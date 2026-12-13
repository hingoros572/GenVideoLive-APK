export const EDITOR_TOOLS = [
  { id: "cut", label: "Cut", icon: "✂", actions: [{id:"split",label:"Split"},{id:"trim",label:"Trim"},{id:"duplicate",label:"Copy"},{id:"delete",label:"Delete"},{id:"merge",label:"Merge"}] },
  { id: "audio", label: "Audio", icon: "♫", actions: [{id:"library",label:"Audio Library"},{id:"addAudio",label:"Device Audio"},{id:"multiAudio",label:"Multi Audio"},{id:"audioTrim",label:"Trim"},{id:"volume",label:"Volume"},{id:"fade",label:"Fade"},{id:"sync",label:"Sync"}] },
  { id: "adjust", label: "Adjust", icon: "☼", actions: [{id:"brightness",label:"Brightness"},{id:"contrast",label:"Contrast"},{id:"saturation",label:"Saturation"},{id:"sharpness",label:"Sharpness"}] },
  { id: "effects", label: "Effects", icon: "✧", actions: [{id:"videoEffects",label:"Effects"},{id:"motion",label:"Motion"},{id:"animation",label:"Animation"},{id:"transitions",label:"Transitions"}] },
  { id: "text", label: "Text", icon: "T", actions: [{id:"addText",label:"Add Text"},{id:"font",label:"Font"},{id:"color",label:"Color"},{id:"textAnimation",label:"Animation"},{id:"captions",label:"Captions"}] },
  { id: "filters", label: "Filters", icon: "◐", actions: [{id:"filterList",label:"Filter"},{id:"filterStrength",label:"Strength"}] },
  { id: "speed", label: "Speed", icon: "↗", actions: [{id:"slow",label:"Slow"},{id:"fast",label:"Fast"},{id:"reverse",label:"Reverse"}] },
  { id: "overlay", label: "Overlay", icon: "▧", actions: [{id:"photoOverlay",label:"Photo"},{id:"videoOverlay",label:"Video"},{id:"stickers",label:"Stickers"},{id:"layers",label:"Layers"}] },
  { id: "crop", label: "Crop", icon: "⌗", actions: [{id:"cropVideo",label:"Crop"},{id:"rotate",label:"Rotate"},{id:"flip",label:"Flip"},{id:"resize",label:"Resize"}] }
];
