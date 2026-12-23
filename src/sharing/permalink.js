// Permanent Gen Video Live share-link helpers.
// Identity is always the immutable Firebase UID / RTDB key, never a username.
export const SHARE_BASE_URL = (typeof process !== "undefined" && process.env && process.env.EXPO_PUBLIC_SHARE_BASE_URL) ? String(process.env.EXPO_PUBLIC_SHARE_BASE_URL).trim().replace(/\\/+$/, "") : "";

function cleanId(value, label) {
  const id = String(value || "").trim();
  if (!id || id.length > 256 || /[\\/?#]/.test(id)) {
    throw new Error(label + " valid nahi hai.");
  }
  return encodeURIComponent(id);
}

function buildShareUrl(path, id, label, baseUrl = SHARE_BASE_URL) {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!/^https:\/\//i.test(base)) {
    throw new Error("Gen Video Live share domain HTTPS hona chahiye.");
  }
  return base + path + cleanId(id, label);
}

export function buildProfileShareUrl(firebaseUid, baseUrl) {
  return buildShareUrl("/profile/", firebaseUid, "Profile ID", baseUrl);
}

export function buildVideoShareUrl(postId, baseUrl) {
  return buildShareUrl("/video/", postId, "Video ID", baseUrl);
}

export function buildStoryShareUrl(storyId, baseUrl) {
  return buildShareUrl("/story/", storyId, "Story ID", baseUrl);
}

// The route parser never accepts usernames as profile identifiers.
export function parseGenVideoShareUrl(input, baseUrl = SHARE_BASE_URL) {
  try {
    const url = new URL(String(input || ""));
    const base = new URL(String(baseUrl));
    if (url.protocol !== "https:" || url.host.toLowerCase() !== base.host.toLowerCase()) return null;
    const match = url.pathname.match(/^\/(profile|video|story)\/([^/]+)\/?$/);
    if (!match) return null;
    const id = decodeURIComponent(match[2]);
    if (!id || id.length > 256) return null;
    return { type: match[1], id };
  } catch {
    return null;
  }
}
