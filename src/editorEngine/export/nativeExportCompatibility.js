// Preflight gate for the future Android Media3 renderer.
// This reports native work that must be implemented before a job can be exported.
export function inspectNativeExportCompatibility(manifest) {
  const requirements = [];
  const audioTracks = Array.isArray(manifest?.audioTracks) ? manifest.audioTracks : [];
  const clips = Array.isArray(manifest?.clips) ? manifest.clips : [];
  const visualLayers = Array.isArray(manifest?.visualLayers) ? manifest.visualLayers : [];
  const unsupportedVisualTools = new Set(["vignette","grain","glitch"]);
  visualLayers.forEach((layer) => {
    if (unsupportedVisualTools.has(layer.toolId)) requirements.push({
      code: "VISUAL_EFFECT_NOT_SUPPORTED",
      message: "Effect " + layer.toolId + " ka dedicated native shader abhi available nahi; is layer ko remove ya replace karein.",
      layerId: layer.id,
      toolId: layer.toolId
    });
  });

  if (audioTracks.length > 1) {
    requirements.push({
      code: "AUDIO_PREMIX_REQUIRED",
      message: "Multiple audio tracks ko MP4 export se pehle aik mixed PCM/AAC stream mein combine karna hoga.",
      trackIds: audioTracks.map((track) => track.id)
    });
  }

  audioTracks.forEach((track) => {
    if (Number(track.timelineStartMs) > 0) {
      requirements.push({
        code: "AUDIO_TIMELINE_OFFSET_REQUIRED",
        message: "Audio track " + track.id + " ke start offset ko render timeline mein apply karna hoga.",
        trackId: track.id
      });
    }
    if (Number(track.fadeInMs) > 0 || Number(track.fadeOutMs) > 0) {
      requirements.push({
        code: "AUDIO_FADE_PROCESSING_REQUIRED",
        message: "Audio track " + track.id + " ke fade in/out ko native audio processing mein apply karna hoga.",
        trackId: track.id
      });
    }
    if (track.muted || Number(track.volume) !== 1) {
      requirements.push({
        code: "AUDIO_GAIN_PROCESSING_REQUIRED",
        message: "Audio track " + track.id + " ka mute/volume native render mein apply karna hoga.",
        trackId: track.id
      });
    }
  });

  clips.forEach((clip) => {
    if (clip.videoEffect?.id === "vignette") {
      requirements.push({ code:"VIGNETTE_SHADER_REQUIRED", message:"Vignette effect ka dedicated shader abhi native renderer mein available nahi.", clipId:clip.id });
    }
    const adjustments = clip.colorAdjustments || {};
    if (["sharpness","highlights","shadows"].some((key) => Number(adjustments[key]) !== 0)) {
      requirements.push({ code:"ADVANCED_COLOR_PROCESSING_REQUIRED", message:"Sharpness, Highlights aur Shadows ke selected controls ke liye dedicated native shader abhi baqi hai.", clipId:clip.id });
    }
  });

  return {
    renderer: "androidx-media3-transformer",
    ready: requirements.length === 0,
    requirements,
    notes: [
      "Media3 Composition output mein aik video track aur aik audio track hota hai.",
      "Media3 Composition mein audio/video crossfade abhi supported nahi.",
      "4K export device encoder support aur available memory par depend karega."
    ]
  };
}

export function assertNativeExportCompatible(manifest) {
  const report = inspectNativeExportCompatibility(manifest);
  if (!report.ready) {
    const error = new Error("Native export ke liye kuch processing abhi implement karni baqi hai.");
    error.code = "NATIVE_EXPORT_REQUIREMENTS_PENDING";
    error.report = report;
    throw error;
  }
  return report;
}