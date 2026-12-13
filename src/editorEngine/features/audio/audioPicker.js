import * as DocumentPicker from "expo-document-picker";
import { Audio } from "expo-av";
import { createAudioTrack } from "./audioEngine";

async function readAudioDuration(uri) {
  let sound;
  try {
    const result = await Audio.Sound.createAsync({ uri }, { shouldPlay: false });
    sound = result.sound;
    const duration = result.status?.durationMillis || 0;
    return duration;
  } catch (_) {
    return 0;
  } finally {
    if (sound) {
      try { await sound.unloadAsync(); } catch (_) {}
    }
  }
}

export async function pickAudioTracks() {
  const result = await DocumentPicker.getDocumentAsync({
    type: "audio/*",
    multiple: true,
    copyToCacheDirectory: true
  });
  if (result.canceled || !result.assets?.length) return [];

  const tracks = await Promise.all(result.assets.map(async (asset, index) => {
    const durationMs = await readAudioDuration(asset.uri);
    return createAudioTrack({
      id: "audio_" + Date.now() + "_" + index,
      uri: asset.uri,
      name: asset.name || "Audio " + (index + 1),
      durationMs,
      startAtMs: 0
    });
  }));
  return tracks;
}
