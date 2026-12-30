const FUNCTIONS_BASE = "https://asia-southeast1-gen-video-live.cloudfunctions.net";

async function callCreatorDnaFunction(name, user, payload = {}) {
  if (!user?.token) throw new Error("Login session available nahi hai.");
  const response = await fetch(FUNCTIONS_BASE + "/" + name, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + user.token
    },
    body: JSON.stringify({ data: payload })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.error) {
    const message = body.error?.message || body.error || "Creator DNA server request failed.";
    throw new Error(String(message));
  }
  return body.result || body.data || {};
}

export async function loadOrCreateCreatorDna({ user }) {
  const result = await callCreatorDnaFunction("creatorDnaGetOrCreate", user);
  if (!result.record) throw new Error("Creator DNA record server se nahi mila.");
  return result.record;
}

export async function updateCreatorDna({ user, patch }) {
  const result = await callCreatorDnaFunction("creatorDnaUpdateSettings", user, {
    privacy: patch?.privacy || {},
    signature: patch?.signature || {}
  });
  if (!result.record) throw new Error("Creator DNA settings save nahi huin.");
  return result.record;
}

export async function recordCreatorDnaPublishedPost({ user, postId }) {
  return callCreatorDnaFunction("creatorDnaRecordPublishedPost", user, { postId });
}

export async function inviteCreatorDnaCollaboration({ user, partnerUid, postId = "" }) {
  return callCreatorDnaFunction("creatorDnaInviteCollaboration", user, { partnerUid, postId });
}

export async function respondCreatorDnaCollaboration({ user, collaborationId, accept }) {
  return callCreatorDnaFunction("creatorDnaRespondCollaboration", user, { collaborationId, accept: !!accept });
}

export async function listCreatorDnaCollaborations({ user }) {
  const result = await callCreatorDnaFunction("creatorDnaListCollaborations", user);
  return Array.isArray(result.items) ? result.items : [];
}
