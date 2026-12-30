const CREATOR_DNA_API = "https://gen-live-background-api.vercel.app/api/creator-dna";

async function callCreatorDnaApi(user, payload = {}) {
  if (!user?.token) throw new Error("Login session available nahi hai.");
  const response = await fetch(CREATOR_DNA_API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + user.token
    },
    body: JSON.stringify(payload)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(body.error || "Creator DNA server request failed."));
  return body;
}

export async function loadOrCreateCreatorDna({ user }) {
  const result = await callCreatorDnaApi(user, { action: "profile" });
  if (!result.record) throw new Error("Creator DNA record server se nahi mila.");
  return result.record;
}

export async function updateCreatorDna({ user, patch }) {
  const result = await callCreatorDnaApi(user, {
    action: "settings",
    privacy: patch?.privacy || {},
    signature: patch?.signature || {}
  });
  if (!result.record) throw new Error("Creator DNA settings save nahi huin.");
  return result.record;
}

export async function recordCreatorDnaPublishedPost({ user, postId }) {
  return callCreatorDnaApi(user, { action: "published", postId });
}

export async function inviteCreatorDnaCollaboration({ user, partnerUid, postId = "" }) {
  return callCreatorDnaApi(user, { action: "invite", partnerUid, postId });
}

export async function respondCreatorDnaCollaboration({ user, collaborationId, accept }) {
  return callCreatorDnaApi(user, { action: "respond", collaborationId, accept: !!accept });
}

export async function listCreatorDnaCollaborations({ user }) {
  const result = await callCreatorDnaApi(user, { action: "list" });
  return Array.isArray(result.items) ? result.items : [];
}
