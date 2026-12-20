// Lead conversion regression test — enquiry form, contact routes, profile consistency
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL:', name)); };
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

for (const f of ['contact.html', 'hire-staff.html']) {
  const s = read(f);
  ok(f + ' enquiry form', s.includes('id="hwpEnquiry"'));
  ok(f + ' form validation', s.includes('Please fill your name, city and role'));
  ok(f + ' whatsapp route', s.includes('wa.me/918700722831?text='));
  ok(f + ' employer route', s.includes('ai-hub.html#company'));
  ok(f + ' candidate route', s.includes('ai-hub.html#apply'));
  ok(f + ' email route', s.includes('mailto:careers.hrworldprime@outlook.in'));
  ok(f + ' no old number', !s.includes('9625212409'));
}
const hub = read('ai-hub.html');
ok('hub hash company', hub.includes('hash === "company"'));
ok('hub hash apply', hub.includes('"apply", "jobs"'));
ok('hub company register api', hub.includes('submitCompanyRegistration'));
ok('hub candidate form bind', hub.includes('bindCandidateForm'));
ok('hub duplicate submit guard', /btn\.disabled = true/.test(hub));
const css = read('seo.css');
ok('enquiry css', css.includes('.enquiry input'));
ok('enquiry mobile', css.includes('@media(max-width:640px){.enquiry .row'));
const rec = read('COMPANY-PROFILE-RECORD.md');
ok('profile record number', rec.includes('8700722831'));
ok('profile record no fake address', !/Sector \d|PIN|pincode/i.test(rec));
// internal links resolve
for (const f of fs.readdirSync(root).filter(x => x.endsWith('.html'))) {
  const s = read(f);
  for (const m of s.matchAll(/href="([a-z0-9-]+\.html)(#[a-zA-Z]+)?"/g))
    ok(f + ' -> ' + m[1], fs.existsSync(path.join(root, m[1])));
}
console.log(`lead-conversion: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
