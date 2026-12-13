# Gen Video Live — Video Editor Engine

This is an isolated React Native editor module. It does not modify App.js, camera, posting, drafts, Firebase, Cloudinary, or Live Broadcast.

## Layout contract
- Native Android screen; no vertical page scrolling.
- Preview remains in the center.
- Timeline is horizontally scrollable.
- Main tools and the selected tool's sub-tools share ONE horizontal row. The selected tool's sub-tools appear immediately after its icon/name.
- Android system navigation area remains outside the exported video.
- Each feature lives in its own folder/module.

## Current foundation
- Editor timeline data model and reducer.
- Cut, audio-track, adjustment, effects, filters, text, speed, and overlay feature modules.
- Fixed editor shell and inline horizontal tool rail.

## Important rendering boundary
The current Expo app has no native video-rendering/export engine dependency. UI operations and edit decisions can be represented here, but final MP4 rendering must not be faked. A native rendering adapter (Media3/FFmpeg or another compatible implementation) must be added and tested before enabling real export. This foundation intentionally leaves export unavailable until that adapter exists.

## Integration
Import `EditorEngineScreen` from this folder only after standalone validation. Do not wire it into the main app until explicitly approved.
