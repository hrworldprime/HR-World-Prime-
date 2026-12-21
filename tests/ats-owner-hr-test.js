// ATS tool Owner + HR Team account tab regression (21 Dec)
const fs = require('fs'), path = require('path');
const hub = fs.readFileSync(path.join(__dirname, '..', 'ai-hub.html'), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } }

ok('ATS tab button in CRM tabs', hub.includes('<button data-tab="ats" id="atsTab" class="hidden">ATS Resume Builder</button>'));
ok('ATS tab panel + iframe', hub.includes('id="tab-ats"') && hub.includes('id="atsToolFrame"'));
ok('panel buttons open/share/copy', ['atsOpenBtn', 'atsShareBtn', 'atsCopyLinkBtn'].every(id => hub.includes('id="' + id + '"')));
ok('owner tabs include ats', /const OWNER_TABS = \[[^\]]*"ats"/.test(hub));
ok('hr allowed tabs include ats', hub.includes('session.role === "hr") return ["candidates","aimatching","jobs","institutes","ats",'));
ok('freelancer allowed tabs exclude ats', hub.includes('session.role === "freelancer") return ["candidates","aimatching","jobs","report","attendance","incentives","teamdash"];'));
ok('tab visibility owner+hr only', hub.includes('$("atsTab").classList.toggle("hidden", !(isOwner || session.role === "hr"))'));
ok('showTab loads tool', hub.includes('if (tab === "ats") loadAtsTool();'));
ok('load guard owner+hr', hub.includes('session.role !== "owner" && session.role !== "hr"'));
ok('share text candidate account link only', hub.includes('build your ATS resume inside your candidate account after plan activation: " + ATS_ACCOUNT_URL'));
ok('no Pan India in ATS panel', !hub.split('id="tab-ats"')[1].split('id="tab-clients"')[0].includes('Pan India'));

// DOM-stub click test: extract ATS tab JS and run it
const js = hub.split('/* ===== ATS Resume Builder — Owner + HR Team account tab (21 Dec) ===== */')[1]
  .split('/* ===== Owner Security Centre')[0];
const els = {};
function el(id) {
  if (!els[id]) els[id] = { id, attrs: {}, textContent: '', onclick: null,
    getAttribute(k) { return this.attrs[k] || null; },
    setAttribute(k, v) { this.attrs[k] = v; } };
  return els[id];
}
global.$ = el;
global.showMsg = (box, text) => { box.textContent = text; };
let opened = [];
global.window = { open: (u) => opened.push(u) };
Object.defineProperty(global, 'navigator', { value: { clipboard: { writeText: async (t) => { global.__copied = t; } } }, configurable: true });

global.session = { role: 'hr' };
eval(js);
loadAtsTool();
ok('HR click loads iframe tool', el('atsToolFrame').attrs.src === 'ats-resume-builder.html#atsTool');
el('atsToolFrame').onload();
ok('ready message shown', el('atsTabMsg').textContent.includes('ATS Resume Builder ready'));
el('atsOpenBtn').onclick();
ok('open full screen click', opened[0].endsWith('ats-resume-builder.html#atsTool'));
el('atsShareBtn').onclick();
ok('share click WhatsApp with account link only', opened[1].startsWith('https://wa.me/?text=') && decodeURIComponent(opened[1]).includes('job-openings.html') && !decodeURIComponent(opened[1]).includes('ats-resume-builder'));
(async () => {
  await el('atsCopyLinkBtn').onclick();
  ok('copy link click', (global.__copied || '').endsWith('job-openings.html'));
  // freelancer guard: fresh frame, role freelancer -> no load
  delete els.atsToolFrame;
  global.session = { role: 'freelancer' };
  loadAtsTool();
  ok('freelancer cannot load ATS tab tool', !el('atsToolFrame').attrs.src);
  global.session = { role: 'owner' };
  loadAtsTool();
  ok('owner click loads iframe tool', el('atsToolFrame').attrs.src === 'ats-resume-builder.html#atsTool');
  console.log(`\n${pass}/${pass + fail} PASS`);
  process.exit(fail ? 1 : 0);
})();
