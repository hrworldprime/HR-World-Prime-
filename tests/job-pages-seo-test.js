// Per-job Google pages SEO test — count, schema, source-leak, canonical,
// inactive apply band, sitemap. Run: node tests/job-pages-seo-test.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const BASE = 'https://hrworldprime.github.io/HR-World-Prime-/';
const jobs = JSON.parse(fs.readFileSync(path.join(root, '..', 'hwp-ai-hub-react', 'src', 'data', 'jobs.json'), 'utf8'));
const openings = fs.readFileSync(path.join(root, 'job-openings.html'), 'utf8');
const JOB_IDS = JSON.parse(openings.match(/const JOB_IDS=(\[.*?\]);/s)[1]);
const JOB_CODES = JSON.parse(openings.match(/const JOB_CODES=(\[.*?\]);/s)[1]);
jobs.forEach((j, i) => { j.trueCode = JOB_CODES[i]; });
let pass = 0, fail = 0;
const t = (n, c) => { c ? pass++ : fail++; console.log((c ? 'PASS' : 'FAIL') + ' ' + n); };

const files = fs.readdirSync(path.join(root, 'jobs')).filter(f => /^HWP\d{8}\.html$/.test(f));
t('391 job pages', files.length === 391 && jobs.length === 391);
t('every Job ID from job-openings.html has a page', JOB_CODES.every(c => files.includes(c + '.html')));
t('no extra/stale job pages', files.every(f => JOB_CODES.includes(f.replace('.html', ''))));

const ENUM = ['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'TEMPORARY', 'INTERN', 'VOLUNTEER', 'PER_DIEM', 'OTHER'];
let schemaOk = 0, leak = 0, canonOk = 0, applyOk = 0, inactiveOk = 0, enumOk = 0, dateOk = 0, remoteOk = 0, panIndia = 0, headerOk = 0;
for (const j of jobs) {
  const html = fs.readFileSync(path.join(root, 'jobs', j.trueCode + '.html'), 'utf8');
  const active = j.status === 'Active';
  if ((j.sourceUrl && html.includes(j.sourceUrl)) || html.includes(j.legacyId) ||
      /linkedin\.com\/jobs|naukri\.com\/job|indeed\.com\/viewjob|sourceNote|sourceUrl/i.test(html)) leak++;
  if (/pan india/i.test(html)) panIndia++;
  if (html.includes(`<link rel="canonical" href="${BASE}jobs/${j.trueCode}.html">`)) canonOk++;
  if (html.includes('HWP <em>AI HUB</em>') && !html.includes('>HR WORLD PRIME<')) headerOk++;
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  const posting = ld['@graph'].find(x => x['@type'] === 'JobPosting');
  if (active) {
    if (html.includes(`href="../job-openings.html?job=${j.trueCode}"`)) applyOk++;
    if (posting && posting.title && posting.description && !/<[a-z]+>/i.test(posting.description) &&
        posting.identifier.value === j.trueCode && posting.directApply === false &&
        posting.hiringOrganization.name && posting.jobLocation.address.addressCountry === 'IN') schemaOk++;
    if (!posting.employmentType || ENUM.includes(posting.employmentType)) enumOk++;
    if (!posting.datePosted || /^\d{4}-\d{2}-\d{2}$/.test(posting.datePosted)) dateOk++;
    if (posting.jobLocationType !== 'TELECOMMUTE' ||
        (posting.applicantLocationRequirements && posting.applicantLocationRequirements.name === 'India')) remoteOk++;
  } else {
    if (!posting && html.includes('badge-inactive') && html.includes('Applications Closed') &&
        html.includes('<meta name="robots" content="noindex, follow">') &&
        !html.includes(`job-openings.html?job=${j.trueCode}`)) inactiveOk++;
  }
}
const activeCount = jobs.filter(j => j.status === 'Active').length;
const inactiveCount = jobs.length - activeCount;
t(`source leak 0 (sourceUrl/legacyId/job-board URL)`, leak === 0);
t('Pan India kahin nahi', panIndia === 0);
t('canonical sahi sab pages par', canonOk === 391);
t('header sirf HWP AI HUB', headerOk === 391);
t(`active ${activeCount} pages: JobPosting schema valid (title/description/identifier/org/location)`, schemaOk === activeCount);
t('employmentType schema enum hi hai', enumOk === activeCount);
t('datePosted format sahi ya omitted (invent nahi)', dateOk === activeCount);
t('remote schema TELECOMMUTE + India requirement', remoteOk === activeCount);
t(`active apply button sahi Job ID ke saath`, applyOk === activeCount);
t(`inactive ${inactiveCount} pages: badge + apply band + schema removed + noindex`, inactiveOk === inactiveCount);

const smJobs = fs.readFileSync(path.join(root, 'sitemap-jobs.xml'), 'utf8');
const smMain = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
const activeCodes = jobs.filter(j => j.status === 'Active').map(j => j.trueCode);
const inactiveCodes = jobs.filter(j => j.status !== 'Active').map(j => j.trueCode);
t('sitemap-jobs.xml 388 URLs (387 active jobs + job-openings, inactive bahar)', (smJobs.match(/<loc>/g) || []).length === 388 &&
  activeCodes.every(c => smJobs.includes(`${BASE}jobs/${c}.html`)) &&
  inactiveCodes.every(c => !smJobs.includes(`${BASE}jobs/${c}.html`)));
t('main sitemap.xml 627 URLs (238 purane + 387 active job pages + privacy + terms)',
  (smMain.match(/<loc>/g) || []).length === 627 &&
  smMain.includes(`${BASE}privacy-policy.html`) && smMain.includes(`${BASE}terms.html`) &&
  activeCodes.every(c => smMain.includes(`${BASE}jobs/${c}.html`)) &&
  inactiveCodes.every(c => !smMain.includes(`${BASE}jobs/${c}.html`)));
const titles = files.map(f => (fs.readFileSync(path.join(root, 'jobs', f), 'utf8').match(/<title>(.*?)<\/title>/s) || [])[1]);
t('sab 391 titles unique', new Set(titles).size === 391);
t('job-openings.html me Option A dynamic title/meta/schema script', openings.includes('dynamic-job-seo-21dec'));
const robots = fs.readFileSync(path.join(root, 'robots.txt'), 'utf8');
t('robots.txt dono sitemap lines', robots.includes(`Sitemap: ${BASE}sitemap.xml`) && robots.includes(`Sitemap: ${BASE}sitemap-jobs.xml`));

console.log(pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
