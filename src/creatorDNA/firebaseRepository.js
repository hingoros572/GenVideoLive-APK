import { createCreatorDnaRecord } from "./identity";
import { normalizeCreatorDnaRecord } from "./evolution";

function getDnaUrl(databaseUrl, uid, token) {
  if (!databaseUrl || !uid || !token) throw new Error("Creator DNA ke liye Firebase session zaroori hai.");
  return `${databaseUrl.replace(/\/$/, "")}/creatorDNA/${encodeURIComponent(uid)}.json?auth=${encodeURIComponent(token)}`;
}

async function readRecord(url) {
  const response = await fetch(url, { headers: { "X-Firebase-ETag": "true" } });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error || "Creator DNA load nahi ho saka.");
  return { data, etag: response.headers.get("ETag") };
}

export async function loadOrCreateCreatorDna({ databaseUrl, user, username }) {
  if (!user?.id || !user?.token) throw new Error("Login session available nahi hai.");
  const url = getDnaUrl(databaseUrl, user.id, user.token);
  const existing = await readRecord(url);
  if (existing.data) return normalizeCreatorDnaRecord(existing.data);

  const fresh = createCreatorDnaRecord({ firebaseUid: user.id, username });
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "if-match": existing.etag || "null_etag" },
    body: JSON.stringify(fresh)
  });
  const saved = await response.json();
  if (response.ok) return normalizeCreatorDnaRecord(saved || fresh);

  // Another device may have created the identity at the same time. Read its record instead of overwriting it.
  if (response.status === 412) {
    const latest = await readRecord(url);
    if (latest.data) return normalizeCreatorDnaRecord(latest.data);
  }
  throw new Error(saved?.error || "Creator DNA save nahi ho saka.");
}

export async function updateCreatorDna({ databaseUrl, user, patch }) {
  if (!user?.id || !user?.token) throw new Error("Login session available nahi hai.");
  const url = getDnaUrl(databaseUrl, user.id, user.token);
  const current = await readRecord(url);
  if (!current.data) throw new Error("Creator DNA pehle initialize karein.");
  const safePatch = patch && typeof patch === "object" ? patch : {};
  const next = {
    ...current.data,
    privacy: { ...current.data.privacy, ...(safePatch.privacy || {}) },
    signature: { ...current.data.signature, ...(safePatch.signature || {}) },
    updatedAt: Date.now()
  };
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "if-match": current.etag || "null_etag" },
    body: JSON.stringify(next)
  });
  const saved = await response.json();
  if (!response.ok) throw new Error(saved?.error || "Creator DNA settings save nahi huin.");
  return normalizeCreatorDnaRecord(saved || next);
}