const fs=require('fs'),vm=require('vm');
const html=fs.readFileSync(__dirname+'/../job-openings.html','utf8');
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:fail++;console.log((c?'PASS':'FAIL')+' '+n)};
ok('no Pan India',!html.includes('Pan India'));
ok('no HR email in source',!(html.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)||[]).length);
const phones=[...new Set(html.match(/(?<!\d)[6-9]\d{9}(?!\d)/g)||[])];
ok('only company WhatsApp phone in source',phones.length===1&&phones[0]==='8700722831');
ok('0 applied never shown',html.includes("if(!n||n<1)return '';"));
['Profile / Role','Company','Location / City','Budget / Package','Work Mode','Category','Experience','Job Type','Sort By','Clear all filters'].forEach(f=>ok('filter: '+f,html.includes(f)));
ok('share option',html.includes('openShare')&&html.includes('shareText'));
ok('package not disclosed',html.includes('Package not disclosed'));
ok('eligibility not stated',html.includes("Education: '+(e.education?esc(e.education):'Not stated')")||html.includes('Not stated'));
ok('company website',html.includes('websiteHtml'));
// run script with DOM stub
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
const els={};
function el(id){if(!els[id])els[id]={id,style:{},value:'',textContent:'',innerHTML:'',checked:true,files:[],classList:{toggle(){},add(){}},addEventListener(){},querySelector(){return null}};return els[id]}
const ctx={console,location:{protocol:'https:',origin:'https://hrworldprime.github.io',pathname:'/HR-World-Prime-/job-openings.html',search:''},
 document:{getElementById:el,querySelectorAll:()=>[],querySelector:()=>null},
 localStorage:{getItem:()=>null,setItem(){}},navigator:{},window:{scrollTo(){}},URLSearchParams,fetch:()=>Promise.reject(new Error('offline')),URL,Date,Math,JSON,Object,Array,String,Number,RegExp,Set,Promise};
ctx.window=ctx;vm.createContext(ctx);
try{vm.runInContext(script,ctx);ok('script runs',true)}catch(e){ok('script runs: '+e.message,false)}
const run=c=>vm.runInContext(c,ctx);
ok('173 jobs, all codes defined',run('DATA.length')===173&&run('JOB_CODES.every(c=>!!c)'));
ok('169 active live',run('REVIEW.filter(r=>r==="Active").length')===169);
ok('search filter no crash',(()=>{try{run("F.q='hr';filteredRows().length");run("F.q='';F.company='taxaj';filteredRows().length");run("F.company=''");return true}catch(e){return false}})());
ok('mode filter',run("F.mode='Remote';filteredRows().every(x=>modeOk(x.i))")===true);run("F.mode='All'");
ok('budget filter',run("F.budget='undisclosed';filteredRows().every(x=>!packageOf(x.i))")===true);run("F.budget='All'");
ok('sort pkgHigh',(()=>{run("F.sort='pkgHigh'");const r=run('filteredRows().map(x=>x.i)');return Array.isArray(r)})());run("F.sort='new'");
ok('clear filters',(()=>{run("F.q='x';clearFilters()");return run('F.q')===''&&run('filteredRows().length')===173})());
ok('share text no phone/email',(()=>{const t=run('shareText(172,true)');return t.includes('Job ID:')&&!/[6-9]\d{9}/.test(t)&&!t.includes('@')})());
ok('apply count 0 hidden, 1 shown',run('applyCountHtml(0)')===''&&run('applyCountHtml(1)').includes('1'));
ok('public apply pending job',html.includes('openRegister(${x.i})')&&html.includes('openApply(pi)'));
console.log(`\n${pass} PASS, ${fail} FAIL`);process.exit(fail?1:0);
