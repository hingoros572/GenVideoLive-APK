import * as DocumentPicker from "expo-document-picker";
import { Audio } from "expo-av";
import { createAudioTrack } from "./audioEngine";
import { extractAudioFromVideo } from "../../../../modules/video-renderer/src";

async function readAudioDuration(uri) {
  let sound;
  try {
    const result = await Audio.Sound.createAsync({ uri }, { shouldPlay: false });
    sound = result.sound;
    return result.status?.durationMillis || 0;
  } catch (_) {
    return 0;
  } finally {
    if (sound) {
      try { await sound.unloadAsync(); } catch (_) {}
    }
  }
}

function makeTrack(uri, name, durationMs, index) {
  return createAudioTrack({
    id: "device_audio_" + Date.now() + "_" + index,
    uri,
    name: name || "Device Audio",
    durationMs,
    startAtMs: 0
  });
}

// Device Audio > Audio Gallery: Android system media picker accepts audio and video.
// Video selections are converted to a standalone M4A audio file by the native MediaExtractor bridge.
export async function pickAudioGalleryTracks() {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["audio/*", "video/*"],
    multiple: true,
    copyToCacheDirectory: true
  });
  if (result.canceled || !result.assets?.length) return [];

  const tracks = [];
  for (let index = 0; index < result.assets.length; index++) {
    const asset = result.assets[index];
    const mime = String(asset.mimeType || "");
    let uri = asset.uri;
    let name = asset.name || "Audio " + (index + 1);
    if (mime.startsWith("video/") || /\\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(name)) {
      uri = await extractAudioFromVideo(uri, name.replace(/\\.[^.]+$/, "") || "gallery_video_audio");
      name = name.replace(/\\.[^.]+$/, "") + " · Extracted Audio";
    } else if (!mime.startsWith("audio/") && !/\\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(name)) {
      throw new Error("Sirf audio ya video file select karein.");
    }
    const durationMs = await readAudioDuration(uri);
    tracks.push(makeTrack(uri, name, durationMs, index));
  }
  return tracks;
}
