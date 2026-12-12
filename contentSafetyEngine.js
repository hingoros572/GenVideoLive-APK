// Gen Video Live content-safety intake engine.
// This module prepares authenticated review-queue records. It does not claim
// to perform AI vision/audio moderation until a server-side moderation provider
// is configured and connected.
export const SAFETY_CHECKS = [
  { id: "quality", title: "Low-quality videos", detail: "Flag blurry, corrupted, too-short, or technically unusable uploads for review." },
  { id: "reports", title: "Reported video review", detail: "Send user reports into a review queue with the reported post and reason." },
  { id: "copyright", title: "Copyright music/audio", detail: "Queue audio for copyright matching when a licensed fingerprinting provider is connected." },
  { id: "unsafe", title: "Unsafe content", detail: "Queue potentially harmful video/audio for moderation and escalation." }
];

export function buildSafetyQueueItem({ userId, username, category, description, targetUrl = "", createdAt = Date.now() }) {
  const cleanDescription = String(description || "").trim();
  if (!userId) throw new Error("Login required.");
  if (!category) throw new Error("Report category select karein.");
  if (cleanDescription.length < 8) throw new Error("Thori detail likhein (kam az kam 8 characters).");
  return {
    reporterId: String(userId),
    reporterUsername: String(username || "User"),
    category: String(category),
    description: cleanDescription.slice(0, 2000),
    targetUrl: String(targetUrl || "").trim().slice(0, 1000),
    createdAt,
    status: "pending_review",
    engine: "gen-video-live-safety-intake-v1",
    aiProviderStatus: "not_connected",
    checksRequested: ["quality", "reports", "copyright", "unsafe"]
  };
}
