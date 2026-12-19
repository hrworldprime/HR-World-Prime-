# AI Hub Audit — 20 Dec 2026 (Command Centre se pehle)

## Check kiya
- Website: ai-hub.html (8685 lines), 12 SEO/book pages, sitemap 13 URL, robots Allow + sitemap.
- Backend: Code.gs (3581 lines), 110 actions, Google Sheet additive sheets, OTP login.
- Permissions: 42 owner-only action groups; team add-only frontend+backend; client/candidate/bookuser alag role.
- Tests: click-flow 30/30 PASS, HWP Books store 23/23 PASS. Frontend ke saare API action backend me maujood, missing 0. Duplicate ID asal me 0 (template string false positive).

## Theek hai
- SEO pages: title/description/canonical/1 H1 sab par. Search Console verification file maujood, mat hatana.
- HWP Books: Our Books/New Authors alag, price screen par nahi (299 sirf payment link/code me), policy login baad.
- Data: existing sheets preserve, koi delete/overwrite nahi.

## Kamzor / toota
1. Backend live purana (18 Dec) — naye actions redeploy ke bina live nahi chalenge. Sabse bada blocker.
2. ai-hub.html me 9 H1 (SPA panels) — SEO kamzori, first screen locked isliye chheda nahi.
3. Owner ke liye ek jagah business overview/pending kaam nahi tha — Command Centre isi ke liye ban raha hai.
4. Follow-up/marketing/analytics/health ka backend record nahi tha — naye additive sheets se jod rahe hain.
5. Analytics configured nahi — first-party event record jod rahe hain, jhoothe visitor number nahi dikhayenge.

## Fix order
Audit → Command Centre (real metrics, date filter, pending, quick actions, daily briefing) → follow-up automation → marketing calendar → analytics events → health monitor → SEO check → mock test → push + live verify.
