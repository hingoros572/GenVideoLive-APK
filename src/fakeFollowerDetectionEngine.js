/**
 * Gen Video Live — Fake Follower Detection Engine (v1)
 *
 * Conservative signal scoring only. It never labels or removes an account
 * automatically. Client-reported events are untrusted until verified by a
 * trusted backend / Firebase Cloud Function.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const TEN_MINUTES_MS = 10 * 60 * 1000;

function safeTime(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function normalizeEvents(events) {
  const source = Array.isArray(events)
    ? events
    : events && typeof events === "object"
      ? Object.values(events)
      : [];
  return source
    .filter(item => item && typeof item === "object")
    .map(item => ({
      action: item.action === "unfollow" ? "unfollow" : "follow",
      targetId: String(item.targetId || ""),
      createdAt: safeTime(item.createdAt),
    }))
    .filter(item => item.createdAt > 0)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * @param {object} input
 * @param {Array|object} input.events Recent follow/unfollow events for one user.
 * @param {object} [input.profile] Public profile fields only.
 * @param {number} [input.now] Unix timestamp in milliseconds (testable).
 * @returns {{score:number, level:string, reasons:string[], reviewRequired:boolean, autoAction:false}}
 */
export function analyzeFollowerRisk({ events, profile = {}, now = Date.now() } = {}) {
  const timeline = normalizeEvents(events);
  const currentTime = safeTime(now) || Date.now();
  const recent24h = timeline.filter(event => currentTime - event.createdAt <= DAY_MS);
  const recentHour = timeline.filter(event => currentTime - event.createdAt <= HOUR_MS);
  const recentTenMinutes = timeline.filter(event => currentTime - event.createdAt <= TEN_MINUTES_MS);
  const reasons = [];
  let score = 0;

  const follows10m = recentTenMinutes.filter(event => event.action === "follow").length;
  const follows1h = recentHour.filter(event => event.action === "follow").length;
  if (follows10m >= 10) {
    score += 35;
    reasons.push("10 minutes mein bohat zyada follow activity");
  } else if (follows1h >= 20) {
    score += 25;
    reasons.push("1 ghante mein unusual follow activity");
  }

  const perTarget = new Map();
  recent24h.forEach(event => {
    if (!event.targetId) return;
    const list = perTarget.get(event.targetId) || [];
    list.push(event);
    perTarget.set(event.targetId, list);
  });
  let churnedTargets = 0;
  perTarget.forEach(list => {
    const follows = list.filter(event => event.action === "follow").length;
    const unfollows = list.filter(event => event.action === "unfollow").length;
    if (follows >= 2 && unfollows >= 2) churnedTargets += 1;
  });
  if (churnedTargets >= 3) {
    score += 30;
    reasons.push("Kai accounts ko baar-baar follow aur unfollow kiya gaya");
  } else if (churnedTargets >= 1) {
    score += 15;
    reasons.push("Follow/unfollow repeat pattern mila");
  }

  const createdAt = safeTime(profile.createdAt || profile.accountCreatedAt);
  if (createdAt && currentTime - createdAt < DAY_MS && recent24h.length >= 8) {
    score += 10;
    reasons.push("Naya account aur unusually tez follow activity");
  }

  // Missing profile photos or low engagement alone are deliberately not treated as proof.
  score = Math.max(0, Math.min(100, score));
  const level = score >= 60 ? "high" : score >= 30 ? "medium" : "low";

  return {
    score,
    level,
    reasons,
    reviewRequired: score >= 30,
    autoAction: false,
    eventCount24h: recent24h.length,
    evaluatedAt: currentTime,
    engineVersion: "1.0.0",
  };
}

export function buildFollowActivityEvent({ action, targetId, actorId, now = Date.now() } = {}) {
  if (!actorId || !targetId || actorId === targetId) return null;
  if (action !== "follow" && action !== "unfollow") return null;
  return {
    action,
    actorId: String(actorId),
    targetId: String(targetId),
    createdAt: safeTime(now) || Date.now(),
    source: "android_app",
    clientReported: true,
    schemaVersion: 1,
  };
}
