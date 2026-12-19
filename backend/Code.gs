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
 * - Sessions: random tokens, stored server-side, expire in 12 hours.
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
var SESSION_EXPIRY_MS = 12 * 60 * 60 * 1000;
var MAX_OTP_ATTEMPTS = 5;
var MAX_OTP_REQUESTS = 3;          // per email per 15 minutes
var OTP_WINDOW_MS = 15 * 60 * 1000;

var CANDIDATE_FIELDS = ['id','createdAt','name','phone','email','location','profile',
  'experience','currentSalary','expectedSalary','resumeLink','notes','status','updatedAt','source',
  'placedCompany','joiningDate','placedSalary','serviceTillDate','addedAt','addedBy','invoiceNo']; // invoiceNo additive: number only, never full invoice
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
var JOB_POSTING_FIELDS = ['id','createdAt','clientEmail','company','title','department','description','skills','qualification','experience','salary','employmentType','workMode','location','vacancies','workingDays','benefits','joiningTimeline','deadline','screeningQuestions','status','updatedAt','industry','responsibilities','incentives','languages','noticePreference','interviewProcess','documents','state'];
var APPLICATION_FIELDS = ['id','createdAt','jobId','jobTitle','company','candidateEmail','candidateName','status','updatedAt','interviewDate','interviewer','joiningDate','source','feedback'];
var UNLOCK_FIELDS = ['id','createdAt','clientEmail','candidateId','status','paymentRef','amount','unlockedAt','updatedAt','tokensUsed'];
var PORTAL_PAYMENT_FIELDS = ['id','createdAt','clientEmail','candidateId','product','amount','status','gateway','gatewayRef','updatedAt','tokens','utr','proofNote',
  'invoiceNo','invoiceDate','clientId','company','confirmationStatus','confirmationSentAt','whatsappLink']; // additive payment-confirmation invoice fields
var UPI_ID = '8700722831@nyes';
var UPI_PAYEE_NAME = 'HR World Prime';
function upiLink_(amount, note) { return 'upi://pay?pa=' + UPI_ID + '&pn=' + encodeURIComponent(UPI_PAYEE_NAME) + '&am=' + Number(amount).toFixed(2) + '&cu=INR&tn=' + encodeURIComponent(note || 'HR World Prime token plan'); }
/* Token wallet (additive): plans approved 2026-12-18. 1 resume unlock = 100 tokens.
   Login par 1 token free; 48 hours baad next login par phir 1 free (client only). */
var TOKEN_PLANS = [{amount:299,tokens:30,credits:30,jobPosts:2,unlockCredits:10,name:'Starter Hiring Plan',benefits:'2 Job Posts + 30 Credits + 10 Candidate Resume & Number Unlocks'},{amount:499,tokens:129,credits:129,jobPosts:0,unlockCredits:0},{amount:999,tokens:299,credits:299,jobPosts:0,unlockCredits:0},{amount:1999,tokens:699,credits:699,jobPosts:0,unlockCredits:0}];
var TOKEN_UNLOCK_COST = 100;
var TOKEN_LOGIN_FREE = 1;
var TOKEN_FREE_INTERVAL_MS = 48*60*60*1000;
var TOKEN_LEDGER_FIELDS = ['id','createdAt','clientEmail','type','tokens','balanceAfter','reference','note','jobPostCredits','unlockCredits']; // additive plan-benefit credits
/* HWP internal wallet (owner-only, additive tab): petty cash + client payment credits.
   Reserve note: keep up to Rs 1,000 reserve in wallet when client payments start. */
var INTERNAL_WALLET_FIELDS = ['id','createdAt','date','type','category','amount','balanceAfter','party','reference','note','addedBy'];
var INTERNAL_WALLET_RESERVE = 1000;
/* Book sale (additive): The Real Side of HR, Rs399, India + worldwide.
   Download is NEVER public: buyer pays UPI 8700722831@nyes, submits UTR,
   owner verifies, only then a private download token is emailed.
   The actual file link lives ONLY in Script Properties
   (BOOK_DOWNLOAD_URL_PDF / BOOK_DOWNLOAD_URL_EPUB, private Drive links
   set by owner) - never in GitHub code or the public page. */
var BOOK_TITLE = 'The Real Side of HR - My HR Journey';
var BOOK_PRICE = 399;
var BOOK_ORDER_FIELDS = ['id','createdAt','name','email','phone','country','format','amount','status','utr','proofNote','downloadToken','tokenExpiresAt','verifiedAt','updatedAt','confirmationStatus'];
var PAYROLL_FIELDS = ['id','createdAt','month','empCode','employeeName','email','monthlySalary','workingDays','presentDays','leaveDays','allowances','pf','esi','tds','otherDeduction','netSalary','status','paidDate','notes','addedBy'];
var JOB_ALERT_FIELDS = ['id','createdAt','name','email','phone','role','city','status','source'];
var APPLICATION_STATUSES = ['Applied','Under Review','Shortlisted','Interview Scheduled','Selected','Offer Released','Hired','Joined','Rejected','Withdrawn'];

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
  ensureSheet_(ss, 'Unlocks', UNLOCK_FIELDS);
  ensureSheet_(ss, 'PortalPayments', PORTAL_PAYMENT_FIELDS);
  ensureSheet_(ss, 'TokenLedger', TOKEN_LEDGER_FIELDS);
  ensureSheet_(ss, 'TeamTasks', TEAM_TASK_FIELDS); // individual task/checklist/progress
  ensureSheet_(ss, 'InternalWallet', INTERNAL_WALLET_FIELDS); // owner-only petty cash / internal wallet
  ensureSheet_(ss, 'BookOrders', BOOK_ORDER_FIELDS);
  ensureSheet_(ss, 'JobAlerts', JOB_ALERT_FIELDS);
  ensureSheet_(ss, 'Payroll', PAYROLL_FIELDS); // owner-only payroll // candidate job-alert subscriptions // book sale orders Rs399, owner-verified download
  ensureSheet_(ss, 'Otps', ['email','otpHash','expiresAt','attempts','requestedAt']);
  ensureSheet_(ss, 'Sessions', ['token','email','role','expiresAt','createdAt']);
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
function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var map = { Candidates: CANDIDATE_FIELDS, Clients: CLIENT_FIELDS,
    Users: USER_FIELDS, Accounts: ACCOUNT_FIELDS, Institutes: INSTITUTE_FIELDS, Jobs: JOB_FIELDS, Activity: ACTIVITY_FIELDS, Attendance: ATTENDANCE_FIELDS, Incentives: INCENTIVE_FIELDS, JobPostings: JOB_POSTING_FIELDS, Applications: APPLICATION_FIELDS, Unlocks: UNLOCK_FIELDS, PortalPayments: PORTAL_PAYMENT_FIELDS, TokenLedger: TOKEN_LEDGER_FIELDS, TeamTasks: TEAM_TASK_FIELDS, InternalWallet: INTERNAL_WALLET_FIELDS, BookOrders: BOOK_ORDER_FIELDS, JobAlerts: JOB_ALERT_FIELDS, Payroll: PAYROLL_FIELDS,
    Otps: ['email','otpHash','expiresAt','attempts','requestedAt'],
    Sessions: ['token','email','role','expiresAt','createdAt'] };
  return ensureSheet_(ss, name, map[name]);
}

/* ---------------- HTTP entry points ---------------- */
function doGet() {
  return json_({ ok: true, service: 'HR World Prime AI Hub backend', status: 'running' });
}
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = String(req.action || '');
    switch (action) {
      case 'submitCandidate': return json_(submitCandidate_(req.data || {}));       // public
      case 'jobAlertSubscribe': return json_(jobAlertSubscribe_(req.data || {})); // public job alert
      case 'listJobs':        return json_(listJobs_());                            // public job profiles
      case 'submitCompanyRegistration': return json_(submitCompanyRegistration_(req.data || {})); // public registration
      case 'submitClientLead': return json_(submitCompanyRegistration_(req.data || {}));     // legacy alias
      case 'requestOtp':      return json_(requestOtp_(req.identifier || req.phone || req.email));
      case 'verifyOtp':       return json_(verifyOtp_(req.identifier || req.phone || req.email, req.otp));
      case 'logout':          return json_(logout_(req.token));
      case 'me':              return json_(withAuth_(req, ['owner','hr','freelancer','client','candidate'], function (s) {
                                return { email: s.email, role: s.role, name: s.name || '', empCode: s.empCode || '', phone: phoneForEmail_(s.email) }; }));
      case 'dashboard':       return json_(withAuth_(req, ['owner','hr','freelancer'], dashboard_));
      case 'listCandidates':  return json_(withAuth_(req, ['owner','hr','freelancer'], function () {
                                return { candidates: readAll_('Candidates', CANDIDATE_FIELDS) }; }));
      // Team (HR + Freelancer) sirf NAYA candidate add kar sakti hai — edit owner-only.
      case 'saveCandidate':   return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                if (s.role !== 'owner' && req.data && req.data.id)
                                  throw new Error('Team sirf naya candidate add kar sakti hai. Edit sirf owner kar sakti hai.');
                                var candData = req.data || {}; if (s.role !== 'owner') candData.invoiceNo = ''; // invoice number owner-set only
                                var savedCand = saveRow_('Candidates', CANDIDATE_FIELDS, candData, CANDIDATE_STATUSES, actorLabel_(s));
                                if (s.role !== 'owner' && !(req.data && req.data.id))
                                  logActivity_(s, 'candidate_add', savedCand.name + ' (' + savedCand.profile + ') — ' + savedCand.phone);
                                return { candidate: savedCand }; }));
      case 'deleteCandidate': return json_(withAuth_(req, ['owner'], function () {
                                deleteRow_('Candidates', req.id); return { deleted: true }; }));
      // Clients: OWNER ONLY — enforced here, not just hidden in the UI.
      case 'listClients':     return json_(withAuth_(req, ['owner'], function () {
                                return { clients: readAll_('Clients', CLIENT_FIELDS) }; }));
      case 'saveClient':      return json_(withAuth_(req, ['owner'], function (s) {
                                return { client: saveRow_('Clients', CLIENT_FIELDS, req.data || {}, CLIENT_STATUSES, actorLabel_(s)) }; }));
      case 'deleteClient':    return json_(withAuth_(req, ['owner'], function () {
                                deleteRow_('Clients', req.id); return { deleted: true }; }));
      // Campus Placement Institutes: owner sab; internal HR team sirf list + naya ADD
      // (edit/delete/download nahi); Freelancer ko bilkul blocked — enforced here.
      case 'listInstitutes':  return json_(withAuth_(req, ['owner','hr'], function () {
                                return { institutes: readAll_('Institutes', INSTITUTE_FIELDS) }; }));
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
      case 'deleteInstitute': return json_(withAuth_(req, ['owner'], function () {
                                deleteRow_('Institutes', req.id); return { deleted: true }; }));
      // Accounts (P&L / payments / expenses): OWNER ONLY — enforced here.
      case 'listAccounts':    return json_(withAuth_(req, ['owner'], function () {
                                return { accounts: readAll_('Accounts', ACCOUNT_FIELDS) }; }));
      case 'addAccount':      return json_(withAuth_(req, ['owner'], function () {
                                return { account: saveAccount_(req.data || {}) }; }));
      case 'updateAccount':   return json_(withAuth_(req, ['owner'], function () {
                                return { account: saveAccount_(req.data || {}) }; }));
      case 'deleteAccount':   return json_(withAuth_(req, ['owner'], function () {
                                deleteRow_('Accounts', req.id); return { deleted: true }; }));
      case 'accountsSummary': return json_(withAuth_(req, ['owner'], function () {
                                return accountsSummary_(); }));
      case 'listUsers':       return json_(withAuth_(req, ['owner'], function () {
                                return { users: readAll_('Users', USER_FIELDS) }; }));
      case 'addUser':         return json_(withAuth_(req, ['owner'], function () { return addUser_(req.data || {}); }));
      case 'removeUser':      return json_(withAuth_(req, ['owner'], function () {
                                deleteUser_(req.email); return { removed: true }; }));
      case 'setEmpCode':      return json_(withAuth_(req, ['owner'], function () {
                                return setEmpCode_(req.email, req.empCode); }));
      case 'setJoiningDate':  return json_(withAuth_(req, ['owner'], function () {
                                return setJoiningDate_(req.email, req.joiningDate); }));
      // Emp Active/Left + FNF: sirf owner. Left par Emp Code inactive (login band),
      // data delete nahi hota, code dobara kisi aur ko assign nahi hota.
      case 'setEmpStatus':    return json_(withAuth_(req, ['owner'], function () {
                                return setEmpStatus_(req.email, req.empStatus, req.leaveDate); }));
      case 'markFnfPaid':     return json_(withAuth_(req, ['owner'], function (s) {
                                return markFnfPaid_(s, req.email); }));
      // Team dashboard Emp Code wise: team ko sirf apna, owner ko sabka.
      case 'teamDashboard':   return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                return teamDashboard_(s); }));
      // Team tasks: owner assign/delete sabke; team sirf apna task/progress/checklist.
      case 'saveTeamTask':    return json_(withAuth_(req, ['owner'], function (s) {
                                return { task: saveTeamTask_(s, req.data || {}) }; }));
      case 'updateTeamTask':  return json_(withAuth_(req, ['owner','hr','freelancer'], function (s) {
                                return { task: updateTeamTask_(s, req.data || {}) }; }));
      case 'deleteTeamTask':  return json_(withAuth_(req, ['owner'], function () {
                                deleteRow_('TeamTasks', req.id); return { deleted: true }; }));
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
      case 'deleteIncentive': return json_(withAuth_(req, ['owner'], function () {
                                deleteRow_('Incentives', req.id); return { deleted: true }; }));
      case 'listJobPostings': return json_(listJobPostings_());
      case 'postJob': return json_(withAuth_(req, ['client','owner','hr','freelancer'], function (s) { return postJob_(s, req.data || {}); }));
      case 'listMyJobPostings': return json_(withAuth_(req, ['client','owner','hr','freelancer'], function (s) { return { jobs: readAll_('JobPostings', JOB_POSTING_FIELDS).filter(function(j){return normEmail_(j.clientEmail)===normEmail_(s.email);}) }; }));
      case 'updateJobPostingStatus': return json_(withAuth_(req, ['client','owner','hr','freelancer'], function (s) { return updateJobPostingStatus_(s, req.id, req.status); }));
      case 'applyJob': return json_(withAuth_(req, ['candidate'], function (s) { return applyJob_(s, req.jobId); }));
      case 'listMyApplications': return json_(withAuth_(req, ['candidate'], function (s) { return { applications: readAll_('Applications', APPLICATION_FIELDS).filter(function(a){return normEmail_(a.candidateEmail)===normEmail_(s.email);}) }; }));
      case 'myCandidateProfile': return json_(withAuth_(req, ['candidate'], function (s) { return { profile: myCandidateProfile_(s) }; }));
      case 'updateMyCandidateProfile': return json_(withAuth_(req, ['candidate'], function (s) { return { profile: updateMyCandidateProfile_(s, req.data || {}) }; }));
      case 'uploadResume': return json_(withAuth_(req, ['candidate'], function (s) { return uploadResume_(s, req.data || {}); }));
      case 'withdrawApplication': return json_(withAuth_(req, ['candidate'], function (s) { return withdrawApplication_(s, req.id); }));
      case 'listJobApplications': return json_(withAuth_(req, ['client'], function (s) { return listJobApplications_(s); }));
      case 'searchCandidatePreviews': return json_(withAuth_(req, ['client'], function (s) { return searchCandidatePreviews_(req.data || {}); }));
      case 'requestUnlock': return json_(withAuth_(req, ['client'], function (s) { return requestUnlock_(s, req.candidateId); }));
      case 'listMyUnlocks': return json_(withAuth_(req, ['client'], function (s) { return listMyUnlocks_(s); }));
      case 'verifyUnlock': return json_(withAuth_(req, ['owner'], function (s) { return verifyUnlock_(req.id, req.paymentRef); }));
      case 'myTokenWallet': return json_(withAuth_(req, ['client'], function (s) { return myTokenWallet_(s); }));
      case 'requestTokenPlan': return json_(withAuth_(req, ['client'], function (s) { return requestTokenPlan_(s, req.amount); }));
      case 'submitTokenPaymentProof': return json_(withAuth_(req, ['client'], function (s) { return submitTokenPaymentProof_(s, req.id, req.utr); }));
      case 'verifyTokenPayment': return json_(withAuth_(req, ['owner'], function (s) { return verifyTokenPayment_(req.id, req.paymentRef); }));
      case 'requestBookOrder': return json_(requestBookOrder_(req.data || {}));       // public book order Rs399
      case 'submitBookPaymentProof': return json_(submitBookPaymentProof_(req.id, req.email, req.utr)); // public, order+email must match
      case 'bookDownload': return json_(bookDownload_(req.id, req.email, req.token)); // verified order + private token only
      case 'verifyBookPayment': return json_(withAuth_(req, ['owner'], function (s) { return verifyBookPayment_(req.id, req.paymentRef); }));
      case 'listMyPayments': return json_(withAuth_(req, ['client'], function (s) { return { payments: readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).filter(function(x){return normEmail_(x.clientEmail)===normEmail_(s.email);}) }; }));
      case 'updateMyClientProfile': return json_(withAuth_(req, ['client'], function (s) { return updateMyClientProfile_(s, req.data || {}); }));
      case 'myClientProfile': return json_(withAuth_(req, ['client'], function (s) { return myClientProfile_(s); }));
      case 'updateApplicationStatus': return json_(withAuth_(req, ['client'], function (s) { return updateApplicationStatus_(s, req.data || {}); }));
      case 'portalAdmin': return json_(withAuth_(req, ['owner'], function () { return portalAdmin_(); }));
      case 'listPayroll': return json_(withAuth_(req, ['owner'], function () { return { payroll: readAll_('Payroll', PAYROLL_FIELDS) }; }));
      case 'savePayroll': return json_(withAuth_(req, ['owner'], function (s) { return savePayroll_(s, req.data || {}); }));
      case 'deletePayroll': return json_(withAuth_(req, ['owner'], function () { deleteRow_('Payroll', req.id); return { ok: true }; }));
      case 'internalWallet': return json_(withAuth_(req, ['owner'], function () { return internalWallet_(); }));
      case 'addInternalWalletEntry': return json_(withAuth_(req, ['owner'], function (s) { return addInternalWalletEntry_(s, req.data || {}); }));
      default: return json_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}
function json_(obj) {
  if (obj && obj.ok === undefined) obj.ok = true;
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
  return (role === 'hr' || role === 'freelancer' || role === 'client' || role === 'candidate') ? role : null; // fail closed on unknown roles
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
function requestOtp_(identifier) {
  var identity = resolveIdentity_(identifier);
  // Same response either way, so outsiders cannot probe who is registered.
  if (!identity) return { sent: true };
  var email = identity.email;
  var sh = sheet_('Otps');
  var now = Date.now();
  var rows = sh.getDataRange().getValues();
  var recent = 0;
  for (var i = 1; i < rows.length; i++) {
    if (normEmail_(rows[i][0]) === email && now - Number(rows[i][4]) < OTP_WINDOW_MS) recent++;
  }
  if (recent >= MAX_OTP_REQUESTS) throw new Error('Too many OTP requests. Try again after 15 minutes.');
  var otp = String(Math.floor(100000 + Math.random() * 900000));
  sh.appendRow([email, hash_(email + ':' + otp), now + OTP_EXPIRY_MS, 0, now]);
  MailApp.sendEmail(email, 'HR World Prime AI Hub — your login OTP',
    'Your one-time login code is: ' + otp + '\n\nIt expires in 10 minutes and can be used once.\n' +
    'If you did not request this, ignore this email.\n\nHR World Prime\nWhatsApp: 8700722831');
  return { sent: true };
}
function verifyOtp_(identifier, otp) {
  otp = String(otp || '').trim();
  var identity = resolveIdentity_(identifier);
  if (!identity) throw new Error('Login failed. Check your number and request a new OTP.');
  var email = identity.email, role = identity.role;
  var sh = sheet_('Otps');
  var rows = sh.getDataRange().getValues();
  var now = Date.now();
  for (var i = rows.length - 1; i >= 1; i--) {           // newest first
    if (normEmail_(rows[i][0]) !== email) continue;
    if (now > Number(rows[i][2])) { sh.deleteRow(i + 1); throw new Error('OTP expired. Request a new one.'); }
    if (Number(rows[i][3]) >= MAX_OTP_ATTEMPTS) { sh.deleteRow(i + 1); throw new Error('Too many wrong attempts. Request a new OTP.'); }
    if (rows[i][1] === hash_(email + ':' + otp)) {
      sh.deleteRow(i + 1);                                 // single-use
      var token = Utilities.getUuid() + Utilities.getUuid();
      sheet_('Sessions').appendRow([token, email, role, now + SESSION_EXPIRY_MS, now]);
      cleanupSessions_();
      var tokenGrant = (role === 'client') ? grantLoginToken_(email) : null;
      if (role === 'hr' || role === 'freelancer')
        logActivity_({ email: email, role: role, name: identity.name || '', empCode: identity.empCode || '' }, 'login',
          'Login — ' + (identity.name || email) + ' (' + (role === 'freelancer' ? 'Freelancer' : 'HR') + ')');
      return { token: token, email: email, role: role, name: identity.name || '', empCode: identity.empCode || '', phone: identity.phone, tokenGrant: tokenGrant };
    }
    sh.getRange(i + 1, 4).setValue(Number(rows[i][3]) + 1);
    throw new Error('Wrong OTP. Please check and try again.');
  }
  throw new Error('No OTP found. Request a new one.');
}
function sessionFor_(token) {
  if (!token) return null;
  var rows = sheet_('Sessions').getDataRange().getValues();
  var now = Date.now();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === token) {
      if (now > Number(rows[i][3])) return null;           // expired
      var identity = identityForEmail_(rows[i][1]);
      if (!identity) return null;                          // user removed since login
      if (identity.empStatus === 'Left') return null;      // Left member ka purana session bhi band
      return { email: identity.email, role: identity.role, name: identity.name || '', empCode: identity.empCode || '' }; // role from CURRENT record, never trusted from session row
    }
  }
  return null;
}
function withAuth_(req, allowedRoles, fn) {
  var s = sessionFor_(req.token);
  if (!s) throw new Error('Session expired. Please login again.');
  if (allowedRoles.indexOf(s.role) < 0) throw new Error('Not allowed for your role.');
  return fn(s);
}
function actorLabel_(s) {
  if (!s) return '';
  if (s.role === 'owner') return 'Nidhi (Owner)';
  var label = s.role === 'freelancer' ? 'Freelancer' : 'HR';
  return (s.name || s.email) + ' (' + (s.empCode ? s.empCode + ', ' : '') + label + ')';
}
function logout_(token) {
  var sh = sheet_('Sessions');
  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) if (rows[i][0] === token) sh.deleteRow(i + 1);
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
/* Office timing 9 AM - 5 PM, 5 days (Mon-Fri). Grace nahi: 9:00 sharp ke baad Late. */
function lateEarly_(checkInIso, checkOutIso) {
  var inMin = checkInIso ? istMinutes_(checkInIso) : -1;
  var outMin = checkOutIso ? istMinutes_(checkOutIso) : -1;
  return { lateMinutes: inMin > 9 * 60 ? inMin - 9 * 60 : 0,
           earlyOutMinutes: (outMin >= 0 && outMin < 17 * 60) ? 17 * 60 - outMin : 0 };
}
function attendanceMark_(s, kind) {
  var today = istParts_(new Date()).date;
  var sh = sheet_('Attendance');
  var rows = sh.getDataRange().getValues();
  var nowIso = new Date().toISOString();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][1]).slice(0, 10) === today && normEmail_(rows[i][4]) === normEmail_(s.email)) {
      if (kind === 'checkIn') return { date: today, checkIn: rows[i][5], checkOut: rows[i][6], status: 'Present', already: true };
      if (!rows[i][5]) throw new Error('Pehle check-in karo, phir check-out.');
      sh.getRange(i + 1, 7).setValue(nowIso);
      logActivity_(s, 'check_out', 'Check-out — ' + istParts_(new Date()).time);
      return { date: today, checkIn: rows[i][5], checkOut: nowIso, status: 'Present' };
    }
  }
  if (kind === 'checkOut') throw new Error('Aaj check-in nahi hua hai. Pehle check-in karo.');
  appendRow_('Attendance', ATTENDANCE_FIELDS, { id: Utilities.getUuid(), date: today,
    actorName: s.name || s.email, actorRole: s.role, actorEmail: s.email,
    checkIn: nowIso, checkOut: '', status: 'Present', actorEmpCode: s.empCode || '' });
  logActivity_(s, 'check_in', 'Check-in — ' + istParts_(new Date()).time);
  return { date: today, checkIn: nowIso, checkOut: '', status: 'Present' };
}
function attendanceList_(session, monthStr) {
  var today = istParts_(new Date()).date;
  var month = /^\d{4}-\d{2}$/.test(monthStr) ? monthStr : today.slice(0, 7);
  var members = {};
  readAll_('Users', USER_FIELDS).forEach(function (u) {
    var role = storedRole_(u.role);
    if (role !== 'hr' && role !== 'freelancer') return;
    members[normEmail_(u.email)] = { name: clean_(u.name, 80) || u.email, role: role, empCode: clean_(u.empCode, 30),
      email: normEmail_(u.email), records: {}, counts: { present: 0, absent: 0, weeklyOff: 0 } };
  });
  if (session.role !== 'owner') {           // one user one visibility
    var mine = members[normEmail_(session.email)];
    members = {};
    members[normEmail_(session.email)] = mine || { name: session.name || session.email,
      role: session.role, empCode: session.empCode || '', email: normEmail_(session.email), records: {},
      counts: { present: 0, absent: 0, weeklyOff: 0 } };
  }
  readAll_('Attendance', ATTENDANCE_FIELDS).forEach(function (r) {
    var date = String(r.date).slice(0, 10);
    if (date.slice(0, 7) !== month) return;
    var m = members[normEmail_(r.actorEmail)];
    if (!m) return;                          // team ko dusre ka record kabhi nahi
    m.records[date] = { checkIn: r.checkIn || '', checkOut: r.checkOut || '' };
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
      if (rec && rec.checkIn) status = 'Present';
      else if (dow === 0 || dow === 6) status = 'Weekly Off';
      else if (date < today) status = 'Absent';
      else if (date === today) status = 'Not checked in';
      else status = '—';
      if (date <= today) {
        if (status === 'Present') m.counts.present++;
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
function submitCandidate_(d) {
  var c = cleanCandidate_(d);
  if (!c.name || !c.phone || !c.profile) throw new Error('Name, phone and profile are required.');
  c.id = Utilities.getUuid();
  c.createdAt = new Date().toISOString();
  c.updatedAt = c.createdAt;
  c.status = 'New';
  c.addedAt = c.createdAt;
  c.addedBy = 'Candidate (self)';
  c.source = 'AI Hub';
  c.placedCompany = ''; c.joiningDate = ''; c.placedSalary = ''; c.serviceTillDate = ''; c.invoiceNo = '';
  appendRow_('Candidates', CANDIDATE_FIELDS, c);
  // Additive: candidate OTP account (role candidate) if identity is free/exact.
  try {
    var cEmail = normEmail_(c.email), cPhone = normPhone_(c.phone);
    if (isEmail_(cEmail) && cPhone) {
      var be = identityForEmail_(cEmail), bp = identityForPhone_(cPhone);
      if (!be && !bp) sheet_('Users').appendRow([cEmail, 'candidate', clean_(c.name,80), c.createdAt, cPhone, '', clean_(c.profile,80)]);
    }
  } catch (e2) {}
  try {
    MailApp.sendEmail(NOTIFY_EMAIL, 'New candidate: ' + c.name + ' (' + c.profile + ')',
      'A new candidate registered on HR World Prime AI Hub.\n\nName: ' + c.name +
      '\nPhone: ' + c.phone + '\nEmail: ' + c.email + '\nLocation: ' + c.location +
      '\nProfile: ' + c.profile + '\nExperience: ' + c.experience +
      '\n\nLogin to the AI Hub to view full details.');
  } catch (e) { /* notification is best-effort; data is already saved */ }
  return { submitted: true };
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
  var phone = normPhone_(d.phone);
  var email = normEmail_(d.email);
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
    'Verification status: Pending HWP review',
    clean_(d.termsAccepted,20)?'Terms/privacy acknowledged: Yes':'',
  ].filter(function (x) { return x; }).join('\n');
  var c = cleanClient_({
    company: d.company,
    contactPerson: d.contactPerson,
    phone: phone,
    email: email,
    location: d.location,
    requirement: '',
    status: 'Lead',
    notes: notes,
    industry: d.industry,
    ownerName: '',
    mailSentDate: '',
    companyType: 'Company',
    website: d.website, servicesRequired: '',
    verificationStatus: 'Pending HWP review', syncStatus: 'Synced',
    registrationSource: 'Client Portal'
  });
  var now = new Date().toISOString();
  // Auto CRM sync (same Clients sheet, owner-only): same email = same
  // CRM record updated, never a duplicate. Client ID stays stable.
  var existingRow = readAll_('Clients', CLIENT_FIELDS).filter(function (x) {
    return normEmail_(x.email) === email; })[0];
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
    c.requirement = existingRow.requirement || '';
    c.servicesRequired = existingRow.servicesRequired || '';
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
  var preview = [];
  try { preview = registrationCandidatePreview_(c.requirement, c.location); } catch (e3) { preview = []; }
  return { submitted: true, accountCreated: !existingClient, clientId: c.id, syncStatus: 'Synced', verificationStatus: c.verificationStatus, candidatePreview: preview };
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

function listJobPostings_() {
  try { ensureFirstJobPosting_(); } catch (e) { /* listing still works */ }
  // Open jobs posted by the owner (HR World Prime) or approved clients.
  // Client email is never exposed to candidates/public.
  var teamEmails = {};
  try { readAll_('Users', USER_FIELDS).forEach(function(u){
    var r = storedRole_(u.role);
    if (r === 'hr' || r === 'freelancer') teamEmails[normEmail_(u.email)] = 1;
  }); } catch (e) {}
  var jobs = readAll_('JobPostings', JOB_POSTING_FIELDS)
    .filter(function(j){return clean_(j.status,30)==='Open';})
    .map(function(j){
      var em = normEmail_(j.clientEmail);
      j.postedBy = (OWNER_EMAILS.indexOf(em) >= 0 || teamEmails[em]) ? 'HR World Prime' : 'Verified Employer';
      delete j.clientEmail; return j;
    });
  jobs.sort(function(a,b){ return String(b.createdAt||'').localeCompare(String(a.createdAt||'')); });
  return { jobs: jobs };
}
function clientHasVerifiedPayment_(email) {
  // Client job candidate ko tabhi dikhegi jab payment verified ho
  // (token-plan UPI payment owner-verify = PortalPayments Successful, amount > 0).
  return readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).some(function(x){
    return normEmail_(x.clientEmail) === normEmail_(email) &&
      clean_(x.status,30) === 'Successful' && Number(x.amount) > 0;
  });
}
function ledgerNum_(v){ return Number(String(v==null?'':v).replace(/^'/,''))||0; } // safeCell_ negative numbers ko '-1 text banata hai
function planCreditBalance_(email, field){ return tokenLedgerRows_(email).reduce(function(a,x){return a+ledgerNum_(x[field]);},0); }
function jobPostCreditBalance_(email){ return planCreditBalance_(email,'jobPostCredits'); }
function unlockCreditBalance_(email){ return planCreditBalance_(email,'unlockCredits'); }
function clientHasOtherVerifiedPlan_(email){
  return readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).some(function(x){
    return normEmail_(x.clientEmail)===normEmail_(email) && clean_(x.status,30)==='Successful' && Number(x.amount)>299;
  });
}
function activateClientJobsAfterPayment_(email) {
  var credits = jobPostCreditBalance_(email), n = 0;
  var sh = sheet_('JobPostings'), rows = sh.getDataRange().getValues();
  var stCol = JOB_POSTING_FIELDS.indexOf('status') + 1;
  var upCol = JOB_POSTING_FIELDS.indexOf('updatedAt') + 1;
  for (var i = 1; i < rows.length; i++) {
    if (normEmail_(rows[i][2]) === normEmail_(email) &&
        clean_(rows[i][stCol-1],30) === 'Pending Payment') {
      if (credits <= 0 && !clientHasOtherVerifiedPlan_(email)) break;
      sh.getRange(i+1, stCol).setValue('Open');
      sh.getRange(i+1, upCol).setValue(new Date().toISOString());
      if (credits > 0) { appendTokenLedger_(email,'job_post_used',0,rows[i][0],'1 job post credit used - job is now live',-1,0); credits--; }
      n++;
    }
  }
  return n;
}
function postJob_(s, d) {
  if (!clean_(d.title,120) || !clean_(d.location,100)) throw new Error('Job title and location are required.');
  var now = new Date().toISOString();
  var j = { id: Utilities.getUuid(), createdAt: now, clientEmail: normEmail_(s.email),
    company: clean_(d.company,120) || (s.role === 'client' ? '' : 'HR World Prime'), title: clean_(d.title,120), department: clean_(d.department,80),
    description: clean_(d.description,1500), skills: clean_(d.skills,300), qualification: clean_(d.qualification,160),
    experience: clean_(d.experience,80), salary: clean_(d.salary,80), employmentType: clean_(d.employmentType,40),
    workMode: clean_(d.workMode,30), location: clean_(d.location,100), vacancies: clean_(d.vacancies,20),
    workingDays: clean_(d.workingDays,80), benefits: clean_(d.benefits,300), joiningTimeline: clean_(d.joiningTimeline,80),
    deadline: clean_(d.deadline,20), screeningQuestions: clean_(d.screeningQuestions,500),
    industry: clean_(d.industry,100), responsibilities: clean_(d.responsibilities,1200), incentives: clean_(d.incentives,300),
    languages: clean_(d.languages,160), noticePreference: clean_(d.noticePreference,80), interviewProcess: clean_(d.interviewProcess,500),
    documents: clean_(d.documents,300), state: clean_(d.state,80),
    status: clean_(d.saveDraft,10)==='1' ? 'Draft'
      : (s.role === 'client'
          ? ((jobPostCreditBalance_(s.email) > 0 || clientHasOtherVerifiedPlan_(s.email)) ? 'Open' : 'Pending Payment')
          : 'Open'), // owner + HR team + freelancer jobs seedha live; client job plan credit/payment ke baad live
    updatedAt: now };
  appendRow_('JobPostings', JOB_POSTING_FIELDS, j);
  if (s.role === 'client' && j.status === 'Open' && jobPostCreditBalance_(s.email) > 0)
    appendTokenLedger_(s.email,'job_post_used',0,j.id,'1 job post credit used - job is now live',-1,0);
  return { job: j, jobPostCredits: s.role==='client' ? jobPostCreditBalance_(s.email) : '', message: j.status === 'Open' ? 'Job published. It is now live on the Candidate Portal. Share it on WhatsApp or copy the job link.'
    : j.status === 'Draft' ? 'Draft saved.'
    : 'Job saved as Pending Payment. It is NOT visible to candidates yet. The Rs299 Starter Hiring Plan includes 2 job posts; after HR World Prime verifies your payment, this job will go live automatically using 1 job post credit.' };
}
function updateJobPostingStatus_(s, id, status) {
  var allowed = (s.role === 'owner' || s.role === 'hr' || s.role === 'freelancer')
    ? ['Open','Paused','Closed','Pending Review','Draft','Pending Payment']
    : ['Paused','Closed','Pending Review','Draft','Pending Payment']; // client Open nahi kar sakta bina payment
  status = clean_(status,30);
  if (allowed.indexOf(status) < 0) throw new Error('Invalid job status.');
  var sh = sheet_('JobPostings'), rows = sh.getDataRange().getValues();
  for (var i=1;i<rows.length;i++) if (rows[i][0]===id) {
    if (s.role !== 'owner' && normEmail_(rows[i][2]) !== normEmail_(s.email)) throw new Error('Ye job aapki nahi hai.');
    var wasOpen = clean_(rows[i][JOB_POSTING_FIELDS.indexOf('status')],30) === 'Open';
    if (s.role === 'client' && (status === 'Pending Review' || status === 'Pending Payment'))
      status = (jobPostCreditBalance_(s.email) > 0 || clientHasOtherVerifiedPlan_(s.email)) ? 'Open' : 'Pending Payment';
    if (s.role === 'client' && status === 'Open' && !wasOpen && jobPostCreditBalance_(s.email) > 0)
      appendTokenLedger_(s.email,'job_post_used',0,id,'1 job post credit used - job is now live',-1,0);
    sh.getRange(i+1, JOB_POSTING_FIELDS.indexOf('status')+1).setValue(status);
    sh.getRange(i+1, JOB_POSTING_FIELDS.indexOf('updatedAt')+1).setValue(new Date().toISOString());
    return { updated: true, status: status };
  }
  throw new Error('Job nahi mili.');
}
function applyJob_(s, jobId) {
  var job = readAll_('JobPostings', JOB_POSTING_FIELDS).filter(function(j){return j.id===jobId && clean_(j.status,30)==='Open';})[0];
  if (!job) throw new Error('This job is no longer open.');
  var dup = readAll_('Applications', APPLICATION_FIELDS).filter(function(a){return a.jobId===jobId && normEmail_(a.candidateEmail)===normEmail_(s.email) && clean_(a.status,30)!=='Withdrawn';})[0];
  if (dup) return { applied: true, already: true, status: dup.status, message: 'You have already applied for this job. Current status: ' + dup.status + '.' };
  var prof = null;
  try { prof = myCandidateProfile_(s); } catch (e) {}
  var now = new Date().toISOString();
  appendRow_('Applications', APPLICATION_FIELDS, { id: Utilities.getUuid(), createdAt: now, jobId: jobId,
    jobTitle: job.title, company: job.company, candidateEmail: normEmail_(s.email),
    candidateName: (prof && prof.name) || s.name || '', status: 'Applied', updatedAt: now, source: 'Candidate Portal' });
  return { applied: true, status: 'Applied', message: 'Application submitted successfully for ' + job.title + ' at ' + (job.company || 'HR World Prime') + '.' };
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
    location: '', profile: '', experience: '', currentSalary: '', expectedSalary: '', resumeLink: '', notes: '', status: 'New', updatedAt: '' };
  return { name: c.name || '', phone: c.phone || '', email: normEmail_(c.email), location: c.location || '',
    profile: c.profile || '', experience: c.experience || '', currentSalary: c.currentSalary || '',
    expectedSalary: c.expectedSalary || '', resumeLink: c.resumeLink || '', notes: c.notes || '',
    status: c.status || 'New', updatedAt: c.updatedAt || c.createdAt || '' };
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
      resumeLink: clean_(d.resumeLink,300), notes: clean_(d.notes,1500), status: 'New', updatedAt: now,
      source: 'Candidate Portal', placedCompany: '', joiningDate: '', placedSalary: '', serviceTillDate: '',
      addedAt: now, addedBy: 'Candidate (self)', invoiceNo: '' };
    appendRow_('Candidates', CANDIDATE_FIELDS, c);
    return myCandidateProfile_(s);
  }
  var sh = sheet_('Candidates'), rows = sh.getDataRange().getValues();
  var editable = { name: name, phone: phone, location: clean_(d.location,80), profile: profile,
    experience: clean_(d.experience,60), currentSalary: clean_(d.currentSalary,40),
    expectedSalary: clean_(d.expectedSalary,40), resumeLink: clean_(d.resumeLink,300),
    notes: clean_(d.notes,1500), updatedAt: now };
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === existing.id) {
    Object.keys(editable).forEach(function(f){
      sh.getRange(i + 1, CANDIDATE_FIELDS.indexOf(f) + 1).setValue(safeCell_(editable[f]));
    });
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
    return { withdrawn: true, status: 'Withdrawn' };
  }
  throw new Error('Application not found.');
}
function listJobApplications_(s) {
  var myJobs = {}; readAll_('JobPostings', JOB_POSTING_FIELDS).forEach(function(j){ if(normEmail_(j.clientEmail)===normEmail_(s.email)) myJobs[j.id]=1; });
  return { applications: readAll_('Applications', APPLICATION_FIELDS).filter(function(a){return myJobs[a.jobId];})
    .map(function(a){ return { id:a.id, createdAt:a.createdAt, jobId:a.jobId, jobTitle:a.jobTitle, candidateName:a.candidateName, status:a.status, interviewDate:a.interviewDate||'', interviewer:a.interviewer||'', joiningDate:a.joiningDate||'', source:a.source||'Portal', updatedAt:a.updatedAt||'' }; }) };
}
function candidatePreview_(c) {
  var notes = String(c.notes || '');
  function pick(label){ var m = notes.match(new RegExp(label + ':[ ]*([^\\n]+)')); return m ? clean_(m[1],160) : ''; }
  var skills = pick('Skills') || pick('Key Skills') || pick('Skill Set') || pick('Skills & Expertise') || pick('Skill');
  if (!skills) { var sm = notes.match(/skill[^:\n]*:[ ]*([^\n]+)/i); if (sm) skills = clean_(sm[1],160); }
  return { candidateId: c.id, code: 'HWP-CAND-' + String(c.id).slice(0,6).toUpperCase(),
    name: clean_(c.name,100),
    profile: clean_(c.profile,120), location: clean_(c.location,80), experience: clean_(c.experience,60),
    expectedSalary: clean_(c.expectedSalary,40), skills: skills, qualification: pick('Qualification'),
    workMode: pick('Work mode'), notice: pick('Notice/Joining'), languages: pick('Languages'),
    availability: pick('Availability'), preferredLocation: pick('Preferred location'),
    industry: pick('Industry'), resumeAvailable: !!clean_(c.resumeLink,10),
    updatedAt: c.updatedAt || c.addedAt || c.createdAt || '', locked: true,
    phone: 'Locked 🔒', email: 'Locked 🔒', resume: 'Locked 🔒' };
}
/* Real candidates shown ONLY in the company-registration response,
   i.e. after registration is done. Original name, location and skills
   are shown; phone, email and resume stay hidden until paid unlock.
   No sample/fake candidates are ever returned. */
function registrationCandidatePreview_(requirement, location) {
  var stop = {the:1,and:1,for:1,with:1,needed:1,need:1,required:1,requirement:1,profiles:1,profile:1,candidates:1,candidate:1,hiring:1,staff:1,jobs:1,job:1,india:1};
  var tokens = (String(requirement || '') + ' ' + String(location || '')).toLowerCase()
    .split(/[^a-z0-9]+/).filter(function(t){ return t.length > 2 && !stop[t]; });
  var scored = readAll_('Candidates', CANDIDATE_FIELDS).filter(function(c){
    if (['Placed','Rejected'].indexOf(clean_(c.status,30)) >= 0) return false;
    return !!clean_(c.name,100) && !!clean_(c.location,80);
  }).map(function(c){
    var pv = candidatePreview_(c);
    var hay = [c.profile, c.location, pv.skills, c.experience].join(' ').toLowerCase();
    var score = pv.skills ? 10 : 0;
    tokens.forEach(function(t){ if (hay.indexOf(t) >= 0) score += 3; });
    if (clean_(c.profile,120)) score += 1;
    return { pv: pv, score: score };
  });
  scored.sort(function(a,b){
    if (b.score !== a.score) return b.score - a.score;
    return String(b.pv.updatedAt).localeCompare(String(a.pv.updatedAt));
  });
  return scored.slice(0,6).map(function(x){ return x.pv; });
}
function expYears_(v){ var t=String(v||'').toLowerCase(); if(t.indexOf('fresher')>=0) return 0; var m=t.match(/([0-9]+(\.[0-9]+)?)/); return m?parseFloat(m[1]):null; }
function salaryNum_(v){ var t=String(v||'').toLowerCase().replace(/,/g,''); var m=t.match(/([0-9]+(\.[0-9]+)?)\s*(k|lakh|lac|l)?/); if(!m) return null; var n=parseFloat(m[1]); if(m[3]==='k') n*=1000; if(m[3]&&m[3]!=='k') n*=100000; return n; }
function searchCandidatePreviews_(d) {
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
    var pv=candidatePreview_(c);
    var hay=[c.profile,c.location,c.experience,c.notes,pv.skills,pv.qualification].join(' ').toLowerCase();
    if(q && hay.indexOf(q)<0) return false;
    if(profile && String(c.profile||'').toLowerCase().indexOf(profile)<0) return false;
    if(loc && String(c.location||'').toLowerCase().indexOf(loc)<0) return false;
    if(state && hay.indexOf(state)<0) return false;
    if(pref && (pv.preferredLocation+' '+c.location).toLowerCase().indexOf(pref)<0) return false;
    if(qual && (pv.qualification+' '+c.notes).toLowerCase().indexOf(qual)<0) return false;
    if(notice && (pv.notice+' '+pv.availability).toLowerCase().indexOf(notice)<0) return false;
    if(mode && pv.workMode.toLowerCase().indexOf(mode)<0) return false;
    if(lang && (pv.languages+' '+c.notes).toLowerCase().indexOf(lang)<0) return false;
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
  if(sort==='salaryLow') rows.sort(function(a,b){return (salaryNum_(a.expectedSalary)||9e9)-(salaryNum_(b.expectedSalary)||9e9);});
  else if(sort==='expHigh') rows.sort(function(a,b){return (expYears_(b.experience)||0)-(expYears_(a.experience)||0);});
  else if(sort==='recent') rows.sort(function(a,b){return String(b.updatedAt).localeCompare(String(a.updatedAt));});
  var total=rows.length, page=Math.max(1,parseInt(d.page,10)||1), size=Math.min(50,Math.max(6,parseInt(d.pageSize,10)||12));
  return { candidates: rows.slice((page-1)*size,page*size), total: total, page: page, pageSize: size };
}
function myClientProfile_(s){
  var c=readAll_('Clients',CLIENT_FIELDS).filter(function(x){return normEmail_(x.email)===normEmail_(s.email);})[0]||{};
  return { profile:{ clientId:c.id||'', company:c.company||'', contactPerson:c.contactPerson||'', phone:c.phone||'', email:c.email||s.email,
    location:c.location||'', requirement:c.requirement||'', industry:c.industry||'', status:c.status||'Lead',
    website:c.website||'', servicesRequired:c.servicesRequired||'', syncStatus:c.syncStatus||'Synced',
    verificationStatus:c.verificationStatus||'Pending HWP review',
    lastInvoiceNo:c.lastInvoiceNo||'', lastPurchase:c.lastPurchase||'',
    lastPaymentAt:c.lastPaymentAt||'', purchaseHistory:c.purchaseHistory||'' } };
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
function updateApplicationStatus_(s,d){
  var status=clean_(d.status,40);
  if(APPLICATION_STATUSES.indexOf(status)<0 && status!=='Joined') throw new Error('Invalid application status.');
  var myJobs={}; readAll_('JobPostings',JOB_POSTING_FIELDS).forEach(function(j){ if(normEmail_(j.clientEmail)===normEmail_(s.email)) myJobs[j.id]=1; });
  var sh=sheet_('Applications'), rows=sh.getDataRange().getValues();
  for(var i=1;i<rows.length;i++) if(rows[i][0]===clean_(d.id,80)){
    if(!myJobs[rows[i][2]]) throw new Error('Ye application aapki job ki nahi hai.');
    sh.getRange(i+1,APPLICATION_FIELDS.indexOf('status')+1).setValue(status);
    sh.getRange(i+1,APPLICATION_FIELDS.indexOf('updatedAt')+1).setValue(new Date().toISOString());
    if(d.interviewDate) sh.getRange(i+1,APPLICATION_FIELDS.indexOf('interviewDate')+1).setValue(clean_(d.interviewDate,30));
    if(d.feedback) sh.getRange(i+1,APPLICATION_FIELDS.indexOf('feedback')+1).setValue(clean_(d.feedback,500));
    return { updated:true, status:status };
  }
  throw new Error('Application nahi mili.');
}
function tokenLedgerRows_(email){ return readAll_('TokenLedger',TOKEN_LEDGER_FIELDS).filter(function(x){return normEmail_(x.clientEmail)===normEmail_(email);}); }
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
    nextFreeAt:last?new Date(last+TOKEN_FREE_INTERVAL_MS).toISOString():'',
    ledger:rows.slice(-50).reverse()};
}
function requestTokenPlan_(s,amount){
  amount=Number(amount);
  var plan=TOKEN_PLANS.filter(function(p){return p.amount===amount;})[0];
  if(!plan) throw new Error('Invalid token plan.');
  var now=new Date().toISOString(), id=Utilities.getUuid();
  appendRow_('PortalPayments',PORTAL_PAYMENT_FIELDS,{id:id,createdAt:now,clientEmail:normEmail_(s.email),candidateId:'',
    product:plan.amount===299 ? 'Starter Hiring Plan Rs299 = 2 Job Posts + 30 Credits + 10 Candidate Resume & Number Unlocks' : 'Token plan Rs'+plan.amount+' = '+plan.tokens+' tokens',amount:plan.amount,status:'Pending',
    gateway:'UPI ('+UPI_ID+') - manual verify',gatewayRef:'',updatedAt:now,tokens:plan.tokens,utr:'',proofNote:''});
  return {paymentId:id,plan:plan,upiId:UPI_ID,upiLink:upiLink_(plan.amount,'HWP token plan Rs'+plan.amount+' '+id.slice(0,8)),
    message:'Pay Rs'+plan.amount+' via UPI to '+UPI_ID+', then submit your UTR and send the payment screenshot on WhatsApp 8700722831. '+(plan.amount===299?'Your 2 job posts, 30 credits and 10 candidate resume & number unlocks are activated only after HR World Prime verifies the payment.':'Tokens are credited only after HR World Prime verifies the payment.')+' No auto unlock before verification.'};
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
    if(!tokens) throw new Error('Ye token plan payment nahi hai.');
    paymentRef=clean_(paymentRef,120) || clean_(payment.gatewayRef,120) || clean_(payment.utr,40);
    if(status!=='Successful'){
      if(!paymentRef) throw new Error('UTR / payment reference required before token credit.');
      sh.getRange(i+1,PORTAL_PAYMENT_FIELDS.indexOf('status')+1).setValue('Successful');
      sh.getRange(i+1,PORTAL_PAYMENT_FIELDS.indexOf('gatewayRef')+1).setValue(paymentRef);
      sh.getRange(i+1,PORTAL_PAYMENT_FIELDS.indexOf('updatedAt')+1).setValue(now);
      payment.status='Successful'; payment.gatewayRef=paymentRef; payment.updatedAt=now;
      var plan=TOKEN_PLANS.filter(function(p){return p.amount===Number(payment.amount);})[0]||{};
      appendTokenLedger_(email,'plan_purchase',tokens,id,'UPI plan payment verified by owner. UTR: '+paymentRef+(plan.amount===299?' | Starter Hiring Plan: 2 job posts + 30 credits + 10 candidate unlocks':''),Number(plan.jobPosts)||0,Number(plan.unlockCredits)||0);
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
        + (activatedJobs ? ' ' + activatedJobs + ' client job(s) are now live on the Candidate Portal.' : '')};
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
  var cands = {}; readAll_('Candidates', CANDIDATE_FIELDS).forEach(function(c){ cands[c.id]=c; });
  return { unlocks: readAll_('Unlocks', UNLOCK_FIELDS).filter(function(u){return normEmail_(u.clientEmail)===normEmail_(s.email);})
    .map(function(u){ var c = cands[u.candidateId] || {}; var base = candidatePreview_(c);
      if (clean_(u.status,30) === 'Unlocked') { base.locked=false; base.name=clean_(c.name,100); base.phone=clean_(c.phone,20); base.email=clean_(c.email,120); base.resume=clean_(c.resumeLink,300); }
      base.unlockId=u.id; base.unlockStatus=u.status; return base; }) };
}
function verifyUnlock_(id, paymentRef) {
  var sh = sheet_('Unlocks'), rows = sh.getDataRange().getValues(), now = new Date().toISOString();
  for (var i=1;i<rows.length;i++) if (rows[i][0]===id) {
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

/* ---------------- Book sale: Rs399, India + worldwide ---------------- */
function requestBookOrder_(d){
  if(clean_(d.website,100)) return {orderId:'',message:'Order received.'}; // honeypot: silently drop bots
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
  try{ MailApp.sendEmail(NOTIFY_EMAIL,'New book order Rs399: '+name+' ('+country+')',
    'Book: '+BOOK_TITLE+'\nAmount: Rs'+BOOK_PRICE+'\nName: '+name+'\nEmail: '+email+'\nPhone: '+phone+
    '\nCountry: '+country+'\nFormat: '+format+'\nOrder ID: '+id+
    '\n\nBuyer pays UPI '+UPI_ID+', submits UTR + WhatsApp screenshot. Verify in AI Hub owner dashboard > Book Orders. No download before verification.');
  }catch(e){}
  return {orderId:id,amount:BOOK_PRICE,upiId:UPI_ID,upiLink:upiLink_(BOOK_PRICE,'HWP Book Rs399 '+id.slice(0,8)),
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
  utr=clean_(utr,40).replace(/[^A-Za-z0-9]/g,'');
  if(utr.length<6) throw new Error('Please enter a valid UTR / transaction reference.');
  var found=findBookOrderRow_(id);
  if(!found) throw new Error('Book order not found. Please check your Order ID.');
  if(normEmail_(found.order.email)!==normEmail_(email)) throw new Error('This order does not belong to that email.');
  if(clean_(found.order.status,30)==='Successful')
    return {submitted:true,already:true,message:'Payment already verified. Please check your email for the private download token.'};
  var rows=sheet_('BookOrders').getDataRange().getValues();
  for(var i=1;i<rows.length;i++){
    var rowUtr=clean_(rows[i][BOOK_ORDER_FIELDS.indexOf('utr')],40);
    if(rowUtr && rowUtr===utr && rows[i][0]!==found.order.id) throw new Error('This UTR is already submitted for another book order.');
  }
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
  return { pendingJobs: readAll_('JobPostings', JOB_POSTING_FIELDS).filter(function(j){var st=clean_(j.status,30);return st==='Pending Review'||st==='Pending Payment';}),
    pendingUnlocks: readAll_('Unlocks', UNLOCK_FIELDS).filter(function(u){return clean_(u.status,30)==='Pending Payment';}),
    pendingTokenPayments: readAll_('PortalPayments', PORTAL_PAYMENT_FIELDS).filter(function(x){return clean_(x.status,30)==='Pending' && Number(x.tokens)>0;}),
    pendingBookOrders: readAll_('BookOrders', BOOK_ORDER_FIELDS).filter(function(x){return clean_(x.status,30)==='Pending';})
      .map(function(x){ x.downloadToken=''; return x; }) };
}

/* ---------------- CRUD helpers ---------------- */
function readAll_(sheetName, fields) {
  var rows = sheet_(sheetName).getDataRange().getValues();
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    var obj = {};
    fields.forEach(function (f, j) { obj[f] = rows[i][j]; });
    out.push(obj);
  }
  return out.reverse(); // newest first
}
function appendRow_(sheetName, fields, obj) {
  sheet_(sheetName).appendRow(fields.map(function (f) { return safeCell_(obj[f]); }));
}
function saveRow_(sheetName, fields, data, statuses, addedBy) {
  var obj = sheetName === 'Candidates' ? cleanCandidate_(data)
    : sheetName === 'Institutes' ? cleanInstitute_(data) : cleanClient_(data);
  if (statuses.indexOf(obj.status) < 0) obj.status = statuses[0];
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
  for (var i = rows.length - 1; i >= 1; i--) if (rows[i][0] === id) sh.deleteRow(i + 1);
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
    var inMonth = String(r.date).slice(0, 7) === month;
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
    expectedSalary: clean_(d.expectedSalary, 40), resumeLink: clean_(d.resumeLink, 300),
    notes: clean_(d.notes, 1000), status: clean_(d.status, 30) || 'New',
    source: clean_(d.source, 40) || 'AI Hub',
    placedCompany: clean_(d.placedCompany, 120),
    joiningDate: /^\d{4}-\d{2}-\d{2}$/.test(clean_(d.joiningDate, 20)) ? clean_(d.joiningDate, 20) : '',
    placedSalary: clean_(d.placedSalary, 40),
    serviceTillDate: /^\d{4}-\d{2}-\d{2}$/.test(clean_(d.serviceTillDate, 20)) ? clean_(d.serviceTillDate, 20) : '',
    invoiceNo: clean_(d.invoiceNo, 60)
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

/* ---- Job alerts (candidate): free email/WhatsApp alert subscription ---- */
function jobAlertSubscribe_(d) {
  var email = normEmail_(d.email);
  if (!email || email.indexOf('@') < 1) throw new Error('Please enter a valid email for job alerts.');
  var role = String(d.role || '').trim().slice(0, 80);
  var city = String(d.city || '').trim().slice(0, 60);
  var existing = readAll_('JobAlerts', JOB_ALERT_FIELDS).filter(function (a) {
    return normEmail_(a.email) === email && String(a.role || '').toLowerCase() === role.toLowerCase()
      && String(a.city || '').toLowerCase() === city.toLowerCase() && a.status === 'Active';
  });
  if (existing.length) return { ok: true, message: 'You are already subscribed for these job alerts.' };
  appendRow_('JobAlerts', JOB_ALERT_FIELDS, {
    id: Utilities.getUuid(), createdAt: new Date().toISOString(), name: String(d.name || '').trim().slice(0, 80),
    email: email, phone: String(d.phone || '').trim().slice(0, 20),
    role: role, city: city, status: 'Active', source: 'AI Hub Job Alert'
  });
  return { ok: true, message: 'Job alert subscribed. New matching openings will be shared with you.' };
}

/* ---- Resume upload (candidate): private Drive storage, never public ---- */
function uploadResume_(s, d) {
  var name = String(d.fileName || 'resume.pdf').replace(/[^\w.\- ]/g, '').slice(0, 80) || 'resume.pdf';
  var mime = String(d.mimeType || '');
  var allowed = ['application/pdf', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  if (allowed.indexOf(mime) < 0) throw new Error('Please upload a PDF or Word resume.');
  var b64 = String(d.base64 || '');
  if (!b64 || b64.length > 4200000) throw new Error('Resume file is too large. Please upload a file under 3 MB.');
  var bytes = Utilities.base64Decode(b64);
  var folders = DriveApp.getFoldersByName('HR World Prime Resumes');
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('HR World Prime Resumes');
  var blob = Utilities.newBlob(bytes, mime, normEmail_(s.email) + ' - ' + name);
  var file = folder.createFile(blob); // private by default; no public sharing
  var link = file.getUrl();
  var sh = sheet_('Candidates');
  var rows = sh.getDataRange().getValues();
  var emailCol = CANDIDATE_FIELDS.indexOf('email');
  for (var i = 1; i < rows.length; i++) {
    if (normEmail_(rows[i][emailCol]) === normEmail_(s.email)) {
      sh.getRange(i + 1, CANDIDATE_FIELDS.indexOf('resumeLink') + 1).setValue(link);
      sh.getRange(i + 1, CANDIDATE_FIELDS.indexOf('updatedAt') + 1).setValue(new Date().toISOString());
      break;
    }
  }
  return { ok: true, resumeLink: link, message: 'Resume uploaded securely. It stays private with HR World Prime.' };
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
