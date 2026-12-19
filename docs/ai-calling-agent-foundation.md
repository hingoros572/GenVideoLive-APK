# AI Calling Agent — Implementation Status

This work is isolated on `feature/ai-calling-agent-foundation`. The active Android build branch is not modified.

## Implemented in this branch

### User app
- Added **AI Calling Agent** to Help & Support.
- Added an AI Calling Agent screen with in-app and external-number request modes.
- Displays service enablement, account access, daily limit, remaining minutes, provider readiness and request history.
- External phone-number requests require international E.164 format and an explicit consent checkbox.
- The app explicitly says a request is not a connected call. No fake ringing, active-call state or fabricated provider session is shown.
- Transcript retention consent is false by default.

### Cloudflare Worker backend
- `GET /ai-agent/config`: Firebase-authenticated access and daily usage status.
- `GET /ai-agent/history`: the signed-in user's request history.
- `POST /ai-agent/request`: stores an access/provider setup request; never starts a call by itself.
- `POST /ai-agent/translate`: authenticated caption translation proxy reusing the existing `gen-live-background-api` `/api/transcribe` translation service.
- `GET /admin/ai-calls`: admin Calling Agent page.
- `GET /admin/ai-calls/data`: admin-only policy and request inbox.
- `POST /admin/ai-agent/config`: admin-only global enablement, default access, daily minutes, call channel and language policy.
- `POST /admin/ai-agent/access`: admin-only per-user access and daily minute cap.
- `POST /admin/ai-calls/status`: admin-only request status update.
- Admin policy, user access and request status changes are written to `aiAgentAudit`.
- Admin status changes synchronize to the Support Inbox record.
- Existing `/admin/support` now links to the AI Calling Agent controls.

### Database records
- `aiAgentConfig`: global policy. Disabled by default; default access is off; default daily minutes are zero.
- `aiCallAccess/{uid}`: per-user allow/deny and daily minute override.
- `aiCallSessions/{uid}/{requestId}`: user request, channel, consent, provider readiness, status and audit linkage.
- `supportInbox/aiCalls/{inboxId}`: Calling Agent requests visible to admins.
- `aiCallUsage/{uid}/{YYYY-MM-DD}`: daily usage counter read by the config endpoint; actual billable seconds must only be written by a verified provider callback after provider integration.
- `aiAgentAudit/{eventId}`: admin policy/access/status audit events.

## Important current limitation — calling provider not connected

The app UI, request workflow, admin controls, policy storage and translation endpoint are implemented in code, but **actual AI voice calling is not yet active**. No ZEGOCLOUD AI Agent session is created by this branch. No mobile/PSTN call is placed. Live microphone ASR, speech playback, live captions, translated audio, barge-in and billable usage accounting must be connected to and tested with the selected real provider before those controls can be enabled for users.

The backend deliberately returns provider readiness as false unless the dedicated AI Agent provider configuration is supplied. Existing ZEGO RTC calling/broadcast support is not the same thing as ZEGO AI Agent service. Existing LiveKit broadcast and normal person-to-person calls are not replaced.

## Provider integration gates

1. Verify the existing ZEGOCLOUD account's AI Agent product access and Pakistan availability.
2. Confirm separate ASR, LLM, TTS and RTC pricing; free RTC minutes do not automatically mean free AI Agent minutes.
3. Add provider credentials only as Cloudflare Worker secrets. Never place server secrets in App.js or GitHub.
4. Implement server-created AI Agent sessions and provider callbacks.
5. Enforce quota reservation and billable duration on the server, not from client-reported timers.
6. Implement live ASR transcript events, translation, TTS playback and barge-in from provider events.
7. Add PSTN/mobile-number calling only after a telephony provider confirms Pakistan coverage, caller-ID requirements, consent and pricing.
8. Run device tests and a new Android build before enabling the feature globally.

## Privacy and safety
- Firebase ID tokens are verified on user endpoints.
- Admin endpoints use the existing server-verified `ADMIN_UID`.
- Phone numbers are accepted only with explicit user consent and E.164 validation.
- Transcript storage is not opted in automatically.
- Provider credentials remain server-side.
- A request status of `provider_pending` or `access_pending` must never be presented as an active call.

## Verification
- The new validation workflow parses the React Native app file and Cloudflare Worker source on pushes to this isolated branch.
- A successful syntax workflow does not prove a provider account is connected, nor does it replace a real Android device call test.

## ZEGOCLOUD integration research (2026-12-17)

- Existing app configuration has ZEGO AppID `1032432151` and the Cloudflare Worker already expects `ZEGO_SERVER_SECRET`; never copy the secret into the mobile app or source files.
- AI Agent server requests use a fresh signature per request: `md5(AppId + SignatureNonce + ServerSecret + Timestamp)`. Keep signing and API calls inside the Cloudflare Worker.
- Voice sessions require a registered Agent and a unique RTC room, agent stream ID, agent user ID, and user stream ID. ZEGOCLOUD documents a default limit of 10 concurrent AI Agent instances per account.
- AI Agent service must be enabled for the project. The `zego_test` LLM/TTS trial is documented for the first two weeks after AI Agent is enabled; availability and commercial billing must be verified with the account manager.
- The Android AI Agent SDK download page lists Express SDK `3.25.0.51064`. The current React Native Express package in this app is `3.25.0`; this is a promising version match, but subtitle event compatibility still requires an actual Android device test.
- Natural voice interruption is supported through `AdvancedConfig.InterruptMode=0` (voice interruption enabled by default) and the `Interrupted` callback. The callback endpoint must be configured with ZEGOCLOUD support.
- Tencent is the default enabled ASR vendor. Other ASR vendors such as Aliyun, Microsoft and Volcengine require ZEGOCLOUD to enable them. The published ASR list does not explicitly confirm Urdu recognition. Do not advertise Urdu speech recognition until ZEGO confirms and a device test passes.
- Reference docs:
  - https://www.zegocloud.com/docs/aiagent-server/api-reference/accessing-server-apis
  - https://www.zegocloud.com/docs/aiagent-server/api-reference/agent-instance-management/create-agent-instance
  - https://www.zegocloud.com/docs/aiagent-server/guides/interrupt-agent-speech
  - https://www.zegocloud.com/docs/aiagent-android/introduction/download
  - https://www.zegocloud.com/docs/aiagent-server/guides/configuring-asr
  - https://www.zegocloud.com/docs/aiagent-server/guides/configuring-tts
