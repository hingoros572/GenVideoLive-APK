import * as DocumentPicker from "expo-document-picker";
import { createAudioTrack } from "./audioEngine";

export async function pickAudioTracks() {
  const result = await DocumentPicker.getDocumentAsync({
    type: "audio/*",
    multiple: true,
    copyToCacheDirectory: true
  });
  if (result.canceled || !result.assets?.length) return [];
  return result.assets.map((asset, index) => createAudioTrack({
    id: "audio_" + Date.now() + "_" + index,
    uri: asset.uri,
    name: asset.name || "Audio " + (index + 1),
    durationMs: 0,
    startAtMs: 0
  }));
}
