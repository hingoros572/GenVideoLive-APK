# Creator DNA security deployment

Creator DNA progression is server-authoritative. The app must not be allowed to write XP, achievements, collaboration counts, or publish-event markers directly.

## Required Realtime Database rules

Merge these entries into the existing live Realtime Database rules object. Do not replace the entire live ruleset with this snippet; the app has other live paths that must remain intact.

```json
{
  "creatorDNA": {
    "$uid": {
      ".read": "auth != null && auth.uid === $uid",
      ".write": false
    }
  },
  "creatorDnaCollaborations": {
    ".read": false,
    ".write": false
  },
  "creatorDnaPublishedPosts": {
    ".read": false,
    ".write": false
  }
}
```

The matching entries have also been added to `firebase-rtdb-blocking-rules.json` on the app branch. The file is not wired to automatic database deployment because the existing `firebase.json` only configures Cloud Functions; replacing the current rules without a full live-rules export could break other app features.

## Backend

The app calls `https://gen-live-background-api.vercel.app/api/creator-dna`. The route is rewritten through the existing support serverless function to avoid Vercel Hobby's serverless-function count limit. It verifies Firebase ID tokens, uses the server-side Firebase service account, and uses ETag compare-and-set writes for progression and settings.

Actions:
- `profile`: create/load stable DNA and evaluate follower milestones.
- `settings`: update only the allowed privacy/signature booleans.
- `published`: verify the saved post belongs to the caller, then atomically count it and unlock eligible achievements.
- `invite`, `respond`, `list`: create and manage authenticated creator collaborations.

XP and achievement awards are idempotent and cannot be set by the mobile client.

## Deployment verification still required

- Confirm the live Firebase rules have been merged and published in Firebase Console (or through an authorized Firebase CLI deployment).
- Confirm the Vercel deployment is Ready and test the API with a real signed-in Firebase account.
- Complete an Android release build and test profile loading, settings, video signature, publish XP, and collaboration acceptance on device.
