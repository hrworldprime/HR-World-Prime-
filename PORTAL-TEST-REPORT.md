# HR World Prime AI Hub — Portal Test Report (2026-12-18)

| Test | Expected | Actual | Status |
|---|---|---|---|
| First page design | HR World Prime AI Hub, Looking for Job, Looking for Staff, small Team Login, HWP gold-ring hero + animation | Present in ai-hub.html; screenshot preview render (headless browser unavailable) | Pass (code) |
| Internal team preserved | CRM tabs/permissions/workflows unchanged | No internal tab/workflow code removed; only additive portal code + renderJobs name-collision fix | Pass (code) |
| JS syntax (frontend scripts) | No syntax errors | node --check pass on all 6 inline scripts | Pass |
| Backend syntax | No syntax errors | node --check pass on Code.gs copy | Pass |
| Duplicate element IDs | None | None found | Pass |
| Client registration → CRM sync | Same Clients sheet, unique Client ID, dedupe by email, syncStatus/verificationStatus saved | Implemented in submitCompanyRegistration_; additive columns appended (website, servicesRequired, verificationStatus, syncStatus, assignedManager, lastContactDate, nextFollowUpDate, registrationSource) | Pass (code) / Blocked live: Apps Script redeploy pending |
| Client profile update → CRM | Permitted fields only, internal notes hidden | updateMyClientProfile_ (client role only); notes/manager not returned by myClientProfile_ | Pass (code) / Blocked live: redeploy |
| Owner-only Client CRM | listClients/saveClient/deleteClient owner role only server-side | withAuth_ ['owner'] verified in code | Pass (code) |
| Candidate locked preview | No phone/email/resume in preview API | candidatePreview_ returns Locked strings; only resumeAvailable boolean | Pass (code) |
| Candidate search filters | Keyword/profile/skills AND-OR/city/state/preferred/exp band/qualification/industry/salary/notice/mode/language/recent/resume + chips/clear/sort/pagination/saved search | Implemented frontend + searchCandidatePreviews_ backend | Pass (code) / Blocked live: redeploy |
| Job filters (client manage + candidate live jobs) | Keyword/location/status/mode/sort; candidate location/mode/type filters | Implemented | Pass (code) |
| Application workflow | Apply, duplicate prevention, stage update own jobs only, statuses incl. Joined | applyJob_/updateApplicationStatus_ with ownership check | Pass (code) / Blocked live: redeploy |
| Paid unlock | Pending/failed never unlock; unlock only after verified payment, only paying client | requestUnlock_ pending only; verifyUnlock_ owner-only manual verification, marks payment Successful; listMyUnlocks_ own records only | Pass (manual flow) |
| Payment gateway | Razorpay/UPI server-side verification + webhook + invoice | NOT live — credentials + approved unlock price pending; placeholder/manual WhatsApp unlock | Blocked |
| Resume private storage | Secure upload/download | Resume link only; private file storage pending | Blocked |
| Live end-to-end (register→CRM→login→search→unlock) | Works on live site | Cannot pass until Apps Script backend redeployed from editor (browser step) | Blocked |

Rollback: GitHub previous commit par revert; sheet data delete nahi hoga. Local backups /tmp me liye gaye the.
Payment NOT live. Unlock sirf owner payment verify karne par.

Token wallet test (2026-12-18): backend + frontend JS syntax pass, duplicate IDs none, plan amounts/tokens present in UI+backend, unlock deduct guard balance>=100 code-checked, login-free 48h interval code-checked. Live Apps Script redeploy + gateway still pending, so live token credit/unlock not yet tested end-to-end.
