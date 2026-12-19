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
const cover = { fileName: 'cover.jpg', mimeType: 'image/jpeg', base64: b64('fake-jpeg') };


/* ---- HWP Books Store master flow ---- */
let r=call('listBooksPublic',{data:{}});
ok('public books list',r.ok&&r.books.length>=1,JSON.stringify(r).slice(0,300));
ok('own book shelf ours',r.books.some(b=>b.shelf==='ours'));
ok('no price leak public',!JSON.stringify(r.books).includes('299')&&!('price' in r.books[0]));
r=call('listBookCategories');
ok('categories seeded 10',r.ok&&(r.categories||[]).length===10,JSON.stringify(r).slice(0,200));
r=call('registerBookUser',{data:{fullName:'Reader One',email:'reader@example.com',mobile:'9812345680',termsAccepted:true,privacyAccepted:true}});
ok('book user register',r.ok===true,JSON.stringify(r));
r=call('registerBookUser',{data:{fullName:'Reader One',email:'reader@example.com',mobile:'9812345680',termsAccepted:true,privacyAccepted:true}});
ok('duplicate register blocked',r.ok===false,JSON.stringify(r));
r=call('registerBookUser',{data:{fullName:'Bad',email:'bad@example.com',mobile:'9812345681',password:'secret',termsAccepted:true,privacyAccepted:true}});
ok('password rejected never stored',r.ok===false,JSON.stringify(r));
sandbox.sheet_('Sessions').appendRow(['booktoken','reader@example.com','bookuser',Date.now()+3600000,new Date().toISOString()]);
sandbox.sheet_('Sessions').appendRow(['ownertoken2','info.hrwprime@gmail.com','owner',Date.now()+3600000,new Date().toISOString()]);
r=call('me',{token:'booktoken'}); ok('me bookuser role',r.ok&&r.role==='bookuser',JSON.stringify(r));
let books=call('listBooksPublic',{data:{}}).books; const bid=books[0].id;
r=call('cartAdd',{token:'booktoken',data:{bookId:bid,quantity:1}}); ok('cart add',r.ok===true,JSON.stringify(r));
r=call('cartList',{token:'booktoken'}); ok('cart list no price',r.ok&&!JSON.stringify(r).includes('299'),JSON.stringify(r).slice(0,300));
r=call('checkoutStoreOrder',{token:'booktoken',data:{name:'Reader One',email:'reader@example.com',phone:'9812345680',country:'India',clientOrderKey:'key1'}});
ok('checkout pending + paylink',r.ok&&/upi:\/\//.test(r.payLink||r.upiLink||''),JSON.stringify(r).slice(0,300));
const oid=r.orderId||(r.order&&r.order.id);
let r2=call('checkoutStoreOrder',{token:'booktoken',data:{name:'Reader One',email:'reader@example.com',phone:'9812345680',country:'India',clientOrderKey:'key1'}});
ok('duplicate checkout same order',(r2.orderId||(r2.order&&r2.order.id))===oid,JSON.stringify(r2).slice(0,200));
r=call('myLibrary',{token:'booktoken'}); ok('library empty before verify',r.ok&&(r.library||r.books||[]).length===0,JSON.stringify(r).slice(0,200));
r=call('submitStorePaymentProof',{token:'booktoken',data:{orderId:oid,utr:'UTR123456789'}}); ok('utr proof pending',r.ok===true,JSON.stringify(r));
r=call('verifyStorePayment',{token:'booktoken',data:{orderId:oid}}); ok('bookuser cannot verify',r.ok===false);
r=call('verifyStorePayment',{token:'ownertoken2',data:{orderId:oid,paymentRef:'UTR123456789'}}); ok('owner verify',r.ok===true,JSON.stringify(r));
r=call('verifyStorePayment',{token:'ownertoken2',data:{orderId:oid,paymentRef:'UTR123456789'}}); ok('reverify idempotent',r.ok===true);
ok('accounts credited once',(sheets.Accounts?sheets.Accounts.rows:[]).filter(x=>String(x.join()).includes('store-order:')).length===1);
r=call('myLibrary',{token:'booktoken'}); ok('library after verify',r.ok&&(r.library||r.books||[]).length===1,JSON.stringify(r).slice(0,300));
r=call('adminBooks',{token:'ownertoken2'}); ok('admin books stats',r.ok===true,JSON.stringify(r).slice(0,200));
r=call('saveStoreBook',{token:'ownertoken2',data:{title:'Owner Draft Book',author:'Nidhi Tanwar',category:'Career Development',format:'eBook',price:199,publicationStatus:'Draft',listingStatus:'Not Listed',shelf:'ours'}});
ok('owner add draft book',r.ok===true,JSON.stringify(r));
r=call('listBooksPublic',{data:{search:'Owner Draft'}}); ok('draft not public',r.ok&&r.books.length===0);
r=call('supportSubmit',{token:'booktoken',data:{subject:'Help',message:'Help chahiye'}}); ok('support submit alias',r.ok===true,JSON.stringify(r));
console.log(`\nRESULT: ${pass} PASS / ${fail} FAIL`);
if(fails.length)console.log('Failed:',fails.join(' | '));
process.exit(fail?1:0);
