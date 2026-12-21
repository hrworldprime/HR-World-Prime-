// ATS tool + features audit regression (21 Dec)
const fs=require('fs'),path=require('path');
const base=path.join(__dirname,'..');
const ats=fs.readFileSync(path.join(base,'ats-resume-builder.html'),'utf8');
const hub=fs.readFileSync(path.join(base,'ai-hub.html'),'utf8');
const jobs=fs.readFileSync(path.join(base,'job-openings.html'),'utf8');
let pass=0,fail=0;
function ok(name,cond){if(cond){pass++;console.log('PASS',name);}else{fail++;console.log('FAIL',name);}}
ok('ATS tool section',ats.includes('id="atsTool"'));
ok('ATS form fields', ['atsName','atsRole','atsSkills','atsExp','atsEdu','atsJD','atsTemplate'].every(id=>ats.includes('id="'+id+'"')));
ok('ATS templates 3', ['Classic','Modern','Fresher'].every(x=>ats.includes(x)));
ok('ATS score + keyword', ats.includes('ATS Score')&&ats.includes('Keyword match'));
ok('ATS download/print + copy + clear', ['atsDownload','atsCopy','atsClear'].every(id=>ats.includes(id)));
ok('ATS no price/UPI on tool', !/8700722831@|UPI ID/.test(ats.split('id="atsTool"')[1].split('</section>')[0]));
ok('ai-hub ATS internal only (tab, no public footer link)', hub.includes('id="atsTab"') && !hub.includes('<li><a href="ats-resume-builder.html">'));
ok('job-openings paid benefit links ATS builder', jobs.includes('Open ATS Builder')&&jobs.includes('ats-resume-builder.html#atsTool'));
ok('job alerts present', jobs.includes('Free Job Alerts'));
ok('tracker present', jobs.includes('Application Tracker')&&hub.includes('Application Tracker'));
ok('pro 399 present', jobs.includes('₹399'));
ok('candidate 99 present', jobs.includes('₹99'));
ok('source line hidden', !jobs.includes('🔗 Source'));
ok('no Pan India job-openings', !jobs.includes('Pan India'));
// run ATS script logic with DOM stub
const script=ats.match(/<script>\n\(function\(\)\{[\s\S]*?\}\)\(\);\n<\/script>/)[0].replace(/<\/?script>/g,'');
const els={};
function el(id){if(!els[id])els[id]={id,value:id==='atsTemplate'?'classic':'',innerHTML:'',textContent:'',className:'',listeners:{},addEventListener(ev,fn){this.listeners[ev]=fn;}};return els[id];}
global.document={getElementById:el};
global.window={print(){global.__printed=true;}};
global.navigator={};
eval(script);
el('atsName').value='Test Candidate';el('atsRole').value='HR Executive';
el('atsPhone').value='9876543210';el('atsEmail').value='test@example.com';
el('atsSummary').value='HR executive with recruitment and screening experience across sales and operations hiring in Delhi NCR region.';
el('atsSkills').value='Recruitment, Screening, Excel, Communication, Interview Coordination';
el('atsExp').value='HR Executive, ABC Company, 2024-2026\nScreened candidates for sales roles';
el('atsEdu').value='BBA, Delhi University, 2023';
el('atsJD').value='Recruitment screening interview coordination Excel communication';
window.__hwpAts.render();
const r=window.__hwpAts.score();
ok('ATS score high for complete resume ('+r.score+')', r.score>=85);
ok('ATS keyword match counted', r.matched>=4);
ok('ATS preview shows name', el('atsPreview').innerHTML.includes('Test Candidate'));
ok('ATS resume text', window.__hwpAts.resumeText().includes('SKILLS'));
el('atsDownload').listeners.click();
ok('ATS download click prints', !!global.__printed);
el('atsClear').listeners.click();
ok('ATS clear empties', el('atsName').value==='');
console.log(`\n${pass}/${pass+fail} PASS`);
process.exit(fail?1:0);
