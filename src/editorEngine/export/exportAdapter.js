// Export remains disabled until the native Android MP4 renderer is installed.
import { buildExportManifest } from "./exportManifest";

export const EXPORT_ENGINE_READY = false;

// Useful for validating and preparing a real render job without claiming export.
export function prepareExportJob(state, options = {}) {
  return buildExportManifest(state, options);
}

export async function exportTimeline() {
  throw new Error("Native Android MP4 rendering engine abhi integrate aur test nahi hua. Export available nahi hai.");
}