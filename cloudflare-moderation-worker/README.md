# Gen Video Live — Cloudflare Moderation Worker

This is a separate Cloudflare Worker. It does not replace the existing Help Chat Worker.

## What it does

- Verifies the Firebase ID token with Firebase Identity Toolkit.
- Accepts only HTTPS videos hosted on `res.cloudinary.com`.
- Sends video frames and supported audio moderation categories to Sightengine.
- Sends small MP4 samples (maximum 4 MiB) to ACRCloud Identification API for music recognition.
- Writes every automatic scan result to Firebase Realtime Database `contentSafetyQueue`.
- Returns `approved` only when both configured providers complete successfully, no configured risk score reaches 0.80, and ACRCloud returns no music match.
- Sends unsafe, copyright-matched, oversized, failed, or unconfigured checks to `pending_review`. A music match is not itself proof of infringement; rights must be reviewed manually.

## Important limitations

- Sightengine short-video sync API is intended for videos under 60 seconds.
- ACRCloud Identify works best with short samples; this implementation sends the MP4 itself and caps it at 4 MiB. Larger videos are sent to manual review. This is a first integration, not a legal copyright verdict.
- The worker does not yet create an admin dashboard or automatically publish/reject queued items. Admin review and approval workflow is a separate step.
- Firebase Realtime Database rules must allow authenticated users to create records in `contentSafetyQueue`. Do not open public write access. If rules reject the write, configure a server-only queue writer before enabling this endpoint in the app.
- CORS is open for the mobile client; Firebase ID-token verification is required on the protected endpoint.

## Deploy from a phone

1. Open Cloudflare Dashboard > Workers & Pages > Create > Worker.
2. Create a Worker named `gen-video-live-moderation`.
3. Open its editor and paste `worker.js` from this folder, then Deploy.
4. Open Worker > Settings > Variables and Secrets. Add the six values below as **Secret** (not plain text):
   - `FIREBASE_API_KEY` — Firebase Web API key from Firebase project settings.
   - `SIGHTENGINE_API_USER` and `SIGHTENGINE_API_SECRET` — Sightengine API credentials.
   - `ACRCLOUD_HOST` — exact host shown in the ACRCloud project, e.g. `identify-eu-west-1.acrcloud.com`.
   - `ACRCLOUD_ACCESS_KEY` and `ACRCLOUD_ACCESS_SECRET` — ACRCloud identification project credentials.
5. In Variables and Secrets, also add `FIREBASE_DATABASE_URL` as a **Text** variable with value `https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app`. (If you deploy with Wrangler, this value is already in `wrangler.toml`.)
6. Deploy again, then open `https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/health`. All four configured flags must be true.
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
