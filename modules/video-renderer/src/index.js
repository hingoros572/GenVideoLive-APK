import { requireNativeModule } from "expo-modules-core";

export function isNativeVideoRendererAvailable() {
  try {
    requireNativeModule("VideoRenderer");
    return true;
  } catch (_error) {
    return false;
  }
}

export async function renderVideoComposition(manifest) {
  if (!manifest || !Array.isArray(manifest.clips) || manifest.clips.length === 0) {
    throw new Error("Export manifest mein video clips mojood nahi hain.");
  }
  const audioTracks = Array.isArray(manifest.audioTracks) ? manifest.audioTracks : [];
  if (audioTracks.length > 1) {
    throw new Error("Native Media3 bridge filhal aik background audio track support karta hai.");
  }
  const audio = audioTracks[0];
  if (audio && (Number(audio.timelineStartMs) !== 0 || Number(audio.volume) !== 1 || audio.muted || Number(audio.fadeInMs) > 0 || Number(audio.fadeOutMs) > 0)) {
    throw new Error("Audio offset, volume, mute aur fade processing native renderer mein abhi implement nahi hui.");
  }
  const native = requireNativeModule("VideoRenderer");
  return native.exportComposition(
    manifest.clips.map((clip) => ({
      uri: clip.uri,
      sourceStartMs: clip.sourceStartMs,
      sourceEndMs: clip.sourceEndMs,
      timelineStartMs: clip.timelineStartMs,
      durationMs: clip.durationMs,
      speed: clip.speed ?? 1,
      videoEffect: clip.videoEffect || null,
      videoAnimation: clip.videoAnimation || null,
      colorAdjustments: clip.colorAdjustments || {}
    })),
    audio?.uri || null,
    "gen_video_export",
    (manifest.visualLayers || []).filter((layer) => layer.enabled !== false)
  );
}

export function cancelNativeVideoExport() {
  const native = requireNativeModule("VideoRenderer");
  return native.cancelExport();
}

export async function extractAudioFromVideo(uri, name = "gallery_audio") {
  if (!uri) throw new Error("Video URI missing hai.");
  const native = requireNativeModule("VideoRenderer");
  return native.extractAudioFromVideo(uri, name);
}
