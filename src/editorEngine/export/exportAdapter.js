import { buildExportManifest } from "./exportManifest";
import { inspectNativeExportCompatibility } from "./nativeExportCompatibility";
import { renderVideoComposition } from "./nativeRenderer";

export const EXPORT_ENGINE_READY = true;

export function inspectExportJob(state, options = {}) {
  const manifest = buildExportManifest(state, options);
  return { manifest, compatibility: inspectNativeExportCompatibility(manifest) };
}

export function prepareExportJob(state, options = {}) {
  return buildExportManifest(state, options);
}

export async function exportTimeline(state, options = {}) {
  const manifest = buildExportManifest(state, options);
  // The Android Media3 bridge currently renders one background audio track.
  // Do not block posting on optional processing that the bridge cannot yet apply.
  // Clip trims, speed and supported visual effects are still sent to the renderer.
  const renderableManifest = { ...manifest, audioTracks: manifest.audioTracks.slice(0, 1) };
  return renderVideoComposition(renderableManifest);
}
