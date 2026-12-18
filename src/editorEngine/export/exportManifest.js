// Normalizes editor state into a renderer-neutral MP4 job description.
// This does not render media; a native Android renderer must consume this manifest.
import { getAudioTimelineRange } from "../features/audio/audioTimeline";

const finiteNonNegative = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : fallback;
};

export function buildExportManifest(state, options = {}) {
  const clips = Array.isArray(state?.clips) ? state.clips : [];
  const audioTracks = Array.isArray(state?.audioTracks) ? state.audioTracks : [];
  if (!clips.length) throw new Error("Export se pehle kam az kam aik video add karein.");

  let cursor = 0;
  const normalizedClips = clips.map((clip, index) => {
    if (!clip?.uri) throw new Error("Video clip " + (index + 1) + " ka source URI missing hai.");
    const durationMs = finiteNonNegative(clip.durationMs);
    if (!durationMs) throw new Error("Video clip " + (index + 1) + " ki duration maloom nahi. Gallery se dobara select karein.");
    const sourceStartMs = finiteNonNegative(clip.sourceStartMs);
    const item = {
      id: String(clip.id || "clip_" + index),
      uri: clip.uri,
      timelineStartMs: cursor,
      timelineEndMs: cursor + durationMs,
      sourceStartMs,
      sourceEndMs: sourceStartMs + durationMs,
      durationMs,
      speed: Math.max(0.1, finiteNonNegative(clip.speed, 1) || 1),
      width: finiteNonNegative(clip.width),
      height: finiteNonNegative(clip.height),
      videoEffect: clip.videoEffect || null,
      videoAnimation: clip.videoAnimation || null,
      colorAdjustments: clip.colorAdjustments || {}
    };
    cursor += durationMs;
    return item;
  });

  const normalizedAudio = audioTracks.map((track, index) => {
    if (!track?.uri) throw new Error("Audio track " + (index + 1) + " ka source URI missing hai.");
    const durationMs = finiteNonNegative(track.durationMs);
    const trimStartMs = finiteNonNegative(track.trimStartMs);
    const trimEndMs = Math.min(durationMs, finiteNonNegative(track.trimEndMs ?? durationMs));
    if (!durationMs || trimEndMs <= trimStartMs) throw new Error("Audio track " + (index + 1) + " ki trim/duration range durust nahi.");
    const range = getAudioTimelineRange({ ...track, durationMs, trimStartMs, trimEndMs });
    const fadeInMs = Math.min(trimEndMs - trimStartMs, finiteNonNegative(track.fadeInMs));
    const fadeOutMs = Math.min(trimEndMs - trimStartMs - fadeInMs, finiteNonNegative(track.fadeOutMs));
    return {
      id: String(track.id || "audio_" + index),
      uri: track.uri,
      timelineStartMs: range.startMs,
      timelineEndMs: range.endMs,
      sourceStartMs: trimStartMs,
      sourceEndMs: trimEndMs,
      durationMs: trimEndMs - trimStartMs,
      volume: Number.isFinite(Number(track.volume ?? 1)) ? Math.max(0, Math.min(1, Number(track.volume ?? 1))) : 1,
      muted: Boolean(track.muted),
      fadeInMs,
      fadeOutMs
    };
  });

  const resolution = options.resolution || "1080p";
  const dimensions = { "720p": { width: 1280, height: 720 }, "1080p": { width: 1920, height: 1080 }, "4k": { width: 3840, height: 2160 } };
  if (!dimensions[resolution]) throw new Error("Export resolution 720p, 1080p ya 4K honi chahiye.");
  return {
    schemaVersion: 1,
    container: "mp4",
    videoCodec: "h264",
    audioCodec: "aac",
    resolution,
    output: dimensions[resolution],
    durationMs: cursor,
    clips: normalizedClips,
    audioTracks: normalizedAudio,\n    visualLayers: (Array.isArray(state?.visualLayers) ? state.visualLayers : []).map(layer => ({ id:String(layer.id), category:layer.category, toolId:layer.toolId, startMs:finiteNonNegative(layer.startMs), endMs:finiteNonNegative(layer.endMs), intensity:Math.max(0,Math.min(100,Number(layer.intensity)||0)), settings:layer.settings||{}, enabled:layer.enabled!==false })),
    createdAt: new Date().toISOString()
  };
}