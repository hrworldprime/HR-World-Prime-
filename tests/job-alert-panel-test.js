const fs=require('fs'),vm=require('vm');
const html=fs.readFileSync(__dirname+'/../job-openings.html','utf8');
const backend=fs.readFileSync(__dirname+'/../backend/Code.gs','utf8');
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:fail++;console.log((c?'PASS':'FAIL')+' '+n)};
ok('no Pan India',!html.includes('Pan India'));
ok('no HR email in source',!(html.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)||[]).length);
const phones=[...new Set(html.match(/(?<![\dA-Fa-f-])[6-9]\d{9}(?![\dA-Fa-f-])/g)||[])];
ok('only company WhatsApp phone in source',phones.length===1&&phones[0]==='8700722831');
['jobAlertPanel','Free Job Alerts','Profile / Role','Location','Category','Send my alerts on','WhatsApp','Email','Set My Job Alert','jaConsent','goJobAlerts','submitJobAlert','jobAlertSubscribe','Job Openings Page'].forEach(f=>ok('panel: '+f,html.includes(f)));
ok('backend fields category+preference',backend.includes("'source','category','preference'"));
ok('backend preference whitelist',backend.includes("['WhatsApp', 'Email', 'WhatsApp + Email']"));
ok('backend phone required for WhatsApp',backend.includes('wantsWhatsApp && !phone'));
ok('backend email required for Email',backend.includes('wantsEmail && !isEmail_(email)'));
// run script with DOM stub
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
const els={};
function el(id){if(!els[id])els[id]={id,style:{},value:'',textContent:'',innerHTML:'',checked:true,disabled:false,className:'',files:[],classList:{toggle(){},add(){}},addEventListener(){},querySelector(){return{value:''}},scrollIntoView(){},appendChild(){},reset(){}};return els[id]}
let fetchCalls=[];
const ctx={console,location:{protocol:'https:',origin:'https://hrworldprime.github.io',pathname:'/HR-World-Prime-/job-openings.html',search:'',hash:''},
 document:{getElementById:el,querySelectorAll:()=>[],querySelector:(q)=>q.includes('preference')?{value:'WhatsApp + Email'}:{value:''},createElement:()=>({style:{}})},
 localStorage:{getItem:()=>null,setItem(){}},navigator:{},URLSearchParams,
 fetch:(u,o)=>{fetchCalls.push(JSON.parse(o.body));return Promise.resolve({json:()=>Promise.resolve({ok:true,message:'Job alert subscribed.'})})},
 URL,Date,Math,JSON,Object,Array,String,Number,RegExp,Set,Promise,setTimeout};
ctx.window=ctx;vm.createContext(ctx);
try{vm.runInContext(script,ctx);ok('script runs',true)}catch(e){ok('script runs: '+e.message,false)}
const run=c=>vm.runInContext(c,ctx);
ok('alert options built (city+category)',els.jaCity.innerHTML.includes('option')&&els.jaCategory.innerHTML.includes('option'));
ok('role datalist built',els.jaRoleList.innerHTML.includes('option'));
(async()=>{
 fetchCalls=[];
 ['jaRole','jaCategory','jaConsent','jaPhone','jaEmail','jaName','jaCity','jaMsg','jaSubmit','jobAlertForm'].forEach(el);
 // validation: no role/category -> error, no fetch
 els.jaRole.value='';els.jaCategory.value='';els.jaConsent.checked=true;
 await run('submitJobAlert({preventDefault(){}})');await new Promise(r=>setTimeout(r,50));
 ok('validation blocks empty profile',fetchCalls.length===0&&els.jaMsg.textContent.includes('profile'));
 // validation: bad phone
 els.jaRole.value='HR Executive';els.jaPhone.value='123';els.jaEmail.value='a@b.com';
 await run('submitJobAlert({preventDefault(){}})');await new Promise(r=>setTimeout(r,50));
 ok('validation blocks bad WhatsApp number',fetchCalls.length===0&&els.jaMsg.textContent.includes('WhatsApp'));
 // validation: consent
 els.jaPhone.value='9876543210';els.jaConsent.checked=false;
 await run('submitJobAlert({preventDefault(){}})');await new Promise(r=>setTimeout(r,50));
 ok('validation blocks no consent',fetchCalls.length===0&&els.jaMsg.textContent.includes('consent'));
 // success save to backend
 els.jaConsent.checked=true;els.jaName.value='Test Candidate';els.jaCity.value='Delhi';els.jaCategory.value='HR / Recruitment';
 await run('submitJobAlert({preventDefault(){}})');await new Promise(r=>setTimeout(r,50));
 const sent=fetchCalls[0]||{};
 ok('backend save called',fetchCalls.length===1&&sent.action==='jobAlertSubscribe');
 ok('payload profile/location/category/preference',sent.data&&sent.data.role==='HR Executive'&&sent.data.city==='Delhi'&&sent.data.category==='HR / Recruitment'&&sent.data.preference==='WhatsApp + Email'&&sent.data.phone==='9876543210');
 ok('success message shown',els.jaMsg.textContent.includes('Job alert subscribed'));
 console.log(`\n${pass} PASS, ${fail} FAIL`);process.exit(fail?1:0);
})();
