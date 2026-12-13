# Gen Video Live — Video Editor Engine

This is an isolated React Native editor module. It does not modify App.js, camera, posting, drafts, Firebase, Cloudinary, or Live Broadcast.

## Layout contract
- Native Android screen; no vertical page scrolling.
- Preview remains in the center.
- Timeline tracks are horizontally scrollable.
- Main tools and the selected tool's sub-tools share ONE horizontal row. Selected tool actions appear immediately after its icon/name.
- Android system navigation area remains outside the exported video.
- Each feature lives in its own folder/module.

## Implemented foundation
- Multi-video gallery selection entry point.
- Selectable video/audio timeline clips.
- Undo/redo state structure.
- Cut module: split/trim/duplicate operations; screen actions currently connect split, trim, duplicate, and delete to editor state.
- Audio module: multi-file audio selection using Expo Document Picker, separate audio-track records, volume and start-offset adjustments.
- Separate adjustment, effect catalog, filter catalog, text, speed, and overlay feature modules.
- Fixed editor shell and inline horizontal tool rail.

## Not yet complete
- Preview currently plays the selected source clip, not a stitched multi-clip sequence.
- Audio tracks are stored and editable in the timeline; synchronized multi-track playback/mixing is not implemented yet.
- Visual effect/filter/adjustment/text/overlay controls still need their real preview/render implementations.
- MP4 export is deliberately unavailable until a native rendering adapter is integrated and tested. Never show a successful export for a file that has not actually been rendered.

## Native dependency
- `expo-document-picker` is required for selecting audio files. An Android development/release build must include this native module before audio import can run on-device.

## Integration
Import `EditorEngineScreen` from this folder only after standalone validation. Do not wire it into the main app until explicitly approved.
