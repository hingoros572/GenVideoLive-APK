export function createAudioTrack({ id, uri, name, durationMs, startAtMs = 0 }) {
  if (!uri) throw new Error("Audio file URI zaroori hai.");
  return { id, uri, name: name || "Audio", durationMs: Math.max(0, durationMs || 0),
    startAtMs: Math.max(0, startAtMs), trimStartMs: 0, trimEndMs: Math.max(0, durationMs || 0),
    volume: 1, fadeInMs: 0, fadeOutMs: 0, muted: false };
}
export function updateAudioTrack(track, patch) {
  const next = { ...track, ...patch };
  next.volume = Math.max(0, Math.min(1, Number(next.volume)));
  next.startAtMs = Math.max(0, Number(next.startAtMs) || 0);
  if (next.trimEndMs < next.trimStartMs) throw new Error("Audio trim range durust nahi.");
  return next;
}
export function getAudioTrackEnd(track) {
  return track.startAtMs + Math.max(0, track.trimEndMs - track.trimStartMs);
}
