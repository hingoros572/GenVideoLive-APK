export const DNA_LEVELS = [
  { level: 1, name: "Spark", minXp: 0 },
  { level: 2, name: "Pulse", minXp: 100 },
  { level: 3, name: "Orbit", minXp: 300 },
  { level: 4, name: "Nova", minXp: 700 },
  { level: 5, name: "Supernova", minXp: 1500 },
  { level: 6, name: "Cosmic Icon", minXp: 3000 }
];

export function getDnaEvolution(xpValue) {
  const xp = Math.max(0, Math.floor(Number(xpValue) || 0));
  let current = DNA_LEVELS[0];
  let next = null;
  for (let i = 0; i < DNA_LEVELS.length; i += 1) {
    if (xp >= DNA_LEVELS[i].minXp) current = DNA_LEVELS[i];
    else { next = DNA_LEVELS[i]; break; }
  }
  return {
    xp,
    level: current.level,
    stage: current.name,
    nextLevel: next ? next.level : null,
    xpForNextLevel: next ? next.minXp : null,
    progress: next ? Math.min(1, (xp - current.minXp) / (next.minXp - current.minXp)) : 1
  };
}

export function normalizeCreatorDnaRecord(record) {
  if (!record || typeof record !== "object" || !record.dnaId || !record.identity) return null;
  const evolution = getDnaEvolution(record.evolution?.xp);
  return {
    ...record,
    schemaVersion: Number(record.schemaVersion) || 1,
    evolution: {
      ...record.evolution,
      ...evolution,
      totalPublishedVideos: Math.max(0, Number(record.evolution?.totalPublishedVideos) || 0),
      collaborations: Math.max(0, Number(record.evolution?.collaborations) || 0)
    },
    privacy: { showDnaBadge: true, showEvolution: true, ...(record.privacy || {}) },
    signature: { enabled: false, styleVersion: 1, ...(record.signature || {}) }
  };
}
