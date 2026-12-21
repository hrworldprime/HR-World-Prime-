// Regression: "Pan India" screen par nahi, purani "first job free" copy nahi,
// Last Reviewed stamp sirf asal CRM date par (Nidhi rules, 2026-12-21).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL', m)); };
for (const f of fs.readdirSync(root).filter(f => f.endsWith('.html') && f !== 'ai-hub.html' && f !== 'job-openings.html')) {
  const t = fs.readFileSync(path.join(root, f), 'utf8');
  ok(!/pan[ -]india/i.test(t), f + ' me Pan India bacha');
  ok(!/first job (post )?is free|post (your|the|their) first job free/i.test(t), f + ' me purani first-job-free copy');
}
for (const f of ['llms.txt', 'llms-full.txt']) {
  const t = fs.readFileSync(path.join(root, f), 'utf8');
  ok(!/pan[ -]india/i.test(t), f + ' me Pan India bacha');
  ok(!/first job free/i.test(t), f + ' me purani first-job-free copy');
}
// ai-hub.html: sirf JS keyword matching me "pan india" reh sakta hai (user search), screen copy me nahi
const hub = fs.readFileSync(path.join(root, 'ai-hub.html'), 'utf8');
ok((hub.match(/pan india/gi) || []).length <= 2, 'ai-hub screen copy me Pan India');
// Last Reviewed: jobs.json date wale pages par stamp, bina date wale par nahi
const jobs = JSON.parse(fs.readFileSync(path.join(root, '..', 'hwp-ai-hub-react', 'src', 'data', 'jobs.json'), 'utf8'));
const openings = fs.readFileSync(path.join(root, 'job-openings.html'), 'utf8');
const codes = JSON.parse(openings.match(/const JOB_CODES=(\[.*?\]);/s)[1]);
jobs.forEach((j, i) => {
  const page = fs.readFileSync(path.join(root, 'jobs', codes[i] + '.html'), 'utf8');
  const stamped = page.includes('<span>Last Reviewed</span>');
  ok(stamped === !!j.lastReviewedAt, codes[i] + ' stamp/date mismatch');
});
console.log(`copy-rules-21dec: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
