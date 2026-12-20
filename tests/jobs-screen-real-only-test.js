/* Regression: public Jobs screen sirf asli live openings dikhaye.
   Profile-category cards (HWP001-HWP066) job post nahi hain — public screen par nahi aane chahiye.
   Run: node tests/jobs-screen-real-only-test.js */
const fs=require('fs'),path=require('path');
const s=fs.readFileSync(path.join(__dirname,'..','ai-hub.html'),'utf8');
let pass=0,fail=0;
const ok=(n,c)=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n);};
ok('no profile-card grid container',!s.includes('id="jobsGrid"'));
ok('no profile Apply buttons',!s.includes('data-apply-job'));
ok('no "job profiles" count text',!s.includes('" job profiles"'));
ok('heading is Live job openings',s.includes('Live job <em>openings.</em>'));
ok('only verified openings note',s.includes('Only verified openings published by HR World Prime'));
ok('renderJobs is no-op for public cards',/function renderJobs\(\) \{\s*\/\* Public screen/.test(s));
ok('live card has View Details',s.includes('data-view-live-job'));
ok('live card has Apply Now',s.includes('data-apply-posting'));
ok('live card has Direct Chat wa.me',s.includes('Direct Chat')&&s.includes('wa.me/918700722831'));
ok('empty state with working Register + WhatsApp',s.includes('No live openings right now')&&s.includes('Register My Profile'));
ok('HR Intern first job location no Pan India',s.includes('location:"Remote, India"'));
ok('backend Pan India sanitized on cards',s.includes('replace(/pan[-\\s]?india/gi,"India")'));
ok('candidate form profile select kept',s.includes('class="job-select"')||s.includes('job-select'));
console.log(`\n${pass} pass, ${fail} fail`);process.exit(fail?1:0);
