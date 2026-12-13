# Gen Video Live — Creator DNA Foundation

This is an isolated first-stage module. It does not change `App.js`, authentication, profile UI, posting, camera, editor, Firebase rules, Cloudinary, Live Broadcast, or the launcher icon.

## Implemented
- Stable public Creator DNA ID derived from the authenticated Firebase UID. The raw Firebase UID is not included in the public ID.
- Deterministic avatar seed, signature seed, pattern and palette so the same account gets the same identity on different devices.
- Versioned Creator DNA record with evolution counters and privacy defaults.
- Firebase Realtime Database repository at `/creatorDNA/{uid}`.
- ETag conditional creation/update to avoid overwriting a record created simultaneously on another device.
- Video metadata builder for later use by the publishing pipeline.
- Evolution-level calculation from XP supplied by a trusted source.

## Important safety and integrity notes
- The public DNA ID is an identity label, not a password, secret, cryptographic proof or verification badge.
- A visual signature alone cannot prove that a video is authentic or that a person owns an account.
- Do not award XP from untrusted client-side counters. Evolution rewards must later be written by trusted backend logic and protected by Firebase security rules.
- Do not create or imitate a person's voice without their explicit consent. This foundation does not record or clone voices.
- `signature.enabled` defaults to false. Video signature rendering is not connected to publishing yet.

## Firebase rules prerequisite
Before enabling account writes in production, add rules that allow an authenticated user to read/write only their own `/creatorDNA/{uid}` record, and validate the record shape. Do not open the entire `/creatorDNA` tree to public writes.

## Not yet integrated
- No screen, avatar renderer, video watermark renderer, XP award backend, public profile badge, collaboration flow, or App.js wiring.
- This is intentionally a backend/data foundation only. Integrate each stage after review and testing.