const DNA_PALETTES = [
  { name: "Solar Crown", primary: "#e7b94b", secondary: "#ff315f", accent: "#ff4fc8" },
  { name: "Neon Pulse", primary: "#38d996", secondary: "#25f4ee", accent: "#7b61ff" },
  { name: "Royal Flame", primary: "#ff4fc8", secondary: "#ff315f", accent: "#e7b94b" },
  { name: "Ocean Signal", primary: "#25f4ee", secondary: "#477bff", accent: "#38d996" },
  { name: "Violet Orbit", primary: "#a78bfa", secondary: "#ff4fc8", accent: "#25f4ee" }
];

function hash32(value, seed) {
  let hash = seed >>> 0;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function toHex(value) {
  return (value >>> 0).toString(16).padStart(8, "0");
}

export function createCreatorDnaId(firebaseUid) {
  if (typeof firebaseUid !== "string" || !firebaseUid.trim()) {
    throw new Error("Creator DNA ke liye valid account ID zaroori hai.");
  }
  const uid = firebaseUid.trim();
  return `GVDNA-${toHex(hash32(uid, 0x811c9dc5))}${toHex(hash32(uid, 0x9e3779b9))}`.toUpperCase();
}

export function createCreatorDnaRecord({ firebaseUid, username, now = Date.now() }) {
  const dnaId = createCreatorDnaId(firebaseUid);
  const seed = hash32(firebaseUid, 0x27d4eb2d);
  const palette = DNA_PALETTES[seed % DNA_PALETTES.length];
  return {
    schemaVersion: 1,
    dnaId,
    ownerUid: firebaseUid,
    displayName: typeof username === "string" ? username.trim().slice(0, 40) : "Creator",
    createdAt: now,
    updatedAt: now,
    identity: {
      avatarSeed: seed.toString(16).padStart(8, "0"),
      signatureSeed: toHex(hash32(firebaseUid, 0x165667b1)),
      pattern: seed % 8,
      palette
    },
    evolution: { xp: 0, level: 1, stage: "Spark", totalPublishedVideos: 0, collaborations: 0 },
    privacy: { showDnaBadge: true, showEvolution: true },
    signature: { enabled: false, styleVersion: 1 }
  };
}

export function buildVideoDnaMetadata(record) {
  if (!record || !record.dnaId || !record.identity) {
    throw new Error("Creator DNA record mukammal nahi hai.");
  }
  return {
    creatorDnaId: record.dnaId,
    creatorDnaVersion: record.schemaVersion || 1,
    signatureSeed: record.identity.signatureSeed,
    signaturePattern: record.identity.pattern,
    signaturePalette: record.identity.palette?.name || "Creator Original",
    signatureEnabled: record.signature?.enabled === true,
    showDnaBadge: record.privacy?.showDnaBadge !== false,
    showEvolution: record.privacy?.showEvolution !== false
  };
}

export { DNA_PALETTES };
