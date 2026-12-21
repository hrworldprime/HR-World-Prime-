/* Critical fix test: internal notes leak band + employer free claim ek.
   Real backend/Code.gs mock Sheet par. Koi live record/mail nahi. */
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, extra || ''); } }
class Sheet {
  constructor(name) { this.name = name; this.rows = []; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getDataRange() { const s = this; return { getValues: () => s.rows.map(r => r.slice()) }; }
  getRange(row, col, numRows, numCols) { const s = this; return {
    setValue(v) { s.ensure(row, col); s.rows[row - 1][col - 1] = v; },
    setValues(vals) { vals.forEach((r, i) => r.forEach((v, j) => { s.ensure(row + i, col + j); s.rows[row + i - 1][col + j - 1] = v; })); },
    getValues() { const out = []; for (let i = 0; i < (numRows || 1); i++) { const r = []; for (let j = 0; j < (numCols || 1); j++) r.push((s.rows[row + i - 1] || [])[col + j - 1] ?? ''); out.push(r); } return out; } }; }
  ensure(r, c) { while (this.rows.length < r) this.rows.push([]); while (this.rows[r - 1].length < c) this.rows[r - 1].push(''); }
  appendRow(vals) { this.rows.push(vals.slice()); }
  deleteRow(i) { this.rows.splice(i - 1, 1); }
  setFrozenRows() {}
}
const sheets = {};
const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = new Sheet(n)) };
const mails = [];
const sandbox = { console, JSON, Math, Date, Number, String, Boolean, Array, Object, RegExp, Error,
  encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isFinite,
  SpreadsheetApp: { getActiveSpreadsheet: () => ss },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  MailApp: { sendEmail(to, subject, body) { mails.push({ to, subject, body }); } },
  DriveApp: { Access: { ANYONE_WITH_LINK: 'x' }, Permission: { VIEW: 'y' },
    getFoldersByName: () => ({ hasNext: () => false, next: () => null }), createFolder: () => ({ createFile: () => ({}) }) },
  Utilities: { getUuid: () => crypto.randomUUID(),
    base64Decode: b => Buffer.from(b, 'base64'), base64Encode: b => Buffer.from(b).toString('base64'),
    newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
    computeDigest: (a, t) => Array.from(crypto.createHash('sha256').update(String(t)).digest()),
    DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' }, formatDate: d => d.toISOString() },
  ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
  ScriptApp: { getProjectTriggers: () => [], EventType: { ON_FORM_SUBMIT: 'x' },
    newTrigger: () => ({ forSpreadsheet: () => ({ onFormSubmit: () => ({ create() {} }) }) }) } };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(__dirname + '/../backend/Code.gs', 'utf8'), sandbox);
function call(action, payload = {}) {
  return JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action, ...payload }) } }).text);
}
const SECRET = 'INTERNAL-SECRET call remark: candidate weak hai, salary negotiation internal';
const FB = 'INTERNAL-FEEDBACK reject reason private';
/* Candidate row internal notes ke saath seed */
const CF = sandbox.CANDIDATE_FIELDS;
const cand = {}; CF.forEach(f => cand[f] = '');
Object.assign(cand, { id: 'cand1', createdAt: '2026-12-21T00:00:00Z', name: 'Test Cand', phone: '9812345678',
  email: 'cand@test.example', location: 'Delhi', profile: 'Sales', experience: '2 years',
  notes: SECRET + '\nSkills: Sales\nQualification: Graduate\nConsent: Yes', status: 'New',
  candidateSummary: 'Skills: Sales. Qualification: Graduate.' });
sandbox.appendRow_('Candidates', CF, cand);
sandbox.sheet_('Sessions').appendRow(['candtoken', 'cand@test.example', 'candidate', Date.now() + 3600000, new Date().toISOString()]);
sandbox.sheet_('Users').appendRow(['cand@test.example', 'candidate', 'Test Cand', '', '9812345678']);

let r = call('myCandidateProfile', { token: 'candtoken' });
ok('profile ok', r.ok === true, JSON.stringify(r).slice(0, 200));
ok('candidate ko internal notes NAHI', !JSON.stringify(r).includes('INTERNAL-SECRET'));
ok('candidate ko apna summary mila', (r.profile.candidateSummary || '').includes('Skills: Sales'));

/* Candidate notes overwrite try kare — internal notes safe rahe */
r = call('updateMyCandidateProfile', { token: 'candtoken', data: { name: 'Test Cand', profile: 'Sales',
  phone: '9812345678', notes: 'HACKED overwrite', candidateSummary: 'Skills: Telecalling' } });
ok('profile update ok', r.ok === true, JSON.stringify(r).slice(0, 200));
const rows = sandbox.readAll_('Candidates', CF);
ok('CRM internal notes overwrite NAHI hue', rows[0].notes.includes('INTERNAL-SECRET'));
ok('candidateSummary update hua', rows[0].candidateSummary.includes('Telecalling'));

/* Application feedback + history leak */
const AF = sandbox.APPLICATION_FIELDS;
const app = {}; AF.forEach(f => app[f] = '');
Object.assign(app, { id: 'app1', createdAt: '2026-12-21T00:00:00Z', jobId: 'job1', jobTitle: 'Sales Exec',
  company: 'Acme', candidateEmail: 'cand@test.example', candidateName: 'Test Cand', status: 'Rejected',
  feedback: FB, approvedBy: 'owner@secret.example', source: 'InternalSource',
  statusHistory: JSON.stringify([{ step: 'Resume Rejected', status: 'Rejected', at: '2026-12-21T01:00:00Z', note: 'Interview: 2026-12-22 ' + FB }]) });
sandbox.appendRow_('Applications', AF, app);
r = call('listMyApplications', { token: 'candtoken' });
ok('applications ok', r.ok === true && r.applications.length === 1, JSON.stringify(r).slice(0, 200));
ok('candidate ko feedback NAHI', !JSON.stringify(r).includes('INTERNAL-FEEDBACK'));
ok('candidate ko approvedBy NAHI', !JSON.stringify(r).includes('owner@secret'));
ok('candidate ko internal source NAHI', !JSON.stringify(r).includes('InternalSource'));
ok('timeline step ab bhi dikhta hai', JSON.stringify(r).includes('Resume Rejected'));

/* Employer preview me internal notes nahi */
const pv = sandbox.candidatePreview_(rows[0]);
ok('employer preview me internal notes NAHI', !JSON.stringify(pv).includes('INTERNAL-SECRET'));
ok('employer preview me skills dikhe', /Sales/.test(pv.skills || ''));

/* Public jobs me notes nahi */
r = call('listJobPostings');
ok('public jobs me internal notes NAHI', !JSON.stringify(r).includes('INTERNAL'));

/* Employer free claim: public = backend sach */
const hub = fs.readFileSync(__dirname + '/../ai-hub.html', 'utf8');
const code = fs.readFileSync(__dirname + '/../backend/Code.gs', 'utf8');
ok('public me 1 free/7 days claim NAHI', !/1 free job post|free for 7 days/.test(hub));
ok('public me unlimited free saaf hai', hub.includes('Job posting is unlimited and free'));
ok('backend welcome bhi unlimited free', code.includes('Job posting is FREE and unlimited'));
ok('backend purana claim comment NAHI', !/1 free job post \(7 days\)/.test(code));

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
