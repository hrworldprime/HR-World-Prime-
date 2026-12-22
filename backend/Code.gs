/**
 * HR World Prime AI Hub — FREE backend (Google Apps Script + Google Sheets)
 * No paid service. Data lives in YOUR private Google Sheet.
 *
 * SECURITY DESIGN
 * - The Sheet must stay PRIVATE. Never share/publish it.
 * - Every request is role-checked SERVER-SIDE here. An HR session token
 *   can never fetch clients, and a Client session token can fetch no
 *   candidate/client/CRM data at all until the full system, even by
 *   calling this API directly.
 * - Login identity: WhatsApp number (primary) or email (fallback).
 *   OTP is always emailed (free) to the registered inbox.
 * - OTP: 6 digits, emailed via MailApp, expires in 10 minutes,
 *   single-use, max 5 attempts, max 3 requests / email / 15 minutes.
 * - Sessions: random tokens, stored server-side. Owner session 12 hours;
 *   client/candidate/team session 30 days sliding (use par renew) —
 *   dusri screen/app jaane par auto logout nahi, sirf Logout click par.
 * - The ONLY public writes are the candidate form and company
 *   registration (Client lead + forced Client-role login user).
 *   Everything else needs a valid session token.
 * - No secrets in GitHub: this file contains no passwords/keys.
 *   Owner emails below are identifiers, not credentials — login still
 *   requires the OTP sent to that inbox.
 */

var OWNER_EMAILS = ['careers.hrworldprime@outlook.in', 'info.hrworldprime@gmail.com', 'info.hrwprime@gmail.com'];
var OWNER_PHONE = '8700722831';              // owner WhatsApp number login
var OWNER_OTP_EMAIL = 'info.hrwprime@gmail.com'; // OTP for owner number goes here
var USER_FIELDS = ['email','role','name','addedAt','phone','empCode','position','joiningDate','internshipMonths','internshipEndDate','empStatus','leaveDate','fnfStatus','fnfPaidDate']; // empStatus Active/Left + FNF additive; Left = Emp Code inactive, login band, code dobara assign nahi
var NOTIFY_EMAIL = 'careers.hrworldprime@outlook.in';
var OTP_EXPIRY_MS = 10 * 60 * 1000;
var SESSION_EXPIRY_MS = 12 * 60 * 60 * 1000; // owner session expiry (security same)
var PERSISTENT_SESSION_MS = 30 * 24 * 60 * 60 * 1000; // client/candidate/team: 30 din sliding
function sessionExpiryForRole_(role) {
  return String(role || '').toLowerCase() === 'owner' ? SESSION_EXPIRY_MS : PERSISTENT_SESSION_MS;
}
var MAX_OTP_ATTEMPTS = 5;
var MAX_OTP_REQUESTS = 3;          // per email per 15 minutes
var OTP_WINDOW_MS = 15 * 60 * 1000;
/* Security Centre (additive): SecurityEvents = login/OTP/auth/upload
   failures + rate-limit hits; AuditLog = owner sensitive actions.
   OTP, session token, password ya payment reference kabhi in sheets me
   nahi likha jata; identifier masked + hash prefix ke saath save hota hai.
   Koi secret code me hardcode nahi hai (optional OTP pepper sirf Script
   Properties se, owner set kare to). */
var SECURITY_EVENT_FIELDS = ['id','createdAt','eventType','severity','actorEmail','actorRole','identifierMasked','identifierHash','action','detail'];
var AUDIT_LOG_FIELDS = ['id','createdAt','actorEmail','actorRole','action','entityType','entityId','detail'];
var MAX_OTP_REQUESTS_PER_IDENTIFIER = 5;  // CacheService, per identifier / 15 min (sheet wala 3/email limit alag se rehta hai)
var MAX_OTP_VERIFY_PER_IDENTIFIER = 15;   // CacheService, per identifier / 15 min (per-OTP 5 attempts alag se rehta hai)
var MAX_REQUEST_CHARS = 20 * 1024 * 1024; // book 10MB + cover 3MB base64 ke upar ki hard cap
var CURRENT_ACTION_ = '';
var CURRENT_ROLE_ = ''; // json_ notes-strip guard ke liye (withAuth_ set karta hai)

var CANDIDATE_FIELDS = ['id','createdAt','name','phone','email','location','profile',
  'experience','currentSalary','expectedSalary','resumeLink','notes','status','updatedAt','source',
  'placedCompany','joiningDate','placedSalary','serviceTillDate','addedAt','addedBy','invoiceNo',
  'skills','qualification','preferredLocation','noticePeriod','availability','preferredMode',
  'employmentType','industry','communicationSkills','currentTitle','candidateSummary']; // additive: candidateSummary = candidate ka apna summary; notes = internal CRM only
var CLIENT_FIELDS = ['id','createdAt','company','contactPerson','phone','email','location',
  'requirement','status','notes','updatedAt','industry','ownerName','mailSentDate','companyType','addedAt','addedBy',
  'website','servicesRequired','verificationStatus','syncStatus','assignedManager','lastContactDate','nextFollowUpDate','registrationSource',
  'lastInvoiceNo','lastPurchase','lastPaymentAt','purchaseHistory']; // additive: token purchase saved on CRM client account
var CLIENT_TYPES = ['Company','Recruitment Consultancy'];
var CANDIDATE_STATUSES = ['New','Screened','Interview','Shortlisted','Placed','Rejected'];
var CLIENT_STATUSES = ['Lead','Mail Done','Only Mail Sent','WhatsApp Sent','Discussion','Active','Active Client','Ongoing Client','Closed'];
var INSTITUTE_FIELDS = ['id','createdAt','institute','courses','location','phone','email','placementPerson','status','notes','updatedAt','addedAt','addedBy'];
var INSTITUTE_STATUSES = ['Lead','Mail Sent','WhatsApp Sent','Discussion','Tie-up Done','Closed'];
var JOB_FIELDS = ['code','profile','category','description','status','addedAt','addedBy'];
var ACTIVITY_FIELDS = ['id','createdAt','createdAtIst','actorName','actorRole','actorEmail','type','detail','actorEmpCode'];
var ACTIVITY_TYPES = ['login','candidate_add','institute_add','whatsapp_click','call_click','check_in','check_out'];
var ATTENDANCE_FIELDS = ['id','date','actorName','actorRole','actorEmail','checkIn','checkOut','status','actorEmpCode'];
var INCENTIVE_FIELDS = ['id','createdAt','empCode','memberName','memberEmail','type','candidateOrCompany','amount','date','status','notes','addedBy','invoiceNo','clientName','replacementTill']; // invoiceNo additive, number only
var INCENTIVE_TYPES = { candidate_joining: 200, company_hiring: 500 }; // default amount Rs
var INCENTIVE_STATUSES = ['Due','Paid']; // Replacement Active date se derive hota hai, Pending nahi dikhta
/* Team tasks/checklist/progress (additive tab, same sheet) */
var TEAM_TASK_FIELDS = ['id','createdAt','updatedAt','empCode','memberName','memberEmail','title','detail','dueDate','priority','status','progress','checklistJson','assignedBy'];
var TEAM_TASK_STATUSES = ['Pending','In Progress','Done'];
var ACCOUNT_FIELDS = ['id','createdAt','date','type','category','party','amount','paymentMode','reference','notes','updatedAt'];
var ACCOUNT_TYPES = ['Income','Expense','Capital'];
var CAPITAL_CATEGORIES = ['Owner Capital'];
var INCOME_CATEGORIES = ['Recruitment Fee','Consultancy Fee','Token Plan','Book Sale','Other Income'];
var EXPENSE_CATEGORIES = ['Laptop Rent','Office Rent','Salary','Intern Incentive','Travel','Phone/Internet',
  'Software/Tools','Marketing','Food','Electricity','Stationery','Other Expense'];
var PAYMENT_MODES = ['Cash','UPI','Bank Transfer','Cheque','Card','Other'];
/* Portal upgrade (additive only): new tabs in SAME sheet, existing tabs/columns untouched. */
var JOB_POSTING_FIELDS = ['id','createdAt','clientEmail','company','title','department','description','skills','qualification','experience','salary','employmentType','workMode','location','vacancies','workingDays','benefits','joiningTimeline','deadline','screeningQuestions','status','updatedAt','industry','responsibilities','incentives','languages','noticePreference','interviewProcess','documents','state','freeJob','expiresAt']; // additive: freeJob flag (posting unlimited free)
var APPLICATION_FIELDS = ['id','createdAt','jobId','jobTitle','company','candidateEmail','candidateName','status','updatedAt','interviewDate','interviewer','joiningDate','source','feedback','approvedAt','approvedBy','candidateId','mailSentAt','hrViewedAt','statusHistory','companySentAt','companySendStatus','companySendError']; // additive: company HR auto-mail route fields at end (2026-12-22)
var UNLOCK_FIELDS = ['id','createdAt','clientEmail','candidateId','status','paymentRef','amount','unlockedAt','updatedAt','tokensUsed'];
var PORTAL_PAYMENT_FIELDS = ['id','createdAt','clientEmail','candidateId','product','amount','status','gateway','gatewayRef','updatedAt','tokens','utr','proofNote',
  'invoiceNo','invoiceDate','clientId','company','confirmationStatus','confirmationSentAt','whatsappLink']; // additive payment-confirmation invoice fields
var UPI_ID = '8700722831@nyes';
var UPI_PAYEE_NAME = 'HR World Prime';
function upiLink_(amount, note) { return 'upi://pay?pa=' + UPI_ID + '&pn=' + encodeURIComponent(UPI_PAYEE_NAME) + '&am=' + Number(amount).toFixed(2) + '&cu=INR&tn=' + encodeURIComponent(note || 'HR World Prime token plan'); }
/* Token wallet (additive): plans approved 2026-12-18. 1 resume unlock = 100 tokens.
   Login par 1 token free; 48 hours baad next login par phir 1 free (client only). */
var TOKEN_PLANS = [{amount:299,tokens:30,credits:30,jobPosts:2,unlockCredits:10,name:'Starter Hiring Plan',benefits:'Unlimited Job Posts + 30 Credits + 10 Candidate Resume & Number Unlocks'},{amount:499,tokens:129,credits:129,jobPosts:0,unlockCredits:0},{amount:999,tokens:299,credits:299,jobPosts:0,unlockCredits:0},{amount:1999,tokens:699,credits:699,jobPosts:0,unlockCredits:0}];
var TOKEN_UNLOCK_COST = 100;
var TOKEN_LOGIN_FREE = 1;
var TOKEN_FREE_INTERVAL_MS = 48*60*60*1000;
var TOKEN_LEDGER_FIELDS = ['id','createdAt','clientEmail','type','tokens','balanceAfter','reference','note','jobPostCredits','unlockCredits']; // additive plan-benefit credits
/* Free job rule (Nidhi, 2026-12-20, final): har client ko 1 job post
   FREE aur PERMANENT live (band nahi hogi). Us par pehle 5 candidate se
   direct connect free; 5th response ke baad response ruk jata hai,
   payment ke baad hi aage ke response/connect khulte hain.
   Candidate search se number unlock hamesha payment se hi hota hai. */
var FREE_JOB_RESPONSES = 5;
/* HWP internal wallet (owner-only, additive tab): petty cash + client payment credits.
   Reserve note: keep up to Rs 1,000 reserve in wallet when client payments start. */
var INTERNAL_WALLET_FIELDS = ['id','createdAt','date','type','category','amount','balanceAfter','party','reference','note','addedBy'];
var INTERNAL_WALLET_RESERVE = 1000;
/* Book sale (additive): The Real Side of HR, Rs299, India + worldwide.
   Download is NEVER public: buyer pays UPI 8700722831@nyes, submits UTR,
   owner verifies, only then a private download token is emailed.
   The actual file link lives ONLY in Script Properties
   (BOOK_DOWNLOAD_URL_PDF / BOOK_DOWNLOAD_URL_EPUB, private Drive links
   set by owner) - never in GitHub code or the public page. */
var BOOK_TITLE = 'The Real Side of HR - My HR Journey';
var BOOK_PRICE = 299;
var BOOK_ORDER_FIELDS = ['id','createdAt','name','email','phone','country','format','amount','status','utr','proofNote','downloadToken','tokenExpiresAt','verifiedAt','updatedAt','confirmationStatus'];
var PAYROLL_FIELDS = ['id','createdAt','month','empCode','employeeName','email','monthlySalary','workingDays','presentDays','leaveDays','allowances','pf','esi','tds','otherDeduction','netSalary','status','paidDate','notes','addedBy'];
var JOB_ALERT_FIELDS = ['id','createdAt','name','email','phone','role','city','status','source','category','preference'];
/* HWP Books public authors (additive): Sell Your Book form -> CRM BookAuthors.
   Owner-only list; duplicate WhatsApp number + book title is not saved twice. */
var BOOK_AUTHOR_FIELDS = ['id','createdAt','authorName','bookTitle','whatsapp','status','source','addedBy','updatedAt','notes','price','description','bookFileName','bookFileLink','coverFileName','coverFileLink','listedAt'];
var BOOK_AUTHOR_STATUSES = ['New','Under Review','Connected','Listed','Closed'];
/* Author profile inquiries (additive): public form on nidhi-tanwar.html ->
   CRM AuthorInquiries, owner-only list. Duplicate email+message in 24h
   is not saved twice. */
var AUTHOR_INQUIRY_FIELDS = ['id','createdAt','name','email','phone','category','message','source','consent','status','assignedTo','followUpDate','notes','addedBy','updatedAt'];
var AUTHOR_INQUIRY_CATEGORIES = ['Author Inquiry','Book Inquiry','Speaking / Collaboration','Other'];
var AUTHOR_INQUIRY_STATUSES = ['New','Contacted','In Progress','Resolved','Closed'];

/* HWP Books store (additive only): separate tabs, existing CRM tabs untouched.
   Price lives ONLY in these backend sheets / owner responses. Public book
   responses never carry price, payLink or bookFileLink. Payment is manual
   UPI + owner verification; nothing is marked paid before verifyStorePayment.
   Bookstore login reuses the existing email OTP system with role 'bookuser'
   (no password is ever accepted or stored). Author books: 70% author /
   30% HWP. Own (shelf=ours) books: 100% HWP. */
var BOOK_FIELDS = ['id','createdAt','updatedAt','title','authorName','authorEmail','authorPhone','shelf','category','categoryId','description','language','format','price','mrp','stock','inventory','salesCount','rating','coverFileName','coverFileLink','bookFileName','bookFileLink','status','active','source','sourceAuthorId','addedBy','publishedAt'];
var BOOK_CATEGORY_FIELDS = ['id','createdAt','updatedAt','name','slug','description','status','active','sortOrder','addedBy'];
var BOOKSTORE_USER_FIELDS = ['id','createdAt','updatedAt','name','email','mobile','phone','country','city','address','termsAcceptedAt','privacyAcceptedAt','status','addedBy'];
var BOOK_CART_FIELDS = ['id','createdAt','updatedAt','userEmail','email','bookId','qty','quantity','status'];
var STORE_ORDER_FIELDS = ['id','createdAt','updatedAt','orderNo','userEmail','email','name','mobile','phone','addressId','addressJson','subtotal','total','amount','currency','status','paymentStatus','clientOrderKey','authorShare','hwpShare','notes','verifiedAt','cancelledAt','refundedAt'];
var STORE_ORDER_ITEM_FIELDS = ['id','createdAt','orderId','bookId','title','authorName','shelf','format','qty','quantity','unitPrice','price','lineTotal','authorShare','hwpShare'];
var STORE_PAYMENT_FIELDS = ['id','createdAt','updatedAt','orderId','userEmail','email','amount','method','status','utr','proofNote','proofSubmittedAt','paymentRef','verifiedAt','verifiedBy'];
var BOOK_ACCESS_FIELDS = ['id','createdAt','updatedAt','userEmail','email','bookId','orderId','status','grantedAt','revokedAt','source'];
var BOOK_WISHLIST_FIELDS = ['id','createdAt','updatedAt','userEmail','email','bookId','status'];
var BOOK_ADDRESS_FIELDS = ['id','createdAt','updatedAt','userEmail','email','name','mobile','phone','addressLine1','addressLine2','city','state','pinCode','country','isDefault','status'];
var BOOK_SUPPORT_FIELDS = ['id','createdAt','updatedAt','userEmail','email','name','mobile','subject','message','orderId','bookId','status'];
var BOOK_AUDIT_FIELDS = ['id','createdAt','actorEmail','actorRole','action','entityType','entityId','detail'];
var FOLLOWUP_FIELDS = ['id','createdAt','updatedAt','title','relatedType','relatedId','assignedTo','priority','dueDate','status','source','completedAt','createdBy'];
var MARKETING_FIELDS = ['id','createdAt','updatedAt','campaign','platform','contentType','caption','audience','scheduledDate','status','destinationUrl','metrics','createdBy'];
var ANALYTICS_FIELDS = ['id','createdAt','event','page','source','detail'];
var SYSTEM_EVENT_FIELDS = ['id','createdAt','level','area','message','detail'];
var BOOK_CATEGORY_SEED = ['HR & Human Resources','Recruitment & Talent Acquisition','Career Development','Business & Entrepreneurship','Leadership & Management','Psychology & Human Behaviour','Self-Development','Fiction & Novels','HWP Original Publications','Other Categories'];
var OWN_BOOK_ID = 'hwp-own-the-real-side-of-hr';
var RESUME_FILE_FIELDS = ['id','createdAt','candidateEmail','fileName','mimeType','size','chunkIndex','chunkCount','data'];
var APPLICATION_STATUSES = ['Applied','Under Review','Shortlisted','On Hold','Interview Scheduled','Interview Done','Selected','Offer Released','Hired','Joined','Rejected','Withdrawn'];
/* Client Authorised Access (additive): account owner (director/registered
   contact) apne HR/HOD ko same company dashboard ka limited access de
   sakta hai. Authorised person apne mobile/email par OTP se login karta
   hai; session hamesha accountEmail se bandha rehta hai, isliye dusri
   company ka data kabhi nahi khulta. Owner PIN flow isse bilkul alag hai. */
var CLIENT_ACCESS_FIELDS = ['id','createdAt','updatedAt','accountEmail','company','personName','position','mobile','email','permissionsJson','status','invitedBy','lastLoginAt','revokedAt'];
var CLIENT_ACCESS_STATUSES = ['Active','Revoked'];
var CLIENT_PERMISSION_KEYS = ['viewHiring','manageJobs','searchCandidates','unlockCandidates','manageApplications','viewWallet','makePayments','editProfile','manageAccess'];
var SESSION_FIELDS = ['token','email','role','expiresAt','createdAt','accountEmail','accessId'];

/* ---------------- setup (run once from the Apps Script editor) ---------------- */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, 'Candidates', CANDIDATE_FIELDS);
  ensureSheet_(ss, 'Clients', CLIENT_FIELDS);
  ensureSheet_(ss, 'Users', USER_FIELDS);       // HR (owner-added) + Client (company registration) login users
  ensureSheet_(ss, 'Accounts', ACCOUNT_FIELDS);  // owner-only P&L / payments / expenses
  ensureSheet_(ss, 'Institutes', INSTITUTE_FIELDS); // owner-only campus placement institutes
  ensureSheet_(ss, 'Jobs', JOB_FIELDS);           // public job profile list (HWP001...) shown to candidates
  ensureSheet_(ss, 'Activity', ACTIVITY_FIELDS);  // team login/add/connect log (notifications + reports)
  ensureSheet_(ss, 'Attendance', ATTENDANCE_FIELDS); // team check-in/out; Sat-Sun weekly off
  ensureSheet_(ss, 'Incentives', INCENTIVE_FIELDS);  // team incentives; owner fills, team sirf apna dekhti hai
  ensureSheet_(ss, 'JobPostings', JOB_POSTING_FIELDS);
  try { ensureFirstJobPosting_(); } catch (e) { /* seeded on first listing too */ }
  ensureSheet_(ss, 'Applications', APPLICATION_FIELDS);
  ensureSheet_(ss, 'JobApplySessions', JOB_APPLY_SESSION_FIELDS); // Job Openings apply tokens (hash only)
  ensureSheet_(ss, 'CandidateRegOtps', CANDIDATE_REG_OTP_FIELDS); // pending candidate registration email codes (hash only)
  ensureSheet_(ss, 'CandidateServicePlans', CANDIDATE_SERVICE_PLAN_FIELDS); // candidate Rs99/month service plan
  ensureSheet_(ss, 'CandidateProPlans', CANDIDATE_PRO_PLAN_FIELDS); // candidate Pro Rs399/90 days
  ensureSheet_(ss, 'CandidateProMessages', CANDIDATE_PRO_MESSAGE_FIELDS); // Pro recruiter direct messages
  ensureSheet_(ss, 'Unlocks', UNLOCK_FIELDS);
  ensureSheet_(ss, 'ResumeFiles', RESUME_FILE_FIELDS); // private resume chunks (backend reference)
  ensureSheet_(ss, 'PortalPayments', PORTAL_PAYMENT_FIELDS);
  ensureSheet_(ss, 'TokenLedger', TOKEN_LEDGER_FIELDS);
  ensureSheet_(ss, 'TeamTasks', TEAM_TASK_FIELDS); // individual task/checklist/progress
  ensureSheet_(ss, 'InternalWallet', INTERNAL_WALLET_FIELDS); // owner-only petty cash / internal wallet
  ensureSheet_(ss, 'BookOrders', BOOK_ORDER_FIELDS);
  ensureSheet_(ss, 'JobAlerts', JOB_ALERT_FIELDS);
  ensureSheet_(ss, 'Payroll', PAYROLL_FIELDS); // owner-only payroll // candidate job-alert subscriptions // book sale orders Rs299, owner-verified download
  ensureSheet_(ss, 'BookAuthors', BOOK_AUTHOR_FIELDS); // HWP Books public author submissions, owner-only in CRM
  ensureSheet_(ss, 'AuthorInquiries', AUTHOR_INQUIRY_FIELDS); // author profile inquiries, owner-only in CRM
  ensureSheet_(ss, 'Books', BOOK_FIELDS);
  ensureSheet_(ss, 'BookCategories', BOOK_CATEGORY_FIELDS);
  ensureSheet_(ss, 'BookstoreUsers', BOOKSTORE_USER_FIELDS);
  ensureSheet_(ss, 'BookCarts', BOOK_CART_FIELDS);
  ensureSheet_(ss, 'StoreOrders', STORE_ORDER_FIELDS);
  ensureSheet_(ss, 'StoreOrderItems', STORE_ORDER_ITEM_FIELDS);
  ensureSheet_(ss, 'StorePayments', STORE_PAYMENT_FIELDS);
  ensureSheet_(ss, 'BookAccess', BOOK_ACCESS_FIELDS);
  ensureSheet_(ss, 'BookWishlists', BOOK_WISHLIST_FIELDS);
  ensureSheet_(ss, 'BookAddresses', BOOK_ADDRESS_FIELDS);
  ensureSheet_(ss, 'BookSupport', BOOK_SUPPORT_FIELDS);
  ensureSheet_(ss, 'BookAudit', BOOK_AUDIT_FIELDS);
  try { ensureBookStoreSeed_(); } catch (e) { /* seeded lazily on first store call too */ }
  ensureSheet_(ss, 'ClientAuthorisedAccess', CLIENT_ACCESS_FIELDS); // client HR/HOD authorised access
  ensureSheet_(ss, 'SecurityEvents', SECURITY_EVENT_FIELDS); // owner-only Security Centre
  ensureSheet_(ss, 'AssistantChats', ASSISTANT_CHAT_FIELDS); // Assistant sawal-jawab record, login ke saath
  ensureSheet_(ss, 'AuditLog', AUDIT_LOG_FIELDS);           // owner sensitive actions
  ensureSheet_(ss, 'Otps', ['email','otpHash','expiresAt','attempts','requestedAt']);
  ensureSheet_(ss, 'Sessions', SESSION_FIELDS);
  try { installFormTrigger(); } catch (e) { /* form may not be linked yet; run installFormTrigger() later */ }
  return 'Setup complete. Sheets created: Candidates, Clients, Users, Accounts, Institutes, Jobs, Activity, Attendance, Incentives, Otps, Sessions.';
}

/* ---------------- Google Form -> CRM sync ----------------
 * Candidate Registration Form responses land in tab "Form responses 1"
 * of this same spreadsheet. This installable trigger copies each new
 * response into the Candidates sheet (status New, source "Google Form")
 * and emails a notification, exactly like the AI Hub form. */
function installFormTrigger() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var exists = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'onFormSubmit' &&
      t.getEventType() === ScriptApp.EventType.ON_FORM_SUBMIT;
  });
  if (!exists) {
    ScriptApp.newTrigger('onFormSubmit').forSpreadsheet(ss).onFormSubmit().create();
  }
  return exists ? 'Form trigger already installed.' : 'Form trigger installed.';
}
function onFormSubmit(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var nv = (e && e.namedValues) || {};
    function val(header) {
      var v = nv[header];
      return Array.isArray(v) ? String(v[0] || '') : String(v || '');
    }
    var notice = clean_(val('Notice Period / Joining Availability'), 120);
    var extra = clean_(val('Anything else we should know'), 800);
    var notes = [notice ? 'Notice/Joining: ' + notice : '', extra]
      .filter(function (s) { return s; }).join('\n');
    var c = cleanCandidate_({
      name: val('Full Name'),
      phone: val('WhatsApp Number'),
      email: val('Email'),
      location: val('Current Location'),
      profile: val('Profile / Role you are looking for'),
      experience: val('Total Experience'),
      currentSalary: val('Current Salary (monthly)'),
      expectedSalary: val('Expected Salary (monthly)'),
      resumeLink: val('Resume Link (Google Drive link)'),
      notes: notes,
      status: 'New',
      source: 'Google Form'
    });
    if (!c.name || !c.phone || !c.profile) return; // incomplete row; raw response stays in form tab
    c.id = Utilities.getUuid();
    c.createdAt = new Date().toISOString();
    c.updatedAt = c.createdAt;
    c.addedAt = c.createdAt;
    c.addedBy = 'Candidate (self)';
    c.status = 'New';
    appendRow_('Candidates', CANDIDATE_FIELDS, c);
  try { autoFollowUp_('Candidate ko call karo: ' + c.name, 'Candidate', c.id, 'Candidate registration'); } catch (e3) {}
    try {
      MailApp.sendEmail(NOTIFY_EMAIL, 'New candidate: ' + c.name + ' (' + c.profile + ')',
        'A new candidate registered via the Google Form.\n\nName: ' + c.name +
        '\nPhone: ' + c.phone + '\nEmail: ' + c.email + '\nLocation: ' + c.location +
        '\nProfile: ' + c.profile + '\nExperience: ' + c.experience +
        '\n\nLogin to the AI Hub to view full details.');
    } catch (err) { /* notification is best-effort; data is already saved */ }
  } finally {
    lock.releaseLock();
  }
}
function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
  } else {
    // Migration: add any missing headers (e.g. Users.phone) without wiping data.
    var existing = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0]
      .map(function (h) { return String(h).trim(); });
    headers.forEach(function (h) {
      if (existing.indexOf(h) < 0) {
        sh.getRange(1, existing.length + 1).setValue(h);
        existing.push(h);
      }
    });
  }
  return sh;
}
var SHEET_CACHE_ = {};
function sheet_(name) {
  if (SHEET_CACHE_[name]) return SHEET_CACHE_[name];
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var map = { Candidates: CANDIDATE_FIELDS, Clients: CLIENT_FIELDS,
    Users: USER_FIELDS, Accounts: ACCOUNT_FIELDS, Institutes: INSTITUTE_FIELDS, Jobs: JOB_FIELDS, Activity: ACTIVITY_FIELDS, Attendance: ATTENDANCE_FIELDS, Incentives: INCENTIVE_FIELDS, JobPostings: JOB_POSTING_FIELDS, Applications: APPLICATION_FIELDS, JobApplySessions: JOB_APPLY_SESSION_FIELDS, CandidateRegOtps: CANDIDATE_REG_OTP_FIELDS, CandidateServicePlans: CANDIDATE_SERVICE_PLAN_FIELDS, CandidateProPlans: CANDIDATE_PRO_PLAN_FIELDS, CandidateProMessages: CANDIDATE_PRO_MESSAGE_FIELDS, Unlocks: UNLOCK_FIELDS, PortalPayments: PORTAL_PAYMENT_FIELDS, TokenLedger: TOKEN_LEDGER_FIELDS, TeamTasks: TEAM_TASK_FIELDS, InternalWallet: INTERNAL_WALLET_FIELDS, BookOrders: BOOK_ORDER_FIELDS, JobAlerts: JOB_ALERT_FIELDS, Payroll: PAYROLL_FIELDS, BookAuthors: BOOK_AUTHOR_FIELDS, AuthorInquiries: AUTHOR_INQUIRY_FIELDS, Books: BOOK_FIELDS, BookCategories: BOOK_CATEGORY_FIELDS, BookstoreUsers: BOOKSTORE_USER_FIELDS, BookCarts: BOOK_CART_FIELDS, StoreOrders: STORE_ORDER_FIELDS, StoreOrderItems: STORE_ORDER_ITEM_FIELDS, StorePayments: STORE_PAYMENT_FIELDS, BookAccess: BOOK_ACCESS_FIELDS, BookWishlists: BOOK_WISHLIST_FIELDS, BookAddresses: BOOK_ADDRESS_FIELDS, BookSupport: BOOK_SUPPORT_FIELDS, BookAudit: BOOK_AUDIT_FIELDS, ClientAuthorisedAccess: CLIENT_ACCESS_FIELDS, AssistantChats: ASSISTANT_CHAT_FIELDS, SecurityEvents: SECURITY_EVENT_FIELDS, AuditLog: AUDIT_LOG_FIELDS, ResumeFiles: RESUME_FILE_FIELDS, MatchResults: MATCH_RESULT_FIELDS, MatchNotifications: MATCH_NOTIFICATION_FIELDS, FollowUpTasks: FOLLOWUP_FIELDS, MarketingContent: MARKETING_FIELDS, AnalyticsEvents: ANALYTICS_FIELDS, SystemEvents: SYSTEM_EVENT_FIELDS,
    Otps: ['email','otpHash','expiresAt','attempts','requestedAt'],
    Sessions: SESSION_FIELDS };
  var sh = ensureSheet_(ss, name, map[name]); SHEET_CACHE_[name] = sh; return sh;
}

/* ---------------- HTTP entry points ---------------- */
function doGet() {
  return json_({ ok: true, service: 'HR World Prime AI Hub backend', status: 'running' });
}
var READ_ONLY_ACTIONS_ = { me:1, listBooksPublic:1, listBookCategories:1, getBookPublic:1,
  listStoreBooks:1, listJobs:1, listJobPostings:1, jobApplyCounts:1, cartList:1,
  myLibrary:1, myStoreOrders:1, wishlistList:1, addressList:1, myBookProfile:1,
  clientDashboardBootstrap:1, liveCounts:1, listMyJobPostings:1, listMyUnlocks:1,
  listJobApplications:1, listMyPayments:1, myTokenWallet:1, myClientProfile:1,
  listAuthorisedAccess:1, searchCandidatePreviews:1 };
var READ_ALL_CACHE_ = {};
function doPost(e) {
  /* QA-10: WRITE request ek hi script lock ke andar chalti hai — do write
     ek saath Sheet read-modify-write nahi kar sakti, double-credit race
     band hai. READ-ONLY action lock nahi legi (v5): pehle dashboard +
     candidate search + books calls ek hi queue me 20s+ rukti thi aur
     Library/Orders timeout hoti thi. Read path sheet mutate nahi karta
     (session sliding renewal read-only me skip hai). */
  var lock = null;
  try {
    var rawBody = (e && e.postData && e.postData.contents) || '{}';
    if (typeof rawBody !== 'string' || rawBody.length > MAX_REQUEST_CHARS)
      throw new Error('Request too large.');
    var req;
    try { req = JSON.parse(rawBody); } catch (parseErr) { throw new Error('Invalid request.'); }
    if (!validObject_(req)) throw new Error('Invalid request.');
    if (req.data !== undefined && req.data !== null && !validObject_(req.data))
      throw new Error('Invalid request data.');
    var action = validString_(req.action, 60, 'action', true);
    CURRENT_ACTION_ = action;
    READ_ALL_CACHE_ = {};
    if (!READ_ONLY_ACTIONS_[action]) {
      lock = LockService.getScriptLock();
      lock.waitLock(20000);
    }
    switch (action) {
      case 'submitCandidate': return json_(submitCandidate_(req.data || {}));       // public: sends email code, registration completes after verify
      case 'verifyCandidateRegistrationOtp': return json_(verifyCandidateRegistrationOtp_(req)); // public: email code verify -> registration + apply token
      case 'getLoiCc': return json_(withAuth_(req, ['owner'], function () { return { cc: loiCcEmails_() }; })); // owner only
      case 'getJobApplyContacts': return json_(getJobApplyContacts_(req)); // registered candidate only (apply token)
      case 'getJobPackages': return json_(getJobPackages_(req)); // package internal: registered candidate only
      case 'recordJobApplication': return json_(recordJobApplication_(req)); // registered candidate only (apply token)
      case 'getCandidatePlan': return json_(getCandidatePlan_(req)); // candidate tab: free applies + Rs99 plan status
      case 'getCandidateReceipts': return json_(getCandidateReceipts_(req)); // candidate account only: own plan receipts, UTR last digits only
      case 'requestCandidateServicePlan': return json_(requestCandidateServicePlan_(req)); // Rs99/month service charges
      case 'submitCandidateServicePaymentProof': return json_(submitCandidateServicePaymentProof_(req)); // UTR proof, owner verifies
      case 'getCandidateBenefits': return json_(getCandidateBenefits_(req)); // paid plan only: ATS formats + tips
      case 'requestCandidateProPlan': return json_(requestCandidateProPlan_(req)); // Pro Rs399/90d ya All Rs999/365d (req.plan), UPI only after Pay click
      case 'submitCandidateProPaymentProof': return json_(submitCandidateProPaymentProof_(req)); // UTR proof, owner verifies
      case 'sendCandidateProMessage': return json_(sendCandidateProMessage_(req)); // Pro only: direct message to recruiter
      case 'jobApplyCounts': return json_(jobApplyCounts_()); // public counts only, no candidate data
      case 'uploadJobResume': return json_(uploadJobResume_(req)); // registered candidate, private Drive, no link returned
      case 'getJobCandidateState': return json_(getJobCandidateState_(req)); // own resume status + applications from CRM
      case 'withdrawJobApplication': return json_(withdrawJobApplication_(req)); // own application only
      case 'jobAlertSubscribe': return json_(jobAlertSubscribe_(req.data || {})); // public job alert
      case 'submitBookAuthor': return json_(submitBookAuthor_(req.data || {})); // public HWP Books author form
      case 'submitAuthorInquiry': return json_(submitAuthorInquiry_(req.data || {})); // public author profile form
      case 'listAuthorInquiries': return json_(withAuth_(req, ['owner'], function () { return { authorInquiries: readAll_('AuthorInquiries', AUTHOR_INQUIRY_FIELDS) }; }));
      case 'updateAuthorInquiry': return json_(withAuth_(req, ['owner'], function (s) { var r = updateAuthorInquiry_(validId_(req.id), req.data || {}); logAudit_(s, 'updateAuthorInquiry', 'AuthorInquiries', r.id, 'status=' + r.status); return r; }));
      case 'listStoreBooks': return json_(listStoreBooks_()); // public: owner-approved (Listed) books only
      case 'listBookAuthors': return json_(withAuth_(req, ['owner'], function () { return { bookAuthors: readAll_('BookAuthors', BOOK_AUTHOR_FIELDS) }; }));
      case 'updateBookAuthorStatus': return json_(withAuth_(req, ['owner'], function (s) { var r = updateBookAuthorStatus_(validId_(req.id), validString_(req.status, 30, 'status', true)); logAudit_(s, 'updateBookAuthorStatus', 'BookAuthors', r.id, 'status=' + r.status); return r; }));
      case 'deleteBookAuthor': return json_(withAuth_(req, ['owner'], function (s) { var id = validId_(req.id); var r = deleteBookAuthor_(id); logAudit_(s, 'deleteBookAuthor', 'BookAuthors', id, ''); return r; }));
      case 'listJobs':        return json_(listJobs_());                            // public job profiles
      case 'assistantChat':   return json_(assistantChat_(req)); // public Assistant; login ho to record usi login se judta hai, warna Guest
      case 'submitCompanyRegistration': return json_(submitCompanyRegistration_(req.data || {})); // public registration
      case 'submitClientLead': return json_(submitCompanyRegistration_(req.data || {}));     // legacy alias
      case 'requestOtp':      return json_(requestOtp_(req.identifier || req.phone || req.email, req.loginMode || (req.data && req.data.loginMode)));
      case 'verifyOtp':       return json_(verifyOtp_(req.identifier || req.phone || req.email, req.otp, req.ownerPin, req.loginMode || (req.data && req.data.loginMode)));
      case 'logout':          return json_(logout_(req.token));
      case 'me':              return json_(withAuth_(req, ['owner','hr','freelancer','client','candidate','bookuser'], function (s) {
                                return { email: s.loginEmail || s.email, accountEmail: s.accountEmail || s.email, role: s.role, name: s.name || '', empCode: s.empCode || '', phone: s.phone || phoneForEmail_(s.loginEmail || s.email), company: s.company || '', accessRole: s.accessRole || '', accessId: s.accessId || '', isAccountOwner: s.role === 'client' ? !!s.isAccountOwner : false, permissions: s.permissions || null }; }));
      case 'dashboard':       return json_(withAuth_(req, ['owner','hr','freelancer'], dashboard_));
      case 'listCandidates':  return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                return { candidates: visibleRowsForTeam_(s, readAll_('Candidates', CANDIDATE_FIELDS)) }; })); // team: sirf apne added, pura database nahi
      // Team (HR + Freelancer) sirf NAYA candidate add kar sakti hai — edit owner-only.
      case 'saveCandidate':   return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                if (s.role !== 'owner' && req.data && req.data.id)
                                  throw new Error('Team sirf naya candidate add kar sakti hai. Edit sirf owner kar sakti hai.');
                                var candData = req.data || {}; if (s.role !== 'owner') candData.invoiceNo = ''; // invoice number owner-set only
                                var savedCand = saveRow_('Candidates', CANDIDATE_FIELDS, candData, CANDIDATE_STATUSES, actorLabel_(s));
                                if (s.role !== 'owner' && !(req.data && req.data.id))
                                  logActivity_(s, 'candidate_add', savedCand.name + ' (' + savedCand.profile + ') — ' + savedCand.phone);
                                return { candidate: savedCand }; }));
      case 'deleteCandidate': return json_(withAuth_(req, ['owner'], function (s) {
                                var id = validId_(req.id); var done = deleteRow_('Candidates', id);
                                if (done) logAudit_(s, 'deleteCandidate', 'Candidates', id, '');
                                return { deleted: done }; }));
      // Clients: OWNER ONLY — enforced here, not just hidden in the UI.
      case 'listClients':     return json_(withAuth_(req, ['owner'], function () {
                                return { clients: readAll_('Clients', CLIENT_FIELDS) }; }));
      case 'saveClient':      return json_(withAuth_(req, ['owner'], function (s) {
                                return { client: saveRow_('Clients', CLIENT_FIELDS, req.data || {}, CLIENT_STATUSES, actorLabel_(s)) }; }));
      case 'deleteClient': return json_(withAuth_(req, ['owner'], function (s) {
                                var id = validId_(req.id); var done = deleteRow_('Clients', id);
                                if (done) logAudit_(s, 'deleteClient', 'Clients', id, '');
                                return { deleted: done }; }));
      // Campus Placement Institutes: owner sab; internal HR team sirf list + naya ADD
      // (edit/delete/download nahi); Freelancer ko bilkul blocked — enforced here.
      case 'listInstitutes':  return json_(withAuth_(req, ['owner','hr'], function (s) {
                                return { institutes: visibleRowsForTeam_(s, readAll_('Institutes', INSTITUTE_FIELDS)) }; })); // HR: sirf apne added
      case 'addInstitute':    return json_(withAuth_(req, ['owner','hr'], function (s) {
                                if (s.role !== 'owner' && req.data && req.data.id)
                                  throw new Error('HR team sirf naya institute add kar sakti hai. Edit sirf owner kar sakti hai.');
                                var savedInst = saveRow_('Institutes', INSTITUTE_FIELDS, req.data || {}, INSTITUTE_STATUSES, actorLabel_(s));
                                if (s.role === 'hr')
                                  logActivity_(s, 'institute_add', savedInst.institute + (savedInst.location ? ' (' + savedInst.location + ')' : '') + ' — ' + savedInst.phone);
                                return { institute: savedInst }; }));
      case 'updateInstitute': return json_(withAuth_(req, ['owner'], function (s) {
                                return { institute: saveRow_('Institutes', INSTITUTE_FIELDS, req.data || {}, INSTITUTE_STATUSES, actorLabel_(s)) }; }));
      case 'saveInstitute':   return json_(withAuth_(req, ['owner'], function (s) {
                                return { institute: saveRow_('Institutes', INSTITUTE_FIELDS, req.data || {}, INSTITUTE_STATUSES, actorLabel_(s)) }; }));
      case 'deleteInstitute': return json_(withAuth_(req, ['owner'], function (s) {
                                var id = validId_(req.id); var done = deleteRow_('Institutes', id);
                                if (done) logAudit_(s, 'deleteInstitute', 'Institutes', id, '');
                                return { deleted: done }; }));
      // Accounts (P&L / payments / expenses): OWNER ONLY — enforced here.
      case 'listAccounts':    return json_(withAuth_(req, ['owner'], function () {
                                return { accounts: readAll_('Accounts', ACCOUNT_FIELDS) }; }));
      case 'addAccount':      return json_(withAuth_(req, ['owner'], function (s) {
                                var a = saveAccount_(req.data || {}); logAudit_(s, 'addAccount', 'Accounts', a.id, 'type=' + clean_(a.type, 30));
                                return { account: a }; }));
      case 'updateAccount':   return json_(withAuth_(req, ['owner'], function (s) {
                                var a = saveAccount_(req.data || {}); logAudit_(s, 'updateAccount', 'Accounts', a.id, 'type=' + clean_(a.type, 30));
                                return { account: a }; }));
      case 'deleteAccount': return json_(withAuth_(req, ['owner'], function (s) {
                                var id = validId_(req.id); var done = deleteRow_('Accounts', id);
                                if (done) logAudit_(s, 'deleteAccount', 'Accounts', id, '');
                                return { deleted: done }; }));
      case 'accountsSummary': return json_(withAuth_(req, ['owner'], function () {
                                return accountsSummary_(); }));
      case 'listUsers':       return json_(withAuth_(req, ['owner'], function () {
                                return { users: readAll_('Users', USER_FIELDS) }; }));
      case 'addUser':         return json_(withAuth_(req, ['owner'], function (s) { var r = addUser_(req.data || {}); logAudit_(s, 'addUser', 'Users', normEmail_((req.data || {}).email), 'role=' + clean_((req.data || {}).role, 20)); return r; }));
      case 'removeUser':      return json_(withAuth_(req, ['owner'], function (s) {
                                var em = validString_(req.email, 120, 'email', true); deleteUser_(em);
                                logAudit_(s, 'removeUser', 'Users', normEmail_(em), ''); return { removed: true }; }));
      case 'setEmpCode':      return json_(withAuth_(req, ['owner'], function (s) {
                                var r = setEmpCode_(validString_(req.email, 120, 'email', true), validString_(req.empCode, 30, 'empCode'));
                                logAudit_(s, 'setEmpCode', 'Users', r.email, 'empCode=' + r.empCode); return r; }));
      case 'setJoiningDate':  return json_(withAuth_(req, ['owner'], function () {
                                return setJoiningDate_(req.email, req.joiningDate); }));
      // Emp Active/Left + FNF: sirf owner. Left par Emp Code inactive (login band),
      // data delete nahi hota, code dobara kisi aur ko assign nahi hota.
      case 'setEmpStatus':    return json_(withAuth_(req, ['owner'], function (s) {
                                var r = setEmpStatus_(validString_(req.email, 120, 'email', true), validString_(req.empStatus, 20, 'empStatus', true), validString_(req.leaveDate, 20, 'leaveDate'));
                                logAudit_(s, 'setEmpStatus', 'Users', r.email, 'empStatus=' + r.empStatus); return r; }));
      case 'markFnfPaid':     return json_(withAuth_(req, ['owner'], function (s) {
                                var r = markFnfPaid_(s, validString_(req.email, 120, 'email', true));
                                logAudit_(s, 'markFnfPaid', 'Users', r.email, 'entriesPaid=' + r.entriesPaid); return r; }));
      // Team dashboard Emp Code wise: team ko sirf apna, owner ko sabka.
      case 'teamDashboard':   return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                return teamDashboard_(s); }));
      // Team tasks: owner assign/delete sabke; team sirf apna task/progress/checklist.
      case 'saveTeamTask':    return json_(withAuth_(req, ['owner'], function (s) {
                                return { task: saveTeamTask_(s, req.data || {}) }; }));
      case 'updateTeamTask':  return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                return { task: updateTeamTask_(s, req.data || {}) }; }));
      case 'deleteTeamTask': return json_(withAuth_(req, ['owner'], function (s) {
                                var id = validId_(req.id); var done = deleteRow_('TeamTasks', id);
                                if (done) logAudit_(s, 'deleteTeamTask', 'TeamTasks', id, '');
                                return { deleted: done }; }));
      // Activity log: WhatsApp/Call click (frontend fire-and-forget). Sirf click types
      // allowed hain taaki koi fake login/add event na bana sake.
      case 'logActivity':     return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                var t = clean_(req.type, 30);
                                if (t !== 'whatsapp_click' && t !== 'call_click')
                                  throw new Error('Invalid activity type.');
                                logActivity_(s, t, clean_(req.detail, 200));
                                return { logged: true }; }));
      // Team report: team ko sirf apni, owner ko poori team ki (date-wise, IST).
      case 'teamReport':      return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                return teamReport_(s, clean_(req.date, 20)); }));
      // Attendance: team check-in/out sirf apna; list team ko sirf apni, owner ko sabki.
      case 'attendanceCheckIn':  return json_(withAuth_(req, ['hr','freelancer'], function (s) {
                                return attendanceMark_(s, 'checkIn'); }));
      case 'attendanceCheckOut': return json_(withAuth_(req, ['hr','freelancer'], function (s) {
                                return attendanceMark_(s, 'checkOut'); }));
      case 'attendanceList':  return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                return attendanceList_(s, clean_(req.month, 10)); }));
      // Incentives: details sirf owner fill karti hai; team ko sirf apna incentive
      // DIKHTA hai (add/edit/delete bilkul nahi) — backend enforce karta hai.
      case 'listIncentives':  return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                return listIncentives_(s); }));
      case 'saveIncentive':   return json_(withAuth_(req, ['owner'], function (s) {
                                return { incentive: saveIncentive_(s, req.data || {}) }; }));
      case 'deleteIncentive': return json_(withAuth_(req, ['owner'], function (s) {
                                var id = validId_(req.id); var done = deleteRow_('Incentives', id);
                                if (done) logAudit_(s, 'deleteIncentive', 'Incentives', id, '');
                                return { deleted: done }; }));
      case 'listJobPostings': return json_(listJobPostings_());
      case 'listAuthorisedAccess': return json_(withAuth_(req, ['client'], function (s) { return listAuthorisedAccess_(s); }));
      case 'addAuthorisedAccess': return json_(withAuth_(req, ['client'], function (s) { var r = saveAuthorisedAccess_(s, req.data || {}, false); logAudit_(s, 'addAuthorisedAccess', 'ClientAuthorisedAccess', r.access.id, 'email=' + r.access.email); return r; }));
      case 'updateAuthorisedAccess': return json_(withAuth_(req, ['client'], function (s) { var r = saveAuthorisedAccess_(s, req.data || {}, true); logAudit_(s, 'updateAuthorisedAccess', 'ClientAuthorisedAccess', r.access.id, 'status=' + r.access.status); return r; }));
      case 'revokeAuthorisedAccess': return json_(withAuth_(req, ['client'], function (s) { var r = revokeAuthorisedAccess_(s, validId_(req.id)); logAudit_(s, 'revokeAuthorisedAccess', 'ClientAuthorisedAccess', r.access.id, 'access revoked'); return r; }));
      case 'postJob': return json_(withAuth_(req, ['client','owner','hr','freelancer'], function (s) { requireClientPermission_(s, 'manageJobs'); return postJob_(s, req.data || {}); }));
      case 'listMyJobPostings': return json_(withAuth_(req, ['client','owner','hr','freelancer'], function (s) { if (s.role === 'client' && !clientHasPermission_(s, 'viewHiring') && !clientHasPermission_(s, 'manageJobs')) throw new Error('You do not have permission to view jobs.'); return listMyJobPostings_(s); }));
      case 'updateMyJobPosting': return json_(withAuth_(req, ['client','owner','hr','freelancer'], function (s) { requireClientPermission_(s, 'manageJobs'); var id = validId_(req.id); var r = updateMyJobPosting_(s, id, req.data || {}); logAudit_(s, 'updateMyJobPosting', 'JobPostings', id, 'status=' + r.status); return r; }));
      case 'updateJobPostingStatus': return json_(withAuth_(req, ['client','owner','hr','freelancer'], function (s) { requireClientPermission_(s, 'manageJobs'); var id = validId_(req.id); var r = updateJobPostingStatus_(s, id, validString_(req.status, 30, 'status', true)); if (s.role === 'owner') logAudit_(s, 'updateJobPostingStatus', 'JobPostings', id, 'status=' + r.status); return r; }));
      case 'applyJob': return json_(withAuth_(req, ['candidate'], function (s) { return applyJob_(s, req.jobId); }));
      case 'listMyApplications': return json_(withAuth_(req, ['candidate'], function (s) { return { applications: readAll_('Applications', APPLICATION_FIELDS).filter(function(a){return normEmail_(a.candidateEmail)===normEmail_(s.email);}).map(candidateSafeApplication_) }; }));
      case 'myCandidateProfile': return json_(withAuth_(req, ['candidate'], function (s) { return { profile: myCandidateProfile_(s) }; }));
      case 'updateMyCandidateProfile': return json_(withAuth_(req, ['candidate'], function (s) { return { profile: updateMyCandidateProfile_(s, req.data || {}) }; }));
      case 'uploadResume': return json_(withAuth_(req, ['candidate'], function (s) { return uploadResume_(s, req.data || {}); }));
      case 'ownerGetCandidateResume': return json_(withAuth_(req, ['owner'], function (s) { var r = ownerGetCandidateResume_(req.data || {}); logAudit_(s, 'ownerGetCandidateResume', 'Candidates', clean_((req.data||{}).applicationId || (req.data||{}).candidateId, 80), 'resume viewed'); return r; }));
      case 'clientGetApplicationResume': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'manageApplications'); return clientGetApplicationResume_(s, req.data || {}); }));
      case 'clientGetUnlockedResume': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'unlockCandidates'); return clientGetUnlockedResume_(s, req.data || {}); }));
      case 'withdrawApplication': return json_(withAuth_(req, ['candidate'], function (s) { return withdrawApplication_(s, req.id); }));
      case 'listJobApplications': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'viewHiring'); return listJobApplications_(s); }));
      case 'searchCandidatePreviews': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'searchCandidates'); return searchCandidatePreviews_(req.data || {}, s); }));
      case 'requestUnlock': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'unlockCandidates'); return requestUnlock_(s, req.candidateId); }));
      case 'listMyUnlocks': return json_(withAuth_(req, ['client'], function (s) { if (!clientHasPermission_(s, 'searchCandidates') && !clientHasPermission_(s, 'unlockCandidates')) throw new Error('You do not have permission to view unlocked profiles.'); return listMyUnlocks_(s); }));
      case 'verifyUnlock': return json_(withAuth_(req, ['owner'], function (s) { var id = validId_(req.id); var r = verifyUnlock_(id, validString_(req.paymentRef, 120, 'paymentRef')); logAudit_(s, 'verifyUnlock', 'Unlocks', id, 'candidate unlock verified'); return r; }));
      case 'myTokenWallet': return json_(withAuth_(req, ['client'], function (s) { if (!clientHasPermission_(s, 'viewWallet') && !clientHasPermission_(s, 'makePayments')) throw new Error('You do not have permission to view the wallet.'); return myTokenWallet_(s); }));
      case 'requestTokenPlan': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'makePayments'); return requestTokenPlan_(s, req.amount); }));
      case 'submitTokenPaymentProof': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'makePayments'); return submitTokenPaymentProof_(s, req.id, req.utr); }));
      case 'verifyTokenPayment': return json_(withAuth_(req, ['owner'], function (s) { var id = validId_(req.id); var r = verifyTokenPayment_(id, validString_(req.paymentRef, 120, 'paymentRef')); logAudit_(s, 'verifyTokenPayment', 'PortalPayments', id, 'already=' + !!r.already); return r; }));
      case 'requestBookOrder': return json_(requestBookOrder_(req.data || {}));       // public book order Rs299
      case 'submitBookPaymentProof': return json_(submitBookPaymentProof_(req.id, req.email, req.utr)); // public, order+email must match
      case 'bookDownload': return json_(bookDownload_(req.id, req.email, req.token)); // verified order + private token only
      case 'verifyBookPayment': return json_(withAuth_(req, ['owner'], function (s) { var id = validId_(req.id); var r = verifyBookPayment_(id, validString_(req.paymentRef, 120, 'paymentRef')); logAudit_(s, 'verifyBookPayment', 'BookOrders', id, 'already=' + !!r.already); return r; }));
      case 'listMyPayments': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'viewWallet'); return { payments: readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).filter(function(x){return normEmail_(x.clientEmail)===normEmail_(s.email);}) }; }));
      case 'updateMyClientProfile': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'editProfile'); return updateMyClientProfile_(s, req.data || {}); }));
      case 'myClientProfile': return json_(withAuth_(req, ['client'], function (s) { return myClientProfile_(s); }));
      case 'clientDashboardBootstrap': return json_(withAuth_(req, ['client'], function (s) { return clientDashboardBootstrap_(s); })); // fast dashboard: ek request me sab (22 Dec)
      case 'updateApplicationStatus': return json_(withAuth_(req, ['client'], function (s) { requireClientPermission_(s, 'manageApplications'); return updateApplicationStatus_(s, req.data || {}, false); }));
      case 'ownerUpdateApplicationStatus': return json_(withAuth_(req, ['owner'], function (s) { var r = updateApplicationStatus_(s, req.data || {}, true); logAudit_(s, 'ownerUpdateApplicationStatus', 'Applications', clean_((req.data||{}).id,80), clean_((req.data||{}).status,40)); return r; }));
      case 'portalAdmin': return json_(withAuth_(req, ['owner'], function () { return portalAdmin_(); }));
      case 'listResponseQueue': return json_(withAuth_(req, ['owner'], function () { return listResponseQueue_(); }));
      case 'approveResponse': return json_(withAuth_(req, ['owner'], function (s) { var r = decideResponse_(s, validId_(req.id), true); logAudit_(s, 'approveResponse', 'Applications', r.id, ''); return r; }));
      case 'rejectResponse': return json_(withAuth_(req, ['owner'], function (s) { var r = decideResponse_(s, validId_(req.id), false); logAudit_(s, 'rejectResponse', 'Applications', r.id, ''); return r; }));
      case 'listPayroll': return json_(withAuth_(req, ['owner'], function () { return { payroll: readAll_('Payroll', PAYROLL_FIELDS) }; }));
      case 'savePayroll': return json_(withAuth_(req, ['owner'], function (s) { var r = savePayroll_(s, req.data || {}); logAudit_(s, 'savePayroll', 'Payroll', clean_((r && r.payroll && r.payroll.id) || (req.data || {}).id, 80), 'month=' + clean_((req.data || {}).month, 10)); return r; }));
      case 'deletePayroll': return json_(withAuth_(req, ['owner'], function (s) { var id = validId_(req.id); var done = deleteRow_('Payroll', id); if (done) logAudit_(s, 'deletePayroll', 'Payroll', id, ''); return { ok: true, deleted: done }; }));
      case 'internalWallet': return json_(withAuth_(req, ['owner'], function () { return internalWallet_(); }));
      case 'addInternalWalletEntry': return json_(withAuth_(req, ['owner'], function (s) { var r = addInternalWalletEntry_(s, req.data || {}); logAudit_(s, 'addInternalWalletEntry', 'InternalWallet', '', 'type=' + clean_((req.data || {}).type, 30) + ' category=' + clean_((req.data || {}).category, 60)); return r; }));
      /* HWP Books store: public catalogue (no price/file link), bookuser
         account/cart/order/library, owner catalogue + manual UPI verify. */
      case 'listBooksPublic': return json_(listBooksPublic_(req.data || req));
      case 'getBookPublic': return json_(getBookPublic_(req.id || req.bookId || (req.data && (req.data.id || req.data.bookId))));
      case 'listBookCategories': return json_(listBookCategories_());
      case 'registerBookUser': return json_(registerBookUser_(req.data || {})); // public, OTP login after
      case 'myBookProfile': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return myBookProfile_(s); }));
      case 'updateMyBookProfile': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return updateMyBookProfile_(s, req.data || {}); }));
      case 'cartList': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return cartList_(s); }));
      case 'cartAdd': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return cartAdd_(s, req.data || req); }));
      case 'cartRemove': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return cartRemove_(s, req.data || req); }));
      case 'cartUpdateQty': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return cartUpdateQty_(s, req.data || req); }));
      case 'checkoutStoreOrder': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return checkoutStoreOrder_(s, req.data || req); }));
      case 'submitStorePaymentProof': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return submitStorePaymentProof_(s, req.data || req); }));
      case 'myStoreOrders': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return myStoreOrders_(s); }));
      case 'myLibrary': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return myLibrary_(s); }));
      case 'bookAccessDownload': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return bookAccessDownload_(s, req.data || req); }));
      case 'wishlistToggle': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return wishlistToggle_(s, req.data || req); }));
      case 'wishlistList': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return wishlistList_(s); }));
      case 'addressSave': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return addressSave_(s, req.data || {}); }));
      case 'addressList': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return addressList_(s); }));
      case 'supportSubmit':
      case 'bookSupportSubmit': return json_(withAuth_(req, ['bookuser','client','candidate'], function (s) { return bookSupportSubmit_(s, req.data || {}); }));
      case 'adminBooks': return json_(withAuth_(req, ['owner'], function () { return adminBooks_(); }));
      case 'saveStoreBook': return json_(withAuth_(req, ['owner'], function (s) { return saveStoreBook_(s, req.data || {}); }));
      case 'saveBookCategory': return json_(withAuth_(req, ['owner'], function (s) { return saveBookCategory_(s, req.data || {}); }));
      case 'verifyStorePayment': return json_(withAuth_(req, ['owner'], function (s) { var r = verifyStorePayment_(s, req.data || req); logAudit_(s, 'verifyStorePayment', 'StoreOrders', clean_(r.orderId, 120), 'already=' + !!r.already); return r; }));
      case 'updateStoreOrderStatus': return json_(withAuth_(req, ['owner'], function (s) { var r = updateStoreOrderStatus_(s, req.data || req); logAudit_(s, 'updateStoreOrderStatus', 'StoreOrders', clean_(r.orderId, 120), 'status=' + clean_(r.status, 40)); return r; }));
      case 'listStoreOrdersAdmin': return json_(withAuth_(req, ['owner'], function () { return listStoreOrdersAdmin_(); }));
      case 'trackEvent': return json_(trackEvent_(req.data || {}));
      case 'commandCentre': return json_(withAuth_(req, ['owner'], function () { return commandCentre_(req.data || req); }));
      case 'ownerReports': return json_(withAuth_(req, ['owner'], function () { return ownerReports_(); })); // Reports tab sirf owner, team ko bilkul nahi
      case 'liveCounts': return json_(withAuth_(req, ['owner','client'], function (s) { requireClientPermission_(s, 'searchCandidates'); return { liveCounts: liveCounts_(s.role) }; })); // automatic live calculation, client ko sirf candidate category count
      case 'saveFollowUp': return json_(withAuth_(req, ['owner'], function (s) { return saveFollowUp_(s, req.data || {}); }));
      case 'updateFollowUp': return json_(withAuth_(req, ['owner'], function () { return updateFollowUp_(req.data || req); }));
      case 'saveMarketingContent': return json_(withAuth_(req, ['owner'], function (s) { return saveMarketingContent_(s, req.data || {}); }));
      case 'systemHealth': return json_(withAuth_(req, ['owner'], function () { return systemHealth_(); }));
      case 'securityCentre': return json_(withAuth_(req, ['owner'], function () { return securityCentre_(req); }));
      case 'matchDashboard': return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) { return matchDashboard_(s); }));
      case 'matchForJob': return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) { return matchForJobAction_(s, req.data || {}); }));
      case 'matchForCandidate': return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) { return matchForCandidateAction_(s, req.data || {}); }));
      case 'matchAction': return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) { return matchAction_(s, req.data || {}); }));
      case 'matchCandidateProfile': return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) { return matchCandidateProfileAction_(s, req.data || {}); }));
      case 'matchResume': return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) { return matchResumeAction_(s, req.data || {}); }));
      case 'matchSetWeights': return json_(withAuth_(req, ['owner'], function (s) { var r = matchSetWeights_(req.data || {}); logAudit_(s, 'matchSetWeights', 'MatchWeights', '', JSON.stringify(r.weights)); return r; }));
      case 'matchMyJobs': return json_(withAuth_(req, ['candidate'], function (s) { return matchMyJobs_(s.email, req.data || {}); }));
      case 'getMyJobMatches': return json_(matchMyJobs_(requireJobApplySession_(req).email, req.data || {})); // registered candidate only (apply token)
      default:
        if (securityEventThrottled_('unknown:' + action, 60))
          logSecurityEvent_('unknown_action', 'warning', null, '', 'Unknown action rejected: ' + action);
        return json_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    if (lock) lock.releaseLock();
  }
}
/* NOTES LEAK GUARD (Q23, 2026-12-21): internal CRM notes sirf owner/team
   (owner/hr/freelancer) response me ja sakte hain. Candidate/employer/
   public/bookuser response se notes-family keys har nesting level par
   strip hoti hain — koi naya endpoint galti se raw CRM row return kar
   de to bhi leak nahi hoga. Ekmatra exception: candidate ki apni profile
   (myCandidateProfile/updateMyCandidateProfile) jahan notes field me
   candidate ka APNA candidateSummary alias hai, internal note nahi. */
function stripInternalNotes_(v, depth) {
  if (!v || typeof v !== 'object' || depth > 8) return v;
  if (Array.isArray(v)) {
    for (var i = 0; i < v.length; i++) stripInternalNotes_(v[i], depth + 1);
    return v;
  }
  var drop = { notes: 1, internalNotes: 1, internalNote: 1, crmNotes: 1, approvedBy: 1 };
  if (CURRENT_ROLE_ !== 'client') drop.feedback = 1; // employer feedback candidate/public ko nahi
  Object.keys(v).forEach(function (k) {
    if (drop[k]) delete v[k];
    else stripInternalNotes_(v[k], depth + 1);
  });
  return v;
}
function json_(obj) {
  if (obj && obj.ok === undefined) obj.ok = true;
  var teamRole = ['owner', 'hr', 'freelancer'].indexOf(CURRENT_ROLE_) >= 0;
  var ownProfileAlias = CURRENT_ACTION_ === 'myCandidateProfile' ||
    CURRENT_ACTION_ === 'updateMyCandidateProfile';
  if (!teamRole && !ownProfileAlias) stripInternalNotes_(obj, 0);
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- auth: OTP + sessions ---------------- */
function roleForEmail_(email) {
  var id = identityForEmail_(email);
  return id ? id.role : null;
}
function storedRole_(value) {
  var role = clean_(value, 20).toLowerCase();
  return (role === 'hr' || role === 'freelancer' || role === 'client' || role === 'candidate' || role === 'bookuser') ? role : null; // fail closed on unknown roles
}
function empStatusOf_(u) {
  return clean_(u && u.empStatus, 20).toLowerCase() === 'left' ? 'Left' : 'Active'; // blank = Active (purane members)
}
function identityForEmail_(email) {
  email = normEmail_(email);
  if (OWNER_EMAILS.indexOf(email) >= 0) return { email: email, role: 'owner', name: 'Nidhi', phone: OWNER_PHONE, empCode: '' };
  var users = readAll_('Users', USER_FIELDS);
  for (var i = 0; i < users.length; i++) {
    if (normEmail_(users[i].email) === email) {
      var role = storedRole_(users[i].role);
      return role ? { email: email, role: role, name: clean_(users[i].name, 80), phone: normPhone_(users[i].phone), empCode: clean_(users[i].empCode, 30), empStatus: empStatusOf_(users[i]) } : null;
    }
  }
  return null; // not registered — no OTP is sent
}
function identityForPhone_(phone) {
  phone = normPhone_(phone);
  if (!phone) return null;
  if (phone === OWNER_PHONE) return { email: OWNER_OTP_EMAIL, role: 'owner', name: 'Nidhi', phone: phone, empCode: '' };
  var users = readAll_('Users', USER_FIELDS);
  for (var i = 0; i < users.length; i++) {
    if (normPhone_(users[i].phone) === phone) {
      var role = storedRole_(users[i].role);
      return role ? { email: normEmail_(users[i].email), role: role, name: clean_(users[i].name, 80), phone: phone, empCode: clean_(users[i].empCode, 30), empStatus: empStatusOf_(users[i]) } : null;
    }
  }
  return null;
}
function identityForEmpCode_(empCode) {
  var code = clean_(empCode, 30).toLowerCase();
  if (!code) return null;
  var users = readAll_('Users', USER_FIELDS);
  for (var i = 0; i < users.length; i++) {
    if (clean_(users[i].empCode, 30).toLowerCase() === code) {
      var role = storedRole_(users[i].role);
      if (role !== 'hr' && role !== 'freelancer') return null; // Emp Code login sirf team ke liye
      return { email: normEmail_(users[i].email), role: role, name: clean_(users[i].name, 80),
               phone: normPhone_(users[i].phone), empCode: clean_(users[i].empCode, 30), empStatus: empStatusOf_(users[i]) };
    }
  }
  return null;
}
/* Login mode scope (22 Dec): Client Login me Owner PIN step kabhi nahi
   aayega. Mode frontend se aata hai isliye untrusted hai — client mode
   sirf client-role session de sakta hai (owner session/PIN bypass
   impossible), owner mode sirf owner identity + PIN. Mode na aaye to
   purana legacy behaviour hi rehta hai. */
function normalizeLoginMode_(mode) {
  var m = clean_(mode, 30).toLowerCase().replace(/[^a-z]/g, '');
  if (m === 'employer' || m === 'company' || m === 'clientlogin' || m === 'employerlogin') m = 'client';
  if (m === 'ownerlogin') m = 'owner';
  if (m === 'teamlogin') m = 'team';
  if (m === 'candidatelogin') m = 'candidate';
  if (m === 'bookslogin' || m === 'book') m = 'books';
  return (m === 'owner' || m === 'client' || m === 'candidate' || m === 'team' || m === 'books') ? m : '';
}
function rememberLoginMode_(email, mode) {
  var m = normalizeLoginMode_(mode);
  if (!m || !email) return;
  try { CacheService.getScriptCache().put('loginmode_' + hash_(normEmail_(email)), m, 600); } catch (e) {}
}
function rememberedLoginMode_(email) {
  if (!email) return '';
  try { return normalizeLoginMode_(CacheService.getScriptCache().get('loginmode_' + hash_(normEmail_(email))) || ''); } catch (e) { return ''; }
}
function identityForEmailRole_(email, role) {
  email = normEmail_(email);
  var users = readAll_('Users', USER_FIELDS);
  for (var i = 0; i < users.length; i++) {
    if (normEmail_(users[i].email) === email && storedRole_(users[i].role) === role)
      return { email: email, role: role, name: clean_(users[i].name, 80), phone: normPhone_(users[i].phone), empCode: clean_(users[i].empCode, 30), empStatus: empStatusOf_(users[i]) };
  }
  return null;
}
function identityForPhoneRole_(phone, role) {
  phone = normPhone_(phone);
  if (!phone) return null;
  var users = readAll_('Users', USER_FIELDS);
  for (var i = 0; i < users.length; i++) {
    if (normPhone_(users[i].phone) === phone && storedRole_(users[i].role) === role)
      return { email: normEmail_(users[i].email), role: role, name: clean_(users[i].name, 80), phone: phone, empCode: clean_(users[i].empCode, 30), empStatus: empStatusOf_(users[i]) };
  }
  return null;
}
function allClientPermissions_() {
  var out = {}; CLIENT_PERMISSION_KEYS.forEach(function (k) { out[k] = true; }); return out;
}
function parseClientPermissions_(raw) {
  var out = {}; CLIENT_PERMISSION_KEYS.forEach(function (k) { out[k] = false; });
  var data = raw;
  if (typeof raw === 'string') { try { data = JSON.parse(raw || '{}'); } catch (e) { data = {}; } }
  if (Array.isArray(data)) data.forEach(function (k) { if (out.hasOwnProperty(k)) out[k] = true; });
  else if (data && typeof data === 'object') CLIENT_PERMISSION_KEYS.forEach(function (k) { out[k] = data[k] === true || data[k] === 'true' || data[k] === 1 || data[k] === '1'; });
  return out;
}
function clientHasPermission_(s, key) {
  if (!s || s.role !== 'client') return true; // owner/team actions apne role gate se chalte hain
  if (s.isAccountOwner) return true;
  return !!(s.permissions && s.permissions[key]);
}
function requireClientPermission_(s, key) {
  if (s && s.role === 'client' && !clientHasPermission_(s, key))
    throw new Error('You do not have permission for this action. Please contact your account owner.');
}
function clientCompanyForAccount_(accountEmail) {
  var key='hwpCompany:'+normEmail_(accountEmail);
  try{var hit=CacheService.getScriptCache().get(key);if(hit!==null)return hit;}catch(e){}
  var c = readAll_('Clients', CLIENT_FIELDS).filter(function (x) { return normEmail_(x.email) === normEmail_(accountEmail); })[0];
  var out=c ? clean_(c.company, 120) : '';
  try{CacheService.getScriptCache().put(key,out,600);}catch(e2){}
  return out;
}
function authorisedAccessRows_() { return readAll_('ClientAuthorisedAccess', CLIENT_ACCESS_FIELDS); }
function authorisedIdentityFromRow_(row) {
  if (!row || clean_(row.status, 20) !== 'Active') return null;
  var accountEmail = normEmail_(row.accountEmail), email = normEmail_(row.email);
  if (!accountEmail || !isEmail_(email) || OWNER_EMAILS.indexOf(email) >= 0 || normPhone_(row.mobile) === OWNER_PHONE) return null;
  /* Account owner ka client record ab bhi maujood hona chahiye; account
     band/remove ho to authorised access apne aap band. HWP owner ke apne
     client-test account ke liye owner email hi account hai. */
  if (!identityForEmailRole_(accountEmail, 'client') && OWNER_EMAILS.indexOf(accountEmail) < 0) return null;
  return { email: email, loginEmail: email, accountEmail: accountEmail, role: 'client',
    name: clean_(row.personName, 100), phone: normPhone_(row.mobile), empCode: '',
    company: clean_(row.company, 120) || clientCompanyForAccount_(accountEmail),
    accessId: clean_(row.id, 80), accessRole: clean_(row.position, 80),
    isAccountOwner: false, permissions: parseClientPermissions_(row.permissionsJson) };
}
function authorisedIdentityForEmail_(email) {
  email = normEmail_(email);
  var rows = authorisedAccessRows_();
  for (var i = 0; i < rows.length; i++)
    if (normEmail_(rows[i].email) === email) return authorisedIdentityFromRow_(rows[i]);
  return null;
}
function authorisedIdentityForPhone_(phone) {
  phone = normPhone_(phone); if (!phone) return null;
  var rows = authorisedAccessRows_();
  for (var i = 0; i < rows.length; i++)
    if (normPhone_(rows[i].mobile) === phone) return authorisedIdentityFromRow_(rows[i]);
  return null;
}
function resolveIdentityForMode_(identifier, mode) {
  identifier = clean_(identifier, 120);
  var email = identifier.indexOf('@') >= 0 ? normEmail_(identifier) : '';
  var phone = email ? '' : normPhone_(identifier);
  if (mode === 'owner') {
    if (phone === OWNER_PHONE) return { email: OWNER_OTP_EMAIL, role: 'owner', name: 'Nidhi', phone: phone, empCode: '' };
    if (email && OWNER_EMAILS.indexOf(email) >= 0) return { email: email, role: 'owner', name: 'Nidhi', phone: OWNER_PHONE, empCode: '' };
    return null;
  }
  if (mode === 'client') {
    var client = email ? identityForEmailRole_(email, 'client') : identityForPhoneRole_(phone, 'client');
    if (client) {
      client.loginEmail = client.email; client.accountEmail = client.email;
      client.company = clientCompanyForAccount_(client.email);
      client.accessId = ''; client.accessRole = 'Account Owner';
      client.isAccountOwner = true; client.permissions = allClientPermissions_();
      return client;
    }
    var authorised = email ? authorisedIdentityForEmail_(email) : authorisedIdentityForPhone_(phone);
    if (authorised) return authorised;
    /* Owner apne number/email se Client tab test kare to sirf
       client-scope session milega (OTP owner inbox par hi jayega);
       owner dashboard/PIN isse kabhi nahi khulta. */
    if (phone === OWNER_PHONE) return { email: OWNER_OTP_EMAIL, loginEmail: OWNER_OTP_EMAIL, accountEmail: OWNER_OTP_EMAIL, role: 'client', name: 'HR World Prime', phone: phone, empCode: '', company: 'HR World Prime', accessId: '', accessRole: 'Account Owner', isAccountOwner: true, permissions: allClientPermissions_() };
    if (email && OWNER_EMAILS.indexOf(email) >= 0) return { email: email, loginEmail: email, accountEmail: email, role: 'client', name: 'HR World Prime', phone: OWNER_PHONE, empCode: '', company: 'HR World Prime', accessId: '', accessRole: 'Account Owner', isAccountOwner: true, permissions: allClientPermissions_() };
    return null;
  }
  return resolveIdentity_(identifier);
}
function resolveIdentity_(identifier) {
  identifier = clean_(identifier, 120);
  var found = null;
  if (identifier.indexOf('@') >= 0) {
    if (!isEmail_(normEmail_(identifier))) throw new Error('Enter a valid email');
    found = identityForEmail_(identifier);
    if (found && found.empStatus === 'Left')
      throw new Error('Ye Employee Code inactive hai. Login band hai — owner se sampark karo.');
    return found;
  }
  if (normPhone_(identifier)) {
    var byPhone = identityForPhone_(identifier);
    // Owner number pehle jaisa; team jiska Emp Code hai wo code se hi login karegi.
    // Jinka code abhi khaali hai (jaise Lakshi) unka number login tab tak chalega.
    if (byPhone && byPhone.empStatus === 'Left')
      throw new Error('Ye Employee Code inactive hai. Login band hai — owner se sampark karo.');
    if (byPhone && byPhone.role !== 'owner' && byPhone.empCode)
      throw new Error('Team login Employee Code se hoga. Apna Emp Code daalo (jaise HWP0065).');
    return byPhone;
  }
  // Number/email nahi hai to Employee Code samjho (team login)
  var byCode = identityForEmpCode_(identifier);
  if (!byCode) throw new Error('Galat Employee Code. Apna sahi Emp Code daalo, ya owner se confirm karo.');
  if (byCode.empStatus === 'Left')
    throw new Error('Ye Employee Code inactive hai. Is code se login nahi hoga — owner se sampark karo.');
  return byCode;
}
function phoneForEmail_(email) {
  var id = identityForEmail_(email);
  return id ? id.phone : '';
}

/* ---------------- security helpers: validation, rate limit, logs ----------------
 * Access isolation withAuth_ me hi enforce hoti hai (role CURRENT Users
 * record se aata hai, session row par bharosa nahi; Left member ka purana
 * session bhi band). Neeche ke helpers usi ke upar additive hain:
 * failed auth/login SecurityEvents me, owner sensitive action AuditLog me.
 * Apps Script web app me client IP nahi milta, isliye rate limit
 * identifier / token-hash based hai, IP based nahi. */
function validObject_(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
/* Strict string: object/array/boolean chup-chaap "[object Object]" nahi
   banega, aur limit se lambi value silently truncate hone ke bajaye
   reject hogi. Number (phone/OTP JSON me number aaye to) accept hai. */
function validString_(v, max, field, required) {
  if (v === undefined || v === null || v === '') {
    if (required) throw new Error('Invalid ' + (field || 'value') + '.');
    return '';
  }
  if (typeof v === 'number') {
    if (!isFinite(v)) throw new Error('Invalid ' + (field || 'value') + '.');
    v = String(v);
  }
  if (typeof v !== 'string') throw new Error('Invalid ' + (field || 'value') + '.');
  if (v.length > (max || 200)) throw new Error('Invalid ' + (field || 'value') + ': too long.');
  var out = clean_(v, max || 200);
  if (required && !out) throw new Error('Invalid ' + (field || 'value') + '.');
  return out;
}
function validId_(v, field) { return validString_(v, 120, field || 'id', true); }
function validEnum_(v, allowed, field) {
  var out = validString_(v, 60, field || 'status', true);
  if (allowed.indexOf(out) < 0) throw new Error('Invalid ' + (field || 'status') + '.');
  return out;
}
function validNumber_(v, min, max, field, integer) {
  if (typeof v !== 'number' && typeof v !== 'string')
    throw new Error('Invalid ' + (field || 'number') + '.');
  var n = Number(v);
  if (!isFinite(n) || n < min || n > max || (integer && Math.floor(n) !== n))
    throw new Error('Invalid ' + (field || 'number') + '.');
  return n;
}
function maskIdentifier_(identifier) {
  var v = clean_(identifier, 120);
  if (!v) return '';
  var at = v.indexOf('@');
  if (at > 0) return v.charAt(0) + '***@' + v.slice(at + 1).toLowerCase();
  var digits = v.replace(/\D/g, '');
  if (digits.length >= 10) return '******' + digits.slice(-2);
  if (v.length <= 4) return v.charAt(0) + '***';
  return v.slice(0, 2) + '***' + v.slice(-2);
}
/* Best-effort: log fail ho to asal kaam kabhi nahi rukta. Detail me OTP,
   token, password ya payment reference kabhi mat bhejo. */
function logSecurityEvent_(eventType, severity, actor, identifier, detail) {
  try {
    appendRow_('SecurityEvents', SECURITY_EVENT_FIELDS, {
      id: Utilities.getUuid(), createdAt: new Date().toISOString(),
      eventType: clean_(eventType, 60), severity: clean_(severity, 20) || 'info',
      actorEmail: actor ? normEmail_(actor.email) : '',
      actorRole: actor ? clean_(actor.role, 20) : '',
      identifierMasked: maskIdentifier_(identifier),
      identifierHash: identifier ? hash_(clean_(identifier, 120).toLowerCase()).slice(0, 16) : '',
      action: clean_(CURRENT_ACTION_, 60), detail: clean_(detail, 300)
    });
  } catch (e) { /* security log best-effort hai */ }
}
function logAudit_(session, action, entityType, entityId, detail) {
  try {
    if (!session) return;
    appendRow_('AuditLog', AUDIT_LOG_FIELDS, {
      id: Utilities.getUuid(), createdAt: new Date().toISOString(),
      actorEmail: normEmail_(session.loginEmail || session.email), actorRole: clean_(session.role, 20),
      action: clean_(action, 60), entityType: clean_(entityType, 60),
      entityId: clean_(entityId, 160), detail: clean_(detail, 300)
    });
  } catch (e) { /* audit log best-effort hai; asal action ho chuka hota hai */ }
}
/* CacheService fixed-window counter. doPost poori request ko script lock
   me rakhta hai, isliye read-modify-write yahan race-free hai. Cache fail
   ho to fail-open: OTP ke sheet-based limits backup ke roop me rehte hain,
   login cache ki wajah se band nahi hota. */
function cacheRateLimit_(bucket, key, limit, windowSec) {
  try {
    var cache = CacheService.getScriptCache();
    var cacheKey = 'rl_' + bucket + '_' + hash_(String(key || '')).slice(0, 40);
    var now = Date.now();
    var raw = cache.get(cacheKey);
    var count = 0, start = now;
    if (raw) {
      var parts = String(raw).split('|');
      count = Number(parts[0]) || 0; start = Number(parts[1]) || now;
      if (now - start >= windowSec * 1000) { count = 0; start = now; }
    }
    count++;
    var remainSec = Math.max(1, Math.ceil((start + windowSec * 1000 - now) / 1000));
    cache.put(cacheKey, count + '|' + start, remainSec);
    return count <= limit;
  } catch (e) { return true; }
}
/* Sheet-flooding rokne ke liye: ek hi key ka event window me ek baar.
   Login fail isse throttle nahi hota (wo OTP rate limit se bounded hai);
   ye sirf bina-session wale auth fail / unknown action ke liye hai. */
function securityEventThrottled_(key, windowSec) {
  try {
    var cache = CacheService.getScriptCache();
    var cacheKey = 'sev_' + hash_(String(key || '')).slice(0, 40);
    if (cache.get(cacheKey)) return false;
    cache.put(cacheKey, '1', windowSec || 60);
    return true;
  } catch (e) { return true; }
}
/* Optional pepper: owner Script Properties me OTP_PEPPER set kare to OTP
   hash usse banta hai. Property na ho to purana formula hi rehta hai, taaki
   chal rahe OTP redeploy par na tootein. Secret code me kabhi nahi. */
function otpHash_(email, otp) {
  var pepper = '';
  try { pepper = PropertiesService.getScriptProperties().getProperty('OTP_PEPPER') || ''; } catch (e) {}
  return hash_((pepper ? pepper + ':' : '') + email + ':' + otp);
}
function resolveIdentityLogged_(identifier, phase, mode) {
  try { return resolveIdentityForMode_(identifier, normalizeLoginMode_(mode)); }
  catch (err) {
    logSecurityEvent_(phase === 'verify' ? 'login_fail' : 'otp_request_rejected',
      'warning', null, identifier, String(err && err.message || err));
    throw err;
  }
}
/* Owner-only Security Centre. Backup ka status backend sach me verify
   nahi kar sakta (Drive version history/copy yahan se dikhai nahi deta),
   isliye status 'unknown' rehta hai jab tak owner Script Properties me
   BACKUP_LAST_AT khud na likhe — tab bhi wo owner-reported hai, verified
   nahi. Koi fake 'backup ok' nahi dikhaya jata. */
function securityCentre_(req) {
  var rawLimit = (req && req.limit !== undefined) ? req.limit
    : (req && req.data && req.data.limit !== undefined) ? req.data.limit : 50;
  var limit = validNumber_(rawLimit, 1, 200, 'limit', true);
  var events = readAll_('SecurityEvents', SECURITY_EVENT_FIELDS); // newest first
  var audit = readAll_('AuditLog', AUDIT_LOG_FIELDS);
  var cutoff = Date.now() - 24 * 60 * 60 * 1000;
  function in24(row) { var t = Date.parse(row.createdAt); return isFinite(t) && t >= cutoff; }
  var recent = events.filter(in24);
  var byType = {};
  recent.forEach(function (e) { var t = clean_(e.eventType, 60) || 'unknown'; byType[t] = (byType[t] || 0) + 1; });
  function countType(t) { return byType[t] || 0; }
  var backupAt = '', backupNote = '';
  try {
    var props = PropertiesService.getScriptProperties();
    backupAt = clean_(props.getProperty('BACKUP_LAST_AT'), 60);
    backupNote = clean_(props.getProperty('BACKUP_NOTE'), 200);
  } catch (e) {}
  return { securityCentre: {
    generatedAt: new Date().toISOString(),
    counts: {
      totalEvents: events.length, eventsLast24h: recent.length,
      loginFailures24h: countType('login_fail'),
      loginSuccess24h: countType('login_success'),
      otpRequests24h: countType('otp_requested'),
      otpRateLimited24h: countType('otp_rate_limited'),
      authFailed24h: countType('auth_failed'),
      authForbidden24h: countType('auth_forbidden'),
      uploadRejected24h: countType('upload_rejected'),
      byTypeLast24h: byType,
      auditTotal: audit.length, auditLast24h: audit.filter(in24).length
    },
    limits: {
      otpRequestsPerEmail15Min: MAX_OTP_REQUESTS,
      otpRequestsPerIdentifier15Min: MAX_OTP_REQUESTS_PER_IDENTIFIER,
      otpVerifyPerIdentifier15Min: MAX_OTP_VERIFY_PER_IDENTIFIER,
      otpAttemptsPerCode: MAX_OTP_ATTEMPTS,
      otpExpiryMinutes: OTP_EXPIRY_MS / 60000,
      sessionExpiryHours: SESSION_EXPIRY_MS / 3600000,
      note: 'Rate limit identifier/token based hai; Apps Script web app me client IP nahi milta.'
    },
    backup: {
      status: backupAt ? 'owner-reported' : 'unknown',
      lastBackupAt: backupAt || null,
      note: backupAt
        ? ('Owner ne Script Properties me ye time likha hai; backend ne backup verify nahi kiya. ' + backupNote)
        : 'Backup status backend se verify nahi hota. Google Sheet ki Drive version history / copy manually check karo; backup lene ke baad Script Properties me BACKUP_LAST_AT likhne se yahan owner-reported time dikhega.'
    },
    events: events.slice(0, limit),
    auditLog: audit.slice(0, limit)
  } };
}


/* Owner two-step verification (WhatsApp style): Step 1 number/email + OTP,
   Step 2 owner PIN jo sirf Nidhi ko pata hai. PIN kabhi plain save nahi
   hota — sirf salted hash Script Properties me rehta hai (code/sheet me
   nahi). Pehli baar OTP ke baad PIN set hota hai, uske baad bina PIN
   owner session banta hi nahi. Galat PIN par lock + owner alert mail. */
function ownerPinRecord_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('OWNER_PIN_RECORD') || '';
    if (!raw) return null;
    var parts = raw.split(':');
    return parts.length === 2 ? { salt: parts[0], hash: parts[1] } : null;
  } catch (e) { return null; }
}
function ownerPinHash_(salt, pin) {
  var h = salt + ':' + pin;
  for (var i = 0; i < 5000; i++) h = hash_(h); // slow hash, brute-force mehenga
  return h;
}
function validOwnerPin_(pin) {
  pin = String(pin == null ? '' : pin).trim();
  return /^[0-9]{6}$/.test(pin) ? pin : '';
}
function setOwnerPin_(pin) {
  var salt = Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('OWNER_PIN_RECORD', salt + ':' + ownerPinHash_(salt, pin));
}
function alertOwnerSuspicious_(subject, detail) {
  // Throttled: ek ghante me ek hi alert mail, flood se inbox/quota bache.
  try {
    if (!securityEventThrottled_('owner-alert:' + subject, 3600)) return;
    MailApp.sendEmail(OWNER_OTP_EMAIL, 'HR World Prime Security Alert: ' + subject,
      detail + '\n\nTime: ' + new Date().toISOString() +
      '\nAgar ye aap nahi the, to turant apna email password badlo aur Baby ko batao.\nHR World Prime AI Hub');
  } catch (e) {}
}
function requestOtp_(identifier, loginMode) {
  identifier = validString_(identifier, 120, 'identifier', true);
  if (!cacheRateLimit_('otp_req', (normPhone_(identifier) || normEmail_(identifier) || identifier.toUpperCase()), MAX_OTP_REQUESTS_PER_IDENTIFIER, OTP_WINDOW_MS / 1000)) {
    logSecurityEvent_('otp_rate_limited', 'warning', null, identifier,
      'OTP request rate limit (per identifier) hit.');
    throw new Error('Too many OTP requests. Try again after 15 minutes.');
  }
  var identity = resolveIdentityLogged_(identifier, 'request', loginMode);
  // Same response either way, so outsiders cannot probe who is registered.
  if (!identity) {
    logSecurityEvent_('otp_request_unknown', 'warning', null, identifier,
      'OTP requested for unregistered identifier; no OTP sent.');
    return { sent: true };
  }
  var email = identity.email;
  var sh = sheet_('Otps');
  var now = Date.now();
  var rows = sh.getDataRange().getValues();
  var recent = 0;
  for (var i = 1; i < rows.length; i++) {
    if (normEmail_(rows[i][0]) === email && now - Number(rows[i][4]) < OTP_WINDOW_MS) recent++;
  }
  if (recent >= MAX_OTP_REQUESTS) {
    logSecurityEvent_('otp_rate_limited', 'warning', identity, identifier,
      'OTP request rate limit (per email) hit.');
    throw new Error('Too many OTP requests. Try again after 15 minutes.');
  }
  // Math.random ke bajaye UUID ke random hex se OTP (Apps Script me
  // crypto-random API nahi hai; UUID hi sabse majboot source hai).
  var otp = String(100000 + (parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) % 900000));
  // Naya OTP = purane OTP band. Ek time par sirf ek OTP zinda rahe, taaki
  // purane code se login na ho aur brute-force surface chhota rahe.
  for (var oi = rows.length - 1; oi >= 1; oi--)
    if (normEmail_(rows[oi][0]) === email) sh.deleteRow(oi + 1);
  sh.appendRow([email, otpHash_(email, otp), now + OTP_EXPIRY_MS, 0, now]);
  MailApp.sendEmail(email, 'HR World Prime AI Hub \u2014 your login OTP',
    'Your one-time login code is: ' + otp + '\n\nIt expires in 10 minutes and can be used once.\n' +
    'If you did not request this, ignore this email.\n\nHR World Prime\nWhatsApp: 8700722831');
  rememberLoginMode_(identity.email, loginMode);
  logSecurityEvent_('otp_requested', 'info', identity, identifier, 'OTP sent to registered inbox.');
  return { sent: true };
}
function verifyOtp_(identifier, otp, ownerPin, loginMode) {
  identifier = validString_(identifier, 120, 'identifier', true);
  otp = (typeof otp === 'number' && isFinite(otp)) ? String(Math.floor(otp))
    : (typeof otp === 'string' ? otp.trim() : '');
  if (!cacheRateLimit_('otp_verify', (normPhone_(identifier) || normEmail_(identifier) || identifier.toUpperCase()), MAX_OTP_VERIFY_PER_IDENTIFIER, OTP_WINDOW_MS / 1000)) {
    logSecurityEvent_('otp_rate_limited', 'warning', null, identifier,
      'OTP verify rate limit (per identifier) hit.');
    throw new Error('Too many login attempts. Try again after 15 minutes.');
  }
  if (!/^\d{6}$/.test(otp)) {
    logSecurityEvent_('login_fail', 'warning', null, identifier, 'Malformed OTP submitted.');
    throw new Error('Wrong OTP. Please check and try again.');
  }
  var effectiveMode = normalizeLoginMode_(loginMode);
  if (!effectiveMode) {
    var legacyIdentity = resolveIdentityLogged_(identifier, 'verify', '');
    if (legacyIdentity) effectiveMode = rememberedLoginMode_(legacyIdentity.email);
  }
  var identity = resolveIdentityLogged_(identifier, 'verify', effectiveMode);
  if (!identity) {
    logSecurityEvent_('login_fail', 'warning', null, identifier, 'Login for unregistered identifier.');
    throw new Error('Login failed. Check your number and request a new OTP.');
  }
  var email = identity.email, role = identity.role;
  var sh = sheet_('Otps');
  var rows = sh.getDataRange().getValues();
  var now = Date.now();
  for (var i = rows.length - 1; i >= 1; i--) {           // newest first
    if (normEmail_(rows[i][0]) !== email) continue;
    if (now > Number(rows[i][2])) {
      sh.deleteRow(i + 1);
      logSecurityEvent_('login_fail', 'warning', identity, identifier, 'Expired OTP submitted.');
      throw new Error('OTP expired. Request a new one.');
    }
    if (Number(rows[i][3]) >= MAX_OTP_ATTEMPTS) {
      sh.deleteRow(i + 1);
      logSecurityEvent_('login_fail', 'warning', identity, identifier, 'OTP attempts exhausted.');
      if (role === 'owner') alertOwnerSuspicious_('Owner OTP lock', 'Owner login par galat OTP ki koshish zyada hui, OTP band kar diya gaya.');
      throw new Error('Too many wrong attempts. Request a new OTP.');
    }
    if (rows[i][1] === otpHash_(email, otp)) {
      /* Owner two-step: OTP sahi hone par bhi PIN bina session nahi.
         OTP yahan delete nahi hota taaki PIN galat ho to dobara OTP na
         mangna pade; PIN attempts alag se lock hote hain. */
      if (role === 'owner') {
        var pin = validOwnerPin_(ownerPin);
        var rec = ownerPinRecord_();
        if (!rec) {
          if (!pin) return { pinSetupRequired: true, message: 'Pehli baar apna 6-digit Owner PIN set karo. Ye PIN sirf aapko pata hoga, dobara login par OTP ke baad yehi PIN lagega.' };
          if (/^(\d)\1{5}$/.test(pin) || pin === '123456' || pin === '654321' || pin === '870072')
            throw new Error('Ye PIN bahut asaan hai. Koi aur 6-digit PIN rakho jo sirf aapko pata ho.');
          setOwnerPin_(pin);
          logSecurityEvent_('owner_pin_set', 'warning', identity, identifier, 'Owner PIN first time set after OTP.');
          alertOwnerSuspicious_('Owner PIN set hua', 'AI Hub owner login ke liye pehli baar PIN set hua hai.');
        } else {
          if (!pin) return { pinRequired: true, message: 'OTP sahi hai. Ab apna 6-digit Owner PIN daalo.' };
          if (!cacheRateLimit_('owner_pin', email, 5, 900)) {
            logSecurityEvent_('owner_pin_locked', 'critical', identity, identifier, 'Owner PIN attempts locked 15 min.');
            alertOwnerSuspicious_('Owner PIN lock', 'Galat PIN ki koshish zyada hui, owner PIN 15 minute ke liye lock ho gaya.');
            throw new Error('Too many wrong PIN attempts. Try again after 15 minutes.');
          }
          if (ownerPinHash_(rec.salt, pin) !== rec.hash) {
            logSecurityEvent_('owner_pin_fail', 'critical', identity, identifier, 'Wrong owner PIN after correct OTP.');
            alertOwnerSuspicious_('Galat Owner PIN', 'Sahi OTP ke baad galat Owner PIN dala gaya. Login rok diya gaya hai.');
            throw new Error('Wrong PIN. Please check and try again.');
          }
        }
      }
      sh.deleteRow(i + 1);                                 // single-use
      var token = Utilities.getUuid() + Utilities.getUuid();
      /* QA-06 session rotation/cap: ek email ke max 3 live session.
         Naya login sabse purane session band kar deta hai, taaki chori
         hua purana token hamesha na chale. */
      var sessSh = sheet_('Sessions');
      var sessRows = sessSh.getDataRange().getValues();
      var mine = [];
      for (var si = 1; si < sessRows.length; si++)
        if (normEmail_(sessRows[si][1]) === email && now <= Number(sessRows[si][3]))
          mine.push({ row: si + 1, created: Number(sessRows[si][4]) || 0 });
      mine.sort(function (a, b2) { return a.created - b2.created; });
      var dropRows = [];
      while (mine.length >= 3) dropRows.push(mine.shift().row);
      dropRows.sort(function (a, b2) { return b2 - a; }); // neeche se delete, row number na bigde
      dropRows.forEach(function (r) { sessSh.deleteRow(r); });
      sessSh.appendRow([hash_(token), email, role, now + sessionExpiryForRole_(role), now,
        role === 'client' ? normEmail_(identity.accountEmail || email) : '',
        role === 'client' ? clean_(identity.accessId, 80) : '']); // token hash store, asli token sheet me nahi
      cleanupSessions_();
      if (role === 'client' && identity.accessId) {
        try { touchAuthorisedAccessLogin_(identity.accessId); } catch (e) {}
      }
      var tokenGrant = (role === 'client' && identity.isAccountOwner) ? grantLoginToken_(normEmail_(identity.accountEmail || email)) : null;
      if (role === 'hr' || role === 'freelancer') {
        logActivity_({ email: email, role: role, name: identity.name || '', empCode: identity.empCode || '' }, 'login',
          'Login \u2014 ' + (identity.name || email) + ' (' + (role === 'freelancer' ? 'Freelancer' : 'HR') + ')');
        /* Attendance policy (Nidhi, 2026-12-21): login par attendance auto
           mark. Pehla login hi check-in time hai; dobara login par duplicate
           nahi banta. Attendance fail ho jaye to bhi login nahi rukega. */
        try { autoAttendanceOnLogin_({ email: email, role: role, name: identity.name || '', empCode: identity.empCode || '' }); }
        catch (attErr) { /* login attendance ki wajah se kabhi fail nahi */ }
      }
      logSecurityEvent_('login_success', 'info', identity, identifier, 'Login successful.');
      return { token: token, email: email, loginEmail: identity.loginEmail || email,
        accountEmail: identity.accountEmail || email, role: role, name: identity.name || '',
        empCode: identity.empCode || '', phone: identity.phone, company: identity.company || '',
        accessId: identity.accessId || '', accessRole: identity.accessRole || '',
        isAccountOwner: role === 'client' ? !!identity.isAccountOwner : false,
        permissions: identity.permissions || null, tokenGrant: tokenGrant };
    }
    sh.getRange(i + 1, 4).setValue(Number(rows[i][3]) + 1);
    logSecurityEvent_('login_fail', 'warning', identity, identifier,
      'Wrong OTP (attempt ' + (Number(rows[i][3]) + 1) + ' of ' + MAX_OTP_ATTEMPTS + ').');
    throw new Error('Wrong OTP. Please check and try again.');
  }
  logSecurityEvent_('login_fail', 'warning', identity, identifier, 'Login without an active OTP.');
  throw new Error('No OTP found. Request a new one.');
}
function sessionFor_(token) {
  if (!token) return null;
  var sessSheet = sheet_('Sessions');
  var rows = sessSheet.getDataRange().getValues();
  var now = Date.now();
  var tokenHash = hash_(token);
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === tokenHash || rows[i][0] === token) { // naya hash, purana legacy session bhi chale
      if (now > Number(rows[i][3])) return null;           // expired
      var storedRole = clean_(rows[i][2], 20).toLowerCase();
      /* Sliding renewal (non-owner): aadhi se kam validity bachi ho to
         30 din aage badha do — screen/app switch ya kuch din baad wapas
         aane par auto logout nahi, sirf Logout click session band karega.
         Owner session renew nahi hota (12 ghante security same). */
      if (storedRole !== 'owner' && !READ_ONLY_ACTIONS_[CURRENT_ACTION_] && Number(rows[i][3]) - now < PERSISTENT_SESSION_MS / 2) {
        try { sessSheet.getRange(i + 1, 4).setValue(now + PERSISTENT_SESSION_MS); } catch (e) {}
      }
      if (storedRole === 'client') {
        var loginEmail = normEmail_(rows[i][1]);
        var accountEmail = normEmail_(rows[i][5]) || loginEmail;
        var accessId = clean_(rows[i][6], 80);
        if (accessId) {
          var accessRow = authorisedAccessRows_().filter(function (x) { return clean_(x.id, 80) === accessId; })[0];
          var authorised = authorisedIdentityFromRow_(accessRow);
          if (!authorised || authorised.email !== loginEmail || authorised.accountEmail !== accountEmail) return null;
          authorised.email = accountEmail; // existing client data ownership accountEmail par hi rehti hai
          authorised.loginEmail = loginEmail;
          return authorised;
        }
        var clientId = identityForEmailRole_(accountEmail, 'client');
        if (!clientId && OWNER_EMAILS.indexOf(accountEmail) >= 0)
          clientId = { email: accountEmail, role: 'client', name: 'HR World Prime', phone: OWNER_PHONE, empCode: '' };
        if (!clientId || loginEmail !== accountEmail) return null;
        return { email: accountEmail, loginEmail: loginEmail, accountEmail: accountEmail,
          role: 'client', name: clientId.name || '', phone: clientId.phone || '', empCode: '',
          company: clientCompanyForAccount_(accountEmail) || (OWNER_EMAILS.indexOf(accountEmail) >= 0 ? 'HR World Prime' : ''),
          accessId: '', accessRole: 'Account Owner', isAccountOwner: true,
          permissions: allClientPermissions_() };
      }
      var identity = identityForEmail_(rows[i][1]);
      if (!identity) return null;                          // user removed since login
      if (identity.empStatus === 'Left') return null;      // Left member ka purana session bhi band
      return { email: identity.email, role: identity.role, name: identity.name || '', empCode: identity.empCode || '' }; // role from CURRENT record, never trusted from session row
    }
  }
  return null;
}
/* ---- Company verification gate (2026-12-23) ----
   Nayi self-registered company (Client Portal, 23 Dec 2026 IST se)
   tab tak employer dashboard / job post / candidate search nahi kar
   sakti jab tak owner CRM Clients me verificationStatus = Verified
   na kare. GRANDFATHER: gate se pehle ke saare existing employer,
   CRM me owner/team dwara add kiye gaye client, aur bina Clients
   record wale owner-created login lock NAHI honge. Owner kisi ko bhi
   verificationStatus Rejected/Blocked/Suspended karke turant band
   kar sakti hai — ye grandfather se upar hai. */
var EMPLOYER_GATE_CUTOFF_ = '2026-12-22T18:30:00.000Z'; // 23 Dec 2026 00:00 IST
var EMPLOYER_GATED_ACTIONS_ = { postJob:1, listMyJobPostings:1,
  updateJobPostingStatus:1, listJobApplications:1, searchCandidatePreviews:1,
  requestUnlock:1, listMyUnlocks:1, myTokenWallet:1, requestTokenPlan:1,
  submitTokenPaymentProof:1, listMyPayments:1, updateApplicationStatus:1,
  clientGetApplicationResume:1, clientGetUnlockedResume:1,
  listAuthorisedAccess:1, addAuthorisedAccess:1, updateAuthorisedAccess:1,
  revokeAuthorisedAccess:1, liveCounts:1, updateMyJobPosting:1 };
function employerVerificationState_(s) {
  var acct = normEmail_((s && (s.accountEmail || s.email)) || '');
  if (!acct || OWNER_EMAILS.indexOf(acct) >= 0)
    return { pending: false, verified: true, grandfathered: true, status: 'Verified' };
  var c = readAll_('Clients', CLIENT_FIELDS).filter(function (x) {
    return emailMatchesAccount_(s, x.email); })[0] || null;
  if (!c) return { pending: false, verified: false, grandfathered: true, status: '' };
  var vs = clean_(c.verificationStatus, 60).toLowerCase();
  if (/^(rejected|blocked|suspended|not verified|unverified)/.test(vs))
    return { pending: true, verified: false, grandfathered: false, status: clean_(c.verificationStatus, 60), company: clean_(c.company, 120) };
  if (vs === 'verified' || vs.indexOf('verified -') === 0 || vs.indexOf('verified:') === 0)
    return { pending: false, verified: true, grandfathered: false, status: clean_(c.verificationStatus, 60), company: clean_(c.company, 120) };
  var selfRegistered = clean_(c.addedBy, 60) === 'Company (self)' ||
    clean_(c.registrationSource, 60) === 'Client Portal';
  var created = Date.parse(c.createdAt || c.addedAt || '');
  var afterGate = isFinite(created) && created >= Date.parse(EMPLOYER_GATE_CUTOFF_);
  if (selfRegistered && afterGate)
    return { pending: true, verified: false, grandfathered: false,
      status: clean_(c.verificationStatus, 60) || 'Pending HWP review',
      company: clean_(c.company, 120) };
  return { pending: false, verified: false, grandfathered: true,
    status: clean_(c.verificationStatus, 60), company: clean_(c.company, 120) };
}
function withAuth_(req, allowedRoles, fn) {
  // Token type/length pehle: object/array token session lookup tak nahi jata.
  var token = (req && typeof req.token === 'string' && req.token.length <= 200) ? req.token : '';
  var s = token ? sessionFor_(token) : null;
  if (!s) {
    // Bina-session fail sheet-flood na kare, isliye record throttle hai;
    // error hamesha ek hi rehta hai (valid/invalid token ka pata nahi chalta).
    var failKey = token ? hash_(token).slice(0, 16) : 'missing-token';
    if (securityEventThrottled_('authfail:' + failKey, 60))
      logSecurityEvent_('auth_failed', 'warning', null, '',
        'Invalid or expired session token for action: ' + clean_(CURRENT_ACTION_, 60));
    throw new Error('Session expired. Please login again.');
  }
  if (allowedRoles.indexOf(s.role) < 0) {
    if (securityEventThrottled_('forbidden:' + s.email + ':' + CURRENT_ACTION_, 60))
      logSecurityEvent_('auth_forbidden', 'warning', s, s.email,
        'Role ' + s.role + ' tried action ' + clean_(CURRENT_ACTION_, 60) +
        ' (allowed: ' + allowedRoles.join(',') + ').');
    throw new Error('Not allowed for your role.');
  }
  CURRENT_ROLE_ = s.role;
  /* Company verification gate (2026-12-23): unverified employer ka
     dashboard/job/candidate access backend se band hai, sirf UI hide
     nahi. Bootstrap pending screen ke liye data-bina jawab deta hai;
     profile dekhna/update karna pending me bhi allowed hai taaki
     company apni detail poori kar sake. Books actions gate se bahar. */
  if (s.role === 'client' && EMPLOYER_GATED_ACTIONS_[CURRENT_ACTION_]) {
    var vst = employerVerificationState_(s);
    if (vst.pending)
      throw new Error('Company verification is pending. Your employer dashboard will open after HR World Prime verifies your company. For help, WhatsApp 8700722831.');
  }
  return fn(s);
}
function actorLabel_(s) {
  if (!s) return '';
  if (s.role === 'owner') return 'Nidhi (Owner)';
  var label = s.role === 'freelancer' ? 'Freelancer' : 'HR';
  return (s.name || s.email) + ' (' + (s.empCode ? s.empCode + ', ' : '') + label + ')';
}
/* Team data isolation: owner sab dekhe; HR/freelancer sirf apne added
   records (addedBy me empCode/email/naam match). Pura candidate/institute
   database team ko kabhi nahi jata. */
function visibleRowsForTeam_(s, rows) {
  if (s.role === 'owner') return rows;
  var keys = [normEmail_(s.email), clean_(s.empCode, 30).toLowerCase(),
    clean_(s.name, 80).toLowerCase()].filter(function (x) { return x; });
  return rows.filter(function (r) {
    var a = String(r.addedBy || '').toLowerCase();
    return keys.some(function (k) { return a.indexOf(k) >= 0; });
  });
}
/* Public write rate limit: identifier-wise + global cap, taaki spam/bot
   sheet aur mail flood na kare. IP Apps Script me milta nahi. */
function publicRateLimit_(bucket, key, perKeyLimit, globalLimit) {
  if (!cacheRateLimit_('pub_' + bucket, String(key || 'anon').toLowerCase(), perKeyLimit, 3600) ||
      !cacheRateLimit_('pubg_' + bucket, 'global', globalLimit, 3600)) {
    logSecurityEvent_('public_rate_limited', 'warning', null, String(key || ''),
      'Public action rate limit hit: ' + bucket);
    throw new Error('Too many requests. Please try again after some time, or WhatsApp 8700722831.');
  }
}
/* Preview/search se contact leak band: notes ke andar likha number/email/
   resume link kabhi client tak nahi jayega, search se probe bhi nahi. */
function stripContact_(v) {
  return String(v == null ? '' : v)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/www\.\S+/gi, ' ')
    .replace(/(?:\+?\d[\s\-()]*){7,}\d/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function publicAuthorisedAccess_(row) {
  return { id: clean_(row.id, 80), personName: clean_(row.personName, 100),
    position: clean_(row.position, 80), mobile: normPhone_(row.mobile),
    email: normEmail_(row.email), permissions: parseClientPermissions_(row.permissionsJson),
    status: clean_(row.status, 20) || 'Active', createdAt: row.createdAt || '',
    updatedAt: row.updatedAt || '', lastLoginAt: row.lastLoginAt || '',
    revokedAt: row.revokedAt || '' };
}
function requireAccessManager_(s) {
  if (!s || s.role !== 'client' || (!s.isAccountOwner && !clientHasPermission_(s, 'manageAccess')))
    throw new Error('You do not have permission to manage authorised access.');
}
function listAuthorisedAccess_(s) {
  requireAccessManager_(s);
  return { authorisedAccess: authorisedAccessRows_()
    .filter(function (x) { return normEmail_(x.accountEmail) === normEmail_(s.accountEmail || s.email); })
    .map(publicAuthorisedAccess_),
    isAccountOwner: !!s.isAccountOwner, company: s.company || clientCompanyForAccount_(s.accountEmail || s.email) };
}
function findAuthorisedAccessRow_(id) {
  var sh = sheet_('ClientAuthorisedAccess'), rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (clean_(rows[i][0], 80) === clean_(id, 80)) {
      var obj = {}; CLIENT_ACCESS_FIELDS.forEach(function (f, j) { obj[f] = rows[i][j]; });
      return { row: i + 1, data: obj };
    }
  }
  return null;
}
function deleteAuthorisedSessions_(accessId) {
  var sh = sheet_('Sessions'), rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--)
    if (clean_(rows[i][6], 80) === clean_(accessId, 80)) sh.deleteRow(i + 1);
}
function touchAuthorisedAccessLogin_(accessId) {
  var found = findAuthorisedAccessRow_(accessId); if (!found) return;
  var sh = sheet_('ClientAuthorisedAccess');
  sh.getRange(found.row, CLIENT_ACCESS_FIELDS.indexOf('lastLoginAt') + 1).setValue(new Date().toISOString());
}
function sendAuthorisedAccessInvite_(row, accountName) {
  try {
    MailApp.sendEmail(normEmail_(row.email),
      'Authorised access: ' + (clean_(row.company, 120) || 'Company Dashboard') + ' on HR World Prime',
      'Hello ' + clean_(row.personName, 100) + ',\n\n' +
      (accountName || 'Your account owner') + ' has given you authorised access to the ' +
      (clean_(row.company, 120) || 'company') + ' employer dashboard on HR World Prime.\n\n' +
      'Position: ' + clean_(row.position, 80) + '\n' +
      'Login: Open HR World Prime, select Employer Login, and enter your mobile number or this email address. ' +
      'A one-time verification code will be sent to this email address.\n\n' +
      'Your access is limited to the permissions selected by your account owner.\n\nHR World Prime\nWhatsApp: 8700722831');
    return true;
  } catch (e) { return false; }
}
function saveAuthorisedAccess_(s, d, isUpdate) {
  requireAccessManager_(s);
  if (!validObject_(d)) throw new Error('Invalid authorised access details.');
  var accountEmail = normEmail_(s.accountEmail || s.email);
  var personName = validString_(d.personName, 100, 'Person Name', true);
  var position = validString_(d.position, 80, 'Position in Company', true);
  var mobile = normPhone_(validString_(d.mobile, 20, 'Mobile Number', true));
  if (!mobile) throw new Error('Enter a valid 10-digit Mobile Number.');
  var email = normEmail_(validString_(d.email, 120, 'Email for verification', true));
  if (!isEmail_(email)) throw new Error('Enter a valid Email for verification.');
  if (OWNER_EMAILS.indexOf(email) >= 0 || mobile === OWNER_PHONE)
    throw new Error('This email or mobile number cannot be added as authorised access.');
  if (email === accountEmail)
    throw new Error('The account owner already has full access.');
  var permissions = parseClientPermissions_(d.permissions || {});
  if (!CLIENT_PERMISSION_KEYS.some(function (k) { return permissions[k]; }))
    throw new Error('Select at least one permission.');
  if (permissions.manageAccess && !s.isAccountOwner)
    throw new Error('Only the account owner can give Manage authorised access permission.');
  var rows = authorisedAccessRows_();
  var existing = null;
  if (isUpdate) {
    var found = findAuthorisedAccessRow_(validId_(d.id));
    if (!found || normEmail_(found.data.accountEmail) !== accountEmail)
      throw new Error('Authorised access record not found.');
    existing = found;
    var existingPermissions = parseClientPermissions_(found.data.permissionsJson);
    if (!s.isAccountOwner && (clean_(found.data.id, 80) === clean_(s.accessId, 80) || existingPermissions.manageAccess))
      throw new Error('Only the account owner can change this access.');
  }
  var ownClientByEmail = identityForEmailRole_(email, 'client');
  var ownClientByPhone = identityForPhoneRole_(mobile, 'client');
  if (ownClientByEmail || ownClientByPhone)
    throw new Error('This person already has an employer account. Please use a different work email and mobile number for authorised access.');
  var duplicate = null, reusable = null;
  rows.forEach(function (x) {
    if (existing && clean_(x.id, 80) === clean_(existing.data.id, 80)) return;
    var samePerson = normEmail_(x.email) === email || normPhone_(x.mobile) === mobile;
    if (!samePerson) return;
    if (clean_(x.status, 20) === 'Active') duplicate = x;
    else if (normEmail_(x.accountEmail) === accountEmail) reusable = x;
  });
  if (duplicate)
    throw new Error(normEmail_(duplicate.accountEmail) === accountEmail
      ? 'This person already has authorised access to this company.'
      : 'This email or mobile number is already authorised for another company.');
  var now = new Date().toISOString();
  var company = s.company || clientCompanyForAccount_(accountEmail);
  var status = clean_(d.status, 20) === 'Revoked' ? 'Revoked' : 'Active';
  if (status === 'Active' && (!existing || clean_(existing.data.status, 20) !== 'Active')) {
    var activeCount = rows.filter(function (x) {
      return normEmail_(x.accountEmail) === accountEmail && clean_(x.status, 20) === 'Active';
    }).length;
    if (activeCount >= 10) throw new Error('Maximum 10 active authorised users are allowed for one company account.');
  }
  var record;
  if (existing || reusable) {
    var target = existing || findAuthorisedAccessRow_(reusable.id);
    record = target.data;
    var identityChanged = normEmail_(record.email) !== email || normPhone_(record.mobile) !== mobile;
    record.updatedAt = now; record.accountEmail = accountEmail; record.company = company;
    record.personName = personName; record.position = position; record.mobile = mobile;
    record.email = email; record.permissionsJson = JSON.stringify(permissions);
    record.status = status; record.invitedBy = s.loginEmail || s.email;
    record.revokedAt = status === 'Revoked' ? now : '';
    var sh = sheet_('ClientAuthorisedAccess');
    sh.getRange(target.row, 1, 1, CLIENT_ACCESS_FIELDS.length)
      .setValues([CLIENT_ACCESS_FIELDS.map(function (f) { return safeCell_(record[f]); })]);
    if (identityChanged || status === 'Revoked') deleteAuthorisedSessions_(record.id);
  } else {
    record = { id: Utilities.getUuid(), createdAt: now, updatedAt: now,
      accountEmail: accountEmail, company: company, personName: personName,
      position: position, mobile: mobile, email: email,
      permissionsJson: JSON.stringify(permissions), status: status,
      invitedBy: s.loginEmail || s.email, lastLoginAt: '', revokedAt: status === 'Revoked' ? now : '' };
    appendRow_('ClientAuthorisedAccess', CLIENT_ACCESS_FIELDS, record);
  }
  var inviteSent = status === 'Active' ? sendAuthorisedAccessInvite_(record, s.name || company) : false;
  return { access: publicAuthorisedAccess_(record), inviteSent: inviteSent,
    message: status === 'Revoked' ? 'Authorised access has been revoked.'
      : inviteSent ? 'Authorised access saved. Login instructions have been sent to the verification email.'
      : 'Authorised access saved. Please ask the person to use Employer Login with their mobile number or verification email.' };
}
function revokeAuthorisedAccess_(s, id) {
  requireAccessManager_(s);
  var accountEmail = normEmail_(s.accountEmail || s.email);
  var found = findAuthorisedAccessRow_(id);
  if (!found || normEmail_(found.data.accountEmail) !== accountEmail)
    throw new Error('Authorised access record not found.');
  var permissions = parseClientPermissions_(found.data.permissionsJson);
  if (!s.isAccountOwner && (clean_(found.data.id, 80) === clean_(s.accessId, 80) || permissions.manageAccess))
    throw new Error('Only the account owner can revoke this access.');
  var now = new Date().toISOString();
  found.data.status = 'Revoked'; found.data.updatedAt = now; found.data.revokedAt = now;
  var sh = sheet_('ClientAuthorisedAccess');
  sh.getRange(found.row, 1, 1, CLIENT_ACCESS_FIELDS.length)
    .setValues([CLIENT_ACCESS_FIELDS.map(function (f) { return safeCell_(found.data[f]); })]);
  deleteAuthorisedSessions_(found.data.id);
  return { access: publicAuthorisedAccess_(found.data), message: 'Authorised access has been revoked.' };
}
function logout_(token) {
  var sh = sheet_('Sessions');
  var rows = sh.getDataRange().getValues();
  var th = token ? hash_(String(token)) : ''; for (var i = rows.length - 1; i >= 1; i--) if (rows[i][0] === token || rows[i][0] === th) sh.deleteRow(i + 1);
  return { loggedOut: true };
}
function cleanupSessions_() {
  var sh = sheet_('Sessions');
  var rows = sh.getDataRange().getValues();
  var now = Date.now();
  for (var i = rows.length - 1; i >= 1; i--) if (now > Number(rows[i][3])) sh.deleteRow(i + 1);
}
function hash_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}


/* ---------------- activity log + team reports ----------------
 * Activity sheet hi notifications ka source hai: type values saaf hain —
 * login, candidate_add, institute_add, whatsapp_click, call_click.
 * Owner ke login/add log nahi hote (report team ki hai). */
function istParts_(d) {
  var ist = new Date(d.getTime() + (5 * 60 + 30) * 60 * 1000); // IST = UTC+5:30
  function pad(n) { return ('0' + n).slice(-2); }
  var h = ist.getUTCHours(), ampm = h >= 12 ? 'PM' : 'AM';
  var h12 = h % 12; if (h12 === 0) h12 = 12;
  return { date: ist.getUTCFullYear() + '-' + pad(ist.getUTCMonth() + 1) + '-' + pad(ist.getUTCDate()),
           time: h12 + ':' + pad(ist.getUTCMinutes()) + ' ' + ampm };
}
function logActivity_(s, type, detail) {
  try {
    if (!s || ACTIVITY_TYPES.indexOf(type) < 0) return;
    var now = new Date(), parts = istParts_(now);
    appendRow_('Activity', ACTIVITY_FIELDS, {
      id: Utilities.getUuid(), createdAt: now.toISOString(),
      createdAtIst: parts.date + ' ' + parts.time,
      actorName: s.name || s.email || '', actorRole: s.role || '',
      actorEmail: s.email || '', type: type, detail: clean_(detail, 300), actorEmpCode: s.empCode || ''
    });
  } catch (e) { /* activity log best-effort hai; asal kaam rukna nahi chahiye */ }
}
function teamReport_(session, dateStr) {
  var today = istParts_(new Date()).date;
  var date = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : today;
  // Members: Users sheet ke HR + Freelancer (owner ko sab, team ko sirf khud)
  var members = {};
  readAll_('Users', USER_FIELDS).forEach(function (u) {
    var role = storedRole_(u.role);
    if (role !== 'hr' && role !== 'freelancer') return;
    members[normEmail_(u.email)] = { name: clean_(u.name, 80) || u.email, role: role, empCode: clean_(u.empCode, 30),
      email: normEmail_(u.email), joiningDate: String(u.joiningDate || '').slice(0, 10),
      internshipMonths: Number(u.internshipMonths) || '', internshipEndDate: String(u.internshipEndDate || '').slice(0, 10),
      loginTimes: [], firstLogin: '', lastActivity: '',
      candidateAdds: 0, instituteAdds: 0, whatsappClicks: 0, callClicks: 0, checkInTime: '', checkOutTime: '', lateMinutes: 0, earlyOutMinutes: 0, activities: [] };
  });
  if (session.role !== 'owner') {
    var mine = members[normEmail_(session.email)];
    members = {};
    if (mine) members[normEmail_(session.email)] = mine;
    else members[normEmail_(session.email)] = { name: session.name || session.email, role: session.role, empCode: session.empCode || '',
      email: normEmail_(session.email), loginTimes: [], firstLogin: '', lastActivity: '',
      candidateAdds: 0, instituteAdds: 0, whatsappClicks: 0, callClicks: 0, checkInTime: '', checkOutTime: '', lateMinutes: 0, earlyOutMinutes: 0, activities: [] };
  }
  var rows = readAll_('Activity', ACTIVITY_FIELDS).reverse(); // chronological
  rows.forEach(function (a) {
    var when = new Date(a.createdAt);
    if (isNaN(when.getTime())) return;
    var parts = istParts_(when);
    if (parts.date !== date) return;
    var key = normEmail_(a.actorEmail);
    var m = members[key];
    if (!m) {
      if (session.role !== 'owner') return;      // team: sirf apna
      if (a.actorRole !== 'hr' && a.actorRole !== 'freelancer') return; // owner activity report me nahi
      m = members[key] = { name: a.actorName || key, role: a.actorRole, empCode: a.actorEmpCode || '', email: key,
        loginTimes: [], firstLogin: '', lastActivity: '', candidateAdds: 0,
        instituteAdds: 0, whatsappClicks: 0, callClicks: 0, checkInTime: '', checkOutTime: '', lateMinutes: 0, earlyOutMinutes: 0, activities: [] };
    }
    if (a.type === 'login') { m.loginTimes.push(parts.time); if (!m.firstLogin) m.firstLogin = parts.time; }
    if (a.type === 'candidate_add') m.candidateAdds++;
    if (a.type === 'institute_add') m.instituteAdds++;
    if (a.type === 'whatsapp_click') m.whatsappClicks++;
    if (a.type === 'call_click') m.callClicks++;
    if (a.type === 'check_in' && !m.checkInTime) {
      m.checkInTime = parts.time;
      m.lateMinutes = lateEarly_(a.createdAt, '').lateMinutes;
    }
    if (a.type === 'check_out') {
      m.checkOutTime = parts.time;
      m.earlyOutMinutes = lateEarly_('', a.createdAt).earlyOutMinutes;
    }
    m.lastActivity = parts.time;
    m.activities.push({ time: parts.time, type: a.type, detail: a.detail || '' });
  });
  var list = Object.keys(members).map(function (k) { return members[k]; });
  list.sort(function (x, y) { return (x.role + x.name).localeCompare(y.role + y.name); });
  return { date: date, members: list };
}

/* ---------------- attendance (check-in/out; Sat-Sun weekly off) ----------------
 * One user one visibility: team sirf apna record, owner sabka.
 * Shift timing fixed nahi hai — late/early rule nahi, sirf timings. */
function istMinutes_(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return -1;
  var ist = new Date(d.getTime() + (5 * 60 + 30) * 60 * 1000);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}
/* Attendance policy (Nidhi, 2026-12-21) — login par auto mark:
   9:30 AM tak login = Present; 9:31-10:00 = Present (Late);
   10:00 AM ke baad = Short Day; 11:30 AM ke baad = Half Day.
   Office 9 AM - 5 PM, Mon-Fri; Sat-Sun weekly off. */
function attendanceStatusFor_(checkInIso) {
  var inMin = checkInIso ? istMinutes_(checkInIso) : -1;
  if (inMin < 0) return 'Present';
  if (inMin > 11 * 60 + 30) return 'Half Day';
  if (inMin > 10 * 60) return 'Short Day';
  return 'Present';
}
function lateEarly_(checkInIso, checkOutIso) {
  var inMin = checkInIso ? istMinutes_(checkInIso) : -1;
  var outMin = checkOutIso ? istMinutes_(checkOutIso) : -1;
  return { lateMinutes: inMin > 9 * 60 + 30 ? inMin - (9 * 60 + 30) : 0,
           earlyOutMinutes: (outMin >= 0 && outMin < 17 * 60) ? 17 * 60 - outMin : 0 };
}
/* Login par auto check-in (sirf Mon-Fri). Aaj ka record pehle se hai to
   wahi rehta hai — pehla login time hi attendance time hai. */
function autoAttendanceOnLogin_(s) {
  var dow = new Date(Date.UTC.apply(null, istParts_(new Date()).date.split('-')
    .map(function (x, i) { return i === 1 ? Number(x) - 1 : Number(x); }))).getUTCDay();
  if (dow === 0 || dow === 6) return null;      // weekly off par auto mark nahi
  return attendanceMark_(s, 'checkIn');
}
/* Sheets date-only cell getValues() me Date object ban kar aata hai;
   String(date).slice(0,10) "Mon Dec 21" deta hai, "2026-12-21" nahi —
   isiliye duplicate check-in guard fail ho raha tha (21 Dec: Siddhi 2x,
   Jyoti 5x check-in). Har date comparison is helper se karo. */
function sheetDateStr_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return istParts_(v).date;
  var s = String(v || '');
  var m = s.match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : s.slice(0, 10);
}
function attendanceMark_(s, kind) {
  var today = istParts_(new Date()).date;
  var sh = sheet_('Attendance');
  var rows = sh.getDataRange().getValues();
  var nowIso = new Date().toISOString();
  for (var i = 1; i < rows.length; i++) {
    if (sheetDateStr_(rows[i][1]) === today && normEmail_(rows[i][4]) === normEmail_(s.email)) {
      if (kind === 'checkIn') return { date: today, checkIn: rows[i][5], checkOut: rows[i][6], status: attendanceStatusFor_(rows[i][5]), already: true };
      if (!rows[i][5]) throw new Error('Pehle check-in karo, phir check-out.');
      sh.getRange(i + 1, 7).setValue(nowIso);
      logActivity_(s, 'check_out', 'Check-out — ' + istParts_(new Date()).time);
      return { date: today, checkIn: rows[i][5], checkOut: nowIso, status: attendanceStatusFor_(rows[i][5]) };
    }
  }
  if (kind === 'checkOut') throw new Error('Aaj check-in nahi hua hai. Pehle check-in karo.');
  var attStatus = attendanceStatusFor_(nowIso);
  appendRow_('Attendance', ATTENDANCE_FIELDS, { id: Utilities.getUuid(), date: today,
    actorName: s.name || s.email, actorRole: s.role, actorEmail: s.email,
    checkIn: nowIso, checkOut: '', status: attStatus, actorEmpCode: s.empCode || '' });
  logActivity_(s, 'check_in', 'Check-in (' + attStatus + ') — ' + istParts_(new Date()).time);
  return { date: today, checkIn: nowIso, checkOut: '', status: attStatus };
}
function attendanceList_(session, monthStr) {
  var today = istParts_(new Date()).date;
  var month = /^\d{4}-\d{2}$/.test(monthStr) ? monthStr : today.slice(0, 7);
  var members = {};
  readAll_('Users', USER_FIELDS).forEach(function (u) {
    var role = storedRole_(u.role);
    if (role !== 'hr' && role !== 'freelancer') return;
    members[normEmail_(u.email)] = { name: clean_(u.name, 80) || u.email, role: role, empCode: clean_(u.empCode, 30),
      email: normEmail_(u.email), records: {}, counts: { present: 0, shortDay: 0, halfDay: 0, absent: 0, weeklyOff: 0 } };
  });
  if (session.role !== 'owner') {           // one user one visibility
    var mine = members[normEmail_(session.email)];
    members = {};
    members[normEmail_(session.email)] = mine || { name: session.name || session.email,
      role: session.role, empCode: session.empCode || '', email: normEmail_(session.email), records: {},
      counts: { present: 0, shortDay: 0, halfDay: 0, absent: 0, weeklyOff: 0 } };
  }
  readAll_('Attendance', ATTENDANCE_FIELDS).forEach(function (r) {
    var date = sheetDateStr_(r.date);
    if (date.slice(0, 7) !== month) return;
    var m = members[normEmail_(r.actorEmail)];
    if (!m) return;                          // team ko dusre ka record kabhi nahi
    var prev = m.records[date];
    if (!prev) { m.records[date] = { checkIn: r.checkIn || '', checkOut: r.checkOut || '' }; return; }
    /* Duplicate rows (purana bug) me sabse pehla check-in hi asli hai. */
    if (r.checkIn && (!prev.checkIn || String(r.checkIn) < String(prev.checkIn))) prev.checkIn = r.checkIn;
    if (r.checkOut && (!prev.checkOut || String(r.checkOut) > String(prev.checkOut))) prev.checkOut = r.checkOut;
  });
  var year = Number(month.slice(0, 4)), mon = Number(month.slice(5, 7));
  var daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  var dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  var list = Object.keys(members).map(function (k) {
    var m = members[k], days = [];
    for (var d = 1; d <= daysInMonth; d++) {
      var date = month + '-' + ('0' + d).slice(-2);
      var dow = new Date(Date.UTC(year, mon - 1, d)).getUTCDay();
      var rec = m.records[date];
      var status;
      if (rec && rec.checkIn) status = attendanceStatusFor_(rec.checkIn);
      else if (dow === 0 || dow === 6) status = 'Weekly Off';
      else if (date < today) status = 'Absent';
      else if (date === today) status = 'Not checked in';
      else status = '—';
      if (date <= today) {
        if (status === 'Present') m.counts.present++;
        else if (status === 'Short Day') m.counts.shortDay++;
        else if (status === 'Half Day') m.counts.halfDay++;
        else if (status === 'Absent') m.counts.absent++;
        else if (status === 'Weekly Off') m.counts.weeklyOff++;
      }
      var le = lateEarly_(rec ? rec.checkIn : '', rec ? rec.checkOut : '');
      days.push({ date: date, day: dayNames[dow], status: status,
        checkIn: rec ? rec.checkIn : '', checkOut: rec ? rec.checkOut : '',
        lateMinutes: le.lateMinutes, earlyOutMinutes: le.earlyOutMinutes });
    }
    return { name: m.name, role: m.role, empCode: m.empCode || '', email: m.email, counts: m.counts, days: days };
  });
  list.sort(function (x, y) { return (x.role + x.name).localeCompare(y.role + y.name); });
  return { month: month, today: today, members: list };
}

/* ---------------- incentives (candidate joining Rs 200 / company hiring Rs 500) ----------------
 * Details sirf owner Nidhi fill karti hai. Team (HR + Freelancer) ko sirf apna
 * incentive dikhta hai — kitna banna hai, pending, paid. One user one visibility:
 * team ki list empCode/email match se filter hoti hai, dusre ka kabhi nahi jata. */
function listIncentives_(session) {
  var rows = readAll_('Incentives', INCENTIVE_FIELDS);
  if (session.role === 'owner') return { incentives: rows };
  var myEmail = normEmail_(session.email);
  var myCode = clean_(session.empCode, 30).toLowerCase();
  return { incentives: rows.filter(function (r) {
    if (normEmail_(r.memberEmail) === myEmail) return true;
    return !!(myCode && clean_(r.empCode, 30).toLowerCase() === myCode);
  }) };
}
function saveIncentive_(session, d) {
  var type = INCENTIVE_TYPES.hasOwnProperty(clean_(d.type, 30)) ? clean_(d.type, 30) : '';
  if (!type) throw new Error('Incentive type choose karo: Candidate joining ya Company hiring.');
  var memberEmail = normEmail_(d.memberEmail);
  var empCode = clean_(d.empCode, 30);
  // Member Users list se hona chahiye (HR/freelancer); naam/code wahi se pakka hota hai.
  var member = null;
  readAll_('Users', USER_FIELDS).forEach(function (u) {
    var role = storedRole_(u.role);
    if (role !== 'hr' && role !== 'freelancer') return;
    if ((memberEmail && normEmail_(u.email) === memberEmail) ||
        (empCode && clean_(u.empCode, 30).toLowerCase() === empCode.toLowerCase()))
      member = { email: normEmail_(u.email), name: clean_(u.name, 80), empCode: clean_(u.empCode, 30), role: role };
  });
  if (!member) throw new Error('Team member choose karo (HR/Freelancer list se).');
  var amount = Number(String(d.amount == null || d.amount === '' ? INCENTIVE_TYPES[type] : d.amount).replace(/[,₹\s]/g, ''));
  if (!isFinite(amount) || amount <= 0) throw new Error('Amount sahi daalo (Rs me).');
  var date = clean_(d.date, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = istParts_(new Date()).date;
  var obj = {
    empCode: member.empCode, memberName: member.name || member.email, memberEmail: member.email,
    type: type, candidateOrCompany: clean_(d.candidateOrCompany, 160),
    amount: Math.round(amount * 100) / 100, date: date,
    status: clean_(d.status, 20) === 'Paid' ? 'Paid' : 'Due',
    notes: clean_(d.notes, 500), invoiceNo: clean_(d.invoiceNo, 60),
    clientName: clean_(d.clientName, 160), replacementTill: /^\d{4}-\d{2}-\d{2}$/.test(clean_(d.replacementTill, 20)) ? clean_(d.replacementTill, 20) : ''
  };
  var sh = sheet_('Incentives');
  var now = new Date().toISOString();
  if (d.id) {
    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0] === d.id) {
        obj.id = d.id;
        obj.createdAt = rows[i][1];
        obj.addedBy = rows[i][INCENTIVE_FIELDS.indexOf('addedBy')] || actorLabel_(session);
        sh.getRange(i + 1, 1, 1, INCENTIVE_FIELDS.length)
          .setValues([INCENTIVE_FIELDS.map(function (f) { return safeCell_(obj[f]); })]);
        return obj;
      }
    }
    throw new Error('Incentive entry nahi mili. Refresh karke try karo.');
  }
  obj.id = Utilities.getUuid();
  obj.createdAt = now;
  obj.addedBy = actorLabel_(session);
  appendRow_('Incentives', INCENTIVE_FIELDS, obj);
  return obj;
}

/* ---------------- public jobs list (candidate-facing) ----------------
 * Reads the Jobs sheet (code/profile/category/description/status).
 * Only Active rows are returned; no CRM/candidate data is exposed. */
function listJobs_() {
  var rows = sheet_('Jobs').getDataRange().getValues();
  var jobs = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    var status = clean_(rows[i][4], 30) || 'Active';
    if (status.toLowerCase() !== 'active') continue;
    jobs.push({ code: clean_(rows[i][0], 20), profile: clean_(rows[i][1], 100),
      category: clean_(rows[i][2], 80), description: String(rows[i][3] == null ? '' : rows[i][3]).replace(/\\n/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 4000), status: status,
      addedAt: clean_(rows[i][5], 40) });
  }
  return { jobs: jobs };
}

/* ---------------- public candidate form (only public write) ---------------- */
/* Consent state from notes: 'yes' (recorded consent), 'no' (explicit
   refusal — never shown in employer previews) or 'unknown' (legacy CRM
   rows added before consent recording; kept visible so the preview does
   not go empty, but consent-recorded candidates rank ahead of them). */
function candidateConsentState_(c) {
  var notes = String((c && c.notes) || '');
  if (/(preview\s+consent|consent)\s*:\s*(yes|true)\b/i.test(notes)) return 'yes';
  if (/(preview\s+consent|consent)\s*:\s*(no|false)\b/i.test(notes)) return 'no';
  return 'unknown';
}
function loiCcEmails_() {
  var fromProps = '';
  try { fromProps = PropertiesService.getScriptProperties().getProperty('LOI_CC_EMAILS') || ''; } catch (e) {}
  var list = fromProps.split(',').map(function (x) { return normEmail_(x); })
    .filter(function (x) { return isEmail_(x); });
  return list.length ? list.join(', ') : 'careers.hrworldprime@outlook.in, info.hrworldprime@gmail.com';
}
/* Duplicate-race lock: doPost poori request ko script lock me rakhta hai;
   ye wrapper record banane wale functions ko alag se bhi LockService me
   bandhta hai. hasLock() true ho matlab isi execution ke paas lock pehle
   se hai (doPost), to dobara wait nahi — kaam pehle se serialized hai. */
function withRecordLock_(fn) {
  var lock = LockService.getScriptLock();
  if (lock.hasLock()) return fn();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function completeCandidateRegistration_(d) {
  return withRecordLock_(function () { return completeCandidateRegistrationInner_(d); });
}
function completeCandidateRegistrationInner_(d) {
  if (clean_(d.website, 100)) return { submitted: true }; // honeypot: bot silently drop
  var c = cleanCandidate_(d);
  if (!c.name || !c.profile) throw new Error('Name and profile are required.');
  /* Phone validation enforced server-side (normPhone_): only a valid
     10-digit Indian mobile (6-9 start, optional +91/0) is accepted,
     and the normalized 10-digit number is what gets stored. */
  var phone = normPhone_(d.phone);
  if (!phone) throw new Error('Please enter a valid 10-digit Indian mobile number.');
  c.phone = phone;
  /* Consent is mandatory: the frontend checkbox sends consent="yes".
     No consent field = no registration, no record created. */
  var consentVal = String(d.consent != null ? d.consent : (d.extra_visibility != null ? d.extra_visibility : '')).trim().toLowerCase();
  if (['yes', 'true', '1'].indexOf(consentVal) < 0 && d.consent !== true)
    throw new Error('Please tick the consent box so we can share your profile with relevant employers.');
  /* Duplicate prevention: same normalized mobile OR same email as an
     existing candidate = no new record, friendly message instead. */
  var email = normEmail_(c.email);
  var dupRow = null, exactDup = null;
  readAll_('Candidates', CANDIDATE_FIELDS).forEach(function (x) {
    if (normPhone_(x.phone) === phone || (email && normEmail_(x.email) === email)) {
      dupRow = x;
      if (normPhone_(x.phone) === phone && email && normEmail_(x.email) === email) exactDup = x;
    }
  });
  if (dupRow) return { submitted: false, duplicate: true, accountCreated: false,
    exactDuplicate: !!exactDup, applyToken: '',
    message: 'You are already registered with HR World Prime — no need to register again. ' +
      'Please login with your WhatsApp number (OTP will come on your email), ' +
      'or WhatsApp us on 8700722831 and our team will help you.' };
  c.id = Utilities.getUuid();
  c.createdAt = new Date().toISOString();
  c.updatedAt = c.createdAt;
  c.status = 'New';
  c.addedAt = c.createdAt;
  c.addedBy = 'Candidate (self)';
  c.source = 'AI Hub';
  c.placedCompany = ''; c.joiningDate = ''; c.placedSalary = ''; c.serviceTillDate = ''; c.invoiceNo = '';
  /* Consent saaf record ho notes me (preview filter isi ko padhta hai). */
  if (candidateConsentState_(c) !== 'yes')
    c.notes = [c.notes, 'Preview consent: Yes'].filter(function (x) { return x; }).join('\n');
  c.notes = [c.notes, 'Consent: Yes (profile sharing with relevant employers, ' + c.createdAt + ')']
    .filter(function (x) { return x; }).join('\n');
  appendRow_('Candidates', CANDIDATE_FIELDS, c);
  try { autoFollowUp_('Candidate ko call karo: ' + c.name, 'Candidate', c.id, 'Candidate registration'); } catch (e3) {}
  // Additive: candidate OTP account (role candidate) if identity is free/exact.
  var accountCreated = false;
  try {
    var cEmail = normEmail_(c.email), cPhone = normPhone_(c.phone);
    if (isEmail_(cEmail) && cPhone) {
      var be = identityForEmail_(cEmail), bp = identityForPhone_(cPhone);
      if (!be && !bp) { sheet_('Users').appendRow([cEmail, 'candidate', clean_(c.name,80), c.createdAt, cPhone, '', clean_(c.profile,80)]); accountCreated = true; }
      else if (be && be.role === 'candidate') accountCreated = true;
    }
  } catch (e2) {}
  try {
    MailApp.sendEmail(NOTIFY_EMAIL, 'New candidate: ' + c.name + ' (' + c.profile + ')',
      'A new candidate registered on HR World Prime AI Hub.\n\nName: ' + c.name +
      '\nPhone: ' + c.phone + '\nEmail: ' + c.email + '\nLocation: ' + c.location +
      '\nProfile: ' + c.profile + '\nExperience: ' + c.experience +
      '\nConsent: Yes (recorded ' + c.createdAt + ')' +
      '\n\nLogin to the AI Hub to view full details.');
  } catch (e) { /* notification is best-effort; data is already saved */ }
  /* Auto confirmation mail candidate ko (email diya ho to), best-effort:
     mail fail ho jaye to bhi registration saved rehta hai. */
  var confirmationEmailSent = false;
  if (isEmail_(email)) {
    try {
      MailApp.sendEmail(email, 'HR World Prime — your profile is saved',
        'Hello ' + c.name + ',\n\n' +
        'Thank you for registering with HR World Prime. Your profile is saved with us for: ' + c.profile + '.\n\n' +
        'Our team will review your profile and contact you on your WhatsApp (' + c.phone + ') for relevant openings.\n' +
        (accountCreated
          ? 'Your candidate login is ready: login on the HR World Prime AI Hub with your WhatsApp number, OTP will come on this email.\n'
          : '') +
        '\nNeed help sooner? WhatsApp us on 8700722831.\n\n' +
        'HR World Prime\ncareers.hrworldprime@outlook.in');
      confirmationEmailSent = true;
    } catch (e4) { /* confirmation mail best-effort hai */ }
  }
  return { submitted: true, duplicate: false, accountCreated: accountCreated,
    applyToken: '', candidateName: c.name, candidateEmail: email, candidatePhone: phone,
    confirmationEmailSent: confirmationEmailSent,
    message: 'Thank you, ' + c.name + '! Your profile is saved with HR World Prime. ' +
      'Our team will review it and contact you on your WhatsApp for relevant openings. ' +
      (confirmationEmailSent ? 'A confirmation email has been sent to ' + email + '. ' : '') +
      (accountCreated
        ? 'Your candidate login is ready — login with your WhatsApp number, OTP will come on your email. '
        : '') +
      'Need help sooner? WhatsApp 8700722831.' };
}



/* ---------------- Candidate registration email verification ----------------
 * Registration tabhi complete hoti hai jab candidate apne email par gaya
 * 6-digit code verify kare (MailApp, zero cost; SMS paid hai, nahi lagaya).
 * Code sirf hash me save hota hai, 10 minute expiry, 5 galat try par band,
 * single-use. Pending profile data CandidateRegOtps tab me rehta hai aur
 * verify/expire par delete ho jata hai — bina verify CRM Candidates me
 * record banta hi nahi, aur apply token bhi nahi milta. Isse fake
 * registration se naye 18 free applies lene ka rasta band hota hai. */
var CANDIDATE_REG_OTP_FIELDS = ['id','createdAt','email','phone','codeHash','expiresAt','attempts','dataJson'];
function cleanupCandidateRegOtps_(email) {
  var sh = sheet_('CandidateRegOtps');
  var rows = sh.getDataRange().getValues();
  var now = Date.now();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (now > Number(rows[i][5]) || (email && normEmail_(rows[i][2]) === email))
      sh.deleteRow(i + 1);
  }
}
function submitCandidate_(d) {
  if (clean_(d.website, 100)) return { submitted: true }; // honeypot: bot silently drop
  publicRateLimit_('candidate', normPhone_(d.phone) || normEmail_(d.email), 5, 60);
  var c = cleanCandidate_(d);
  if (!c.name || !c.profile) throw new Error('Name and profile are required.');
  var phone = normPhone_(d.phone);
  if (!phone) throw new Error('Please enter a valid 10-digit Indian mobile number.');
  var email = normEmail_(c.email);
  if (!isEmail_(email))
    throw new Error('Please enter a valid email. We send a verification code to your email to complete registration.');
  var consentVal = String(d.consent != null ? d.consent : (d.extra_visibility != null ? d.extra_visibility : '')).trim().toLowerCase();
  if (['yes', 'true', '1'].indexOf(consentVal) < 0 && d.consent !== true)
    throw new Error('Please tick the consent box so we can share your profile with relevant employers.');
  /* Sirf wahi fields pending me rakho jo registration ko chahiye. */
  var pending = { name: c.name, phone: phone, email: email, location: c.location,
    profile: c.profile, experience: c.experience, currentSalary: c.currentSalary,
    expectedSalary: c.expectedSalary, resumeLink: c.resumeLink, notes: c.notes,
    source: c.source, consent: 'yes' };
  var code = String(100000 + (parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) % 900000));
  cleanupCandidateRegOtps_(email); // purana code + expired rows band
  var id = Utilities.getUuid();
  appendRow_('CandidateRegOtps', CANDIDATE_REG_OTP_FIELDS, { id: id,
    createdAt: new Date().toISOString(), email: email, phone: phone,
    codeHash: otpHash_(email, code), expiresAt: Date.now() + OTP_EXPIRY_MS,
    attempts: 0, dataJson: JSON.stringify(pending) });
  try {
    MailApp.sendEmail(email, 'HR World Prime — your registration verification code',
      'Hello ' + c.name + ',\n\n' +
      'Your HR World Prime registration verification code is: ' + code + '\n\n' +
      'Enter this code on the registration screen to complete your registration. ' +
      'It expires in 10 minutes and can be used once.\n' +
      'If you did not register with HR World Prime, ignore this email.\n\n' +
      'HR World Prime\nWhatsApp: 8700722831');
  } catch (e) {
    cleanupCandidateRegOtps_(email);
    throw new Error('We could not send the verification code to your email right now. Please try again in some time, or WhatsApp 8700722831.');
  }
  return { submitted: false, otpRequired: true, email: email,
    message: 'We sent a 6-digit verification code to ' + email +
      '. Enter the code to complete your registration.' };
}
function verifyCandidateRegistrationOtp_(req) {
  var email = normEmail_(req && req.email);
  var code = String((req && req.code) != null ? req.code : '').trim();
  if (!isEmail_(email) || !/^\d{6}$/.test(code))
    throw new Error('Please enter the 6-digit code sent to your email.');
  publicRateLimit_('candregverify', email, 15, 200);
  var sh = sheet_('CandidateRegOtps');
  var rows = sh.getDataRange().getValues();
  var found = -1;
  for (var i = rows.length - 1; i >= 1; i--)
    if (normEmail_(rows[i][2]) === email) { found = i; break; }
  if (found < 0)
    throw new Error('No verification code is pending for this email. Please register again to get a new code.');
  if (Date.now() > Number(rows[found][5])) {
    sh.deleteRow(found + 1);
    throw new Error('This code has expired. Please register again to get a new code.');
  }
  if (Number(rows[found][6]) >= MAX_OTP_ATTEMPTS) {
    sh.deleteRow(found + 1);
    throw new Error('Too many wrong attempts. Please register again to get a new code.');
  }
  if (rows[found][4] !== otpHash_(email, code)) {
    sh.getRange(found + 1, 7).setValue(Number(rows[found][6]) + 1);
    throw new Error('Wrong code. Please check your email and try again.');
  }
  var pending;
  try { pending = JSON.parse(String(rows[found][7] || '{}')); }
  catch (e) { pending = null; }
  sh.deleteRow(found + 1); // single-use: verify hote hi pending band
  if (!pending || normEmail_(pending.email) !== email)
    throw new Error('Registration data not found. Please register again.');
  var result = completeCandidateRegistration_(pending);
  result.verified = true;
  /* Apply token sirf email-verify ke baad: nayi registration ya exact
     duplicate (wahi phone + wahi verified email) par. */
  if (result.submitted || result.exactDuplicate) {
    var candName = result.candidateName || pending.name;
    result.applyToken = issueJobApplyToken_(candName, email, normPhone_(pending.phone));
  }
  return result;
}

/* ---------------- Job Openings page: hidden apply route (security) ----------------
 * Company HR mail/phone/WhatsApp/source public page source me KABHI nahi
 * hota aur API response me bhi raw kabhi nahi jata (Nidhi, 2026-12-23).
 * Contacts CRM ClientJobOpenings tab me hain (pageJobId, applyMail,
 * applyPhone, applyWhatsApp columns) aur sirf backend ke andar use hote
 * hain. Registered candidate ko — submitCandidate ke baad mila short-lived
 * apply token (hash server par, 30 din sliding expiry) — sirf hidden
 * applyRoute milta hai: { route, actionUrl, hasRoute, label }.
 * Priority: valid applyMail -> backend auto-send direct company mail
 * (sent = route 'mail', actionUrl khaali); mail failed / mail nahi ->
 * WhatsApp actionUrl, phir call actionUrl, phir source site actionUrl,
 * warna route 'recorded'. contacts field compatibility ke liye hamesha
 * blank rehta hai. Apply record CRM Applications me save hota hai aur
 * owner ko email alert jata hai. */
var JOB_APPLY_SESSION_FIELDS = ['tokenHash','candidateEmail','candidatePhone','candidateName','createdAt','expiresAt'];
var JOB_APPLY_TOKEN_MS = 30 * 24 * 60 * 60 * 1000; // candidate apply session 30 din sliding
function issueJobApplyToken_(name, email, phone) {
  var token = Utilities.getUuid() + Utilities.getUuid();
  var now = Date.now();
  appendRow_('JobApplySessions', JOB_APPLY_SESSION_FIELDS, {
    tokenHash: hash_(token), candidateEmail: normEmail_(email),
    candidatePhone: normPhone_(phone), candidateName: clean_(name, 100),
    createdAt: new Date(now).toISOString(), expiresAt: now + JOB_APPLY_TOKEN_MS });
  return token;
}
function jobApplySession_(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  var th = hash_(token);
  var applySheet = sheet_('JobApplySessions');
  var rows = applySheet.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (rows[i][0] === th) {
      if (Date.now() > Number(rows[i][5])) return null; // expired
      if (Number(rows[i][5]) - Date.now() < JOB_APPLY_TOKEN_MS / 2) {
        try { applySheet.getRange(i + 1, 6).setValue(Date.now() + JOB_APPLY_TOKEN_MS); } catch (e) {}
      }
      return { email: normEmail_(rows[i][1]), phone: normPhone_(rows[i][2]),
               name: clean_(rows[i][3], 100) };
    }
  }
  return null;
}
function requireJobApplySession_(req) {
  var s = jobApplySession_(req && req.applyToken);
  if (!s) throw new Error('Please register free first to view the apply options given by the company.');
  CURRENT_ROLE_ = 'candidate';
  return s;
}
/* ClientJobOpenings header-based read: columns aage badhe to bhi safe.
   Ye tab sheet_() map me nahi hai, isliye ensureSheet_ ise chhoota nahi. */
function clientJobOpeningRow_(pageJobId) {
  var id = clean_(pageJobId, 40);
  if (!/^HWP-[A-Z0-9]{6}(-\d+)?$/.test(id)) throw new Error('Job not found.');
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ClientJobOpenings');
  if (!sh) throw new Error('Job not found.');
  var rows = sh.getDataRange().getValues();
  var head = rows[0].map(function (h) { return String(h).trim(); });
  var idx = {};
  head.forEach(function (h, j) { idx[h] = j; });
  if (idx.pageJobId === undefined) throw new Error('Job not found.');
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idx.pageJobId] || '').trim() === id) {
      var obj = {};
      head.forEach(function (h, j) { obj[h] = rows[i][j]; });
      return obj;
    }
  }
  throw new Error('Job not found.');
}
/* Q16 (2026-12-21): Inactive/Closed/Removed ke saath Filled/Expired bhi
   live NAHI hai — apply, contacts, package aur matching sab band.
   Record delete nahi hota, historical CRM me rehta hai. */
function jobOpeningIsLive_(row) {
  var review = clean_(row.reviewStatus, 80).toLowerCase();
  var status = clean_(row.status, 120).toLowerCase();
  var dead = ['inactive', 'closed', 'removed', 'filled', 'expired', 'paused'];
  for (var i = 0; i < dead.length; i++)
    if (review.indexOf(dead[i]) >= 0 || status.indexOf(dead[i]) >= 0) return false;
  return true;
}
function statedContact_(v) {
  var t = clean_(v, 120);
  return (!t || /^not stated$/i.test(t) || /^not publicly found$/i.test(t)) ? '' : t;
}

/* ---------------- Candidate plan (Nidhi, 2026-12-21) ----------------
 * Registration ke baad pehli 18 job apply FREE (Nidhi, 2026-12-22; pehle 10 thi). Uske baad Rs 99/month
 * service charges (paid month me unlimited apply). Bina pay kiye bhi
 * har calendar month (Asia/Kolkata) 1 job apply free.
 * Count backend CRM Applications se banta hai (distinct job per
 * candidate) — browser/device badalne se count nahi badalta, duplicate
 * apply count nahi khata. Payment UPI + UTR + WhatsApp screenshot,
 * owner verification ke baad hi plan active (manual verify). */
var CANDIDATE_SERVICE_PLAN_FIELDS = ['id','createdAt','candidateEmail','candidatePhone','paymentId','amount','status','startsAt','endsAt','updatedAt'];
var CANDIDATE_FREE_APPLIES = 18;
var CANDIDATE_SERVICE_AMOUNT = 99;
var CANDIDATE_PRO_PLAN_FIELDS = ['id','createdAt','candidateEmail','candidatePhone','paymentId','amount','status','startsAt','endsAt','updatedAt'];
var CANDIDATE_PRO_MESSAGE_FIELDS = ['id','createdAt','candidateEmail','candidatePhone','candidateName','message','status','updatedAt'];
var CANDIDATE_PRO_AMOUNT = 399;
var CANDIDATE_PRO_DAYS = 90;
/* All Features plan (Nidhi, 2026-12-21, launching pricing): Rs999/12 months
   = unlimited apply + Pro badge/boost/recommendations/recruiter message +
   ATS/benefits, sab unlock. Product string 'Candidate Pro' se hi shuru
   hoti hai taaki owner verify route + pending list dono me aaye. */
var CANDIDATE_ALL_AMOUNT = 999;
var CANDIDATE_ALL_DAYS = 365;
function candidateProPlanSpec_(planKey) {
  return clean_(planKey, 20) === 'all999'
    ? { key: 'all999', amount: CANDIDATE_ALL_AMOUNT, days: CANDIDATE_ALL_DAYS }
    : { key: 'pro399', amount: CANDIDATE_PRO_AMOUNT, days: CANDIDATE_PRO_DAYS };
}

/* Candidate plan receipt (23 Dec 2026): owner UTR verify kare to candidate
   ko receipt mile — number HWP/<FY>/R-<seq>, plan, amount, date, candidate
   name, UTR ke sirf last 4 digits (poora UTR receipt/email/screen par
   NAHI). Receipt PortalPayments ke existing invoiceNo/invoiceDate fields
   me save hota hai (naya column/tab nahi, data safe). Idempotent: ek
   payment = ek hi receipt number; dobara verify / purana Successful
   payment candidate tab khulne par backfill — duplicate kabhi nahi.
   Accounts me income row bhi receipt number se ek hi baar banti hai. */
function candidateReceiptPlanLabel_(payment) {
  var product = clean_(payment.product, 160), amount = Number(payment.amount) || 0;
  if (product.indexOf('Candidate Pro') === 0)
    return amount === CANDIDATE_ALL_AMOUNT
      ? 'All Features Unlock Unlimited (12 months)'
      : 'HWP AI Pro (90 days)';
  return 'Unlimited Job Applies Service Plan (1 month)';
}
function utrLastDigits_(ref) {
  var v = clean_(ref, 120).replace(/[^A-Za-z0-9]/g, '');
  return v.length > 4 ? '\u2022\u2022\u2022\u2022' + v.slice(-4) : '\u2022\u2022\u2022\u2022';
}
function candidateNameForReceipt_(email, payment) {
  try {
    var cand = readAll_('Candidates', CANDIDATE_FIELDS).filter(function (c) {
      return normEmail_(c.email) === email;
    })[0];
    if (cand && clean_(cand.name, 100)) return clean_(cand.name, 100);
  } catch (e) {}
  var m = clean_(payment && payment.proofNote, 300).match(/Candidate:\s*([^()]+)/);
  return m ? clean_(m[1], 100) : 'Candidate';
}
function freshReadAll_(sheetName, fields) {
  /* readAll_ cache same-request writes nahi dekhta — receipt seq/duplicate
     check hamesha sheet se fresh padhega, warna do backfill ek hi number
     le sakte hain. */
  delete READ_ALL_CACHE_[sheetName + '|' + fields.length];
  return readAll_(sheetName, fields);
}
function nextCandidateReceiptNo_(dateStr) {
  var y = Number(dateStr.slice(0, 4)), mo = Number(dateStr.slice(5, 7));
  var fy = mo >= 4 ? y : y - 1, max = 0;
  freshReadAll_('PortalPayments', PORTAL_PAYMENT_FIELDS)
    .concat(freshReadAll_('Accounts', ACCOUNT_FIELDS)).forEach(function (r) {
      var match = String(r.invoiceNo || r.reference || '')
        .match(/HWP\/\d{4}-\d{2}\/R-(\d+)/i);
      if (match) max = Math.max(max, parseInt(match[1], 10));
    });
  var n = String(max + 1); while (n.length < 4) n = '0' + n;
  return 'HWP/' + fy + '-' + String(fy + 1).slice(2) + '/R-' + n;
}
function ensureCandidateReceipt_(payment, paymentRef) {
  var email = normEmail_(payment.clientEmail);
  /* Stale payment object par bharosa NAHI: sheet row fresh padho — isi
     request me backfill pehle receipt bana chuka ho to wahi number milega,
     doosra number burn/overwrite nahi hoga. */
  var freshRow = freshReadAll_('PortalPayments', PORTAL_PAYMENT_FIELDS)
    .filter(function (x) { return clean_(x.id, 80) === clean_(payment.id, 80); })[0];
  if (freshRow) {
    if (clean_(freshRow.invoiceNo, 60)) payment.invoiceNo = freshRow.invoiceNo;
    if (clean_(freshRow.invoiceDate, 20)) payment.invoiceDate = freshRow.invoiceDate;
  }
  var existing = clean_(payment.invoiceNo, 60);
  var date = clean_(payment.invoiceDate, 20) || paymentInvoiceDate_();
  var receiptNo = /^HWP\/\d{4}-\d{2}\/R-\d+$/i.test(existing)
    ? existing : nextCandidateReceiptNo_(date);
  if (receiptNo !== existing || !clean_(payment.invoiceDate, 20)) {
    var sh = sheet_('PortalPayments'), rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) if (rows[i][0] === payment.id) {
      sh.getRange(i + 1, PORTAL_PAYMENT_FIELDS.indexOf('invoiceNo') + 1).setValue(receiptNo);
      sh.getRange(i + 1, PORTAL_PAYMENT_FIELDS.indexOf('invoiceDate') + 1).setValue(date);
      if (!clean_(rows[i][PORTAL_PAYMENT_FIELDS.indexOf('confirmationStatus')], 80))
        sh.getRange(i + 1, PORTAL_PAYMENT_FIELDS.indexOf('confirmationStatus') + 1)
          .setValue('Receipt Issued');
      break;
    }
    payment.invoiceNo = receiptNo; payment.invoiceDate = date;
  }
  var name = candidateNameForReceipt_(email, payment);
  var plan = candidateReceiptPlanLabel_(payment);
  var amount = Number(payment.amount) || 0;
  var utrLast = utrLastDigits_(paymentRef || payment.gatewayRef || payment.utr);
  try {
    var accountExists = freshReadAll_('Accounts', ACCOUNT_FIELDS).some(function (a) {
      return clean_(a.reference, 80) === receiptNo;
    });
    if (!accountExists) appendRow_('Accounts', ACCOUNT_FIELDS, {
      id: Utilities.getUuid(), createdAt: new Date().toISOString(), date: date,
      type: 'Income', category: 'Other Income', party: name, amount: amount,
      paymentMode: 'UPI', reference: receiptNo,
      notes: 'Candidate plan receipt ' + receiptNo + ' | ' + plan +
        ' | Candidate: ' + name + ' | ' + email + ' | UTR ' + utrLast +
        ' | Payment ID: ' + payment.id,
      updatedAt: new Date().toISOString() });
  } catch (e) {}
  return { receiptNo: receiptNo, receiptDate: date, plan: plan, amount: amount,
    candidateName: name, utrLast: utrLast, status: 'Received & Verified' };
}
function candidateReceipts_(email) {
  if (!email) return [];
  var endsByPayment = {};
  try {
    freshReadAll_('CandidateServicePlans', CANDIDATE_SERVICE_PLAN_FIELDS)
      .concat(freshReadAll_('CandidateProPlans', CANDIDATE_PRO_PLAN_FIELDS))
      .forEach(function (x) {
        if (normEmail_(x.candidateEmail) !== email) return;
        var pid = clean_(x.paymentId, 80), en = Date.parse(x.endsAt) || 0;
        if (pid && en > (endsByPayment[pid] || 0)) endsByPayment[pid] = en;
      });
  } catch (e) {}
  return freshReadAll_('PortalPayments', PORTAL_PAYMENT_FIELDS)
    .filter(function (x) {
      var product = clean_(x.product, 80);
      return normEmail_(x.clientEmail) === email &&
        clean_(x.status, 30) === 'Successful' &&
        (product.indexOf('Candidate Service') === 0 ||
         product.indexOf('Candidate Pro') === 0);
    })
    .map(function (x) {
      /* Purana verified payment (receipt feature se pehle ka) bhi yahi
         backfill ho jata hai — ensure idempotent hai, duplicate nahi. */
      var r = ensureCandidateReceipt_(x, '');
      r.validTill = endsByPayment[clean_(x.id, 80)]
        ? new Date(endsByPayment[clean_(x.id, 80)]).toISOString() : '';
      return r;
    })
    .sort(function (a, b) { return String(b.receiptDate).localeCompare(String(a.receiptDate)); });
}
function getCandidateReceipts_(req) {
  var s = jobApplySession_(req && req.applyToken);
  if (s) return { receipts: candidateReceipts_(s.email) };
  return withAuth_(req, ['candidate'], function (sess) {
    return { receipts: candidateReceipts_(normEmail_(sess.email)) };
  });
}
var PRO_EMAIL_CACHE_ = null;
function candidateMonthKey_(ms) {
  return Utilities.formatDate(new Date(ms), 'Asia/Kolkata', 'yyyy-MM');
}
function candidateAppliedJobs_(email) {
  var seen = {}, out = [];
  readAll_('Applications', APPLICATION_FIELDS).forEach(function (a) {
    var id = clean_(a.jobId, 40);
    if (!/^HWP-[A-Z0-9]{6}(-\d+)?$/.test(id)) return;
    if (normEmail_(a.candidateEmail) !== email) return;
    if (clean_(a.status, 30) === 'Withdrawn') return;
    if (seen[id]) return;
    seen[id] = true;
    out.push({ jobId: id, at: Date.parse(a.createdAt) || 0 });
  });
  out.sort(function (x, y) { return x.at - y.at; });
  return out;
}
function candidatePaidPeriods_(email) {
  return readAll_('CandidateServicePlans', CANDIDATE_SERVICE_PLAN_FIELDS)
    .filter(function (x) {
      return normEmail_(x.candidateEmail) === email &&
        clean_(x.status, 30) === 'Active';
    })
    .map(function (x) {
      return { startsAt: Date.parse(x.startsAt) || 0,
               endsAt: Date.parse(x.endsAt) || 0 };
    })
    .filter(function (x) { return x.endsAt > x.startsAt; });
}
function candidatePlanState_(email) {
  var now = Date.now();
  var applied = candidateAppliedJobs_(email);
  var periods = candidatePaidPeriods_(email);
  var paidNow = periods.some(function (x) {
    return now >= x.startsAt && now < x.endsAt;
  });
  var paidTill = 0;
  periods.forEach(function (x) {
    if (now >= x.startsAt && now < x.endsAt && x.endsAt > paidTill) paidTill = x.endsAt;
  });
  /* Chronological bucketing: pehle 18 intro-free; uske baad paid period
     wala apply paid; baaki har month ka pehla apply monthly-free. */
  var monthlyUsed = {};
  applied.forEach(function (a, i) {
    if (i < CANDIDATE_FREE_APPLIES) return;
    var inPaid = periods.some(function (x) {
      return a.at >= x.startsAt && a.at < x.endsAt;
    });
    if (!inPaid) monthlyUsed[candidateMonthKey_(a.at)] = true;
  });
  var freeUsed = Math.min(applied.length, CANDIDATE_FREE_APPLIES);
  var monthlyFreeAvailable = !monthlyUsed[candidateMonthKey_(now)];
  var pendingPayment = readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).some(function (x) {
    return normEmail_(x.clientEmail) === email &&
      clean_(x.product, 80).indexOf('Candidate Service') === 0 &&
      clean_(x.status, 30) === 'Pending' && clean_(x.utr, 40);
  });
  return {
    appliedCount: applied.length,
    freeTotal: CANDIDATE_FREE_APPLIES,
    freeLeft: CANDIDATE_FREE_APPLIES - freeUsed,
    monthlyFreeAvailable: monthlyFreeAvailable,
    paidActive: paidNow,
    paidTill: paidTill ? new Date(paidTill).toISOString() : '',
    amount: CANDIDATE_SERVICE_AMOUNT,
    paymentPendingVerification: pendingPayment,
    receipts: candidateReceipts_(email),
    pro: candidateProState_(email),
    canApply: paidNow || freeUsed < CANDIDATE_FREE_APPLIES || monthlyFreeAvailable
  };
}
function getCandidatePlan_(req) {
  var s = requireJobApplySession_(req);
  return { plan: candidatePlanState_(s.email) };
}
function candidatePlanGate_(s, jobId) {
  /* Pehle se applied job dobara kholna hamesha allowed (count nahi khata). */
  var already = candidateAppliedJobs_(s.email).some(function (a) {
    return a.jobId === jobId;
  });
  if (already) return { allowed: true, alreadyApplied: true,
                        plan: candidatePlanState_(s.email) };
  var plan = candidatePlanState_(s.email);
  return { allowed: plan.canApply, alreadyApplied: false, plan: plan };
}
function requestCandidateServicePlan_(req) {
  var s = requireJobApplySession_(req);
  publicRateLimit_('candplan', s.email || s.phone, 10, 100);
  var plan = candidatePlanState_(s.email);
  if (plan.paidActive)
    return { alreadyActive: true, plan: plan,
      message: 'Your service plan is already active till ' +
        Utilities.formatDate(new Date(plan.paidTill), 'Asia/Kolkata', 'dd MMM yyyy') + '.' };
  var now = new Date().toISOString(), id = Utilities.getUuid();
  appendRow_('PortalPayments', PORTAL_PAYMENT_FIELDS, { id: id, createdAt: now,
    clientEmail: s.email, candidateId: '',
    product: 'Candidate Service Charges Rs99/month - unlimited job applies',
    amount: CANDIDATE_SERVICE_AMOUNT, status: 'Pending',
    gateway: 'UPI (' + UPI_ID + ') - manual verify', gatewayRef: '',
    updatedAt: now, tokens: 0, utr: '', proofNote: 'Candidate: ' + s.name +
      ' (' + s.phone + ')' });
  try {
    MailApp.sendEmail(NOTIFY_EMAIL,
      'Candidate service plan payment started: ' + s.name,
      'A candidate started the Rs99/month service charges payment.\n\n' +
      'Candidate: ' + s.name + '\nPhone: ' + s.phone + '\nEmail: ' + s.email +
      '\nPayment ID: ' + id + '\n\nPlan activates only after you verify the UTR in AI Hub owner payments.');
  } catch (e) {}
  return { paymentId: id, amount: CANDIDATE_SERVICE_AMOUNT, upiId: UPI_ID,
    upiLink: upiLink_(CANDIDATE_SERVICE_AMOUNT, 'HWP99-' + id.slice(0, 8)),
    plan: plan,
    message: 'Pay Rs99 service charges via UPI to ' + UPI_ID +
      ', then submit your UTR and send the payment screenshot on WhatsApp 8700722831. ' +
      'Unlimited applies activate only after HR World Prime verifies the payment.' };
}
function submitCandidateServicePaymentProof_(req) {
  var s = requireJobApplySession_(req);
  var id = clean_(req.id, 80);
  var utr = clean_(req.utr, 40).replace(/[^A-Za-z0-9]/g, '');
  if (utr.length < 6) throw new Error('Please enter a valid UTR / transaction reference.');
  var sh = sheet_('PortalPayments'), rows = sh.getDataRange().getValues(), found = -1;
  for (var i = 1; i < rows.length; i++) {
    var rowUtr = clean_(rows[i][PORTAL_PAYMENT_FIELDS.indexOf('utr')], 40);
    if (rowUtr && rowUtr === utr && rows[i][0] !== id)
      throw new Error('This UTR is already submitted for another payment.');
    if (rows[i][0] === id) found = i;
  }
  if (utrUsedElsewhere_(utr, 'PortalPayments', id))
    throw new Error('This UTR is already submitted for another payment.');
  if (found < 0) throw new Error('Payment request not found.');
  if (normEmail_(rows[found][PORTAL_PAYMENT_FIELDS.indexOf('clientEmail')]) !== s.email)
    throw new Error('This payment request does not belong to your account.');
  if (clean_(rows[found][PORTAL_PAYMENT_FIELDS.indexOf('product')], 80)
        .indexOf('Candidate Service') !== 0)
    throw new Error('This is not a candidate service payment.');
  if (clean_(rows[found][PORTAL_PAYMENT_FIELDS.indexOf('status')], 30) === 'Successful')
    return { submitted: true, already: true, plan: candidatePlanState_(s.email),
      message: 'Payment already verified. Your plan is active.' };
  var now = new Date().toISOString();
  sh.getRange(found + 1, PORTAL_PAYMENT_FIELDS.indexOf('utr') + 1).setValue(utr);
  sh.getRange(found + 1, PORTAL_PAYMENT_FIELDS.indexOf('gatewayRef') + 1).setValue(utr);
  sh.getRange(found + 1, PORTAL_PAYMENT_FIELDS.indexOf('proofNote') + 1)
    .setValue('UTR submitted; screenshot via WhatsApp 8700722831. Candidate: ' +
      s.name + ' (' + s.phone + ')');
  sh.getRange(found + 1, PORTAL_PAYMENT_FIELDS.indexOf('updatedAt') + 1).setValue(now);
  try {
    MailApp.sendEmail(NOTIFY_EMAIL,
      'Candidate Rs99 payment UTR submitted: ' + s.name,
      'Candidate submitted UTR for Rs99/month service charges.\n\n' +
      'Candidate: ' + s.name + '\nPhone: ' + s.phone + '\nEmail: ' + s.email +
      '\nAmount: Rs' + CANDIDATE_SERVICE_AMOUNT + '\nUTR: ' + utr + '\nPayment ID: ' + id +
      '\nDate & time: ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a') + ' IST' +
      '\n\nVerify in AI Hub owner payments to activate unlimited applies for one month.');
  } catch (e) {}
  return { submitted: true, status: 'Pending', plan: candidatePlanState_(s.email),
    message: 'UTR submitted. Please also send the payment screenshot on WhatsApp 8700722831. ' +
      'Unlimited applies activate after HR World Prime verifies the payment.' };
}
function verifyCandidateServicePayment_(payment, paymentRef) {
  var email = normEmail_(payment.clientEmail);
  var existing = readAll_('CandidateServicePlans', CANDIDATE_SERVICE_PLAN_FIELDS)
    .filter(function (x) { return clean_(x.paymentId, 80) === clean_(payment.id, 80); })[0];
  var now = Date.now();
  var startsAt, endsAt;
  if (existing) {
    startsAt = Date.parse(existing.startsAt) || now;
    endsAt = Date.parse(existing.endsAt) || now;
  } else {
    /* Active plan ke upar renew ho to month aage se jude, din waste nahi. */
    var state = candidatePlanState_(email);
    startsAt = state.paidActive && state.paidTill ? Date.parse(state.paidTill) : now;
    var end = new Date(startsAt);
    end.setMonth(end.getMonth() + 1);
    endsAt = end.getTime();
    var phone = '';
    try {
      var cand = readAll_('Candidates', CANDIDATE_FIELDS).filter(function (c) {
        return normEmail_(c.email) === email;
      })[0];
      if (cand) phone = normPhone_(cand.phone);
    } catch (e0) {}
    appendRow_('CandidateServicePlans', CANDIDATE_SERVICE_PLAN_FIELDS, {
      id: Utilities.getUuid(), createdAt: new Date(now).toISOString(),
      candidateEmail: email, candidatePhone: phone, paymentId: payment.id,
      amount: CANDIDATE_SERVICE_AMOUNT, status: 'Active',
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      updatedAt: new Date(now).toISOString() });
  }
  try { creditInternalWalletFromClientPayment_(payment); } catch (e) {}
  var receipt = ensureCandidateReceipt_(payment, paymentRef);
  try {
    MailApp.sendEmail(email, 'HR World Prime — your service plan is active',
      'Hello ' + receipt.candidateName + ',\n\nYour Rs99 service charges payment is verified.\n\n' +
      'Receipt No.: ' + receipt.receiptNo + '\nReceipt Date: ' + receipt.receiptDate +
      '\nPlan: ' + receipt.plan + '\nAmount Paid: Rs' + receipt.amount +
      '\nUTR: ' + receipt.utrLast + '\n\n' +
      'Unlimited job applies are active till ' +
      Utilities.formatDate(new Date(endsAt), 'Asia/Kolkata', 'dd MMM yyyy') + '.\n\n' +
      'Apply from HWP AI HUB Job Openings.\n\nHR World Prime\nWhatsApp: 8700722831');
  } catch (e2) {}
  return { verified: true, candidateService: true, receipt: receipt,
    plan: candidatePlanState_(email),
    message: 'Candidate service plan verified. Receipt ' + receipt.receiptNo +
      ' issued. Unlimited applies active till ' +
      Utilities.formatDate(new Date(endsAt), 'Asia/Kolkata', 'dd MMM yyyy') + '.' };
}


/* Candidate Pro (Nidhi, 2026-12-21): Rs399/90 days HWP Pro, aur
   Rs999/365 days All Features (unlimited apply + Pro + ATS/benefits).
   Features: priority badge, profile boost (recruiter candidate search me
   upar), personalised job recommendations, recruiter direct message.
   UPI ID frontend source me nahi hai — Pay click par backend deta hai.
   Payment owner UTR verification ke baad hi active hota hai. */
function candidateProState_(email) {
  var now = Date.now(), activeTill = 0, activeAmount = 0;
  try {
    readAll_('CandidateProPlans', CANDIDATE_PRO_PLAN_FIELDS).forEach(function (x) {
      if (normEmail_(x.candidateEmail) !== email) return;
      if (clean_(x.status, 30) !== 'Active') return;
      var st = Date.parse(x.startsAt) || 0, en = Date.parse(x.endsAt) || 0;
      if (now >= st && now < en && en > activeTill) {
        activeTill = en;
        activeAmount = Number(x.amount) || CANDIDATE_PRO_AMOUNT;
      }
    });
  } catch (e) {}
  var pending = false;
  try {
    pending = readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).some(function (x) {
      return normEmail_(x.clientEmail) === email &&
        clean_(x.product, 80).indexOf('Candidate Pro') === 0 &&
        clean_(x.status, 30) === 'Pending' && clean_(x.utr, 40);
    });
  } catch (e2) {}
  return { active: !!activeTill,
    activeTill: activeTill ? new Date(activeTill).toISOString() : '',
    amount: CANDIDATE_PRO_AMOUNT, days: CANDIDATE_PRO_DAYS,
    allAmount: CANDIDATE_ALL_AMOUNT, allDays: CANDIDATE_ALL_DAYS,
    activeAmount: activeTill ? activeAmount : 0,
    activeDays: activeTill
      ? (activeAmount === CANDIDATE_ALL_AMOUNT ? CANDIDATE_ALL_DAYS : CANDIDATE_PRO_DAYS) : 0,
    allFeatures: !!activeTill && activeAmount === CANDIDATE_ALL_AMOUNT,
    paymentPendingVerification: pending };
}
function activeProEmails_() {
  if (PRO_EMAIL_CACHE_) return PRO_EMAIL_CACHE_;
  var now = Date.now(), set = {};
  try {
    readAll_('CandidateProPlans', CANDIDATE_PRO_PLAN_FIELDS).forEach(function (x) {
      if (clean_(x.status, 30) !== 'Active') return;
      var st = Date.parse(x.startsAt) || 0, en = Date.parse(x.endsAt) || 0;
      if (now >= st && now < en) set[normEmail_(x.candidateEmail)] = true;
    });
  } catch (e) {}
  PRO_EMAIL_CACHE_ = set;
  return set;
}
function requestCandidateProPlan_(req) {
  var s = requireJobApplySession_(req);
  publicRateLimit_('candpro', s.email || s.phone, 10, 100);
  /* req.plan: 'pro399' (default, purana behaviour) ya 'all999'
     (Rs999/365 days, all features unlock unlimited). */
  var spec = candidateProPlanSpec_(req.plan);
  var isAll = spec.key === 'all999';
  var pro = candidateProState_(s.email);
  /* Active 999 sab cover karta hai; active 399 par 999 upgrade allowed hai. */
  if (pro.active && (!isAll || pro.allFeatures))
    return { alreadyActive: true, pro: pro, plan: candidatePlanState_(s.email),
      message: 'Your ' + (pro.allFeatures ? 'All Features plan' : 'HWP Pro') +
        ' is already active till ' +
        Utilities.formatDate(new Date(pro.activeTill), 'Asia/Kolkata', 'dd MMM yyyy') + '.' };
  var now = new Date().toISOString(), id = Utilities.getUuid();
  appendRow_('PortalPayments', PORTAL_PAYMENT_FIELDS, { id: id, createdAt: now,
    clientEmail: s.email, candidateId: '',
    product: isAll
      ? 'Candidate Pro Rs999/365 days - all features unlock unlimited'
      : 'Candidate Pro Rs399/90 days - priority badge, profile boost, recommendations, recruiter message',
    amount: spec.amount, status: 'Pending',
    gateway: 'UPI (' + UPI_ID + ') - manual verify', gatewayRef: '',
    updatedAt: now, tokens: 0, utr: '', proofNote: 'Candidate: ' + s.name +
      ' (' + s.phone + ')' });
  try {
    MailApp.sendEmail(NOTIFY_EMAIL,
      'Candidate Pro payment started: ' + s.name,
      'A candidate started the Rs' + spec.amount + ' ' +
      (isAll ? 'All Features (365 days)' : 'HWP Pro (90 days)') + ' payment.\n\n' +
      'Candidate: ' + s.name + '\nPhone: ' + s.phone + '\nEmail: ' + s.email +
      '\nPayment ID: ' + id + '\n\nPlan activates only after you verify the UTR in AI Hub owner payments.');
  } catch (e) {}
  return { paymentId: id, amount: spec.amount, days: spec.days, planKey: spec.key,
    upiId: UPI_ID,
    upiLink: upiLink_(spec.amount, (isAll ? 'HWPALL999-' : 'HWPPRO399-') + id.slice(0, 8)),
    pro: pro,
    message: 'Pay Rs' + spec.amount + ' for ' +
      (isAll ? 'All Features unlock unlimited (12 months)' : 'HWP Pro (90 days)') +
      ' via UPI to ' + UPI_ID +
      ', then submit your UTR and send the payment screenshot on WhatsApp 8700722831. ' +
      'Plan activates only after HR World Prime verifies the payment.' };
}
function submitCandidateProPaymentProof_(req) {
  var s = requireJobApplySession_(req);
  var id = clean_(req.id, 80);
  var utr = clean_(req.utr, 40).replace(/[^A-Za-z0-9]/g, '');
  if (utr.length < 6) throw new Error('Please enter a valid UTR / transaction reference.');
  var sh = sheet_('PortalPayments'), rows = sh.getDataRange().getValues(), found = -1;
  for (var i = 1; i < rows.length; i++) {
    var rowUtr = clean_(rows[i][PORTAL_PAYMENT_FIELDS.indexOf('utr')], 40);
    if (rowUtr && rowUtr === utr && rows[i][0] !== id)
      throw new Error('This UTR is already submitted for another payment.');
    if (rows[i][0] === id) found = i;
  }
  if (utrUsedElsewhere_(utr, 'PortalPayments', id))
    throw new Error('This UTR is already submitted for another payment.');
  if (found < 0) throw new Error('Payment request not found.');
  if (normEmail_(rows[found][PORTAL_PAYMENT_FIELDS.indexOf('clientEmail')]) !== s.email)
    throw new Error('This payment request does not belong to your account.');
  if (clean_(rows[found][PORTAL_PAYMENT_FIELDS.indexOf('product')], 80)
        .indexOf('Candidate Pro') !== 0)
    throw new Error('This is not a candidate Pro payment.');
  if (clean_(rows[found][PORTAL_PAYMENT_FIELDS.indexOf('status')], 30) === 'Successful')
    return { submitted: true, already: true, plan: candidatePlanState_(s.email),
      message: 'Payment already verified. Your HWP Pro is active.' };
  var now = new Date().toISOString();
  sh.getRange(found + 1, PORTAL_PAYMENT_FIELDS.indexOf('utr') + 1).setValue(utr);
  sh.getRange(found + 1, PORTAL_PAYMENT_FIELDS.indexOf('gatewayRef') + 1).setValue(utr);
  sh.getRange(found + 1, PORTAL_PAYMENT_FIELDS.indexOf('proofNote') + 1)
    .setValue('UTR submitted; screenshot via WhatsApp 8700722831. Candidate: ' +
      s.name + ' (' + s.phone + ')');
  sh.getRange(found + 1, PORTAL_PAYMENT_FIELDS.indexOf('updatedAt') + 1).setValue(now);
  var payAmount = Number(rows[found][PORTAL_PAYMENT_FIELDS.indexOf('amount')]) || CANDIDATE_PRO_AMOUNT;
  var isAllPay = payAmount === CANDIDATE_ALL_AMOUNT;
  try {
    MailApp.sendEmail(NOTIFY_EMAIL,
      'Candidate Pro Rs' + payAmount + ' payment UTR submitted: ' + s.name,
      'Candidate submitted UTR for ' +
      (isAllPay ? 'All Features Rs999 (365 days)' : 'HWP Pro Rs399 (90 days)') + '.\n\n' +
      'Candidate: ' + s.name + '\nPhone: ' + s.phone + '\nEmail: ' + s.email +
      '\nAmount: Rs' + payAmount + '\nUTR: ' + utr + '\nPayment ID: ' + id +
      '\n\nVerify in AI Hub owner payments to activate ' +
      (isAllPay ? 'all features unlock unlimited (unlimited apply, priority badge, profile boost, recommendations, recruiter direct message and ATS benefits).'
                : 'priority badge, profile boost, recommendations and recruiter direct message.'));
  } catch (e) {}
  return { submitted: true, status: 'Pending', plan: candidatePlanState_(s.email),
    message: 'UTR submitted. Please also send the payment screenshot on WhatsApp 8700722831. ' +
      'Your plan activates after HR World Prime verifies the payment.' };
}
function verifyCandidateProPayment_(payment, paymentRef) {
  var email = normEmail_(payment.clientEmail);
  /* Amount hi plan batata hai: 999 = All Features 365 days, warna 399/90. */
  var amount = Number(payment.amount) === CANDIDATE_ALL_AMOUNT
    ? CANDIDATE_ALL_AMOUNT : CANDIDATE_PRO_AMOUNT;
  var days = amount === CANDIDATE_ALL_AMOUNT ? CANDIDATE_ALL_DAYS : CANDIDATE_PRO_DAYS;
  var isAll = amount === CANDIDATE_ALL_AMOUNT;
  var existing = readAll_('CandidateProPlans', CANDIDATE_PRO_PLAN_FIELDS)
    .filter(function (x) { return clean_(x.paymentId, 80) === clean_(payment.id, 80); })[0];
  var now = Date.now(), startsAt, endsAt, phone = '';
  try {
    var cand = readAll_('Candidates', CANDIDATE_FIELDS).filter(function (c) {
      return normEmail_(c.email) === email;
    })[0];
    if (cand) phone = normPhone_(cand.phone);
  } catch (e0) {}
  if (existing) {
    startsAt = Date.parse(existing.startsAt) || now;
    endsAt = Date.parse(existing.endsAt) || now;
  } else {
    var state = candidateProState_(email);
    /* Renewal activeTill ke baad se judta hai (din waste nahi). Sirf
       399 -> 999 upgrade turant shuru hota hai, warna unlimited apply
       purane plan ke khatm hone tak ruk jata. */
    startsAt = state.active && state.activeTill &&
      !(isAll && !state.allFeatures) ? Date.parse(state.activeTill) : now;
    endsAt = startsAt + days * 24 * 60 * 60 * 1000;
    appendRow_('CandidateProPlans', CANDIDATE_PRO_PLAN_FIELDS, {
      id: Utilities.getUuid(), createdAt: new Date(now).toISOString(),
      candidateEmail: email, candidatePhone: phone, paymentId: payment.id,
      amount: amount, status: 'Active',
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      updatedAt: new Date(now).toISOString() });
    PRO_EMAIL_CACHE_ = null;
  }
  /* 999 = unlimited apply + ATS/benefits bhi: wahi period ka
     CandidateServicePlans Active row, paymentId se dedupe, taaki
     candidatePlanState paidActive true ho (benefits isi par khulte hain). */
  if (isAll) {
    var svcExists = readAll_('CandidateServicePlans', CANDIDATE_SERVICE_PLAN_FIELDS)
      .some(function (x) { return clean_(x.paymentId, 80) === clean_(payment.id, 80); });
    if (!svcExists)
      appendRow_('CandidateServicePlans', CANDIDATE_SERVICE_PLAN_FIELDS, {
        id: Utilities.getUuid(), createdAt: new Date(now).toISOString(),
        candidateEmail: email, candidatePhone: phone, paymentId: payment.id,
        amount: CANDIDATE_ALL_AMOUNT, status: 'Active',
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        updatedAt: new Date(now).toISOString() });
  }
  try { creditInternalWalletFromClientPayment_(payment); } catch (e) {}
  var receipt = ensureCandidateReceipt_(payment, paymentRef);
  var tillText = Utilities.formatDate(new Date(endsAt), 'Asia/Kolkata', 'dd MMM yyyy');
  try {
    MailApp.sendEmail(email,
      'HR World Prime — Payment done, Congratulations! Your ' +
        (isAll ? 'All Features' : 'HWP AI Pro') + ' plan is unlocked',
      'Hello ' + receipt.candidateName + ',\n\nPayment done, Congratulations! Your ' +
      (isAll ? 'AI Pro / All Features' : 'HWP AI Pro') +
      ' plan is unlocked till ' + tillText + '.\n\n' +
      'Your Rs' + amount + ' payment is verified for ' + days + ' days.\n\n' +
      'Receipt No.: ' + receipt.receiptNo + '\nReceipt Date: ' + receipt.receiptDate +
      '\nPlan: ' + receipt.plan + '\nAmount Paid: Rs' + receipt.amount +
      '\nUTR: ' + receipt.utrLast + '\n\n' +
      (isAll
        ? 'All features are unlocked unlimited: unlimited job applies, priority badge, profile boost, job recommendations, recruiter direct message, ATS resume formats, interview tips and guidelines.\n'
        : 'Priority badge, profile boost, job recommendations and recruiter direct message are active.\n') +
      '\nOpen HWP AI HUB Job Openings to use your benefits.\n\nHR World Prime\nWhatsApp: 8700722831');
  } catch (e2) {}
  return { verified: true, candidatePro: true, candidateAll: isAll,
    amount: amount, days: days, receipt: receipt,
    plan: candidatePlanState_(email),
    message: 'Payment done, Congratulations! Candidate ' +
      (isAll ? 'All Features (Rs999/365 days, unlimited apply included)' : 'Pro (Rs399/90 days)') +
      ' verified and unlocked till ' + tillText + '. Receipt ' + receipt.receiptNo + ' issued.' };
}
function sendCandidateProMessage_(req) {
  var s = requireJobApplySession_(req);
  publicRateLimit_('candpromsg', s.email || s.phone, 20, 100);
  if (!candidateProState_(s.email).active)
    throw new Error('Recruiter direct message is a HWP Pro benefit. Activate Pro for Rs399 to message the recruiter.');
  var message = clean_(req.message, 1000);
  if (message.length < 5) throw new Error('Please write your message for the recruiter.');
  var now = new Date().toISOString(), id = Utilities.getUuid();
  appendRow_('CandidateProMessages', CANDIDATE_PRO_MESSAGE_FIELDS, {
    id: id, createdAt: now, candidateEmail: s.email, candidatePhone: s.phone,
    candidateName: s.name, message: message, status: 'New', updatedAt: now });
  try {
    MailApp.sendEmail(NOTIFY_EMAIL,
      'HWP Pro candidate message: ' + s.name,
      'A HWP Pro candidate sent a direct message to the recruiter.\n\n' +
      'Candidate: ' + s.name + '\nPhone: ' + s.phone + '\nEmail: ' + s.email +
      '\n\nMessage:\n' + message + '\n\nSaved in CRM tab CandidateProMessages.');
  } catch (e) {}
  return { sent: true, messageId: id,
    message: 'Message sent to the HR World Prime recruiter. We will connect with you on your registered number/email.' };
}

/* Paid benefits (Nidhi, 2026-12-21): Rs99/month active candidate ko ATS
   resume formats + interview tips + guidelines free. Content backend se
   sirf paid candidate ko jata hai — free candidate ko locked dikhta hai,
   page source me content nahi hota. */
function getCandidateBenefits_(req) {
  var s = requireJobApplySession_(req);
  var plan = candidatePlanState_(s.email);
  if (!plan.paidActive)
    return { locked: true, plan: plan,
      message: 'ATS resume formats, interview tips and guidelines are free with the Rs99/month service plan.' };
  return { locked: false, plan: plan, benefits: candidateBenefitsContent_() };
}
function candidateBenefitsContent_() {
  var classic = [
    'YOUR FULL NAME',
    'City, State | +91-XXXXXXXXXX | your.email@example.com | linkedin.com/in/yourname',
    '',
    'PROFESSIONAL SUMMARY',
    'Result-oriented [Your Role] with [X] years of experience in [Industry].',
    'Skilled in [Skill 1], [Skill 2] and [Skill 3]. Seeking a [Target Role] position',
    'where I can contribute to [Company Goal] and grow with the organisation.',
    '',
    'CORE SKILLS',
    '[Skill 1] | [Skill 2] | [Skill 3] | [Skill 4] | [Skill 5] | [Skill 6]',
    '',
    'WORK EXPERIENCE',
    '[Job Title] - [Company Name], [City]                    [Mon YYYY] - Present',
    '- Achievement with number: improved / handled / delivered [result].',
    '- Responsibility written with action verb: managed, built, supported, achieved.',
    '- Tool or process used and the outcome for the team or customer.',
    '',
    '[Previous Job Title] - [Company Name], [City]           [Mon YYYY] - [Mon YYYY]',
    '- Achievement with number.',
    '- Key responsibility and result.',
    '',
    'EDUCATION',
    '[Degree, e.g. B.Com / B.Tech / MBA] - [College/University], [Year]',
    '',
    'CERTIFICATIONS',
    '[Certification Name] - [Institute], [Year]',
    '',
    'LANGUAGES',
    'Hindi, English',
    '',
    'ATS RULES: one column, standard headings, no photo, no table, save as PDF.',
    'Match keywords from the job description. Keep it to 1-2 pages.'
  ].join('\n');
  var modern = [
    'YOUR FULL NAME - [Target Role]',
    '+91-XXXXXXXXXX | your.email@example.com | City, State',
    '',
    'SUMMARY',
    '[X] years in [domain]. Known for [strength 1] and [strength 2].',
    'Delivered [biggest measurable result]. Looking for [target role] roles.',
    '',
    'KEY ACHIEVEMENTS',
    '- [Number] + [result]: e.g. handled 40+ customer calls daily with 95% satisfaction.',
    '- [Number] + [result]: e.g. reduced processing time by 30% using [tool].',
    '- [Award / recognition / promotion, if any].',
    '',
    'EXPERIENCE',
    '[Job Title], [Company], [City] ([Mon YYYY] - Present)',
    '- [Action verb] + [task] + [measurable result].',
    '- [Action verb] + [task] + [measurable result].',
    '',
    '[Job Title], [Company], [City] ([Mon YYYY] - [Mon YYYY])',
    '- [Action verb] + [task] + [measurable result].',
    '',
    'SKILLS',
    'Technical: [tools, software, platforms]',
    'Professional: [communication, teamwork, problem solving]',
    '',
    'EDUCATION',
    '[Degree] - [University] ([Year])',
    '',
    'ATS RULES: keywords from JD, simple font (Calibri/Arial), PDF only,',
    'file name: YourName-Role-Resume.pdf'
  ].join('\n');
  var fresher = [
    'YOUR FULL NAME',
    'City, State | +91-XXXXXXXXXX | your.email@example.com',
    '',
    'CAREER OBJECTIVE',
    'Motivated fresher seeking an entry-level [Target Role] position to apply',
    'my skills in [Skill 1] and [Skill 2] and grow with a professional team.',
    '',
    'EDUCATION',
    '[Degree] - [College/University], [Year] - [Percentage/CGPA]',
    '[12th Board] - [School], [Year] - [Percentage]',
    '[10th Board] - [School], [Year] - [Percentage]',
    '',
    'SKILLS',
    '[Skill 1] | [Skill 2] | [Skill 3] | MS Excel | MS Word | Communication',
    '',
    'INTERNSHIP / TRAINING',
    '[Role] - [Company/Institute], [City] ([Mon YYYY] - [Mon YYYY])',
    '- What you learned and what work you handled.',
    '- Any project or result with numbers.',
    '',
    'PROJECTS',
    '[Project Name] - [one line: what it does, tools used, your role].',
    '',
    'ACHIEVEMENTS',
    '- [Competition, certificate, sports, leadership - only real ones].',
    '',
    'LANGUAGES',
    'Hindi, English',
    '',
    'ATS RULES: one page for freshers, no photo, standard headings, PDF only.',
    'Never write false experience. Internship and projects count - show them well.'
  ].join('\n');
  return {
    atsFormats: [
      { name: 'ATS Classic Format', fileName: 'ATS-Classic-Resume-Format.txt', content: classic },
      { name: 'ATS Modern Format', fileName: 'ATS-Modern-Resume-Format.txt', content: modern },
      { name: 'ATS Fresher Format', fileName: 'ATS-Fresher-Resume-Format.txt', content: fresher }
    ],
    interviewTips: {
      title: 'Interview Tips',
      sections: [
        { heading: 'Before the interview', points: [
          'Research the company: what it does, its products or services, and the exact role you applied for.',
          'Re-read the job description and match 4-5 of your skills with examples.',
          'Keep documents ready: resume (2 copies), ID proof, education certificates, experience or relieving letter if any.',
          'Reach 15 minutes early for walk-ins. For online interviews, test camera, mic and internet 30 minutes before.',
          'Dress formal and neat. Carry a pen and notebook.'] },
        { heading: 'Tell me about yourself (60-90 seconds)', points: [
          'Start with your name, city and current role or education.',
          'Add your key skills and one achievement with a number.',
          'End with why this role: connect your skill to the company need.',
          'Do not read your full resume line by line.'] },
        { heading: 'Common questions - how to answer', points: [
          'Why should we hire you: give 3 skills with proof, not only adjectives.',
          'Strengths: pick strengths useful for this job and give one example each.',
          'Weakness: choose a real small weakness and what you are doing to improve it.',
          'Why leaving current job: stay positive, never abuse the previous company or boss.',
          'Where do you see yourself in 3 years: show growth in the same field and company.'] },
        { heading: 'Salary discussion', points: [
          'Know your current salary and expected range before the interview.',
          'Give a range, not one fixed number, and keep it realistic for the role and city.',
          'Ask about total CTC, in-hand salary, incentives, PF and other benefits separately.',
          'Never lie about current salary - companies verify with payslips.'] },
        { heading: 'Questions you should ask', points: [
          'What will my daily work and targets look like in the first 3 months?',
          'What training or support is given to new joiners?',
          'What is the next step and by when will I hear back?'] },
        { heading: 'After the interview', points: [
          'Send a short thank-you message on WhatsApp or email the same day.',
          'If no reply in 3-4 working days, follow up once politely.',
          'Do not pay any money for a job offer. Genuine companies do not charge candidates for joining.'] }
      ]
    },
    guidelines: {
      title: 'Job Guidelines',
      sections: [
        { heading: 'How to apply well', points: [
          'Apply only to roles matching your skills, city and experience - quality over quantity.',
          'Use your free applies on the best-matching jobs first.',
          'After applying, keep your phone reachable. HR may call from an unknown number.',
          'Save the company name, role and date for every application you make.'] },
        { heading: 'Resume rules', points: [
          'One column, standard headings, no photo, no fancy tables - ATS software must read it.',
          'Use keywords from the job description where they truly match your skills.',
          'Write achievements with numbers: calls handled, sales done, time saved, team size.',
          'Save as PDF. File name: YourName-Role-Resume.pdf.',
          'Never write false experience, salary or certificates. Verification will catch it.'] },
        { heading: 'Documents checklist', points: [
          'Updated resume, Aadhaar card, PAN card, passport-size photos.',
          '10th, 12th and graduation marksheets and certificates.',
          'Experience letter, relieving letter and last 3 payslips (if experienced).',
          'Bank passbook or cancelled cheque for salary account.'] },
        { heading: 'Safety - avoid fake jobs', points: [
          'Never pay registration, security or training money to get a job.',
          'Check the company website and office address before visiting.',
          'Do not share OTP, bank PIN or passwords with anyone calling as HR.',
          'Report suspicious calls to HR World Prime on WhatsApp 8700722831.'] },
        { heading: 'Joining guidance', points: [
          'Read the offer letter fully: salary breakup, joining date, notice period, location.',
          'Confirm joining date and reporting person on WhatsApp or email.',
          'Reach on time on day one with all documents in a folder.',
          'First 30 days: learn fast, ask questions, and build trust with your team.'] }
      ]
    }
  };
}
function jobContacts_(row) {
  /* INTERNAL ONLY: is object ko API response me kabhi return mat karo.
     Source (platform + original URL) sirf internal CRM me rehta hai
     (Nidhi, 2026-12-21). Candidate ko sirf hiddenApplyRoute_() ka
     applyRoute milta hai; raw mail/phone/WhatsApp/source alag field
     me kabhi nahi jata (Nidhi, 2026-12-23). */
  var url = clean_(row.source, 600);
  if (!/^https:\/\//i.test(url)) url = '';
  return { mail: statedContact_(row.applyMail),
           phone: statedContact_(row.applyPhone),
           whatsapp: statedContact_(row.applyWhatsApp),
           applyUrl: url };
}
/* Compatibility: purane frontend ke liye contacts hamesha blank. */
function blankJobContacts_() {
  return { mail: '', phone: '', whatsapp: '', applyUrl: '' };
}
function noApplyRoute_(label) {
  return { route: 'recorded', actionUrl: '', hasRoute: false,
           label: label || 'Application recorded with HR World Prime' };
}
/* Hidden apply route (Nidhi, 2026-12-23). mailStatus:
   'Sent'   -> company mail backend se ja chuka, route 'mail', no actionUrl.
   'Failed' -> mail gaya nahi, WhatsApp/call/site fallback do.
   ''/other -> mail available hai (getJobApplyContacts, record ke baad),
               route 'mail', no actionUrl; raw mail kabhi return nahi.
   WhatsApp/call par actionUrl hi ekmatra rasta hai (wa.me / tel:) —
   frontend use sirf button href me rakhe, screen par number text
   kabhi na dikhaye. Site route par actionUrl source URL hai, lekin
   source ka naam/URL alag field me kabhi return nahi hota. */
function hiddenApplyRoute_(row, mailStatus, jobId) {
  var contacts = jobContacts_(row);
  var mail = normEmail_(contacts.mail);
  if (mail && isEmail_(mail) && clean_(mailStatus, 40) !== 'Failed')
    return { route: 'mail', actionUrl: '', hasRoute: true,
             label: clean_(mailStatus, 40) === 'Sent'
               ? 'Application sent to company HR'
               : 'Apply by email' };
  var whatsapp = normPhone_(contacts.whatsapp);
  if (whatsapp) {
    var text = 'Hello, I have applied for ' + clean_(row.title, 160) +
      ' at ' + clean_(row.company, 160) + ' through HR World Prime' +
      (clean_(jobId, 40) ? ' (Job ID: ' + clean_(jobId, 40) + ')' : '') +
      '. Please consider my application.';
    return { route: 'whatsapp', hasRoute: true,
             actionUrl: 'https://wa.me/91' + whatsapp +
               '?text=' + encodeURIComponent(text),
             label: 'Continue on WhatsApp' };
  }
  var phone = normPhone_(contacts.phone);
  if (phone)
    return { route: 'call', actionUrl: 'tel:+91' + phone,
             hasRoute: true, label: 'Call company HR' };
  if (contacts.applyUrl)
    return { route: 'site', actionUrl: contacts.applyUrl,
             hasRoute: true, label: 'Continue application' };
  return noApplyRoute_();
}
function existingJobApplication_(email, jobId) {
  return readAll_('Applications', APPLICATION_FIELDS).filter(function (a) {
    return a.jobId === jobId && normEmail_(a.candidateEmail) === email &&
      clean_(a.status, 30) !== 'Withdrawn';
  })[0] || null;
}
/* Hidden apply route apply-record se PEHLE kabhi nahi khulta: is job ke
   liye candidate ka CRM Applications record hona lazmi hai. Bina record
   direct API call par koi route nahi milta (applyRequired), chahe token
   sahi ho. Record banane ka ek hi rasta recordJobApplication hai. */
/* Package/cost public screen par nahi (Nidhi, 2026-12-21): sirf
   registered candidate ko login ke baad backend se milta hai.
   CRM ClientJobOpenings data waisa hi rehta hai, remove nahi hota. */
function getJobPackages_(req) {
  var s = requireJobApplySession_(req);
  publicRateLimit_('jobpackages', s.email || s.phone, 60, 3000);
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ClientJobOpenings');
  var packages = {};
  if (!sh) return { packages: packages };
  var rows = sh.getDataRange().getValues();
  var head = rows[0].map(function (h) { return String(h).trim(); });
  var idx = {}; head.forEach(function (h, j) { idx[h] = j; });
  if (idx.pageJobId === undefined) return { packages: packages };
  for (var i = 1; i < rows.length; i++) {
    var obj = {}; head.forEach(function (h, j) { obj[h] = rows[i][j]; });
    if (!jobOpeningIsLive_(obj)) continue;
    var id = clean_(obj.pageJobId, 40);
    if (!id) continue;
    var pkg = clean_(obj.salary || obj.package, 160);
    if (/^not stated$/i.test(pkg) || /not disclosed/i.test(pkg)) pkg = '';
    packages[id] = pkg;
  }
  return { packages: packages };
}
function getJobApplyContacts_(req) {
  var s = requireJobApplySession_(req);
  publicRateLimit_('jobcontacts', s.email || s.phone, 120, 3000);
  var row = clientJobOpeningRow_(req.jobId);
  if (!jobOpeningIsLive_(row)) throw new Error('This opening is currently inactive.');
  var jobId = clean_(req.jobId, 40);
  var existing = existingJobApplication_(s.email, jobId);
  if (!existing)
    return { contacts: blankJobContacts_(), hasContacts: false,
             applyRoute: noApplyRoute_('Apply to continue'),
             applyRequired: true, alreadyApplied: false,
             plan: candidatePlanState_(s.email) };
  /* Record pehle se hai: yaha mail dobara nahi bhejte. Company mail
     available/Sent hai to route 'mail' (raw mail kabhi nahi); pehle
     mail Failed tha to WhatsApp/call/site fallback route milta hai. */
  var applyRoute = hiddenApplyRoute_(row, existing.companySendStatus, jobId);
  return { contacts: blankJobContacts_(), applyRoute: applyRoute,
           plan: candidatePlanState_(s.email),
           alreadyApplied: true, applicationId: existing.id,
           hasContacts: applyRoute.hasRoute };
}
/* Apply ka pehla step: pehle CRM Applications me record (candidate, job
   ID, company, date-time), tabhi us job ka hidden applyRoute candidate
   ko milta hai. Duplicate apply par purana record hi use hota hai, count
   dobara nahi khatta. Plan khatm ho to record bhi nahi banta aur route
   bhi nahi milta. */

/* Apply route (Nidhi, 2026-12-22): company email ho to candidate ka
   data actual hiring HR ko auto email jaye, CC owner. Duplicate apply
   par agar pehle Sent hai to dobara mail kabhi nahi; pehle Failed /
   kabhi bheja hi nahi (purana record) ho to ek baar bhej kar status
   save hota hai. Resume private hai: link public nahi banta, file
   attachment jati hai; candidate ne khud https resume link diya ho
   to wahi link bhi body me jata hai. */
function applicationRowIndex_(appId) {
  var rows = sheet_('Applications').getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) if (String(rows[i][0]) === String(appId)) return i + 1;
  return 0;
}
function setApplicationFields_(appId, values) {
  var r = applicationRowIndex_(appId); if (!r) return false;
  var sh = sheet_('Applications');
  Object.keys(values).forEach(function (f) {
    var c = APPLICATION_FIELDS.indexOf(f);
    if (c >= 0) sh.getRange(r, c + 1).setValue(safeCell_(values[f]));
  });
  return true;
}
function sendApplicationToCompany_(appId, s, row, jobId, title, company, cand) {
  var contacts = jobContacts_(row);
  var to = normEmail_(contacts.mail);
  if (!to || !isEmail_(to))
    return { status: 'No company email', sentAt: '', error: '' };
  var resumeLink = safeHttpsUrl_(cand && cand.resumeLink);
  var attachments = [];
  var resumeNote = resumeLink ? 'Resume link: ' + resumeLink : 'Resume: not uploaded yet.';
  try {
    var dl = resumeDownload_(s.email);
    if (dl && dl.base64) {
      attachments.push(Utilities.newBlob(Utilities.base64Decode(dl.base64),
        clean_(dl.mimeType, 100) || 'application/octet-stream',
        clean_(dl.fileName, 120) || 'resume.pdf'));
      resumeNote = 'Resume is attached with this email.' +
        (resumeLink ? '\nResume link: ' + resumeLink : '');
    }
  } catch (eR) { /* resume na ho to bhi application mail jayegi */ }
  var body = 'Dear Hiring Team,\n\n' +
    'A candidate has applied for the ' + title + ' opening at ' + company +
    ' through HR World Prime (HWP AI HUB). Candidate details are below.\n\n' +
    'Candidate: ' + clean_(s.name, 120) + '\n' +
    'Phone / WhatsApp: ' + clean_(s.phone, 20) + '\n' +
    'Email: ' + s.email + '\n' +
    (cand && clean_(cand.location, 100) ? 'Location: ' + clean_(cand.location, 100) + '\n' : '') +
    (cand && clean_(cand.profile, 160) ? 'Profile: ' + clean_(cand.profile, 160) + '\n' : '') +
    (cand && clean_(cand.experience, 160) ? 'Experience: ' + clean_(cand.experience, 160) + '\n' : '') +
    (cand && clean_(cand.qualification, 200) ? 'Qualification: ' + clean_(cand.qualification, 200) + '\n' : '') +
    (cand && clean_(cand.skills, 300) ? 'Skills: ' + clean_(cand.skills, 300) + '\n' : '') +
    'Role applied: ' + title + '\nCompany: ' + company + '\n' +
    'Job location: ' + clean_(row.location, 100) + '\nJob ID: ' + jobId + '\n' +
    resumeNote + '\n\n' +
    'You may contact the candidate directly, or reply to this email and HR World Prime will coordinate.\n\n' +
    'Regards,\nHR World Prime\nWhatsApp: 8700722831';
  try {
    var mail = { to: to, cc: NOTIFY_EMAIL, replyTo: s.email,
      subject: 'Job Application: ' + title + ' at ' + company + ' — ' + clean_(s.name, 80),
      body: body, name: 'HR World Prime' };
    if (attachments.length) mail.attachments = attachments;
    MailApp.sendEmail(mail);
    var sentAt = new Date().toISOString();
    setApplicationFields_(appId, { companySentAt: sentAt,
      companySendStatus: 'Sent', companySendError: '', updatedAt: sentAt });
    return { status: 'Sent', sentAt: sentAt, error: '' };
  } catch (e) {
    var err = clean_(e && e.message, 300);
    setApplicationFields_(appId, { companySendStatus: 'Failed',
      companySendError: err, updatedAt: new Date().toISOString() });
    return { status: 'Failed', sentAt: '', error: err };
  }
}
function candidateForApply_(email) {
  try {
    return readAll_('Candidates', CANDIDATE_FIELDS).filter(function (c) {
      return normEmail_(c.email) === email;
    })[0] || null;
  } catch (e) { return null; }
}
function recordJobApplication_(req) {
  return withRecordLock_(function () { return recordJobApplicationInner_(req); });
}
function recordJobApplicationInner_(req) {
  var s = requireJobApplySession_(req);
  publicRateLimit_('jobapply', s.email || s.phone, 60, 2000);
  var option = clean_(req.option, 30);
  if (['Apply','Mail','Call','WhatsApp','Company site'].indexOf(option) < 0)
    throw new Error('Invalid apply option.');
  var row = clientJobOpeningRow_(req.jobId);
  if (!jobOpeningIsLive_(row)) throw new Error('This opening is currently inactive.');
  var jobId = clean_(req.jobId, 40);
  var title = clean_(row.title, 160), company = clean_(row.company, 160);
  var dup = existingJobApplication_(s.email, jobId);
  if (dup) {
    /* Duplicate: naya record/count nahi. Company ko pehle Sent hai to
       dobara mail nahi; kabhi bheja nahi / Failed hai aur company
       email hai to ab ek baar bhej do taaki actual HR tak pahunche. */
    if (option !== 'Apply') {
      try {
        var prevFb = clean_(dup.feedback, 400);
        setApplicationFields_(dup.id, {
          feedback: (prevFb ? prevFb + ' | ' : '') + 'Apply option: ' + option,
          updatedAt: new Date().toISOString() });
      } catch (e0) {}
    }
    var dupSend = { status: clean_(dup.companySendStatus, 40),
                    sentAt: dup.companySentAt || '', error: '' };
    if (dupSend.status !== 'Sent')
      dupSend = sendApplicationToCompany_(dup.id, s, row, jobId, title, company,
                                          candidateForApply_(s.email));
    var dupRoute = hiddenApplyRoute_(row, dupSend.status, jobId);
    return { recorded: true, already: true, applicationId: dup.id,
      appliedAt: dup.createdAt, contacts: blankJobContacts_(),
      applyRoute: dupRoute,
      companySendStatus: dupSend.status, companySentAt: dupSend.sentAt,
      hasContacts: dupRoute.hasRoute,
      plan: candidatePlanState_(s.email),
      message: dupSend.status === 'Sent'
        ? 'Your application has already been sent to the company HR. Applying again did not send another email.'
        : dupRoute.route === 'whatsapp'
          ? 'Your application for this job is already recorded with HR World Prime. Continue on WhatsApp to reach the company HR.'
          : dupRoute.route === 'call'
            ? 'Your application for this job is already recorded with HR World Prime. Call the company HR to continue.'
            : dupRoute.route === 'site'
              ? 'Your application for this job is already recorded with HR World Prime. Continue your application to finish.'
              : 'Your application for this job is already recorded with HR World Prime.' };
  }
  var gate = candidatePlanGate_(s, jobId);
  if (!gate.allowed)
    return { recorded: false, planRequired: true, plan: gate.plan,
      contacts: blankJobContacts_(), hasContacts: false,
      applyRoute: noApplyRoute_('Apply to continue'),
      message: 'Your free applies are used. Pay Rs99/month service charges for unlimited applies, or use next month free apply.' };
  var cand = candidateForApply_(s.email);
  var candId = cand ? cand.id : '';
  var now = new Date().toISOString();
  var appId = Utilities.getUuid();
  appendRow_('Applications', APPLICATION_FIELDS, { id: appId, createdAt: now,
    jobId: jobId, jobTitle: title, company: company,
    candidateEmail: s.email, candidateName: s.name, status: 'Applied',
    updatedAt: now, source: 'HWP AI HUB - Job Openings (' + option + ')',
    candidateId: candId,
    feedback: 'Apply option: ' + option });
  try { recordAppEvent_(appId, 'Job Apply Done', 'Applied',
    title + ' at ' + company + ' via ' + option); } catch (e) {}
  /* Owner alert: kis candidate ne kis company ko apply kiya — email par
     khabar + record CRM Applications me. Candidate ka data sirf owner ko. */
  try {
    MailApp.sendEmail(NOTIFY_EMAIL,
      'New job application: ' + title + ' at ' + company,
      'A candidate applied from the HWP AI HUB Job Openings page.\n\n' +
      'Candidate: ' + s.name + '\nPhone: ' + s.phone + '\nEmail: ' + s.email +
      '\nCompany: ' + company + '\nRole: ' + title +
      '\nLocation: ' + clean_(row.location, 100) +
      '\nJob ID: ' + jobId +
      '\nApply option: ' + option + '\nTime: ' + now +
      '\n\nRecord saved in CRM Applications. Login to the AI Hub to view.');
  } catch (e2) { /* alert best-effort; record pehle save ho chuka hai */ }
  var companySend = sendApplicationToCompany_(appId, s, row, jobId, title, company, cand);
  var applyRoute = hiddenApplyRoute_(row, companySend.status, jobId);
  return { recorded: true, already: false, applicationId: appId, appliedAt: now,
    contacts: blankJobContacts_(), applyRoute: applyRoute,
    companySendStatus: companySend.status, companySentAt: companySend.sentAt,
    hasContacts: applyRoute.hasRoute,
    plan: candidatePlanState_(s.email),
    message: companySend.status === 'Sent'
      ? 'Application sent to the company HR and recorded with HR World Prime.'
      : applyRoute.route === 'whatsapp'
        ? 'Application recorded with HR World Prime. Continue on WhatsApp to reach the company HR.'
        : applyRoute.route === 'call'
          ? 'Application recorded with HR World Prime. Call the company HR to continue.'
          : applyRoute.route === 'site'
            ? 'Application recorded with HR World Prime. Continue your application to finish.'
            : 'Application recorded with HR World Prime.' };
}
/* Public apply count: sirf number, candidate ka koi data nahi. */
function jobApplyCounts_() {
  publicRateLimit_('jobcounts', 'public', 100000, 100000);
  var counts = {};
  readAll_('Applications', APPLICATION_FIELDS).forEach(function (a) {
    var id = clean_(a.jobId, 40);
    if (/^HWP-[A-Z0-9]{6}(-\d+)?$/.test(id) &&
        clean_(a.status, 30) !== 'Withdrawn')
      counts[id] = (counts[id] || 0) + 1;
  });
  return { counts: counts };
}

/* ---------------- public company registration ----------------
 * Creates (1) a Client lead in Clients and (2) a Client-role login
 * user in Users (phone + email) if one does not already exist.
 * Role/status/source are forced server-side — request data can never
 * choose a role. The response returns no record data. A Client token
 * can call only 'me'/'logout': dashboard, candidates, clients,
 * institutes, accounts and users all reject the client role in
 * withAuth_ above, so no CRM data is available until the full system. */
function submitCompanyRegistration_(d) {
  if (clean_(d.companyWebsiteTrap, 200)) return { submitted: true }; // honeypot: silently drop bots
  publicRateLimit_('company', normEmail_(d.email) || normPhone_(d.phone), 5, 60);
  var phone = normPhone_(d.phone);
  var email = normEmail_(d.email);
  if (!(d.termsAccepted === true || ['yes','true','1'].indexOf(String(d.termsAccepted).trim().toLowerCase()) >= 0)) throw new Error('Please accept the terms and privacy policy to create your account.');
  if (!clean_(d.company, 120)) throw new Error('Company name is required.');
  if (!clean_(d.industry, 100)) throw new Error('Industry is required.');
  if (!clean_(d.location, 100)) throw new Error('Company location is required.');
  if (!clean_(d.contactPerson, 100)) throw new Error('Contact person is required.');
  if (!clean_(d.designation, 80)) throw new Error('Designation is required.');
  if (!phone) throw new Error('Enter a valid 10-digit phone / WhatsApp number.');
  if (!isEmail_(email)) throw new Error('Enter a valid email for OTP login.');
  // Basic company registration only: job/profile details are collected
  // later in Post a Job, not at registration.
  // Account identity must be unambiguous: an exact existing Client
  // account (same email + phone) is reused; any other clash with an
  // owner/HR/client identity is rejected without creating records.
  var byEmail = identityForEmail_(email);
  var byPhone = identityForPhone_(phone);
  var existingClient = !!(byEmail && byPhone && byEmail.role === 'client' &&
    byPhone.role === 'client' && byEmail.email === email && byPhone.email === email &&
    byEmail.phone === phone && byPhone.phone === phone);
  if ((byEmail || byPhone) && !existingClient)
    throw new Error('An account could not be created with these details. Please check your phone/email or contact HR World Prime on 8700722831.');
  var notes = [
    'Source: Website (Company Registration)',
    'Account: Client login ' + (existingClient ? 'already existed' : 'created') +
      ' (phone + email OTP; dashboard/unlock in full system)',
    'Designation: ' + clean_(d.designation, 80),
    clean_(d.address, 300) ? 'Address: ' + clean_(d.address, 300) : '',
    clean_(d.website, 200) ? 'Website: ' + clean_(d.website, 200) : '',
    clean_(d.servicesRequired, 120) ? 'Services required: ' + clean_(d.servicesRequired, 120) : '',
    clean_(d.requirement, 200) ? 'Requirement: ' + clean_(d.requirement, 200) : '',
    'Verification status: Pending HWP review',
    clean_(d.termsAccepted,20)?'Terms/privacy acknowledged: Yes':'',
  ].filter(function (x) { return x; }).join('\n');
  var c = cleanClient_({
    company: d.company,
    contactPerson: d.contactPerson,
    phone: phone,
    email: email,
    location: d.location,
    requirement: clean_(d.requirement, 200),
    status: 'Lead',
    notes: notes,
    industry: d.industry,
    ownerName: '',
    mailSentDate: '',
    companyType: 'Company',
    website: d.website, servicesRequired: clean_(d.servicesRequired, 120),
    verificationStatus: 'Pending HWP review', syncStatus: 'Synced',
    registrationSource: 'Client Portal'
  });
  var now = new Date().toISOString();
  // Auto CRM sync (same Clients sheet, owner-only): same email = same
  // CRM record updated, never a duplicate. Client ID stays stable.
  var existingRow = readAll_('Clients', CLIENT_FIELDS).filter(function (x) {
    return normEmail_(x.email) === email; })[0];
  /* Security: bina OTP proof ke existing CRM client record kabhi
     overwrite nahi hoga. Email pehle se CRM me hai aur login account
     exact match nahi hai to generic jawab, record untouched. */
  if (existingRow && !existingClient) {
    logSecurityEvent_('company_registration_existing_email', 'warning', null, email,
      'Public registration tried with existing CRM client email; record not changed.');
    return { submitted: true, accountCreated: false,
      message: 'Thank you. If this email is already with HR World Prime, please login with OTP on your registered email, or WhatsApp 8700722831.' };
  }
  c.updatedAt = now;
  c.status = existingRow && existingRow.status ? existingRow.status : 'Lead';
  if (existingRow) {
    c.id = existingRow.id; c.createdAt = existingRow.createdAt;
    c.addedAt = existingRow.addedAt; c.addedBy = existingRow.addedBy || 'Company (self)';
    c.assignedManager = existingRow.assignedManager || '';
    c.lastContactDate = existingRow.lastContactDate || '';
    c.nextFollowUpDate = existingRow.nextFollowUpDate || '';
    c.lastInvoiceNo = existingRow.lastInvoiceNo || '';
    c.lastPurchase = existingRow.lastPurchase || '';
    c.lastPaymentAt = existingRow.lastPaymentAt || '';
    c.purchaseHistory = existingRow.purchaseHistory || '';
    c.verificationStatus = existingRow.verificationStatus || 'Pending HWP review';
    c.requirement = clean_(d.requirement, 200) || existingRow.requirement || '';
    c.servicesRequired = clean_(d.servicesRequired, 120) || existingRow.servicesRequired || '';
    // Re-registration must never wipe internal CRM history.
    c.ownerName = existingRow.ownerName || '';
    c.mailSentDate = existingRow.mailSentDate || '';
    c.notes = existingRow.notes
      ? existingRow.notes + '\n---\n' + notes
      : notes;
    var shC = sheet_('Clients'), rowsC = shC.getDataRange().getValues();
    for (var iC = 1; iC < rowsC.length; iC++) if (rowsC[iC][0] === c.id) {
      shC.getRange(iC + 1, 1, 1, CLIENT_FIELDS.length)
        .setValues([CLIENT_FIELDS.map(function (f) { return safeCell_(c[f]); })]);
      break;
    }
  } else {
    c.id = Utilities.getUuid(); c.createdAt = now; c.addedAt = now;
    c.addedBy = 'Company (self)';
    appendRow_('Clients', CLIENT_FIELDS, c);
  }
  if (!existingClient) {
    sheet_('Users').appendRow([email, 'client',
      clean_(clean_(d.contactPerson, 100) + ' (' + clean_(d.company, 120) + ')', 160),
      now, phone, '', '']);
  }
  try {
    MailApp.sendEmail(NOTIFY_EMAIL,
      'New company registration: ' + c.company,
      'A company registered on HR World Prime AI Hub.\n\nCompany: ' + c.company +
      '\nIndustry: ' + c.industry +
      '\nLocation: ' + c.location +
      '\nContact person: ' + c.contactPerson + ' (' + clean_(d.designation, 80) + ')' +
      '\nPhone: ' + c.phone + '\nEmail: ' + c.email +
      '\nClient account: ' + (existingClient ? 'already existed' : 'created (role Client)') +
      '\n\n' + notes +
      '\n\nLogin to the AI Hub (Clients, status Lead) to view full details.');
  } catch (e) { /* notification is best-effort; records are already saved */ }
  /* Welcome mail sirf naye account par, sirf registered email par.
     Client ID mail me dena safe hai (usi ka inbox hai); screen/API
     response me clientId ab bhi kabhi nahi jata. */
  var welcomeEmailSent = false;
  if (!existingClient) {
    try {
      MailApp.sendEmail(email,
        'Welcome to HR World Prime — your employer account is ready',
        'Welcome to HR World Prime, ' + c.contactPerson + '.\n\n' +
        'Your employer account for ' + c.company + ' has been created on the HWP AI Hub.\n' +
        'Your Client ID: ' + c.id + '\n\n' +
        'Login: open https://hrworldprime.github.io/HR-World-Prime-/ai-hub.html and choose Employer Login. ' +
        'Enter your registered WhatsApp number — a one-time OTP will be sent to this email.\n\n' +
        'Job posting is free and unlimited. Every job is reviewed by HR World Prime and published after approval. ' +
        'You can directly connect with the first 5 candidates free.\n\n' +
        'HR World Prime\nWhatsApp: 8700722831');
      welcomeEmailSent = true;
    } catch (e2) { /* welcome mail best-effort hai; account already saved hai */ }
  }
  /* Security: candidate preview / clientId / freeJob state bina login
     kabhi return nahi hota. Preview sirf OTP-login ke baad employer
     dashboard me milta hai, taaki fake registration se candidate data
     scrape na ho. */
  return { submitted: true, accountCreated: !existingClient, welcomeEmailSent: welcomeEmailSent,
    message: 'Welcome to HR World Prime. ' +
      (welcomeEmailSent ? 'A welcome email with your Client ID has been sent to your registered email. ' : '') +
      'Job posting is FREE and unlimited; every job is published after HR World Prime approval, and you can directly connect with the first 5 candidates free. Please login with your WhatsApp number — OTP will come on your email — to see matched candidates and post a job.' };
}


/* ---------------- portal: jobs, applications, locked previews, unlock ----------------
 * Payment gateway is NOT live: requestUnlock creates pending records only.
 * Unlock happens only via owner verifyUnlock (manual payment verification)
 * until Razorpay/UPI credentials + approved price are configured server-side. */

/* First published opening (owner-approved 2026-12-18): HR Internship.
   Seeded once into JobPostings so it is a real backend record candidates
   can apply to; setup()/listJobPostings_() both ensure it, never duplicate. */
var FIRST_JOB_ID = 'hwp-hr-intern-2026';
function firstJobPosting_() {
  var now = '2026-12-18T18:11:43.000Z';
  return { id: FIRST_JOB_ID, createdAt: now, clientEmail: OWNER_OTP_EMAIL,
    company: 'HR World Prime', title: 'HR Intern', department: 'Human Resources',
    description: 'HR World Prime is hiring HR Interns for its HR department. This is a remote, Pan India opportunity for freshers who want to start their career in Human Resources and recruitment. You will learn and support end-to-end hiring work with the HR World Prime team.',
    skills: 'Communication, Candidate Sourcing, Screening, Interview Coordination, MS Excel / Google Sheets, WhatsApp & Email Communication',
    qualification: 'Freshers can apply. Graduate / pursuing graduation preferred.',
    experience: 'Fresher (0 years) — only freshers can apply',
    salary: 'Performance-based incentives',
    employmentType: 'Internship', workMode: 'Remote', location: 'Remote / Pan India',
    vacancies: '', workingDays: 'Monday to Friday (5 days working) · 9:00 AM - 5:00 PM',
    benefits: 'Remote work, practical HR & recruitment training, performance-based incentives: Rs 500 on company hiring and Rs 200 on candidate placement (after 15 days, as per LOI terms)',
    joiningTimeline: 'Immediate joining preferred', deadline: '',
    screeningQuestions: 'Are you a fresher? Do you have a laptop and stable internet for remote work? Are you available Monday to Friday, 9:00 AM - 5:00 PM?',
    industry: 'Human Resources / Recruitment',
    responsibilities: 'Source candidates from job portals and social media; screen profiles and call candidates; coordinate interviews between candidates and companies; maintain candidate data in the CRM; support campus placement and institute outreach; follow up with candidates and clients on calls, WhatsApp and email; assist in day-to-day HR operations.',
    incentives: 'Rs 500 on company hiring, Rs 200 on candidate placement',
    languages: 'Hindi and English', noticePreference: 'Immediate joiner preferred',
    interviewProcess: 'Profile screening, telephonic discussion, final selection by HR World Prime',
    documents: 'Updated resume', state: 'Pan India', status: 'Open', updatedAt: now };
}
function ensureFirstJobPosting_() {
  var exists = readAll_('JobPostings', JOB_POSTING_FIELDS).some(function (j) { return j.id === FIRST_JOB_ID; });
  if (!exists) appendRow_('JobPostings', JOB_POSTING_FIELDS, firstJobPosting_());
}

/* ---- Job posting unlimited free (approval ke baad publish) + first 5 responses free ---- */
function freeJobLedger_(email) {
  return tokenLedgerRows_(email).filter(function (x) {
    return x.type === 'free_job_granted' || x.type === 'free_job_used';
  });
}
function ensureFreeJobGrant_(email) {
  // Har client ko ek baar 1 free job credit. Purane client ko pehli baar
  // dashboard/post par mil jata hai; dobara kabhi nahi (ledger check).
  if (!freeJobLedger_(email).length)
    appendTokenLedger_(email, 'free_job_granted', 0, 'welcome',
      'Job posting unlimited free + first 5 candidate direct connect free', 0, 0);
}
function freeJobUsedRow_(email) {
  var rows = freeJobLedger_(email).filter(function (x) { return x.type === 'free_job_used'; });
  return rows.length ? rows[rows.length - 1] : null;
}
function expireFreeJobs_() {
  // Employer approval workflow (2026-12-21): client/employer job bina
  // owner approval kabhi live nahi hogi. Purani Pending Payment / Expired
  // client job auto-Open nahi hogi — Pending Review (Under Review) me
  // jayegi, owner approve kare tabhi Published (Open) hogi.
  var n = 0;
  var sh = sheet_('JobPostings'), rows = sh.getDataRange().getValues();
  var stCol = JOB_POSTING_FIELDS.indexOf('status') + 1;
  var upCol = JOB_POSTING_FIELDS.indexOf('updatedAt') + 1;
  var freeCol = JOB_POSTING_FIELDS.indexOf('freeJob');
  var expCol = JOB_POSTING_FIELDS.indexOf('expiresAt') + 1;
  var clientEmails = {};
  try { readAll_('Users', USER_FIELDS).forEach(function (u) {
    if (storedRole_(u.role) === 'client') clientEmails[normEmail_(u.email)] = 1;
  }); } catch (e) {}
  var emailCol = JOB_POSTING_FIELDS.indexOf('clientEmail');
  for (var i = 1; i < rows.length; i++) {
    if (clientEmails[normEmail_(rows[i][emailCol])] &&
        clean_(rows[i][stCol - 1], 30) === 'Pending Payment') {
      sh.getRange(i + 1, stCol).setValue('Pending Review');
      sh.getRange(i + 1, upCol).setValue(new Date().toISOString());
      n++;
    }
    if (String(rows[i][freeCol]) === '1') {
      if (rows[i][expCol - 1]) { sh.getRange(i + 1, expCol).setValue(''); n++; }
      if (clean_(rows[i][stCol - 1], 30) === 'Expired') {
        sh.getRange(i + 1, stCol).setValue('Pending Review');
        sh.getRange(i + 1, upCol).setValue(new Date().toISOString());
        n++;
      }
    }
  }
  return n;
}
function freeJobResponses_(email) {
  // Pehle 5 approved response free (client level, saari jobs milakar).
  var myJobs = {};
  readAll_('JobPostings', JOB_POSTING_FIELDS).forEach(function (j) {
    if (normEmail_(j.clientEmail) === normEmail_(email)) myJobs[j.id] = 1;
  });
  var count = readAll_('Applications', APPLICATION_FIELDS)
    .filter(function (a) { return myJobs[a.jobId] &&
      ['Withdrawn','Pending Approval','Owner Rejected'].indexOf(clean_(a.status, 30)) < 0; }).length;
  var locked = clientHasVerifiedPayment_(email) ? 0 : Math.max(0, count - FREE_JOB_RESPONSES);
  var used = freeJobUsedRow_(email);
  return { jobId: used ? clean_(used.reference, 80) : '', total: FREE_JOB_RESPONSES,
    used: Math.min(count, FREE_JOB_RESPONSES),
    remaining: Math.max(0, FREE_JOB_RESPONSES - count),
    received: count, locked: locked };
}
function freeJobState_(email, grant) {
  if (grant) ensureFreeJobGrant_(email);
  var used = freeJobUsedRow_(email);
  var job = null;
  if (used) job = readAll_('JobPostings', JOB_POSTING_FIELDS)
    .filter(function (j) { return j.id === clean_(used.reference, 80); })[0] || null;
  var resp = freeJobResponses_(email);
  return { available: !used, used: !!used, permanent: true,
    jobId: job ? job.id : '', jobTitle: job ? job.title : '',
    jobStatus: job ? clean_(job.status, 30) : '',
    expiresAt: job ? String(job.expiresAt || '') : '',
    responsesTotal: resp.total, responsesUsed: resp.used,
    responsesRemaining: resp.remaining, responsesReceived: resp.received,
    responsesLocked: resp.locked };
}
function useFreeJob_(email, jobId) {
  ensureFreeJobGrant_(email);
  appendTokenLedger_(email, 'free_job_used', 0, jobId,
    'Job published - posting unlimited free, first ' +
    FREE_JOB_RESPONSES + ' candidate direct connect free', 0, 0);
}
function listMyJobPostings_(s) {
  if (!READ_ONLY_ACTIONS_[CURRENT_ACTION_]) { try { expireFreeJobs_(); } catch (e) {} }
  var out = { jobs: readAll_('JobPostings', JOB_POSTING_FIELDS)
    .filter(function (j) { return emailMatchesAccount_(s, j.clientEmail); }) };
  if (s.role === 'client') { try { out.freeJob = freeJobState_(s.email, !READ_ONLY_ACTIONS_[CURRENT_ACTION_]); } catch (e2) {} }
  return out;
}

function listJobPostings_() {
  try { ensureFirstJobPosting_(); } catch (e) { /* listing still works */ }
  /* Security: public read sheet mutate nahi karega (expireFreeJobs
     login/owner path par chalta hai). */
  // Open jobs posted by the owner (HR World Prime) or approved clients.
  // Client email is never exposed to candidates/public.
  var teamEmails = {};
  try { readAll_('Users', USER_FIELDS).forEach(function(u){
    var r = storedRole_(u.role);
    if (r === 'hr' || r === 'freelancer') teamEmails[normEmail_(u.email)] = 1;
  }); } catch (e) {}
  /* 'Verified Employer' claim sirf tab jab CRM Clients me verificationStatus
     asal me Verified ho. Bina verify employer = sirf 'Employer'. */
  var verifiedEmails = {};
  try { readAll_('Clients', CLIENT_FIELDS).forEach(function(c){
    var vs = clean_(c.verificationStatus, 60).toLowerCase();
    if (vs === 'verified' || vs.indexOf('verified -') === 0 || vs.indexOf('verified:') === 0)
      verifiedEmails[normEmail_(c.email)] = 1;
  }); } catch (e2) {}
  var jobs = readAll_('JobPostings', JOB_POSTING_FIELDS)
    .filter(function(j){return clean_(j.status,30)==='Open';})
    .map(function(j){
      var em = normEmail_(j.clientEmail);
      /* Allowlist: salary/incentives/benefits/documents/screening
         questions/clientEmail public API se kabhi nahi jayenge. */
      var out = {};
      ['id','createdAt','company','title','department','description','skills',
       'qualification','experience','employmentType','workMode','location',
       'vacancies','workingDays','joiningTimeline','deadline','industry',
       'responsibilities','languages','noticePreference','interviewProcess','status']
        .forEach(function(k){ out[k] = j[k]; });
      var isHwp = OWNER_EMAILS.indexOf(em) >= 0 || !!teamEmails[em];
      out.verifiedEmployer = isHwp || !!verifiedEmails[em];
      out.postedBy = isHwp ? 'HR World Prime'
        : (verifiedEmails[em] ? 'Verified Employer' : 'Employer');
      return out;
    });
  jobs.sort(function(a,b){ return String(b.createdAt||'').localeCompare(String(a.createdAt||'')); });
  return { jobs: jobs };
}
function isCandidatePaymentProduct_(product) {
  // Candidate plan payments (Rs99 service / Rs399 Pro / Rs999 All) employer
  // payment nahi hain — inpar employer responses unlock nahi honge,
  // chahe candidate aur employer ka email ek hi kyun na ho.
  var p = clean_(product, 80);
  return p.indexOf('Candidate Service') === 0 || p.indexOf('Candidate Pro') === 0;
}
function clientHasVerifiedPayment_(email) {
  // Client job candidate ko tabhi dikhegi jab employer payment verified ho
  // (token-plan UPI payment owner-verify = PortalPayments Successful, amount > 0).
  // Candidate Rs99/399/999 payment isme count nahi hoti.
  return readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).some(function(x){
    return normEmail_(x.clientEmail) === normEmail_(email) &&
      clean_(x.status,30) === 'Successful' && Number(x.amount) > 0 &&
      !isCandidatePaymentProduct_(x.product);
  });
}
function ledgerNum_(v){ return Number(String(v==null?'':v).replace(/^'/,''))||0; } // safeCell_ negative numbers ko '-1 text banata hai
function planCreditBalance_(email, field){ return tokenLedgerRows_(email).reduce(function(a,x){return a+ledgerNum_(x[field]);},0); }
function jobPostCreditBalance_(email){ return planCreditBalance_(email,'jobPostCredits'); }
function unlockCreditBalance_(email){ return planCreditBalance_(email,'unlockCredits'); }
function clientHasOtherVerifiedPlan_(email){
  return readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).some(function(x){
    return normEmail_(x.clientEmail)===normEmail_(email) && clean_(x.status,30)==='Successful' && Number(x.amount)>299 && !isCandidatePaymentProduct_(x.product);
  });
}
function autoApprovePendingForClient_(email) {
  // Payment verified = paid client. Queue me pade uske response automatic
  // approve hokar direct client ko jate hain, owner ko kuch nahi karna.
  var myJobs = {};
  readAll_('JobPostings', JOB_POSTING_FIELDS).forEach(function (j) {
    if (normEmail_(j.clientEmail) === normEmail_(email)) myJobs[j.id] = 1;
  });
  var sh = sheet_('Applications'), rows = sh.getDataRange().getValues(), n = 0;
  var now = new Date().toISOString();
  for (var i = 1; i < rows.length; i++) {
    if (myJobs[rows[i][2]] &&
        clean_(rows[i][APPLICATION_FIELDS.indexOf('status')], 30) === 'Pending Approval') {
      sh.getRange(i + 1, APPLICATION_FIELDS.indexOf('status') + 1).setValue('Applied');
      sh.getRange(i + 1, APPLICATION_FIELDS.indexOf('approvedAt') + 1).setValue(now);
      sh.getRange(i + 1, APPLICATION_FIELDS.indexOf('approvedBy') + 1).setValue('auto-paid');
      sh.getRange(i + 1, APPLICATION_FIELDS.indexOf('updatedAt') + 1).setValue(now);
      n++;
    }
  }
  return n;
}
function activateClientJobsAfterPayment_(email) {
  try { autoApprovePendingForClient_(email); } catch (e) {}
  var credits = jobPostCreditBalance_(email), n = 0;
  var sh = sheet_('JobPostings'), rows = sh.getDataRange().getValues();
  var stCol = JOB_POSTING_FIELDS.indexOf('status') + 1;
  var upCol = JOB_POSTING_FIELDS.indexOf('updatedAt') + 1;
  for (var i = 1; i < rows.length; i++) {
    if (normEmail_(rows[i][2]) === normEmail_(email) &&
        clean_(rows[i][stCol-1],30) === 'Pending Payment') {
      if (credits <= 0 && !clientHasOtherVerifiedPlan_(email)) break;
      sh.getRange(i+1, stCol).setValue('Pending Review');
      sh.getRange(i+1, upCol).setValue(new Date().toISOString());
      sh.getRange(i+1, JOB_POSTING_FIELDS.indexOf('freeJob')+1).setValue('');
      sh.getRange(i+1, JOB_POSTING_FIELDS.indexOf('expiresAt')+1).setValue('');
      if (credits > 0) { appendTokenLedger_(email,'job_post_used',0,rows[i][0],'1 job post credit used - job submitted for owner review',-1,0); credits--; }
      n++;
    }
  }
  return n;
}
function postJob_(s, d) {
  if (s.role === 'client') publicRateLimit_('postjob', s.email, 50, 500); // spam job flood band, unlimited normal use chalega
  if (!clean_(d.title,120) || !clean_(d.location,100)) throw new Error('Job title and location are required.');
  try { expireFreeJobs_(); } catch (e) {}
  var now = new Date().toISOString();
  var isDraft = clean_(d.saveDraft,10) === '1';
  // Employer approval workflow (2026-12-21): Draft -> Submitted/Under
  // Review (Pending Review) -> owner Approved -> Published (Open).
  // Employer job bina owner approval public page par nahi dikhegi.
  // Job posting UNLIMITED hai (submit kitni bhi), rok sirf publish par.
  // Free-job slot owner approve par consume hoga, submit par nahi —
  // reject ho to slot waste nahi hoga.
  var freeJob = false, freeExpiresAt = '';
  var j = { id: Utilities.getUuid(), createdAt: now, clientEmail: normEmail_(s.email),
    company: (s.role === 'client'
      ? (readAll_('Clients', CLIENT_FIELDS).filter(function(x){return normEmail_(x.email)===normEmail_(s.email);})[0] || {}).company || clean_(d.company,120)
      : clean_(d.company,120) || 'HR World Prime'), title: clean_(d.title,120), department: clean_(d.department,80),
    description: clean_(d.description,1500), skills: clean_(d.skills,300), qualification: clean_(d.qualification,160),
    experience: clean_(d.experience,80), salary: clean_(d.salary,80), employmentType: clean_(d.employmentType,40),
    workMode: clean_(d.workMode,30), location: clean_(d.location,100), vacancies: clean_(d.vacancies,20),
    workingDays: clean_(d.workingDays,80), benefits: clean_(d.benefits,300), joiningTimeline: clean_(d.joiningTimeline,80),
    deadline: clean_(d.deadline,20), screeningQuestions: clean_(d.screeningQuestions,500),
    industry: clean_(d.industry,100), responsibilities: clean_(d.responsibilities,1200), incentives: clean_(d.incentives,300),
    languages: clean_(d.languages,160), noticePreference: clean_(d.noticePreference,80), interviewProcess: clean_(d.interviewProcess,500),
    documents: clean_(d.documents,300), state: clean_(d.state,80),
    /* Strict sequence (2026-12-23): Draft -> Under Review (Pending
       Review) -> Owner Approved (Approved) -> Published (Open).
       Employer/HR/freelancer ki job hamesha Under Review se shuru;
       sirf owner ki apni job owner khud publish karti hai. */
    status: isDraft ? 'Draft' : (s.role === 'owner' ? 'Open' : 'Pending Review'),
    freeJob: freeJob ? '1' : '', expiresAt: freeExpiresAt,
    updatedAt: now };
  /* Repeated click / double-submit guard: doPost global LockService se
     requests serialized hain; same employer ki same title+location job
     2 minute ke andar dobara aaye to duplicate vacancy nahi banegi,
     wahi job return hogi. Alag title/location = nayi job (unlimited). */
  if (s.role !== 'owner') {
    var dup = readAll_('JobPostings', JOB_POSTING_FIELDS).filter(function(x){
      return normEmail_(x.clientEmail) === normEmail_(s.email) &&
        clean_(x.title,120).toLowerCase() === j.title.toLowerCase() &&
        clean_(x.location,100).toLowerCase() === j.location.toLowerCase() &&
        clean_(x.status,30) === j.status &&
        Date.now() - (Date.parse(x.createdAt) || 0) < 120000;
    })[0];
    if (dup) return { job: dup, duplicate: true,
      freeJob: freeJobState_(s.email, false),
      message: 'This job was already submitted. It is ' +
        (dup.status === 'Draft' ? 'saved as a draft.' :
         'under review and will be published after HR World Prime approves it.') };
  }
  appendRow_('JobPostings', JOB_POSTING_FIELDS, j);
  if (j.status === 'Open') matchAutoForPosting_(j.id); // AI Matching auto-recommendations
  if (s.role !== 'owner' && !isDraft) {
    try {
      MailApp.sendEmail(NOTIFY_EMAIL,
        'Employer job submitted for review: ' + j.title + ' at ' + j.company,
        'A job was submitted for owner approval. It is NOT live yet.\n\n' +
        'Job: ' + j.title + '\nCompany: ' + j.company + '\nLocation: ' + j.location +
        '\nEmployer: ' + j.clientEmail + '\nJob ID: ' + j.id +
        '\nSubmitted: ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a') + ' IST' +
        '\n\nApprove or reject it in HWP AI HUB owner jobs (Employer Jobs - Approval Queue).');
    } catch (e) {}
  }
  return { job: j, jobPostCredits: s.role==='client' ? jobPostCreditBalance_(s.email) : '',
    freeJob: s.role==='client' ? freeJobState_(s.email, false) : null,
    message: j.status === 'Draft' ? 'Draft saved. Submit it for review from Manage Jobs when ready.'
    : j.status === 'Pending Review' ? 'Job submitted for review. It will be published after HR World Prime approves it. Job posting is unlimited and free; you can directly connect with the first 5 candidates free after publishing (responses come after HR World Prime approval).'
    : 'Job published and live. Responses: first 5 free after HR World Prime approval, after that payment opens more responses and direct connect. Paid clients get responses automatically.' };
}
/* Employer job edit (2026-12-23): employer sirf APNI job edit karega.
   Allowlist fields hi badlenge — id/clientEmail/company/status/freeJob/
   expiresAt input se kabhi nahi badlenge (source/package/HR contact is
   record me hai hi nahi, public list allowlist alag se band hai).
   Client edit ke baad job wapas Under Review (Pending Review) jayegi;
   owner approve bina publish nahi hogi. Draft edit + saveDraft = Draft. */
function updateMyJobPosting_(s, id, d) {
  if (s.role === 'client') publicRateLimit_('editjob', s.email, 50, 500);
  var EDITABLE = { title:120, department:80, description:1500, skills:300,
    qualification:160, experience:80, salary:80, employmentType:40,
    workMode:30, location:100, vacancies:20, workingDays:80, benefits:300,
    joiningTimeline:80, deadline:20, screeningQuestions:500, industry:100,
    responsibilities:1200, incentives:300, languages:160,
    noticePreference:80, interviewProcess:500, documents:300, state:80 };
  var sh = sheet_('JobPostings'), rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === id) {
    if (s.role !== 'owner' && normEmail_(rows[i][2]) !== normEmail_(s.email))
      throw new Error('Ye job aapki nahi hai.');
    var job = {};
    JOB_POSTING_FIELDS.forEach(function (f, k) { job[f] = rows[i][k]; });
    Object.keys(EDITABLE).forEach(function (f) {
      if (Object.prototype.hasOwnProperty.call(d, f)) job[f] = clean_(d[f], EDITABLE[f]);
    });
    if (!clean_(job.title, 120) || !clean_(job.location, 100))
      throw new Error('Job title and location are required.');
    var wasStatus = clean_(job.status, 30);
    /* Strict sequence: employer/team edit ke baad job wapas Under
       Review — Approved/Published content bina owner dobara dekhe
       live nahi rahega. Sirf owner edit status nahi badalta. */
    if (s.role !== 'owner')
      job.status = (clean_(d.saveDraft, 10) === '1' && wasStatus === 'Draft')
        ? 'Draft' : 'Pending Review';
    job.updatedAt = new Date().toISOString();
    Object.keys(EDITABLE).concat(['status', 'updatedAt']).forEach(function (f) {
      sh.getRange(i + 1, JOB_POSTING_FIELDS.indexOf(f) + 1).setValue(safeCell_(job[f]));
    });
    if (s.role !== 'owner' && job.status === 'Pending Review') {
      try {
        MailApp.sendEmail(NOTIFY_EMAIL,
          'Employer job edited - review needed: ' + job.title + ' at ' + job.company,
          'An employer edited a job. It is back Under Review and NOT live until approved.\n\n' +
          'Job: ' + job.title + '\nCompany: ' + job.company + '\nLocation: ' + job.location +
          '\nEmployer: ' + job.clientEmail + '\nJob ID: ' + job.id +
          '\nEdited: ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a') + ' IST' +
          '\n\nApprove or reject it in HWP AI HUB owner jobs (Employer Jobs - Approval Queue).');
      } catch (e) {}
    }
    return { job: job, status: job.status, updated: true,
      message: job.status === 'Draft' ? 'Draft updated.'
        : job.status === 'Pending Review'
        ? 'Job updated and sent for review. It will be published only after HR World Prime approves it.'
        : 'Job updated.' };
  }
  throw new Error('Job nahi mili.');
}
function updateJobPostingStatus_(s, id, status) {
  /* Strict sequence (2026-12-23): Draft -> Under Review (Pending
     Review) -> Owner Approved (Approved) -> Published (Open).
     Approve aur Publish sirf owner; employer/HR/freelancer khud
     approve/publish kabhi nahi kar sakte — backend enforce karta
     hai, sirf button hide nahi. Owner ki apni job owner khud
     publish karti hai. Paused (pehle published) job owner dobara
     publish kar sakti hai; employer/team ko re-review bhejna hoga. */
  status = clean_(status, 30);
  var sh = sheet_('JobPostings'), rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === id) {
    var jobEmail = normEmail_(rows[i][2]);
    var cur = clean_(rows[i][JOB_POSTING_FIELDS.indexOf('status')], 30);
    var isOwnerJob = OWNER_EMAILS.indexOf(jobEmail) >= 0;
    if (s.role !== 'owner' && !emailMatchesAccount_(s, jobEmail))
      throw new Error('Ye job aapki nahi hai.');
    var ok = false;
    if (s.role === 'owner') {
      if (status === 'Approved')
        ok = cur === 'Pending Review' || cur === 'Pending Payment';
      else if (status === 'Open')
        ok = isOwnerJob || cur === 'Approved' || cur === 'Paused';
      else if (status === 'Pending Review')
        ok = ['Draft','Rejected','Closed','Paused','Pending Payment'].indexOf(cur) >= 0;
      else if (['Paused','Closed','Rejected','Draft'].indexOf(status) >= 0)
        ok = cur !== status;
    } else {
      if (status === 'Pending Review')
        ok = ['Draft','Paused','Rejected','Closed','Pending Payment'].indexOf(cur) >= 0;
      else if (status === 'Draft')
        ok = cur === 'Pending Review';
      else if (status === 'Paused')
        ok = cur === 'Open';
      else if (status === 'Closed')
        ok = ['Draft','Pending Review','Approved','Open','Paused'].indexOf(cur) >= 0;
    }
    if (!ok) {
      if (s.role !== 'owner' && (status === 'Open' || status === 'Approved'))
        throw new Error('Only the owner can approve and publish a job. Please submit it for review; it will go live after owner approval.');
      if (s.role === 'owner' && status === 'Open' && !isOwnerJob &&
          (cur === 'Pending Review' || cur === 'Pending Payment'))
        throw new Error('Approve this job first (Owner Approved), then publish it.');
      throw new Error('Job status cannot change from ' + (cur || 'current') + ' to ' + status + '.');
    }
    var wasOpen = cur === 'Open';
    var jobFree = String(rows[i][JOB_POSTING_FIELDS.indexOf('freeJob')]) === '1';
    /* Owner publish (Approved -> Open) par employer ki pehli published
       job free-job mark hoti hai; slot yahi consume hota hai. */
    if (s.role === 'owner' && status === 'Open' && !jobFree && !isOwnerJob) {
      if (freeJobState_(jobEmail, true).available) {
        sh.getRange(i + 1, JOB_POSTING_FIELDS.indexOf('freeJob') + 1).setValue('1');
        useFreeJob_(jobEmail, id);
      }
    }
    sh.getRange(i + 1, JOB_POSTING_FIELDS.indexOf('status') + 1).setValue(status);
    sh.getRange(i + 1, JOB_POSTING_FIELDS.indexOf('updatedAt') + 1).setValue(new Date().toISOString());
    if (status === 'Open' && !wasOpen) matchAutoForPosting_(id); // publish par auto-recommendations
    return { updated: true, status: status,
      message: status === 'Approved' ? 'Owner approved. Publish it to make it live for candidates.'
        : status === 'Open' ? 'Job published and live for candidates.'
        : status === 'Pending Review' ? 'Job is under review. It will be published after owner approval.'
        : 'Job status updated to ' + status + '.' };
  }
  throw new Error('Job nahi mili.');
}
/* Applicant ka data pehle HR World Prime CRM me save hota hai, phir
   response aage jata hai. Duplicate check phone/email se: naya candidate
   CRM me add, purana update (applied note jud jata hai). */
function saveApplicantToCrm_(s, prof, job) {
  var email = normEmail_(s.email);
  var phone = normPhone_(prof && prof.phone) || normPhone_(phoneForEmail_(email));
  var now = new Date().toISOString();
  var noteLine = 'Applied: ' + clean_(job.title, 120) + ' @ ' +
    clean_(job.company || 'HR World Prime', 120) + ' (' + now.slice(0, 10) +
    ') [job:' + job.id + ']';
  var sh = sheet_('Candidates'), rows = sh.getDataRange().getValues();
  var emailIdx = CANDIDATE_FIELDS.indexOf('email');
  var phoneIdx = CANDIDATE_FIELDS.indexOf('phone');
  for (var i = 1; i < rows.length; i++) {
    var rowEmail = normEmail_(rows[i][emailIdx]);
    var rowPhone = normPhone_(rows[i][phoneIdx]);
    if ((email && rowEmail === email) || (phone && rowPhone === phone)) {
      // Purana candidate: khali field bharo, applied note jodo, update karo.
      var obj = {};
      CANDIDATE_FIELDS.forEach(function (f, j) { obj[f] = rows[i][j]; });
      if (!clean_(obj.name, 100)) obj.name = (prof && prof.name) || s.name || '';
      if (!normPhone_(obj.phone) && phone) obj.phone = phone;
      if (!normEmail_(obj.email) && email) obj.email = email;
      if (!clean_(obj.location, 80) && prof) obj.location = prof.location || '';
      if (!clean_(obj.profile, 100)) obj.profile = (prof && prof.profile) || job.title || '';
      if (!clean_(obj.experience, 60) && prof) obj.experience = prof.experience || '';
      if (!clean_(obj.resumeLink, 300) && prof) obj.resumeLink = prof.resumeLink || '';
      var notes = String(obj.notes || '');
      if (notes.indexOf('[job:' + job.id + ']') < 0)
        obj.notes = notes ? notes + '\n' + noteLine : noteLine;
      obj.updatedAt = now;
      sh.getRange(i + 1, 1, 1, CANDIDATE_FIELDS.length)
        .setValues([CANDIDATE_FIELDS.map(function (f) { return safeCell_(obj[f]); })]);
      return { candidateId: obj.id, created: false };
    }
  }
  var c = { id: Utilities.getUuid(), createdAt: now,
    name: clean_((prof && prof.name) || s.name, 100), phone: phone, email: email,
    location: clean_(prof && prof.location, 80),
    profile: clean_((prof && prof.profile) || job.title, 100),
    experience: clean_(prof && prof.experience, 60),
    currentSalary: clean_(prof && prof.currentSalary, 40),
    expectedSalary: clean_(prof && prof.expectedSalary, 40),
    resumeLink: safeHttpsUrl_(prof && prof.resumeLink),
    notes: noteLine, candidateSummary: (prof && prof.candidateSummary) || '',
    status: 'New', updatedAt: now, source: 'Job Application',
    placedCompany: '', joiningDate: '', placedSalary: '', serviceTillDate: '',
    addedAt: now, addedBy: 'Candidate (apply)', invoiceNo: '' };
  appendRow_('Candidates', CANDIDATE_FIELDS, c);
  try { autoFollowUp_('Candidate ko call karo: ' + c.name, 'Candidate', c.id, 'Job application'); } catch (e) {}
  return { candidateId: c.id, created: true };
}


/* ---- Candidate status timeline ----
   Har application ka pura safar candidate ko dikhta hai:
   Job Apply Done -> Mail Done -> HR ne dekha -> Resume Selected/Rejected/Hold
   -> Interview Call -> Interview Done -> Joining. History JSON me date/time. */
function appHistory_(raw) {
  try { var h = JSON.parse(raw || '[]'); return Array.isArray(h) ? h : []; } catch (e) { return []; }
}
function recordAppEvent_(appId, step, status, note) {
  var sh = sheet_('Applications'), rows = sh.getDataRange().getValues();
  var histIdx = APPLICATION_FIELDS.indexOf('statusHistory');
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === appId) {
    var h = appHistory_(rows[i][histIdx]);
    h.push({ step: step, status: status || '', at: new Date().toISOString(), note: clean_(note || '', 200) });
    sh.getRange(i + 1, histIdx + 1).setValue(JSON.stringify(h).slice(0, 8000));
    return true;
  }
  return false;
}
function setAppField_(appId, field, value) {
  var sh = sheet_('Applications'), rows = sh.getDataRange().getValues();
  var idx = APPLICATION_FIELDS.indexOf(field);
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === appId) {
    sh.getRange(i + 1, idx + 1).setValue(value); return true;
  }
  return false;
}
function markHrViewed_(appId) {
  var sh = sheet_('Applications'), rows = sh.getDataRange().getValues();
  var idx = APPLICATION_FIELDS.indexOf('hrViewedAt');
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === appId) {
    if (!rows[i][idx]) {
      sh.getRange(i + 1, idx + 1).setValue(new Date().toISOString());
      recordAppEvent_(appId, 'HR ne dekha', '', '');
    }
    return true;
  }
  return false;
}
function applyJob_(s, jobId) {
  publicRateLimit_('apply', s.email, 60, 1000); // mail/queue flood band
  try { expireFreeJobs_(); } catch (e) {}
  var job = readAll_('JobPostings', JOB_POSTING_FIELDS).filter(function(j){return j.id===jobId && clean_(j.status,30)==='Open';})[0];
  if (!job) throw new Error('This job is no longer open.');
  var dup = readAll_('Applications', APPLICATION_FIELDS).filter(function(a){return a.jobId===jobId && normEmail_(a.candidateEmail)===normEmail_(s.email) && clean_(a.status,30)!=='Withdrawn';})[0];
  if (dup) return { applied: true, already: true, status: dup.status, message: 'You have already applied for this job. Current status: ' + dup.status + '.' };
  var prof = null;
  try { prof = myCandidateProfile_(s); } catch (e) {}
  // Pehle CRM me save, phir response aage. Save fail = apply fail, saaf error.
  var crmSave = saveApplicantToCrm_(s, prof, job);
  var now = new Date().toISOString();
  // Final flow: FREE wale response pehle owner ki Response Queue me,
  // owner approve kare tab client ko. PAID client ke response automatic
  // direct client ko — owner ko beech me nahi padna.
  var posterRole = '';
  try { var pu = identityForEmail_(normEmail_(job.clientEmail)); posterRole = pu ? pu.role : ''; } catch (e2) {}
  var needsApproval = posterRole === 'client' &&
    !clientHasVerifiedPayment_(job.clientEmail);
  var appId = Utilities.getUuid();
  appendRow_('Applications', APPLICATION_FIELDS, { id: appId, createdAt: now, jobId: jobId,
    jobTitle: job.title, company: job.company, candidateEmail: normEmail_(s.email),
    candidateName: (prof && prof.name) || s.name || '',
    status: needsApproval ? 'Pending Approval' : 'Applied',
    updatedAt: now, source: 'Candidate Portal', candidateId: crmSave.candidateId });
  try { recordAppEvent_(appId, 'Job Apply Done', 'Applied', job.title + ' at ' + (job.company || 'HR World Prime')); } catch (e) {}
  // Mail Done: candidate ko confirmation + HR/client ko application mail.
  try {
    MailApp.sendEmail(normEmail_(s.email),
      'Application received: ' + job.title + ' - HR World Prime',
      'Namaste ' + ((prof && prof.name) || s.name || '') + ',\n\nAapki application ' +
      job.title + ' (' + (job.company || 'HR World Prime') + ') ke liye mil gayi hai.\n' +
      'Apna status AI Hub candidate dashboard me kabhi bhi dekhen: ' +
      'https://hrworldprime.github.io/HR-World-Prime-/ai-hub.html\n\nHR World Prime\nWhatsApp: 8700722831');
    var hrMail = normEmail_(job.clientEmail);
    if (hrMail && hrMail !== normEmail_(s.email)) {
      MailApp.sendEmail(hrMail,
        'New application: ' + job.title + ' - HR World Prime',
        'Ek naye candidate ne ' + job.title + ' ke liye apply kiya hai.\n' +
        'Response AI Hub dashboard me dekhen.\n\nHR World Prime\nWhatsApp: 8700722831');
    }
    setAppField_(appId, 'mailSentAt', new Date().toISOString());
    recordAppEvent_(appId, 'Mail Done', '', 'Confirmation mail bhej diya gaya');
  } catch (e) {}
  try { autoFollowUp_('Application screening: ' + job.title, 'Application', jobId, 'Job application'); } catch (e) {}
  return { applied: true, status: 'Applied', candidateId: crmSave.candidateId, crmSaved: true, message: 'Application submitted successfully for ' + job.title + ' at ' + (job.company || 'HR World Prime') + '.' };
}
/* Candidate profile: candidate sirf APNA record dekhe/edit kare (email match).
   Status, placed details, invoice number aur addedBy candidate change nahi kar sakta. */
function myCandidateRow_(s) {
  var rows = readAll_('Candidates', CANDIDATE_FIELDS)
    .filter(function(c){ return normEmail_(c.email) === normEmail_(s.email); });
  rows.sort(function(a,b){ return String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')); });
  return rows[0] || null;
}
function myCandidateProfile_(s) {
  var c = myCandidateRow_(s);
  if (!c) return { name: s.name || '', phone: phoneForEmail_(s.email) || '', email: normEmail_(s.email),
    location: '', profile: '', experience: '', currentSalary: '', expectedSalary: '', resumeLink: '', notes: '', candidateSummary: '', status: 'New', updatedAt: '' };
  return { name: c.name || '', phone: c.phone || '', email: normEmail_(c.email), location: c.location || '',
    profile: c.profile || '', experience: c.experience || '', currentSalary: c.currentSalary || '',
    expectedSalary: c.expectedSalary || '', resumeLink: '', resumeUploaded: !!clean_(c.resumeLink,10), notes: c.candidateSummary || '', candidateSummary: c.candidateSummary || '',
    status: c.status || 'New', updatedAt: c.updatedAt || c.createdAt || '',
    skills: c.skills || '', qualification: c.qualification || '',
    preferredLocation: c.preferredLocation || '', noticePeriod: c.noticePeriod || '',
    preferredMode: c.preferredMode || '', employmentType: c.employmentType || '',
    industry: c.industry || '', communicationSkills: c.communicationSkills || '',
    currentTitle: c.currentTitle || '' };
}
function updateMyCandidateProfile_(s, d) {
  var name = clean_(d.name, 100), profile = clean_(d.profile, 120), phone = normPhone_(d.phone);
  if (!name || !profile) throw new Error('Full name and job profile are required.');
  if (!phone) throw new Error('Enter a valid 10-digit phone / WhatsApp number.');
  var now = new Date().toISOString();
  var existing = myCandidateRow_(s);
  if (!existing) {
    var c = { id: Utilities.getUuid(), createdAt: now, name: name, phone: phone, email: normEmail_(s.email),
      location: clean_(d.location,80), profile: profile, experience: clean_(d.experience,60),
      currentSalary: clean_(d.currentSalary,40), expectedSalary: clean_(d.expectedSalary,40),
      resumeLink: safeHttpsUrl_(d.resumeLink), notes: '', candidateSummary: clean_(d.candidateSummary != null ? d.candidateSummary : d.notes,1500), status: 'New', updatedAt: now,
      source: 'Candidate Portal', placedCompany: '', joiningDate: '', placedSalary: '', serviceTillDate: '',
      addedAt: now, addedBy: 'Candidate (self)', invoiceNo: '',
      skills: clean_(d.skills,600), qualification: clean_(d.qualification,160),
      preferredLocation: clean_(d.preferredLocation,160), noticePeriod: clean_(d.noticePeriod,60),
      availability: clean_(d.availability,60), preferredMode: clean_(d.preferredMode,60),
      employmentType: clean_(d.employmentType,60), industry: clean_(d.industry,100),
      communicationSkills: clean_(d.communicationSkills,200), currentTitle: clean_(d.currentTitle,120) };
    appendRow_('Candidates', CANDIDATE_FIELDS, c);
  try { autoFollowUp_('Candidate ko call karo: ' + c.name, 'Candidate', c.id, 'Candidate registration'); } catch (e3) {}
    matchAutoForCandidate_(s.email);
    return myCandidateProfile_(s);
  }
  var sh = sheet_('Candidates'), rows = sh.getDataRange().getValues();
  var editable = { name: name, phone: phone, location: clean_(d.location,80), profile: profile,
    experience: clean_(d.experience,60), currentSalary: clean_(d.currentSalary,40),
    expectedSalary: clean_(d.expectedSalary,40),
    resumeLink: safeHttpsUrl_(d.resumeLink) || (existing.resumeLink || ''),
    candidateSummary: clean_(d.candidateSummary != null ? d.candidateSummary : d.notes,1500), updatedAt: now,
    skills: clean_(d.skills,600), qualification: clean_(d.qualification,160),
    preferredLocation: clean_(d.preferredLocation,160), noticePeriod: clean_(d.noticePeriod,60),
    availability: clean_(d.availability,60), preferredMode: clean_(d.preferredMode,60),
    employmentType: clean_(d.employmentType,60), industry: clean_(d.industry,100),
    communicationSkills: clean_(d.communicationSkills,200), currentTitle: clean_(d.currentTitle,120) };
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === existing.id) {
    Object.keys(editable).forEach(function(f){
      sh.getRange(i + 1, CANDIDATE_FIELDS.indexOf(f) + 1).setValue(safeCell_(editable[f]));
    });
    matchAutoForCandidate_(s.email);
    return myCandidateProfile_(s);
  }
  throw new Error('Profile record not found. Please contact HR World Prime on 8700722831.');
}
function withdrawApplication_(s, id) {
  var sh = sheet_('Applications'), rows = sh.getDataRange().getValues();
  var emailIdx = APPLICATION_FIELDS.indexOf('candidateEmail'), statusIdx = APPLICATION_FIELDS.indexOf('status');
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === id) {
    if (normEmail_(rows[i][emailIdx]) !== normEmail_(s.email)) throw new Error('This application does not belong to your account.');
    var st = clean_(rows[i][statusIdx], 30);
    if (['Withdrawn','Rejected','Hired','Joined'].indexOf(st) >= 0)
      throw new Error('This application can no longer be withdrawn (status: ' + st + ').');
    sh.getRange(i + 1, statusIdx + 1).setValue('Withdrawn');
    sh.getRange(i + 1, APPLICATION_FIELDS.indexOf('updatedAt') + 1).setValue(new Date().toISOString());
    try { recordAppEvent_(id, 'Application Withdrawn', 'Withdrawn', 'Candidate ne khud withdraw kiya'); } catch (e) {}
    return { withdrawn: true, status: 'Withdrawn' };
  }
  throw new Error('Application not found.');
}
/* ---- Owner Response Queue ----
   Candidate response pehle owner ke paas, approve ke baad client ko.
   5 free count approve hone par ginta hai. */
function listResponseQueue_() {
  var jobs = {};
  readAll_('JobPostings', JOB_POSTING_FIELDS).forEach(function (j) { jobs[j.id] = j; });
  var pending = readAll_('Applications', APPLICATION_FIELDS)
    .filter(function (a) { return clean_(a.status, 30) === 'Pending Approval'; });
  var candByEmail = {};
  if (pending.length) {
    var want = {};
    pending.forEach(function (a) { want[normEmail_(a.candidateEmail)] = 1; });
    readAll_('Candidates', CANDIDATE_FIELDS).forEach(function (c) {
      var em = normEmail_(c.email);
      if (em && want[em] && !candByEmail[em]) candByEmail[em] = c;
    });
  }
  // Har client ke approved free count, taaki owner ko pata ho ye response
  // free 5 me jayega ya payment ke baad khulega.
  var approvedByClient = {};
  readAll_('Applications', APPLICATION_FIELDS).forEach(function (a) {
    var j = jobs[a.jobId];
    if (j && ['Withdrawn','Pending Approval','Owner Rejected'].indexOf(clean_(a.status,30)) < 0) {
      var em = normEmail_(j.clientEmail);
      approvedByClient[em] = (approvedByClient[em] || 0) + 1;
    }
  });
  var queue = pending.map(function (a) {
    var j = jobs[a.jobId] || {};
    var c = candByEmail[normEmail_(a.candidateEmail)];
    var pv = c ? candidatePreview_(c) : null;
    var clientEmail = normEmail_(j.clientEmail);
    var approvedSoFar = approvedByClient[clientEmail] || 0;
    return { id: a.id, createdAt: a.createdAt, jobId: a.jobId,
      jobTitle: a.jobTitle, company: a.company || j.company || '',
      clientEmail: clientEmail, freeJob: String(j.freeJob) === '1',
      candidateName: a.candidateName,
      candidateEmail: a.candidateEmail,
      phone: c ? clean_(c.phone, 20) : '',
      location: pv ? pv.location : '', skills: pv ? pv.skills : '',
      profile: pv ? pv.profile : '', experience: pv ? pv.experience : '',
      status: a.status,
      candidateId: a.candidateId || '',
      freeSlot: approvedSoFar < FREE_JOB_RESPONSES
        ? 'Free ' + (approvedSoFar + 1) + '/5' : '5 free pure — payment ke baad khulega' };
  });
  queue.sort(function (a, b) {
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
  // Owner ko dikhe kisne kis job par apply kiya (paid direct bhi).
  var recent = readAll_('Applications', APPLICATION_FIELDS).slice(0, 50).map(function (a) {
    var j = jobs[a.jobId] || {};
    return { id: a.id, createdAt: a.createdAt, candidateName: a.candidateName,
      candidateId: a.candidateId || '', jobTitle: a.jobTitle,
      company: a.company || j.company || '', clientEmail: normEmail_(j.clientEmail),
      status: a.status, approvedAt: a.approvedAt || '' };
  });
  return { queue: queue, pendingCount: queue.length, recent: recent };
}
function decideResponse_(s, id, approve) {
  var sh = sheet_('Applications'), rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === id) {
    var st = clean_(rows[i][APPLICATION_FIELDS.indexOf('status')], 30);
    if (st !== 'Pending Approval')
      throw new Error('Ye response queue me nahi hai (status: ' + st + ').');
    var now = new Date().toISOString();
    sh.getRange(i + 1, APPLICATION_FIELDS.indexOf('status') + 1)
      .setValue(approve ? 'Applied' : 'Owner Rejected');
    sh.getRange(i + 1, APPLICATION_FIELDS.indexOf('updatedAt') + 1).setValue(now);
    if (approve) {
      try { markHrViewed_(id); } catch (e) {}
      sh.getRange(i + 1, APPLICATION_FIELDS.indexOf('approvedAt') + 1).setValue(now);
      sh.getRange(i + 1, APPLICATION_FIELDS.indexOf('approvedBy') + 1)
        .setValue(normEmail_(s.email));
    }
    return { id: id, approved: !!approve,
      status: approve ? 'Applied' : 'Owner Rejected',
      message: approve ? 'Response approve ho gaya, ab client ko dikhega.'
                       : 'Response reject ho gaya, client ko nahi jayega.' };
  }
  throw new Error('Response nahi mila.');
}

function listJobApplications_(s) {
  if (!READ_ONLY_ACTIONS_[CURRENT_ACTION_]) { try { expireFreeJobs_(); } catch (e) {} }
  var myJobs = {}, freeJobIds = {};
  readAll_('JobPostings', JOB_POSTING_FIELDS).forEach(function(j){
    if (normEmail_(j.clientEmail) === normEmail_(s.email)) {
      myJobs[j.id] = 1;
      if (String(j.freeJob) === '1') freeJobIds[j.id] = 1;
    }
  });
  // Client ko pending response nahi dikhta: sirf owner-approved jate hain.
  var apps = readAll_('Applications', APPLICATION_FIELDS)
    .filter(function(a){ return myJobs[a.jobId] &&
      ['Pending Approval','Owner Rejected'].indexOf(clean_(a.status,30)) < 0; });
  // Client ne applications kholi = HR ne dekha (candidate timeline me dikhega).
  apps.forEach(function(a){ if (!a.hrViewedAt) { try { markHrViewed_(a.id); a.hrViewedAt = new Date().toISOString(); } catch (e) {} } });
  // Candidate city/skills (number kabhi nahi) applicant email se match.
  var candByEmail = {};
  if (apps.length) {
    var want = {};
    apps.forEach(function(a){ want[normEmail_(a.candidateEmail)] = 1; });
    readAll_('Candidates', CANDIDATE_FIELDS).forEach(function(c){
      var em = normEmail_(c.email);
      if (em && want[em] && !candByEmail[em]) candByEmail[em] = c;
    });
  }
  // Free job: pehle 5 candidate se client DIRECT connect kar sakta hai
  // free me (naam/city/skills + number/email/resume, Call/WhatsApp).
  // 6th response/connect se payment verified hone par hi dikhega.
  // Candidate search se number unlock hamesha payment se hi hota hai.
  var paid = clientHasVerifiedPayment_(s.email);
  // Pehle 5 approved response free (saari jobs milakar), 6th se payment.
  var freeRank = {};
  apps.slice().sort(function(a,b){
      return String(a.approvedAt||a.createdAt||'').localeCompare(String(b.approvedAt||b.createdAt||''));
    }).forEach(function(a){
      if (clean_(a.status,30) !== 'Withdrawn')
        freeRank[a.id] = (freeRank._n = (freeRank._n || 0) + 1);
    });
  var out = apps.map(function(a){
    var c = candByEmail[normEmail_(a.candidateEmail)];
    var pv = c ? candidatePreview_(c) : null;
    var lockedResp = !!(!paid && (freeRank[a.id] || 0) > FREE_JOB_RESPONSES);
    if (lockedResp) return { id:a.id, createdAt:a.createdAt, jobId:a.jobId, jobTitle:a.jobTitle,
      candidateName:'Locked Response', location:'', skills:'', profile:'', experience:'',
      status:a.status, interviewDate:'', interviewer:'', joiningDate:'',
      source:a.source||'Portal', updatedAt:a.updatedAt||'', lockedResponse:true,
      freeResponse:false,
      message:'Free 5 responses pure ho gaye. Payment ke baad ye response dikhega.' };
    // Direct connect: free ke pehle 5, aur paid client ke saare response.
    var direct = !!(paid || ((freeRank[a.id] || 0) >= 1 &&
      (freeRank[a.id] || 0) <= FREE_JOB_RESPONSES));
    return { id:a.id, createdAt:a.createdAt, jobId:a.jobId, jobTitle:a.jobTitle,
      candidateName:a.candidateName,
      location: pv ? pv.location : '', skills: pv ? pv.skills : '',
      profile: pv ? pv.profile : '', experience: pv ? pv.experience : '',
      candidateId: pv ? pv.candidateId : '',
      directConnect: direct,
      phone: direct && c ? clean_(c.phone, 20) : '',
      email: direct && c ? clean_(c.email, 120) : '',
      resume: '', resumeAvailable: !!(direct && c && clean_(c.resumeLink, 10)),
      status:a.status, interviewDate:a.interviewDate||'', interviewer:a.interviewer||'',
      joiningDate:a.joiningDate||'', source:a.source||'Portal', updatedAt:a.updatedAt||'',
      lockedResponse:false, freeResponse: (freeRank[a.id] || 0) <= FREE_JOB_RESPONSES };
  });
  var st = null;
  try { st = freeJobState_(s.email, true); } catch (e2) {}
  return { applications: out, freeJob: st,
    freeResponses: st ? { total: st.responsesTotal, used: st.responsesUsed,
      remaining: st.responsesRemaining, received: st.responsesReceived,
      locked: st.responsesLocked } : null };
}
function candidatePreview_(c) {
  var notes = String(c.notes || '');
  function pick(label){ var m = notes.match(new RegExp(label + '\\s*:[ ]*([^\\n|]+)','i')); return m ? clean_(m[1],160) : ''; }
  // Profile fields pehle; notes se sirf labeled candidate-profile data
  // (Skills:/Qualification:) fallback hai — internal note ka free text kabhi nahi.
  var skills = clean_(c.skills, 600) || pick('Skills') || pick('Key Skills') || pick('Skill Set') || pick('Skills & Expertise') || pick('Skill');
  if (!skills) { var sm = notes.match(/skill[^:\n]*:[ ]*([^\n]+)/i); if (sm) skills = clean_(sm[1],160); }
  var edu = clean_(c.qualification, 160) || pick('Qualification') || pick('Education');
  if (!edu) { var dm = notes.match(/\b(B\.?\s?Com|M\.?\s?Com|B\.?\s?Tech|M\.?\s?Tech|MBA|BBA|BCA|MCA|B\.?\s?Sc|M\.?\s?Sc|B\.?\s?Pharm|D\.?\s?Pharm|GNM|ANM|ITI|Diploma|12th(\s?pass)?|10th(\s?pass)?|Post\s?Graduate|Graduate)\b/i); if (dm) edu = clean_(dm[0],40); }
  var upd = c.updatedAt || c.addedAt || c.createdAt || '';
  return { candidateId: c.id, code: 'HWP-CAND-' + String(c.id).slice(0,6).toUpperCase(),
    name: stripContact_(clean_(c.name,100)),
    profile: stripContact_(clean_(c.profile,120)), location: stripContact_(clean_(c.location,80)), experience: stripContact_(clean_(c.experience,60)),
    currentCompany: stripContact_(pick('Current company') || pick('Current Company')),
    currentSalary: stripContact_(clean_(c.currentSalary,40)),
    expectedSalary: stripContact_(clean_(c.expectedSalary,40)), skills: stripContact_(skills || clean_(c.profile,120)),
    qualification: stripContact_(edu), education: stripContact_(edu),
    headline: stripContact_(clean_(c.candidateSummary, 300)), // internal notes ka Summary/Headline leak nahi hoga
    workMode: stripContact_(pick('Work mode')), notice: stripContact_(pick('Notice/Joining') || pick('Notice period') || pick('Notice Period')),
    languages: stripContact_(pick('Languages')),
    availability: stripContact_(pick('Availability')), preferredLocation: stripContact_(pick('Preferred location')),
    industry: stripContact_(pick('Industry')), resumeAvailable: !!clean_(c.resumeLink,10),
    updatedAt: upd, lastActive: String(upd).slice(0,10), locked: true,
    consentVerified: candidateConsentState_(c) === 'yes',
    proBadge: !!activeProEmails_()[normEmail_(c.email)], profileBoost: !!activeProEmails_()[normEmail_(c.email)],
    phone: 'Locked 🔒', email: 'Locked 🔒', resume: 'Locked 🔒' };
}
/* Real candidates shown ONLY in the company-registration response,
   i.e. after registration is done. Original name, location and skills
   are shown; phone, email and resume stay hidden until paid unlock.
   No sample/fake candidates are ever returned. */
function registrationCandidatePreview_(requirement, location, industry) {
  var stop = {the:1,and:1,for:1,with:1,needed:1,need:1,required:1,requirement:1,profiles:1,profile:1,candidates:1,candidate:1,hiring:1,staff:1,jobs:1,job:1,india:1};
  var tokens = (String(requirement || '') + ' ' + String(industry || '')).toLowerCase()
    .split(/[^a-z0-9]+/).filter(function(t){ return t.length > 2 && !stop[t]; });
  var locTokens = String(location || '').toLowerCase()
    .split(/[^a-z0-9]+/).filter(function(t){ return t.length > 2 && !stop[t]; });
  // Cheap scoring first (no per-row preview build over the full CRM),
  // then build locked previews only for the best matches.
  var scored = [];
  readAll_('Candidates', CANDIDATE_FIELDS).forEach(function(c){
    if (['Placed','Rejected'].indexOf(clean_(c.status,30)) >= 0) return;
    if (!clean_(c.name,100)) return;
    if (candidateConsentState_(c) === 'no') return; // explicit consent refusal: preview me kabhi nahi
    var hay = [c.profile, c.location, c.experience].join(' ').toLowerCase();
    var notes = String(c.notes || '');
    var score = 0;
    if (activeProEmails_()[normEmail_(c.email)]) score += 100; // HWP Pro profile boost: recruiter search me upar
    if (candidateConsentState_(c) === 'yes') score += 4; // consent-recorded candidates pehle
    if (clean_(c.location,80)) score += 5;               // city wale pehle
    if (clean_(c.profile,120)) score += 2;
    if (clean_(c.experience,60)) score += 1;
    if (/skills?\s*:/i.test(notes)) score += 4;
    if (/(qualification|education)\s*:/i.test(notes) || /\b(B\.?\s?Com|M\.?\s?Com|B\.?\s?Tech|M\.?\s?Tech|MBA|BBA|BCA|MCA|B\.?\s?Sc|M\.?\s?Sc|B\.?\s?Pharm|GNM|ANM|ITI|Diploma|Graduate)\b/i.test(notes)) score += 4;
    locTokens.forEach(function(t){ if (hay.indexOf(t) >= 0) score += 6; });
    tokens.forEach(function(t){
      if (hay.indexOf(t) >= 0) score += 3;
      else if (notes.toLowerCase().indexOf(t) >= 0) score += 2;
    });
    scored.push({ c: c, score: score, upd: String(c.updatedAt || c.addedAt || c.createdAt || '') });
  });
  scored.sort(function(a,b){
    if (b.score !== a.score) return b.score - a.score;
    return b.upd.localeCompare(a.upd);
  });
  // Pura data: pehla page 12, total pura count. Baki pages client
  // dashboard par Next/Previous se (login ke baad, search pagination).
  return { candidates: scored.slice(0,12).map(function(x){
    var pv = candidatePreview_(x.c);
    if (!pv.location) pv.location = 'India';
    return pv;
  }), total: scored.length, page: 1, pageSize: 12 };
}
function expYears_(v){ var t=String(v||'').toLowerCase(); if(t.indexOf('fresher')>=0) return 0; var m=t.match(/([0-9]+(\.[0-9]+)?)/); return m?parseFloat(m[1]):null; }
function salaryNum_(v){ var t=String(v||'').toLowerCase().replace(/,/g,''); var m=t.match(/([0-9]+(\.[0-9]+)?)\s*(k|lakh|lac|l)?/); if(!m) return null; var n=parseFloat(m[1]); if(m[3]==='k') n*=1000; if(m[3]&&m[3]!=='k') n*=100000; return n; }
function searchCandidatePreviews_(d, s) {
  if (s) publicRateLimit_('candsearch', s.email, 600, 5000); // pura data dikhega, bot-scraping rukegi
  if (/@/.test(String(d.q || '')) || (String(d.q || '').replace(/\D/g, '').length >= 7))
    throw new Error('Search by profile, skill or city. Contact details unlock after payment.');
  function lc(v,n){ return clean_(v,n||120).toLowerCase(); }
  var q=lc(d.q,100), loc=lc(d.location,80), state=lc(d.state,80), pref=lc(d.preferredLocation,80),
      profile=lc(d.profile,80), qual=lc(d.qualification,80), notice=lc(d.notice,40), mode=lc(d.workMode,40),
      lang=lc(d.language,40), industry=lc(d.industry,80), band=clean_(d.experienceBand,20),
      skillMode=clean_(d.skillMode,10)==='OR'?'OR':'AND',
      skills=lc(d.skills,200).split(',').map(function(x){return x.trim();}).filter(Boolean),
      salMax=parseFloat(d.salaryMax)||0, recentDays=parseInt(d.recentDays,10)||0,
      resumeOnly=clean_(d.resumeAvailable,10)==='1';
  var rows = readAll_('Candidates', CANDIDATE_FIELDS).filter(function(c){
    if (['Placed','Rejected'].indexOf(clean_(c.status,30))>=0) return false;
    if (candidateConsentState_(c) === 'no') return false; // explicit consent refusal: preview me kabhi nahi
    var pv=candidatePreview_(c);
    var hay=stripContact_([c.profile,c.location,c.experience,pv.skills,pv.qualification,pv.currentCompany,pv.industry,pv.languages].join(' ')).toLowerCase(); // raw internal notes search se probe nahi honge
    if(q && hay.indexOf(q)<0) return false;
    if(profile && String(c.profile||'').toLowerCase().indexOf(profile)<0) return false;
    if(loc && String(c.location||'').toLowerCase().indexOf(loc)<0) return false;
    if(state && hay.indexOf(state)<0) return false;
    if(pref && (pv.preferredLocation+' '+c.location).toLowerCase().indexOf(pref)<0) return false;
    if(qual && stripContact_(pv.qualification).toLowerCase().indexOf(qual)<0) return false;
    if(notice && (pv.notice+' '+pv.availability).toLowerCase().indexOf(notice)<0) return false;
    if(mode && pv.workMode.toLowerCase().indexOf(mode)<0) return false;
    if(lang && stripContact_(pv.languages).toLowerCase().indexOf(lang)<0) return false;
    if(industry && hay.indexOf(industry)<0) return false;
    if(resumeOnly && !pv.resumeAvailable) return false;
    if(skills.length){ var hits=skills.filter(function(k){return hay.indexOf(k)>=0;}).length;
      if(skillMode==='AND' ? hits<skills.length : hits===0) return false; }
    if(band){ var y=expYears_(c.experience); if(y===null) return false;
      var r={'Fresher':[0,0],'0-1':[0,1],'1-3':[1,3],'3-5':[3,5],'5-10':[5,10],'10+':[10,999]}[band];
      if(r && (y<r[0] || y>r[1])) return false; }
    if(salMax){ var sn=salaryNum_(c.expectedSalary); if(sn===null || sn>salMax) return false; }
    if(recentDays){ var t=Date.parse(pv.updatedAt); if(!t || Date.now()-t>recentDays*86400000) return false; }
    return true;
  }).map(candidatePreview_);
  var sort=clean_(d.sort,30);
  var proFirst=function(a,b){return (b.proBadge?1:0)-(a.proBadge?1:0);}; // HWP Pro profile boost
  if(sort==='salaryLow') rows.sort(function(a,b){return proFirst(a,b)||((salaryNum_(a.expectedSalary)||9e9)-(salaryNum_(b.expectedSalary)||9e9));});
  else if(sort==='expHigh') rows.sort(function(a,b){return proFirst(a,b)||((expYears_(b.experience)||0)-(expYears_(a.experience)||0));});
  else if(sort==='recent') rows.sort(function(a,b){return proFirst(a,b)||String(b.updatedAt).localeCompare(String(a.updatedAt));});
  else rows.sort(function(a,b){return proFirst(a,b)||String(b.updatedAt).localeCompare(String(a.updatedAt));});
  var total=rows.length, page=Math.max(1,parseInt(d.page,10)||1), size=Math.min(50,Math.max(6,parseInt(d.pageSize,10)||12));
  return { candidates: rows.slice((page-1)*size,page*size), total: total, page: page, pageSize: size };
}
function myClientProfile_(s){
  var c=readAll_('Clients',CLIENT_FIELDS).filter(function(x){return emailMatchesAccount_(s,x.email);})[0]||{};
  var fullProfile = !s.accessId || clientHasPermission_(s, 'editProfile');
  return { profile:{ clientId:fullProfile?(c.id||''):'', company:c.company||s.company||'', contactPerson:c.contactPerson||'', phone:fullProfile?(c.phone||''):'', email:fullProfile?(c.email||s.email):'',
    location:c.location||'', requirement:c.requirement||'', industry:c.industry||'', status:c.status||'Lead',
    website:c.website||'', servicesRequired:c.servicesRequired||'', syncStatus:c.syncStatus||'Synced',
    verificationStatus:c.verificationStatus||'Pending HWP review',
    verificationPending:employerVerificationState_(s).pending,
    lastInvoiceNo:fullProfile?(c.lastInvoiceNo||''):'', lastPurchase:fullProfile?(c.lastPurchase||''):'',
    lastPaymentAt:fullProfile?(c.lastPaymentAt||''):'', purchaseHistory:fullProfile?(c.purchaseHistory||''):'' } };
}
function updateMyClientProfile_(s,d){
  var sh=sheet_('Clients'), rows=sh.getDataRange().getValues(), now=new Date().toISOString();
  var allowed={company:120,contactPerson:100,location:100,requirement:200,industry:100,website:200,servicesRequired:120};
  for(var i=1;i<rows.length;i++) if(normEmail_(rows[i][CLIENT_FIELDS.indexOf('email')])===normEmail_(s.email)){
    Object.keys(allowed).forEach(function(k){ if(d[k]!=null && clean_(d[k],allowed[k]))
      sh.getRange(i+1,CLIENT_FIELDS.indexOf(k)+1).setValue(clean_(d[k],allowed[k])); });
    sh.getRange(i+1,CLIENT_FIELDS.indexOf('syncStatus')+1).setValue('Synced');
    sh.getRange(i+1,CLIENT_FIELDS.indexOf('updatedAt')+1).setValue(now);
    return { updated:true, syncStatus:'Synced' };
  }
  throw new Error('Company profile nahi mili. Pehle company register karo.');
}
function updateApplicationStatus_(s,d,isOwner){
  var status=clean_(d.status,40);
  if(APPLICATION_STATUSES.indexOf(status)<0) throw new Error('Invalid application status.');
  var myJobs={}; readAll_('JobPostings',JOB_POSTING_FIELDS).forEach(function(j){ if(normEmail_(j.clientEmail)===normEmail_(s.email)) myJobs[j.id]=1; });
  var sh=sheet_('Applications'), rows=sh.getDataRange().getValues();
  for(var i=1;i<rows.length;i++) if(rows[i][0]===clean_(d.id,80)){
    if(!isOwner && !myJobs[rows[i][2]]) throw new Error('Ye application aapki job ki nahi hai.');
    var curSt = clean_(rows[i][APPLICATION_FIELDS.indexOf('status')],30);
    if(!isOwner && (curSt==='Pending Approval' || curSt==='Owner Rejected'))
      throw new Error('Ye response abhi available nahi hai.');
    var nowIso = new Date().toISOString();
    sh.getRange(i+1,APPLICATION_FIELDS.indexOf('status')+1).setValue(status);
    sh.getRange(i+1,APPLICATION_FIELDS.indexOf('updatedAt')+1).setValue(nowIso);
    if(d.interviewDate) sh.getRange(i+1,APPLICATION_FIELDS.indexOf('interviewDate')+1).setValue(clean_(d.interviewDate,30));
    if(d.joiningDate) sh.getRange(i+1,APPLICATION_FIELDS.indexOf('joiningDate')+1).setValue(clean_(d.joiningDate,30));
    if(status==='Joined' && !rows[i][APPLICATION_FIELDS.indexOf('joiningDate')] && !d.joiningDate)
      sh.getRange(i+1,APPLICATION_FIELDS.indexOf('joiningDate')+1).setValue(nowIso.slice(0,10));
    if(d.feedback) sh.getRange(i+1,APPLICATION_FIELDS.indexOf('feedback')+1).setValue(clean_(d.feedback,500));
    try { markHrViewed_(rows[i][0]); } catch (e) {}
    // Candidate timeline step mapping
    var step = status;
    if (['Shortlisted','Selected','Offer Released','Hired'].indexOf(status) >= 0) step = 'Resume Selected';
    else if (status === 'Rejected') step = 'Resume Rejected';
    else if (status === 'On Hold') step = 'Resume Hold';
    else if (status === 'Interview Scheduled') step = 'Interview Call';
    else if (status === 'Interview Done') step = 'Interview Done';
    else if (status === 'Joined') step = 'Joining';
    else if (status === 'Under Review') step = 'HR ne dekha';
    try { recordAppEvent_(rows[i][0], step, status,
      (d.interviewDate ? 'Interview: ' + clean_(d.interviewDate,30) + ' ' : '') +
      (d.joiningDate ? 'Joining: ' + clean_(d.joiningDate,30) : '')); } catch (e) {}
    return { updated:true, status:status };
  }
  throw new Error('Application nahi mili.');
}
function tokenLedgerRows_(email){ var em=normEmail_(email);
  var ownerAcct=OWNER_EMAILS.indexOf(em)>=0;
  return readAll_('TokenLedger',TOKEN_LEDGER_FIELDS).filter(function(x){
    var xe=normEmail_(x.clientEmail);
    return xe===em || (ownerAcct && OWNER_EMAILS.indexOf(xe)>=0); }); }
function tokenBalance_(email){ return tokenLedgerRows_(email).reduce(function(a,x){return a+ledgerNum_(x.tokens);},0); }
function appendTokenLedger_(email,type,tokens,reference,note,jobPostCredits,unlockCredits){
  var bal=tokenBalance_(email)+tokens, now=new Date().toISOString();
  var row={id:Utilities.getUuid(),createdAt:now,clientEmail:normEmail_(email),type:type,tokens:tokens,balanceAfter:bal,reference:clean_(reference,120),note:clean_(note,300),jobPostCredits:Number(jobPostCredits)||0,unlockCredits:Number(unlockCredits)||0};
  appendRow_('TokenLedger',TOKEN_LEDGER_FIELDS,row); return row;
}
function grantLoginToken_(email){
  var rows=tokenLedgerRows_(email).filter(function(x){return x.type==='login_free';});
  var last=rows.length?Date.parse(rows[rows.length-1].createdAt):0, now=Date.now();
  if(!last || now-last>=TOKEN_FREE_INTERVAL_MS){
    appendTokenLedger_(email,'login_free',TOKEN_LOGIN_FREE,'login','Login free token (48 hours me ek baar)');
    return {granted:TOKEN_LOGIN_FREE,balance:tokenBalance_(email),message:'Login par 1 token free mila. Wallet balance: '+tokenBalance_(email)+' tokens.'};
  }
  return {granted:0,balance:tokenBalance_(email),nextFreeAt:new Date(last+TOKEN_FREE_INTERVAL_MS).toISOString(),
    message:'Free login token 48 hours baad next login par milega. Wallet balance: '+tokenBalance_(email)+' tokens.'};
}
function myTokenWallet_(s){
  var rows=tokenLedgerRows_(s.email), free=rows.filter(function(x){return x.type==='login_free';});
  var last=free.length?Date.parse(free[free.length-1].createdAt):0;
  return {balance:tokenBalance_(s.email),credits:tokenBalance_(s.email),jobPostCredits:jobPostCreditBalance_(s.email),unlockCredits:unlockCreditBalance_(s.email),plans:TOKEN_PLANS,unlockCost:TOKEN_UNLOCK_COST,loginFree:TOKEN_LOGIN_FREE,upiId:UPI_ID,
    freeJob: s.role==='client' ? freeJobState_(s.email, !READ_ONLY_ACTIONS_[CURRENT_ACTION_]) : null,
    nextFreeAt:last?new Date(last+TOKEN_FREE_INTERVAL_MS).toISOString():'',
    ledger:rows.slice(-50).reverse()};
}
function requestTokenPlan_(s,amount){
  amount=Number(amount);
  var plan=TOKEN_PLANS.filter(function(p){return p.amount===amount;})[0];
  if(!plan) throw new Error('Invalid token plan.');
  var now=new Date().toISOString(), id=Utilities.getUuid();
  appendRow_('PortalPayments',PORTAL_PAYMENT_FIELDS,{id:id,createdAt:now,clientEmail:normEmail_(s.email),candidateId:'',
    product:plan.amount===299 ? 'Starter Hiring Plan Rs299 = Unlimited Job Posts + 30 Credits + 10 Candidate Resume & Number Unlocks' : 'Token plan Rs'+plan.amount+' = '+plan.tokens+' tokens',amount:plan.amount,status:'Pending',
    gateway:'UPI ('+UPI_ID+') - manual verify',gatewayRef:'',updatedAt:now,tokens:plan.tokens,utr:'',proofNote:''});
  return {paymentId:id,plan:plan,upiId:UPI_ID,upiLink:upiLink_(plan.amount,'HWP'+plan.amount+'-'+id.slice(0,8)),
    message:'Pay Rs'+plan.amount+' via UPI to '+UPI_ID+', then submit your UTR and send the payment screenshot on WhatsApp 8700722831. '+(plan.amount===299?'Your 30 credits and 10 candidate resume & number unlocks are activated only after HR World Prime verifies the payment. Job posting is unlimited and free; payment opens responses beyond the first 5.':'Tokens are credited only after HR World Prime verifies the payment.')+' No auto unlock before verification.'};
}
/* Ek UTR = ek hi payment. Token plan, book order aur HWP Books store —
   teeno jagah check hota hai, taaki ek payment ka UTR dusri jagah
   dobara use karke credit/book na mil jaye. */
function utrUsedElsewhere_(utr, excludeSheet, excludeId){
  utr=clean_(utr,60).replace(/[^A-Za-z0-9]/g,'').toUpperCase();
  if(!utr) return false;
  var checks=[
    ['PortalPayments',PORTAL_PAYMENT_FIELDS,['utr','gatewayRef']],
    ['BookOrders',BOOK_ORDER_FIELDS,['utr']],
    ['StorePayments',STORE_PAYMENT_FIELDS,['utr','paymentRef']]
  ];
  for(var c=0;c<checks.length;c++){
    var rows=readAll_(checks[c][0],checks[c][1]);
    for(var i=0;i<rows.length;i++){
      if(checks[c][0]===excludeSheet && String(rows[i].id)===String(excludeId)) continue;
      for(var f=0;f<checks[c][2].length;f++){
        var v=clean_(rows[i][checks[c][2][f]],60).replace(/[^A-Za-z0-9]/g,'').toUpperCase();
        if(v && v===utr) return true;
      }
    }
  }
  return false;
}
function submitTokenPaymentProof_(s,id,utr){
  utr=clean_(utr,40).replace(/[^A-Za-z0-9]/g,'');
  if(utr.length<6) throw new Error('Please enter a valid UTR / transaction reference.');
  var sh=sheet_('PortalPayments'),rows=sh.getDataRange().getValues(),now=new Date().toISOString(),found=-1;
  for(var i=1;i<rows.length;i++){
    var rowUtr=clean_(rows[i][PORTAL_PAYMENT_FIELDS.indexOf('utr')],40);
    if(rowUtr && rowUtr===utr && rows[i][0]!==id) throw new Error('This UTR is already submitted for another payment.');
    if(rows[i][0]===id) found=i;
  }
  if(utrUsedElsewhere_(utr,'PortalPayments',id)) throw new Error('This UTR is already submitted for another payment.');
  if(found<0) throw new Error('Token payment request not found.');
  if(normEmail_(rows[found][PORTAL_PAYMENT_FIELDS.indexOf('clientEmail')])!==normEmail_(s.email)) throw new Error('This payment request does not belong to your account.');
  if(clean_(rows[found][PORTAL_PAYMENT_FIELDS.indexOf('status')],30)==='Successful') return {submitted:true,already:true,message:'Payment already verified and tokens credited.'};
  sh.getRange(found+1,PORTAL_PAYMENT_FIELDS.indexOf('utr')+1).setValue(utr);
  sh.getRange(found+1,PORTAL_PAYMENT_FIELDS.indexOf('gatewayRef')+1).setValue(utr);
  sh.getRange(found+1,PORTAL_PAYMENT_FIELDS.indexOf('proofNote')+1).setValue('UTR submitted; screenshot via WhatsApp 8700722831');
  sh.getRange(found+1,PORTAL_PAYMENT_FIELDS.indexOf('updatedAt')+1).setValue(now);
  return {submitted:true,status:'Pending',message:'UTR submitted. Please also send the payment screenshot on WhatsApp 8700722831. Tokens will be credited after owner verification. No auto unlock before verification.'};
}
function verifyTokenPayment_(id,paymentRef){
  var sh=sheet_('PortalPayments'),rows=sh.getDataRange().getValues(),now=new Date().toISOString();
  for(var i=1;i<rows.length;i++) if(rows[i][0]===id){
    var payment={}; PORTAL_PAYMENT_FIELDS.forEach(function(f,j){payment[f]=rows[i][j];});
    var status=clean_(payment.status,30);
    var tokens=Number(payment.tokens)||0;
    var email=normEmail_(payment.clientEmail);
    if(clean_(payment.product,80).indexOf('Candidate Service')===0||clean_(payment.product,80).indexOf('Candidate Pro')===0){
      paymentRef=clean_(paymentRef,120) || clean_(payment.gatewayRef,120) || clean_(payment.utr,40);
      if(status!=='Successful'){
        if(!paymentRef) throw new Error('UTR / payment reference required before plan activation.');
        if(utrUsedElsewhere_(paymentRef,'PortalPayments',id)) throw new Error('This UTR is already used for another payment. Verify the correct UTR from your bank before activating.');
        sh.getRange(i+1,PORTAL_PAYMENT_FIELDS.indexOf('status')+1).setValue('Successful');
        sh.getRange(i+1,PORTAL_PAYMENT_FIELDS.indexOf('gatewayRef')+1).setValue(paymentRef);
        sh.getRange(i+1,PORTAL_PAYMENT_FIELDS.indexOf('updatedAt')+1).setValue(now);
        payment.status='Successful'; payment.gatewayRef=paymentRef; payment.updatedAt=now;
      }
      return clean_(payment.product,80).indexOf('Candidate Pro')===0?verifyCandidateProPayment_(payment,paymentRef):verifyCandidateServicePayment_(payment,paymentRef);
    }
    if(!tokens) throw new Error('Ye token plan payment nahi hai.');
    paymentRef=clean_(paymentRef,120) || clean_(payment.gatewayRef,120) || clean_(payment.utr,40);
    if(status!=='Successful'){
      if(!paymentRef) throw new Error('UTR / payment reference required before token credit.');
      if(utrUsedElsewhere_(paymentRef,'PortalPayments',id)) throw new Error('This UTR is already used for another payment. Verify the correct UTR from your bank before crediting.');
      sh.getRange(i+1,PORTAL_PAYMENT_FIELDS.indexOf('status')+1).setValue('Successful');
      sh.getRange(i+1,PORTAL_PAYMENT_FIELDS.indexOf('gatewayRef')+1).setValue(paymentRef);
      sh.getRange(i+1,PORTAL_PAYMENT_FIELDS.indexOf('updatedAt')+1).setValue(now);
      payment.status='Successful'; payment.gatewayRef=paymentRef; payment.updatedAt=now;
      var plan=TOKEN_PLANS.filter(function(p){return p.amount===Number(payment.amount);})[0]||{};
      appendTokenLedger_(email,'plan_purchase',tokens,id,'UPI plan payment verified by owner. UTR: '+paymentRef+(plan.amount===299?' | Starter Hiring Plan: unlimited job posts + 30 credits + 10 candidate unlocks':''),Number(plan.jobPosts)||0,Number(plan.unlockCredits)||0);
    }
    creditInternalWalletFromClientPayment_(payment);
    var activatedJobs = activateClientJobsAfterPayment_(email);
    var confirmation=createPaymentConfirmation_(payment,tokenBalance_(email));
    return {verified:true,already:status==='Successful',balance:tokenBalance_(email),
      invoice:confirmation.invoice,confirmationStatus:confirmation.confirmationStatus,
      emailSent:confirmation.emailSent,whatsappLink:confirmation.whatsappLink,
      whatsappMessage:confirmation.whatsappMessage,
      activatedJobs: activatedJobs,
      message:(confirmation.emailSent
        ? 'Payment verified. Invoice '+confirmation.invoice.invoiceNo+' saved in CRM client account and emailed to client. WhatsApp confirmation is ready to send.'
        : 'Payment verified and invoice '+confirmation.invoice.invoiceNo+' saved in CRM client account. Email could not be sent; WhatsApp confirmation is ready to send.')
        + (activatedJobs ? ' ' + activatedJobs + ' client job(s) submitted for owner review; they go live after approval.' : '')};
  }
  throw new Error('Token payment nahi mili.');
}
function paymentInvoiceDate_(){ return Utilities.formatDate(new Date(),'Asia/Kolkata','yyyy-MM-dd'); }
function nextPaymentInvoiceNo_(dateStr){
  var y=Number(dateStr.slice(0,4)),m=Number(dateStr.slice(5,7)),fy=m>=4?y:y-1,max=71;
  readAll_('Accounts',ACCOUNT_FIELDS).concat(readAll_('PortalPayments',PORTAL_PAYMENT_FIELDS)).forEach(function(r){
    var match=String(r.reference||r.invoiceNo||'').match(/HWP\/\d{4}-\d{2}\/(\d+)/i);
    if(match) max=Math.max(max,parseInt(match[1],10));
  });
  var n=String(max+1); while(n.length<4)n='0'+n;
  return 'HWP/'+fy+'-'+String(fy+1).slice(2)+'/'+n;
}
function amountInWords_(num){
  num=Math.round(Number(num)||0); if(!num)return 'Rupees Zero Only';
  var ones=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  var tens=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  function two(n){return n<20?ones[n]:tens[Math.floor(n/10)]+(n%10?' '+ones[n%10]:'');}
  function three(n){return (Math.floor(n/100)?ones[Math.floor(n/100)]+' Hundred'+(n%100?' ':''):'')+(n%100?two(n%100):'');}
  var out='',n=num,crore=Math.floor(n/10000000);n%=10000000;
  var lakh=Math.floor(n/100000);n%=100000;var thousand=Math.floor(n/1000);n%=1000;
  if(crore)out+=three(crore)+' Crore ';if(lakh)out+=two(lakh)+' Lakh ';
  if(thousand)out+=two(thousand)+' Thousand ';if(n)out+=three(n);
  return 'Rupees '+out.trim()+' Only';
}
function escHtml_(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function paymentInvoiceHtml_(v){
  var amt=Number(v.amount)||0,amt2=amt.toFixed(2);
  return '<div style="background:#ffffff;color:#252A27;font-family:Arial,Helvetica,sans-serif;max-width:820px;margin:0 auto;border:1px solid #E4E7E2">'
  +'<div style="height:10px;background:#174D3A;border-bottom:3px solid #C5A253"></div><div style="padding:26px 44px 28px">'
  +'<table style="width:100%;border-collapse:collapse"><tr><td><div style="color:#174D3A;font-family:Georgia,serif;font-size:30px;line-height:1.05">HR<div style="font-family:Arial,sans-serif;font-size:11px;letter-spacing:3px;color:#856A2E;margin-top:5px">WORLD PRIME</div></div></td>'
  +'<td style="text-align:right"><div style="color:#174D3A;font-size:42px;font-weight:bold">INVOICE</div><div style="color:#68716B;font-size:13px;margin-top:4px">Recruitment &bull; HR Consulting &bull; Staffing Solutions</div></td></tr></table>'
  +'<table style="width:100%;border-collapse:collapse;background:#F4F6F1;border-top:3px solid #174D3A;margin:26px 0"><tr>'
  +'<td style="padding:13px 16px;border:1px solid #E4E7E2"><span style="color:#B08A2E;font-size:11px;font-weight:bold">INVOICE NO.</span><br><b style="font-size:16px">'+escHtml_(v.invoiceNo)+'</b></td>'
  +'<td style="padding:13px 16px;border:1px solid #E4E7E2"><span style="color:#B08A2E;font-size:11px;font-weight:bold">INVOICE DATE</span><br><b style="font-size:16px">'+escHtml_(v.invoiceDate)+'</b></td>'
  +'<td style="padding:13px 16px;border:1px solid #E4E7E2"><span style="color:#B08A2E;font-size:11px;font-weight:bold">AMOUNT PAID</span><br><b style="font-size:16px;color:#174D3A">Rs '+amt2+'</b></td></tr></table>'
  +'<table style="width:100%;border-collapse:collapse;margin-bottom:24px"><tr><td style="width:50%;vertical-align:top"><span style="color:#B08A2E;font-size:11px;font-weight:bold">FROM</span><div style="color:#174D3A;font-weight:bold;font-size:17px;margin-top:5px">HR World Prime</div><div style="color:#444;font-size:13px;line-height:1.55;margin-top:4px">WhatsApp: 8700722831<br>careers.hrworldprime@outlook.in</div></td>'
  +'<td style="width:50%;vertical-align:top"><span style="color:#B08A2E;font-size:11px;font-weight:bold">BILLED TO</span><div style="color:#174D3A;font-weight:bold;font-size:17px;margin-top:5px;text-transform:uppercase">'+escHtml_(v.company||'Client')+'</div><div style="color:#444;font-size:13px;line-height:1.55;margin-top:4px">'+escHtml_(v.contactPerson||'')+(v.location?'<br>'+escHtml_(v.location):'')+'<br>'+escHtml_(v.clientEmail)+'</div></td></tr></table>'
  +'<table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr><th style="background:#174D3A;color:#fff;text-align:left;padding:12px 14px">#</th><th style="background:#174D3A;color:#fff;text-align:left;padding:12px 14px">DESCRIPTION OF SERVICE</th><th style="background:#174D3A;color:#fff;text-align:right;padding:12px 14px">TOKENS</th><th style="background:#174D3A;color:#fff;text-align:right;padding:12px 14px">AMOUNT (Rs)</th></tr></thead>'
  +'<tbody><tr><td style="padding:14px;border-bottom:1px solid #E4E7E2">1</td><td style="padding:14px;border-bottom:1px solid #E4E7E2"><b>'+escHtml_(v.product)+'</b><div style="color:#68716B;font-size:13px;margin-top:7px">Purchase / Plan &nbsp;<b style="color:#252A27">Rs '+amt+' = '+escHtml_(v.tokens)+' tokens</b></div>'+(amt===299?'<div style="color:#174D3A;font-size:13px;font-weight:bold;margin-top:7px">Includes: 2 Job Posts + 30 Credits + 10 Candidate Resume &amp; Number Unlocks</div>':'<div style="color:#68716B;font-size:13px;margin-top:7px">1 resume unlock = 100 tokens</div>')+'</td>'
  +'<td style="padding:14px;border-bottom:1px solid #E4E7E2;text-align:right">'+escHtml_(v.tokens)+'</td><td style="padding:14px;border-bottom:1px solid #E4E7E2;text-align:right"><b>'+amt2+'</b></td></tr></tbody></table>'
  +'<table style="width:100%;border-collapse:collapse;margin-top:16px"><tr><td style="width:50%;vertical-align:top"><span style="color:#B08A2E;font-size:11px;font-weight:bold">AMOUNT IN WORDS</span><div style="font-weight:bold;margin-top:6px">'+escHtml_(amountInWords_(amt))+'</div></td>'
  +'<td style="width:50%"><div style="display:block;padding:7px 14px;text-align:right">Sub Total &nbsp; Rs '+amt2+'</div><div style="background:#174D3A;color:#fff;font-weight:bold;padding:13px 14px;margin-top:6px;text-align:right">TOTAL PAID &nbsp; Rs '+amt2+'</div></td></tr></table>'
  +'<div style="background:#F4F6F1;border:1px solid #E4E7E2;border-left:5px solid #C5A253;padding:18px;margin-top:26px"><h3 style="margin:0 0 14px;color:#174D3A">PAYMENT CONFIRMATION</h3>'
  +'<div style="font-size:13px;line-height:1.8">Payment Status: <b>Received &amp; Verified</b><br>Payment Mode: <b>UPI ('+escHtml_(UPI_ID)+')</b><br>UTR / Reference: <b>'+escHtml_(v.paymentRef||v.utr||'-')+'</b><br>Tokens Credited: <b>'+escHtml_(v.tokens)+' tokens</b><br>Wallet Balance: <b>'+escHtml_(v.balance)+' tokens</b></div></div>'
  +'<table style="width:100%;border-collapse:collapse;margin-top:26px"><tr><td style="width:58%;vertical-align:top;font-size:12.5px;line-height:1.65;color:#444"><span style="color:#B08A2E;font-size:11px;font-weight:bold">TERMS &amp; CONDITIONS</span><ol style="margin:8px 0 0;padding-left:17px"><li>Tokens are credited to the client wallet after payment verification.</li><li>1 resume unlock uses 100 tokens.</li><li><b>All disputes, if any, are subject to Delhi jurisdiction only.</b></li></ol></td>'
  +'<td style="width:42%;text-align:center;vertical-align:top"><b style="color:#174D3A">For HR World Prime</b><div style="border-top:1px solid #68716B;margin:52px 10px 8px"></div><b style="color:#174D3A">Nidhi</b><br><span style="color:#68716B;font-size:12px">Director &amp; Founder<br>Authorized Signatory</span></td></tr></table>'
  +'<div style="border-top:1px solid #E4E7E2;margin-top:34px;padding-top:14px;text-align:center"><em style="color:#2d8064">Empowering People, Enabling Growth</em><p style="color:#68716B;font-size:11.5px;margin:6px 0 0">Subject to Delhi jurisdiction only | This is a computer-generated invoice and does not require a physical stamp.</p></div>'
  +'</div></div>';
}
function createPaymentConfirmation_(payment,balance){
  var email=normEmail_(payment.clientEmail),now=new Date().toISOString(),date=paymentInvoiceDate_();
  var client=readAll_('Clients',CLIENT_FIELDS).filter(function(x){return normEmail_(x.email)===email;})[0]||{};
  var invoiceNo=clean_(payment.invoiceNo,60)||nextPaymentInvoiceNo_(date);
  var invoice={invoiceNo:invoiceNo,invoiceDate:clean_(payment.invoiceDate,20)||date,
    clientId:client.id||clean_(payment.clientId,80),company:client.company||clean_(payment.company,120)||'Client',
    contactPerson:client.contactPerson||'',location:client.location||'',phone:client.phone||phoneForEmail_(email),
    clientEmail:email,product:clean_(payment.product,200),amount:Number(payment.amount)||0,
    tokens:Number(payment.tokens)||0,paymentRef:clean_(payment.gatewayRef,120)||clean_(payment.utr,40),
    utr:clean_(payment.utr,40),balance:balance,paymentId:payment.id};
  var whatsappMessage='Hello '+(invoice.contactPerson||invoice.company)+',\n\nHR World Prime payment confirmation.\n\nInvoice No.: '+invoice.invoiceNo+
    '\nInvoice Date: '+invoice.invoiceDate+'\nPurchase / Plan: '+invoice.product+'\nAmount Paid: Rs '+invoice.amount+
    '\nTokens Credited: '+invoice.tokens+' tokens\nWallet Balance: '+balance+' tokens\nUTR / Reference: '+(invoice.paymentRef||'-')+
    '\n\nYour invoice has been emailed to '+email+' and saved in your HR World Prime client account.\n\nThank you,\nHR World Prime\nWhatsApp: 8700722831';
  var phone=normPhone_(invoice.phone);
  var whatsappLink=phone?'https://wa.me/91'+phone+'?text='+encodeURIComponent(whatsappMessage):'';
  // Save invoice in Accounts once (owner CRM / P&L), linked by invoice number.
  var accountExists=readAll_('Accounts',ACCOUNT_FIELDS).some(function(a){return clean_(a.reference,80)===invoiceNo;});
  if(!accountExists) appendRow_('Accounts',ACCOUNT_FIELDS,{id:Utilities.getUuid(),createdAt:now,date:invoice.invoiceDate,
    type:'Income',category:'Token Plan',party:invoice.company,amount:invoice.amount,paymentMode:'UPI',
    reference:invoiceNo,notes:'Payment: Received | Invoice '+invoiceNo+' | Purchase/Plan: '+invoice.product+
      ' | Tokens: '+invoice.tokens+' | Client ID: '+(invoice.clientId||'-')+' | Client Email: '+email+
      ' | UTR: '+(invoice.paymentRef||'-')+' | Payment ID: '+payment.id,updatedAt:now});
  // Save purchase on the particular CRM client account; create it if missing.
  var purchaseLine=invoice.invoiceDate+' | '+invoiceNo+' | '+invoice.product+' | Rs '+invoice.amount+' | '+invoice.tokens+' tokens | UTR '+(invoice.paymentRef||'-');
  var csh=sheet_('Clients'),crows=csh.getDataRange().getValues(),foundClient=-1;
  for(var ci=1;ci<crows.length;ci++) if(normEmail_(crows[ci][CLIENT_FIELDS.indexOf('email')])===email){foundClient=ci;break;}
  if(foundClient<0){
    invoice.clientId=Utilities.getUuid();
    var newClient={}; CLIENT_FIELDS.forEach(function(f){newClient[f]='';});
    newClient.id=invoice.clientId;newClient.createdAt=now;newClient.company=invoice.company;
    newClient.contactPerson=invoice.contactPerson;newClient.phone=invoice.phone;newClient.email=email;
    newClient.location=invoice.location;newClient.status='Active';newClient.updatedAt=now;
    newClient.companyType='Company';newClient.addedAt=now;newClient.addedBy='Token Payment';
    newClient.syncStatus='Synced';newClient.registrationSource='Token Payment';
    newClient.lastInvoiceNo=invoiceNo;newClient.lastPurchase=purchaseLine;newClient.lastPaymentAt=now;
    newClient.purchaseHistory=purchaseLine;appendRow_('Clients',CLIENT_FIELDS,newClient);
  }else{
    invoice.clientId=crows[foundClient][CLIENT_FIELDS.indexOf('id')]||invoice.clientId;
    var oldHistory=clean_(crows[foundClient][CLIENT_FIELDS.indexOf('purchaseHistory')],3000);
    var history=oldHistory.indexOf(invoiceNo)>=0?oldHistory:(oldHistory?oldHistory+' ; '+purchaseLine:purchaseLine);
    csh.getRange(foundClient+1,CLIENT_FIELDS.indexOf('lastInvoiceNo')+1).setValue(invoiceNo);
    csh.getRange(foundClient+1,CLIENT_FIELDS.indexOf('lastPurchase')+1).setValue(purchaseLine);
    csh.getRange(foundClient+1,CLIENT_FIELDS.indexOf('lastPaymentAt')+1).setValue(now);
    csh.getRange(foundClient+1,CLIENT_FIELDS.indexOf('purchaseHistory')+1).setValue(history.slice(-3000));
    csh.getRange(foundClient+1,CLIENT_FIELDS.indexOf('lastContactDate')+1).setValue(invoice.invoiceDate);
    csh.getRange(foundClient+1,CLIENT_FIELDS.indexOf('updatedAt')+1).setValue(now);
    var oldStatus=clean_(crows[foundClient][CLIENT_FIELDS.indexOf('status')],30);
    if(['Lead','Mail Done','Only Mail Sent','WhatsApp Sent'].indexOf(oldStatus)>=0)
      csh.getRange(foundClient+1,CLIENT_FIELDS.indexOf('status')+1).setValue('Active');
  }
  // Email the same-format invoice automatically. WhatsApp has no API here:
  // return/store a ready wa.me confirmation link for owner to send in one tap.
  var alreadyEmailed=clean_(payment.confirmationStatus,80).indexOf('Email Sent')===0;
  var emailSent=alreadyEmailed,emailError='';
  if(!alreadyEmailed){
    try{
      MailApp.sendEmail({to:email,cc:'careers.hrworldprime@outlook.in,info.hrworldprime@gmail.com',
        subject:'HR World Prime Payment Confirmation - Invoice '+invoiceNo,
        body:'Dear '+(invoice.contactPerson||invoice.company)+' Team,\n\nThank you. Your payment has been received and verified.\n\n'+
          'Invoice No.: '+invoiceNo+'\nInvoice Date: '+invoice.invoiceDate+'\nPurchase / Plan: '+invoice.product+
          '\nAmount Paid: Rs '+invoice.amount+'\nTokens Credited: '+invoice.tokens+' tokens\nWallet Balance: '+balance+
          ' tokens\nUTR / Reference: '+(invoice.paymentRef||'-')+'\n\nYour invoice is below and has been saved in your HR World Prime client account.\n\nThank you,\nNidhi\nDirector & Founder\nHR World Prime\nWhatsApp: 8700722831',
        htmlBody:'<p>Dear '+escHtml_(invoice.contactPerson||invoice.company)+' Team,</p><p>Thank you. Your payment has been received and verified. Your invoice is below and has been saved in your HR World Prime client account.</p>'+paymentInvoiceHtml_(invoice)+'<p>Thank you,<br>Nidhi<br>Director &amp; Founder<br>HR World Prime<br>WhatsApp: 8700722831</p>',
        name:'HR World Prime'});
      emailSent=true;
    }catch(e){emailError=clean_(e&&e.message,200);}
  }
  var confirmationStatus=(emailSent?'Email Sent':'Email Failed'+(emailError?': '+emailError:''))+' | WhatsApp Ready';
  var psh=sheet_('PortalPayments'),prows=psh.getDataRange().getValues();
  for(var pi=1;pi<prows.length;pi++) if(prows[pi][0]===payment.id){
    var vals={invoiceNo:invoiceNo,invoiceDate:invoice.invoiceDate,clientId:invoice.clientId,company:invoice.company,
      confirmationStatus:confirmationStatus,confirmationSentAt:emailSent?(payment.confirmationSentAt||now):'',
      whatsappLink:whatsappLink,updatedAt:now};
    Object.keys(vals).forEach(function(k){psh.getRange(pi+1,PORTAL_PAYMENT_FIELDS.indexOf(k)+1).setValue(vals[k]);});
    break;
  }
  return {invoice:invoice,emailSent:emailSent,confirmationStatus:confirmationStatus,
    whatsappLink:whatsappLink,whatsappMessage:whatsappMessage};
}

function requestUnlock_(s, candidateId) {
  candidateId = clean_(candidateId,80);
  var cand = readAll_('Candidates', CANDIDATE_FIELDS).filter(function(c){return c.id===candidateId;})[0];
  if (!cand) throw new Error('Candidate nahi mila.');
  if (candidateConsentState_(cand) === 'no' || ['Placed','Rejected'].indexOf(clean_(cand.status,30)) >= 0)
    throw new Error('Ye profile abhi available nahi hai.');
  var existing = readAll_('Unlocks', UNLOCK_FIELDS).filter(function(u){return normEmail_(u.clientEmail)===normEmail_(s.email) && u.candidateId===candidateId;})[0];
  if (existing && existing.status === 'Unlocked')
    return { unlock: existing, balance: tokenBalance_(s.email), message: 'Already unlocked. Tokens dobara nahi kate.' };
  var balance = tokenBalance_(s.email), now = new Date().toISOString();
  var unlockCredits = unlockCreditBalance_(s.email);
  if (unlockCredits <= 0 && balance < TOKEN_UNLOCK_COST) {
    if (!existing) appendRow_('Unlocks', UNLOCK_FIELDS, { id: Utilities.getUuid(), createdAt: now, clientEmail: normEmail_(s.email),
      candidateId: candidateId, status: 'Pending Payment', paymentRef: '', amount: '', unlockedAt: '', updatedAt: now, tokensUsed: '' });
    return { balance: balance, unlockCost: TOKEN_UNLOCK_COST, plans: TOKEN_PLANS,
      message: 'Candidate resume & number unlock ke liye 1 plan unlock credit ya 100 tokens chahiye. Aapke paas '+unlockCredits+' unlock credits aur '+balance+' tokens hain. Rs299 Starter Hiring Plan me 2 job posts + 30 credits + 10 candidate resume & number unlocks milte hain.' };
  }
  var usedUnlockCredit = unlockCredits > 0;
  if (usedUnlockCredit) appendTokenLedger_(s.email,'plan_unlock_used',0,candidateId,'1 candidate resume & number unlock credit used (Rs299 Starter Hiring Plan)',0,-1);
  else appendTokenLedger_(s.email,'resume_unlock',-TOKEN_UNLOCK_COST,candidateId,'1 resume unlock = 100 tokens');
  var u;
  if (existing) {
    var sh=sheet_('Unlocks'),rows=sh.getDataRange().getValues();
    for(var i=1;i<rows.length;i++) if(rows[i][0]===existing.id){
      sh.getRange(i+1,UNLOCK_FIELDS.indexOf('status')+1).setValue('Unlocked');
      sh.getRange(i+1,UNLOCK_FIELDS.indexOf('paymentRef')+1).setValue('Token Wallet');
      sh.getRange(i+1,UNLOCK_FIELDS.indexOf('unlockedAt')+1).setValue(now);
      sh.getRange(i+1,UNLOCK_FIELDS.indexOf('updatedAt')+1).setValue(now);
      sh.getRange(i+1,UNLOCK_FIELDS.indexOf('tokensUsed')+1).setValue(usedUnlockCredit ? '1 unlock credit' : TOKEN_UNLOCK_COST);
    }
    u=existing; u.status='Unlocked';
  } else {
    u={id:Utilities.getUuid(),createdAt:now,clientEmail:normEmail_(s.email),candidateId:candidateId,status:'Unlocked',
      paymentRef:usedUnlockCredit?'Plan Unlock Credit':'Token Wallet',amount:'',unlockedAt:now,updatedAt:now,tokensUsed:usedUnlockCredit?'1 unlock credit':TOKEN_UNLOCK_COST};
    appendRow_('Unlocks',UNLOCK_FIELDS,u);
  }
  appendRow_('PortalPayments',PORTAL_PAYMENT_FIELDS,{id:Utilities.getUuid(),createdAt:now,clientEmail:normEmail_(s.email),
    candidateId:candidateId,product:usedUnlockCredit?'Candidate resume & number unlock (1 plan credit)':'Resume unlock (100 tokens)',amount:'',status:'Successful',gateway:usedUnlockCredit?'Plan Unlock Credit':'Token Wallet',
    gatewayRef:'',updatedAt:now,tokens:usedUnlockCredit?0:-TOKEN_UNLOCK_COST});
  return { unlock:u, balance:tokenBalance_(s.email), unlockCredits:unlockCreditBalance_(s.email),
    message: usedUnlockCredit ? 'Candidate resume & number unlock ho gaya. 1 unlock credit used, remaining unlock credits: '+unlockCreditBalance_(s.email)+'. Unlocked Profiles me number/resume dekho.'
      : 'Candidate unlock ho gaya. 100 tokens kate, wallet balance: '+tokenBalance_(s.email)+' tokens. Unlocked Profiles me number/resume dekho.' };
}
function listMyUnlocks_(s) {
  var mine=readAll_('Unlocks', UNLOCK_FIELDS).filter(function(u){return normEmail_(u.clientEmail)===normEmail_(s.email);});
  var cands = {}; if(mine.length) readAll_('Candidates', CANDIDATE_FIELDS).forEach(function(c){ cands[c.id]=c; });
  return { unlocks: mine
    .map(function(u){ var c = cands[u.candidateId] || {}; var base = candidatePreview_(c);
      if (clean_(u.status,30) === 'Unlocked') { base.locked=false; base.name=clean_(c.name,100); base.phone=clean_(c.phone,20); base.email=clean_(c.email,120); base.resume=''; base.resumeAvailable=!!clean_(c.resumeLink,10); }
      base.unlockId=u.id; base.unlockStatus=u.status; return base; }) };
}
function verifyUnlock_(id, paymentRef) {
  var sh = sheet_('Unlocks'), rows = sh.getDataRange().getValues(), now = new Date().toISOString();
  for (var i=1;i<rows.length;i++) if (rows[i][0]===id) {
    if (clean_(rows[i][UNLOCK_FIELDS.indexOf('status')], 30) === 'Unlocked')
      return { unlocked: true, already: true };
    // UTR/payment reference zaroori hai aur ek UTR ek hi payment ke liye
    // (verifyTokenPayment_ wala hi pattern). Apni matching pending
    // PortalPayments row exclude hoti hai taaki wahi UTR self-match na kare.
    paymentRef = clean_(paymentRef, 120);
    if (!paymentRef) throw new Error('UTR / payment reference required before unlock.');
    var psh0 = sheet_('PortalPayments'), prows0 = psh0.getDataRange().getValues(), excludeId = '';
    for (var q = 1; q < prows0.length; q++)
      if (normEmail_(prows0[q][2]) === normEmail_(rows[i][2]) && prows0[q][3] === rows[i][3] &&
          clean_(prows0[q][6], 30) === 'Pending') { excludeId = prows0[q][0]; break; }
    if (utrUsedElsewhere_(paymentRef, 'PortalPayments', excludeId))
      throw new Error('This UTR is already used for another payment. Verify the correct UTR from your bank before unlocking.');
    var refNorm = paymentRef.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    for (var u = 1; u < rows.length; u++) {
      if (rows[u][0] === id) continue;
      var otherRef = clean_(rows[u][UNLOCK_FIELDS.indexOf('paymentRef')], 120)
        .replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (otherRef && otherRef === refNorm)
        throw new Error('This UTR is already used for another unlock. Verify the correct UTR from your bank before unlocking.');
    }
    sh.getRange(i+1, UNLOCK_FIELDS.indexOf('status')+1).setValue('Unlocked');
    sh.getRange(i+1, UNLOCK_FIELDS.indexOf('paymentRef')+1).setValue(clean_(paymentRef,120));
    sh.getRange(i+1, UNLOCK_FIELDS.indexOf('unlockedAt')+1).setValue(now);
    sh.getRange(i+1, UNLOCK_FIELDS.indexOf('updatedAt')+1).setValue(now);
    var psh = sheet_('PortalPayments'), prows = psh.getDataRange().getValues();
    for (var p = 1; p < prows.length; p++)
      if (normEmail_(prows[p][2]) === normEmail_(rows[i][2]) && prows[p][3] === rows[i][3] &&
          clean_(prows[p][6], 30) === 'Pending') {
        psh.getRange(p + 1, PORTAL_PAYMENT_FIELDS.indexOf('status') + 1).setValue('Successful');
        psh.getRange(p + 1, PORTAL_PAYMENT_FIELDS.indexOf('gatewayRef') + 1).setValue(clean_(paymentRef, 120));
        psh.getRange(p + 1, PORTAL_PAYMENT_FIELDS.indexOf('updatedAt') + 1).setValue(now);
      }
    return { unlocked: true };
  }
  throw new Error('Unlock request nahi mili.');
}

/* ---------------- HWP internal wallet (OWNER ONLY) ----------------
   Petty cash + client payment credits. Team/client/candidate roles are
   rejected server-side by withAuth_(['owner']) on every wallet action.
   Reserve rule: first Rs 1,000 of balance is shown as reserve kept in
   wallet; amount above that is available. No fake opening balance. */
function internalWalletRows_(){ return readAll_('InternalWallet', INTERNAL_WALLET_FIELDS); }
function internalWalletBalance_(){
  return internalWalletRows_().reduce(function(sum,r){
    var amt=Number(r.amount)||0;
    return sum + (clean_(r.type,20)==='Debit' ? -amt : amt);
  },0);
}
function internalWallet_(){
  var rows=internalWalletRows_(), balance=internalWalletBalance_();
  var credits=0,debits=0,petty=0;
  rows.forEach(function(r){ var a=Number(r.amount)||0;
    if(clean_(r.type,20)==='Debit'){debits+=a; if(clean_(r.category,60)==='Petty Cash Expense') petty+=a;}
    else credits+=a; });
  return { balance:balance, reserveTarget:INTERNAL_WALLET_RESERVE,
    reserveKept:Math.max(0,Math.min(balance,INTERNAL_WALLET_RESERVE)),
    availableAboveReserve:Math.max(0,balance-INTERNAL_WALLET_RESERVE),
    totalCredits:credits, totalDebits:debits, pettyCashExpenses:petty,
    reserveNote:'Keep up to Rs 1,000 reserve in the HWP internal wallet when client payments start.',
    transactions:rows };
}
function appendInternalWallet_(type,category,amount,party,reference,note,addedBy){
  amount=Math.round((Number(amount)||0)*100)/100;
  if(!(amount>0)) throw new Error('Wallet amount must be greater than 0.');
  var before=internalWalletBalance_();
  var after=before + (type==='Debit' ? -amount : amount);
  var row={id:Utilities.getUuid(),createdAt:new Date().toISOString(),
    date:Utilities.formatDate(new Date(),'Asia/Kolkata','yyyy-MM-dd'),
    type:type,category:clean_(category,60),amount:amount,balanceAfter:after,
    party:clean_(party,160),reference:clean_(reference,160),note:clean_(note,300),
    addedBy:clean_(addedBy,120)};
  appendRow_('InternalWallet',INTERNAL_WALLET_FIELDS,row);
  return row;
}
function addInternalWalletEntry_(s,d){
  var kind=clean_(d.kind,40);
  var amount=Number(d.amount)||0;
  if(kind==='petty_cash_expense')
    return {entry:appendInternalWallet_('Debit','Petty Cash Expense',amount,d.party||'',d.reference||'',d.note||'Petty cash expense','Nidhi (Owner)'),wallet:internalWallet_()};
  if(kind==='manual_credit')
    return {entry:appendInternalWallet_('Credit',clean_(d.category,60)||'Manual Credit',amount,d.party||'',d.reference||'',d.note||'','Nidhi (Owner)'),wallet:internalWallet_()};
  if(kind==='manual_debit')
    return {entry:appendInternalWallet_('Debit',clean_(d.category,60)||'Manual Debit',amount,d.party||'',d.reference||'',d.note||'','Nidhi (Owner)'),wallet:internalWallet_()};
  throw new Error('Unknown internal wallet entry type.');
}
function creditInternalWalletFromClientPayment_(payment){
  var ref='portal-payment:'+clean_(payment.id,120);
  var exists=internalWalletRows_().some(function(r){return clean_(r.reference,160)===ref;});
  if(exists) return null; // idempotent: re-verify never double-credits wallet
  return appendInternalWallet_('Credit','Client Payment',Number(payment.amount)||0,
    clean_(payment.company,160)||normEmail_(payment.clientEmail),ref,
    'Client token plan payment verified. '+(clean_(payment.product,160)||'')+' UTR: '+clean_(payment.gatewayRef||payment.utr,120),
    'System (verified client payment)');
}

/* ---------------- Book sale: Rs299, India + worldwide ---------------- */
function requestBookOrder_(d){
  if(clean_(d.website,100)) return {orderId:'',message:'Order received.'}; // honeypot: silently drop bots
  publicRateLimit_('bookorder', normEmail_(d.email), 5, 60);
  var name=clean_(d.name,100), email=normEmail_(d.email), phone=clean_(d.phone,20), country=clean_(d.country,60);
  var format=['PDF + EPUB','PDF','EPUB'].indexOf(clean_(d.format,20))>=0?clean_(d.format,20):'PDF + EPUB';
  if(!name) throw new Error('Please enter your name.');
  if(!isEmail_(email)) throw new Error('Please enter a valid email - your download token will be sent there.');
  if(phone.replace(/\D/g,'').length<7) throw new Error('Please enter your WhatsApp / phone number.');
  if(!country) throw new Error('Please enter your country.');
  var now=new Date().toISOString(), id=Utilities.getUuid();
  appendRow_('BookOrders',BOOK_ORDER_FIELDS,{id:id,createdAt:now,name:name,email:email,phone:phone,country:country,
    format:format,amount:BOOK_PRICE,status:'Pending',utr:'',proofNote:'',downloadToken:'',tokenExpiresAt:'',
    verifiedAt:'',updatedAt:now,confirmationStatus:''});
  try{ MailApp.sendEmail(NOTIFY_EMAIL,'New book order Rs299: '+name+' ('+country+')',
    'Book: '+BOOK_TITLE+'\nAmount: Rs'+BOOK_PRICE+'\nName: '+name+'\nEmail: '+email+'\nPhone: '+phone+
    '\nCountry: '+country+'\nFormat: '+format+'\nOrder ID: '+id+
    '\n\nBuyer pays UPI '+UPI_ID+', submits UTR + WhatsApp screenshot. Verify in AI Hub owner dashboard > Book Orders. No download before verification.');
  }catch(e){}
  return {orderId:id,amount:BOOK_PRICE,upiId:UPI_ID,upiLink:upiLink_(BOOK_PRICE,'HWP Book Rs299 '+id.slice(0,8)),
    message:'Order placed. Pay Rs'+BOOK_PRICE+' via UPI to '+UPI_ID+', submit your UTR and send the payment screenshot on WhatsApp 8700722831. Your private download token will be emailed only after HR World Prime verifies the payment.'};
}
function findBookOrderRow_(id){
  var sh=sheet_('BookOrders'),rows=sh.getDataRange().getValues();
  for(var i=1;i<rows.length;i++) if(rows[i][0]===clean_(id,80)){
    var o={}; BOOK_ORDER_FIELDS.forEach(function(f,j){o[f]=rows[i][j];}); return {sh:sh,row:i+1,order:o};
  }
  return null;
}
function submitBookPaymentProof_(id,email,utr){
  publicRateLimit_('bookproof', normEmail_(email) || clean_(id,80), 10, 300); // QA-08 UTR guessing/flood band
  utr=clean_(utr,40).replace(/[^A-Za-z0-9]/g,'');
  if(utr.length<6) throw new Error('Please enter a valid UTR / transaction reference.');
  var found=findBookOrderRow_(id);
  if(!found || normEmail_(found.order.email)!==normEmail_(email))
    throw new Error('Order details match nahi hue. Order ID aur email check karo.');
  if(clean_(found.order.utr,40) && clean_(found.order.utr,40)!==utr)
    throw new Error('UTR pehle submit ho chuka hai. Badalna ho to WhatsApp 8700722831 par batao.');
  if(clean_(found.order.status,30)==='Successful')
    return {submitted:true,already:true,message:'Payment already verified. Please check your email for the private download token.'};
  var rows=sheet_('BookOrders').getDataRange().getValues();
  for(var i=1;i<rows.length;i++){
    var rowUtr=clean_(rows[i][BOOK_ORDER_FIELDS.indexOf('utr')],40);
    if(rowUtr && rowUtr===utr && rows[i][0]!==found.order.id) throw new Error('This UTR is already submitted for another book order.');
  }
  if(utrUsedElsewhere_(utr,'BookOrders',found.order.id)) throw new Error('This UTR is already submitted for another payment.');
  found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('utr')+1).setValue(utr);
  found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('proofNote')+1).setValue('UTR submitted; screenshot via WhatsApp 8700722831');
  found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('updatedAt')+1).setValue(new Date().toISOString());
  return {submitted:true,status:'Pending',message:'UTR submitted. Please also send the payment screenshot on WhatsApp 8700722831. Your download token will be emailed after owner verification. No download before verification.'};
}
function verifyBookPayment_(id,paymentRef){
  var found=findBookOrderRow_(id);
  if(!found) throw new Error('Book order nahi mili.');
  var o=found.order, now=new Date().toISOString();
  paymentRef=clean_(paymentRef,120)||clean_(o.utr,40);
  var already=clean_(o.status,30)==='Successful';
  if(!already){
    if(!paymentRef) throw new Error('UTR / payment reference required before sending the book download.');
    if(utrUsedElsewhere_(paymentRef,'BookOrders',o.id)) throw new Error('This UTR is already used for another payment. Verify the correct UTR from your bank first.');
    var token=Utilities.getUuid()+Utilities.getUuid();
    var expires=new Date(Date.now()+30*24*60*60*1000).toISOString(); // token valid 30 days
    found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('status')+1).setValue('Successful');
    found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('utr')+1).setValue(paymentRef);
    found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('downloadToken')+1).setValue(token);
    found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('tokenExpiresAt')+1).setValue(expires);
    found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('verifiedAt')+1).setValue(now);
    found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('updatedAt')+1).setValue(now);
    o.status='Successful'; o.utr=paymentRef; o.downloadToken=token; o.tokenExpiresAt=expires; o.verifiedAt=now;
    // Accounts income + internal wallet, idempotent by order reference
    var ref='book-order:'+o.id;
    if(!readAll_('Accounts',ACCOUNT_FIELDS).some(function(r){return clean_(r.reference,120)===ref;}))
      appendRow_('Accounts',ACCOUNT_FIELDS,{id:Utilities.getUuid(),createdAt:now,
        date:Utilities.formatDate(new Date(),'Asia/Kolkata','yyyy-MM-dd'),type:'Income',category:'Book Sale',
        party:clean_(o.name,120),amount:BOOK_PRICE,paymentMode:'UPI',reference:ref,
        notes:'Book sale: '+BOOK_TITLE+' | '+clean_(o.format,20)+' | '+normEmail_(o.email)+' | '+clean_(o.country,60)+' | UTR: '+paymentRef,updatedAt:now});
    if(!internalWalletRows_().some(function(r){return clean_(r.reference,160)===ref;}))
      appendInternalWallet_('Credit','Book Sale',BOOK_PRICE,clean_(o.name,160),ref,
        'Book payment verified. '+BOOK_TITLE+' UTR: '+paymentRef,'System (verified book payment)');
  }
  var emailSent=false;
  try{
    MailApp.sendEmail({to:normEmail_(o.email),cc:'careers.hrworldprime@outlook.in,info.hrworldprime@gmail.com',
      subject:'Your book download - '+BOOK_TITLE+' (Payment Verified)',
      body:'Hello '+clean_(o.name,100)+',\n\nThank you for buying "'+BOOK_TITLE+'" by Nidhi Tanwar, Founder & CEO, HR World Prime.\n'+
        'Payment of Rs'+BOOK_PRICE+' via UPI ('+UPI_ID+') is verified. UTR / Reference: '+clean_(o.utr,60)+'\n\n'+
        'To download your book ('+clean_(o.format,20)+'), open:\nhttps://hrworldprime.github.io/HR-World-Prime-/ai-hub.html?book=1#bookSale\n'+
        'and enter in "Already Paid & Verified? Download Your Book":\nOrder ID: '+o.id+'\nEmail: '+normEmail_(o.email)+
        '\nPrivate download token: '+clean_(o.downloadToken,140)+'\nToken valid till: '+clean_(o.tokenExpiresAt,40)+
        '\n\nPlease do not share your token. For any help, WhatsApp 8700722831.\n\nThank you,\nNidhi Tanwar\nFounder & CEO\nHR World Prime\nWhatsApp: 8700722831'});
    emailSent=true;
  }catch(e){}
  found.sh.getRange(found.row,BOOK_ORDER_FIELDS.indexOf('confirmationStatus')+1)
    .setValue(emailSent?'Email Sent | WhatsApp Ready':'Email Failed | WhatsApp Ready');
  var waPhone=String(o.phone||'').replace(/\D/g,'');
  if(waPhone.length===10) waPhone='91'+waPhone;
  var waMsg='Hello '+clean_(o.name,100)+', your payment of Rs'+BOOK_PRICE+' for the book "'+BOOK_TITLE+'" is verified. '+
    'Download here: https://hrworldprime.github.io/HR-World-Prime-/ai-hub.html?book=1#bookSale '+
    'Order ID: '+o.id+' | Email: '+normEmail_(o.email)+' | Private download token: '+clean_(o.downloadToken,140)+
    ' | Token valid 30 days. Thank you - HR World Prime, WhatsApp 8700722831';
  return {verified:true,already:already,emailSent:emailSent,
    whatsappLink:waPhone?'https://wa.me/'+waPhone+'?text='+encodeURIComponent(waMsg):'',
    message:emailSent?'Book payment verified. Private download token emailed to buyer. WhatsApp confirmation is ready to send.'
                      :'Book payment verified and saved in Accounts. Email could not be sent; WhatsApp confirmation is ready to send.'};
}
function bookDownload_(id,email,token){
  publicRateLimit_('bookdownload', normEmail_(email) || clean_(id,80), 20, 500); // QA-08 token guessing band
  var found=findBookOrderRow_(id);
  if(!found) throw new Error('Book order not found.');
  var o=found.order;
  if(normEmail_(o.email)!==normEmail_(email)) throw new Error('This order does not belong to that email.');
  if(clean_(o.status,30)!=='Successful')
    throw new Error('Payment is not verified yet. Download unlocks only after HR World Prime verifies your UPI payment.');
  if(!clean_(token,140) || clean_(token,140)!==clean_(o.downloadToken,140))
    throw new Error('Invalid download token. Please use the private token sent to your email after verification.');
  if(o.tokenExpiresAt && Date.parse(o.tokenExpiresAt)<Date.now())
    throw new Error('Download token expired. Please WhatsApp 8700722831 for a fresh token.');
  var props=PropertiesService.getScriptProperties();
  var pdf=clean_(props.getProperty('BOOK_DOWNLOAD_URL_PDF'),500);
  var epub=clean_(props.getProperty('BOOK_DOWNLOAD_URL_EPUB'),500);
  var url=clean_(o.format,20)==='EPUB'?(epub||pdf):(pdf||epub);
  if(!url) return {verified:true,downloadUrl:'',
    message:'Payment verified. Your book download is being prepared and will be sent to your email / WhatsApp shortly. For help, WhatsApp 8700722831.'};
  return {verified:true,downloadUrl:url,
    message:'Payment verified. Your book is ready - tap Download My Book. Please do not share this link.'};
}
function portalAdmin_() {
  var allJobs = readAll_('JobPostings', JOB_POSTING_FIELDS);
  return { pendingJobs: allJobs.filter(function(j){var st=clean_(j.status,30);return st==='Pending Review'||st==='Pending Payment'||st==='Approved';}),
    employerJobs: allJobs.filter(function(j){var st=clean_(j.status,30);
      return OWNER_EMAILS.indexOf(normEmail_(j.clientEmail)) < 0 &&
        ['Pending Review','Pending Payment','Approved','Open','Paused','Rejected'].indexOf(st) >= 0;}),
    pendingUnlocks: readAll_('Unlocks', UNLOCK_FIELDS).filter(function(u){return clean_(u.status,30)==='Pending Payment';}),
    pendingTokenPayments: readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).filter(function(x){return clean_(x.status,30)==='Pending' && (Number(x.tokens)>0 || clean_(x.product,80).indexOf('Candidate Service')===0 || clean_(x.product,80).indexOf('Candidate Pro')===0);}),
    pendingBookOrders: readAll_('BookOrders', BOOK_ORDER_FIELDS).filter(function(x){return clean_(x.status,30)==='Pending';})
      .map(function(x){ x.downloadToken=''; return x; }) };
}

/* ---------------- CRUD helpers ---------------- */
function readAll_(sheetName, fields) {
  var cacheKey = sheetName + '|' + fields.length;
  if (READ_ALL_CACHE_[cacheKey]) return READ_ALL_CACHE_[cacheKey].slice();
  var rows = sheet_(sheetName).getDataRange().getValues();
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    var obj = {};
    fields.forEach(function (f, j) { obj[f] = rows[i][j]; });
    out.push(obj);
  }
  out.reverse(); // newest first
  READ_ALL_CACHE_[cacheKey] = out;
  return out.slice();
}
function appendRow_(sheetName, fields, obj) {
  sheet_(sheetName).appendRow(fields.map(function (f) { return safeCell_(obj[f]); }));
}
/* DUPLICATE GUARD manual add/edit (Q22, 2026-12-21): team/owner manually
   candidate/client/institute add kare to wahi matching jo public paths
   par hai — same normalized phone OR same email = duplicate. Contact na
   ho to name+profile+location (candidate) / company+location (client) /
   institute+location exact normalized match bhi duplicate. Edit par
   apni hi row (excludeId) kabhi block nahi hoti. Data remove nahi hota,
   sirf naya duplicate record banna rukta hai aur purani entry dikhti hai. */
function dupKey_(v) {
  return clean_(v, 160).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function manualDuplicate_(sheetName, obj, excludeId) {
  var fields = sheetName === 'Candidates' ? CANDIDATE_FIELDS
    : sheetName === 'Institutes' ? INSTITUTE_FIELDS : CLIENT_FIELDS;
  var phone = normPhone_(obj.phone), email = normEmail_(obj.email);
  var rows = readAll_(sheetName, fields);
  for (var i = 0; i < rows.length; i++) {
    var x = rows[i];
    if (excludeId && String(x.id) === String(excludeId)) continue;
    if (phone && normPhone_(x.phone) === phone) return x;
    if (email && normEmail_(x.email) === email) return x;
    if (sheetName === 'Candidates') {
      if (dupKey_(obj.name) && dupKey_(obj.name) === dupKey_(x.name) &&
          dupKey_(obj.profile) && dupKey_(obj.profile) === dupKey_(x.profile) &&
          dupKey_(obj.location) && dupKey_(obj.location) === dupKey_(x.location)) return x;
    } else if (sheetName === 'Clients') {
      if (dupKey_(obj.company) && dupKey_(obj.company) === dupKey_(x.company) &&
          dupKey_(obj.location) && dupKey_(obj.location) === dupKey_(x.location)) return x;
    } else {
      if (dupKey_(obj.institute) && dupKey_(obj.institute) === dupKey_(x.institute) &&
          dupKey_(obj.location) && dupKey_(obj.location) === dupKey_(x.location)) return x;
    }
  }
  return null;
}
function saveRow_(sheetName, fields, data, statuses, addedBy) {
  var obj = sheetName === 'Candidates' ? cleanCandidate_(data)
    : sheetName === 'Institutes' ? cleanInstitute_(data) : cleanClient_(data);
  if (statuses.indexOf(obj.status) < 0) obj.status = statuses[0];
  var dupRow = manualDuplicate_(sheetName, obj, data.id || '');
  if (dupRow) {
    var dupName = clean_(dupRow.name || dupRow.company || dupRow.institute, 120);
    throw new Error('Duplicate entry: ye ' +
      (sheetName === 'Candidates' ? 'candidate' : sheetName === 'Clients' ? 'client' : 'institute') +
      ' pehle se CRM me hai (' + dupName + ', added ' +
      String(dupRow.addedAt || dupRow.createdAt || '').slice(0, 10) +
      (dupRow.addedBy ? ' by ' + clean_(dupRow.addedBy, 80) : '') +
      '). Naya record nahi bana — purani entry hi update karo.');
  }
  var sh = sheet_(sheetName);
  var now = new Date().toISOString();
  if (data.id) {
    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0] === data.id) {
        obj.id = data.id;
        obj.createdAt = rows[i][1];
        obj.updatedAt = now;
        obj.addedAt = rows[i][fields.indexOf('addedAt')] || '';
        obj.addedBy = rows[i][fields.indexOf('addedBy')] || '';
        if (sheetName === 'Clients') {
          // Purchase/invoice history is system-written; a normal CRM edit
          // must never wipe it from the particular client account.
          ['lastInvoiceNo','lastPurchase','lastPaymentAt','purchaseHistory'].forEach(function (f) {
            if (!obj[f]) obj[f] = rows[i][fields.indexOf(f)] || '';
          });
        }
        sh.getRange(i + 1, 1, 1, fields.length)
          .setValues([fields.map(function (f) { return safeCell_(obj[f]); })]);
        return obj;
      }
    }
  }
  obj.id = Utilities.getUuid();
  obj.createdAt = now;
  obj.updatedAt = now;
  obj.addedAt = now;
  obj.addedBy = addedBy || '';
  appendRow_(sheetName, fields, obj);
  return obj;
}
function deleteRow_(sheetName, id) {
  var sh = sheet_(sheetName);
  var rows = sh.getDataRange().getValues();
  var deleted = false;
  for (var i = rows.length - 1; i >= 1; i--)
    if (rows[i][0] === id) { sh.deleteRow(i + 1); deleted = true; }
  return deleted;
}
function addUser_(d) {
  var email = normEmail_(d.email);
  var phone = normPhone_(d.phone);
  var role = clean_(d.role, 20).toLowerCase() === 'freelancer' ? 'freelancer' : 'hr';
  if (!isEmail_(email)) throw new Error('Enter a valid team email');
  if (!phone) throw new Error('Enter a valid 10-digit team WhatsApp number');
  if (OWNER_EMAILS.indexOf(email) >= 0) throw new Error('That is already an owner email.');
  if (phone === OWNER_PHONE) throw new Error('That is already the owner WhatsApp number.');
  if (roleForEmail_(email)) throw new Error('This email is already added.');
  if (identityForPhone_(phone)) throw new Error('This WhatsApp number is already added.');
  var empCode = clean_(d.empCode, 30);
  if (empCode && empCodeTaken_(empCode, '')) throw new Error('Ye Employee Code pehle se kisi aur ko diya hai: ' + empCode);
  var joiningDate = /^\d{4}-\d{2}-\d{2}$/.test(clean_(d.joiningDate, 20)) ? clean_(d.joiningDate, 20) : '';
  var internshipMonths = Number(d.internshipMonths) > 0 ? Number(d.internshipMonths) : '';
  var internshipEndDate = /^\d{4}-\d{2}-\d{2}$/.test(clean_(d.internshipEndDate, 20)) ? clean_(d.internshipEndDate, 20) : '';
  sheet_('Users').appendRow([email, role, clean_(d.name, 80), new Date().toISOString(), phone, empCode, clean_(d.position, 80), joiningDate, internshipMonths, internshipEndDate, 'Active', '', '', '']); // details ke baad Emp Active
  return { added: true, email: email, phone: phone, role: role, empCode: empCode, joiningDate: joiningDate, internshipMonths: internshipMonths, internshipEndDate: internshipEndDate, empStatus: 'Active' };
}
function empCodeTaken_(empCode, exceptEmail) {
  var code = clean_(empCode, 30).toLowerCase();
  if (!code) return false;
  return readAll_('Users', USER_FIELDS).some(function (u) {
    return clean_(u.empCode, 30).toLowerCase() === code &&
      normEmail_(u.email) !== normEmail_(exceptEmail);
  });
}
function setEmpCode_(email, empCode) {
  email = normEmail_(email);
  empCode = clean_(empCode, 30);
  var existing = null;
  readAll_('Users', USER_FIELDS).forEach(function (u) { if (normEmail_(u.email) === email) existing = u; });
  if (existing && empStatusOf_(existing) === 'Left')
    throw new Error('Left member ka Emp Code inactive hai aur change nahi hoga. Code dobara assign nahi hota.');
  if (empCode && empCodeTaken_(empCode, email))
    throw new Error('Ye Employee Code pehle se kisi aur ko diya hai: ' + empCode);
  var sh = sheet_('Users');
  var rows = sh.getDataRange().getValues();
  var col = USER_FIELDS.indexOf('empCode') + 1;
  for (var i = 1; i < rows.length; i++) {
    if (normEmail_(rows[i][0]) === email) {
      sh.getRange(i + 1, col).setValue(empCode);
      return { email: email, empCode: empCode };
    }
  }
  throw new Error('Team member nahi mila.');
}

function setJoiningDate_(email, joiningDate) {
  email = normEmail_(email);
  joiningDate = clean_(joiningDate, 20);
  if (joiningDate && !/^\d{4}-\d{2}-\d{2}$/.test(joiningDate)) throw new Error('Date of joining YYYY-MM-DD format me daalo.');
  var sh = sheet_('Users');
  var rows = sh.getDataRange().getValues();
  var col = USER_FIELDS.indexOf('joiningDate') + 1;
  for (var i = 1; i < rows.length; i++) {
    if (normEmail_(rows[i][0]) === email) {
      sh.getRange(i + 1, col).setValue(joiningDate);
      return { email: email, joiningDate: joiningDate };
    }
  }
  throw new Error('Team member nahi mila.');
}

/* Emp Active/Left + FNF (Full and Final).
   Left: Emp Code inactive, login band (resolveIdentity_/sessionFor_ check), data delete nahi.
   Code dobara assign nahi: empCodeTaken_ Left rows bhi check karta hai, Left ka code change/delete blocked hai.
   FNF payable = Due (replacement complete total) - Paid. markFnfPaid due entries ko Paid karta hai. */
function setEmpStatus_(email, empStatus, leaveDate) {
  email = normEmail_(email);
  var status = clean_(empStatus, 20).toLowerCase() === 'left' ? 'Left' : 'Active';
  leaveDate = clean_(leaveDate, 20);
  if (status === 'Left' && leaveDate && !/^\d{4}-\d{2}-\d{2}$/.test(leaveDate))
    throw new Error('Leave date YYYY-MM-DD format me daalo.');
  if (status === 'Left' && !leaveDate) leaveDate = istParts_(new Date()).date;
  var sh = sheet_('Users');
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (normEmail_(rows[i][0]) !== email) continue;
    var role = storedRole_(rows[i][1]);
    if (role !== 'hr' && role !== 'freelancer') throw new Error('Sirf HR/Freelancer team member ka status change hoga.');
    sh.getRange(i + 1, USER_FIELDS.indexOf('empStatus') + 1).setValue(status);
    sh.getRange(i + 1, USER_FIELDS.indexOf('leaveDate') + 1).setValue(status === 'Left' ? leaveDate : '');
    if (status === 'Left') {
      sh.getRange(i + 1, USER_FIELDS.indexOf('fnfStatus') + 1).setValue('Pending');
      sh.getRange(i + 1, USER_FIELDS.indexOf('fnfPaidDate') + 1).setValue('');
      // Live sessions turant band karo
      var ss = sheet_('Sessions'); var srows = ss.getDataRange().getValues();
      for (var j = srows.length - 1; j >= 1; j--) if (normEmail_(srows[j][1]) === email) ss.deleteRow(j + 1);
    } else {
      sh.getRange(i + 1, USER_FIELDS.indexOf('fnfStatus') + 1).setValue('');
      sh.getRange(i + 1, USER_FIELDS.indexOf('fnfPaidDate') + 1).setValue('');
    }
    return { email: email, empStatus: status, leaveDate: status === 'Left' ? leaveDate : '' };
  }
  throw new Error('Team member nahi mila.');
}
function markFnfPaid_(session, email) {
  email = normEmail_(email);
  var member = null;
  readAll_('Users', USER_FIELDS).forEach(function (u) { if (normEmail_(u.email) === email) member = u; });
  if (!member) throw new Error('Team member nahi mila.');
  if (empStatusOf_(member) !== 'Left') throw new Error('FNF sirf Left member ka hoga. Pehle Teams tab se Left mark karo.');
  var today = istParts_(new Date()).date;
  var code = clean_(member.empCode, 30).toLowerCase();
  var sh = sheet_('Incentives');
  var rows = sh.getDataRange().getValues();
  var paidNow = 0, entries = 0;
  for (var i = 1; i < rows.length; i++) {
    var mine = normEmail_(rows[i][INCENTIVE_FIELDS.indexOf('memberEmail')]) === email ||
      (code && clean_(rows[i][INCENTIVE_FIELDS.indexOf('empCode')], 30).toLowerCase() === code);
    if (!mine) continue;
    if (clean_(rows[i][INCENTIVE_FIELDS.indexOf('status')], 20) === 'Paid') continue;
    var till = String(rows[i][INCENTIVE_FIELDS.indexOf('replacementTill')] || '').slice(0, 10);
    if (till && till >= today) continue; // Replacement Active abhi due nahi, FNF me nahi jayega
    sh.getRange(i + 1, INCENTIVE_FIELDS.indexOf('status') + 1).setValue('Paid');
    paidNow += Number(rows[i][INCENTIVE_FIELDS.indexOf('amount')]) || 0;
    entries++;
  }
  var ush = sheet_('Users'); var urows = ush.getDataRange().getValues();
  for (var k = 1; k < urows.length; k++) {
    if (normEmail_(urows[k][0]) !== email) continue;
    ush.getRange(k + 1, USER_FIELDS.indexOf('fnfStatus') + 1).setValue('Paid');
    ush.getRange(k + 1, USER_FIELDS.indexOf('fnfPaidDate') + 1).setValue(today);
    break;
  }
  return { email: email, fnfStatus: 'Paid', fnfPaidDate: today, paidNow: paidNow, entriesPaid: entries };
}
function normNameKey_(v) {
  return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function invoiceNoFromText_(v) {
  var s = String(v || '');
  var m = s.match(/\bHWP\/\d{4}-\d{2}\/\d{1,6}\b/i) ||
    s.match(/invoice\s*(?:no\.?|number|#)?\s*[:#-]?\s*([A-Z0-9][A-Z0-9\/-]{2,40})/i);
  return m ? clean_(m[1] || m[0], 60) : '';
}
function accountInvoiceNoForCandidate_(accounts, candidate) {
  var cand = normNameKey_(candidate && candidate.name);
  var company = normNameKey_(candidate && candidate.placedCompany);
  if (!cand) return '';
  for (var i = 0; i < accounts.length; i++) {
    var a = accounts[i];
    var hay = normNameKey_([a.party, a.reference, a.notes].join(' '));
    if (hay.indexOf(cand) < 0) continue;
    if (company && hay.indexOf(company) < 0 && normNameKey_(a.party) !== company) {
      // Candidate name match is still useful, but prefer an exact company match below.
      continue;
    }
    var no = invoiceNoFromText_(a.reference) || invoiceNoFromText_(a.notes);
    if (no) return no; // ONLY the number leaves Accounts; amount/full invoice never exposed here.
  }
  for (var j = 0; j < accounts.length; j++) {
    var b = accounts[j];
    if (normNameKey_([b.party, b.reference, b.notes].join(' ')).indexOf(cand) < 0) continue;
    var no2 = invoiceNoFromText_(b.reference) || invoiceNoFromText_(b.notes);
    if (no2) return no2;
  }
  return '';
}
/* Team dashboard Emp Code wise: DOJ, candidate placed count/list, incentives calc.
   One user one visibility: team sirf apna record, owner sabka (server-side filter).
   Placed = Candidates status Placed jinka addedBy is member (empCode/naam) se match kare.
   Incentive calc: candidate joining Rs200, company hiring Rs500 (Incentives sheet entries). */
function teamDashboard_(session) {
  var members = [];
  readAll_('Users', USER_FIELDS).forEach(function (u) {
    var role = storedRole_(u.role);
    if (role !== 'hr' && role !== 'freelancer') return;
    members.push({ name: clean_(u.name, 80) || u.email, role: role, empCode: clean_(u.empCode, 30),
      email: normEmail_(u.email), phone: normPhone_(u.phone), position: clean_(u.position, 80),
      joiningDate: String(u.joiningDate || '').slice(0, 10),
      empStatus: empStatusOf_(u), leaveDate: String(u.leaveDate || '').slice(0, 10),
      fnfStatus: clean_(u.fnfStatus, 20), fnfPaidDate: String(u.fnfPaidDate || '').slice(0, 10),
      internshipMonths: Number(u.internshipMonths) || '', internshipEndDate: String(u.internshipEndDate || '').slice(0, 10),
      addedAt: u.addedAt || '' });
  });
  if (session.role !== 'owner') {
    members = members.filter(function (m) { return m.email === normEmail_(session.email); });
    if (!members.length) members = [{ name: session.name || session.email, role: session.role,
      empCode: session.empCode || '', email: normEmail_(session.email), phone: session.phone || '',
      position: '', joiningDate: '', addedAt: '' }];
  }
  var candidates = readAll_('Candidates', CANDIDATE_FIELDS);
  var incentives = readAll_('Incentives', INCENTIVE_FIELDS);
  var accounts = readAll_('Accounts', ACCOUNT_FIELDS); // server-side only; only invoiceNo is returned below
  var allTasks = readAll_('TeamTasks', TEAM_TASK_FIELDS).map(publicTeamTask_);
  members.forEach(function (m) {
    var code = m.empCode.toLowerCase(), nm = m.name.toLowerCase();
    function mine(addedBy) {
      var a = String(addedBy || '').toLowerCase();
      if (!a) return false;
      if (code && a.indexOf(code) >= 0) return true;
      return nm && a.indexOf(nm) === 0;
    }
    var rows = incentives.filter(function (r) {
      return normEmail_(r.memberEmail) === m.email ||
        (code && clean_(r.empCode, 30).toLowerCase() === code);
    });
    var myCands = candidates.filter(function (c) { return mine(c.addedBy); });
    var placedByKey = {};
    function addPlaced(c, incentiveRow) {
      if (!c || !clean_(c.name, 100)) return;
      var key = normNameKey_(c.name) + '|' + normNameKey_(c.placedCompany) + '|' + String(c.joiningDate || '').slice(0, 10);
      var existing = placedByKey[key];
      var invoiceNo = clean_(c.invoiceNo, 60) ||
        clean_(incentiveRow && incentiveRow.invoiceNo, 60) ||
        invoiceNoFromText_(incentiveRow && incentiveRow.notes) ||
        accountInvoiceNoForCandidate_(accounts, c);
      if (existing) {
        if (!existing.invoiceNo && invoiceNo) existing.invoiceNo = invoiceNo;
        if (!existing.profile && c.profile) existing.profile = c.profile;
        if (!existing.placedCompany && c.placedCompany) existing.placedCompany = c.placedCompany;
        if (!existing.joiningDate && c.joiningDate) existing.joiningDate = String(c.joiningDate).slice(0, 10);
        return;
      }
      placedByKey[key] = { empCode: m.empCode || '', memberName: m.name || '',
        name: c.name || '', profile: c.profile || '', placedCompany: c.placedCompany || '',
        joiningDate: String(c.joiningDate || '').slice(0, 10),
        invoiceNo: invoiceNo || '', addedAt: c.addedAt || c.createdAt || '' };
    }
    myCands.filter(function (c) { return c.status === 'Placed'; }).forEach(function (c) { addPlaced(c, null); });
    // Incentive entry bhi Emp -> candidate placement ka record hai, chahe candidate kisi aur ne add kiya ho.
    rows.filter(function (r) { return r.type === 'candidate_joining' && clean_(r.candidateOrCompany, 160); })
      .forEach(function (r) {
        var candKey = normNameKey_(r.candidateOrCompany);
        var match = candidates.filter(function (c) {
          return c.status === 'Placed' && normNameKey_(c.name) === candKey;
        })[0];
        if (match) addPlaced(match, r);
        else addPlaced({ name: clean_(r.candidateOrCompany, 100), profile: '', placedCompany: '',
          joiningDate: String(r.date || '').slice(0, 10), placedSalary: '', invoiceNo: r.invoiceNo || '',
          addedAt: r.createdAt || '' }, r);
      });
    m.candidatesAdded = myCands.length;
    m.placedList = Object.keys(placedByKey).map(function (k) { return placedByKey[k]; })
      .sort(function (x, y) { return String(y.joiningDate).localeCompare(String(x.joiningDate)); });
    m.placedCount = m.placedList.length;
    var joinCount = rows.filter(function (r) { return r.type === 'candidate_joining'; }).length;
    var compCount = rows.filter(function (r) { return r.type === 'company_hiring'; }).length;
    var total = 0, pending = 0, paid = 0;
    rows.forEach(function (r) { var a = Number(r.amount) || 0; total += a;
      if (r.status === 'Paid') paid += a; else pending += a; });
    m.tasks = allTasks.filter(function (t) { return t.memberEmail === m.email || (code && t.empCode.toLowerCase() === code); });
    var doneTasks = m.tasks.filter(function (t) { return t.status === 'Done'; }).length;
    var checkTotal = 0, checkDone = 0;
    m.tasks.forEach(function (t) { checkTotal += t.checklist.length; checkDone += t.checklist.filter(function(c){return c.done;}).length; });
    m.progress = { taskTotal: m.tasks.length, taskDone: doneTasks, taskPending: m.tasks.length - doneTasks,
      checklistTotal: checkTotal, checklistDone: checkDone,
      percent: m.tasks.length ? Math.round(m.tasks.reduce(function(a,t){return a+t.progress;},0) / m.tasks.length) : 0 };
    m.incentives = { candidateJoiningCount: joinCount, companyHiringCount: compCount,
      candidateJoiningAmount: joinCount * INCENTIVE_TYPES.candidate_joining,
      companyHiringAmount: compCount * INCENTIVE_TYPES.company_hiring,
      calculatedTotal: joinCount * INCENTIVE_TYPES.candidate_joining + compCount * INCENTIVE_TYPES.company_hiring,
      recordedTotal: total, pending: pending, paid: paid, entries: rows.length };
  });
  members.sort(function (x, y) {
    return String(x.empCode || 'ZZZ').localeCompare(String(y.empCode || 'ZZZ')) || x.name.localeCompare(y.name);
  });
  var common = null;
  if (session.role === 'owner') {
    var tt = members.reduce(function(a,m){return a+m.progress.taskTotal;},0);
    var td = members.reduce(function(a,m){return a+m.progress.taskDone;},0);
    var ct = members.reduce(function(a,m){return a+m.progress.checklistTotal;},0);
    var cd = members.reduce(function(a,m){return a+m.progress.checklistDone;},0);
    common = { members: members.length,
      placed: members.reduce(function(a,m){return a+m.placedCount;},0),
      candidatesAdded: members.reduce(function(a,m){return a+m.candidatesAdded;},0),
      taskTotal: tt, taskDone: td, taskPending: tt-td,
      checklistTotal: ct, checklistDone: cd,
      progressPercent: tt ? Math.round(members.reduce(function(a,m){return a+m.tasks.reduce(function(x,t){return x+t.progress;},0);},0)/tt) : 0,
      incentiveCalculated: members.reduce(function(a,m){return a+m.incentives.calculatedTotal;},0),
      incentivePending: members.reduce(function(a,m){return a+m.incentives.pending;},0),
      incentivePaid: members.reduce(function(a,m){return a+m.incentives.paid;},0) };
  }
  return { members: members, commonReport: common, rates: { candidateJoining: INCENTIVE_TYPES.candidate_joining,
    companyHiring: INCENTIVE_TYPES.company_hiring } };
}

function parseChecklist_(v) {
  var arr = [];
  try { arr = typeof v === 'string' ? JSON.parse(v || '[]') : (v || []); } catch (e) { arr = []; }
  if (!Array.isArray(arr)) arr = [];
  return arr.slice(0, 30).map(function (c) {
    if (typeof c === 'string') return { text: clean_(c, 160), done: false };
    return { text: clean_(c && c.text, 160), done: !!(c && c.done) };
  }).filter(function (c) { return c.text; });
}
function taskProgress_(status, progress, checklist) {
  if (status === 'Done') return 100;
  if (checklist.length) return Math.round(checklist.filter(function(c){return c.done;}).length * 100 / checklist.length);
  var p = Math.round(Number(progress) || 0);
  return Math.max(0, Math.min(99, p));
}
function publicTeamTask_(t) {
  var checklist = parseChecklist_(t.checklistJson);
  var status = TEAM_TASK_STATUSES.indexOf(clean_(t.status, 30)) >= 0 ? clean_(t.status, 30) : 'Pending';
  return { id: t.id, createdAt: t.createdAt || '', updatedAt: t.updatedAt || '',
    empCode: clean_(t.empCode, 30), memberName: clean_(t.memberName, 80),
    memberEmail: normEmail_(t.memberEmail), title: clean_(t.title, 160),
    detail: clean_(t.detail, 600), dueDate: String(t.dueDate || '').slice(0,10),
    priority: ['High','Medium','Low'].indexOf(clean_(t.priority,20)) >= 0 ? clean_(t.priority,20) : 'Medium',
    status: status, progress: taskProgress_(status, t.progress, checklist),
    checklist: checklist, assignedBy: clean_(t.assignedBy, 80) };
}
function findTeamMember_(email, empCode) {
  var found = null;
  readAll_('Users', USER_FIELDS).forEach(function (u) {
    var role = storedRole_(u.role);
    if (role !== 'hr' && role !== 'freelancer') return;
    if ((email && normEmail_(u.email) === normEmail_(email)) ||
        (empCode && clean_(u.empCode,30).toLowerCase() === clean_(empCode,30).toLowerCase()))
      found = { email: normEmail_(u.email), name: clean_(u.name,80), empCode: clean_(u.empCode,30), role: role };
  });
  return found;
}
function saveTeamTask_(session, d) {
  var member = findTeamMember_(d.memberEmail, d.empCode);
  if (!member) throw new Error('Team member choose karo.');
  var title = clean_(d.title, 160);
  if (!title) throw new Error('Task title daalo.');
  var checklist = parseChecklist_(d.checklist != null ? d.checklist :
    String(d.checklistText || '').split(/\n|;/).map(function(x){return x.trim();}).filter(Boolean));
  var status = TEAM_TASK_STATUSES.indexOf(clean_(d.status,30)) >= 0 ? clean_(d.status,30) : 'Pending';
  var now = new Date().toISOString();
  var obj = { id: clean_(d.id, 80) || Utilities.getUuid(), createdAt: now, updatedAt: now,
    empCode: member.empCode, memberName: member.name || member.email, memberEmail: member.email,
    title: title, detail: clean_(d.detail, 600),
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(clean_(d.dueDate,20)) ? clean_(d.dueDate,20) : '',
    priority: ['High','Medium','Low'].indexOf(clean_(d.priority,20)) >= 0 ? clean_(d.priority,20) : 'Medium',
    status: status, progress: taskProgress_(status, d.progress, checklist),
    checklistJson: JSON.stringify(checklist), assignedBy: session.name || session.email || 'Owner' };
  if (d.id) {
    var sh = sheet_('TeamTasks'); var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) if (rows[i][0] === d.id) {
      obj.createdAt = rows[i][1] || now;
      sh.getRange(i+1,1,1,TEAM_TASK_FIELDS.length).setValues([TEAM_TASK_FIELDS.map(function(f){return safeCell_(obj[f]);})]);
      return publicTeamTask_(obj);
    }
  }
  appendRow_('TeamTasks', TEAM_TASK_FIELDS, obj);
  return publicTeamTask_(obj);
}
function updateTeamTask_(session, d) {
  var id = clean_(d.id, 80);
  if (!id) throw new Error('Task nahi mila.');
  var sh = sheet_('TeamTasks'); var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] !== id) continue;
    var cur = {}; TEAM_TASK_FIELDS.forEach(function(f,j){cur[f]=rows[i][j];});
    if (session.role !== 'owner' && normEmail_(cur.memberEmail) !== normEmail_(session.email))
      throw new Error('Sirf apna task update kar sakte ho.');
    var checklist = d.checklist != null ? parseChecklist_(d.checklist) : parseChecklist_(cur.checklistJson);
    var status = TEAM_TASK_STATUSES.indexOf(clean_(d.status,30)) >= 0 ? clean_(d.status,30) : cur.status;
    if (checklist.length && checklist.every(function(c){return c.done;})) status = 'Done';
    else if (status === 'Done' && checklist.length) checklist = checklist.map(function(c){return {text:c.text,done:true};});
    cur.status = status; cur.checklistJson = JSON.stringify(checklist);
    cur.progress = taskProgress_(status, d.progress != null ? d.progress : cur.progress, checklist);
    cur.updatedAt = new Date().toISOString();
    sh.getRange(i+1,1,1,TEAM_TASK_FIELDS.length).setValues([TEAM_TASK_FIELDS.map(function(f){return safeCell_(cur[f]);})]);
    return publicTeamTask_(cur);
  }
  throw new Error('Task nahi mila.');
}
function deleteUser_(email) {
  email = normEmail_(email);
  var target = null;
  readAll_('Users', USER_FIELDS).forEach(function (u) { if (normEmail_(u.email) === email) target = u; });
  if (target && clean_(target.empCode, 30))
    throw new Error('Emp Code wala member delete nahi hoga — code dobara assign nahi hota. Teams tab se Left mark karo, login band ho jayega aur data safe rahega.');
  var sh = sheet_('Users');
  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) if (normEmail_(rows[i][0]) === email) sh.deleteRow(i + 1);
  // Also kill that user's live sessions immediately.
  var ss = sheet_('Sessions');
  var srows = ss.getDataRange().getValues();
  for (var j = srows.length - 1; j >= 1; j--) if (normEmail_(srows[j][1]) === email) ss.deleteRow(j + 1);
}
function dashboard_(session) {
  var candidates = readAll_('Candidates', CANDIDATE_FIELDS);
  var today = new Date().toISOString().slice(0, 10);
  var byStatus = {};
  CANDIDATE_STATUSES.forEach(function (s) { byStatus[s] = 0; });
  var newToday = 0;
  candidates.forEach(function (c) {
    if (byStatus[c.status] !== undefined) byStatus[c.status]++;
    if (String(c.createdAt).slice(0, 10) === today) newToday++;
  });
  var out = { totalCandidates: candidates.length, newToday: newToday, byStatus: byStatus,
    placedCandidates: byStatus.Placed || 0 };
  if (session.role === 'owner') {           // client numbers: owner only
    var clients = readAll_('Clients', CLIENT_FIELDS);
    out.totalClients = clients.length;
    out.activeClients = clients.filter(function (c) {
      return c.status === 'Active' || c.status === 'Active Client' || c.status === 'Ongoing Client';
    }).length;
    var institutes = readAll_('Institutes', INSTITUTE_FIELDS);
    out.totalInstitutes = institutes.length;
    out.instituteTieUps = institutes.filter(function (i) { return i.status === 'Tie-up Done'; }).length;
    var acc = accountsSummary_();          // accounts totals: owner only
    out.totalIncome = acc.totalIncome;
    out.totalExpense = acc.totalExpense;
    out.netProfit = acc.netProfit;
    out.monthIncome = acc.monthIncome;
    out.monthExpense = acc.monthExpense;
    out.monthNet = acc.monthNet;
  }
  return out;
}

/* ---------------- accounts: P&L / payments / expenses (owner only) ---------------- */
function cleanAccount_(d) {
  var type = ACCOUNT_TYPES.indexOf(clean_(d.type, 20)) >= 0 ? clean_(d.type, 20) : 'Expense';
  var amount = Number(String(d.amount == null ? '' : d.amount).replace(/[,₹\s]/g, ''));
  if (!isFinite(amount) || amount <= 0) throw new Error('Enter a valid amount greater than 0.');
  var date = clean_(d.date, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = new Date().toISOString().slice(0, 10);
  var category = clean_(d.category, 80);
  if (!category) category = type === 'Income' ? 'Other Income' : type === 'Capital' ? 'Owner Capital' : 'Other Expense';
  var mode = PAYMENT_MODES.indexOf(clean_(d.paymentMode, 30)) >= 0 ? clean_(d.paymentMode, 30) : 'Other';
  return {
    date: date, type: type, category: category,
    party: clean_(d.party, 120), amount: Math.round(amount * 100) / 100,
    paymentMode: mode, reference: clean_(d.reference, 80), notes: clean_(d.notes, 1000)
  };
}
function saveAccount_(data) {
  var obj = cleanAccount_(data);
  var sh = sheet_('Accounts');
  var now = new Date().toISOString();
  if (data.id) {
    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0] === data.id) {
        obj.id = data.id;
        obj.createdAt = rows[i][1];
        obj.updatedAt = now;
        sh.getRange(i + 1, 1, 1, ACCOUNT_FIELDS.length)
          .setValues([ACCOUNT_FIELDS.map(function (f) { return safeCell_(obj[f]); })]);
        return obj;
      }
    }
    throw new Error('Entry not found. Refresh and try again.');
  }
  obj.id = Utilities.getUuid();
  obj.createdAt = now;
  obj.updatedAt = now;
  appendRow_('Accounts', ACCOUNT_FIELDS, obj);
  return obj;
}
function accountsSummary_() {
  var rows = readAll_('Accounts', ACCOUNT_FIELDS);
  var month = new Date().toISOString().slice(0, 7);
  var out = { totalIncome: 0, totalExpense: 0, totalCapital: 0, netProfit: 0,
    monthIncome: 0, monthExpense: 0, monthNet: 0, month: month,
    incomeByCategory: {}, expenseByCategory: {}, entries: rows.length, totalReceivable: 0 };
  rows.forEach(function (r) {
    var amt = Number(r.amount) || 0;
    var cat = String(r.category || 'Other');
    var inMonth = sheetDateStr_(r.date).slice(0, 7) === month;
    if (r.type === 'Income' && /Payment:\s*Pending/i.test(String(r.notes || ''))) {
      out.totalReceivable = (out.totalReceivable || 0) + amt; // pending invoice, not income yet
    } else if (r.type === 'Income') {
      out.totalIncome += amt;
      out.incomeByCategory[cat] = (out.incomeByCategory[cat] || 0) + amt;
      if (inMonth) out.monthIncome += amt;
    } else if (r.type === 'Capital') {
      out.totalCapital += amt;  // capital is not income; excluded from P&L
    } else if (r.type === 'Expense') {
      out.totalExpense += amt;
      out.expenseByCategory[cat] = (out.expenseByCategory[cat] || 0) + amt;
      if (inMonth) out.monthExpense += amt;
    }
  });
  ['totalIncome','totalExpense','totalCapital','monthIncome','monthExpense'].forEach(function (k) {
    out[k] = Math.round(out[k] * 100) / 100;
  });
  out.netProfit = Math.round((out.totalIncome - out.totalExpense) * 100) / 100;
  out.monthNet = Math.round((out.monthIncome - out.monthExpense) * 100) / 100;
  return out;
}

/* ---------------- validation / sanitisation ---------------- */
function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || 200);
}
function safeCell_(v) {
  var s = String(v == null ? '' : v);
  // Stop spreadsheet formula injection from public form input.
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}
function normEmail_(v) { return clean_(v, 120).toLowerCase(); }
function isEmail_(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }
function safeHttpsUrl_(v) {
  var u = clean_(v, 300);
  return /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : '';
}
function normPhone_(v) {
  var digits = String(v == null ? '' : v).replace(/\D/g, '');
  if (digits.length === 12 && digits.indexOf('91') === 0) digits = digits.slice(2);
  if (digits.length === 11 && digits.charAt(0) === '0') digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}
function cleanCandidate_(d) {
  var email = normEmail_(d.email);
  if (email && !isEmail_(email)) throw new Error('Enter a valid candidate email');
  return {
    name: clean_(d.name, 100), phone: clean_(d.phone, 20), email: email,
    location: clean_(d.location, 80), profile: clean_(d.profile, 100),
    experience: clean_(d.experience, 60), currentSalary: clean_(d.currentSalary, 40),
    expectedSalary: clean_(d.expectedSalary, 40), resumeLink: safeHttpsUrl_(d.resumeLink),
    notes: clean_(d.notes, 3000), status: clean_(d.status, 30) || 'New',
    source: clean_(d.source, 40) || 'AI Hub',
    placedCompany: clean_(d.placedCompany, 120),
    joiningDate: /^\d{4}-\d{2}-\d{2}$/.test(clean_(d.joiningDate, 20)) ? clean_(d.joiningDate, 20) : '',
    placedSalary: clean_(d.placedSalary, 40),
    serviceTillDate: /^\d{4}-\d{2}-\d{2}$/.test(clean_(d.serviceTillDate, 20)) ? clean_(d.serviceTillDate, 20) : '',
    invoiceNo: clean_(d.invoiceNo, 60),
    skills: clean_(d.skills, 600), qualification: clean_(d.qualification, 160),
    preferredLocation: clean_(d.preferredLocation, 160), noticePeriod: clean_(d.noticePeriod, 60),
    availability: clean_(d.availability, 60), preferredMode: clean_(d.preferredMode, 60),
    employmentType: clean_(d.employmentType, 60), industry: clean_(d.industry, 100),
    communicationSkills: clean_(d.communicationSkills, 200), currentTitle: clean_(d.currentTitle, 120),
    candidateSummary: clean_(d.candidateSummary, 1500)
  };
}
function cleanClient_(d) {
  var email = normEmail_(d.email);
  if (email && !isEmail_(email)) throw new Error('Enter a valid client email');
  if (!clean_(d.company, 120)) throw new Error('Company name is required.');
  return {
    company: clean_(d.company, 120), contactPerson: clean_(d.contactPerson, 100),
    phone: clean_(d.phone, 20), email: email, location: clean_(d.location, 80),
    requirement: clean_(d.requirement, 200), status: clean_(d.status, 30) || 'Lead',
    notes: clean_(d.notes, 1000), industry: clean_(d.industry, 100),
    ownerName: clean_(d.ownerName, 100), mailSentDate: clean_(d.mailSentDate, 20),
    companyType: CLIENT_TYPES.indexOf(clean_(d.companyType, 40)) >= 0
      ? clean_(d.companyType, 40) : 'Company',
    website: clean_(d.website, 200), servicesRequired: clean_(d.servicesRequired, 120),
    verificationStatus: clean_(d.verificationStatus, 60), syncStatus: clean_(d.syncStatus, 40),
    assignedManager: clean_(d.assignedManager, 100), lastContactDate: clean_(d.lastContactDate, 20),
    nextFollowUpDate: clean_(d.nextFollowUpDate, 20), registrationSource: clean_(d.registrationSource, 60),
    lastInvoiceNo: clean_(d.lastInvoiceNo, 60), lastPurchase: clean_(d.lastPurchase, 300),
    lastPaymentAt: clean_(d.lastPaymentAt, 40), purchaseHistory: clean_(d.purchaseHistory, 3000)
  };
}

function cleanInstitute_(d) {
  var email = normEmail_(d.email);
  if (email && !isEmail_(email)) throw new Error('Enter a valid institute email');
  if (!clean_(d.institute, 160)) throw new Error('Institute name is required.');
  return {
    institute: clean_(d.institute, 160), courses: clean_(d.courses, 120),
    location: clean_(d.location, 120), phone: clean_(d.phone, 30), email: email,
    placementPerson: clean_(d.placementPerson, 100),
    status: clean_(d.status, 30) || 'Lead', notes: clean_(d.notes, 1000)
  };
}

/* ---- HWP Books authors: public Sell Your Book form -> CRM BookAuthors ---- */
function bookUploadFolder_() {
  var folders = DriveApp.getFoldersByName('HWP Books Uploads');
  return folders.hasNext() ? folders.next() : DriveApp.createFolder('HWP Books Uploads');
}
/* Validate + save one author upload. Book file stays private; only the
   cover is link-viewable so the store listing can show it after approval. */
/* Strict server-side upload check. Pehle mime OR extension me se ek sahi
   hona kaafi tha (rename karke spoof ho sakta tha); ab:
   - extension aur mime (agar bheja gaya) ek dusre se match karein,
   - base64 sirf base64 alphabet me ho, decoded size byte-cap ke andar ho,
   - file ke magic bytes usi type ke hon (PDF %PDF-, JPG/PNG/WEBP signature,
     DOC OLE header), aur DOCX/EPUB asal ZIP package ho jisme expected
     andar ki file ho — sirf .docx naam wala koi bhi ZIP nahi chalega.
   Save hamesha canonical mime se hota hai, client ke bheje mime se nahi. */
function validateUpload_(file, kind) {
  var specs = {
    book:   { label: 'Book file', maxBytes: 10 * 1024 * 1024, sizeMsg: 'Book file is too large. Please upload a file under 10 MB, or send it on WhatsApp 8700722831.',
              typeMsg: 'Book file must be PDF, EPUB or Word (DOC/DOCX). Please choose the correct file.' },
    cover:  { label: 'Cover image', maxBytes: 3 * 1024 * 1024, sizeMsg: 'Cover image is too large. Please upload an image under 3 MB.',
              typeMsg: 'Cover image must be JPG, PNG or WEBP. Please choose the correct image.' },
    resume: { label: 'Resume', maxBytes: 3 * 1024 * 1024, sizeMsg: 'Resume file is too large. Please upload a file under 3 MB.',
              typeMsg: 'Please upload a PDF or Word resume.' }
  };
  var mimeByExt = {
    pdf: 'application/pdf', epub: 'application/epub+zip',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp'
  };
  var allowedExt = {
    book: ['pdf', 'epub', 'doc', 'docx'],
    cover: ['jpg', 'jpeg', 'png', 'webp'],
    resume: ['pdf', 'doc', 'docx']
  };
  var spec = specs[kind];
  try {
    if (!validObject_(file)) throw new Error(spec.typeMsg);
    var rawName = validString_(file.fileName, 120, 'fileName', true);
    var name = rawName.replace(/[^\w.\- ]/g, '').slice(0, 90);
    var ext = (name.split('.').pop() || '').toLowerCase();
    if (!name || name.indexOf('.') < 1 || allowedExt[kind].indexOf(ext) < 0)
      throw new Error(spec.typeMsg);
    var mime = validString_(file.mimeType, 100, 'mimeType').toLowerCase().split(';')[0].trim();
    // Kuch browser EPUB/DOCX ka mime khaali bhejte hain: mime ho to pair
    // match zaroori hai, na ho to extension + magic bytes decide karte hain.
    if (mime && mime !== mimeByExt[ext] && !(ext === 'jpg' && mime === 'image/jpg'))
      throw new Error(spec.typeMsg);
    if (typeof file.base64 !== 'string' || !file.base64)
      throw new Error(spec.label + ' could not be read. Please choose it again.');
    var b64 = file.base64.replace(/\s/g, '');
    if (b64.length > Math.ceil(spec.maxBytes * 4 / 3) + 4) throw new Error(spec.sizeMsg);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 === 1)
      throw new Error(spec.label + ' could not be read. Please choose it again.');
    var bytes;
    try { bytes = Utilities.base64Decode(b64); }
    catch (e) { throw new Error(spec.label + ' could not be read. Please choose it again.'); }
    if (!bytes || bytes.length === 0) throw new Error(spec.label + ' is empty. Please choose it again.');
    if (bytes.length > spec.maxBytes) throw new Error(spec.sizeMsg);
    function byteAt(i) { return bytes[i] & 0xff; }
    function startsWith(arr) {
      if (bytes.length < arr.length) return false;
      for (var i = 0; i < arr.length; i++) if (byteAt(i) !== arr[i]) return false;
      return true;
    }
    var magicOk = false;
    if (ext === 'pdf') magicOk = startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]);            // %PDF-
    else if (ext === 'jpg' || ext === 'jpeg') magicOk = startsWith([0xff, 0xd8, 0xff]);
    else if (ext === 'png') magicOk = startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    else if (ext === 'webp') magicOk = bytes.length >= 12 && startsWith([0x52, 0x49, 0x46, 0x46]) &&
      byteAt(8) === 0x57 && byteAt(9) === 0x45 && byteAt(10) === 0x42 && byteAt(11) === 0x50; // RIFF....WEBP
    else if (ext === 'doc') magicOk = startsWith([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // OLE
    else if (ext === 'docx' || ext === 'epub') {
      magicOk = startsWith([0x50, 0x4b, 0x03, 0x04]);                                    // PK zip
      if (magicOk) {
        try {
          var names = Utilities.unzip(Utilities.newBlob(bytes, 'application/zip', name))
            .map(function (b) { return String(b.getName() || ''); });
          magicOk = (ext === 'docx')
            ? names.some(function (n) { return n === '[Content_Types].xml' || n.indexOf('word/') === 0; })
            : names.some(function (n) { return n === 'META-INF/container.xml' || n === 'mimetype'; });
        } catch (e) { magicOk = false; }
      }
    }
    if (!magicOk) throw new Error(spec.typeMsg);
    return { name: name, ext: ext, mime: mimeByExt[ext], bytes: bytes, size: bytes.length };
  } catch (err) {
    logSecurityEvent_('upload_rejected', 'warning', null, '',
      kind + ' upload rejected: ' + String(err && err.message || err));
    throw err;
  }
}
function checkBookUpload_(file, kind) {
  if (!file) return null;
  if (!validObject_(file)) throw new Error('Invalid file upload.');
  if (!file.base64 && !file.fileName && !file.mimeType) return null; // optional upload, kuch bheja hi nahi
  return validateUpload_(file, kind);
}
function saveBookUpload_(file, kind, authorName, bookTitle) {
  var checked = checkBookUpload_(file, kind);
  if (!checked) return null;
  var blob = Utilities.newBlob(checked.bytes, checked.mime,
    authorName + ' - ' + bookTitle + ' - ' + kind + (checked.name ? ' - ' + checked.name : ''));
  var saved = bookUploadFolder_().createFile(blob);
  if (kind === 'cover') {
    try { saved.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    return { fileName: checked.name, link: 'https://drive.google.com/thumbnail?id=' + saved.getId() + '&sz=w600' };
  }
  return { fileName: checked.name, link: saved.getUrl() }; // private: owner-only in CRM
}

function submitAuthorInquiry_(d) {
  publicRateLimit_('authorinquiry', normEmail_(d.email), 5, 100);
  var name = clean_(d.name, 80);
  var email = normEmail_(d.email);
  var phone = clean_(d.phone, 20);
  var category = clean_(d.category, 40);
  var message = clean_(d.message, 1000);
  if (!name) throw new Error('Please enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
  if (AUTHOR_INQUIRY_CATEGORIES.indexOf(category) < 0) throw new Error('Please choose an inquiry category.');
  if (!message) throw new Error('Please write your message.');
  if (d.consent !== true && d.consent !== 'yes') throw new Error('Please accept the privacy notice to continue.');
  var now = new Date().toISOString();
  var dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  var dup = readAll_('AuthorInquiries', AUTHOR_INQUIRY_FIELDS).filter(function (r) {
    return normEmail_(r.email) === email && clean_(r.message, 1000) === message &&
      new Date(r.createdAt).getTime() > dayAgo;
  });
  if (dup.length) return { ok: true, duplicate: true, id: dup[0].id,
    message: 'Your inquiry is already saved with HR World Prime. We will connect with you soon.' };
  var row = { id: Utilities.getUuid(), createdAt: now, name: name, email: email,
    phone: phone, category: category, message: message,
    source: 'Author Profile - nidhi-tanwar.html', consent: 'yes', status: 'New',
    assignedTo: '', followUpDate: '', notes: '', addedBy: 'Visitor (self)', updatedAt: now };
  appendRow_('AuthorInquiries', AUTHOR_INQUIRY_FIELDS, row);
  try {
    MailApp.sendEmail(NOTIFY_EMAIL, 'New author inquiry: ' + name + ' (' + category + ')',
      'A new inquiry came from the author profile page.\n\nName: ' + name +
      '\nEmail: ' + email + (phone ? '\nPhone: ' + phone : '') +
      '\nCategory: ' + category + '\nMessage: ' + message +
      '\n\nLogin to the AI Hub CRM to review it.');
  } catch (err) { /* notification is best-effort; data is already saved */ }
  return { ok: true, duplicate: false, id: row.id,
    message: 'Thank you. Your inquiry is saved with HR World Prime. We will connect with you soon.' };
}
function updateAuthorInquiry_(id, d) {
  var sh = sheet_('AuthorInquiries'), rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === id) {
      var status = clean_(d.status, 30) || rows[i][AUTHOR_INQUIRY_FIELDS.indexOf('status')];
      if (AUTHOR_INQUIRY_STATUSES.indexOf(status) < 0) throw new Error('Invalid status.');
      var set = function (field, value) {
        sh.getRange(i + 1, AUTHOR_INQUIRY_FIELDS.indexOf(field) + 1).setValue(value);
      };
      set('status', status);
      if (d.assignedTo !== undefined) set('assignedTo', clean_(d.assignedTo, 80));
      if (d.followUpDate !== undefined) set('followUpDate', clean_(d.followUpDate, 30));
      if (d.notes !== undefined) set('notes', clean_(d.notes, 1000));
      set('updatedAt', new Date().toISOString());
      return { ok: true, id: id, status: status };
    }
  }
  throw new Error('Inquiry not found.');
}
function submitBookAuthor_(d) {
  publicRateLimit_('bookauthor', normPhone_(d.whatsapp || d.phone), 5, 100); // upload storage abuse band
  var authorName = clean_(d.authorName || d.name, 80);
  var bookTitle = clean_(d.bookTitle || d.title, 160);
  var whatsapp = normPhone_(d.whatsapp || d.phone);
  if (!authorName) throw new Error('Please enter your name.');
  if (!bookTitle) throw new Error('Please enter your book title.');
  if (!whatsapp) throw new Error('Please enter a valid 10-digit WhatsApp number.');
  var price = Number(d.price) || 0;
  if (price < 0 || price > 100000) throw new Error('Please enter a valid book price.');
  var description = clean_(d.description, 500);
  // Validate files before saving anything, so a bad file saves nothing.
  checkBookUpload_(d.bookFile, 'book');
  checkBookUpload_(d.coverFile, 'cover');
  var bookFile = saveBookUpload_(d.bookFile, 'book', authorName, bookTitle);
  var coverFile = saveBookUpload_(d.coverFile, 'cover', authorName, bookTitle);
  var titleKey = bookTitle.toLowerCase().replace(/\s+/g, ' ');
  var existing = readAll_('BookAuthors', BOOK_AUTHOR_FIELDS).filter(function (a) {
    return normPhone_(a.whatsapp) === whatsapp &&
      clean_(a.bookTitle, 160).toLowerCase().replace(/\s+/g, ' ') === titleKey;
  });
  var now = new Date().toISOString();
  if (existing.length) {
    /* Security: bina OTP proof ke existing book file/price kabhi update
       nahi hoga. Generic jawab, record untouched. */
    logSecurityEvent_('book_author_duplicate_public', 'warning', null, whatsapp,
      'Public book author resubmission; existing record not changed.');
    return { ok: true, duplicate: true,
      message: 'Your book is already shared with HWP Books. Our team will connect with you on WhatsApp. Kuch badalna ho to WhatsApp 8700722831 par batao.' };
  }
  var row = {
    id: Utilities.getUuid(), createdAt: now, authorName: authorName,
    bookTitle: bookTitle, whatsapp: whatsapp, status: 'New',
    source: 'HWP Books - Sell Your Book', addedBy: 'Author (self)',
    updatedAt: now, notes: clean_(d.notes, 500),
    price: price || '', description: description,
    bookFileName: bookFile ? bookFile.fileName : '',
    bookFileLink: bookFile ? bookFile.link : '',
    coverFileName: coverFile ? coverFile.fileName : '',
    coverFileLink: coverFile ? coverFile.link : '',
    listedAt: ''
  };
  appendRow_('BookAuthors', BOOK_AUTHOR_FIELDS, row);
  try {
    MailApp.sendEmail(NOTIFY_EMAIL, 'New HWP Books author: ' + authorName + ' (' + bookTitle + ')',
      'A new author shared a book on HWP Books.\n\nAuthor: ' + authorName +
      '\nBook title: ' + bookTitle + '\nWhatsApp: ' + whatsapp +
      '\nBook file uploaded: ' + (bookFile ? 'Yes' : 'No') +
      '\nCover uploaded: ' + (coverFile ? 'Yes' : 'No') +
      '\n\nLogin to the AI Hub CRM > Book Authors to review and approve listing.');
  } catch (err) { /* notification is best-effort; data is already saved */ }
  return { ok: true, duplicate: false, id: row.id,
    message: bookFile
      ? 'Thank you. Your book is uploaded and saved with HWP Books. Our team will review it and connect with you on WhatsApp.'
      : 'Thank you. Your book is saved with HWP Books. Please also send the book file on WhatsApp.' };
}
/* Public store: ONLY owner-approved (Listed) books. Book file link and
   author WhatsApp are never sent to the public page. */
function listStoreBooks_() {
  var books = readAll_('BookAuthors', BOOK_AUTHOR_FIELDS)
    .filter(function (a) { return a.status === 'Listed'; })
    .map(function (a) {
      /* Price/UPI sirf checkout ke baad; public list me payLink nahi. */
      return { id: a.id, authorName: a.authorName, bookTitle: a.bookTitle,
        description: a.description || '', coverFileLink: a.coverFileLink || '' };
    });
  return { ok: true, books: books };
}
function deleteBookAuthor_(id) {
  var exists = readAll_('BookAuthors', BOOK_AUTHOR_FIELDS).some(function (a) { return a.id === id; });
  if (!exists) throw new Error('Book author record not found.');
  deleteRow_('BookAuthors', id);
  return { ok: true };
}
function updateBookAuthorStatus_(id, status) {
  status = clean_(status, 30);
  if (BOOK_AUTHOR_STATUSES.indexOf(status) < 0) throw new Error('Invalid book author status.');
  var sh = sheet_('BookAuthors'), rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === id) {
      if (status === 'Listed' && !rows[i][BOOK_AUTHOR_FIELDS.indexOf('bookFileLink')]) {
        throw new Error('Book file is not uploaded yet. Ask the author to upload the book file before listing it on the store.');
      }
      sh.getRange(i + 1, BOOK_AUTHOR_FIELDS.indexOf('status') + 1).setValue(status);
      sh.getRange(i + 1, BOOK_AUTHOR_FIELDS.indexOf('updatedAt') + 1).setValue(new Date().toISOString());
      if (status === 'Listed') {
        sh.getRange(i + 1, BOOK_AUTHOR_FIELDS.indexOf('listedAt') + 1).setValue(new Date().toISOString());
      }
      return { ok: true, id: id, status: status };
    }
  }
  throw new Error('Book author record not found.');
}

/* ---- Job alerts (candidate): free email/WhatsApp alert subscription ---- */
function jobAlertSubscribe_(d) {
  if (clean_(d.website, 100)) return { ok: true, message: 'Job alert subscribed.' }; // honeypot
  var preference = clean_(d.preference, 30) || 'WhatsApp + Email';
  if (['WhatsApp', 'Email', 'WhatsApp + Email'].indexOf(preference) < 0) preference = 'WhatsApp + Email';
  var wantsWhatsApp = preference.indexOf('WhatsApp') >= 0;
  var wantsEmail = preference.indexOf('Email') >= 0;
  publicRateLimit_('jobalert', normEmail_(d.email) || normPhone_(d.phone), 5, 60);
  var email = normEmail_(d.email);
  if (wantsEmail && !isEmail_(email)) throw new Error('Please enter a valid email for job alerts.');
  if (email && !isEmail_(email)) throw new Error('Please enter a valid email for job alerts.');
  var phone = d.phone ? normPhone_(d.phone) : '';
  if (wantsWhatsApp && !phone) throw new Error('Please enter a valid 10-digit WhatsApp number for job alerts.');
  if (d.phone && !phone) throw new Error('Please enter a valid 10-digit mobile number.');
  var role = clean_(d.role, 80);
  var city = clean_(d.city, 60);
  var category = clean_(d.category, 80);
  var existing = readAll_('JobAlerts', JOB_ALERT_FIELDS).filter(function (a) {
    var sameContact = (email && normEmail_(a.email) === email) || (phone && normPhone_(a.phone) === phone);
    return sameContact && String(a.role || '').toLowerCase() === role.toLowerCase()
      && String(a.city || '').toLowerCase() === city.toLowerCase()
      && String(a.category || '').toLowerCase() === category.toLowerCase() && a.status === 'Active';
  });
  if (existing.length) return { ok: true, message: 'You are already subscribed for these job alerts.' };
  appendRow_('JobAlerts', JOB_ALERT_FIELDS, {
    id: Utilities.getUuid(), createdAt: new Date().toISOString(), name: clean_(d.name, 80),
    email: email, phone: phone,
    role: role, city: city, status: 'Active',
    source: clean_(d.source, 60) || 'AI Hub Job Alert',
    category: category, preference: preference
  });
  return { ok: true, message: 'Job alert subscribed. New matching openings will be shared with you.' };
}

/* ---- Resume upload: private Drive storage, never public ----
 * File HR World Prime ke private Drive folder me rehti hai. Public /
 * anyone-with-link sharing kabhi nahi hoti aur Drive link candidate,
 * client ya public page ko kabhi return nahi hota — sirf CRM backend
 * (Candidates.resumeLink) me internal reference rehta hai. Owner, ya
 * authorised client (direct response / paid unlock), backend se file
 * download karke dekhta hai. Replace karne par purani file trash hoti
 * hai taaki purana resume kahin pada na rahe. */
function driveFileIdFromLink_(link) {
  var m = String(link || '').match(/\/d\/([A-Za-z0-9_-]{10,})/) ||
          String(link || '').match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  return m ? m[1] : '';
}
function candidateRowByEmail_(email) {
  var rows = readAll_('Candidates', CANDIDATE_FIELDS)
    .filter(function (c) { return normEmail_(c.email) === normEmail_(email); });
  rows.sort(function (a, b) {
    return String(b.updatedAt || b.createdAt || '')
      .localeCompare(String(a.updatedAt || a.createdAt || ''));
  });
  return rows[0] || null;
}
/* Drive permission owner ke one-time Apps Script authorization se milti
 * hai. Tab tak resume private backend reference store me rehta hai:
 * base64 chunks ResumeFiles tab me (CRM sheet owner-only), reference
 * Candidates.resumeLink me 'hwp-resume:<id>'. Public URL banta hi nahi,
 * download sirf authorised backend action se hota hai. Drive authorize
 * hote hi naye upload khud private Drive me jayenge. */
function resumeChunkRows_(id) {
  return readAll_('ResumeFiles', RESUME_FILE_FIELDS)
    .filter(function (r) { return r.id === id; })
    .sort(function (a, b) { return Number(a.chunkIndex) - Number(b.chunkIndex); });
}
function saveResumeChunks_(email, checked) {
  var id = Utilities.getUuid();
  var b64 = Utilities.base64Encode(checked.bytes);
  var size = 40000, count = Math.ceil(b64.length / size), now = new Date().toISOString();
  for (var i = 0; i < count; i++) {
    appendRow_('ResumeFiles', RESUME_FILE_FIELDS, { id: id, createdAt: now,
      candidateEmail: normEmail_(email), fileName: checked.name,
      mimeType: checked.mime, size: checked.size, chunkIndex: i,
      chunkCount: count, data: b64.slice(i * size, (i + 1) * size) });
  }
  return 'hwp-resume:' + id;
}
function deleteResumeChunks_(ref) {
  if (String(ref || '').indexOf('hwp-resume:') !== 0) return;
  var id = String(ref).slice('hwp-resume:'.length);
  var sh = sheet_('ResumeFiles'), rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--)
    if (rows[i][0] === id) sh.deleteRow(i + 1);
}
function resumeMeta_(email) {
  var c = candidateRowByEmail_(email);
  if (!c || !clean_(c.resumeLink, 10))
    return { uploaded: false, fileName: '', size: 0, uploadedAt: '' };
  var meta = { uploaded: true, fileName: '', size: 0,
               uploadedAt: c.updatedAt || '' };
  if (String(c.resumeLink).indexOf('hwp-resume:') === 0) {
    var chunks = resumeChunkRows_(String(c.resumeLink).slice(11));
    if (chunks.length) {
      meta.fileName = clean_(chunks[0].fileName, 120);
      meta.size = Number(chunks[0].size) || 0;
      meta.uploadedAt = chunks[0].createdAt || meta.uploadedAt;
    }
    return meta;
  }
  var id = driveFileIdFromLink_(c.resumeLink);
  if (id) {
    try {
      var f = DriveApp.getFileById(id);
      var name = String(f.getName() || '');
      var prefix = normEmail_(email) + ' - ';
      if (name.indexOf(prefix) === 0) name = name.slice(prefix.length);
      meta.fileName = clean_(name, 120);
      meta.size = f.getSize();
      meta.uploadedAt = f.getLastUpdated().toISOString();
    } catch (e) { /* external link resume: uploaded hai, meta nahi */ }
  }
  return meta;
}
function saveResumeForEmail_(email, name, phone, d) {
  publicRateLimit_('resume', email, 10, 300); // Drive storage abuse band
  if (!validObject_(d) || !d.base64)
    throw new Error('Please choose a resume file under 3 MB.');
  var checked = validateUpload_(d, 'resume'); // PDF/DOC/DOCX, max 3 MB, magic bytes
  var existing = candidateRowByEmail_(email);
  var link = '', file = null;
  try {
    var folders = DriveApp.getFoldersByName('HR World Prime Resumes');
    var folder = folders.hasNext() ? folders.next()
      : DriveApp.createFolder('HR World Prime Resumes');
    var blob = Utilities.newBlob(checked.bytes, checked.mime,
      normEmail_(email) + ' - ' + checked.name);
    file = folder.createFile(blob); // private by default; no public sharing
    try { file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e0) {}
    link = file.getUrl(); // internal CRM reference only, kabhi return nahi
  } catch (driveErr) {
    link = saveResumeChunks_(email, checked); // private backend reference
  }
  var now = new Date().toISOString();
  if (existing) {
    var oldId = driveFileIdFromLink_(existing.resumeLink);
    var sh = sheet_('Candidates'), rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) if (rows[i][0] === existing.id) {
      sh.getRange(i + 1, CANDIDATE_FIELDS.indexOf('resumeLink') + 1).setValue(link);
      sh.getRange(i + 1, CANDIDATE_FIELDS.indexOf('updatedAt') + 1).setValue(now);
      break;
    }
    if (oldId && (!file || oldId !== file.getId())) {
      try { DriveApp.getFileById(oldId).setTrashed(true); } catch (e1) {}
    }
    if (String(existing.resumeLink || '').indexOf('hwp-resume:') === 0 &&
        existing.resumeLink !== link) {
      try { deleteResumeChunks_(existing.resumeLink); } catch (e2) {}
    }
  } else {
    appendRow_('Candidates', CANDIDATE_FIELDS, {
      id: Utilities.getUuid(), createdAt: now,
      name: clean_(name, 100) || 'Candidate', phone: normPhone_(phone),
      email: normEmail_(email), location: '', profile: 'Job Seeker',
      experience: '', currentSalary: '', expectedSalary: '',
      resumeLink: link, notes: 'Resume uploaded from HWP AI HUB.',
      status: 'New', updatedAt: now, source: 'AI Hub',
      placedCompany: '', joiningDate: '', placedSalary: '',
      serviceTillDate: '', addedAt: now, addedBy: 'Candidate (self)',
      invoiceNo: '' });
  }
  return { uploaded: true, fileName: checked.name, size: checked.size,
           uploadedAt: now };
}
function uploadResume_(s, d) {
  var meta = saveResumeForEmail_(s.email, s.name, phoneForEmail_(s.email), d);
  return { resume: meta,
    message: 'Resume uploaded securely. It stays private with HR World Prime.' };
}
function uploadJobResume_(req) {
  var s = requireJobApplySession_(req);
  var meta = saveResumeForEmail_(s.email, s.name, s.phone, req.data || {});
  return { resume: meta,
    message: 'Resume uploaded securely. It stays private with HR World Prime.' };
}
/* Candidate ko dikhne wala status: CRM status hi source hai, browser
 * copy nahi. Internal stages candidate ke saaf shabdon me map hote hain. */
function displayApplicationStatus_(status) {
  var st = clean_(status, 30);
  var map = { 'Pending Approval': 'Applied', 'Owner Rejected': 'Under Review',
    'On Hold': 'Under Review', 'Interview Scheduled': 'Interview',
    'Interview Done': 'Interview', 'Offer Released': 'Offer',
    'Hired': 'Joined' };
  return map[st] || st || 'Applied';
}
/* Candidate ko sirf ye fields: feedback/approvedBy/source/candidateId
   internal hain, kabhi candidate/employer/public ko nahi jate.
   Purani history note me feedback ghusa ho to wo bhi strip hota hai. */
function candidateSafeHistory_(a) {
  var fb = clean_(a.feedback || '', 500);
  return appHistory_(a.statusHistory).map(function (h) {
    var note = clean_(h.note, 200);
    if (fb && note.indexOf(fb) >= 0) note = clean_(note.split(fb).join(''), 200);
    return { step: clean_(h.step, 60),
             status: h.status ? displayApplicationStatus_(h.status) : '',
             at: clean_(h.at, 40), note: note };
  });
}
function candidateSafeApplication_(a) {
  var st = clean_(a.status, 30);
  if (st === 'Pending Approval') st = 'Applied';
  if (st === 'Owner Rejected') st = 'Under Review';
  return { id: a.id, createdAt: a.createdAt || '', jobId: a.jobId || '',
    jobTitle: a.jobTitle || '', company: a.company || '',
    candidateEmail: a.candidateEmail || '', candidateName: a.candidateName || '',
    status: st, updatedAt: a.updatedAt || '',
    interviewDate: a.interviewDate || '', interviewer: a.interviewer || '',
    joiningDate: a.joiningDate || '', mailSentAt: a.mailSentAt || '',
    hrViewedAt: a.hrViewedAt || '',
    companySentAt: a.companySentAt || '',
    companySendStatus: clean_(a.companySendStatus, 20),
    statusHistory: JSON.stringify(candidateSafeHistory_(a)) };
}
function getJobCandidateState_(req) {
  var s = requireJobApplySession_(req);
  var apps = readAll_('Applications', APPLICATION_FIELDS)
    .filter(function (a) { return normEmail_(a.candidateEmail) === s.email; })
    .sort(function (a, b) {
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    })
    .map(function (a) {
      var history = candidateSafeHistory_(a);
      return { id: a.id, jobId: clean_(a.jobId, 40),
        jobTitle: clean_(a.jobTitle, 160), company: clean_(a.company, 160),
        status: displayApplicationStatus_(a.status),
        createdAt: a.createdAt || '', updatedAt: a.updatedAt || '',
        interviewDate: clean_(a.interviewDate, 30),
        joiningDate: clean_(a.joiningDate, 30),
        companySentAt: a.companySentAt || '',
        companySendStatus: clean_(a.companySendStatus, 20),
        hrViewedAt: a.hrViewedAt || '', history: history };
    });
  return { resume: resumeMeta_(s.email), applications: apps };
}
function withdrawJobApplication_(req) {
  var s = requireJobApplySession_(req);
  return withdrawApplication_({ email: s.email }, clean_(req.id, 80));
}
/* Authorised download: file bytes backend se jate hain, Drive link nahi. */
function resumeDownload_(email) {
  var c = candidateRowByEmail_(email);
  if (!c || !clean_(c.resumeLink, 10))
    throw new Error('No resume is uploaded for this candidate yet.');
  if (String(c.resumeLink).indexOf('hwp-resume:') === 0) {
    var chunks = resumeChunkRows_(String(c.resumeLink).slice(11));
    if (!chunks.length) throw new Error('No resume is uploaded for this candidate yet.');
    return { fileName: clean_(chunks[0].fileName, 120) || 'resume.pdf',
             mimeType: clean_(chunks[0].mimeType, 100) || 'application/pdf',
             size: Number(chunks[0].size) || 0,
             base64: chunks.map(function (r) { return String(r.data || ''); }).join('') };
  }
  var id = driveFileIdFromLink_(c.resumeLink);
  if (!id) throw new Error('Resume is an external link saved in CRM. Open it from the candidate record.');
  var f = DriveApp.getFileById(id);
  if (f.isTrashed()) throw new Error('No resume is uploaded for this candidate yet.');
  var blob = f.getBlob();
  var name = String(f.getName() || 'resume.pdf');
  var prefix = normEmail_(email) + ' - ';
  if (name.indexOf(prefix) === 0) name = name.slice(prefix.length);
  return { fileName: clean_(name, 120) || 'resume.pdf',
           mimeType: blob.getContentType() || 'application/pdf',
           size: f.getSize(),
           base64: Utilities.base64Encode(blob.getBytes()) };
}
function ownerGetCandidateResume_(d) {
  var email = normEmail_(d.email);
  if (!email && clean_(d.applicationId, 80)) {
    var app = readAll_('Applications', APPLICATION_FIELDS)
      .filter(function (a) { return a.id === clean_(d.applicationId, 80); })[0];
    if (app) email = normEmail_(app.candidateEmail);
  }
  if (!email && clean_(d.candidateId, 80)) {
    var cand = readAll_('Candidates', CANDIDATE_FIELDS)
      .filter(function (c) { return c.id === clean_(d.candidateId, 80); })[0];
    if (cand) email = normEmail_(cand.email);
  }
  if (!email) throw new Error('Candidate not found.');
  return { resumeFile: resumeDownload_(email) };
}
function clientGetApplicationResume_(s, d) {
  var appId = clean_(d.applicationId, 80);
  var myJobs = {};
  readAll_('JobPostings', JOB_POSTING_FIELDS).forEach(function (j) {
    if (normEmail_(j.clientEmail) === normEmail_(s.email)) myJobs[j.id] = 1;
  });
  var apps = readAll_('Applications', APPLICATION_FIELDS)
    .filter(function (a) { return myJobs[a.jobId] &&
      ['Pending Approval', 'Owner Rejected', 'Withdrawn']
        .indexOf(clean_(a.status, 30)) < 0; });
  var app = apps.filter(function (a) { return a.id === appId; })[0];
  if (!app) throw new Error('This application is not available to your account.');
  if (!clientHasVerifiedPayment_(s.email)) {
    var rank = 0, seen = 0;
    apps.slice().sort(function (a, b) {
      return String(a.approvedAt || a.createdAt || '')
        .localeCompare(String(b.approvedAt || b.createdAt || ''));
    }).forEach(function (a) { seen++; if (a.id === appId) rank = seen; });
    if (rank > FREE_JOB_RESPONSES)
      throw new Error('This response will be visible after payment.');
  }
  return { resumeFile: resumeDownload_(app.candidateEmail) };
}
function clientGetUnlockedResume_(s, d) {
  var candidateId = clean_(d.candidateId, 80);
  var unlocked = readAll_('Unlocks', UNLOCK_FIELDS).some(function (u) {
    return normEmail_(u.clientEmail) === normEmail_(s.email) &&
      u.candidateId === candidateId && clean_(u.status, 30) === 'Unlocked';
  });
  if (!unlocked) throw new Error('Unlock this candidate first to view the resume.');
  var cand = readAll_('Candidates', CANDIDATE_FIELDS)
    .filter(function (c) { return c.id === candidateId; })[0];
  if (!cand) throw new Error('Candidate not found.');
  return { resumeFile: resumeDownload_(cand.email) };
}

/* ---- Payroll (owner-only): PF/ESI/TDS amounts are owner-entered, no legal rate assumed ---- */
function savePayroll_(s, d) {
  var num = function (v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; };
  var salary = num(d.monthlySalary), working = num(d.workingDays) || 26;
  var present = num(d.presentDays), leave = num(d.leaveDays);
  var payableDays = Math.min(working, present + leave);
  var earned = working > 0 ? Math.round(salary * payableDays / working) : salary;
  var deductions = num(d.pf) + num(d.esi) + num(d.tds) + num(d.otherDeduction);
  var net = Math.max(0, earned + num(d.allowances) - deductions);
  var row = {
    id: clean_(d.id, 60) || Utilities.getUuid(), createdAt: new Date().toISOString(),
    month: clean_(d.month, 10), empCode: clean_(d.empCode, 30),
    employeeName: clean_(d.employeeName, 80), email: normEmail_(d.email),
    monthlySalary: salary, workingDays: working, presentDays: present, leaveDays: leave,
    allowances: num(d.allowances), pf: num(d.pf), esi: num(d.esi), tds: num(d.tds),
    otherDeduction: num(d.otherDeduction), netSalary: net,
    status: clean_(d.status, 20) === 'Paid' ? 'Paid' : 'Pending',
    paidDate: clean_(d.paidDate, 20), notes: clean_(d.notes, 300),
    addedBy: actorLabel_(s)
  };
  if (!row.employeeName || !row.month) throw new Error('Employee name and month are required.');
  var sh = sheet_('Payroll'), rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === row.id) {
      row.createdAt = rows[i][1];
      sh.getRange(i + 1, 1, 1, PAYROLL_FIELDS.length)
        .setValues([PAYROLL_FIELDS.map(function (f) { return safeCell_(row[f]); })]);
      return { ok: true, payroll: row };
    }
  }
  appendRow_('Payroll', PAYROLL_FIELDS, row);
  return { ok: true, payroll: row };
}

/* ================= HWP Books store =================
 * Additive only. Existing CRM data is never deleted/overwritten here;
 * cart/wishlist rows are status-marked, not deleted. No password anywhere:
 * registerBookUser only creates a Users row with role 'bookuser' plus a
 * BookstoreUsers profile, and login reuses requestOtp/verifyOtp as-is.
 * Manual UPI: checkout creates Pending order+payment and returns a UPI
 * link (amount exists only inside that link). Access is granted only by
 * owner verifyStorePayment. Public responses never include price, mrp,
 * payLink, bookFileLink or author contact details. */
function bookNow_() { return new Date().toISOString(); }
function bookRound2_(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function bookSlug_(v) { return clean_(v, 120).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
function bookTruthy_(v) { return v === true || v === 1 || ['true','yes','1','accepted','on'].indexOf(clean_(v, 20).toLowerCase()) >= 0; }
function bookAudit_(actor, action, entityType, entityId, detail) {
  try {
    appendRow_('BookAudit', BOOK_AUDIT_FIELDS, { id: Utilities.getUuid(), createdAt: bookNow_(),
      actorEmail: actor ? normEmail_(actor.email) : '', actorRole: actor ? clean_(actor.role, 30) : '',
      action: clean_(action, 60), entityType: clean_(entityType, 60),
      entityId: clean_(entityId, 120), detail: clean_(detail, 500) });
  } catch (e) { /* audit is best-effort; the store action itself must not fail on it */ }
}
function findSheetRow_(sheetName, fields, id) {
  id = clean_(id, 120); if (!id) return null;
  var sh = sheet_(sheetName), rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === id) {
      var obj = {}; fields.forEach(function (f, j) { obj[f] = rows[i][j]; });
      return { sh: sh, row: i + 1, obj: obj };
    }
  }
  return null;
}
function setSheetFields_(found, fields, values) {
  Object.keys(values).forEach(function (f) {
    var idx = fields.indexOf(f);
    if (idx >= 0) { found.sh.getRange(found.row, idx + 1).setValue(safeCell_(values[f])); found.obj[f] = values[f]; }
  });
  return found.obj;
}
function ensureBookStoreSeed_() {
  var now = bookNow_();
  var cats = readAll_('BookCategories', BOOK_CATEGORY_FIELDS);
  var haveSlug = {};
  cats.forEach(function (c) { haveSlug[bookSlug_(c.slug || c.name)] = 1; });
  BOOK_CATEGORY_SEED.forEach(function (name, i) {
    if (haveSlug[bookSlug_(name)]) return; // additive: never overwrite owner edits
    appendRow_('BookCategories', BOOK_CATEGORY_FIELDS, { id: Utilities.getUuid(), createdAt: now, updatedAt: now,
      name: name, slug: bookSlug_(name), description: '', status: 'Active', active: 'Active',
      sortOrder: i + 1, addedBy: 'System (seed)' });
  });
  var books = readAll_('Books', BOOK_FIELDS);
  if (!books.length) {
    appendRow_('Books', BOOK_FIELDS, { id: OWN_BOOK_ID, createdAt: now, updatedAt: now,
      title: BOOK_TITLE, authorName: 'HR World Prime', authorEmail: '', authorPhone: '',
      shelf: 'ours', category: 'HWP Original Publications', categoryId: '',
      description: 'The real, practical side of HR - lessons from the HR journey, for HR professionals, students and job seekers.',
      language: 'English', format: 'PDF + EPUB', price: BOOK_PRICE, mrp: '', stock: 'Unlimited',
      inventory: 'Unlimited', salesCount: 0, rating: '', coverFileName: '', coverFileLink: '',
      bookFileName: '', bookFileLink: '', status: 'Published', active: 'Active',
      source: 'HWP Books (own book)', sourceAuthorId: '', addedBy: 'System (seed)', publishedAt: now });
  } else {
    /* Nidhi rule: own book price Rs299 hi rahega, purana 499/399 sheet me ho to fix */
    var own = books.filter(function (b) { return String(b.id) === OWN_BOOK_ID; })[0];
    if (own && Number(own.price) !== BOOK_PRICE) {
      var found = findSheetRow_('Books', BOOK_FIELDS, OWN_BOOK_ID);
      if (found) setSheetFields_(found, BOOK_FIELDS, { price: BOOK_PRICE, mrp: '', updatedAt: now });
    }
  }
}
function isPublicBook_(b) {
  return clean_(b.status, 30) === 'Published' && clean_(b.active, 30) === 'Active';
}
function publicBook_(b) {
  /* Deliberately no price/mrp/payLink/bookFileLink/author contact/stock. */
  return { id: b.id, title: clean_(b.title, 200), bookTitle: clean_(b.title, 200),
    authorName: clean_(b.authorName, 120), author: clean_(b.authorName, 120),
    shelf: clean_(b.shelf, 20) || 'ours', category: clean_(b.category, 120),
    categoryId: clean_(b.categoryId, 80), description: clean_(b.description, 2000),
    language: clean_(b.language, 60), format: clean_(b.format, 60) || 'Ebook',
    coverFileLink: clean_(b.coverFileLink, 500) || (String(b.id) === OWN_BOOK_ID ? 'book-cover.jpg' : ''), coverUrl: clean_(b.coverFileLink, 500) || (String(b.id) === OWN_BOOK_ID ? 'book-cover.jpg' : ''),
    rating: b.rating === '' || b.rating == null ? '' : Number(b.rating) || '',
    salesCount: Number(b.salesCount) || 0, status: 'Published', active: 'Active',
    createdAt: b.createdAt || '', updatedAt: b.updatedAt || '', publishedAt: b.publishedAt || '' };
}
function authorListedBook_(a) {
  var amount = Number(a.price) > 0 ? Number(a.price) : BOOK_PRICE;
  return { id: 'author:' + a.id, createdAt: a.createdAt || '', updatedAt: a.updatedAt || a.listedAt || '',
    title: clean_(a.bookTitle, 200), authorName: clean_(a.authorName, 120),
    authorEmail: '', authorPhone: normPhone_(a.whatsapp), shelf: 'authors',
    category: clean_(a.category, 120), categoryId: '', description: clean_(a.description, 2000),
    language: clean_(a.language, 60), format: clean_(a.format, 60) || 'Ebook',
    price: amount, mrp: '', stock: 'Unlimited', inventory: 'Unlimited',
    salesCount: Number(a.salesCount) || 0, rating: '',
    coverFileName: a.coverFileName || '', coverFileLink: a.coverFileLink || '',
    bookFileName: a.bookFileName || '', bookFileLink: a.bookFileLink || '',
    status: 'Published', active: 'Active', source: 'BookAuthors (Listed)',
    sourceAuthorId: a.id, addedBy: '', publishedAt: a.listedAt || '' };
}
function allPublicBooksInternal_() {
  try {
    if (CacheService.getScriptCache().get('hwpBookSeedOkV5')) {
      var seededBooks = readAll_('Books', BOOK_FIELDS).filter(isPublicBook_);
      var seenS = {}, linkedS = {};
      seededBooks.forEach(function (b) {
        seenS[clean_(b.title, 200).toLowerCase() + '|' + clean_(b.authorName, 120).toLowerCase()] = 1;
        if (clean_(b.sourceAuthorId, 120)) linkedS[clean_(b.sourceAuthorId, 120)] = 1;
      });
      readAll_('BookAuthors', BOOK_AUTHOR_FIELDS)
        .filter(function (a) { return clean_(a.status, 30) === 'Listed'; })
        .forEach(function (a) {
          var key = clean_(a.bookTitle, 200).toLowerCase() + '|' + clean_(a.authorName, 120).toLowerCase();
          if (seenS[key] || linkedS[a.id]) return;
          seenS[key] = 1; seededBooks.push(authorListedBook_(a));
        });
      return seededBooks;
    }
  } catch (e) {}
  ensureBookStoreSeed_();
  try { CacheService.getScriptCache().put('hwpBookSeedOkV5', '1', 21600); } catch (e) {}
  var books = readAll_('Books', BOOK_FIELDS).filter(isPublicBook_);
  var seen = {}, linkedAuthor = {};
  books.forEach(function (b) {
    seen[clean_(b.title, 200).toLowerCase() + '|' + clean_(b.authorName, 120).toLowerCase()] = 1;
    if (clean_(b.sourceAuthorId, 120)) linkedAuthor[clean_(b.sourceAuthorId, 120)] = 1;
  });
  readAll_('BookAuthors', BOOK_AUTHOR_FIELDS)
    .filter(function (a) { return clean_(a.status, 30) === 'Listed'; })
    .forEach(function (a) {
      var key = clean_(a.bookTitle, 200).toLowerCase() + '|' + clean_(a.authorName, 120).toLowerCase();
      if (seen[key] || linkedAuthor[a.id]) return; // merge without duplicates
      seen[key] = 1;
      books.push(authorListedBook_(a));
    });
  return books;
}
function listBooksPublic_(d) {
  d = d || {};
  var noFilter = !clean_(d.search || d.q || d.query, 120) && !clean_(d.category, 120) &&
    !clean_(d.format, 60) && !clean_(d.shelf, 20) && !clean_(d.sort, 30);
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  if (noFilter && cache) {
    var hit = cache.get('hwpBooksPublicV3');
    if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  }
  var search = clean_(d.search || d.q || d.query, 120).toLowerCase();
  var category = clean_(d.category, 120).toLowerCase();
  var format = clean_(d.format, 60).toLowerCase();
  var shelf = clean_(d.shelf, 20).toLowerCase();
  var books = allPublicBooksInternal_().filter(function (b) {
    if (shelf && clean_(b.shelf, 20).toLowerCase() !== shelf) return false;
    if (category && clean_(b.category, 120).toLowerCase() !== category &&
        bookSlug_(b.category) !== bookSlug_(category) && clean_(b.categoryId, 80) !== clean_(d.category, 120)) return false;
    if (format && clean_(b.format, 60).toLowerCase().indexOf(format) < 0) return false;
    if (search) {
      var hay = (clean_(b.title, 200) + ' ' + clean_(b.authorName, 120) + ' ' +
        clean_(b.category, 120) + ' ' + clean_(b.description, 2000)).toLowerCase();
      if (hay.indexOf(search) < 0) return false;
    }
    return true;
  });
  var sort = clean_(d.sort, 30).toLowerCase();
  books.sort(function (x, y) {
    if (sort === 'title' || sort === 'title_asc') return clean_(x.title, 200).localeCompare(clean_(y.title, 200));
    if (sort === 'author') return clean_(x.authorName, 120).localeCompare(clean_(y.authorName, 120));
    if (sort === 'popular' || sort === 'bestselling' || sort === 'sales')
      return (Number(y.salesCount) || 0) - (Number(x.salesCount) || 0);
    if (sort === 'rating') return (Number(y.rating) || 0) - (Number(x.rating) || 0);
    if (sort === 'oldest') return String(x.createdAt || '').localeCompare(String(y.createdAt || ''));
    return String(y.publishedAt || y.createdAt || '').localeCompare(String(x.publishedAt || x.createdAt || '')); // newest
  });
  var out = { books: books.map(publicBook_), categories: listBookCategories_().categories };
  if (noFilter && cache) { try { cache.put('hwpBooksPublicV3', JSON.stringify(out), 300); } catch (e) {} }
  return out;
}
function resolvePublicBookInternal_(bookId) {
  bookId = clean_(bookId, 160);
  if (!bookId) return null;
  try {
    var hit = CacheService.getScriptCache().get('hwpBooksPublicV3');
    if (hit) {
      var cachedBooks = (JSON.parse(hit).books || []);
      for (var ci = 0; ci < cachedBooks.length; ci++)
        if (String(cachedBooks[ci].id) === bookId) return cachedBooks[ci];
    }
  } catch (e) {}
  var all = allPublicBooksInternal_();
  for (var i = 0; i < all.length; i++) if (String(all[i].id) === bookId) return all[i];
  /* Also accept a raw BookAuthors id for a Listed author book. */
  for (var j = 0; j < all.length; j++)
    if (clean_(all[j].sourceAuthorId, 120) && clean_(all[j].sourceAuthorId, 120) === bookId) return all[j];
  return null;
}
function getBookPublic_(bookId) {
  var b = resolvePublicBookInternal_(bookId);
  if (!b) throw new Error('Book not found.');
  return { book: publicBook_(b) };
}
function listBookCategories_() {
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  if (cache) { var hit = cache.get('hwpBookCategoriesV3'); if (hit) { try { return JSON.parse(hit); } catch (e) {} } }
  ensureBookStoreSeed_();
  var cats = readAll_('BookCategories', BOOK_CATEGORY_FIELDS)
    .filter(function (c) { return clean_(c.status, 30) === 'Active' && clean_(c.active, 30) !== 'Inactive'; })
    .sort(function (x, y) { return (Number(x.sortOrder) || 999) - (Number(y.sortOrder) || 999); })
    .map(function (c) { return { id: c.id, name: clean_(c.name, 120), slug: clean_(c.slug, 120) || bookSlug_(c.name),
      description: clean_(c.description, 500), sortOrder: Number(c.sortOrder) || '' }; });
  var out = { categories: cats };
  if (cache) { try { cache.put('hwpBookCategoriesV3', JSON.stringify(out), 300); } catch (e) {} }
  return out;
}
/* ---- bookstore account (OTP only, no password) ---- */
function registerBookUser_(d) {
  if (clean_(d.website, 100)) return { registered: true }; // honeypot
  publicRateLimit_('bookuser', normEmail_(d.email) || normPhone_(d.mobile || d.phone), 5, 60);
  if (clean_(d.password, 200)) throw new Error('Password is not used on HWP Books. Login is by email OTP only.');
  var name = clean_(d.name || d.fullName, 100), email = normEmail_(d.email);
  var mobile = normPhone_(d.mobile || d.phone || d.whatsapp);
  if (!name) throw new Error('Please enter your name.');
  if (!isEmail_(email)) throw new Error('Please enter a valid email for OTP login.');
  if (!mobile) throw new Error('Please enter a valid 10-digit mobile number.');
  if (!bookTruthy_(d.termsAccepted != null ? d.termsAccepted : d.terms))
    throw new Error('Please accept the Terms to create your bookstore account.');
  if (!bookTruthy_(d.privacyAccepted != null ? d.privacyAccepted : d.privacy))
    throw new Error('Please accept the Privacy Policy to create your bookstore account.');
  if (OWNER_EMAILS.indexOf(email) >= 0 || mobile === OWNER_PHONE)
    throw new Error('This email/mobile is already registered. Please login with OTP.');
  var dupEmail = false, dupMobile = false;
  readAll_('Users', USER_FIELDS).forEach(function (u) {
    if (normEmail_(u.email) === email) dupEmail = true;
    if (normPhone_(u.phone) === mobile) dupMobile = true;
  });
  readAll_('BookstoreUsers', BOOKSTORE_USER_FIELDS).forEach(function (u) {
    if (normEmail_(u.email) === email) dupEmail = true;
    if (normPhone_(u.mobile || u.phone) === mobile) dupMobile = true;
  });
  if (dupEmail || dupMobile) throw new Error('These details are already registered. Please login with OTP.');
  var now = bookNow_();
  appendRow_('Users', USER_FIELDS, { email: email, role: 'bookuser', name: name, addedAt: now,
    phone: mobile, empCode: '', position: 'Bookstore User', empStatus: 'Active' });
  var profile = { id: Utilities.getUuid(), createdAt: now, updatedAt: now, name: name, email: email,
    mobile: mobile, phone: mobile, country: clean_(d.country, 60) || 'India',
    city: clean_(d.city, 80), address: clean_(d.address, 300),
    termsAcceptedAt: now, privacyAcceptedAt: now, status: 'Active', addedBy: 'Bookstore user (self)' };
  appendRow_('BookstoreUsers', BOOKSTORE_USER_FIELDS, profile);
  bookAudit_({ email: email, role: 'bookuser' }, 'registerBookUser', 'BookstoreUsers', profile.id, name);
  return { registered: true, email: email, mobile: mobile, role: 'bookuser',
    message: 'Account created. Please login with the OTP sent to your email - no password is needed.' };
}
function myBookstoreProfileRow_(s) {
  var rows = readAll_('BookstoreUsers', BOOKSTORE_USER_FIELDS)
    .filter(function (u) { return normEmail_(u.email) === normEmail_(s.email); });
  return rows[0] || null;
}
function publicBookProfile_(s, p) {
  p = p || {};
  return { name: clean_(p.name, 100) || clean_(s.name, 100), email: normEmail_(s.email),
    mobile: normPhone_(p.mobile || p.phone) || phoneForEmail_(s.email),
    phone: normPhone_(p.mobile || p.phone) || phoneForEmail_(s.email),
    country: clean_(p.country, 60), city: clean_(p.city, 80), address: clean_(p.address, 300),
    role: 'bookuser', status: clean_(p.status, 30) || 'Active',
    createdAt: p.createdAt || '', termsAcceptedAt: p.termsAcceptedAt || '', privacyAcceptedAt: p.privacyAcceptedAt || '' };
}
function myBookProfile_(s) { return { profile: publicBookProfile_(s, myBookstoreProfileRow_(s)) }; }
function updateMyBookProfile_(s, d) {
  if (clean_(d.password, 200)) throw new Error('Password is not used on HWP Books. Login is by email OTP only.');
  var name = clean_(d.name, 100);
  var mobile = (d.mobile != null || d.phone != null) ? normPhone_(d.mobile || d.phone) : '';
  if ((d.mobile != null || d.phone != null) && !mobile) throw new Error('Please enter a valid 10-digit mobile number.');
  if (mobile) {
    var taken = readAll_('Users', USER_FIELDS).some(function (u) {
      return normPhone_(u.phone) === mobile && normEmail_(u.email) !== normEmail_(s.email); }) ||
      readAll_('BookstoreUsers', BOOKSTORE_USER_FIELDS).some(function (u) {
        return normPhone_(u.mobile || u.phone) === mobile && normEmail_(u.email) !== normEmail_(s.email); });
    if (taken) throw new Error('This mobile number is already registered with another account.');
  }
  var now = bookNow_(), existing = myBookstoreProfileRow_(s), profile;
  if (existing) {
    var found = findSheetRow_('BookstoreUsers', BOOKSTORE_USER_FIELDS, existing.id);
    var vals = { updatedAt: now };
    if (name) vals.name = name;
    if (mobile) { vals.mobile = mobile; vals.phone = mobile; }
    if (d.country != null) vals.country = clean_(d.country, 60);
    if (d.city != null) vals.city = clean_(d.city, 80);
    if (d.address != null) vals.address = clean_(d.address, 300);
    profile = setSheetFields_(found, BOOKSTORE_USER_FIELDS, vals);
  } else {
    profile = { id: Utilities.getUuid(), createdAt: now, updatedAt: now,
      name: name || clean_(s.name, 100), email: normEmail_(s.email),
      mobile: mobile || phoneForEmail_(s.email), phone: mobile || phoneForEmail_(s.email),
      country: clean_(d.country, 60) || 'India', city: clean_(d.city, 80), address: clean_(d.address, 300),
      termsAcceptedAt: '', privacyAcceptedAt: '', status: 'Active', addedBy: 'Bookstore user (self)' };
    appendRow_('BookstoreUsers', BOOKSTORE_USER_FIELDS, profile);
  }
  /* Keep the login identity row in sync for this user only. */
  var ush = sheet_('Users'), urows = ush.getDataRange().getValues();
  for (var i = 1; i < urows.length; i++) {
    if (normEmail_(urows[i][USER_FIELDS.indexOf('email')]) === normEmail_(s.email)) {
      if (name) ush.getRange(i + 1, USER_FIELDS.indexOf('name') + 1).setValue(name);
      if (mobile) ush.getRange(i + 1, USER_FIELDS.indexOf('phone') + 1).setValue(mobile);
      break;
    }
  }
  bookAudit_(s, 'updateMyBookProfile', 'BookstoreUsers', profile.id, '');
  return { profile: publicBookProfile_(s, profile) };
}
/* ---- cart (bookuser; no price in response) ---- */
function accountEmails_(s) {
  var out = {};
  [s && s.email, s && s.loginEmail, s && s.accountEmail].forEach(function (e) {
    var v = normEmail_(e); if (v) out[v] = 1;
  });
  /* Owner ke teeno mailbox ek hi account hain: job/wallet/book record
     kisi bhi owner email par ho, client dashboard me dikhega (jobs 0 fix). */
  var isOwnerAcct = Object.keys(out).some(function (e) { return OWNER_EMAILS.indexOf(e) >= 0; });
  if (isOwnerAcct) OWNER_EMAILS.forEach(function (e) { out[e] = 1; });
  return out;
}
function bookAccountEmails_(s) { return accountEmails_(s); }
function emailMatchesAccount_(s, email) { return !!accountEmails_(s)[normEmail_(email)]; }
function bookEmailMatches_(s, email) { return !!bookAccountEmails_(s)[normEmail_(email)]; }
function activeCartRows_(s) {
  return readAll_('BookCarts', BOOK_CART_FIELDS).filter(function (c) {
    return bookEmailMatches_(s, c.userEmail || c.email) && clean_(c.status, 30) === 'Active'; });
}
function publicBookMap_() {
  var map = {};
  try {
    var hit = CacheService.getScriptCache().get('hwpBooksPublicV3');
    if (hit) (JSON.parse(hit).books || []).forEach(function (b) { map[String(b.id)] = b; });
  } catch (e) {}
  if (!Object.keys(map).length)
    allPublicBooksInternal_().forEach(function (b) { map[String(b.id)] = publicBook_(b); });
  if (!map[OWN_BOOK_ID]) map[OWN_BOOK_ID] = { id: OWN_BOOK_ID, title: BOOK_TITLE,
    bookTitle: BOOK_TITLE, authorName: 'HR World Prime', author: 'HR World Prime',
    shelf: 'ours', format: 'PDF + EPUB', coverFileLink: 'book-cover.jpg',
    coverUrl: 'book-cover.jpg', status: 'Published', active: 'Active' };
  return map;
}
function cartView_(s) {
  var items = [], bookMap = publicBookMap_();
  activeCartRows_(s).forEach(function (c) {
    var b = bookMap[clean_(c.bookId, 160)] || null;
    items.push({ id: c.id, cartId: c.id, bookId: clean_(c.bookId, 160),
      qty: Number(c.qty || c.quantity) || 1, quantity: Number(c.qty || c.quantity) || 1,
      available: !!b, title: b ? b.title : '', authorName: b ? b.authorName : '',
      format: b ? b.format : '', coverFileLink: b ? (b.coverFileLink || b.coverUrl || '') : '',
      book: b || null });
  });
  return { items: items, cart: items, count: items.reduce(function (a, x) { return a + x.qty; }, 0) };
}
function cartList_(s) { return accountCache_('cart',s,60,function(){return cartView_(s);}); }
function bookQty_(v, fallback) {
  var q = Math.floor(Number(v));
  if (!isFinite(q) || q < 1) q = fallback || 1;
  return Math.min(q, 10);
}
function validateBookInventory_(b, qty) {
  var stock = clean_(b.stock, 40) || clean_(b.inventory, 40);
  if (!stock || stock.toLowerCase() === 'unlimited') return;
  var n = Number(stock);
  if (isFinite(n) && qty > n) throw new Error('Only ' + n + ' copy/copies available for "' + clean_(b.title, 120) + '".');
}
function cartAdd_(s, d) {
  var bookId = clean_(d.bookId || d.id, 160);
  var b = resolvePublicBookInternal_(bookId);
  if (!b) throw new Error('Book not found or not available.');
  var qty = bookQty_(d.qty != null ? d.qty : d.quantity, 1);
  validateBookInventory_(b, qty);
  var now = bookNow_();
  var existing = activeCartRows_(s).filter(function (c) { return clean_(c.bookId, 160) === String(b.id); })[0];
  if (existing) {
    var newQty = bookQty_((Number(existing.qty || existing.quantity) || 1) + qty, 1);
    validateBookInventory_(b, newQty);
    setSheetFields_(findSheetRow_('BookCarts', BOOK_CART_FIELDS, existing.id), BOOK_CART_FIELDS,
      { qty: newQty, quantity: newQty, updatedAt: now });
  } else {
    appendRow_('BookCarts', BOOK_CART_FIELDS, { id: Utilities.getUuid(), createdAt: now, updatedAt: now,
      userEmail: normEmail_(s.email), email: normEmail_(s.email), bookId: String(b.id),
      qty: qty, quantity: qty, status: 'Active' });
  }
  return cartView_(s);
}
function cartRemove_(s, d) {
  var bookId = clean_(d.bookId || d.id, 160), cartId = clean_(d.cartId, 120);
  activeCartRows_(s).forEach(function (c) {
    if ((cartId && c.id === cartId) || (bookId && clean_(c.bookId, 160) === bookId))
      setSheetFields_(findSheetRow_('BookCarts', BOOK_CART_FIELDS, c.id), BOOK_CART_FIELDS,
        { status: 'Removed', updatedAt: bookNow_() });
  });
  return cartView_(s);
}
function cartUpdateQty_(s, d) {
  var bookId = clean_(d.bookId || d.id, 160), cartId = clean_(d.cartId, 120);
  var qty = Math.floor(Number(d.qty != null ? d.qty : d.quantity));
  if (!isFinite(qty) || qty < 0) throw new Error('Please enter a valid quantity.');
  if (qty === 0) return cartRemove_(s, d);
  qty = Math.min(qty, 10);
  var row = activeCartRows_(s).filter(function (c) {
    return (cartId && c.id === cartId) || (bookId && clean_(c.bookId, 160) === bookId); })[0];
  if (!row) throw new Error('This book is not in your cart.');
  var b = resolvePublicBookInternal_(row.bookId);
  if (!b) throw new Error('Book not found or not available.');
  validateBookInventory_(b, qty);
  setSheetFields_(findSheetRow_('BookCarts', BOOK_CART_FIELDS, row.id), BOOK_CART_FIELDS,
    { qty: qty, quantity: qty, updatedAt: bookNow_() });
  return cartView_(s);
}
/* ---- checkout + manual UPI proof (never auto-success) ---- */
function storeOrderItems_(orderId) {
  return readAll_('StoreOrderItems', STORE_ORDER_ITEM_FIELDS)
    .filter(function (x) { return clean_(x.orderId, 120) === clean_(orderId, 120); });
}
function storeOrderPayment_(orderId) {
  return readAll_('StorePayments', STORE_PAYMENT_FIELDS)
    .filter(function (x) { return clean_(x.orderId, 120) === clean_(orderId, 120); })[0] || null;
}
function myStoreOrderView_(o, batch) {
  /* Buyer view carries no amount/price; amount appears only in the UPI link at checkout. */
  var payment = batch ? batch.payments[clean_(o.id, 120)] : storeOrderPayment_(o.id);
  var itemRows = batch ? (batch.items[clean_(o.id, 120)] || []) : storeOrderItems_(o.id);
  var bookMap = batch ? batch.books : publicBookMap_();
  return { id: o.id, orderId: o.id, orderNo: clean_(o.orderNo, 60), createdAt: o.createdAt || '',
    status: clean_(o.status, 40), paymentStatus: clean_(o.paymentStatus, 40),
    paymentId: payment ? payment.id : '', utr: payment ? clean_(payment.utr, 60) : '',
    items: itemRows.map(function (x) {
      var b = bookMap[clean_(x.bookId, 160)] || null;
      return { id: x.id, bookId: clean_(x.bookId, 160), title: clean_(x.title, 200) || (b ? b.title : ''),
        authorName: clean_(x.authorName, 120), shelf: clean_(x.shelf, 20), format: clean_(x.format, 60),
        coverFileLink: b ? (b.coverFileLink || b.coverUrl || '') : '',
        qty: Number(x.qty || x.quantity) || 1, book: b || null };
    }) };
}
function checkoutStoreOrder_(s, d) {
  d = d || {};
  var clientOrderKey = clean_(d.clientOrderKey, 120);
  if (clientOrderKey) {
    var dup = readAll_('StoreOrders', STORE_ORDER_FIELDS).filter(function (o) {
      return normEmail_(o.userEmail || o.email) === normEmail_(s.email) &&
        clean_(o.clientOrderKey, 120) === clientOrderKey &&
        ['Cancelled','Refunded'].indexOf(clean_(o.status, 40)) < 0; })[0];
    if (dup) {
      var dupPay = storeOrderPayment_(dup.id);
      return { order: myStoreOrderView_(dup), orderId: dup.id, paymentId: dupPay ? dupPay.id : '',
        status: clean_(dup.status, 40), paymentStatus: clean_(dup.paymentStatus, 40), duplicate: true,
        total: Number(dup.total) || 0, amount: Number(dup.total) || 0,
        upiId: UPI_ID, upiLink: upiLink_(Number(dup.total) || 0, 'HWP Books order ' + clean_(dup.orderNo, 60)),
        message: 'This order is already placed. Please complete the UPI payment and submit your UTR - access unlocks only after HR World Prime verifies it.' };
    }
  }
  var wanted = [];
  if (Array.isArray(d.items) && d.items.length) wanted = d.items;
  else if (d.bookId || d.id) wanted = [{ bookId: d.bookId || d.id, qty: d.qty || d.quantity || 1 }];
  else wanted = activeCartRows_(s).map(function (c) { return { bookId: c.bookId, qty: c.qty || c.quantity || 1 }; });
  if (!wanted.length) throw new Error('Your cart is empty. Please add a book first.');
  var merged = {}, order = [];
  wanted.forEach(function (w) {
    var id = clean_(w.bookId || w.id, 160); if (!id) return;
    if (!merged[id]) { merged[id] = { bookId: id, qty: 0 }; order.push(merged[id]); }
    merged[id].qty += bookQty_(w.qty != null ? w.qty : w.quantity, 1);
  });
  var lines = [], total = 0, authorShare = 0, hwpShare = 0;
  order.forEach(function (w) {
    var b = resolvePublicBookInternal_(w.bookId); // server-side catalogue only
    if (!b) throw new Error('One book in your cart is not available anymore. Please remove it and try again.');
    var qty = Math.min(w.qty, 10);
    validateBookInventory_(b, qty);
    var unit = String(b.id) === OWN_BOOK_ID ? BOOK_PRICE
      : bookRound2_(Number(b.price) || 0); // own book hamesha Rs299; server price, never client-sent
    if (!(unit > 0)) throw new Error('"' + clean_(b.title, 120) + '" is not available for purchase right now.');
    var lineTotal = bookRound2_(unit * qty);
    var lineAuthor = clean_(b.shelf, 20) === 'authors' ? bookRound2_(lineTotal * 0.70) : 0;
    var lineHwp = bookRound2_(lineTotal - lineAuthor);
    total = bookRound2_(total + lineTotal);
    authorShare = bookRound2_(authorShare + lineAuthor);
    hwpShare = bookRound2_(hwpShare + lineHwp);
    lines.push({ book: b, qty: qty, unitPrice: unit, lineTotal: lineTotal,
      authorShare: lineAuthor, hwpShare: lineHwp });
  });
  var profile = myBookstoreProfileRow_(s) || {};
  var now = bookNow_(), orderId = Utilities.getUuid();
  var orderNo = 'HWP-BOOK-' + orderId.replace(/-/g, '').slice(0, 10).toUpperCase();
  var addressJson = '';
  if (d.addressId) {
    var addr = readAll_('BookAddresses', BOOK_ADDRESS_FIELDS).filter(function (a) {
      return a.id === clean_(d.addressId, 120) && normEmail_(a.userEmail || a.email) === normEmail_(s.email); })[0];
    if (addr) addressJson = JSON.stringify({ name: addr.name, mobile: addr.mobile, addressLine1: addr.addressLine1,
      addressLine2: addr.addressLine2, city: addr.city, state: addr.state, pinCode: addr.pinCode, country: addr.country });
  } else if (d.address) addressJson = clean_(typeof d.address === 'string' ? d.address : JSON.stringify(d.address), 1000);
  appendRow_('StoreOrders', STORE_ORDER_FIELDS, { id: orderId, createdAt: now, updatedAt: now, orderNo: orderNo,
    userEmail: normEmail_(s.email), email: normEmail_(s.email),
    name: clean_(profile.name, 100) || clean_(s.name, 100),
    mobile: normPhone_(profile.mobile || profile.phone) || phoneForEmail_(s.email),
    phone: normPhone_(profile.mobile || profile.phone) || phoneForEmail_(s.email),
    addressId: clean_(d.addressId, 120), addressJson: addressJson,
    subtotal: total, total: total, amount: total, currency: 'INR',
    status: 'Pending', paymentStatus: 'Pending',
    clientOrderKey: clientOrderKey || Utilities.getUuid(),
    authorShare: authorShare, hwpShare: hwpShare, notes: clean_(d.notes, 500),
    verifiedAt: '', cancelledAt: '', refundedAt: '' });
  lines.forEach(function (l) {
    appendRow_('StoreOrderItems', STORE_ORDER_ITEM_FIELDS, { id: Utilities.getUuid(), createdAt: now,
      orderId: orderId, bookId: String(l.book.id), title: clean_(l.book.title, 200),
      authorName: clean_(l.book.authorName, 120), shelf: clean_(l.book.shelf, 20) || 'ours',
      format: clean_(l.book.format, 60), qty: l.qty, quantity: l.qty,
      unitPrice: l.unitPrice, price: l.unitPrice, lineTotal: l.lineTotal,
      authorShare: l.authorShare, hwpShare: l.hwpShare });
  });
  var paymentId = Utilities.getUuid();
  appendRow_('StorePayments', STORE_PAYMENT_FIELDS, { id: paymentId, createdAt: now, updatedAt: now,
    orderId: orderId, userEmail: normEmail_(s.email), email: normEmail_(s.email), amount: total,
    method: 'UPI (manual verification)', status: 'Pending', utr: '', proofNote: '',
    proofSubmittedAt: '', paymentRef: '', verifiedAt: '', verifiedBy: '' });
  activeCartRows_(s).forEach(function (c) {
    if (lines.some(function (l) { return String(l.book.id) === clean_(c.bookId, 160); }))
      setSheetFields_(findSheetRow_('BookCarts', BOOK_CART_FIELDS, c.id), BOOK_CART_FIELDS,
        { status: 'Ordered', updatedAt: now });
  });
  bookAudit_(s, 'checkoutStoreOrder', 'StoreOrders', orderId, orderNo + ' items:' + lines.length);
  try {
    MailApp.sendEmail(NOTIFY_EMAIL, 'New HWP Books order ' + orderNo,
      'Order: ' + orderNo + '\nBuyer: ' + (clean_(profile.name, 100) || s.email) + ' (' + normEmail_(s.email) + ')' +
      '\nBooks: ' + lines.map(function (l) { return clean_(l.book.title, 120) + ' x' + l.qty; }).join(', ') +
      '\nStatus: Pending payment. Buyer pays UPI ' + UPI_ID + ' and submits UTR. Verify in AI Hub owner dashboard > HWP Books. No access before verification.');
  } catch (e) {}
  return { order: myStoreOrderView_(findSheetRow_('StoreOrders', STORE_ORDER_FIELDS, orderId).obj),
    orderId: orderId, orderNo: orderNo, paymentId: paymentId,
    status: 'Pending', paymentStatus: 'Pending', duplicate: false,
    total: total, amount: total,
    upiId: UPI_ID, upiLink: upiLink_(total, 'HWP Books order ' + orderNo),
    message: 'Order placed. Pay via UPI to ' + UPI_ID + ', submit your UTR and send the payment screenshot on WhatsApp 8700722831. Your book unlocks in My Library only after HR World Prime verifies the payment.' };
}
function submitStorePaymentProof_(s, d) {
  d = d || {};
  var orderId = clean_(d.orderId || d.id, 120), paymentId = clean_(d.paymentId, 120);
  var utr = clean_(d.utr || d.paymentRef, 60).replace(/[^A-Za-z0-9]/g, '');
  if (utr.length < 6) throw new Error('Please enter a valid UTR / transaction reference.');
  var payment = null;
  if (paymentId) { var pf = findSheetRow_('StorePayments', STORE_PAYMENT_FIELDS, paymentId); payment = pf ? pf.obj : null; }
  if (!payment && orderId) payment = storeOrderPayment_(orderId);
  if (!payment) throw new Error('Order/payment not found. Please check your order.');
  if (normEmail_(payment.userEmail || payment.email) !== normEmail_(s.email))
    throw new Error('This payment does not belong to your account.');
  var orderFound = findSheetRow_('StoreOrders', STORE_ORDER_FIELDS, payment.orderId);
  if (!orderFound) throw new Error('Order not found.');
  if (['Cancelled','Refunded'].indexOf(clean_(orderFound.obj.status, 40)) >= 0)
    throw new Error('This order is ' + clean_(orderFound.obj.status, 40).toLowerCase() + '. Payment proof cannot be submitted.');
  if (clean_(payment.status, 40) === 'Verified')
    return { submitted: true, already: true, status: 'Verified', paymentStatus: 'Verified',
      message: 'Payment already verified. Your book is available in My Library.' };
  var dupUtr = readAll_('StorePayments', STORE_PAYMENT_FIELDS).some(function (x) {
    return x.id !== payment.id && clean_(x.utr, 60) && clean_(x.utr, 60) === utr; });
  if (dupUtr || utrUsedElsewhere_(utr,'StorePayments',payment.id)) throw new Error('This UTR is already submitted for another payment.');
  var now = bookNow_();
  setSheetFields_(findSheetRow_('StorePayments', STORE_PAYMENT_FIELDS, payment.id), STORE_PAYMENT_FIELDS,
    { utr: utr, proofNote: clean_(d.proofNote, 300) || 'UTR submitted; screenshot via WhatsApp 8700722831',
      proofSubmittedAt: now, updatedAt: now, status: 'Pending' });
  setSheetFields_(orderFound, STORE_ORDER_FIELDS, { paymentStatus: 'Pending', updatedAt: now });
  bookAudit_(s, 'submitStorePaymentProof', 'StorePayments', payment.id, 'UTR submitted for order ' + payment.orderId);
  return { submitted: true, already: false, status: 'Pending', paymentStatus: 'Pending',
    orderId: payment.orderId, paymentId: payment.id,
    message: 'UTR submitted. Please also send the payment screenshot on WhatsApp 8700722831. Your book unlocks only after owner verification.' };
}
function myStoreOrders_(s) { return accountCache_('orders',s,300,function(){return myStoreOrdersFresh_(s);}); }
function myStoreOrdersFresh_(s) {
  var mine = readAll_('StoreOrders', STORE_ORDER_FIELDS)
    .filter(function (o) { return bookEmailMatches_(s, o.userEmail || o.email); });
  var batch = { items: {}, payments: {}, books: publicBookMap_() };
  readAll_('StoreOrderItems', STORE_ORDER_ITEM_FIELDS).forEach(function (x) {
    var k = clean_(x.orderId, 120);
    if (!batch.items[k]) batch.items[k] = [];
    batch.items[k].push(x);
  });
  readAll_('StorePayments', STORE_PAYMENT_FIELDS).forEach(function (x) {
    var k = clean_(x.orderId, 120);
    if (!batch.payments[k]) batch.payments[k] = x;
  });
  return { orders: mine.map(function (o) { return myStoreOrderView_(o, batch); }) };
}
/* ---- library / access (verified payment only) ---- */
function activeAccessRows_(s) {
  return readAll_('BookAccess', BOOK_ACCESS_FIELDS).filter(function (a) {
    return bookEmailMatches_(s, a.userEmail || a.email) && clean_(a.status, 30) === 'Active'; });
}
function myLibrary_(s) { return accountCache_('library',s,300,function(){return myLibraryFresh_(s);}); }
function myLibraryFresh_(s) {
  var seen = {}, library = [], bookMap = publicBookMap_();
  activeAccessRows_(s).forEach(function (a) {
    if (seen[clean_(a.bookId, 160)]) return;
    seen[clean_(a.bookId, 160)] = 1;
    var b = bookMap[clean_(a.bookId, 160)] || null;
    library.push({ accessId: a.id, bookId: clean_(a.bookId, 160), orderId: clean_(a.orderId, 120),
      grantedAt: a.grantedAt || a.createdAt || '', status: 'Active',
      title: b ? clean_(b.title, 200) : '', book: b || null });
  });
  return { library: library, books: library };
}
function bookAccessDownload_(s, d) {
  d = d || {};
  var bookId = clean_(d.bookId || d.id, 160);
  var access = activeAccessRows_(s).filter(function (a) {
    return clean_(a.bookId, 160) === bookId || (d.accessId && a.id === clean_(d.accessId, 120)); })[0];
  if (!access) throw new Error('This book is not in your library. Access unlocks only after payment verification.');
  var b = resolvePublicBookInternal_(access.bookId);
  var url = b ? clean_(b.bookFileLink, 500) : '';
  if (!url && b && clean_(b.shelf, 20) === 'ours') {
    var props = PropertiesService.getScriptProperties();
    var pdf = clean_(props.getProperty('BOOK_DOWNLOAD_URL_PDF'), 500);
    var epub = clean_(props.getProperty('BOOK_DOWNLOAD_URL_EPUB'), 500);
    url = clean_(b.format, 60).toUpperCase().indexOf('EPUB') >= 0 && clean_(b.format, 60).toUpperCase().indexOf('PDF') < 0
      ? (epub || pdf) : (pdf || epub);
  }
  bookAudit_(s, 'bookAccessDownload', 'BookAccess', access.id, clean_(access.bookId, 160));
  if (!url) return { verified: true, downloadUrl: '', bookId: clean_(access.bookId, 160),
    message: 'Your access is verified. Your book file is being prepared and will be sent to your email / WhatsApp shortly. For help, WhatsApp 8700722831.' };
  return { verified: true, downloadUrl: url, bookId: clean_(access.bookId, 160),
    title: b ? clean_(b.title, 200) : '',
    message: 'Your book is ready - tap Download. Please do not share this private link.' };
}
/* ---- wishlist / addresses / support ---- */
function wishlistList_(s) {
  var items = readAll_('BookWishlists', BOOK_WISHLIST_FIELDS)
    .filter(function (w) { return bookEmailMatches_(s, w.userEmail || w.email) && clean_(w.status, 30) === 'Active'; })
    .map(function (w) { var b = resolvePublicBookInternal_(w.bookId);
      return { id: w.id, bookId: clean_(w.bookId, 160), book: b ? publicBook_(b) : null }; });
  return { wishlist: items, items: items };
}
function wishlistToggle_(s, d) {
  var bookId = clean_(d.bookId || d.id, 160);
  var b = resolvePublicBookInternal_(bookId);
  if (!b) throw new Error('Book not found or not available.');
  var now = bookNow_();
  var existing = readAll_('BookWishlists', BOOK_WISHLIST_FIELDS).filter(function (w) {
    return bookEmailMatches_(s, w.userEmail || w.email) && clean_(w.bookId, 160) === String(b.id); })[0];
  var wishlisted;
  if (existing && clean_(existing.status, 30) === 'Active') {
    setSheetFields_(findSheetRow_('BookWishlists', BOOK_WISHLIST_FIELDS, existing.id), BOOK_WISHLIST_FIELDS,
      { status: 'Removed', updatedAt: now });
    wishlisted = false;
  } else if (existing) {
    setSheetFields_(findSheetRow_('BookWishlists', BOOK_WISHLIST_FIELDS, existing.id), BOOK_WISHLIST_FIELDS,
      { status: 'Active', updatedAt: now });
    wishlisted = true;
  } else {
    appendRow_('BookWishlists', BOOK_WISHLIST_FIELDS, { id: Utilities.getUuid(), createdAt: now, updatedAt: now,
      userEmail: normEmail_(s.email), email: normEmail_(s.email), bookId: String(b.id), status: 'Active' });
    wishlisted = true;
  }
  var list = wishlistList_(s);
  return { wishlisted: wishlisted, bookId: String(b.id), wishlist: list.wishlist, items: list.items };
}
function addressList_(s) {
  var addresses = readAll_('BookAddresses', BOOK_ADDRESS_FIELDS)
    .filter(function (a) { return normEmail_(a.userEmail || a.email) === normEmail_(s.email) && clean_(a.status, 30) !== 'Removed'; })
    .map(function (a) { return { id: a.id, name: clean_(a.name, 100), mobile: normPhone_(a.mobile || a.phone),
      phone: normPhone_(a.mobile || a.phone), addressLine1: clean_(a.addressLine1, 300),
      addressLine2: clean_(a.addressLine2, 300), city: clean_(a.city, 80), state: clean_(a.state, 80),
      pinCode: clean_(a.pinCode, 20), country: clean_(a.country, 60) || 'India',
      isDefault: bookTruthy_(a.isDefault) }; });
  return { addresses: addresses };
}
function addressSave_(s, d) {
  var name = clean_(d.name, 100), mobile = normPhone_(d.mobile || d.phone);
  var line1 = clean_(d.addressLine1 || d.address, 300), city = clean_(d.city, 80);
  var state = clean_(d.state, 80), pin = clean_(d.pinCode || d.pincode, 20);
  if (!name) throw new Error('Please enter the name for this address.');
  if (!mobile) throw new Error('Please enter a valid 10-digit mobile number.');
  if (!line1 || !city || !state || !pin) throw new Error('Please fill address, city, state and PIN code.');
  var now = bookNow_(), vals = { updatedAt: now, name: name, mobile: mobile, phone: mobile,
    addressLine1: line1, addressLine2: clean_(d.addressLine2, 300), city: city, state: state,
    pinCode: pin, country: clean_(d.country, 60) || 'India',
    isDefault: bookTruthy_(d.isDefault) ? 'Yes' : '', status: 'Active' };
  var saved;
  if (d.id) {
    var found = findSheetRow_('BookAddresses', BOOK_ADDRESS_FIELDS, d.id);
    if (!found || normEmail_(found.obj.userEmail || found.obj.email) !== normEmail_(s.email))
      throw new Error('Address not found.');
    saved = setSheetFields_(found, BOOK_ADDRESS_FIELDS, vals);
  } else {
    saved = { id: Utilities.getUuid(), createdAt: now, userEmail: normEmail_(s.email), email: normEmail_(s.email) };
    Object.keys(vals).forEach(function (k) { saved[k] = vals[k]; });
    appendRow_('BookAddresses', BOOK_ADDRESS_FIELDS, saved);
  }
  if (vals.isDefault === 'Yes') {
    readAll_('BookAddresses', BOOK_ADDRESS_FIELDS).forEach(function (a) {
      if (a.id !== saved.id && normEmail_(a.userEmail || a.email) === normEmail_(s.email) && bookTruthy_(a.isDefault))
        setSheetFields_(findSheetRow_('BookAddresses', BOOK_ADDRESS_FIELDS, a.id), BOOK_ADDRESS_FIELDS,
          { isDefault: '', updatedAt: now });
    });
  }
  return { address: addressList_(s).addresses.filter(function (a) { return a.id === saved.id; })[0] || null,
    addresses: addressList_(s).addresses };
}
function bookSupportSubmit_(s, d) {
  var subject = clean_(d.subject || d.topic, 160), message = clean_(d.message, 2000);
  if (!subject) throw new Error('Please enter a subject.');
  if (!message) throw new Error('Please write your message.');
  var profile = myBookstoreProfileRow_(s) || {};
  var now = bookNow_(), row = { id: Utilities.getUuid(), createdAt: now, updatedAt: now,
    userEmail: normEmail_(s.email), email: normEmail_(s.email),
    name: clean_(profile.name, 100) || clean_(s.name, 100),
    mobile: normPhone_(profile.mobile || profile.phone) || phoneForEmail_(s.email),
    subject: subject, message: message, orderId: clean_(d.orderId, 120),
    bookId: clean_(d.bookId, 160), status: 'New' };
  appendRow_('BookSupport', BOOK_SUPPORT_FIELDS, row);
  try {
    MailApp.sendEmail(NOTIFY_EMAIL, 'HWP Books support: ' + subject,
      'From: ' + row.name + ' (' + row.email + ', ' + row.mobile + ')\nOrder: ' + (row.orderId || '-') +
      '\n\n' + message);
  } catch (e) {}
  return { submitted: true, id: row.id, status: 'New',
    message: 'Support request received. HR World Prime will reply on your email / WhatsApp.' };
}
/* ---- owner: catalogue, categories, verification, orders ---- */
function adminBookView_(b) {
  var out = {}; BOOK_FIELDS.forEach(function (f) { out[f] = b[f] == null ? '' : b[f]; });
  out.price = Number(b.price) || 0; out.salesCount = Number(b.salesCount) || 0;
  return out;
}
function adminOrderView_(o) {
  var out = {}; STORE_ORDER_FIELDS.forEach(function (f) { out[f] = o[f] == null ? '' : o[f]; });
  out.items = storeOrderItems_(o.id);
  out.payment = storeOrderPayment_(o.id);
  return out;
}
function listStoreOrdersAdmin_() {
  ensureBookStoreSeed_();
  return { orders: readAll_('StoreOrders', STORE_ORDER_FIELDS).map(adminOrderView_) };
}
function adminBooks_() {
  ensureBookStoreSeed_();
  var books = readAll_('Books', BOOK_FIELDS);
  var orders = readAll_('StoreOrders', STORE_ORDER_FIELDS);
  var payments = readAll_('StorePayments', STORE_PAYMENT_FIELDS);
  var users = readAll_('BookstoreUsers', BOOKSTORE_USER_FIELDS);
  var verified = orders.filter(function (o) { return clean_(o.paymentStatus, 40) === 'Verified'; });
  var stats = {
    totalBooks: books.length,
    publishedBooks: books.filter(isPublicBook_).length,
    listedAuthorBooks: readAll_('BookAuthors', BOOK_AUTHOR_FIELDS)
      .filter(function (a) { return clean_(a.status, 30) === 'Listed'; }).length,
    totalCategories: readAll_('BookCategories', BOOK_CATEGORY_FIELDS).length,
    totalUsers: users.length, totalOrders: orders.length,
    pendingOrders: orders.filter(function (o) { return clean_(o.status, 40) === 'Pending'; }).length,
    pendingPayments: payments.filter(function (p) { return clean_(p.status, 40) === 'Pending' && clean_(p.utr, 60); }).length,
    verifiedOrders: verified.length,
    grossVerified: bookRound2_(verified.reduce(function (a, o) { return a + (Number(o.total) || 0); }, 0)),
    hwpShareVerified: bookRound2_(verified.reduce(function (a, o) { return a + (Number(o.hwpShare) || 0); }, 0)),
    authorShareVerified: bookRound2_(verified.reduce(function (a, o) { return a + (Number(o.authorShare) || 0); }, 0)),
    totalAccess: readAll_('BookAccess', BOOK_ACCESS_FIELDS)
      .filter(function (a) { return clean_(a.status, 30) === 'Active'; }).length,
    openSupport: readAll_('BookSupport', BOOK_SUPPORT_FIELDS)
      .filter(function (x) { return clean_(x.status, 30) === 'New'; }).length
  };
  return { stats: stats, books: books.map(adminBookView_),
    authorBooks: allPublicBooksInternal_().filter(function (b) { return clean_(b.shelf, 20) === 'authors'; }).map(adminBookView_),
    categories: readAll_('BookCategories', BOOK_CATEGORY_FIELDS),
    orders: orders.map(adminOrderView_), payments: payments, users: users,
    support: readAll_('BookSupport', BOOK_SUPPORT_FIELDS) };
}
function saveStoreBook_(s, d) {
  ensureBookStoreSeed_();
  checkBookUpload_(d.coverFile || d.cover, 'cover');
  checkBookUpload_(d.bookFile || d.book, 'book');
  var existing = d.id ? findSheetRow_('Books', BOOK_FIELDS, d.id) : null;
  if (d.id && !existing) throw new Error('Book not found.');
  var ex = existing ? existing.obj : {};
  var title = clean_(d.title || d.bookTitle, 200) || clean_(ex.title, 200);
  var authorName = clean_(d.authorName || d.author, 120) || clean_(ex.authorName, 120);
  if (!title) throw new Error('Book title is required.');
  if (!authorName) throw new Error('Author name is required.');
  var shelf = clean_(d.shelf, 20).toLowerCase() || clean_(ex.shelf, 20) || 'ours';
  if (['ours','authors'].indexOf(shelf) < 0) throw new Error('Shelf must be ours or authors.');
  var price = d.price != null && d.price !== '' ? Number(d.price) : Number(ex.price);
  if (!isFinite(price) || price < 0 || price > 1000000) throw new Error('Please enter a valid book price.');
  var rawStatus = clean_(d.status || d.action || d.publishStatus, 40).toLowerCase();
  var status, active;
  if (rawStatus === 'draft') { status = 'Draft'; active = 'Inactive'; }
  else if (['publish','published','active'].indexOf(rawStatus) >= 0) { status = 'Published'; active = 'Active'; }
  else if (['unpublish','unpublished','inactive'].indexOf(rawStatus) >= 0) { status = 'Unpublished'; active = 'Inactive'; }
  else if (['archive','archived'].indexOf(rawStatus) >= 0) { status = 'Archived'; active = 'Inactive'; }
  else if (rawStatus) throw new Error('Status must be draft, publish, unpublish or archive.');
  else { status = clean_(ex.status, 30) || 'Draft'; active = clean_(ex.active, 30) || 'Inactive'; }
  if (status === 'Published' && !(price > 0)) throw new Error('Price is required before publishing a book.');
  var cover = saveBookUpload_(d.coverFile || d.cover, 'cover', authorName, title);
  var bookFile = saveBookUpload_(d.bookFile || d.book, 'book', authorName, title);
  var now = bookNow_();
  var row = { id: existing ? ex.id : Utilities.getUuid(),
    createdAt: existing ? ex.createdAt : now, updatedAt: now,
    title: title, authorName: authorName,
    authorEmail: d.authorEmail != null ? normEmail_(d.authorEmail) : (ex.authorEmail || ''),
    authorPhone: d.authorPhone != null ? normPhone_(d.authorPhone) : (ex.authorPhone || ''),
    shelf: shelf,
    category: d.category != null ? clean_(d.category, 120) : (ex.category || ''),
    categoryId: d.categoryId != null ? clean_(d.categoryId, 80) : (ex.categoryId || ''),
    description: d.description != null ? clean_(d.description, 3000) : (ex.description || ''),
    language: d.language != null ? clean_(d.language, 60) : (ex.language || ''),
    format: d.format != null ? clean_(d.format, 60) : (ex.format || 'Ebook'),
    price: price, mrp: d.mrp != null && d.mrp !== '' ? Number(d.mrp) || '' : (ex.mrp || ''),
    stock: d.stock != null ? clean_(d.stock, 40) : (ex.stock || 'Unlimited'),
    inventory: d.inventory != null ? clean_(d.inventory, 40) : (d.stock != null ? clean_(d.stock, 40) : (ex.inventory || 'Unlimited')),
    salesCount: Number(ex.salesCount) || 0,
    rating: d.rating != null && d.rating !== '' ? Number(d.rating) || '' : (ex.rating || ''),
    coverFileName: cover ? cover.fileName : (d.coverFileName != null ? clean_(d.coverFileName, 120) : (ex.coverFileName || '')),
    coverFileLink: cover ? cover.link : (d.coverFileLink != null ? clean_(d.coverFileLink, 500) : (ex.coverFileLink || '')),
    bookFileName: bookFile ? bookFile.fileName : (d.bookFileName != null ? clean_(d.bookFileName, 120) : (ex.bookFileName || '')),
    bookFileLink: bookFile ? bookFile.link : (d.bookFileLink != null ? clean_(d.bookFileLink, 500) : (ex.bookFileLink || '')),
    status: status, active: active,
    source: clean_(ex.source, 80) || 'HWP Books (owner)',
    sourceAuthorId: d.sourceAuthorId != null ? clean_(d.sourceAuthorId, 120) : (ex.sourceAuthorId || ''),
    addedBy: existing ? (ex.addedBy || '') : actorLabel_(s),
    publishedAt: status === 'Published' ? (clean_(ex.status, 30) === 'Published' && ex.publishedAt ? ex.publishedAt : now) : (ex.publishedAt || '') };
  if (existing) {
    existing.sh.getRange(existing.row, 1, 1, BOOK_FIELDS.length)
      .setValues([BOOK_FIELDS.map(function (f) { return safeCell_(row[f]); })]);
  } else appendRow_('Books', BOOK_FIELDS, row);
  bookAudit_(s, existing ? 'saveStoreBook:update' : 'saveStoreBook:create', 'Books', row.id,
    title + ' [' + shelf + '/' + status + '/' + active + ']');
  return { book: adminBookView_(row) };
}
function saveBookCategory_(s, d) {
  ensureBookStoreSeed_();
  var existing = d.id ? findSheetRow_('BookCategories', BOOK_CATEGORY_FIELDS, d.id) : null;
  if (d.id && !existing) throw new Error('Category not found.');
  var ex = existing ? existing.obj : {};
  var name = clean_(d.name, 120) || clean_(ex.name, 120);
  if (!name) throw new Error('Category name is required.');
  var slug = bookSlug_(d.slug || name);
  var dup = readAll_('BookCategories', BOOK_CATEGORY_FIELDS).some(function (c) {
    return bookSlug_(c.slug || c.name) === slug && (!existing || c.id !== ex.id); });
  if (dup) throw new Error('This category already exists.');
  var rawStatus = clean_(d.status, 30).toLowerCase();
  var status = rawStatus === 'inactive' ? 'Inactive' : (rawStatus === 'active' ? 'Active' : (clean_(ex.status, 30) || 'Active'));
  var now = bookNow_();
  var row = { id: existing ? ex.id : Utilities.getUuid(), createdAt: existing ? ex.createdAt : now,
    updatedAt: now, name: name, slug: slug,
    description: d.description != null ? clean_(d.description, 500) : (ex.description || ''),
    status: status, active: status,
    sortOrder: d.sortOrder != null && d.sortOrder !== '' ? Number(d.sortOrder) || '' : (ex.sortOrder || ''),
    addedBy: existing ? (ex.addedBy || '') : actorLabel_(s) };
  if (existing) {
    existing.sh.getRange(existing.row, 1, 1, BOOK_CATEGORY_FIELDS.length)
      .setValues([BOOK_CATEGORY_FIELDS.map(function (f) { return safeCell_(row[f]); })]);
  } else appendRow_('BookCategories', BOOK_CATEGORY_FIELDS, row);
  bookAudit_(s, existing ? 'saveBookCategory:update' : 'saveBookCategory:create', 'BookCategories', row.id, name);
  return { category: row, categories: listBookCategories_().categories };
}
function grantBookAccess_(order, items) {
  var now = bookNow_(), granted = [];
  items.forEach(function (item) {
    var existing = readAll_('BookAccess', BOOK_ACCESS_FIELDS).filter(function (a) {
      return normEmail_(a.userEmail || a.email) === normEmail_(order.userEmail || order.email) &&
        clean_(a.bookId, 160) === clean_(item.bookId, 160) &&
        clean_(a.orderId, 120) === clean_(order.id, 120); })[0];
    if (existing) {
      if (clean_(existing.status, 30) !== 'Active')
        setSheetFields_(findSheetRow_('BookAccess', BOOK_ACCESS_FIELDS, existing.id), BOOK_ACCESS_FIELDS,
          { status: 'Active', grantedAt: now, revokedAt: '', updatedAt: now });
      granted.push(existing.id);
      return;
    }
    var row = { id: Utilities.getUuid(), createdAt: now, updatedAt: now,
      userEmail: normEmail_(order.userEmail || order.email), email: normEmail_(order.userEmail || order.email),
      bookId: clean_(item.bookId, 160), orderId: order.id, status: 'Active',
      grantedAt: now, revokedAt: '', source: 'Verified store payment' };
    appendRow_('BookAccess', BOOK_ACCESS_FIELDS, row);
    granted.push(row.id);
  });
  return granted;
}
function verifyStorePayment_(s, d) {
  d = d || {};
  var payment = null;
  var paymentId = clean_(d.paymentId || d.id, 120), orderId = clean_(d.orderId, 120);
  if (paymentId) { var pf = findSheetRow_('StorePayments', STORE_PAYMENT_FIELDS, paymentId); payment = pf ? pf.obj : null; }
  if (!payment && orderId) payment = storeOrderPayment_(orderId);
  if (!payment && paymentId) payment = storeOrderPayment_(paymentId); // id may be an order id
  if (!payment) throw new Error('Store payment not found.');
  var orderFound = findSheetRow_('StoreOrders', STORE_ORDER_FIELDS, payment.orderId);
  if (!orderFound) throw new Error('Store order not found.');
  var order = orderFound.obj;
  if (clean_(payment.status, 40) === 'Verified' && clean_(order.paymentStatus, 40) === 'Verified')
    return { verified: true, already: true, orderId: order.id, paymentId: payment.id,
      status: clean_(order.status, 40), paymentStatus: 'Verified',
      message: 'Payment already verified. No duplicate access, sales or wallet credit was made.' };
  if (['Cancelled','Refunded'].indexOf(clean_(order.status, 40)) >= 0)
    throw new Error('This order is ' + clean_(order.status, 40).toLowerCase() + ' and cannot be verified.');
  var paymentRef = clean_(d.paymentRef || d.utr, 120) || clean_(payment.utr, 60);
  if (!paymentRef) throw new Error('UTR / payment reference is required before verifying. Ask the buyer to submit the UTR first.');
  var dupUtr = readAll_('StorePayments', STORE_PAYMENT_FIELDS).some(function (x) {
    return x.id !== payment.id && clean_(x.utr, 60) === paymentRef && clean_(x.status, 40) === 'Verified'; });
  if (dupUtr || utrUsedElsewhere_(paymentRef,'StorePayments',payment.id)) throw new Error('This UTR is already used for another payment. Verify the correct UTR from your bank first.');
  var items = storeOrderItems_(order.id);
  if (!items.length) throw new Error('This order has no items.');
  /* Recompute the split from order items (server record), never from the request. */
  var authorShare = 0, hwpShare = 0, gross = 0;
  items.forEach(function (item) {
    var line = bookRound2_(Number(item.lineTotal) || 0);
    var lineAuthor = clean_(item.shelf, 20) === 'authors' ? bookRound2_(line * 0.70) : 0;
    gross = bookRound2_(gross + line);
    authorShare = bookRound2_(authorShare + lineAuthor);
    hwpShare = bookRound2_(hwpShare + bookRound2_(line - lineAuthor));
  });
  var now = bookNow_();
  setSheetFields_(findSheetRow_('StorePayments', STORE_PAYMENT_FIELDS, payment.id), STORE_PAYMENT_FIELDS,
    { status: 'Verified', utr: clean_(payment.utr, 60) || paymentRef, paymentRef: paymentRef,
      verifiedAt: now, verifiedBy: actorLabel_(s), updatedAt: now });
  setSheetFields_(orderFound, STORE_ORDER_FIELDS,
    { status: 'Paid', paymentStatus: 'Verified', authorShare: authorShare, hwpShare: hwpShare,
      verifiedAt: now, updatedAt: now });
  order.status = 'Paid'; order.paymentStatus = 'Verified';
  order.authorShare = authorShare; order.hwpShare = hwpShare;
  var granted = grantBookAccess_(order, items);
  items.forEach(function (item) {
    var bf = findSheetRow_('Books', BOOK_FIELDS, item.bookId);
    if (!bf) return; // Listed author book merged from BookAuthors: sales stay on order items
    var vals = { salesCount: (Number(bf.obj.salesCount) || 0) + (Number(item.qty || item.quantity) || 1),
      updatedAt: now };
    var stock = clean_(bf.obj.stock, 40);
    if (stock && stock.toLowerCase() !== 'unlimited' && isFinite(Number(stock))) {
      var left = Math.max(0, Number(stock) - (Number(item.qty || item.quantity) || 1));
      vals.stock = left; vals.inventory = left;
    }
    setSheetFields_(bf, BOOK_FIELDS, vals);
  });
  /* Accounts + internal wallet credit the HWP share only (own book = 100%,
     author book = 30%; the 70% author share is recorded on the order as
     payable, not HWP income). Idempotent by store-order reference. */
  var ref = 'store-order:' + order.id;
  if (hwpShare > 0 && !readAll_('Accounts', ACCOUNT_FIELDS).some(function (r) { return clean_(r.reference, 120) === ref; }))
    appendRow_('Accounts', ACCOUNT_FIELDS, { id: Utilities.getUuid(), createdAt: now,
      date: Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'), type: 'Income',
      category: 'Book Sale', party: clean_(order.name, 120) || normEmail_(order.email),
      amount: hwpShare, paymentMode: 'UPI', reference: ref,
      notes: 'HWP Books order ' + clean_(order.orderNo, 60) + ' | gross ' + gross +
        ' | authorShare payable ' + authorShare + ' | hwpShare ' + hwpShare + ' | UTR: ' + paymentRef,
      updatedAt: now });
  if (hwpShare > 0 && !internalWalletRows_().some(function (r) { return clean_(r.reference, 160) === ref; }))
    appendInternalWallet_('Credit', 'Book Sale', hwpShare,
      clean_(order.name, 160) || normEmail_(order.email), ref,
      'HWP Books payment verified. Order ' + clean_(order.orderNo, 60) +
      ' gross ' + gross + ', author share payable ' + authorShare + '. UTR: ' + paymentRef,
      'System (verified store payment)');
  bookAudit_(s, 'verifyStorePayment', 'StoreOrders', order.id,
    clean_(order.orderNo, 60) + ' gross:' + gross + ' authorShare:' + authorShare + ' hwpShare:' + hwpShare);
  try {
    MailApp.sendEmail(normEmail_(order.email), 'Your HWP Books order is verified - ' + clean_(order.orderNo, 60),
      'Hello ' + (clean_(order.name, 100) || 'Reader') + ',\n\nYour UPI payment for order ' +
      clean_(order.orderNo, 60) + ' is verified.\nYour book(s) are now unlocked in My Library on HWP Books: ' +
      items.map(function (x) { return clean_(x.title, 120); }).join(', ') +
      '\n\nLogin with your email OTP to read/download. For help, WhatsApp 8700722831.\n\nHR World Prime');
  } catch (e) {}
  return { verified: true, already: false, orderId: order.id, paymentId: payment.id,
    status: 'Paid', paymentStatus: 'Verified', accessGranted: granted.length,
    authorShare: authorShare, hwpShare: hwpShare,
    message: 'Payment verified. Book access granted in the buyer library; Accounts and internal wallet credited with the HWP share.' };
}
function updateStoreOrderStatus_(s, d) {
  d = d || {};
  var orderId = clean_(d.orderId || d.id, 120);
  var raw = clean_(d.status, 40).toLowerCase();
  var target = (raw === 'cancel' || raw === 'cancelled' || raw === 'canceled') ? 'Cancelled'
    : (raw === 'refund' || raw === 'refunded') ? 'Refunded' : '';
  if (!target) throw new Error('Only cancel or refund status can be set here.');
  var found = findSheetRow_('StoreOrders', STORE_ORDER_FIELDS, orderId);
  if (!found) throw new Error('Store order not found.');
  var order = found.obj, now = bookNow_();
  if (clean_(order.status, 40) === target)
    return { updated: true, already: true, orderId: order.id, status: target,
      paymentStatus: clean_(order.paymentStatus, 40) };
  if (target === 'Cancelled' && clean_(order.paymentStatus, 40) === 'Verified')
    throw new Error('This order is already paid and verified. Use refund instead of cancel.');
  var payment = storeOrderPayment_(order.id);
  if (target === 'Refunded') {
    setSheetFields_(found, STORE_ORDER_FIELDS,
      { status: 'Refunded', paymentStatus: 'Refunded', refundedAt: now, updatedAt: now });
    if (payment) setSheetFields_(findSheetRow_('StorePayments', STORE_PAYMENT_FIELDS, payment.id),
      STORE_PAYMENT_FIELDS, { status: 'Refunded', updatedAt: now });
    readAll_('BookAccess', BOOK_ACCESS_FIELDS)
      .filter(function (a) { return clean_(a.orderId, 120) === clean_(order.id, 120) && clean_(a.status, 30) === 'Active'; })
      .forEach(function (a) {
        setSheetFields_(findSheetRow_('BookAccess', BOOK_ACCESS_FIELDS, a.id), BOOK_ACCESS_FIELDS,
          { status: 'Revoked', revokedAt: now, updatedAt: now });
      });
  } else {
    setSheetFields_(found, STORE_ORDER_FIELDS,
      { status: 'Cancelled', paymentStatus: 'Cancelled', cancelledAt: now, updatedAt: now });
    if (payment && clean_(payment.status, 40) !== 'Verified')
      setSheetFields_(findSheetRow_('StorePayments', STORE_PAYMENT_FIELDS, payment.id),
        STORE_PAYMENT_FIELDS, { status: 'Cancelled', updatedAt: now });
  }
  bookAudit_(s, 'updateStoreOrderStatus:' + target, 'StoreOrders', order.id, clean_(order.orderNo, 60));
  return { updated: true, already: false, orderId: order.id, status: target,
    paymentStatus: target,
    message: target === 'Refunded'
      ? 'Order marked Refunded and book access for this order has been revoked.'
      : 'Order marked Cancelled.' };
}

/* ===== Owner Command Centre + automation + growth (additive) ===== */
function inRange_(dateStr, from, to){ var d=String(dateStr||'').slice(0,10); if(!d) return false; return (!from||d>=from)&&(!to||d<=to); }
function autoFollowUp_(title, type, relatedId, source){
  var dup=readAll_('FollowUpTasks',FOLLOWUP_FIELDS).filter(function(x){return x.relatedType===type&&x.relatedId===relatedId&&x.status!=='Done';})[0];
  if(dup) return dup;
  var now=new Date(), due=new Date(now.getTime()+86400000);
  var row={id:Utilities.getUuid(),createdAt:now.toISOString(),updatedAt:now.toISOString(),title:clean_(title,180),relatedType:type,relatedId:relatedId,assignedTo:'Owner',priority:'High',dueDate:due.toISOString().slice(0,10),status:'Pending',source:source,completedAt:'',createdBy:'Automation'};
  appendRow_('FollowUpTasks',FOLLOWUP_FIELDS,row); return row;
}
function saveFollowUp_(s,d){
  if(!clean_(d.title,180)) throw new Error('Follow-up title required hai.');
  var now=new Date().toISOString();
  var row={id:Utilities.getUuid(),createdAt:now,updatedAt:now,title:clean_(d.title,180),relatedType:clean_(d.relatedType,40)||'General',relatedId:clean_(d.relatedId,80),assignedTo:clean_(d.assignedTo,80)||'Owner',priority:clean_(d.priority,20)||'Medium',dueDate:clean_(d.dueDate,20)||now.slice(0,10),status:'Pending',source:'Owner',completedAt:'',createdBy:s.email};
  appendRow_('FollowUpTasks',FOLLOWUP_FIELDS,row); return {followUp:row};
}
function updateFollowUp_(d){
  var sh=sheet_('FollowUpTasks'), rows=sh.getDataRange().getValues();
  for(var i=1;i<rows.length;i++){ if(rows[i][0]===d.id){
    var status=clean_(d.status,30); if(['Pending','Done','Overdue'].indexOf(status)<0) throw new Error('Galat status.');
    sh.getRange(i+1,FOLLOWUP_FIELDS.indexOf('status')+1).setValue(status);
    sh.getRange(i+1,FOLLOWUP_FIELDS.indexOf('updatedAt')+1).setValue(new Date().toISOString());
    if(status==='Done') sh.getRange(i+1,FOLLOWUP_FIELDS.indexOf('completedAt')+1).setValue(new Date().toISOString());
    return {ok:true}; } }
  throw new Error('Follow-up nahi mila.');
}
function saveMarketingContent_(s,d){
  if(!clean_(d.caption,500)) throw new Error('Caption required hai.');
  var now=new Date().toISOString();
  var row={id:Utilities.getUuid(),createdAt:now,updatedAt:now,campaign:clean_(d.campaign,120),platform:clean_(d.platform,40)||'Instagram',contentType:clean_(d.contentType,60),caption:clean_(d.caption,1000),audience:clean_(d.audience,120),scheduledDate:clean_(d.scheduledDate,20),status:clean_(d.status,30)||'Draft',destinationUrl:clean_(d.destinationUrl,300),metrics:'',createdBy:s.email};
  appendRow_('MarketingContent',MARKETING_FIELDS,row); return {content:row};
}
function trackEvent_(d){
  var ev=clean_(d.event,60);
  if(['page_view','job_view','apply_click','whatsapp_click','book_view'].indexOf(ev)<0) return {ok:true};
  if (!cacheRateLimit_('track', 'global', 500, 3600)) return {ok:true};
  var page=clean_(d.page,120); if(page && !/^[a-z0-9\/_\-.#?=&%]+$/i.test(page)) page='';
  appendRow_('AnalyticsEvents',ANALYTICS_FIELDS,{id:Utilities.getUuid(),createdAt:new Date().toISOString(),event:ev,page:page,source:clean_(d.source,40),detail:''});
  return {ok:true};
}
function systemHealth_(){
  var sheets=['Candidates','Clients','Institutes','Accounts','Books','StoreOrders','FollowUpTasks','MarketingContent','AnalyticsEvents'];
  var checks=sheets.map(function(n){ try{ return {name:n,ok:true,rows:Math.max(0,sheet_(n).getLastRow()-1)}; }catch(e){ return {name:n,ok:false,error:String(e.message||e)}; } });
  return {health:{backend:'running',checkedAt:new Date().toISOString(),sheets:checks,recentEvents:readAll_('SystemEvents',SYSTEM_EVENT_FIELDS).slice(0,10)}};
}
/* ===== Pura tracking: client-wise jobs/response/free/approve-reject/
   payment/candidate stage + candidate aur company connect history. ===== */
function tracking_() {
  var jobs = readAll_('JobPostings', JOB_POSTING_FIELDS);
  var apps = readAll_('Applications', APPLICATION_FIELDS);
  var payments = readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS);
  var unlocks = readAll_('Unlocks', UNLOCK_FIELDS);
  var clients = readAll_('Clients', CLIENT_FIELDS);
  var cands = readAll_('Candidates', CANDIDATE_FIELDS);
  var jobById = {}, clientJobs = {};
  jobs.forEach(function (j) {
    jobById[j.id] = j;
    var em = normEmail_(j.clientEmail);
    if (!em) return;
    if (!clientJobs[em]) clientJobs[em] = [];
    clientJobs[em].push(j);
  });
  var companyOf = {};
  clients.forEach(function (c) { if (normEmail_(c.email)) companyOf[normEmail_(c.email)] = c.company; });
  var paidBy = {};
  payments.forEach(function (x) {
    if (clean_(x.status, 30) === 'Successful' && Number(x.amount) > 0) {
      var em = normEmail_(x.clientEmail);
      paidBy[em] = (paidBy[em] || 0) + Number(x.amount);
    }
  });
  var candName = {};
  cands.forEach(function (c) { candName[c.id] = c.name; });
  var perClient = {};
  function pc(em) {
    if (!perClient[em]) perClient[em] = { email: em,
      company: companyOf[em] || '', jobs: 0, liveJobs: 0, responses: 0,
      pending: 0, approved: 0, rejected: 0, withdrawn: 0, stages: {} };
    return perClient[em];
  }
  Object.keys(clientJobs).forEach(function (em) {
    var c = pc(em);
    c.jobs = clientJobs[em].length;
    c.liveJobs = clientJobs[em].filter(function (j) { return clean_(j.status, 30) === 'Open'; }).length;
    if (!c.company && clientJobs[em][0]) c.company = clientJobs[em][0].company || '';
  });
  var events = [];
  apps.forEach(function (a) {
    var j = jobById[a.jobId]; if (!j) return;
    var em = normEmail_(j.clientEmail); if (!em) return;
    var c = pc(em), st = clean_(a.status, 30);
    c.responses++;
    if (st === 'Pending Approval') c.pending++;
    else if (st === 'Owner Rejected') c.rejected++;
    else if (st === 'Withdrawn') c.withdrawn++;
    else {
      c.approved++;
      c.stages[st] = (c.stages[st] || 0) + 1;
      events.push({ candidate: a.candidateName || candName[a.candidateId] || '',
        candidateId: a.candidateId || '', company: a.company || j.company || c.company,
        clientEmail: em, job: a.jobTitle, type: a.approvedAt ? 'Response Approved — Connect' : 'Direct Connect',
        dateTime: a.approvedAt || a.createdAt, status: st });
    }
  });
  unlocks.forEach(function (u) {
    if (clean_(u.status, 30) !== 'Unlocked') return;
    var em = normEmail_(u.clientEmail);
    events.push({ candidate: candName[u.candidateId] || '', candidateId: u.candidateId,
      company: companyOf[em] || '', clientEmail: em, job: '',
      type: 'Number Unlock — Connect', dateTime: u.unlockedAt || u.updatedAt || u.createdAt,
      status: 'Unlocked' });
  });
  events.sort(function (a, b) { return String(b.dateTime || '').localeCompare(String(a.dateTime || '')); });
  var clientList = Object.keys(perClient).map(function (em) {
    var c = perClient[em];
    var paid = (paidBy[em] || 0) > 0;
    c.payment = paid ? 'Paid' : 'Not Paid';
    c.paidAmount = paidBy[em] || 0;
    c.freeUsed = Math.min(c.approved, FREE_JOB_RESPONSES);
    c.freeRemaining = Math.max(0, FREE_JOB_RESPONSES - c.approved);
    c.locked = paid ? 0 : Math.max(0, c.approved - FREE_JOB_RESPONSES);
    return c;
  }).sort(function (a, b) { return b.responses - a.responses || b.jobs - a.jobs; });
  // Candidate history: kis candidate ne kitni company se connect kiya
  var byCand = {};
  events.forEach(function (e) {
    var key = e.candidateId || e.candidate;
    if (!byCand[key]) byCand[key] = { candidate: e.candidate, candidateId: e.candidateId,
      companies: {}, connects: 0, lastConnect: '' };
    byCand[key].companies[e.company || e.clientEmail] = 1;
    byCand[key].connects++;
    if (!byCand[key].lastConnect) byCand[key].lastConnect = e.dateTime;
  });
  var candidateHistory = Object.keys(byCand).map(function (k) {
    var x = byCand[k];
    x.companyCount = Object.keys(x.companies).length;
    x.companyList = Object.keys(x.companies).join(', ');
    delete x.companies;
    return x;
  }).sort(function (a, b) { return b.connects - a.connects; });
  // Company history
  var byComp = {};
  events.forEach(function (e) {
    var key = e.clientEmail || e.company;
    if (!byComp[key]) byComp[key] = { company: e.company, clientEmail: e.clientEmail,
      candidates: {}, connects: 0, lastConnect: '' };
    byComp[key].candidates[e.candidateId || e.candidate] = 1;
    byComp[key].connects++;
    if (!byComp[key].lastConnect) byComp[key].lastConnect = e.dateTime;
  });
  var companyHistory = Object.keys(byComp).map(function (k) {
    var x = byComp[k];
    x.candidateCount = Object.keys(x.candidates).length;
    delete x.candidates;
    return x;
  }).sort(function (a, b) { return b.connects - a.connects; });
  return {
    summary: { clientsWithJobs: clientList.length,
      jobsPosted: clientList.reduce(function (a, c) { return a + c.jobs; }, 0),
      responses: clientList.reduce(function (a, c) { return a + c.responses; }, 0),
      pendingApproval: clientList.reduce(function (a, c) { return a + c.pending; }, 0),
      approved: clientList.reduce(function (a, c) { return a + c.approved; }, 0),
      rejected: clientList.reduce(function (a, c) { return a + c.rejected; }, 0),
      paidClients: clientList.filter(function (c) { return c.payment === 'Paid'; }).length,
      connects: events.length },
    clients: clientList.slice(0, 100),
    connectEvents: events.slice(0, 100),
    candidateHistory: candidateHistory.slice(0, 100),
    companyHistory: companyHistory.slice(0, 100)
  };
}

/* ===== Growth ops: sales pipeline + revenue split + lead follow-ups (owner only).
   Sirf recorded CRM data se count hota hai, koi fake number nahi.
   Revenue: Invoiced = Income entries total, Received = Payment Pending wale
   chhodkar, Outstanding = Payment Pending wale. ===== */
function growthMetrics_(clients, accounts, today){
  var stages = { lead:0, contacted:0, discussion:0, active:0, closed:0, other:0 };
  (clients||[]).forEach(function(c){
    var s = String(c.status||'').trim();
    if (s==='Lead') stages.lead++;
    else if (s==='Mail Done'||s==='Only Mail Sent'||s==='WhatsApp Sent') stages.contacted++;
    else if (s==='Discussion') stages.discussion++;
    else if (s==='Active'||s==='Active Client'||s==='Ongoing Client') stages.active++;
    else if (s==='Closed') stages.closed++;
    else stages.other++;
  });
  var total = (clients||[]).length;
  var reachedContact = stages.contacted+stages.discussion+stages.active;
  var reachedDiscussion = stages.discussion+stages.active;
  function pct(num, den){ return den>0 ? Math.round(num*1000/den)/10 : null; }
  var income = (accounts||[]).filter(function(x){ return String(x.type||'')==='Income'; });
  var pending = income.filter(function(x){ return /Payment:\s*Pending/i.test(String(x.notes||'')); });
  function sum(rows){ return rows.reduce(function(a,x){ return a+(Number(x.amount)||0); },0); }
  var outstandingList = pending.map(function(x){
    var d = String(x.date||x.createdAt||'').slice(0,10);
    var days = d && today ? Math.max(0, Math.round((new Date(today)-new Date(d))/86400000)) : null;
    return { party:String(x.party||''), amount:Number(x.amount)||0, date:d, daysPending:days,
      category:String(x.category||'') };
  }).sort(function(a,b){ return b.amount-a.amount; }).slice(0,20);
  var leadFollowUps = (clients||[]).filter(function(c){
    var s = String(c.status||'').trim();
    return (s==='Discussion'||s==='Active'||s==='Active Client'||s==='Ongoing Client')
      && c.nextFollowUpDate && String(c.nextFollowUpDate).slice(0,10) <= today;
  }).map(function(c){
    return { company:String(c.company||''), status:String(c.status||''),
      nextFollowUpDate:String(c.nextFollowUpDate).slice(0,10),
      requirement:String(c.requirement||'').slice(0,120),
      overdue: String(c.nextFollowUpDate).slice(0,10) < today };
  }).sort(function(a,b){ return a.nextFollowUpDate<b.nextFollowUpDate?-1:1; }).slice(0,20);
  return {
    pipeline: stages, totalClients: total,
    conversion: {
      leadToContactedPct: pct(reachedContact, total),
      contactedToDiscussionPct: pct(reachedDiscussion, reachedContact),
      discussionToActivePct: pct(stages.active, reachedDiscussion),
      leadToActivePct: pct(stages.active, total)
    },
    revenue: {
      invoiced: sum(income), received: sum(income)-sum(pending),
      outstanding: sum(pending), outstandingCount: pending.length,
      outstandingList: outstandingList
    },
    leadFollowUpsDue: leadFollowUps
  };
}
function commandCentre_(d){
  var from=clean_(d.from,20), to=clean_(d.to,20);
  var clients=readAll_('Clients',CLIENT_FIELDS), cands=readAll_('Candidates',CANDIDATE_FIELDS),
      jobs=readAll_('JobPostings',JOB_POSTING_FIELDS), apps=readAll_('Applications',APPLICATION_FIELDS),
      accounts=readAll_('Accounts',ACCOUNT_FIELDS), orders=readAll_('StoreOrders',STORE_ORDER_FIELDS),
      follows=readAll_('FollowUpTasks',FOLLOWUP_FIELDS), marketing=readAll_('MarketingContent',MARKETING_FIELDS),
      events=readAll_('AnalyticsEvents',ANALYTICS_FIELDS), users=readAll_('Users',USER_FIELDS);
  function cnt(rows,field){ return rows.filter(function(x){return inRange_(x[field||'createdAt'],from,to);}).length; }
  function money(rows){ return rows.reduce(function(a,x){return a+(Number(x.amount)||0);},0); }
  var income=accounts.filter(function(x){return inRange_(x.date||x.createdAt,from,to)&&/income|received|credit/i.test(String(x.type||''));});
  var today=new Date().toISOString().slice(0,10);
  var pending=follows.filter(function(x){return x.status!=='Done';});
  return { commandCentre:{
    range:{from:from,to:to},
    metrics:{ totalClients:clients.length, newClients:cnt(clients), activeClients:clients.filter(function(x){return /active|discussion/i.test(String(x.status||''));}).length,
      totalCandidates:cands.length, newCandidates:cnt(cands), activeVacancies:jobs.filter(function(x){return clean_(x.status,30)==='Open';}).length,
      screening:apps.filter(function(x){return /screen/i.test(String(x.status||''));}).length,
      interviews:apps.filter(function(x){return /interview/i.test(String(x.status||''));}).length,
      offers:apps.filter(function(x){return /offer|selected/i.test(String(x.status||''));}).length,
      placements:cands.filter(function(x){return clean_(x.status,30)==='Placed';}).length,
      teamMembers:users.filter(function(x){return x.role==='hr'||x.role==='freelancer';}).length,
      pendingFollowUps:pending.length, overdueFollowUps:pending.filter(function(x){return x.dueDate&&x.dueDate<today;}).length,
      paymentsReceived:money(income), bookOrders:cnt(orders), bookSales:orders.filter(function(x){return /verified|paid|successful/i.test(String(x.paymentStatus||x.status||''));}).length,
      analyticsEvents:cnt(events) },
    liveCounts:liveCounts_('owner'),
    growth:growthMetrics_(clients, accounts, today),
    tracking:tracking_(),
    pendingActions:pending.slice(0,30),
    marketing:marketing.slice(0,30),
    briefing:{ date:today, newClients:clients.filter(function(x){return String(x.createdAt||'').slice(0,10)===today;}).length,
      newCandidates:cands.filter(function(x){return String(x.createdAt||'').slice(0,10)===today;}).length,
      followUpsDueToday:pending.filter(function(x){return x.dueDate===today;}).length,
      overdue:pending.filter(function(x){return x.dueDate&&x.dueDate<today;}).length,
      pendingBookOrders:orders.filter(function(x){return !/verified|paid|successful|cancel/i.test(String(x.paymentStatus||x.status||''));}).length }
  }};
}

/* ===== Owner Reports: daily / weekly / monthly / quarterly / yearly (owner only).
   Sirf CRM me recorded date wale real data se count hota hai, fake number nahi.
   Jis source ki date hi record nahi hai, waha null = "Insufficient data" dikhta hai.
   Quarterly/Yearly = Financial Year (Apr-Mar), company start 19 June 2026 se pehle ka nahi. ===== */
function rptDay_(s){ var d=String(s||'').slice(0,10); return /^\d{4}-\d{2}-\d{2}$/.test(d)?d:''; }
function rptAddDays_(day,n){ var p=day.split('-'),t=new Date(Date.UTC(+p[0],+p[1]-1,+p[2]+n));
  return t.toISOString().slice(0,10); }
function rptMonthEnd_(y,m){ return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10); }
function rptPad_(n){ return (n<10?'0':'')+n; }
function reportsMetrics_(data,today){
  data=data||{}; today=rptDay_(today)||new Date().toISOString().slice(0,10);
  var clients=data.clients||[], cands=data.candidates||[], insts=data.institutes||[],
      accounts=data.accounts||[], apps=data.applications||[];
  var mailDated=clients.some(function(c){return rptDay_(c.mailSentDate);});
  var replyRows=clients.filter(function(c){
    return ['Discussion','Active','Active Client','Ongoing Client'].indexOf(String(c.status||'').trim())>=0; });
  var replyDated=replyRows.some(function(c){return rptDay_(c.lastContactDate)||rptDay_(c.updatedAt);});
  var placed=cands.filter(function(c){return String(c.status||'').trim()==='Placed';});
  var placedDated=placed.some(function(c){return rptDay_(c.joiningDate);});
  function inR(day,from,to){ return !!day && day>=from && day<=to; }
  function sum(rows){ return rows.reduce(function(a,x){return a+(Number(x.amount)||0);},0); }
  function metrics(from,to){
    var income=accounts.filter(function(x){return String(x.type||'')==='Income'
      && inR(rptDay_(x.date||x.createdAt),from,to);});
    var pending=income.filter(function(x){return /Payment:\s*Pending/i.test(String(x.notes||''));});
    var expenses=sum(accounts.filter(function(x){return String(x.type||'')==='Expense'
      && inR(rptDay_(x.date||x.createdAt),from,to);}));
    var received=sum(income)-sum(pending);
    return {
      mailSent: mailDated ? clients.filter(function(c){return inR(rptDay_(c.mailSentDate),from,to);}).length : null,
      replies: replyDated ? replyRows.filter(function(c){
        return inR(rptDay_(c.lastContactDate)||rptDay_(c.updatedAt),from,to);}).length : null,
      newClients: clients.filter(function(c){return inR(rptDay_(c.createdAt||c.addedAt),from,to);}).length,
      newCandidates: cands.filter(function(c){return inR(rptDay_(c.createdAt||c.addedAt),from,to);}).length,
      newInstitutes: insts.filter(function(c){return inR(rptDay_(c.createdAt||c.addedAt),from,to);}).length,
      applications: apps.filter(function(a){return inR(rptDay_(a.createdAt),from,to);}).length,
      placements: placed.length && !placedDated ? null
        : placed.filter(function(c){return inR(rptDay_(c.joiningDate),from,to);}).length,
      invoices: income.length, invoiced: sum(income), received: received,
      outstanding: sum(pending), outstandingCount: pending.length,
      expenses: expenses, net: received-expenses
    };
  }
  function period(label,from,to){ return { label:label, from:from, to:to, metrics:metrics(from,to) }; }
  var y=+today.slice(0,4), mo=+today.slice(5,7);
  // Daily: aaj + pichhle 7 din
  var dailyTrend=[]; for(var i=6;i>=0;i--){ var d=rptAddDays_(today,-i);
    dailyTrend.push(period(d,d,d)); }
  // Weekly: Mon-Sun, pichhle 8 hafte
  var dow=new Date(Date.UTC(y,mo-1,+today.slice(8,10))).getUTCDay(); // 0=Sun
  var monday=rptAddDays_(today,-((dow+6)%7));
  var weeklyTrend=[]; for(var w=7;w>=0;w--){ var wf=rptAddDays_(monday,-7*w);
    weeklyTrend.push(period(wf+' to '+rptAddDays_(wf,6),wf,rptAddDays_(wf,6))); }
  // Monthly: pichhle 6 mahine, June 2026 se pehle nahi
  var monthlyTrend=[]; for(var mI=5;mI>=0;mI--){ var mm=mo-mI, yy=y;
    while(mm<1){mm+=12;yy--;} var mf=yy+'-'+rptPad_(mm)+'-01';
    if(mf<'2026-06-01') continue;
    monthlyTrend.push(period(yy+'-'+rptPad_(mm),mf,rptMonthEnd_(yy,mm))); }
  // Quarterly FY (Apr-Mar): pichhle 4 quarter, FY2026-27 se pehle nahi
  var fyStart = mo>=4 ? y : y-1;
  var qIndex = Math.floor(((mo+8)%12)/3); // Apr-Jun=0
  var quarterlyTrend=[];
  for(var qI=3;qI>=0;qI--){ var qi=qIndex-qI, qfy=fyStart;
    while(qi<0){qi+=4;qfy--;} if(qfy<2026) continue;
    var qm=4+qi*3, qy=qfy+(qm>12?1:0); if(qm>12)qm-=12;
    var qf=qy+'-'+rptPad_(qm)+'-01';
    var em=qm+2, ey=qy; if(em>12){em-=12;ey++;}
    quarterlyTrend.push(period('FY '+qfy+'-'+String(qfy+1).slice(2)+' Q'+(qi+1),qf,rptMonthEnd_(ey,em))); }
  // Yearly FY: FY2026-27 se ab tak
  var yearlyTrend=[];
  for(var fy=2026;fy<=fyStart;fy++)
    yearlyTrend.push(period('FY '+fy+'-'+String(fy+1).slice(2)+(fy===2026?' (19 Jun 2026 se)':''),
      fy===2026?'2026-06-19':fy+'-04-01',(fy+1)+'-03-31'));
  function current(trend){ return trend.length?trend[trend.length-1]:null; }
  var allPending=accounts.filter(function(x){return String(x.type||'')==='Income'
    && /Payment:\s*Pending/i.test(String(x.notes||''));});
  /* Live analytics (owner only, Reports tab): har number asal CRM sheet se.
     Source sheet data hi na mile to analytics null = "Insufficient data",
     guess/fake number kabhi nahi. */
  var analytics=null;
  if (data.jobs && data.followUps && data.portalPayments) {
    var jobs=data.jobs||[], follows=data.followUps||[], portal=data.portalPayments||[];
    function st(x){ return String(x.status||'').trim(); }
    function cntSt(rows,list){ return rows.filter(function(x){
      return list.indexOf(st(x))>=0; }).length; }
    var incomeAll=accounts.filter(function(x){return String(x.type||'')==='Income';});
    var portalPending=portal.filter(function(x){return st(x)==='Pending';});
    var openFollows=follows.filter(function(x){return st(x)!=='Done' && st(x)!=='Completed';});
    var clientFollowOverdue=clients.filter(function(c){
      return ['Discussion','Active','Active Client','Ongoing Client'].indexOf(st(c))>=0
        && rptDay_(c.nextFollowUpDate) && rptDay_(c.nextFollowUpDate)<today; }).length;
    var pendingApps=cntSt(apps,['Pending Approval']);
    var pendingJobs=cntSt(jobs,['Pending Review','Pending Payment']);
    analytics={
      registeredCandidates:cands.filter(function(c){
        return /ai hub/i.test(String(c.source||'')); }).length,
      totalCandidates:cands.length,
      employers:clients.length,
      registeredEmployers:clients.filter(function(c){
        return !!String(c.registrationSource||'').trim(); }).length,
      liveJobs:cntSt(jobs,['Open']),
      totalJobPostings:jobs.length,
      applicationsTotal:apps.length,
      pipeline:{
        applied:cntSt(apps,['Applied','Apply Done']),
        underReview:cntSt(apps,['Under Review','On Hold']),
        shortlisted:cntSt(apps,['Shortlisted']),
        interview:cntSt(apps,['Interview Scheduled','Interview Done']),
        selected:cntSt(apps,['Selected','Offer Released','Hired']),
        joined:cntSt(apps,['Joined']),
        placedCandidates:placed.length
      },
      pendingApprovals:{
        applications:pendingApps, jobs:pendingJobs,
        payments:portalPending.length,
        total:pendingApps+pendingJobs+portalPending.length
      },
      payments:{
        receivedTotal:sum(incomeAll)-sum(allPending),
        outstandingTotal:sum(allPending),
        outstandingCount:allPending.length,
        portalPendingCount:portalPending.length,
        portalPendingAmount:sum(portalPending),
        portalVerifiedCount:portal.filter(function(x){
          return /verified|successful|paid/i.test(st(x)); }).length,
        portalVerifiedAmount:sum(portal.filter(function(x){
          return /verified|successful|paid/i.test(st(x)); }))
      },
      followUps:{
        overdue:openFollows.filter(function(x){
          return rptDay_(x.dueDate) && rptDay_(x.dueDate)<today; }).length,
        dueToday:openFollows.filter(function(x){
          return rptDay_(x.dueDate)===today; }).length,
        open:openFollows.length,
        clientOverdue:clientFollowOverdue
      }
    };
  }
  return {
    analytics: analytics,
    generatedFor: today,
    note: 'Real CRM recorded data only. Mail = client mailSentDate, Replies = Discussion/Active clients (last contact/update date), Placements = joining date. Jaha date record nahi, waha Insufficient data.',
    totals: { clients:clients.length, candidates:cands.length, institutes:insts.length,
      placedTotal:placed.length,
      discussion:clients.filter(function(c){return String(c.status||'').trim()==='Discussion';}).length,
      active:clients.filter(function(c){return ['Active','Active Client','Ongoing Client']
        .indexOf(String(c.status||'').trim())>=0;}).length,
      outstandingTotal:sum(allPending), outstandingTotalCount:allPending.length },
    periods: {
      daily:{ label:'Daily (Aaj)', current:current(dailyTrend), trend:dailyTrend },
      weekly:{ label:'Weekly (Is hafte, Mon-Sun)', current:current(weeklyTrend), trend:weeklyTrend },
      monthly:{ label:'Monthly (Is mahine)', current:current(monthlyTrend), trend:monthlyTrend },
      quarterly:{ label:'Quarterly (FY quarter)', current:current(quarterlyTrend), trend:quarterlyTrend },
      yearly:{ label:'Yearly (Financial Year Apr-Mar)', current:current(yearlyTrend), trend:yearlyTrend }
    }
  };
}
function ownerReports_(){
  var today=Utilities.formatDate(new Date(),'Asia/Kolkata','yyyy-MM-dd');
  return { ownerReports: reportsMetrics_({
    clients:readAll_('Clients',CLIENT_FIELDS),
    candidates:readAll_('Candidates',CANDIDATE_FIELDS),
    institutes:readAll_('Institutes',INSTITUTE_FIELDS),
    accounts:readAll_('Accounts',ACCOUNT_FIELDS),
    applications:readAll_('Applications',APPLICATION_FIELDS),
    jobs:readAll_('JobPostings',JOB_POSTING_FIELDS),
    followUps:readAll_('FollowUpTasks',FOLLOWUP_FIELDS),
    portalPayments:readAll_('PortalPayments',PORTAL_PAYMENT_FIELDS)
  }, today) };
}

/* ===== Live automatic calculation: sheet se seedha count, haath se ginna nahi.
   Client ko sirf candidate category count milta hai, contact kabhi nahi. ===== */
function liveCountsCompute_(role){
  var cands=readAll_('Candidates',CANDIDATE_FIELDS);
  var visible=cands.filter(function(c){return ['Placed','Rejected'].indexOf(clean_(c.status,30))<0;});
  function hay(c){return (String(c.profile||'')+' '+String(c.notes||'')+' '+String(c.experience||'')).toLowerCase();}
  function profileHay(c){return (hay(c)+' '+String(c.skills||'')+' '+String(c.currentTitle||'')+' '+String(c.industry||'')).toLowerCase();}
  var cats={sales:0,bde:0,telecaller:0,hr:0,fresher:0,salesTotal:0,
    accountsFinance:0,digitalMarketing:0,operations:0,customerSupport:0,
    itSoftware:0,dataAnalytics:0,engineering:0,healthcare:0,education:0,
    hospitality:0,retail:0,logisticsSupplyChain:0,realEstate:0,bfsiBanking:0,
    admin:0,designCreative:0,content:0,ecommerce:0,manufacturing:0};
  var profilePatterns={
    accountsFinance:/accountant|accounts|accounting|finance|tally|gst|taxation|audit|payroll|billing/,
    digitalMarketing:/digital marketing|seo|social media|performance marketing|google ads|meta ads|ppc|email marketing/,
    operations:/\boperations?\b|backend operations|process associate|mis executive|data entry|back office|documentation/,
    customerSupport:/customer support|customer care|customer service|customer relationship|client support|tech support|technical support|\bbpo\b|voice process/,
    itSoftware:/software|developer|full stack|front.?end|back.?end|java|python|php|react|node|web development|it support|qa engineer|testing engineer|devops|cloud engineer|cyber security/,
    dataAnalytics:/data analyst|data analytics|data science|business analyst|analytics|machine learning|\bai\b|artificial intelligence/,
    engineering:/\bengineer\b|engineering|civil engineer|mechanical|electrical|production engineer|technician|electrician/,
    healthcare:/healthcare|hospital|nurse|nursing|pharmacist|pharmacy|lab technician|medical|doctor|physiotherap/,
    education:/teacher|trainer|education counsellor|academic counsellor|admissions counsellor|faculty|tutor/,
    hospitality:/hotel|hospitality|front office|housekeeping|chef|cook|waiter|steward|restaurant|qsr|food & beverage|f&b/,
    retail:/retail|store manager|cashier|pos operator|merchandis/,
    logisticsSupplyChain:/logistics|supply chain|warehouse|inventory|dispatch|delivery executive|purchase executive|procurement/,
    realEstate:/real estate|property consultant|site visit|leasing|builder firm/,
    bfsiBanking:/banking|bank executive|loan|insurance|credit|collections|relationship manager|nbfc|financial services|securities markets/,
    admin:/\badmin\b|administration|office assistant|front desk|receptionist|executive assistant|personal assistant/,
    designCreative:/graphic designer|ui\/ux|ui designer|ux designer|video editor|motion graphic|creative designer|visual designer/,
    content:/content writer|content creator|copywriter|technical writer|content strategist/,
    ecommerce:/e-?commerce|marketplace executive|amazon executive|flipkart/,
    manufacturing:/manufacturing|production executive|quality control|quality assurance|plant operations/
  };
  visible.forEach(function(c){
    var h=hay(c), ph=profileHay(c);
    var isSales=/sales/.test(h), isBde=/\bbde\b|business development/.test(h),
        isTele=/telecaller|tele caller|telesales|tele sales/.test(h),
        isHr=/\bhr\b|human resource|recruiter|recruitment/.test(h),
        isFresher=/fresher/.test(h);
    if(isSales)cats.sales++; if(isBde)cats.bde++; if(isTele)cats.telecaller++;
    if(isHr)cats.hr++; if(isFresher)cats.fresher++;
    if(isSales||isBde||isTele)cats.salesTotal++;
    Object.keys(profilePatterns).forEach(function(k){
      if(profilePatterns[k].test(ph))cats[k]++;
    });
  });
  var out={ updatedAt:new Date().toISOString(),
    candidates:{ total:cands.length, visibleToClient:visible.length,
      placed:cands.filter(function(c){return clean_(c.status,30)==='Placed';}).length,
      rejected:cands.filter(function(c){return clean_(c.status,30)==='Rejected';}).length,
      categories:cats } };
  if(role!=='owner') return { updatedAt:out.updatedAt, candidates:out.candidates };
  var clients=readAll_('Clients',CLIENT_FIELDS), insts=readAll_('Institutes',INSTITUTE_FIELDS),
      accounts=readAll_('Accounts',ACCOUNT_FIELDS), portal=readAll_('PortalPayments',PORTAL_PAYMENT_FIELDS),
      bookOrders=readAll_('BookOrders',BOOK_ORDER_FIELDS), storeOrders=readAll_('StoreOrders',STORE_ORDER_FIELDS);
  function byStatus(rows){ var m={}; rows.forEach(function(x){var k=clean_(x.status,40)||'Blank'; m[k]=(m[k]||0)+1;}); return m; }
  function sum(rows,f){ return rows.reduce(function(a,x){return a+(Number(f(x))||0);},0); }
  var income=accounts.filter(function(x){return /income|received|credit/i.test(String(x.type||''));});
  var expense=accounts.filter(function(x){return /expense|paid|debit/i.test(String(x.type||''));});
  var portalVerified=portal.filter(function(x){return /verified|successful|paid/i.test(String(x.status||''));});
  var bookVerified=bookOrders.filter(function(x){return /verified|successful|paid/i.test(String(x.status||''));});
  var storeVerified=storeOrders.filter(function(x){return /verified|successful|paid/i.test(String(x.paymentStatus||x.status||''));});
  out.clients={ total:clients.length, byStatus:byStatus(clients),
    discussion:clients.filter(function(x){return clean_(x.status,40)==='Discussion';}).length,
    active:clients.filter(function(x){return /active|ongoing/i.test(String(x.status||''));}).length };
  out.institutes={ total:insts.length, byStatus:byStatus(insts),
    discussion:insts.filter(function(x){return clean_(x.status,40)==='Discussion';}).length };
  var incomePending=income.filter(function(x){return /Payment:\s*Pending/i.test(String(x.notes||''));});
  out.payments={ accountsIncome:sum(income,function(x){return x.amount;})-sum(incomePending,function(x){return x.amount;}),
    accountsOutstanding:sum(incomePending,function(x){return x.amount;}),
    accountsInvoiced:sum(income,function(x){return x.amount;}),
    accountsExpense:sum(expense,function(x){return x.amount;}),
    accountsNet:(sum(income,function(x){return x.amount;})-sum(incomePending,function(x){return x.amount;}))-sum(expense,function(x){return x.amount;}),
    portalVerifiedCount:portalVerified.length, portalVerifiedAmount:sum(portalVerified,function(x){return x.amount;}),
    portalPendingCount:portal.filter(function(x){return /pending|proof|submitted/i.test(String(x.status||''));}).length,
    bookVerifiedCount:bookVerified.length, bookVerifiedAmount:sum(bookVerified,function(x){return x.amount;}),
    storeVerifiedCount:storeVerified.length, storeVerifiedAmount:sum(storeVerified,function(x){return x.total||x.amount;}) };
  out.grandTotalRecords=cands.length+clients.length+insts.length;
  return out;
}


/* Fast dashboard (22 Dec): liveCounts 3 minute CacheService me — 29k+ rows
   har dashboard load par dobara scan nahi honge. Count max 3 min purana. */
function liveCounts_(role){
  var key='liveCounts:'+(role==='owner'?'owner':'client');
  try{var hit=CacheService.getScriptCache().get(key);if(hit)return JSON.parse(hit);}catch(e){}
  var out=liveCountsCompute_(role);
  try{CacheService.getScriptCache().put(key,JSON.stringify(out),180);}catch(e2){}
  return out;
}
/* Ek hi request me pura client dashboard (pehle 7 alag calls global lock me
   line lagti thi, 20 sec+ lagta tha). Har hissa alag try me hai — ek fail ho
   to baaki dashboard phir bhi khulega. */
function accountCache_(kind,s,seconds,build){
  var key='hwpAcct:'+kind+':'+normEmail_(s.accountEmail||s.email);
  try{var hit=CacheService.getScriptCache().get(key);if(hit)return JSON.parse(hit);}catch(e){}
  var out=build();
  try{CacheService.getScriptCache().put(key,JSON.stringify(out),seconds||60);}catch(e2){}
  return out;
}
function clientDashboardBootstrap_(s){
  var vst = employerVerificationState_(s);
  if (vst.pending) {
    var prof = {};
    try { prof = myClientProfile_(s).profile || {}; } catch (e) {}
    return { verificationPending: true, verificationStatus: vst.status,
      jobs: [], unlocks: [], applications: [], freeResponses: null,
      payments: [], wallet: null, profile: prof, liveCounts: null,
      message: 'Company verification is pending. Your employer dashboard will open after HR World Prime verifies your company.' };
  }
  var out = accountCache_('dashboard',s,300,function(){return clientDashboardBootstrapFresh_(s);});
  out.verificationPending = false;
  return out;
}
function clientDashboardBootstrapFresh_(s){
  var out={jobs:[],unlocks:[],applications:[],freeResponses:null,payments:[],wallet:null,profile:{},liveCounts:null};
  try{out.jobs=listMyJobPostings_(s).jobs||[];}catch(e){}
  try{out.unlocks=listMyUnlocks_(s).unlocks||[];}catch(e){}
  try{var la=listJobApplications_(s);out.applications=la.applications||[];out.freeResponses=la.freeResponses||null;}catch(e){}
  try{out.payments=readAll_('PortalPayments',PORTAL_PAYMENT_FIELDS).filter(function(x){return emailMatchesAccount_(s,x.clientEmail);});}catch(e){}
  try{out.wallet=myTokenWallet_(s);}catch(e){}
  try{out.profile=myClientProfile_(s).profile||{};}catch(e){}
  out.liveCounts=null; /* liveCounts alag idle call; bootstrap 29k scan se block nahi hoga */
  return out;
}

/* ================= AI Matching System (21 Dec 2026) =================
 * Rule-based matching engine (koi external AI provider/API key nahi hai,
 * isliye deterministic scoring hi asal engine hai — AI live ka jhootha
 * claim nahi). Score 0-100, har score ke saath matched + missing criteria
 * ka saaf explanation. Score suitability ki guarantee nahi hai.
 * Data wahi existing CRM: Candidates + JobPostings + ClientJobOpenings.
 * Match results naye additive tabs MatchResults / MatchNotifications me
 * persist hote hain, unique candidateId + jobKey par upsert (duplicate
 * match row kabhi nahi). Weights owner Script Properties se badal sakti
 * hai (MATCH_WEIGHTS_JSON). Private candidate data sirf authorized
 * recruiter (owner/hr, freelancer sirf apne added candidates) ko milta
 * hai; candidate ko sirf apni recommendations, koi dusra candidate ya
 * internal note kabhi nahi. */
var MATCH_RESULT_FIELDS = ['id','createdAt','updatedAt','jobKey','jobId','jobTitle','company',
  'candidateId','candidateEmail','candidateName','score','band','matchedJson','missingJson',
  'breakdownJson','mandatoryMissing','actionStatus','actionBy','actionAt','source',
  'lastComputedAt','firstSeenAt'];
var MATCH_NOTIFICATION_FIELDS = ['id','createdAt','type','jobKey','jobTitle','company',
  'candidateId','candidateName','score','message','readBy','status'];
var MATCH_DEFAULT_WEIGHTS = { skills: 28, qualification: 7, experience: 15, location: 13,
  salary: 10, role: 10, notice: 5, modeType: 6, communication: 6 };
var MATCH_ACTIONS = ['New','Saved','Shortlisted','Rejected','Contacted'];
function matchWeights_() {
  var w = {};
  Object.keys(MATCH_DEFAULT_WEIGHTS).forEach(function (k) { w[k] = MATCH_DEFAULT_WEIGHTS[k]; });
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('MATCH_WEIGHTS_JSON');
    if (raw) {
      var saved = JSON.parse(raw);
      Object.keys(w).forEach(function (k) {
        var v = Number(saved[k]);
        if (isFinite(v) && v >= 0 && v <= 100) w[k] = v;
      });
    }
  } catch (e) {}
  return w;
}
function matchSetWeights_(d) {
  var w = matchWeights_();
  Object.keys(w).forEach(function (k) {
    if (d && d[k] !== undefined) {
      var v = Number(d[k]);
      if (!isFinite(v) || v < 0 || v > 100) throw new Error('Weight must be 0-100: ' + k);
      w[k] = v;
    }
  });
  var total = Object.keys(w).reduce(function (a, k) { return a + w[k]; }, 0);
  if (total <= 0) throw new Error('Total weight cannot be zero.');
  PropertiesService.getScriptProperties().setProperty('MATCH_WEIGHTS_JSON', JSON.stringify(w));
  return { weights: w, total: total };
}
function matchNorm_(v) { return String(v == null ? '' : v).toLowerCase(); }
function matchTokens_(v) {
  var stop = { the:1, and:1, for:1, with:1, years:1, year:1, experience:1, india:1,
    looking:1, work:1, job:1, jobs:1, role:1, profile:1, required:1, good:1, strong:1 };
  var seen = {}, out = [];
  matchNorm_(v).split(/[^a-z0-9+#.]+/).forEach(function (t) {
    t = t.replace(/^\.+|\.+$/g, '');
    if ((t.length > 2 || ['hr','it','qa','ui','ux','ai','ml'].indexOf(t) >= 0) && !stop[t] && !seen[t]) {
      seen[t] = 1; out.push(t);
    }
  });
  return out;
}
function matchSkillList_(v) {
  var seen = {}, out = [];
  String(v == null ? '' : v).split(/[,;|\/\n]+/).forEach(function (s) {
    s = clean_(s, 60);
    var k = s.toLowerCase();
    if (s.length > 1 && !seen[k] && !/^not stated$/i.test(s)) { seen[k] = 1; out.push(s); }
  });
  return out.slice(0, 30);
}
function matchExpYears_(v) {
  var t = matchNorm_(v);
  if (!t || /not stated/.test(t)) return null;
  if (/fresher|no experience|0\s*year/.test(t)) return 0;
  var range = t.match(/(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)/);
  if (range) return { min: parseFloat(range[1]), max: parseFloat(range[2]) };
  var m = t.match(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)/) || t.match(/^(\d+(?:\.\d+)?)$/);
  if (m) return { min: parseFloat(m[1]), max: parseFloat(m[1]) + 3 };
  return null;
}
function matchCandExp_(v) {
  var t = matchNorm_(v);
  if (!t) return null;
  if (/fresher|no experience/.test(t)) return 0;
  var y = t.match(/(\d+(?:\.\d+)?)\s*(?:years?|yrs?)/);
  var mo = t.match(/(\d+)\s*(?:months?|mos?)/);
  if (y || mo) return (y ? parseFloat(y[1]) : 0) + (mo ? parseInt(mo[1], 10) / 12 : 0);
  var n = t.match(/^(\d+(?:\.\d+)?)$/);
  return n ? parseFloat(n[1]) : null;
}
/* Salary ko annual LPA me badlo; samajh na aaye to null (guess nahi). */
function matchSalaryLpa_(v) {
  var t = matchNorm_(v).replace(/,/g, '');
  if (!t || /not disclosed|not stated|negotiable/.test(t)) return null;
  var nums = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(function (n) { return n > 0; });
  if (!nums.length) return null;
  var lo = Math.min.apply(null, nums), hi = Math.max.apply(null, nums);
  if (/lpa|lakh|lac|per annum|annually|ctc/.test(t) && hi < 1000) return { min: lo, max: hi };
  if (/per month|monthly|\/month|pm\b/.test(t) || (hi >= 5000 && hi <= 500000))
    return { min: lo * 12 / 100000, max: hi * 12 / 100000 };
  if (hi >= 100000) return { min: lo / 100000, max: hi / 100000 };
  if (hi < 200) return { min: lo, max: hi }; // plain LPA number
  return null;
}
function matchNoticeDays_(v) {
  var t = matchNorm_(v);
  if (!t || /not stated/.test(t)) return null;
  if (/immediate|urgent|asap/.test(t)) return 0;
  var m = t.match(/(\d+)\s*(days?|weeks?|months?)/);
  if (m) return parseInt(m[1], 10) * (m[2].indexOf('week') === 0 ? 7 : m[2].indexOf('month') === 0 ? 30 : 1);
  return null;
}
function matchQualLevel_(v) {
  var t = matchNorm_(v);
  if (!t || /not stated/.test(t)) return null;
  if (/phd|doctorate/.test(t)) return 5;
  if (/mba|m\.?tech|m\.?sc|m\.?com|m\.?a\b|master|pgdm|post.?grad/.test(t)) return 4;
  if (/b\.?tech|b\.?e\b|b\.?sc|b\.?com|b\.?a\b|bba|bca|bachelor|graduate|degree/.test(t)) return 3;
  if (/diploma|iti|polytechnic/.test(t)) return 2;
  if (/12th|hsc|intermediate|senior secondary/.test(t)) return 1;
  if (/10th|ssc|matric/.test(t)) return 0;
  return null;
}
function matchCandProfile_(c) {
  var notes = String(c.notes || '');
  var skillText = clean_(c.skills, 600);
  if (!skillText) {
    var m = notes.match(/skills?\s*[:\-]\s*([^\n]+)/i);
    if (m) skillText = m[1];
  }
  return {
    id: clean_(c.id, 80), name: clean_(c.name, 100), email: normEmail_(c.email),
    phone: normPhone_(c.phone), location: clean_(c.location, 100),
    preferredLocation: clean_(c.preferredLocation, 160),
    profile: clean_(c.profile, 140), title: clean_(c.currentTitle, 120),
    industry: clean_(c.industry, 100), skills: matchSkillList_(skillText),
    qualification: clean_(c.qualification, 160),
    expYears: matchCandExp_(c.experience), experience: clean_(c.experience, 60),
    expected: matchSalaryLpa_(c.expectedSalary), expectedRaw: clean_(c.expectedSalary, 60),
    noticeDays: matchNoticeDays_(c.noticePeriod || c.availability),
    noticeRaw: clean_(c.noticePeriod || c.availability, 60),
    mode: clean_(c.preferredMode, 60), type: clean_(c.employmentType, 60),
    communication: clean_(c.communicationSkills, 200),
    status: clean_(c.status, 30), addedBy: String(c.addedBy || ''),
    resumeUploaded: !!clean_(c.resumeLink, 10), updatedAt: c.updatedAt || c.createdAt || ''
  };
}
function matchJobNorm_(j) {
  return {
    jobKey: j.jobKey, jobId: j.jobId, title: clean_(j.title, 160),
    company: clean_(j.company, 140), location: clean_(j.location, 140),
    mode: clean_(j.mode, 60), type: clean_(j.type, 60),
    skills: matchSkillList_(j.skills), qualification: clean_(j.qualification, 200),
    experience: clean_(j.experience, 80), expRange: matchExpYears_(j.experience),
    salary: matchSalaryLpa_(j.salary), salaryRaw: clean_(j.salary, 80),
    industry: clean_(j.industry, 120), category: clean_(j.category, 100),
    noticeDays: matchNoticeDays_(j.notice), noticeRaw: clean_(j.notice, 80),
    languages: clean_(j.languages, 160),
    description: clean_(j.description, 1500), status: clean_(j.status, 40),
    source: j.source || ''
  };
}
/* Core engine: candidate profile + normalized job -> score + explanation.
 * Mandatory = job skills, qualification, minimum experience.
 * Preferred = baaki criteria. Data missing ho to wo criterion score se
 * bahar rehta hai (max me nahi ginta), missing list me saaf likhta hai. */
function matchScore_(cand, job, weights) {
  var w = weights || matchWeights_();
  var got = 0, max = 0, matched = [], missing = [], mandatoryMissing = [], breakdown = {};
  function part(key, fraction, okText, missText, isMandatory) {
    if (fraction === null) {
      if (missText) { missing.push(missText); if (isMandatory) mandatoryMissing.push(missText); }
      breakdown[key] = null;
      return;
    }
    max += w[key];
    var pts = w[key] * Math.max(0, Math.min(1, fraction));
    got += pts;
    breakdown[key] = Math.round(pts * 10) / 10;
    if (fraction >= 0.6 && okText) matched.push(okText);
    else if (missText) { missing.push(missText); if (isMandatory) mandatoryMissing.push(missText); }
  }
  var candHay = matchNorm_([cand.skills.join(', '), cand.profile, cand.title, cand.industry].join(' '));
  if (job.skills.length) {
    var hit = job.skills.filter(function (s) {
      var toks = matchTokens_(s);
      return candHay.indexOf(s.toLowerCase()) >= 0 ||
        (toks.length && toks.every(function (t) { return candHay.indexOf(t) >= 0; }));
    });
    part('skills', hit.length / job.skills.length,
      hit.length ? 'Skills: ' + hit.slice(0, 6).join(', ') : '',
      'Missing skills: ' + job.skills.filter(function (s) { return hit.indexOf(s) < 0; }).slice(0, 6).join(', '), true);
  } else part('skills', null, '', 'Job skills not stated in listing', false);
  var jq = matchQualLevel_(job.qualification), cq = matchQualLevel_(cand.qualification);
  if (jq !== null && cq !== null)
    part('qualification', cq >= jq ? 1 : cq === jq - 1 ? 0.5 : 0,
      'Qualification: ' + cand.qualification,
      'Qualification below requirement (' + job.qualification + ')', true);
  else part('qualification', null, '', jq === null ? '' : 'Candidate qualification not in profile', jq !== null);
  if (job.expRange && cand.expYears !== null) {
    var er = job.expRange, cy = cand.expYears, f;
    if (cy >= er.min && cy <= er.max) f = 1;
    else if (cy < er.min) f = Math.max(0, 1 - (er.min - cy) / Math.max(1, er.min));
    else f = Math.max(0.4, 1 - (cy - er.max) / 10);
    part('experience', f, 'Experience fit: ' + (cand.experience || cy + ' years'),
      'Experience gap: job needs ' + job.experience + ', candidate has ' + (cand.experience || cy + ' years'), cy < er.min);
  } else part('experience', null, '', job.expRange ? 'Candidate experience not in profile' : '', !!job.expRange);
  var jobLoc = matchTokens_(job.location), candLoc = matchTokens_(cand.preferredLocation + ' ' + cand.location);
  var remoteJob = /remote|work from home|wfh/.test(matchNorm_(job.mode + ' ' + job.location));
  if (remoteJob) part('location', 1, 'Location: Remote opening', '', false);
  else if (jobLoc.length && candLoc.length) {
    var locHit = jobLoc.some(function (t) { return candLoc.indexOf(t) >= 0; });
    part('location', locHit ? 1 : 0, 'Location: ' + job.location,
      'Location differs: job in ' + job.location + ', candidate in ' + (cand.preferredLocation || cand.location), false);
  } else part('location', null, '', 'Location preference not in profile', false);
  if (job.salary && cand.expected) {
    var sf = cand.expected.min <= job.salary.max ? 1
      : Math.max(0, 1 - (cand.expected.min - job.salary.max) / Math.max(1, job.salary.max));
    part('salary', sf, 'Salary compatible: expected ' + cand.expectedRaw + ', offered ' + job.salaryRaw,
      'Salary gap: expected ' + cand.expectedRaw + ', offered ' + job.salaryRaw, false);
  } else part('salary', null, '', job.salary ? 'Expected salary not in profile' : 'Package not disclosed in listing', false);
  var roleToks = matchTokens_(job.title + ' ' + job.category + ' ' + job.industry);
  var candRole = matchTokens_(cand.profile + ' ' + cand.title + ' ' + cand.industry);
  if (roleToks.length && candRole.length) {
    var roleHit = roleToks.filter(function (t) { return candRole.indexOf(t) >= 0; });
    part('role', Math.min(1, roleHit.length / Math.min(3, roleToks.length)),
      roleHit.length ? 'Role/industry: ' + job.title : '',
      'Role differs: candidate profile is ' + (cand.profile || cand.title || 'not stated'), false);
  } else part('role', null, '', '', false);
  if (job.noticeDays !== null && cand.noticeDays !== null)
    part('notice', cand.noticeDays <= job.noticeDays ? 1 : Math.max(0, 1 - (cand.noticeDays - job.noticeDays) / 60),
      'Availability: ' + (cand.noticeRaw || cand.noticeDays + ' days'),
      'Notice period longer: candidate ' + cand.noticeRaw + ', job prefers ' + job.noticeRaw, false);
  else part('notice', null, '', job.noticeDays !== null ? 'Notice period not in profile' : '', false);
  var modeF = null, modeOk = '', modeMiss = '';
  if (job.mode && cand.mode) {
    modeF = matchNorm_(cand.mode).indexOf(matchNorm_(job.mode).split(' ')[0]) >= 0 || remoteJob ? 1 : 0;
    modeOk = 'Work mode: ' + job.mode; modeMiss = 'Work mode differs: job is ' + job.mode + ', candidate prefers ' + cand.mode;
  }
  if (job.type && cand.type) {
    var typeHit = matchNorm_(cand.type).indexOf(matchNorm_(job.type).split(' ')[0]) >= 0;
    modeF = modeF === null ? (typeHit ? 1 : 0) : (modeF + (typeHit ? 1 : 0)) / 2;
    if (typeHit && !modeOk) modeOk = 'Job type: ' + job.type;
    if (!typeHit) modeMiss = (modeMiss ? modeMiss + '; ' : '') + 'Job type differs: ' + job.type;
  }
  part('modeType', modeF, modeOk, modeMiss, false);
  var commHay = matchNorm_(cand.communication + ' ' + cand.skills.join(', '));
  var commNeed = /communication|english|hindi|language|speaking/.test(matchNorm_(job.languages + ' ' + job.description + ' ' + job.skills.join(',')));
  if (commNeed)
    part('communication', /communication|english|hindi|speaking|fluent/.test(commHay) ? 1 : 0.3,
      'Communication skills in profile', 'Communication skill not confirmed in profile', false);
  else part('communication', null, '', '', false);
  var totalWeight = Object.keys(w).reduce(function (a, k) { return a + (Number(w[k]) || 0); }, 0) || 100;
  var coverage = Math.round(max / totalWeight * 100); // kitne criteria par asal data tha
  if (!max) return { score: 0, band: 'Not enough data', matched: matched, missing: missing,
    mandatoryMissing: mandatoryMissing, breakdown: breakdown,
    coverage: 0, confidence: 'Low', confidenceNote: 'Profile/job data bahut kam hai — score reliable nahi hai.' };
  var score = Math.round(got / max * 100);
  if (mandatoryMissing.length && score > 59) score = 59; // mandatory gap = cap, saaf dikhega
  /* THIN-DATA CAP (Q10, 2026-12-21): missing criteria max se bahar the,
     isliye 1-2 criteria match par 100% ban jata tha. Ab coverage kam ho
     to score cap hoga — kam data par high % ka jhootha bharosa nahi. */
  var cap = coverage < 35 ? 59 : coverage < 60 ? 74 : coverage < 85 ? 89 : 100;
  if (score > cap) score = cap;
  var confidence = coverage >= 85 ? 'High' : coverage >= 60 ? 'Medium' : 'Low';
  var confidenceNote = confidence === 'High' ? ''
    : 'Limited data (' + coverage + '% criteria available) — profile complete hone par score badal sakta hai.';
  if (confidenceNote) missing.push(confidenceNote);
  var band = score >= 80 ? 'Excellent match' : score >= 65 ? 'Strong match'
    : score >= 50 ? 'Good match' : score >= 35 ? 'Partial match' : 'Low match';
  return { score: score, band: band, matched: matched, missing: missing,
    mandatoryMissing: mandatoryMissing, breakdown: breakdown,
    coverage: coverage, confidence: confidence, confidenceNote: confidenceNote };
}
function matchNextAction_(r) {
  if (r.mandatoryMissing.length) return 'Screen mandatory gap first: ' + r.mandatoryMissing[0];
  if (r.score >= 80) return 'Shortlist and call for interview';
  if (r.score >= 65) return 'Call and screen';
  if (r.score >= 50) return 'Review profile, then decide';
  return 'Keep as backup';
}
/* Vacancies: employer JobPostings (Open) + verified ClientJobOpenings live. */
function matchVacancies_(limit) {
  var out = [];
  readAll_('JobPostings', JOB_POSTING_FIELDS).forEach(function (j) {
    if (clean_(j.status, 30) !== 'Open') return;
    out.push(matchJobNorm_({ jobKey: 'posting:' + j.id, jobId: clean_(j.id, 40),
      title: j.title, company: j.company, location: j.location, mode: j.workMode,
      type: j.employmentType, skills: j.skills, qualification: j.qualification,
      experience: j.experience, salary: j.salary, industry: j.industry,
      category: j.department, notice: j.noticePreference, languages: j.languages,
      description: j.description, status: j.status, source: 'Employer posting' }));
  });
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ClientJobOpenings');
  if (sh) {
    var rows = sh.getDataRange().getValues();
    var head = rows[0].map(function (h) { return String(h).trim(); });
    var idx = {}; head.forEach(function (h, j) { idx[h] = j; });
    function pick(row, names) {
      for (var i = 0; i < names.length; i++)
        if (idx[names[i]] !== undefined && clean_(row[idx[names[i]]], 200)) return row[idx[names[i]]];
      return '';
    }
    for (var i = rows.length - 1; i >= 1 && out.length < (limit || 400); i--) {
      var row = rows[i], obj = {};
      head.forEach(function (h, j) { obj[h] = row[j]; });
      if (!jobOpeningIsLive_(obj)) continue;
      var pageId = clean_(pick(row, ['pageJobId']), 40);
      var displayId = clean_(pick(row, ['jobId']), 40) || pageId;
      if (!displayId) continue;
      out.push(matchJobNorm_({ jobKey: 'opening:' + (pageId || displayId), jobId: displayId,
        title: pick(row, ['title','role','profile','jobTitle']),
        company: pick(row, ['company','companyName']),
        location: pick(row, ['location','city']), mode: pick(row, ['mode','workMode']),
        type: pick(row, ['jobType','employmentType']), skills: pick(row, ['skills']),
        qualification: pick(row, ['education','qualification']),
        experience: pick(row, ['experience']), salary: pick(row, ['salary','package']),
        industry: pick(row, ['industry']), category: pick(row, ['category','department']),
        notice: pick(row, ['noticePeriod','notice']), languages: pick(row, ['languages']),
        description: pick(row, ['responsibilities','description','jd']),
        status: 'Live', source: clean_(pick(row, ['sourcePlatform','source']), 60) || 'Verified opening' }));
    }
  }
  return out;
}
function matchJobByKey_(jobKey) {
  var all = matchVacancies_(600);
  for (var i = 0; i < all.length; i++) if (all[i].jobKey === jobKey) return all[i];
  return null;
}
/* Candidate scan: 27k+ rows — raw rows par quick keyword prefilter,
 * phir top candidates ka pura score. Team visibility rule wahi:
 * freelancer sirf apne added candidates dekhega. */
function matchCandidatesForJob_(s, job, filters, limit) {
  var w = matchWeights_();
  var rows = sheet_('Candidates').getDataRange().getValues();
  var jobToks = matchTokens_(job.title + ' ' + job.skills.join(' ') + ' ' + job.category);
  var scored = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    var c = {};
    CANDIDATE_FIELDS.forEach(function (f, j) { c[f] = rows[i][j]; });
    if (s && s.role === 'freelancer' && !visibleRowsForTeam_(s, [c]).length) continue;
    if (/placed|rejected/i.test(clean_(c.status, 30))) continue;
    var hay = matchNorm_([c.profile, c.skills, c.notes, c.location].join(' ')).slice(0, 1200);
    var quick = jobToks.some(function (t) { return hay.indexOf(t) >= 0; });
    if (!quick && jobToks.length) continue;
    var prof = matchCandProfile_(c);
    if (filters) {
      if (filters.location && matchNorm_(prof.location + ' ' + prof.preferredLocation)
          .indexOf(matchNorm_(filters.location)) < 0) continue;
      if (filters.skill && matchNorm_(prof.skills.join(',') + ' ' + prof.profile)
          .indexOf(matchNorm_(filters.skill)) < 0) continue;
      if (filters.minExp !== '' && filters.minExp != null &&
          (prof.expYears === null || prof.expYears < Number(filters.minExp))) continue;
      if (filters.maxSalaryLpa !== '' && filters.maxSalaryLpa != null &&
          prof.expected && prof.expected.min > Number(filters.maxSalaryLpa)) continue;
      if (filters.availability === 'immediate' && prof.noticeDays !== 0) continue;
      if (filters.availability === '30' && (prof.noticeDays === null || prof.noticeDays > 30)) continue;
    }
    var r = matchScore_(prof, job, w);
    if (r.score < 25) continue;
    scored.push({ candidate: prof, result: r });
  }
  scored.sort(function (a, b) { return b.result.score - a.result.score; });
  return scored.slice(0, limit || 50);
}
function matchPersist_(job, scored, source) {
  var sh = sheet_('MatchResults');
  var rows = sh.getDataRange().getValues();
  var head = rows[0].map(function (h) { return String(h).trim(); });
  var keyIdx = head.indexOf('jobKey'), candIdx = head.indexOf('candidateId');
  var existing = {};
  for (var i = 1; i < rows.length; i++)
    existing[String(rows[i][keyIdx]) + '|' + String(rows[i][candIdx])] = i + 1;
  var now = new Date().toISOString(), newHigh = [];
  scored.forEach(function (x) {
    var key = job.jobKey + '|' + x.candidate.id;
    var rowNum = existing[key];
    var prevStatus = 'New', firstSeen = now, createdAt = now, id = Utilities.getUuid();
    if (rowNum) {
      var prev = {};
      MATCH_RESULT_FIELDS.forEach(function (f, j) { prev[f] = rows[rowNum - 1][head.indexOf(f)]; });
      prevStatus = clean_(prev.actionStatus, 30) || 'New';
      firstSeen = prev.firstSeenAt || now; createdAt = prev.createdAt || now; id = prev.id || id;
    } else if (x.result.score >= 70) newHigh.push(x);
    var obj = { id: id, createdAt: createdAt, updatedAt: now, jobKey: job.jobKey,
      jobId: job.jobId, jobTitle: job.title, company: job.company,
      candidateId: x.candidate.id, candidateEmail: x.candidate.email,
      candidateName: x.candidate.name, score: x.result.score, band: x.result.band,
      matchedJson: JSON.stringify(x.result.matched), missingJson: JSON.stringify(x.result.missing),
      breakdownJson: JSON.stringify(x.result.breakdown),
      mandatoryMissing: x.result.mandatoryMissing.join(' | '),
      actionStatus: prevStatus, actionBy: rowNum ? '' : '', actionAt: '',
      source: source || 'AI Matching', lastComputedAt: now, firstSeenAt: firstSeen };
    if (rowNum) {
      // actionBy/actionAt purana rakho — recalculate se recruiter action na mite
      obj.actionBy = rows[rowNum - 1][head.indexOf('actionBy')] || '';
      obj.actionAt = rows[rowNum - 1][head.indexOf('actionAt')] || '';
      sh.getRange(rowNum, 1, 1, MATCH_RESULT_FIELDS.length)
        .setValues([MATCH_RESULT_FIELDS.map(function (f) { return safeCell_(obj[f]); })]);
    } else appendRow_('MatchResults', MATCH_RESULT_FIELDS, obj);
  });
  return newHigh;
}
function matchNotify_(job, newHigh) {
  if (!newHigh.length) return;
  var now = new Date().toISOString();
  newHigh.slice(0, 20).forEach(function (x) {
    appendRow_('MatchNotifications', MATCH_NOTIFICATION_FIELDS, {
      id: Utilities.getUuid(), createdAt: now, type: 'new_match', jobKey: job.jobKey,
      jobTitle: job.title, company: job.company, candidateId: x.candidate.id,
      candidateName: x.candidate.name, score: x.result.score,
      message: x.candidate.name + ' is a ' + x.result.score + '% match for ' + job.title +
        ' at ' + job.company + '. ' + matchNextAction_(x.result) + '.',
      readBy: '', status: 'Unread' });
  });
  try {
    MailApp.sendEmail(NOTIFY_EMAIL,
      'AI Matching: ' + newHigh.length + ' strong match(es) for ' + job.title,
      newHigh.length + ' candidate(s) scored 70% or above for ' + job.title + ' at ' +
      job.company + ' (' + job.jobId + '). Open HWP AI HUB > AI Matching to review the ranked shortlist.' +
      '\n\nScore is a screening aid, not a suitability guarantee.');
  } catch (e) {}
}
function matchComputeForJob_(s, job, filters, source) {
  var scored = matchCandidatesForJob_(s, job, filters, 50);
  var newHigh = matchPersist_(job, scored, source);
  matchNotify_(job, newHigh);
  return scored;
}
function matchPublicCandidate_(x, job) {
  var c = x.candidate, r = x.result;
  return { candidateId: c.id, name: c.name, profile: c.profile || c.title,
    location: c.location, preferredLocation: c.preferredLocation,
    experience: c.experience, skills: c.skills, qualification: c.qualification,
    expectedSalary: c.expectedRaw, notice: c.noticeRaw, mode: c.mode,
    resumeUploaded: c.resumeUploaded, score: r.score, band: r.band,
    matched: r.matched, missing: r.missing, mandatoryMissing: r.mandatoryMissing,
    breakdown: r.breakdown, nextAction: matchNextAction_(r),
    coverage: r.coverage, confidence: r.confidence, confidenceNote: r.confidenceNote,
    jobKey: job.jobKey, jobId: job.jobId };
}
function matchDashboard_(s) {
  var vacancies = matchVacancies_(200);
  var results = readAll_('MatchResults', MATCH_RESULT_FIELDS);
  var today = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  var activity = { computedToday: 0, shortlisted: 0, saved: 0, contacted: 0, rejected: 0, strong: 0 };
  results.forEach(function (r) {
    if (String(r.lastComputedAt || '').slice(0, 10) === today) activity.computedToday++;
    if (Number(r.score) >= 70) activity.strong++;
    var st = clean_(r.actionStatus, 30);
    if (st === 'Shortlisted') activity.shortlisted++;
    else if (st === 'Saved') activity.saved++;
    else if (st === 'Contacted') activity.contacted++;
    else if (st === 'Rejected') activity.rejected++;
  });
  var notifications = readAll_('MatchNotifications', MATCH_NOTIFICATION_FIELDS)
    .slice(0, 30).map(function (n) {
      return { id: n.id, createdAt: n.createdAt, message: n.message, score: Number(n.score) || 0,
        jobTitle: n.jobTitle, company: n.company, status: n.status };
    });
  return { weights: matchWeights_(), activity: activity, notifications: notifications,
    vacancies: vacancies.map(function (j) {
      return { jobKey: j.jobKey, jobId: j.jobId, title: j.title, company: j.company,
        location: j.location, mode: j.mode, experience: j.experience,
        salary: j.salaryRaw, source: j.source };
    }),
    method: 'Rule-based scoring on skills, qualification, experience, location, salary, role, notice period, work mode and communication. Mandatory gaps cap the score at 59%. Score is a screening aid, not a suitability guarantee.' };
}
function matchForJobAction_(s, d) {
  var job = matchJobByKey_(clean_(d.jobKey, 120));
  if (!job) throw new Error('Vacancy not found or no longer live.');
  var filters = { location: clean_(d.location, 60), skill: clean_(d.skill, 60),
    minExp: d.minExp, maxSalaryLpa: d.maxSalaryLpa, availability: clean_(d.availability, 20) };
  var scored = matchComputeForJob_(s, job, filters, 'Recruiter dashboard');
  var saved = {};
  readAll_('MatchResults', MATCH_RESULT_FIELDS).forEach(function (r) {
    if (r.jobKey === job.jobKey) saved[r.candidateId] = clean_(r.actionStatus, 30) || 'New';
  });
  return { job: { jobKey: job.jobKey, jobId: job.jobId, title: job.title, company: job.company,
      location: job.location, mode: job.mode, experience: job.experience, salary: job.salaryRaw },
    matches: scored.map(function (x) {
      var o = matchPublicCandidate_(x, job);
      o.actionStatus = saved[x.candidate.id] || 'New';
      return o;
    }) };
}
function matchCandidateRow_(candidateId) {
  var rows = readAll_('Candidates', CANDIDATE_FIELDS)
    .filter(function (c) { return clean_(c.id, 80) === clean_(candidateId, 80); });
  return rows[0] || null;
}
function matchForCandidateAction_(s, d) {
  var c = matchCandidateRow_(d.candidateId);
  if (!c) throw new Error('Candidate not found.');
  if (s.role === 'freelancer' && !visibleRowsForTeam_(s, [c]).length)
    throw new Error('This candidate is not in your assigned list.');
  var prof = matchCandProfile_(c);
  var w = matchWeights_();
  var scored = matchVacancies_(400).map(function (job) {
    return { job: job, result: matchScore_(prof, job, w) };
  }).filter(function (x) { return x.result.score >= 25; })
    .sort(function (a, b) { return b.result.score - a.result.score; }).slice(0, 30);
  scored.forEach(function (x) {
    matchPersist_(x.job, [{ candidate: prof, result: x.result }], 'Candidate view');
  });
  return { candidate: { candidateId: prof.id, name: prof.name, profile: prof.profile,
      location: prof.location, experience: prof.experience, skills: prof.skills },
    jobs: scored.map(function (x) {
      return { jobKey: x.job.jobKey, jobId: x.job.jobId, title: x.job.title,
        company: x.job.company, location: x.job.location, mode: x.job.mode,
        experience: x.job.experience, salary: x.job.salaryRaw, score: x.result.score,
        band: x.result.band, matched: x.result.matched, missing: x.result.missing,
        mandatoryMissing: x.result.mandatoryMissing, nextAction: matchNextAction_(x.result) };
    }) };
}
function matchAction_(s, d) {
  var status = clean_(d.status, 30);
  if (MATCH_ACTIONS.indexOf(status) < 0) throw new Error('Invalid match action.');
  var jobKey = clean_(d.jobKey, 120), candidateId = clean_(d.candidateId, 80);
  var c = matchCandidateRow_(candidateId);
  if (!c) throw new Error('Candidate not found.');
  if (s.role === 'freelancer' && !visibleRowsForTeam_(s, [c]).length)
    throw new Error('This candidate is not in your assigned list.');
  var sh = sheet_('MatchResults'), rows = sh.getDataRange().getValues();
  var head = rows[0].map(function (h) { return String(h).trim(); });
  var now = new Date().toISOString(), found = false;
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][head.indexOf('jobKey')]) === jobKey &&
        String(rows[i][head.indexOf('candidateId')]) === candidateId) {
      sh.getRange(i + 1, head.indexOf('actionStatus') + 1).setValue(status);
      sh.getRange(i + 1, head.indexOf('actionBy') + 1).setValue(actorLabel_(s));
      sh.getRange(i + 1, head.indexOf('actionAt') + 1).setValue(now);
      sh.getRange(i + 1, head.indexOf('updatedAt') + 1).setValue(now);
      found = true; break;
    }
  }
  if (!found) throw new Error('Match not computed yet. Open the vacancy matches first.');
  logAudit_(s, 'matchAction', 'MatchResults', candidateId, status + ' for ' + jobKey);
  var out = { updated: true, status: status };
  if (status === 'Contacted') {
    out.contact = { name: clean_(c.name, 100), phone: normPhone_(c.phone),
      email: normEmail_(c.email),
      whatsapp: normPhone_(c.phone) ? 'https://wa.me/91' + normPhone_(c.phone) : '' };
  }
  return out;
}
function matchCandidateProfileAction_(s, d) {
  var c = matchCandidateRow_(d.candidateId);
  if (!c) throw new Error('Candidate not found.');
  if (s.role === 'freelancer' && !visibleRowsForTeam_(s, [c]).length)
    throw new Error('This candidate is not in your assigned list.');
  var p = matchCandProfile_(c);
  logAudit_(s, 'matchProfileView', 'Candidates', p.id, 'profile viewed from AI Matching');
  return { profile: { candidateId: p.id, name: p.name, phone: p.phone, email: p.email,
    location: p.location, preferredLocation: p.preferredLocation, profile: p.profile,
    title: p.title, industry: p.industry, skills: p.skills, qualification: p.qualification,
    experience: p.experience, expectedSalary: p.expectedRaw, notice: p.noticeRaw,
    mode: p.mode, type: p.type, communication: p.communication,
    resumeUploaded: p.resumeUploaded, status: p.status } };
}
function matchResumeAction_(s, d) {
  var c = matchCandidateRow_(d.candidateId);
  if (!c) throw new Error('Candidate not found.');
  if (s.role === 'freelancer' && !visibleRowsForTeam_(s, [c]).length)
    throw new Error('This candidate is not in your assigned list.');
  logAudit_(s, 'matchResumeView', 'Candidates', clean_(c.id, 80), 'resume viewed from AI Matching');
  return resumeDownload_(normEmail_(c.email));
}
/* Candidate apni recommendations: sirf apna profile, koi confidential
 * client detail / recruiter note / dusra candidate nahi. */
function matchMyJobs_(email, profileOverride) {
  var rows = readAll_('Candidates', CANDIDATE_FIELDS)
    .filter(function (c) { return normEmail_(c.email) === normEmail_(email); });
  // Recruiter side wali hi row: sabse recently updated CRM record.
  rows.sort(function (a, b) {
    return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
  });
  var base = rows[0] || { id: '', name: '', email: email, profile: '', location: '' };
  /* EK SCORE DONO TARAF (Q10, 2026-12-21): candidate-side aur recruiter-side
     ek hi matchScore_ + ek hi weights + ek hi saved CRM profile use karte
     hain. Frontend override saved CRM field ko overwrite NAHI karega —
     sirf khali field bharega, warna candidate ko alag % aur recruiter ko
     alag % dikhta tha. */
  if (profileOverride) {
    ['skills','qualification','preferredLocation','noticePeriod','preferredMode',
     'employmentType','industry','communicationSkills','currentTitle','experience',
     'expectedSalary','location','profile'].forEach(function (f) {
      if (!clean_(base[f], 300) && clean_(profileOverride[f], 300))
        base[f] = clean_(profileOverride[f], 300);
    });
  }
  var prof = matchCandProfile_(base);
  var w = matchWeights_();
  var scored = matchVacancies_(400).map(function (job) {
    return { job: job, result: matchScore_(prof, job, w) };
  }).filter(function (x) { return x.result.score >= 35; })
    .sort(function (a, b) { return b.result.score - a.result.score; }).slice(0, 12);
  if (prof.id) scored.forEach(function (x) {
    matchPersist_(x.job, [{ candidate: prof, result: x.result }], 'Candidate recommendations');
  });
  return { recommendations: scored.map(function (x) {
    return { jobKey: x.job.jobKey, jobId: x.job.jobId, title: x.job.title,
      company: x.job.company, location: x.job.location, mode: x.job.mode,
      experience: x.job.experience, salary: x.job.salaryRaw, score: x.result.score,
      band: x.result.band, matched: x.result.matched, missing: x.result.missing,
      coverage: x.result.coverage, confidence: x.result.confidence,
      confidenceNote: x.result.confidenceNote, nextAction: matchNextAction_(x.result) };
  }) };
}
/* Auto-recalculate hooks: nayi vacancy publish / profile update. */
function matchAutoForPosting_(jobId) {
  try {
    var job = matchJobByKey_('posting:' + jobId);
    if (job) matchComputeForJob_({ role: 'owner' }, job, null, 'Auto: vacancy published');
  } catch (e) {}
}
function matchAutoForCandidate_(email) {
  try { matchMyJobs_(email, null); } catch (e) {}
}

/* ---------------- HWP AI Assistant chat (23 Dec 2026) ----------------
 * ChatGPT-jaisa jawab, sirf PUBLIC job/career/company jaankari par.
 * Chain: Gemini free (Script Properties GEMINI_API_KEY) -> Groq free
 * (GROQ_API_KEY) -> scripted jawab. Key kabhi frontend/chat/log me nahi.
 * Har sawal-jawab CRM 'AssistantChats' tab me record hota hai, usi login
 * ke saath jis se user Assistant use kar raha hai (candidate/employer/
 * team/owner), bina login ke Guest. Personal data (phone/email/resume
 * link/janm-tithi) AI ko bhejne se pehle strip hota hai aur CRM record
 * me bhi stripped sawal hi save hota hai. Purana CRM data change nahi. */
var ASSISTANT_CHAT_FIELDS = ['id','createdAt','userRole','loginRole','userId','userName','userEmail','candidateId','question','answer','source','page'];
var ASSISTANT_SYSTEM_PROMPT_ = [
  'Tum HWP AI Assistant ho, HR World Prime (India) ke liye. User ki bhasha me jawab do: Hinglish sawal par Hinglish, English sawal par English. Jawab brief rakho, zyada se zyada 6-8 chhoti lines.',
  'Sirf PUBLIC jaankari do: jobs aur career guidance, resume/interview tips, HR World Prime ki public services aur process.',
  'Public process: Candidate All Jobs bina registration dekh sakta hai; apply ke liye free registration (naam, mobile, email, resume) chahiye; pehle 10 apply free hain, uske baad ke plan ki detail candidate login ke baad account me dikhti hai. Employer unlimited job post free kar sakta hai, pehle 5 candidate responses free milte hain, uske baad ki detail employer account me dikhti hai. Team Monday-Friday subah 9 se shaam 5 tak milti hai, kaam remote hai, across India serve karte hain. Sampark: WhatsApp 8700722831.',
  'Kabhi mat batao: kisi job ka package/salary, job ka source platform, company HR ka phone/email, kisi candidate/company ka personal data, CRM/internal jaankari, plan ki keemat. Aisa sawal aaye to bolo ye detail login ke baad account me dikhti hai ya team se WhatsApp par poochho.',
  'Jo jaankari pakki nahi hai wo bana kar mat bolo; saaf bolo ki ye confirm nahi hai aur team se WhatsApp 8700722831 par poochhne ko kaho. Naukri milne ya selection ki guarantee kabhi mat do.',
  'Astrology/numerology sirf belief-based general jaankari hai, scientific guarantee nahi, aur hiring/shortlisting/job matching me kabhi use nahi hoti — ye note hamesha jodo.',
  'User se personal details (phone, email, resume, janm-tithi) mat mango.'
].join('\n');

function assistantStripPersonal_(v) {
  return String(v == null ? '' : v)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[hidden]')
    .replace(/https?:\/\/\S+/gi, '[hidden]')
    .replace(/www\.\S+/gi, '[hidden]')
    .replace(/\b\d{1,2}[\/\-.]\d{1,2}[\/\-.](19|20)\d{2}\b/g, '[hidden]')
    .replace(/(?:\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}\b/g, '[hidden]')
    .replace(/(?:\d[\s\-]*){9,}\d/g, '[hidden]')
    .replace(/\s+/g, ' ').trim();
}
function assistantIdentity_(req) {
  var token = (req && typeof req.token === 'string' && req.token.length <= 200) ? req.token : '';
  var s = token ? sessionFor_(token) : null;
  if (s) {
    var roleMap = { candidate: 'candidate', client: 'employer', hr: 'team', freelancer: 'team', owner: 'owner', bookuser: 'guest' };
    return { userRole: roleMap[s.role] || 'guest', loginRole: s.role,
      userId: normEmail_(s.email), userName: clean_(s.name, 100),
      userEmail: normEmail_(s.email), company: clean_(s.company, 120) };
  }
  var a = jobApplySession_(req && req.applyToken);
  if (a) return { userRole: 'candidate', loginRole: 'candidate',
    userId: a.email, userName: a.name, userEmail: a.email, company: '' };
  return { userRole: 'guest', loginRole: 'guest', userId: 'Guest',
    userName: 'Guest', userEmail: '', company: '' };
}
function assistantCandidateId_(email) {
  if (!email) return '';
  try {
    var rows = sheet_('Candidates').getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (normEmail_(rows[i][3]) === email) return clean_(rows[i][0], 80);
    }
  } catch (e) {}
  return '';
}
function assistantDailyCapOk_(bucket, cap) {
  try {
    var props = PropertiesService.getScriptProperties();
    var today = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
    var key = 'ASSISTANT_' + bucket + '_COUNT';
    var raw = String(props.getProperty(key) || '');
    var parts = raw.split('|');
    var count = (parts[0] === today) ? (Number(parts[1]) || 0) : 0;
    if (count >= cap) return false;
    props.setProperty(key, today + '|' + (count + 1));
    return true;
  } catch (e) { return true; }
}
var ASSISTANT_GEMINI_DIAG_ = '';
/* Owner editor se ek baar Run kare to naye scopes (cloud-platform +
   generative-language) ka authorization prompt aata hai. Token/key
   value kabhi log nahi hoti, sirf status + Gemini HTTP code. */
function assistantAuthCheck() {
  var info = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL);
  var status = String(info.getAuthorizationStatus());
  var text = assistantGemini_('HR me career kaise banau, ek line me batao', []);
  Logger.log('authStatus=' + status + ' geminiDiag=' + ASSISTANT_GEMINI_DIAG_ +
    ' answered=' + !!text);
  return status;
}
function assistantGeminiCall_(headers, model, contents) {
  var res = UrlFetchApp.fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
    { method: 'post', contentType: 'application/json',
      headers: headers,
      payload: JSON.stringify({
        systemInstruction: { parts: [{ text: ASSISTANT_SYSTEM_PROMPT_ }] },
        contents: contents,
        generationConfig: { maxOutputTokens: 400, temperature: 0.4 } }),
      muteHttpExceptions: true });
  var code = res.getResponseCode();
  if (code !== 200) {
    /* Poora error message diag me (key/token kabhi nahi) taaki 403 ki
       asal wajah dikhe: scope missing, API disabled, ya quota project. */
    var err = {};
    try { err = JSON.parse(res.getContentText()).error || {}; } catch (e) {}
    var reason = '';
    try {
      var det = err.details || [];
      for (var i = 0; i < det.length; i++) {
        if (det[i] && det[i].reason) { reason = String(det[i].reason); break; }
      }
    } catch (e) {}
    ASSISTANT_GEMINI_DIAG_ = code + ':' + String(err.status || '') +
      (reason ? ':' + reason : '') + ' | model=' + model +
      ' | project=' + String(headers['x-goog-user-project'] || 'none') +
      ' | ' + String(err.message || '').slice(0, 300);
    return null;
  }
  var data = JSON.parse(res.getContentText());
  var parts = data && data.candidates && data.candidates[0] &&
    data.candidates[0].content && data.candidates[0].content.parts;
  var text = parts ? parts.map(function (p) { return p.text || ''; }).join('').trim() : '';
  if (text) ASSISTANT_GEMINI_DIAG_ = '200';
  return text || null;
}
function assistantGemini_(question, history) {
  /* Chain: pehle OAuth token (ScriptApp.getOAuthToken, executeAs owner)
     se Gemini — API key paste karne ki zaroorat nahi, manifest me
     cloud-platform + generative-language.retriever scope aur owner ki
     ek baar Allow authorization chahiye. Phir API key (agar kabhi
     Script Properties me set ho). Dono fail to scripted fallback. */
  var props = PropertiesService.getScriptProperties();
  if (!assistantDailyCapOk_('GEMINI', 450)) return null;
  var model = clean_(props.getProperty('GEMINI_MODEL'), 60) || 'gemini-3.5-flash-lite';
  var contents = history.map(function (h) {
    return { role: h.role === 'bot' ? 'model' : 'user', parts: [{ text: h.text }] };
  });
  contents.push({ role: 'user', parts: [{ text: question }] });
  try {
    var oauthHeaders = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
    var projectId = clean_(props.getProperty('GEMINI_PROJECT_ID'), 80);
    if (!projectId) {
      /* AI Studio Default Gemini Project (free tier, secret nahi).
         Property UI paste issue ki wajah se code se set karte hain. */
      projectId = 'gen-lang-client-0039913062';
      try { props.setProperty('GEMINI_PROJECT_ID', projectId); } catch (ignore) {}
    }
    oauthHeaders['x-goog-user-project'] = projectId;
    var oauthText = assistantGeminiCall_(oauthHeaders, model, contents);
    if (oauthText) return oauthText;
    /* Diag: token me kaun se scopes hain (scope naam secret nahi,
       token value kabhi record nahi hoti). */
    try {
      var ti = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo',
        { method: 'post', muteHttpExceptions: true,
          payload: { access_token: ScriptApp.getOAuthToken() } });
      var scopes = String((JSON.parse(ti.getContentText()) || {}).scope || '');
      ASSISTANT_GEMINI_DIAG_ += ' | scopes=' + scopes.replace(
        /https:\/\/www\.googleapis\.com\/auth\//g, '').slice(0, 300);
    } catch (e) {}
  } catch (e) { ASSISTANT_GEMINI_DIAG_ = 'oauth-error'; }
  var key = props.getProperty('GEMINI_API_KEY');
  if (!key) return null;
  return assistantGeminiCall_({ 'x-goog-api-key': key }, model, contents);
}
function assistantGroq_(question, history) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('GROQ_API_KEY');
  if (!key) return null;
  if (!assistantDailyCapOk_('GROQ', 90)) return null;
  var model = clean_(props.getProperty('GROQ_MODEL'), 60) || 'llama-3.1-8b-instant';
  var messages = [{ role: 'system', content: ASSISTANT_SYSTEM_PROMPT_ }];
  history.forEach(function (h) {
    messages.push({ role: h.role === 'bot' ? 'assistant' : 'user', content: h.text });
  });
  messages.push({ role: 'user', content: question });
  var res = UrlFetchApp.fetch('https://api.groq.com/openai/v1/chat/completions',
    { method: 'post', contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + key },
      payload: JSON.stringify({ model: model, messages: messages,
        max_tokens: 400, temperature: 0.4 }),
      muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  var data = JSON.parse(res.getContentText());
  var text = data && data.choices && data.choices[0] && data.choices[0].message
    ? String(data.choices[0].message.content || '').trim() : '';
  return text || null;
}
function assistantCleanAnswer_(text) {
  /* AI jawab me bhi personal contact leak na ho; public WhatsApp rehne do. */
  return String(text || '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[hidden]')
    .replace(/(?:\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}\b/g, function (m) {
      return m.replace(/\D/g, '').slice(-10) === '8700722831' ? m : '[hidden]';
    })
    .trim().slice(0, 2000);
}
function assistantScriptedAnswer_(question) {
  /* Key na ho / AI limit khatm ho to bhi basic public sawalon ka brief
     Hinglish jawab. Sirf public jaankari — price, package, source,
     HR contact ya private data kabhi nahi. */
  var q = ' ' + String(question || '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  function has() {
    for (var i = 0; i < arguments.length; i++) {
      if (q.indexOf(' ' + arguments[i] + ' ') >= 0) return true;
      if (arguments[i].length >= 4 && q.indexOf(' ' + arguments[i]) >= 0) return true;
    }
    return false;
  }
  function anyOf(list) {
    for (var i = 0; i < list.length; i++) if (has(list[i])) return true;
    return false;
  }
  var wantsJob = anyOf(['job chahiye', 'naukri chahiye', 'naukari chahiye',
    'kaam chahiye', 'mujhe job', 'i need a job', 'looking for a job',
    'job dhundh', 'job dhoondh', 'naukri dhundh']);
  var employerSide = anyOf(['hiring karni', 'hire karna', 'staff chahiye',
    'candidate chahiye', 'candidates chahiye', 'employee chahiye',
    'team chahiye', 'job post karna', 'job post karni', 'vacancy post',
    'post a job', 'post job', 'employer', 'company ke liye hiring',
    'recruitment service', 'hiring service', 'staffing']);

  if (anyOf(['salary negotiation', 'salary negotiate', 'salary kaise badhau',
      'salary badhane', 'increment kaise', 'hike kaise', 'ctc negotiate',
      'expected salary kya bolu', 'salary kitni bolu', 'negotiate salary'])) {
    return 'Salary negotiation brief me: pehle apni current salary, experience aur role ki market range samjho. Interview me ek saaf expected range bolo, wajah apni skills aur results se do, aur joining date ya growth jaise points par bhi baat karo. Sirf paise par zid mat karo — polite aur confident raho, final offer hamesha likhit me lo.';
  }
  if (employerSide && !wantsJob) {
    return 'Employer ke liye brief me: HR World Prime par job post karna free hai. Employer section me register karo, company aur job ki details bharo, post review ke baad live hoti hai aur candidate responses aapko milte hain. Hiring help ya process ki jaankari ke liye WhatsApp 8700722831 par baat karo.';
  }
  if (anyOf(['hr me career', 'hr career', 'career in hr', 'hr me job',
      'hr job kaise', 'human resource me career', 'hr banna', 'hr kaise banu',
      'recruiter banna', 'recruitment me career'])) {
    return 'HR me career brief me: graduation ke baad recruitment aur HR operations ki basics seekho — screening, interview coordination, Excel aur communication sabse zaroori skills hain. HR Intern ya Recruiter ki entry-level job se shuruaat karo, LinkedIn profile aur resume strong rakho, aur yaha All Jobs me HR openings par apply karo. Experience badhne par HR Executive aur phir HR Manager ki taraf badh sakte ho.';
  }
  if (anyOf(['resume', 'cv banau', 'cv kaise', 'biodata'])) {
    return 'Resume brief me: ek page ka saaf resume rakho — naam, contact, skills, experience aur education upar se neeche saaf headings me. Har job ke hisaab se skills match karo, kaam ke results numbers me likho jaha sach ho, aur spelling galti bilkul na ho. Candidate login ke baad ATS-friendly resume formats ki help bhi milti hai.';
  }
  if (anyOf(['interview'])) {
    return 'Interview brief me: company aur role ke baare me pehle padho, apna 30-second introduction tayyar rakho, aur apne kaam ke 2-3 sachche examples yaad rakho. Samay par pahuncho, saaf kapde pehno, jawab chhota aur saaf do. Aakhir me role, team aur growth par ek-do sawal zaroor poochho.';
  }
  if (anyOf(['fresher', 'freshers', 'bina experience', 'no experience',
      'first job', 'pehli job', 'experience nahi hai'])) {
    return 'Fresher ke liye brief me: apni qualification aur skills ke hisaab se entry-level openings dekho, resume me projects, internship aur skills saaf likho. Yaha All Jobs me experience filter se Fresher jobs chuno, register karke apply karo aur job alerts on rakho taaki nayi opening miss na ho.';
  }
  if (anyOf(['job alert', 'job alerts', 'alert kaise', 'notification kaise'])) {
    return 'Job alerts brief me: candidate registration ke baad apni profile, location aur job preference set karo, phir matching nayi jobs ke alerts milte rahenge. Alerts unlimited hain — profile complete rakhne se sahi jobs pehle dikhti hain.';
  }
  if (anyOf(['plan', 'plans', 'pro plan', 'membership', 'subscription',
      'paid plan', 'premium'])) {
    return 'Plans brief me: candidate account me plans ke features dikhte hain — unlimited apply, ATS resume formats, interview tips aur priority help jaise fayde plan ke hisaab se milte hain. Apne candidate login me jaakar apne liye sahi plan aur uski poori details dekho.';
  }
  if (anyOf(['apply kaise', 'apply karna', 'apply karu', 'how to apply',
      'registration kaise', 'register kaise', 'sign up kaise', 'signup',
      'account kaise banau', 'profile kaise banau'])) {
    return 'Apply brief me: All Jobs me apni pasand ki job kholo aur Apply dabao. Pehli baar naam, mobile number aur email se registration hoga, phir resume upload karke profile complete karo. Apply ke baad My Applications me apni application ka status dekh sakte ho.';
  }
  if (anyOf(['company kya karti', 'company kya hai', 'hr world prime kya',
      'aap kya karte', 'aap log kya', 'services kya', 'service kya',
      'what does your company do', 'about company', 'company ke baare',
      'company details', 'kya kaam karti', 'kya kaam karte'])) {
    return 'HR World Prime brief me: ye ek HR consultancy hai — companies ke liye recruitment aur hiring, aur candidates ke liye job opportunities. Delhi based hai aur remotely kaam karti hai, Delhi NCR ke saath across India hiring support milta hai. Candidate yaha jobs dekh kar apply kar sakta hai, company free job post kar sakti hai. Baat karne ke liye WhatsApp 8700722831.';
  }
  if (anyOf(['location kaha', 'office kaha', 'kaha hai company',
      'address kya', 'where are you located', 'contact kaise',
      'contact number', 'phone number', 'whatsapp number', 'baat kaise karu'])) {
    return 'Brief me: HR World Prime Delhi based hai aur remotely kaam karti hai, Delhi NCR ke saath across India support milta hai. Baat karne ke liye WhatsApp 8700722831 par message karo.';
  }
  if (wantsJob || anyOf(['job kaise mile', 'job kaise milegi',
      'naukri kaise mile', 'kaam kaise mile', 'career kaise banau',
      'career kaise banaye', 'career guidance', 'career me kya karu',
      'job search', 'vacancy', 'openings', 'hiring hai kya'])) {
    return 'Job ke liye brief me: pehle apni profile, skills aur location saaf rakho, phir All Jobs me role, location aur experience filter lagakar matching jobs dekho. Register karke resume ke saath apply karo, job alerts on rakho, aur interview ke liye apna introduction tayyar rakho. Sahi profile par apply karne se response ke chance badhte hain.';
  }
  if (anyOf(['career'])) {
    return 'Career brief me: apni qualification aur skills ke hisaab se ek direction chuno, us field ki basic skills seekho, resume aur LinkedIn profile strong banao, aur entry-level openings par lagatar apply karo. Yaha All Jobs me apne role ki openings dekho — chaho to apna role batao, main usi hisaab se guide karunga.';
  }
  if (anyOf(['job', 'naukri', 'naukari', 'hiring', 'recruitment'])) {
    return 'Brief me: yaha All Jobs me live openings role, location aur experience ke filter ke saath dekh sakte ho. Pasand ki job par Apply dabao, registration ke baad resume ke saath apply karo. Company ho to employer section se free job post bhi kar sakte ho.';
  }
  if (anyOf(['hello', 'hi', 'namaste', 'hey'])) {
    return 'Namaste! Main HWP Assistant hoon. Job, career ya company ke baare me kuch bhi poochho — brief me jawab dunga.';
  }
  if (anyOf(['thank', 'dhanyavaad', 'shukriya'])) {
    return 'Dhanyavaad! Job ya career par aur koi sawal ho to poochho, brief me jawab dunga.';
  }
  return null;
}
function assistantChat_(req) {
  var data = (req && req.data) || {};
  var rawQuestion = clean_(data.question, 1000);
  if (!rawQuestion) throw new Error('Sawal likho, phir bhejo.');
  var identity = assistantIdentity_(req);
  CURRENT_ROLE_ = identity.loginRole === 'guest' ? '' : identity.loginRole;
  var guestId = clean_(data.guestId, 60).replace(/[^A-Za-z0-9\-]/g, '');
  var rateKey = identity.userEmail || ('guest:' + (guestId || 'anon'));
  if (!cacheRateLimit_('assistant_chat', rateKey, 40, 3600) ||
      !cacheRateLimit_('assistant_chat_global', 'global', 600, 3600)) {
    throw new Error('Bahut zyada sawal ho gaye. Thodi der baad phir poochho, ya WhatsApp 8700722831 par baat karo.');
  }
  var question = assistantStripPersonal_(rawQuestion).slice(0, 1000);
  var history = [];
  if (Array.isArray(data.history)) {
    history = data.history.slice(-6).map(function (h) {
      return { role: h && h.role === 'bot' ? 'bot' : 'user',
        text: assistantStripPersonal_(clean_(h && h.text, 600)).slice(0, 600) };
    }).filter(function (h) { return h.text; });
  }
  var scriptedAnswer = String(data.scriptedAnswer == null ? '' : data.scriptedAnswer).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 2000);
  var topic = clean_(data.topic, 40);
  /* Astrology/numerology aur team/navigation topics par scripted jawab hi
     sahi hai (janm-tithi AI ko bhejni hi nahi, tab kholna frontend ka kaam). */
  var scriptedOnly = ['astrology','numerology','team','chip'].indexOf(topic) >= 0 ||
    identity.userRole === 'team' || identity.userRole === 'owner';
  var answer = null, source = 'Scripted';
  if (!scriptedOnly) {
    try { answer = assistantGemini_(question, history); if (answer) source = 'Gemini'; } catch (e) { answer = null; }
    if (!answer) {
      try { answer = assistantGroq_(question, history); if (answer) source = 'Groq'; } catch (e) { answer = null; }
    }
  }
  if (answer) answer = assistantCleanAnswer_(answer);
  if (!answer) {
    /* AI key na ho to backend scripted fallback basic public sawalon ka
       jawab deta hai; astrology/team topics par frontend scripted hi rahe. */
    answer = (!scriptedOnly ? assistantScriptedAnswer_(question) : null) ||
      scriptedAnswer ||
      'Ye samajh nahi aaya, maaf karo. Job, career ya company ke baare me sawal thoda saaf likho — jaise "HR me career kaise banau" ya "company kya karti hai" — ya WhatsApp par hamari team se baat karo — 8700722831.';
    source = 'Scripted';
  }
  var record = {
    id: Utilities.getUuid(),
    createdAt: new Date().toISOString(),
    userRole: identity.userRole,
    loginRole: identity.loginRole,
    userId: identity.userId,
    userName: identity.userName || (identity.company || 'Guest'),
    userEmail: identity.userEmail,
    candidateId: identity.userRole === 'candidate' ? assistantCandidateId_(identity.userEmail) : '',
    question: question,
    answer: answer,
    source: source,
    page: clean_(data.page, 60)
  };
  appendRow_('AssistantChats', ASSISTANT_CHAT_FIELDS, record);
  return { answer: answer, source: source, userRole: identity.userRole,
    recorded: true, chatId: record.id,
    geminiDiag: ASSISTANT_GEMINI_DIAG_ || '' };
}
