// Audio timeline helpers. All times are milliseconds on the editor timeline.
export function trimAudioTrack(track, startMs, endMs) {
  const duration = Math.max(0, Number(track.durationMs) || 0);
  const start = Math.max(0, Math.min(duration, Number(startMs) || 0));
  const end = Math.max(start, Math.min(duration, Number(endMs) || 0));
  if (end <= start) throw new Error("Audio trim range durust nahi.");
  return { ...track, trimStartMs: start, trimEndMs: end };
}

export function setAudioFade(track, fadeInMs, fadeOutMs) {
  const length = Math.max(0, (track.trimEndMs ?? track.durationMs) - (track.trimStartMs || 0));
  const fadeIn = Math.max(0, Math.min(length, Number(fadeInMs) || 0));
  const fadeOut = Math.max(0, Math.min(length, Number(fadeOutMs) || 0));
  if (fadeIn + fadeOut > length) throw new Error("Fade duration audio clip se zyada nahi ho sakti.");
  return { ...track, fadeInMs: fadeIn, fadeOutMs: fadeOut };
}

export function setAudioGain(track, volume) {
  return { ...track, volume: Math.max(0, Math.min(1, Number(volume) || 0)) };
}

export function setAudioTimelineStart(track, startAtMs) {
  return { ...track, startAtMs: Math.max(0, Number(startAtMs) || 0) };
}

export function getAudioTimelineRange(track) {
  const start = Math.max(0, Number(track.startAtMs) || 0);
  const trimStart = Math.max(0, Number(track.trimStartMs) || 0);
  const trimEnd = Math.max(trimStart, Number(track.trimEndMs ?? track.durationMs) || 0);
  return { startMs: start, endMs: start + trimEnd - trimStart };
}

// Gain envelope for a renderer: returns a normalized gain at a source-relative time.
export function getAudioGainAt(track, sourceTimeMs) {
  if (track.muted) return 0;
  const volume = Math.max(0, Math.min(1, Number(track.volume ?? 1)));
  const start = Number(track.trimStartMs) || 0;
  const end = Number(track.trimEndMs ?? track.durationMs) || 0;
  const time = Number(sourceTimeMs) || 0;
  if (time < start || time > end) return 0;
  const fadeIn = Math.max(0, Number(track.fadeInMs) || 0);
  const fadeOut = Math.max(0, Number(track.fadeOutMs) || 0);
  const fadeInGain = fadeIn ? Math.min(1, (time - start) / fadeIn) : 1;
  const fadeOutGain = fadeOut ? Math.min(1, (end - time) / fadeOut) : 1;
  return volume * Math.max(0, Math.min(fadeInGain, fadeOutGain));
}

export function splitAudioTrackAt(track, sourceSplitMs, newId) {
  const start = Math.max(0, Number(track.trimStartMs) || 0);
  const end = Math.max(start, Number(track.trimEndMs ?? track.durationMs) || 0);
  const split = Number(sourceSplitMs);
  if (!Number.isFinite(split) || split <= start || split >= end) {
    throw new Error("Audio split point selected audio ke darmiyan hona chahiye.");
  }
  const timelineStart = Math.max(0, Number(track.startAtMs) || 0);
  const left = {
    ...track,
    id: String(track.id) + "_a_" + Math.round(split),
    trimStartMs: start,
    trimEndMs: split
  };
  const right = {
    ...track,
    id: newId,
    name: (track.name || "Audio") + " (2)",
    startAtMs: timelineStart + (split - start),
    trimStartMs: split,
    trimEndMs: end
  };
  return [left, right];
}
