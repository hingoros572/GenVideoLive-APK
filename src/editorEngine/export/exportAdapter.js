// Export remains disabled until the native Android MP4 renderer is installed and tested.
import { buildExportManifest } from "./exportManifest";
import { inspectNativeExportCompatibility } from "./nativeExportCompatibility";

export const EXPORT_ENGINE_READY = false;

// Validate editor state and report the native processing still required.
export function inspectExportJob(state, options = {}) {
  const manifest = buildExportManifest(state, options);
  return { manifest, compatibility: inspectNativeExportCompatibility(manifest) };
}

// Prepare a renderer-neutral job description; this does not render media.
export function prepareExportJob(state, options = {}) {
  return buildExportManifest(state, options);
}

export async function exportTimeline() {
  throw new Error("Native Android MP4 rendering engine abhi integrate aur test nahi hua. Export available nahi hai.");
}