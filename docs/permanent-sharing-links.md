# Gen Video Live permanent share links

## Identity rule
Profile permalinks are resolved only by the immutable Firebase Authentication UID (`users/{uid}`), never by a mutable username. The visible URL uses the current username as a readable slug, while `uid` is the permanent identity key. A username change updates the profile display data but never changes the UID or reassigns an old link to another account.

## Canonical URL shapes
- Profile: `https://genvideolive.online/@{USERNAME}?uid={FIREBASE_UID}` (readable username path; immutable Firebase UID query keeps the link bound to the same account)
- Legacy profile links: `/profile/{FIREBASE_UID}` remain supported
- Video: `https://genvideolive.online/video/{FIREBASE_POST_KEY}`
- Story: `https://genvideolive.online/story/{FIREBASE_STORY_KEY}`

The host is read from `EXPO_PUBLIC_SHARE_BASE_URL`; it is deliberately not guessed or hardcoded. The actual primary domain must be confirmed and configured before share buttons are switched to these URLs.

## Required resolver behavior
1. Android App Links open the matching profile/video/story in Gen Video Live when installed.
2. Without the app, the same HTTPS URL renders a website landing page with current profile/video/story metadata and an Open/Install App action.
3. Profile resolver always reads the latest `users/{uid}` record, so old links display the current username and avatar.
4. A profile link must never resolve by username or transfer to another account.
5. Private/deleted/blocked content must continue to obey Firebase privacy and moderation rules.
6. Video/story pages must not expose private Backblaze B2 bucket URLs or permanent B2 credentials. Private media must be streamed through an authenticated/authorized Worker route.
7. Story URLs use immutable story keys. Expired stories must show an unavailable/expired page rather than another user's content.

## Implementation status
- [x] Central URL builders and strict route parser added; base domain is environment-configured and fails closed when missing.
- [x] Connect profile Share button to immutable Firebase UID links.
- [ ] Connect video Share and Copy link actions (replace raw Cloudinary URLs).
- [ ] Implement story IDs and story sharing if/when story publishing exists in this branch.
- [x] Add profile/video Android App Links and pending profile navigation after authentication.
- [x] Add website profile resolver with a strict public-field allowlist; deployment is triggered by the repository workflow.
- [ ] Add secure private-B2 media delivery and test privacy behavior.
- [ ] Verify old profile links after username changes and test app-installed / app-not-installed flows.
