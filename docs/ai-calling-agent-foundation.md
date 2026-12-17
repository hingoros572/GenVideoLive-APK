# AI Calling Agent Foundation

This foundation is isolated from the active Android build branch. It does not alter the running build workflow.

## User app: Help & Support AI
- Dedicated AI Calling Agent entry point.
- Pre-call microphone permission and privacy disclosure.
- Call states: ready, connecting, active, reconnecting, completed, failed, unavailable.
- In-call controls: mute, speaker, end call, captions, language selection.
- Transcript segments with speaker, timestamps, original text, translated text, and translation status.
- Barge-in: stop AI audio output when caller speech is detected and return to listening.
- Call history with duration and status.
- Show provider-not-connected until a real provider confirms a session; never simulate a call.

## Admin Panel: Support Inbox
- Dedicated AI Calling Agent inbox filter and call detail view.
- User, session ID, start/end time, duration, outcome, language, provider status, usage.
- Complaint/escalation records linked to calls.
- Agent enable/disable, per-user access, daily/monthly limits, global budget guard.
- Role-checked admin actions and audit trail.
- Transcript/recording access disabled by default; require explicit consent, retention policy, and authorized roles.

## Provider-neutral service contracts
- createCallSession(userId, preferences)
- getCallSession(sessionId, userId)
- endCallSession(sessionId, userId, reason)
- appendTranscriptSegment(sessionId, segment)
- translateTranscriptSegment(sessionId, segment, targetLanguage)
- recordUsage(sessionId, usageEvent)
- getUserCallHistory(userId, cursor)
- getAdminCallInbox(filters, cursor)
- updateAgentPolicy(adminId, policy)
- createSupportEscalation(userId, sessionId, message)

A later adapter will implement these contracts for ZEGOCLOUD AI Agent. PSTN/mobile-number calling is a separate adapter and must wait for provider availability, consent, caller identity, and pricing verification.

## Data model
- aiAgentConfig/{agentId}: enabled, supportedLanguages, defaultLanguage, accessMode, dailyLimitSeconds, monthlyLimitSeconds, globalBudgetLimit, updatedAt, updatedBy.
- aiCallSessions/{sessionId}: userId, agentId, status, provider, providerSessionId, startedAt, endedAt, durationSeconds, language, targetLanguage, outcome, consent, createdAt.
- aiCallTranscripts/{sessionId}/{segmentId}: speaker, startMs, endMs, sourceLanguage, originalText, translatedText, translationStatus, createdAt. Persist only when consent and retention policy allow.
- aiCallUsage/{userId}/{period}/{sessionId}: durationSeconds, billableUnits, provider, createdAt.
- aiCallAccess/{userId}: enabled, dailyLimitSeconds, monthlyLimitSeconds, reason, updatedAt, updatedBy.
- supportInbox/aiCalls/{ticketId}: userId, sessionId, category, message, status, assignedAdmin, createdAt, updatedAt.
- aiAgentAudit/{eventId}: adminId, action, target, before, after, createdAt.

## API contract
- GET /api/ai-agent/config
- POST /api/ai-agent/sessions
- GET /api/ai-agent/sessions/:sessionId
- POST /api/ai-agent/sessions/:sessionId/end
- GET /api/ai-agent/history
- POST /api/ai-agent/sessions/:sessionId/transcript
- POST /api/ai-agent/sessions/:sessionId/translate
- POST /api/ai-agent/sessions/:sessionId/usage
- POST /api/support/ai-calls
- GET /api/admin/ai-calls
- GET /api/admin/ai-calls/:sessionId
- PATCH /api/admin/ai-agent/policy
- PATCH /api/admin/ai-agent/access/:userId

Every endpoint requires authenticated identity. Admin routes require server-verified admin roles. Provider secrets and signing keys must remain server-side.

## Reuse and integration notes
- Reuse the existing subtitle/translation backend at https://gen-live-background-api.vercel.app/api/transcribe where its current contract supports translation.
- Existing video subtitle generation is not assumed to provide real-time microphone ASR.
- Preserve current LiveKit broadcast implementation; AI calling sessions remain isolated from live broadcasts.
- Only show a call as active after provider confirmation.
- Expose only languages verified for the chosen ASR/TTS voices.

## Rollout
1. Implement provider-neutral user UI and state model.
2. Implement secure session, policy, usage, and support-inbox APIs.
3. Implement admin inbox and audit controls.
4. Test authorization, quotas, retention, state transitions, and failures.
5. Connect ZEGOCLOUD AI Agent after account eligibility and costs are confirmed.
6. Add PSTN only after Pakistan coverage and pricing are confirmed.
7. Build and test Android without regressions.