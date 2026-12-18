# HR World Prime AI Hub — Portal Upgrade (phased)
Backup/rollback: GitHub previous commit par revert; sheet data delete nahi hota. Local backup copies task ke time /tmp me liye gaye the.
Preserved: Internal Team CRM tabs, permissions, existing Candidates/Clients/Users/Jobs/Institutes/Accounts columns.
Same sheet/backend: additive tabs JobPostings, Applications, Unlocks, PortalPayments (setup() / sheet_() se bante hain).
Done in code: 3 areas (Internal Team Login small, Looking for Job=Candidate, Looking for Staff=Client), candidate extra profile fields+consent, company extra fields, job posting (Pending Review), live approved jobs, candidate apply + status, client candidate locked preview search, unlock request pending, owner verifyUnlock manual, applications list.
Pending live: Apps Script backend redeploy (browser), Razorpay/UPI credentials + approved unlock price + webhook, resume file upload/private storage (abhi resume link), company verification admin UI, saved jobs/candidates, interviews/notifications, invoices/refunds.
Payment NOT live. Unlock sirf owner payment verify karne par.
