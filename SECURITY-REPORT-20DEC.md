# Security Report — 20 Dec 2026

## Verified (mock test pass)
- Owner-only Security Centre (frontend guard + backend withAuth owner)
- SecurityEvents + AuditLog additive sheets, login fail/OTP/auth fail record
- OTP rate limit CacheService + purana sheet limit, anti-enumeration
- Upload extension+mime+magic bytes+size check (book/cover/resume)
- Input validation envelope, body cap 20MB
- Secret scan repo: koi API key/private key nahi mila
- CSP meta + referrer policy (GitHub Pages)
- Command Centre printReport bug fix
- Tests: security 13/13, click-flow 30/30, command-centre 14/14, books 23/23

## Configured, not fully tested
- CSP me unsafe-inline zaroori hai (inline script/style) — inline XSS pura nahi rukta
- Backup status unknown — backend Drive backup verify nahi kar sakta

## Requires owner action
- Apps Script backend redeploy (clasp login) — tabhi security backend live hoga
- Google account 2-step verification owner khud on kare

## Not implemented
- WAF/DDoS/bot protection — GitHub Pages par control nahi, Cloudflare/domain chahiye
- IP-based rate limit — Apps Script me client IP nahi milta
- frame-ancestors header — GitHub Pages custom header nahi deta
- MFA app ke andar — OTP login hi hai, Google account MFA owner side hai
