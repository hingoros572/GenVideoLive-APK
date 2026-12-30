/**
 * Creator collaboration DNA records.
 * A record is only considered complete after both creators accept and the trusted
 * backend verifies the linked published work. This helper does not award XP.
 */
export function buildCollaborationDnaRecord({
  collaborationId,
  creatorUid,
  partnerUid,
  postId,
  status = "pending",
  createdAt = Date.now()
}) {
  if (!collaborationId || !creatorUid || !partnerUid || creatorUid === partnerUid) {
    throw new Error("Valid creator collaboration details zaroori hain.");
  }
  if (!["pending", "accepted", "completed", "cancelled"].includes(status)) {
    throw new Error("Collaboration status valid nahi hai.");
  }
  return {
    schemaVersion: 1,
    collaborationId: String(collaborationId),
    participants: [String(creatorUid), String(partnerUid)].sort(),
    postId: postId ? String(postId) : "",
    status,
    createdAt: Number(createdAt) || Date.now(),
    updatedAt: Date.now()
  };
}
