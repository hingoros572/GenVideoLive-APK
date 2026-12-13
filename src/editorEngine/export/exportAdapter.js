// Deliberately disabled until a real native renderer is integrated and tested.
// Never show a successful export for a file that has not actually been rendered.
export const EXPORT_ENGINE_READY = false;
export async function exportTimeline() {
  throw new Error("Real MP4 rendering adapter abhi integrate nahi hua. Export ko fake success nahi dikhaya jayega.");
}
