const fs=require('fs'),vm=require('vm');
const html=fs.readFileSync(__dirname+'/../job-openings.html','utf8');
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:fail++;console.log((c?'PASS':'FAIL')+' '+n)};
// static: koi display template me Source nahi
ok('no 🔗 Source display',!html.includes('🔗 Source'));
ok('no Source: <b> display',!html.includes('Source: <b>'));
ok('no original listing link display',!html.includes('>original listing</a>'));
ok('no sourceName display call',!(html.match(/sourceName\(/g)||[]).length || (html.match(/sourceName\(/g)||[]).length===1); // sirf function definition bachi ho sakti hai

ok('public file: source URLs 0',!/naukri\.com|linkedin\.com\/jobs|apna\.co|greenhouse\.io|lever\.co|ashbyhq|smartrecruiters|internshala\.com/i.test(html));
ok('public file: sourceName function nahi',!html.includes('sourceName'));
ok('apply URL backend se aata hai',html.includes('data.contacts.applyUrl'));
ok('hero/meta me source mention nahi',!/full JD and its source|eligibility and source|company name and source/.test(html));
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const els={};
function el(id){if(!els[id])els[id]={id,style:{},value:'',textContent:'',innerHTML:'',checked:true,disabled:false,className:'',files:[],classList:{toggle(){},add(){}},addEventListener(){},querySelector(){return{value:''}},scrollIntoView(){},appendChild(){},reset(){}};return els[id]}
const ctx={console,location:{protocol:'https:',origin:'https://hrworldprime.github.io',pathname:'/HR-World-Prime-/job-openings.html',search:'',hash:''},
 document:{addEventListener(){},hidden:false,getElementById:el,querySelectorAll:()=>[],querySelector:()=>({value:''}),createElement:()=>({style:{}})},
 localStorage:{getItem:()=>null,setItem(){}},sessionStorage:{getItem:()=>null,setItem(){}},
 navigator:{},URLSearchParams,fetch:()=>Promise.resolve({json:()=>Promise.resolve({ok:true,counts:{}})}),
 URL,Date,Math,JSON,Object,Array,String,Number,RegExp,Set,Promise,setTimeout,setInterval:()=>1};
ctx.window=ctx;vm.createContext(ctx);
try{vm.runInContext(script,ctx);ok('script runs',true)}catch(e){ok('script runs: '+e.message,false)}
const run=c=>vm.runInContext(c,ctx);
const SRC=/🔗 Source|Source: <b>|>original listing<|\((?:Apna|Naukri|LinkedIn|Internshala) field\)|(?:Apna|Naukri|LinkedIn|Internshala) (?:field|header)[: ]|as listed on (?:Apna|Naukri|LinkedIn|Internshala)|per (?:Apna|Naukri) FAQ/;
(async()=>{
 run('render()');
 ok('public cards rendered',els.grid.innerHTML.includes('card'));
 ok('public cards: source nahi dikhta',!SRC.test(els.grid.innerHTML));
 run('renderJobs()');
 ok('candidate cards rendered',els.jobsGrid.innerHTML.includes('card'));
 ok('candidate cards: source nahi dikhta',!SRC.test(els.jobsGrid.innerHTML));
 // JD modal click-test (pehli kuch jobs)
 let jdOk=true,jdSrc=false,posted=false;
 for(let i=0;i<5;i++){run(`openJD(${i},false)`);
   const h=els.jdContent?els.jdContent.innerHTML:'';
   if(!h)jdOk=false;
   if(SRC.test(h))jdSrc=true;
   if(/Posted: 2026-12-/.test(h))posted=true;
   run('closeJD()');}
 ok('JD modal khulta hai (5 jobs)',jdOk);
 ok('JD modal: source nahi dikhta',!jdSrc);
 ok('JD modal: Posted date dikhti hai',posted);
 // Saari jobs ka JD scan
 let allSrc=0;const total=run('DATA.length');
 for(let i=0;i<total;i++){run(`openJD(${i},false)`);if(SRC.test(els.jdContent.innerHTML))allSrc++;}
 ok('saari '+total+' jobs JD: source nahi dikhta',allSrc===0);
 // Apply screen (demo mode, koi fake record nahi)
 await run('openApply(0,true)');
 ok('apply screen: source nahi dikhta',!SRC.test(els.applyJobLine.innerHTML));
 ok('apply screen: company dikhti hai',els.applyJobLine.innerHTML.length>20);
 ok('JOB_CODES saari jobs par',run('JOB_CODES.length')===run('DATA.length')&&run('JOB_CODES.filter(c=>c&&c.length===11).length')===run('DATA.length'));
 ok('JOB_IDS saari jobs par unique',new Set(run('JOB_IDS')).size===run('DATA.length'));
 ok('COMPANIES me URL khaali',run('COMPANIES.every(c=>c[1]==="")'));
 // Share text
 const st=run('shareText(0,true)');
 ok('share text: source nahi',!SRC.test(st));
 ok('share text: job detail hai',st.includes('Job Opening:'));
 console.log(`\n${pass} PASS, ${fail} FAIL`);process.exit(fail?1:0);
})();
