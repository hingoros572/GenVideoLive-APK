export function createOverlayLayer({ id, type, uri, startMs = 0, endMs, x = 0.5, y = 0.5, scale = 1 }) {
  if (!["image", "video", "sticker"].includes(type)) throw new Error("Overlay type unsupported.");
  if (!uri || endMs <= startMs) throw new Error("Overlay source ya duration missing hai.");
  return { id, type, uri, startMs, endMs, transform: { x, y, scale }, enabled: true };
}
