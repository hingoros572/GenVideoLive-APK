export function createTextLayer({ id, text, startMs = 0, endMs, style = {} }) {
  if (!String(text || "").trim()) throw new Error("Text khali nahi ho sakta.");
  if (!(endMs > startMs)) throw new Error("Text duration durust nahi.");
  return { id, text, startMs, endMs, style: { fontSize: 28, color: "#ffffff", bold: false, align: "center", ...style }, animation: "none" };
}
