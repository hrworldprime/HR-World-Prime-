/* AI Matching System test (21 Dec): engine scoring + wiring checks.
 * Sample data sirf test me hai, live CRM me kuch nahi jata. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const backend = fs.readFileSync(path.join(root, 'backend/Code.gs'), 'utf8');
const hub = fs.readFileSync(path.join(root, 'ai-hub.html'), 'utf8');
const jobs = fs.readFileSync(path.join(root, 'job-openings.html'), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name); }
}
// Engine extract + stubs
global.clean_ = (v, m) => String(v == null ? '' : v).trim().slice(0, m || 500);
global.normEmail_ = v => String(v || '').trim().toLowerCase();
global.normPhone_ = v => { let d = String(v || '').replace(/\D/g, ''); if (d.length === 12) d = d.slice(2); return /^[6-9]\d{9}$/.test(d) ? d : ''; };
global.PropertiesService = { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) };
const start = backend.indexOf('var MATCH_RESULT_FIELDS');
const end = backend.indexOf('function matchAutoForCandidate_');
eval(backend.slice(start, end));
const job = matchJobNorm_({ jobKey: 'posting:TEST1', jobId: 'HWP00000001', title: 'HR Executive',
  company: 'TEST Co', location: 'Delhi', mode: 'On-site', type: 'Full-time',
  skills: 'Recruitment, Screening, Excel, Communication', qualification: 'Graduate',
  experience: '1-3 years', salary: '3-4 LPA', industry: 'Human Resources', category: 'HR',
  notice: '30 days', languages: 'English, Hindi', description: 'Hiring and communication', status: 'Open' });
const strong = matchCandProfile_({ id: 'TESTC1', name: 'TEST Candidate', email: 'test@example.com',
  phone: '9876543210', location: 'Delhi', preferredLocation: 'Delhi', profile: 'HR Executive',
  currentTitle: 'HR Executive', industry: 'Human Resources',
  skills: 'Recruitment, Screening, Excel, Communication', qualification: 'B.Com Graduate',
  experience: '2 years', expectedSalary: '3.5 LPA', noticePeriod: '15 days',
  preferredMode: 'On-site', employmentType: 'Full-time', communicationSkills: 'English, Hindi',
  status: 'New', resumeLink: 'x' });
const r1 = matchScore_(strong, job, matchWeights_());
ok('strong candidate scores 80+', r1.score >= 80);
ok('matched explanation present', r1.matched.length >= 5);
const weak = matchCandProfile_(Object.assign({}, strong, { skills: 'Cooking', location: 'Mumbai',
  preferredLocation: 'Mumbai', profile: 'Chef', experience: '0 years',
  expectedSalary: '12 LPA', noticePeriod: '90 days' }));
const r2 = matchScore_(weak, job, matchWeights_());
ok('weak candidate capped by mandatory gap', r2.score <= 59 && r2.mandatoryMissing.length > 0);
ok('missing explanation present', r2.missing.length > 0);
const changed = matchCandProfile_(Object.assign({}, weak, {
  skills: 'Recruitment, Screening, Excel, Communication', location: 'Delhi',
  preferredLocation: 'Delhi', profile: 'HR Executive', experience: '2 years' }));
ok('score changes when profile changes', matchScore_(changed, job, matchWeights_()).score > r2.score);
ok('salary monthly to LPA', matchSalaryLpa_('25000 per month').min === 3);
ok('undisclosed salary is null, not guessed', matchSalaryLpa_('Package not disclosed') === null);
ok('weights configurable keys', Object.keys(matchWeights_()).length === 9);
// Wiring
ok('backend actions registered', ['matchDashboard','matchForJob','matchForCandidate','matchAction',
  'matchSetWeights','matchMyJobs','getMyJobMatches'].every(a => backend.includes("case '" + a + "'")));
ok('recruiter actions role-gated', backend.includes("case 'matchDashboard': return json_(withAuth_(req, ['owner','hr','freelancer']"));
ok('weights owner only', backend.includes("case 'matchSetWeights': return json_(withAuth_(req, ['owner']"));
ok('match persistence tabs', backend.includes('MatchResults: MATCH_RESULT_FIELDS'));
ok('auto match on publish', backend.includes('matchAutoForPosting_(j.id)') && backend.includes('matchAutoForPosting_(id)'));
ok('auto recalc on profile update', backend.includes('matchAutoForCandidate_(s.email)'));
ok('recruiter tab in hub', hub.includes('data-tab="aimatching"') && hub.includes('id="tab-aimatching"'));
ok('shortlist/save/contact/reject actions', ['Shortlisted','Saved','Contacted','Rejected']
  .every(a => hub.includes("'" + a + "'")));
ok('candidate recommendations panel', jobs.includes('id="matchReco"') && jobs.includes('getMyJobMatches'));
ok('candidate missing criteria shown', jobs.includes("Missing: '+esc(m.missing.join"));
ok('no Pan India in matching UI', !/AI Matching[^<]*Pan India/.test(hub));
console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
