# Local Android Media3 Video Renderer

This local Expo module is isolated from the production app entry point.

## Initial scope
- Concatenate ordered video clips into an MP4 composition.
- Apply per-clip source trim ranges.
- Optionally mix one background audio source with the video sequence.
- Return a cache-file URI only after Media3 reports export completion.
- Cancel an active export.

## Not implemented in this first native slice
- Multiple independently positioned background audio tracks.
- Audio timeline offsets, gain/mute automation, fades, or crossfades.
- Video speed changes, transitions, text, stickers, overlays, filters, or effects.
- Persistent gallery save/share flow and export progress UI.

## Safety
- The editor export button remains disabled until the native module builds and is tested on a real Android device.
- Do not set `EXPORT_ENGINE_READY` to true based only on this scaffold.
- The native output currently lands in the app cache directory; a later step must add MediaStore save/export handling.

## Dependency
- AndroidX Media3 Transformer 1.11.1.
