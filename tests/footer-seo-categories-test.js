// Regression: SEO links list must not show as one long display list.
// Footer = professional categories, each <=7 links. Internal linking stays
// via sitemap + SEO pages' own related-link sections (backend), not display.
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'PASS':'FAIL')+' '+m)};
for(const f of ['ai-hub.html','the-real-side-of-hr-book.html']){
  const t=fs.readFileSync(path.join(root,f),'utf8');
  const footer=(t.match(/<footer[\s\S]*?<\/footer>/i)||[''])[0];
  ok(footer.length>0,f+' footer present');
  ok(!/Popular Searches/.test(footer),f+' no Popular Searches long list');
  const cols=[...footer.matchAll(/<ul[^>]*>([\s\S]*?)<\/ul>/gi)].map(m=>(m[1].match(/<li/g)||[]).length);
  ok(cols.length>=3,f+' footer link categories >=3 ('+cols.join(',')+')');
  ok(Math.max(...cols)<=7,f+' every category <=7 links (max '+Math.max(...cols)+')');
  ok(!/Recruitment Consultancy in (Mumbai|Bangalore|Pune|Hyderabad|Chennai|Kolkata|Ahmedabad)/.test(footer),f+' city SEO list not on display');
  ok(!/Pan India/.test(footer),f+' no Pan India in footer');
  // every footer local link target exists
  const hrefs=[...footer.matchAll(/href="([a-z0-9\-]+\.html)"/gi)].map(m=>m[1]);
  const missing=[...new Set(hrefs)].filter(h=>!fs.existsSync(path.join(root,h)));
  ok(missing.length===0,f+' footer link targets exist'+(missing.length?' missing:'+missing:''));
}
// backend internal linking preserved: sitemap covers SEO pages, SEO pages cross-link
const sm=fs.readFileSync(path.join(root,'sitemap.xml'),'utf8');
for(const u of ['recruitment-consultancy-mumbai.html','sales-jobs-delhi.html','fresher-resume-guide.html','job-openings.html','ai-hub.html'])
  ok(sm.includes(u),'sitemap still lists '+u);
const seo=fs.readFileSync(path.join(root,'sales-jobs.html'),'utf8');
ok(/Jobs by role and city/.test(seo),'SEO page related internal links preserved');
console.log(`\n${pass} PASS, ${fail} FAIL`);process.exit(fail?1:0);
