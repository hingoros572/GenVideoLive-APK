export function splitClip(clip, splitAtMs) {
  if (!clip?.uri || splitAtMs <= 0 || splitAtMs >= clip.durationMs) throw new Error("Split point clip ke andar hona chahiye.");
  const sourceStart = clip.sourceStartMs || 0;
  const leftDuration = splitAtMs;
  const rightDuration = clip.durationMs - splitAtMs;
  return [
    { ...clip, id: clip.id + "_a_" + splitAtMs, durationMs: leftDuration },
    { ...clip, id: clip.id + "_b_" + splitAtMs, sourceStartMs: sourceStart + splitAtMs, durationMs: rightDuration }
  ];
}

export function trimClip(clip, startMs, endMs) {
  if (!clip || startMs < 0 || endMs <= startMs || endMs > clip.durationMs) throw new Error("Trim range durust nahi.");
  return { ...clip, sourceStartMs: (clip.sourceStartMs || 0) + startMs, durationMs: endMs - startMs };
}

export function duplicateClip(clip, newId) { return { ...clip, id: newId }; }
