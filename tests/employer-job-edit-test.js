/* Employer job edit mock test (23 Dec 2026). Real backend/Code.gs in Node, mock Sheet/Mail. No live record/mail. */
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
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {}, hasLock: () => true, tryLock: () => true }) },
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
const b64 = s => Buffer.from(s).toString('base64');

/* Employer job edit (23 Dec 2026): sirf apni job, edit -> Under Review,
   owner approve bina publish nahi, protected fields input se nahi badlenge. */
let r = call('submitCompanyRegistration', { data: { company: 'Edit Test Co', contactPerson: 'Boss', designation: 'Founder', phone: '9812345602', email: 'boss@edittest.example', location: 'Delhi', industry: 'Retail', termsAccepted: 'yes' } });
ok('employer register ok', r.ok === true, JSON.stringify(r).slice(0,200));
call('submitCompanyRegistration', { data: { company: 'Other Co', contactPerson: 'Other', designation: 'Founder', phone: '9812345603', email: 'other@edittest.example', location: 'Delhi', industry: 'Retail', termsAccepted: 'yes' } });
/* Company verification gate (23 Dec): test employers owner-verified hain,
   warna nayi self-registered company dashboard/job-post nahi kar sakti. */
const _csh = sandbox.sheet_('Clients');
const _vs = sandbox.CLIENT_FIELDS.indexOf('verificationStatus');
const _em = sandbox.CLIENT_FIELDS.indexOf('email');
_csh.rows.forEach(row => { if (String(row[_em]).includes('edittest.example')) row[_vs] = 'Verified'; });
sandbox.sheet_('Sessions').appendRow(['clienttok','boss@edittest.example','client',Date.now()+3600000,new Date().toISOString()]);
sandbox.sheet_('Sessions').appendRow(['othertok','other@edittest.example','client',Date.now()+3600000,new Date().toISOString()]);
sandbox.sheet_('Sessions').appendRow(['ownertok','info.hrwprime@gmail.com','owner',Date.now()+3600000,new Date().toISOString()]);

r = call('postJob', { token:'clienttok', data:{ company:'Edit Test Co', title:'Sales Executive', location:'Delhi', salary:'Rs 20,000/month', description:'Old JD' } });
const jobId = r.job.id;
ok('submit -> Pending Review', r.ok && r.job.status === 'Pending Review', JSON.stringify(r).slice(0,200));
call('updateJobPostingStatus', { token:'ownertok', id:jobId, status:'Approved' });
r = call('updateJobPostingStatus', { token:'ownertok', id:jobId, status:'Open' });
ok('owner approve -> publish Open', r.ok && r.status === 'Open', JSON.stringify(r));
r = call('listJobPostings');
ok('live job public par hai, salary/email leak nahi', r.jobs.some(j=>j.id===jobId) && !JSON.stringify(r.jobs.find(j=>j.id===jobId)).includes('20,000') && !JSON.stringify(r.jobs.find(j=>j.id===jobId)).includes('edittest.example'));

/* bina token / galat token guard */
r = call('updateMyJobPosting', { id:jobId, data:{ title:'Hacked' } });
ok('bina token edit band', r.ok === false, JSON.stringify(r).slice(0,160));
/* dusre employer ki job edit band */
r = call('updateMyJobPosting', { token:'othertok', id:jobId, data:{ title:'Hacked', location:'Delhi' } });
ok('dusre employer ki job edit band', r.ok === false, JSON.stringify(r).slice(0,160));
r = call('listMyJobPostings', { token:'clienttok' });
ok('blocked edits se title unchanged + abhi Open', r.jobs.find(j=>j.id===jobId).title === 'Sales Executive' && r.jobs.find(j=>j.id===jobId).status === 'Open');

/* apni live job edit -> Under Review, public se hati, owner alert */
const mailBefore = mails.length;
r = call('updateMyJobPosting', { token:'clienttok', id:jobId, data:{ title:'Senior Sales Executive', location:'Gurugram', description:'New JD', status:'Open', company:'Fake Co', clientEmail:'other@edittest.example', freeJob:'1' } });
ok('apni job edit ok -> Pending Review (Under Review)', r.ok && r.status === 'Pending Review', JSON.stringify(r).slice(0,220));
ok('message: approve ke baad hi publish', /published only after HR World Prime approves/.test(r.message||''), r.message);
ok('protected fields nahi badle (company/email)', r.job.company === 'Edit Test Co' && r.job.clientEmail === 'boss@edittest.example', JSON.stringify(r.job).slice(0,220));
ok('edited fields save hue', r.job.title === 'Senior Sales Executive' && r.job.location === 'Gurugram' && r.job.description === 'New JD');
ok('owner ko edit-review alert mail', mails.slice(mailBefore).some(m=>/edited - review needed/.test(m.subject) && /NOT live/.test(m.body)), JSON.stringify(mails.slice(mailBefore).map(m=>m.subject)));
r = call('listJobPostings');
ok('edit ke baad public se hati (approve bina live nahi)', !r.jobs.some(j=>j.id===jobId));
r = call('updateJobPostingStatus', { token:'clienttok', id:jobId, status:'Open' });
ok('employer edited job khud publish nahi kar sakta', r.ok === false);
r = call('portalAdmin', { token:'ownertok' });
ok('owner approval queue me edited job hai', r.ok && (r.employerJobs||[]).some(j=>j.id===jobId && j.status==='Pending Review' && j.title==='Senior Sales Executive'));
call('updateJobPostingStatus', { token:'ownertok', id:jobId, status:'Approved' });
r = call('updateJobPostingStatus', { token:'ownertok', id:jobId, status:'Open' });
r = call('listJobPostings');
ok('owner re-approve ke baad nayi detail ke saath live', r.jobs.some(j=>j.id===jobId && j.title==='Senior Sales Executive' && j.location==='Gurugram'));

/* khali title/location reject, purani detail safe */
r = call('updateMyJobPosting', { token:'clienttok', id:jobId, data:{ title:'', location:'' } });
ok('khali title/location edit reject', r.ok === false, JSON.stringify(r).slice(0,160));
r = call('listMyJobPostings', { token:'clienttok' });
ok('reject edit ke baad job unchanged Open', r.jobs.find(j=>j.id===jobId).title === 'Senior Sales Executive' && r.jobs.find(j=>j.id===jobId).status === 'Open');

/* draft edit saveDraft par Draft hi rahe, submit-edit par review */
r = call('postJob', { token:'clienttok', data:{ company:'Edit Test Co', title:'Telecaller', location:'Delhi', saveDraft:'1' } });
const draftId = r.job.id;
r = call('updateMyJobPosting', { token:'clienttok', id:draftId, data:{ title:'Telecaller (Hindi)', location:'Delhi', saveDraft:'1' } });
ok('draft edit + saveDraft -> Draft', r.ok && r.status === 'Draft' && r.job.title === 'Telecaller (Hindi)', JSON.stringify(r).slice(0,200));
r = call('updateMyJobPosting', { token:'clienttok', id:draftId, data:{ title:'Telecaller (Hindi)', location:'Noida' } });
ok('draft edit submit -> Pending Review', r.ok && r.status === 'Pending Review');

/* na-mili job */
r = call('updateMyJobPosting', { token:'clienttok', id:'no-such-job', data:{ title:'X', location:'Delhi' } });
ok('na-mili job edit reject', r.ok === false);

/* frontend wiring (static) */
const html = fs.readFileSync(__dirname + '/../ai-hub.html', 'utf8');
ok('frontend Edit button Manage Jobs card me', html.includes('data-job-edit'));
ok('frontend updateMyJobPosting call', html.includes('api("updateMyJobPosting"'));
ok('frontend cancel edit button', html.includes('id="cancelEditBtn"'));
ok('frontend Under Review note on edit', /will move to Under Review/.test(html));

console.log('\n' + pass + ' pass, ' + fail + ' fail');
if (fail) { console.log('FAILS:', fails.join(' | ')); process.exit(1); }
