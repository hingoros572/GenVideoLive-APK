import { requireNativeModule } from "expo-modules-core";

function native() {
  return requireNativeModule("BackgroundUpload");
}

export async function enqueueBackgroundVideoUpload(request) {
  if (!request?.fileUri || !request?.postData || !request?.authToken) {
    throw new Error("Background upload ke liye video, post data aur login token zaroori hain.");
  }
  return native().enqueueUpload(request);
}

export async function getBackgroundVideoUploadStatus(jobId) {
  if (!jobId) return null;
  return native().getUploadStatus(jobId);
}

export async function cancelBackgroundVideoUpload(jobId) {
  if (!jobId) return false;
  return native().cancelUpload(jobId);
}
