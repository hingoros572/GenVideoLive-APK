# Gen Video Live — Creator DNA

## Foundation
- Stable public DNA ID derived from the authenticated Firebase UID without exposing the raw UID.
- Deterministic avatar/signature seeds, visual pattern and palette.
- Versioned `/creatorDNA/{uid}` Realtime Database record.
- ETag-conditional create/update to reduce cross-device initialization races.
- Six evolution levels and video-signature metadata builder.

## Animated avatar stage
- Added a reusable React Native animated DNA emblem with a rotating six-node orbit and breathing core.
- The visual identity is deterministic from the account's avatar seed and palette.
- Component is exported from this module for profile and Creator Studio integration.

## Security and integrity
- Public DNA ID is a display identifier, not cryptographic proof or verification.
- Evolution XP must be awarded by trusted backend logic, not client counters.
- Review and add authenticated per-user Firebase rules before enabling production writes.
- Video signature defaults to disabled until the publishing pipeline is reviewed.
- No voice recording or voice cloning is part of Creator DNA.
