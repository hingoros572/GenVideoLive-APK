import { buildExportManifest } from "./exportManifest";
import { assertNativeExportCompatible, inspectNativeExportCompatibility } from "./nativeExportCompatibility";
import { renderVideoComposition } from "./nativeRenderer";

export const EXPORT_ENGINE_READY = true;

export function inspectExportJob(state, options = {}) {
  const manifest = buildExportManifest(state, options);
  return { manifest, compatibility: inspectNativeExportCompatibility(manifest) };
}

export function prepareExportJob(state, options = {}) {
  return buildExportManifest(state, options);
}

// Visual layers are carried in the manifest and rendered by the native Media3 segment pipeline.
export async function exportTimeline(state, options = {}) {
  const manifest = buildExportManifest(state, options);
  assertNativeExportCompatible(manifest);
  return renderVideoComposition(manifest);
}
