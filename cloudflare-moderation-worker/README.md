# Gen Video Live — Cloudflare Moderation Worker

This is a separate Cloudflare Worker. It does not replace the existing Help Chat Worker.

## What it does

- Verifies the Firebase ID token with Firebase Identity Toolkit.
- Accepts only HTTPS videos hosted on `res.cloudinary.com`.
- Sends video frames to Sightengine for content safety, AI-generated video (`genai`) and face-swap/deepfake (`deepfake`) analysis.
- Separates likely-original, AI-generated/AI-manipulated, and uncertain results using confidence thresholds. Uncertain or unavailable AI checks go to manual review; no automatic original label is assigned when confidence is unclear.
- Adds a technical quality grade from uploaded dimensions, duration and file size/bitrate metadata. This is a technical score, not a subjective artistic-quality verdict.
- Sends small MP4 samples (maximum 4 MiB) to ACRCloud Identification API for music recognition.
- Writes every automatic scan result to Firebase Realtime Database `contentSafetyQueue`.
- Returns `approved` only when the safety scan completes without a configured risk flag, AI-authenticity confidence is clear, and any enabled ACRCloud copyright scan returns no match.
- Sends unsafe, copyright-matched, uncertain AI-authenticity, incomplete technical-quality, failed, or unconfigured checks to `pending_review`. A music match is not itself proof of infringement; rights must be reviewed manually.

## Important limitations

- Sightengine short-video sync API is intended for videos under 60 seconds. The `genai` model targets fully AI-generated visual video; `deepfake` targets face swaps/manipulation. These detectors cannot guarantee detection of every AI-assisted edit such as object removal, AI retouching or enhancement. Creators must disclose AI-assisted editing, and ambiguous cases go to review.
- The technical quality score uses resolution, bitrate, duration and aspect ratio only; it does not judge storytelling, aesthetics or creator skill.
- ACRCloud Identify works best with short samples; this implementation sends the MP4 itself and caps it at 4 MiB. Larger videos are sent to manual review. This is a first integration, not a legal copyright verdict.
- The Worker provides the existing moderation Admin Panel plus authenticated Help Support administration endpoints. The Support Inbox is available at `/admin/support`.
- Help Support messages are stored under each user's `users/{uid}/helpSupportChat` record using privileged server-side access. Admin replies are written by the Worker after verifying the configured `ADMIN_UID`.
- AI Help Chat uses the Cloudflare Workers AI binding named `AI` and the `@cf/meta/llama-3.1-8b-instruct` model. AI chat history is stored under `users/{uid}/aiHelpChat`.
- The Worker must be deployed after these changes before the app's Help Support and AI Help Chat can work end-to-end.
- Firebase Realtime Database rules must allow authenticated users to create records in `contentSafetyQueue`. Do not open public write access. If rules reject the write, configure a server-only queue writer before enabling this endpoint in the app.
- CORS is open for the mobile client; Firebase ID-token verification is required on the protected endpoint.

## Deploy from a phone

1. Open Cloudflare Dashboard > Workers & Pages > Create > Worker.
2. Create a Worker named `gen-video-live-moderation`.
3. Open its editor and paste `worker.js` from this folder, then Deploy.
4. Open Worker > Settings > Variables and Secrets. Add the six values below as **Secret** (not plain text):
   - `FIREBASE_API_KEY` — Firebase Web API key from Firebase project settings.
   - `FIREBASE_SERVICE_ACCOUNT_JSON` — Firebase service-account JSON for server-only Realtime Database access.
   - `ADMIN_UID` — Firebase UID of the authorized app administrator.
   - `SIGHTENGINE_API_USER` and `SIGHTENGINE_API_SECRET` — Sightengine API credentials.
   - `ACRCLOUD_HOST` — exact host shown in the ACRCloud project, e.g. `identify-eu-west-1.acrcloud.com`.
   - `ACRCLOUD_ACCESS_KEY` and `ACRCLOUD_ACCESS_SECRET` — ACRCloud identification project credentials.
5. In Variables and Secrets, also add `FIREBASE_DATABASE_URL` as a **Text** variable with value `https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app`. (If you deploy with Wrangler, this value is already in `wrangler.toml`.)
6. In Worker settings, enable the Workers AI binding named `AI` (or deploy with the included `wrangler.toml`, which declares `[ai] binding = "AI"`).
7. Deploy again, then open `https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/health`.
8. Open `/admin/support` and sign in with the Firebase admin account to view user support conversations and send replies.
9. Test AI Help Chat from a normal user account. If the AI binding is missing, the app will report that configuration is incomplete; do not treat this as a completed AI connection.
7. Keep provider keys inside Cloudflare Secrets. Never put them in App.js, GitHub, or a chat message.

## Endpoint

`POST /moderate`

Headers:
- `Authorization: Bearer FIREBASE_ID_TOKEN`
- `Content-Type: application/json`

JSON body:
```json
{ "videoUrl": "https://res.cloudinary.com/CLOUD_NAME/video/upload/....mp4" }
```

The app must call this endpoint after Cloudinary upload and before writing the post to `/posts`. Only `decision: approved` may proceed to publishing. For `pending_review`, the app must keep the post unpublished and show the review-pending message.

## Provider documentation

- Cloudflare Worker secrets: https://developers.cloudflare.com/workers/configuration/secrets/
- Sightengine short video moderation: https://sightengine.com/docs/moderate-stored-video
- Sightengine audio moderation: https://sightengine.com/docs/audio-moderation-model
- ACRCloud Identify API: https://docs.acrcloud.com/reference/identification-api/identification-api
