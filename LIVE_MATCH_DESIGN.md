# Gen Video Live — Live & Match Screen Plan

This plan preserves the existing LiveKit broadcast and guest experience. Match is a separate room mode and must not reuse the existing one-guest approval endpoint.

## Existing Live design (6 views/states)
1. Live List — creator cards, Live Now, JOIN.
2. Full-screen Live Video — host video, viewer count, comments and JOIN LIVE.
3. Join Request — host accepts or rejects a viewer.
4. Split-screen Guest — host and one accepted guest.
5. Host Guest Controls — mute/unmute/remove guest.
6. Host Live Controls — broadcast continues after guest leaves; mic/camera/end controls remain.

Visual direction: dark background (#10101a), dark cards (#1c1c2b), pink primary actions (#ff315f), gold highlights (#e7b94b), creator identity/avatar and clear live status.

## Match modes
- 1v1: two creator video seats, one creator per team.
- 2v2: four creator video seats, two creators per team.
- Audience viewers are not creator seats. Audience size is not hard-coded by this app; actual capacity depends on LiveKit service limits and deployment configuration.
- One match runs inside one live room. Separate rooms may host separate matches; the current app does not define a global simultaneous-match cap.
- 2v2 partner flow: find/invite partner, accept or reject, then find/invite the opposing team. All four creator seats must be ready before countdown.
- Existing guest flow remains separate and unchanged.

## Match timing defaults
- 3-second visible start countdown after all required creator seats are ready.
- 5-minute match timer (05:00), server-authoritative start/end timestamps required.
- Match starts automatically when countdown reaches zero.
- Match ends at zero; show result and rematch action.

## Match arena layout
- 1v1: two large side-by-side creator video panels.
- 2v2: four creator video panels in a 2x2 grid.
- Each creator panel shows avatar/name, individual score and gift/like contribution.
- Team score is the sum of its two creators.
- Top bar: match mode, countdown/timer, both team scores.
- Bottom actions: gifts, comments, mic/camera controls, leave/report.
- Winner overlay: winning team/creator, final scores, rematch.

## Scoring and gift accounting already agreed
- Every 25 match likes = 1 score point; use floor(matchLikes / 25).
- Gift score equals verified gift coin value and is credited to the receiving creator's individual score.
- Team score is the sum of its members' scores.
- Coin price: 100 coins = USD 1.50 (USD 0.015 per coin).
- Gift revenue share: 70% creator / 30% platform, before gateway fees, taxes, refunds.
- Score and wallet credits must be created server-side from verified, idempotent transactions. Never accept client-submitted totals or mint coins on the client.

## Required implementation views (not all are separate app navigation pages)
1. Live List.
2. Live Broadcast / Watch.
3. Join Request / Invite response.
4. Existing Guest Split-screen and controls.
5. Match Lobby (mode, partner, opponent and readiness).
6. Partner/Team Invite flow.
7. Match Countdown.
8. Match Arena (1v1 or 2v2 responsive layout).
9. Match Result / Rematch.
10. Match History.
11. Wallet Overview.
12. Wallet Transactions.
13. Creator Earnings / Withdrawal status.

## Current code status at the time this plan was added
- Existing LiveKit broadcast and one-guest flow are present.
- Match mode selector and score calculation helpers are present.
- WalletEngine screen exists and has been reconnected to Settings on this branch.
- Partner matchmaking, 2v2 four-creator media permissions/layout, match lifecycle/countdown/timer, server-side likes/gift event ledger, match history, real payment integration and secure withdrawals are not yet complete.
- Keep existing feed, editor, profile, audio, settings, live broadcast and guest features unchanged unless explicitly requested.
