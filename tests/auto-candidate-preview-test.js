/* Mock test: real backend/Code.gs in Node with mock Sheet/Drive/Mail.
   No live record, no real mail, no real payment. Run: node tests/click-flow-mock-test.js */
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
let pass = 0, fail = 0; const fails = [];
function ok(name, cond, extra) { if (cond) { pass++; console.log('PASS', name); } else { fail++; fails.push(name); console.log('FAIL', name, extra || ''); } }

/* ---- mock Google Sheet ---- */
class Sheet {
  constructor(name) { this.name = name; this.rows = []; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getDataRange() { const self = this; return { getValues: () => self.rows.map(r => r.slice()) }; }
  getRange(row, col, numRows, numCols) {
    const self = this;
    return {
      setValue(v) { self.ensure(row, col); self.rows[row - 1][col - 1] = v; },
      setValues(vals) { vals.forEach((r, i) => r.forEach((v, j) => { self.ensure(row + i, col + j); self.rows[row + i - 1][col + j - 1] = v; })); },
      getValues() { const out = []; for (let i = 0; i < (numRows || 1); i++) { const r = []; for (let j = 0; j < (numCols || 1); j++) r.push((self.rows[row + i - 1] || [])[col + j - 1] ?? ''); out.push(r); } return out; }
    };
  }
  ensure(r, c) { while (this.rows.length < r) this.rows.push([]); while (this.rows[r - 1].length < c) this.rows[r - 1].push(''); }
  appendRow(vals) { this.rows.push(vals.slice()); }
  deleteRow(i) { this.rows.splice(i - 1, 1); }
  setFrozenRows() {}
}
const sheets = {};
const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = new Sheet(n)) };
/* ---- mock Drive ---- */
const driveFiles = []; let fileSeq = 0;
function makeFolder(name) {
  return { name, createFile(blob) {
    const f = { id: 'file' + (++fileSeq), name: blob.name, mime: blob.mime, sharing: null,
      getId() { return this.id; }, getUrl() { return 'https://drive.google.com/file/d/' + this.id + '/view'; },
      setSharing(access, perm) { this.sharing = access + '/' + perm; } };
    driveFiles.push(f); return f; } };
}
const folders = {};
const mails = [];
const sandbox = {
  console, JSON, Math, Date, Number, String, Boolean, Array, Object, RegExp, Error, encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isFinite,
  SpreadsheetApp: { getActiveSpreadsheet: () => ss },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  MailApp: { sendEmail(to, subject, body) { mails.push({ to, subject, body }); } },
  DriveApp: { Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
    getFoldersByName: n => { let done = false; return { hasNext: () => !done && !!folders[n], next: () => { done = true; return folders[n]; } }; },
    createFolder: n => (folders[n] = makeFolder(n)) },
  Utilities: {
    getUuid: () => crypto.randomUUID(),
    base64Decode: b64 => Buffer.from(b64, 'base64'),
    base64Encode: bytes => Buffer.from(bytes).toString('base64'),
    newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
    computeDigest: (algo, text) => Array.from(crypto.createHash('sha256').update(String(text)).digest()),
    DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' },
    formatDate: (d) => d.toISOString()
  },
  ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
  ScriptApp: { getProjectTriggers: () => [], EventType: { ON_FORM_SUBMIT: 'ON_FORM_SUBMIT' },
    newTrigger: () => ({ forSpreadsheet: () => ({ onFormSubmit: () => ({ create() {} }) }) }) }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(__dirname + '/../backend/Code.gs', 'utf8'), sandbox);
function call(action, payload = {}) {
  const out = sandbox.doPost({ postData: { contents: JSON.stringify({ action, ...payload }) } });
  return JSON.parse(out.text);
}

/* ---- Automatic candidate preview on company registration ---- */
sandbox.setup();
// Seed 10 candidates: sales in Gurgaon first expected, 1 placed excluded, 1 blank location
const CF = sandbox.CANDIDATE_FIELDS;
function seedCand(o){
  const row = CF.map(f => o[f] ?? '');
  sheets['Candidates'].appendRow(row);
}
const base = {createdAt:'2026-12-20T00:00:00Z', phone:'9812345678', email:'cand@example.com',
  currentSalary:'', expectedSalary:'25000', resumeLink:'https://drive.example/resume',
  status:'New', updatedAt:'2026-12-20T00:00:00Z', source:'test', addedAt:'2026-12-20T00:00:00Z', addedBy:'test'};
for (let i=1;i<=8;i++) seedCand({...base, id:'cand-sales-'+i, name:'Sales Candidate '+i,
  location:'Gurgaon', profile:'Sales Executive', experience:i+' years',
  notes:'Skills: Sales, Telecalling, Hindi/English'});
seedCand({...base, id:'cand-placed', name:'Placed Person', location:'Gurgaon',
  profile:'Sales Executive', experience:'5 years', notes:'Skills: Sales', status:'Placed'});
for (let i=9;i<=23;i++) seedCand({...base, id:'cand-sales-'+i, name:'Sales Candidate '+i,
  location:'Gurgaon', profile:'Sales Executive', experience:'2 years',
  notes:'Skills: Sales, Telecalling'});
seedCand({...base, id:'cand-blankloc', name:'No City Person', location:'',
  profile:'Sales Executive', experience:'2 years', notes:''});

let r = call('submitCompanyRegistration', {data:{
  company:'Test Sales Company', industry:'Sales', location:'Gurgaon',
  contactPerson:'Test Owner', designation:'Founder',
  phone:'9812345670', email:'owner@test-sales.example', termsAccepted:'yes'}});
ok('register ok', r.ok === true, JSON.stringify(r).slice(0,300));
const pv = r.candidatePreview || [];
ok('preview first page 12 candidates', pv.length === 12, 'len='+pv.length);
ok('preview count field', r.candidatePreviewCount === 12);
ok('preview total pura data 24', r.candidatePreviewTotal === 24, 'total='+r.candidatePreviewTotal);
ok('preview real names', pv.every(c => !!c.name));
ok('preview city present', pv.every(c => !!c.location));
ok('preview skills present', pv.every(c => (c.skills||'').includes('Sales')));
ok('preview experience present', pv.every(c => !!c.experience));
ok('preview phone locked', pv.every(c => String(c.phone).includes('Locked')));
ok('preview email locked', pv.every(c => String(c.email).includes('Locked')));
ok('preview resume locked', pv.every(c => String(c.resume).includes('Locked')));
ok('no real phone leak', !JSON.stringify(pv).includes('9812345678'));
ok('no real email leak', !JSON.stringify(pv).includes('cand@example.com'));
ok('placed excluded', !pv.some(c => c.name === 'Placed Person'));

// Re-register same company: preview phir automatic (rendered guard frontend me hata diya)
r = call('submitCompanyRegistration', {data:{
  company:'Test Sales Company', industry:'Sales', location:'Gurgaon',
  contactPerson:'Test Owner', designation:'Founder',
  phone:'9812345670', email:'owner@test-sales.example', termsAccepted:'yes'}});
ok('re-register preview again 12', r.ok && (r.candidatePreview||[]).length === 12 && r.candidatePreviewTotal === 24, JSON.stringify(r).slice(0,200));

// Pagination: page 2 par baki 12, total 24 (pura data Next se)
const pg2 = sandbox.searchCandidatePreviews_({page:2, pageSize:12});
ok('search page2 baki candidates', pg2.candidates.length === 12 && pg2.total === 24, JSON.stringify({n:pg2.candidates.length,total:pg2.total}));
ok('search page2 contact locked', pg2.candidates.every(c => String(c.phone).includes('Locked') && String(c.email).includes('Locked')));

// Frontend static checks: dashboard auto-load + clear auto-reload + LOCKED tag
const html = fs.readFileSync(__dirname + '/../ai-hub.html','utf8');
ok('dashboard auto-loads candidates', html.includes('candAutoLoaded') && html.includes('runCandSearch(1)'));
ok('no one-time rendered guard', !html.includes('if(rendered)return'));
ok('LOCKED tag in preview card', html.includes('cand-locked-tag'));
ok('clear filters auto reload', !html.includes('Filters cleared. Please search again.'));

console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
if (fail) { console.log('FAILED:', fails.join(', ')); process.exit(1); }
