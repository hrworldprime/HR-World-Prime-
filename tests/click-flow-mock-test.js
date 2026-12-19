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
const b64 = s => Buffer.from(s).toString('base64');
const pdf = { fileName: 'my-book.pdf', mimeType: 'application/pdf', base64: b64('%PDF-fake-book-content') };
const cover = { fileName: 'cover.jpg', mimeType: 'image/jpeg', base64: '/9j/4GZha2UtanBlZw==' };

/* ---- HWP Books upload -> approval -> live listing ---- */
let r = call('listStoreBooks');
ok('store empty before any book', r.ok && r.books.length === 0);
r = call('submitBookAuthor', { data: { authorName: 'Test Author', bookTitle: 'Test Book One', whatsapp: '9876543210', price: 499, description: 'A test book.', bookFile: pdf, coverFile: cover } });
ok('author upload saves', r.ok === true && !r.duplicate, JSON.stringify(r));
const bookId = r.id;
ok('book+cover saved to Drive', driveFiles.length === 2);
ok('book file private (no sharing)', driveFiles[0].sharing === null);
ok('cover link-viewable for listing', driveFiles[1].sharing === 'ANYONE_WITH_LINK/VIEW');
ok('owner notified by mail', mails.some(m => m.subject.includes('Test Book One')));
r = call('listStoreBooks');
ok('NOT public before owner approval', r.books.length === 0);
r = call('submitBookAuthor', { data: { authorName: 'Test Author', bookTitle: 'Test Book One', whatsapp: '9876543210', price: 599 } });
ok('duplicate updates, no second row', r.ok && r.duplicate && sheets.BookAuthors.rows.length === 2);
r = call('submitBookAuthor', { data: { authorName: 'Bad File', bookTitle: 'Bad Book', whatsapp: '9876543211', bookFile: { fileName: 'x.exe', mimeType: 'application/octet-stream', base64: b64('x') } } });
ok('wrong book type rejected clearly', r.ok === false && /PDF, EPUB or Word/.test(r.error), JSON.stringify(r));
r = call('submitBookAuthor', { data: { authorName: 'Bad Cover', bookTitle: 'Bad Cover Book', whatsapp: '9876543212', bookFile: pdf, coverFile: { fileName: 'c.gif', mimeType: 'image/gif', base64: b64('x') } } });
ok('wrong cover type rejected, nothing saved', r.ok === false && /JPG, PNG or WEBP/.test(r.error) && sheets.BookAuthors.rows.length === 2);
r = call('submitBookAuthor', { data: { authorName: 'Big', bookTitle: 'Big Book', whatsapp: '9876543213', bookFile: { fileName: 'big.pdf', mimeType: 'application/pdf', base64: 'A'.repeat(14000001) } } });
ok('oversize book rejected clearly', r.ok === false && /under 10 MB/.test(r.error));
r = call('submitBookAuthor', { data: { authorName: 'No File Author', bookTitle: 'No File Book', whatsapp: '9876543214' } });
ok('author without file still saves (WhatsApp route)', r.ok === true);
const noFileId = r.id;

/* owner session: seed session row directly */
sandbox.sheet_('Sessions').appendRow(['ownertoken', 'info.hrwprime@gmail.com', 'owner', Date.now() + 3600000, new Date().toISOString()]);
r = call('updateBookAuthorStatus', { token: 'ownertoken', id: noFileId, status: 'Listed' });
ok('cannot list book without book file', r.ok === false && /not uploaded/.test(r.error), JSON.stringify(r));
r = call('updateBookAuthorStatus', { token: 'wrongtoken', id: bookId, status: 'Listed' });
ok('non-owner cannot approve/list', r.ok === false);
r = call('updateBookAuthorStatus', { token: 'ownertoken', id: bookId, status: 'Listed' });
ok('owner approve & list works', r.ok === true && r.status === 'Listed', JSON.stringify(r));
r = call('listStoreBooks');
ok('book live in store after approval', r.books.length === 1 && r.books[0].bookTitle === 'Test Book One');
ok('Pay Now link has author price 599 (updated)', /am=599\.00/.test(r.books[0].payLink), r.books[0].payLink);
ok('pay link UPI id correct', r.books[0].payLink.includes('pa=8700722831@nyes'));
ok('cover shown in listing', /drive\.google\.com\/thumbnail/.test(r.books[0].coverFileLink));
const pub = JSON.stringify(r.books);
ok('no book file link leak to public', !pub.includes('/file/d/'));
ok('no author WhatsApp leak to public', !pub.includes('9876543210'));
r = call('updateBookAuthorStatus', { token: 'ownertoken', id: bookId, status: 'Under Review' });
r = call('listStoreBooks');
ok('unlist removes from store', r.books.length === 0);

/* ---- core flows still connected ---- */
r = call('submitCandidate', { data: { name: 'Cand One', phone: '9812345678', email: 'cand@example.com', location: 'Delhi', profile: 'Sales' } });
ok('candidate registration saves', r.ok === true, JSON.stringify(r));
r = call('submitCompanyRegistration', { data: { company: 'XYZ Test Co', contactPerson: 'Boss', designation: 'Founder', phone: '9812345679', email: 'boss@xyztest.example', location: 'Gurugram', industry: 'Retail', termsAccepted: 'on' } });
ok('company registration saves', r.ok === true, JSON.stringify(r));
r = call('listJobs');
ok('public jobs list responds', r.ok === true);
r = call('listJobPostings');
ok('live job postings responds', r.ok === true);
r = call('requestOtp', { identifier: '8700722831' });
ok('OTP request responds (system unchanged)', r.ok === true, JSON.stringify(r));
r = call('verifyOtp', { identifier: '8700722831', otp: '000000' });
ok('wrong OTP rejected clearly', r.ok === false);
r = call('jobAlertSubscribe', { data: { email: 'alert@example.com', role: 'Sales', city: 'Delhi' } });
ok('job alert subscribe saves', r.ok === true, JSON.stringify(r));
r = call('unknownActionXYZ');
ok('unknown action gives clear error', r.ok === false && !!r.error);

console.log(`\nRESULT: ${pass} PASS / ${fail} FAIL`);
if (fails.length) console.log('Failed:', fails.join(' | '));
process.exit(fail ? 1 : 0);
