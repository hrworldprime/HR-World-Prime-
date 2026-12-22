// HWP AI HUB — per-job Google pages generator (live-ready, no deploy).
// Reads React jobs.json + verifies Job IDs against job-openings.html
// (JOB_IDS legacy order == jobs.json order; JOB_CODES = true public codes).
// SOURCE RULE: sourceUrl / sourceNote / legacyId NEVER go on a public page.
// Usage: node scripts/generate-job-pages.mjs [path-to-jobs.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://hrworldprime.github.io/HR-World-Prime-/';
const jobsJsonPath = process.argv[2] || path.join(root, '..', 'hwp-ai-hub-react', 'src', 'data', 'jobs.json');
const jobs = JSON.parse(fs.readFileSync(jobsJsonPath, 'utf8'));
const openings = fs.readFileSync(path.join(root, 'job-openings.html'), 'utf8');
const JOB_IDS = JSON.parse(openings.match(/const JOB_IDS=(\[.*?\]);/s)[1]);
const JOB_CODES = JSON.parse(openings.match(/const JOB_CODES=(\[.*?\]);/s)[1]);

if (jobs.length !== JOB_IDS.length || jobs.length !== JOB_CODES.length)
  throw new Error(`Count mismatch: jobs.json=${jobs.length} JOB_IDS=${JOB_IDS.length} JOB_CODES=${JOB_CODES.length}`);
let remapped = 0;
jobs.forEach((j, i) => {
  if (j.legacyId !== JOB_IDS[i]) throw new Error(`Order mismatch at ${i}: ${j.legacyId} vs ${JOB_IDS[i]}`);
  if (j.code !== JOB_CODES[i]) remapped++;
  j.code = JOB_CODES[i]; // html is the truth for public Job ID
});
console.log(`Verified ${jobs.length} jobs vs job-openings.html (order 100%, ${remapped} codes remapped from legacy format)`);

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clean = s => String(s ?? '')
  .replace(/(?:Rs\.?|₹|INR)\s?[\d,]+(?:\s?[-–]\s?[\d,]+)?\s?(?:LPA|per month|\/month|monthly|per annum|p\.a\.)?|\b\d+(?:\.\d+)?\s?[-–]\s?\d+(?:\.\d+)?\s?LPA\b|\b\d+(?:\.\d+)?\s?LPA\b/gi, '')
.replace(/[^;.]*\(internal CRM use only[^)]*\)\.?/gi,'')
 .replace(/[^;.]*\b(?:job\s+)?posted\s+(?:directly\s+)?by\s+[^;.]*?\s+on\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)(?:\.com)?\b[^;.]*[;.]?/gi,'')
 .replace(/[^;.]*\bhiring\s+directly\s+(?:via|through|on)\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\b[^;.]*[;.]?/gi,'')
 .replace(/[^;.]*\b(?:company\s+)?location\s+shown\s+as\s+[^;.]*?\s+on\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\b[^;.]*[;.]?/gi,'')
 .replace(/[^;.]*\bheading\s+in\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\s+listing\b[^;.]*[;.]?/gi,'')
 .replace(/[^;.]*\bAbout\s+text\s+was\s+not\s+in\s+the\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\b[^;.]*[;.]?/gi,'')
 .replace(/\bApply\s+(?:on|via|through)\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)(?:\s+DM)?\b[^;.]*[;.]?/gi,'')
 .replace(/\s*\([^)]*\b(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\s+(?:\w+\s+)?(?:fields?|header)\b[^)]*\)/gi,'')
 .replace(/;\s*(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\s+(?:\w+\s+)?(?:fields?|header)\s*:[^;)|]*/gi,'')
 .replace(/\b(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\s+(?:\w+\s+)?(?:fields?|header)\s*:[^;)|]*/gi,'')
 .replace(/\s*-\s*both\s+as\s+stated\s+in\s+(?:the\s+)?listing\b/gi,'')
 .replace(/\s*\([^)]*\bper\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\s+(?:FAQ|listing|post)\b[^)]*\)/gi,'')
 .replace(/\bper\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\s+(?:FAQ|listing|post)\b/gi,'')
 .replace(/\s*\(\s*LinkedIn\s*\)/g,'')
 .replace(/\b(?:via|through|on|from)\s+(?:the\s+)?(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)(?:\.com)?\s+(?:listing|post|posting|job post|job listing|advertisement|JD extract)\b/gi,'')
 .replace(/\bas\s+listed\s+on\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\b/gi,'')
 .replace(/\s*\([^)]*\bas\s+listed\s+on\s+(?:LinkedIn|Naukri|Apna|Indeed|Foundit|Shine|TimesJobs|WorkIndia|JobHai|Hirect|Wellfound|Internshala|Monster|Glassdoor)\b[^)]*\)/gi,'')
  .replace(/\(\s*\)/g, '').replace(/\s+([;.])/g, '$1').replace(/;\s*;/g, ';')
  .replace(/\s+/g, ' ').trim().replace(/^[;.\s]+/, '');
const notStated = s => !s || /^(not stated|not disclosed|-+|n\/a)$/i.test(clean(s));
// Drop internal/source-flavoured parentheticals from display fields.
const display = s => clean(String(s ?? '').replace(/\([^)]*(per listing|aggregator|fetched|as listed|not stated|confirm on|shown as|original listing)[^)]*\)/gi, '').replace(/;\s*$/, ''));
const cityOf = loc => {
  // "Ahmedabad, GJ, India" -> Ahmedabad (state code kabhi city nahi);
  // "Sector 8, Faridabad, Haryana" -> Faridabad; "Gurugram, Haryana" -> Gurugram.
  let parts = clean(loc).split(',').map(p => p.replace(/\([^)]*\)/g, '').trim()).filter(Boolean)
    .filter(p => !/^india$/i.test(p) && !/^[A-Z]{2}$/.test(p));
  if (!parts.length) return 'India';
  if (parts.length > 1 && /sector|phase|chowk|udyog vihar|road|nagar|colony/i.test(parts[0])) parts = parts.slice(1);
  return parts[0];
};
// Company website is shown, but if it IS the source/apply URL it stays internal.
const websiteOf = j => (j.website && j.website !== j.sourceUrl && /^https?:\/\//i.test(j.website) && !/linkedin|naukri|indeed|apna/i.test(j.website)) ? j.website : '';
const isRemote = j => /remote/i.test(j.mode + ' ' + j.location) && !/not work from home/i.test(j.mode);

function employmentType(j) {
  const t = (j.jobType + ' ' + j.title).toLowerCase();
  if (/intern|trainee/.test(t)) return 'INTERN';
  if (/part[ -]?time/.test(t) && !/full[ -]?time/.test(t)) return 'PART_TIME';
  if (/contract|consultant/.test(t)) return 'CONTRACTOR';
  if (/temporary/.test(t)) return 'TEMPORARY';
  if (/full[ -]?time|permanent|on-roll|on roll/.test(t)) return 'FULL_TIME';
  return null; // not stated -> omit, never guess
}

function baseSalary(pkg) {
  const s = clean(pkg);
  if (!s || notStated(s) || /;/.test(s)) return null; // ambiguous dual figures -> skip
  const num = x => parseFloat(x.replace(/,/g, ''));
  let m;
  if ((m = s.match(/rs\.?\s*([\d.]+)\s*(?:-|to)\s*([\d.]+)\s*lpa/i)))
    return { min: num(m[1]) * 100000, max: num(m[2]) * 100000, unit: 'YEAR' };
  if ((m = s.match(/up to\s*rs\.?\s*([\d.]+)\s*lpa/i)))
    return { max: num(m[1]) * 100000, unit: 'YEAR' };
  if ((m = s.match(/rs\.?\s*([\d.]+)\s*lpa/i)))
    return { value: num(m[1]) * 100000, unit: 'YEAR' };
  if ((m = s.match(/rs\.?\s*([\d,]+)\s*(?:-|to)\s*([\d,]+)\s*(?:\/month|per month)/i)))
    return { min: num(m[1]), max: num(m[2]), unit: 'MONTH' };
  if ((m = s.match(/rs\.?\s*([\d,]+)\s*(?:-|to)\s*([\d,]+)\s*(?:per annum|\/year|per year)/i)))
    return { min: num(m[1]), max: num(m[2]), unit: 'YEAR' };
  if ((m = s.match(/rs\.?\s*([\d,]+)\s*(?:\/month|per month)/i)))
    return { value: num(m[1]), unit: 'MONTH' };
  return null;
}

const datePostedOf = j => {
  const m = String(j.sourceNote || '').match(/Posted (\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null; // month-only / missing -> omit, never invent
};

// CRM ClientJobOpenings.lastReviewedAt (asal 7-day review date) — jobs.json me
// sync hota hai. Date na ho to row hi nahi; guess stamp kabhi nahi.
const lastReviewedOf = j => {
  const m = String(j.lastReviewedAt || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${parseInt(m[3], 10)} ${months[parseInt(m[2], 10) - 1]} ${m[1]}`;
};

function schemaFor(j, url) {
  if (j.status !== 'Active') return null; // expired job: no JobPosting schema (Google guideline)
  const desc = [
    `${j.title} at ${j.company}, ${clean(j.location)}.`,
    clean(j.about),
    (j.responsibilities || []).length ? 'Responsibilities: ' + j.responsibilities.map(clean).join('; ') + '.' : '',
    j.requirements ? 'Requirements: ' + clean(j.requirements) : '',
    notStated(j.skills) ? '' : 'Skills: ' + clean(j.skills) + '.',
    notStated(j.education) ? '' : 'Education: ' + clean(j.education) + '.',
    notStated(j.experience) ? '' : 'Experience: ' + clean(j.experience) + '.',
  ].filter(Boolean).join('\n\n');
  const org = { '@type': 'Organization', name: clean(j.company) };
  if (websiteOf(j)) org.sameAs = websiteOf(j);
  const s = {
    '@type': 'JobPosting', title: clean(j.title), description: desc, url,
    identifier: { '@type': 'PropertyValue', name: 'HWP AI HUB', value: j.code },
    hiringOrganization: org, directApply: false,
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: cityOf(j.location), addressCountry: 'IN' } },
  };
  const dp = datePostedOf(j); if (dp) s.datePosted = dp;
  const et = employmentType(j); if (et) s.employmentType = et;
  if (isRemote(j)) {
    s.jobLocationType = 'TELECOMMUTE';
    s.applicantLocationRequirements = { '@type': 'Country', name: 'India' };
  }
  // Package internal hai: baseSalary public schema me nahi (Nidhi, 2026-12-21)
  if (!notStated(j.skills)) s.skills = clean(j.skills);
  if (!notStated(j.education)) s.educationRequirements = clean(j.education);
  if (!notStated(j.experience)) s.experienceRequirements = clean(j.experience);
  return s;
}

const WA_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.3z"/></svg>';
const LI_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.98 3.5C4.98 4.88 3.87 6 2.5 6S0 4.88 0 3.5 1.12 1 2.5 1s2.48 1.12 2.48 2.5zM.2 8h4.6v14H.2zM8.2 8h4.4v1.9h.1c.6-1.2 2.1-2.4 4.4-2.4 4.7 0 5.6 3.1 5.6 7.1V22h-4.6v-6.5c0-1.6 0-3.6-2.2-3.6s-2.6 1.7-2.6 3.5V22H8.2z"/></svg>';
const MAIL_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 4h20a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm10 8.7L3.2 6h17.6z"/></svg>';

const CSS = `.job-hero{padding:48px 0 8px}.job-card{background:var(--cream-2);border:1px solid var(--border);border-radius:20px;box-shadow:var(--shadow);padding:34px;margin:26px 0}
.job-id{display:inline-block;background:var(--forest);color:#E9D9AE;font-weight:700;font-size:13px;letter-spacing:.08em;padding:5px 14px;border-radius:999px}
.badge-inactive{display:inline-block;background:#8a2f2f;color:#fff;font-weight:700;font-size:13px;padding:5px 14px;border-radius:999px;margin-left:8px}
.job-hero h1{font-family:Georgia,"Times New Roman",serif;font-size:clamp(30px,4.6vw,46px);line-height:1.15;color:var(--forest);margin:16px 0 8px}
.company{font-size:19px;color:var(--gold-dark);font-weight:700;margin:0 0 4px}.company a{color:var(--gold-dark)}
.meta-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px 26px;margin:24px 0;padding:20px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border)}
.meta-grid div span{display:block;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);font-weight:700}
.meta-grid div strong{color:var(--ink);font-weight:650}
.job-card h2{font-size:clamp(22px,3vw,28px);margin:28px 0 10px}.job-card h2:first-child{margin-top:0}
.job-card ul{margin:8px 0;padding-left:22px}.job-card li{margin:6px 0}
.apply-bar{display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin:28px 0 6px}
.btn.disabled{background:#9aa79e;border-color:#9aa79e;pointer-events:none}
.brand-text{font-family:Georgia,"Times New Roman",serif;font-size:26px;font-weight:800;letter-spacing:.06em;color:var(--forest);text-decoration:none}
.brand-text em{color:var(--gold-dark);font-style:normal}
footer.minimal{background:var(--cream);color:var(--ink);border-top:1px solid var(--border);padding:26px 0 34px;margin-top:20px}
footer.minimal .wrap{display:flex;gap:26px;flex-wrap:wrap;align-items:center;justify-content:space-between}
footer.minimal a{display:inline-flex;gap:8px;align-items:center;color:var(--forest);text-decoration:none;font-weight:650}
footer.minimal .copy{color:var(--muted);font-size:14px}
@media(max-width:640px){.job-card{padding:22px 18px}.job-hero{padding-top:30px}footer.minimal .wrap{justify-content:flex-start}}`;

const titleOf = j => `${clean(j.title)} Job in ${cityOf(j.location)} at ${clean(j.company)} | HWP AI HUB`;
const TITLE_COUNTS = {};
for (const j of jobs) TITLE_COUNTS[titleOf(j)] = (TITLE_COUNTS[titleOf(j)] || 0) + 1;

function pageFor(j) {
  const url = `${BASE}jobs/${j.code}.html`;
  const active = j.status === 'Active';
  // Duplicate title ho to Job ID se unique karo (title uniqueness guard).
  const title = TITLE_COUNTS[titleOf(j)] > 1
    ? titleOf(j).replace(' | HWP AI HUB', ` (${j.code}) | HWP AI HUB`) : titleOf(j);
  const metaDesc = clean(`${j.title} opening at ${j.company} in ${clean(j.location)}${notStated(j.experience) ? '' : `, experience ${clean(j.experience)}`}. View full job description, eligibility and apply on HWP AI HUB. Job ID ${j.code}.`).slice(0, 300);
  const schema = schemaFor(j, url);
  const graph = [{ '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'HWP AI HUB', item: BASE + 'ai-hub.html' },
    { '@type': 'ListItem', position: 2, name: 'Job Openings', item: BASE + 'job-openings.html' },
    { '@type': 'ListItem', position: 3, name: clean(j.title), item: url }] }];
  if (schema) graph.unshift(schema);
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  const metaRow = (label, val) => `<div><span>${label}</span><strong>${esc(val)}</strong></div>`;
  const rows = [
    metaRow('Location', clean(j.location)),
    notStated(display(j.mode)) ? '' : metaRow('Work Mode', display(j.mode)),
    metaRow('Experience', notStated(j.experience) ? 'Not stated' : clean(j.experience)),
    notStated(display(j.jobType)) ? '' : metaRow('Job Type', display(j.jobType)),
    metaRow('Education', notStated(j.education) ? 'Not stated' : clean(j.education)),
    notStated(j.category) ? '' : metaRow('Category', clean(j.category)),
    notStated(display(j.shift)) ? '' : metaRow('Shift', display(j.shift)),
    lastReviewedOf(j) ? metaRow('Last Reviewed', lastReviewedOf(j)) : '',
  ].filter(Boolean).join('');
  const resp = (j.responsibilities || []).map(r => `<li>${esc(clean(r))}</li>`).join('');
  const applyBtn = active
    ? `<a class="btn" href="../job-openings.html?job=${j.code}">Apply for this Job</a>`
    : `<span class="btn disabled" aria-disabled="true">Applications Closed</span>`;
  return `<!DOCTYPE html>
<html lang="en-IN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(metaDesc)}">
<meta name="robots" content="${active ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex, follow'}">
<meta name="theme-color" content="#103729">
<link rel="canonical" href="${url}">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="../seo.css">
<meta property="og:type" content="website">
<meta property="og:locale" content="en_IN">
<meta property="og:site_name" content="HWP AI HUB">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(metaDesc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${BASE}og-image.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(metaDesc)}">
<meta name="twitter:image" content="${BASE}og-image.jpg">
<script type="application/ld+json">${ld}</script>
<style>${CSS}</style>
</head>
<body>
<header><div class="wrap header-in"><a class="brand-text" href="../ai-hub.html">HWP <em>AI HUB</em></a><nav aria-label="Jobs"><a href="../job-openings.html">All Job Openings</a></nav></div></header>
<main><div class="wrap">
<section class="job-hero">
<span class="job-id">Job ID: ${j.code}</span>${active ? '' : '<span class="badge-inactive">Inactive</span>'}
<h1>${esc(clean(j.title))}</h1>
<p class="company">${websiteOf(j) ? `<a href="${esc(websiteOf(j))}" rel="noopener" target="_blank">${esc(clean(j.company))}</a>` : esc(clean(j.company))}</p>
<div class="meta-grid">${rows}</div>
<div class="apply-bar">${applyBtn}<a class="btn secondary" href="../job-openings.html">View All Jobs</a></div>
</section>
<article class="job-card">
<h2>About ${esc(clean(j.company))}</h2>
<p>${esc(clean(j.about))}</p>
${resp ? `<h2>Job Description</h2><ul>${resp}</ul>` : ''}
${j.requirements ? `<h2>Requirements</h2><p>${esc(clean(j.requirements))}</p>` : ''}
${notStated(j.skills) ? '' : `<h2>Skills</h2><p>${esc(clean(j.skills))}</p>`}
${notStated(j.perks) ? '' : `<h2>Perks &amp; Benefits</h2><p>${esc(clean(j.perks))}</p>`}
<div class="apply-bar">${applyBtn}</div>
</article>
</div></main>
<footer class="minimal"><div class="wrap">
<a href="https://wa.me/918700722831" aria-label="WhatsApp">${WA_SVG}8700722831</a>
<a href="mailto:careers.hrworldprime@outlook.in">${MAIL_SVG}careers.hrworldprime@outlook.in</a>
<a href="https://www.linkedin.com/company/hr-world-prime/" aria-label="LinkedIn">${LI_SVG}LinkedIn</a>
<span class="copy">© 2026 HWP AI HUB</span>
</div></footer>
</body>
</html>
`;
}

// --- write pages, remove stale generator-managed files ---
const jobsDir = path.join(root, 'jobs');
fs.mkdirSync(jobsDir, { recursive: true });
const wanted = new Set(jobs.map(j => j.code + '.html'));
for (const f of fs.readdirSync(jobsDir))
  if (/^HWP\d{8}\.html$/.test(f) && !wanted.has(f)) fs.unlinkSync(path.join(jobsDir, f));
let noDate = [], inactive = 0, withSalary = 0;
for (const j of jobs) {
  const html = pageFor(j);
  // hard source-leak guard before anything is written
  for (const secret of [j.sourceUrl, j.legacyId, 'sourceNote', 'sourceUrl'])
    if (secret && html.includes(secret)) throw new Error(`Source leak in ${j.code}: ${secret}`);
  if (/linkedin\.com\/jobs|naukri\.com\/job|indeed\.com\/viewjob/i.test(html)) throw new Error(`Job-board URL leak in ${j.code}`);
  fs.writeFileSync(path.join(jobsDir, j.code + '.html'), html);
  if (!datePostedOf(j)) noDate.push(j.code);
  if (j.status !== 'Active') inactive++;
}

// --- sitemap-jobs.xml (sirf job pages; main sitemap.xml neeche sync hota hai) ---
const today = new Date().toISOString().slice(0, 10);
const urls = [`<url><loc>${BASE}job-openings.html</loc><lastmod>${today}</lastmod><priority>0.9</priority></url>`]
  .concat(jobs.filter(j => j.status === 'Active').map(j => `<url><loc>${BASE}jobs/${j.code}.html</loc><lastmod>${datePostedOf(j) || today}</lastmod><priority>0.8</priority></url>`)); // inactive: page rehta hai (noindex), sitemap me nahi
fs.writeFileSync(path.join(root, 'sitemap-jobs.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);

// --- sitemap.xml: existing entries preserve, privacy/terms + job pages add (dedupe by loc) ---
const mainSmPath = path.join(root, 'sitemap.xml');
let mainSm = fs.readFileSync(mainSmPath, 'utf8');
// inactive job pages sitemap se hatao (page delete nahi, sirf noindex + Inactive badge)
for (const j of jobs.filter(j => j.status !== 'Active'))
  mainSm = mainSm.replace(new RegExp('<url><loc>' + (BASE + 'jobs/' + j.code + '.html').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</loc>[^<]*(<[^>]+>[^<]*</[^>]+>)*</url>\\n?'), '');
const existingLocs = new Set([...mainSm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
const additions = [
  ['privacy-policy.html', '0.5'], ['terms.html', '0.5'],
  ...jobs.filter(j => j.status === 'Active').map(j => [`jobs/${j.code}.html`, '0.8']),
].filter(([p]) => !existingLocs.has(BASE + p))
  .map(([p, pr]) => `<url><loc>${BASE}${p}</loc><lastmod>${today}</lastmod><priority>${pr}</priority></url>`);
if (additions.length)
  mainSm = mainSm.replace(/<\/urlset>\s*$/, additions.join('\n') + '\n</urlset>\n');
fs.writeFileSync(mainSmPath, mainSm);
const mainCount = (mainSm.match(/<loc>/g) || []).length;

// --- robots.txt: ensure both sitemap lines, idempotent ---
const robotsPath = path.join(root, 'robots.txt');
let robots = fs.readFileSync(robotsPath, 'utf8');
for (const sm of ['sitemap.xml', 'sitemap-jobs.xml'])
  if (!robots.includes(`Sitemap: ${BASE}${sm}`)) robots = robots.replace(/\s*$/, '\n') + `Sitemap: ${BASE}${sm}\n`;
fs.writeFileSync(robotsPath, robots);

console.log(`Pages written: ${jobs.length} (Active ${jobs.length - inactive}, Inactive ${inactive} — schema removed, apply closed)`);
console.log('baseSalary schema: 0 jobs (package internal, candidate login ke baad)');
console.log(`datePosted omitted (no exact date in source): ${noDate.length} ${noDate.join(', ')}`);
console.log(`sitemap-jobs.xml: ${urls.length} URLs; sitemap.xml: ${mainCount} URLs (+${additions.length} naye: privacy/terms/job pages); robots.txt sitemap lines ensured`);
