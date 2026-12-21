// ATS internal gate regression (21 Dec): public band, candidate paid / owner / HR only
const fs = require('fs'), path = require('path');
const ats = fs.readFileSync(path.join(__dirname, '..', 'ats-resume-builder.html'), 'utf8');
const hub = fs.readFileSync(path.join(__dirname, '..', 'ai-hub.html'), 'utf8');
const jobs = fs.readFileSync(path.join(__dirname, '..', 'job-openings.html'), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } }

ok('tool hidden by default CSS', ats.includes('#atsTool{display:none}') && ats.includes('body.ats-unlocked #atsTool{display:block}'));
ok('lock section present', ats.includes('id="atsGate"') && ats.includes('Checking your account access'));
ok('hero public Build button removed', !ats.includes('>Build My Resume</a>'));
ok('hero account route', ats.includes('Open Candidate Account') && ats.includes('after registration and plan activation'));
ok('no free builder claim', !ats.includes('free resume builder'));
ok('no price/UPI on lock page hero', !/₹99|₹399|8700722831@/.test(ats.split('id="atsTool"')[0].split('<main>')[1] || ''));
ok('gate verifies candidate plan backend', ats.includes("action:'getCandidatePlan'") && ats.includes('p.paidActive') && ats.includes('p.pro&&p.pro.active'));
ok('gate verifies owner/hr backend', ats.includes("action:'me'") && ats.includes("d.role==='owner'||d.role==='hr'"));
ok('ai-hub footer public ATS link removed', !hub.includes('<li><a href="ats-resume-builder.html">ATS Resume Builder</a></li>'));
ok('owner share = candidate account link', hub.includes('ATS_ACCOUNT_URL') && hub.includes('build your ATS resume inside your candidate account'));
ok('candidate benefit ATS link paid-gated', jobs.includes("paid?") && jobs.includes('Open ATS Builder') && jobs.includes('Unlock with ₹99/month'));
ok('owner/hr tab still present', hub.includes('id="atsTab"') && hub.includes('session.role !== "owner" && session.role !== "hr"'));

// DOM-stub click/flow test: gate script with mocked backend
const gateJs = ats.split('/* ATS internal gate')[1].split('</script>')[0];
async function runGate({ applyToken, session, planResp, meResp }) {
  const classes = new Set();
  const msgEl = { textContent: '' };
  global.document = {
    body: { classList: { add: c => classes.add(c), contains: c => classes.has(c) } },
    getElementById: id => (id === 'atsGateMsg' ? msgEl : null),
  };
  global.sessionStorage = { getItem: k => k === 'hwp_apply_token' ? (applyToken || null)
    : k === 'hwpSession' ? (session ? JSON.stringify(session) : null) : null };
  global.window = {};
  global.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    const resp = body.action === 'getCandidatePlan' ? planResp : meResp;
    return { json: async () => resp };
  };
  eval('(function(){' + gateJs.split('*/')[1] + '})()');
  await new Promise(r => setTimeout(r, 30));
  return { unlocked: classes.has('ats-unlocked'), msg: msgEl.textContent };
}
(async () => {
  let r = await runGate({}); // public, no login
  ok('public visitor locked', !r.unlocked && r.msg.includes('after registration and payment'));
  r = await runGate({ applyToken: 'tok', planResp: { ok: true, plan: { paidActive: false, pro: { active: false } } } });
  ok('registered unpaid candidate locked', !r.unlocked);
  r = await runGate({ applyToken: 'tok', planResp: { ok: true, plan: { paidActive: true, pro: { active: false } } } });
  ok('paid candidate unlocked', r.unlocked);
  r = await runGate({ applyToken: 'tok', planResp: { ok: true, plan: { paidActive: false, pro: { active: true } } } });
  ok('AI Pro candidate unlocked', r.unlocked);
  r = await runGate({ session: { token: 't', role: 'owner' }, meResp: { ok: true, role: 'owner' } });
  ok('owner unlocked', r.unlocked);
  r = await runGate({ session: { token: 't', role: 'hr' }, meResp: { ok: true, role: 'hr' } });
  ok('HR unlocked', r.unlocked);
  r = await runGate({ session: { token: 't', role: 'freelancer' }, meResp: { ok: true, role: 'freelancer' } });
  ok('freelancer locked', !r.unlocked);
  r = await runGate({ session: { token: 'bad', role: 'owner' }, meResp: { ok: false, error: 'x' } });
  ok('fake owner session locked (backend verify)', !r.unlocked);
  console.log(`\n${pass}/${pass + fail} PASS`);
  process.exit(fail ? 1 : 0);
})();
