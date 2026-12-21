const fs=require('fs'),vm=require('vm');
const html=fs.readFileSync(__dirname+'/../job-openings.html','utf8');
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:fail++;console.log((c?'PASS':'FAIL')+' '+n)};
// static screen checks
ok('no Pan India on jobs screen',!html.includes('Pan India'));
ok('UPI ID not in source (only at Pay)',!html.includes('@nyes'));
ok('0-applied never shown',!html.includes('0 candidates applied'));
['Launching Pricing','Unlimited Apply','₹99','/ month','AI Pro','₹399','/ 3 months',
 'All Features Unlock Unlimited','₹999','/ 12 months','BEST VALUE',
 "openServicePlan()","openPro('pro399')","openPro('all999')",
 'Priority badge','Profile boost','AI job recommendations','Recruiter direct message',
 'Work Options','Freelancing','AI Matched Jobs for You','registerFreelanceInterest',
 'proModalAmount','proModalList','proUpiLabel','aiMatchPanel','workOptions']
 .forEach(f=>ok('screen: '+f,html.includes(f)));
ok('three plan cards',(html.match(/class="planCard[ "]/g)||[]).length===3);
ok('profile Job type has Freelancing option',html.includes('<option>Freelancing</option>'));
// DOM-stub run
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
const els={};
function el(id){if(!els[id])els[id]={id,style:{},value:'',textContent:'',innerHTML:'',checked:true,disabled:false,className:'',files:[],
 classList:{toggle(){},add(){}},addEventListener(){},querySelector(){return{value:''}},scrollIntoView(){},appendChild(){},reset(){}};return els[id]}
let fetchCalls=[],fetchReply={ok:true};
const ctx={console,location:{protocol:'https:',origin:'https://hrworldprime.github.io',pathname:'/HR-World-Prime-/job-openings.html',search:'',hash:''},
 document:{addEventListener(){},hidden:false,getElementById:el,querySelectorAll:()=>[],querySelector:(q)=>q.includes('preference')?{value:'WhatsApp + Email'}:{value:''},createElement:()=>({style:{}}),body:{appendChild(){}}},
 localStorage:{getItem:()=>null,setItem(){}},sessionStorage:{getItem:()=>'test-token',setItem(){}},navigator:{},URLSearchParams,
 fetch:(u,o)=>{fetchCalls.push(JSON.parse(o.body));return Promise.resolve({json:()=>Promise.resolve(fetchReply)})},
 URL,Date,Math,JSON,Object,Array,String,Number,RegExp,Set,Promise,setTimeout,clearTimeout,setInterval:()=>1};
ctx.window=ctx;vm.createContext(ctx);
try{vm.runInContext(script,ctx);ok('script runs',true)}catch(e){ok('script runs: '+e.message,false)}
const run=c=>vm.runInContext(c,ctx);
(async()=>{
 // ₹999 modal dynamic + plan sent to backend
 run("CAND_PLAN={paidActive:false,freeLeft:10,freeTotal:10,pro:{active:false,amount:399,days:90}};openPro('all999')");
 ok('999 modal opens with 999 amount',els.proModal.style.display==='flex'&&els.proModalAmount.innerHTML.includes('₹999')&&els.proModalAmount.innerHTML.includes('12 months'));
 ok('999 modal title/labels',els.proModalTitle.textContent==='All Features Unlock Unlimited'&&els.proPayBtn.textContent.includes('₹999')&&els.proUpiLabel.textContent.includes('₹999'));
 ok('UPI hidden before Pay click',els.proPayUtr.style.display==='none');
 fetchCalls=[];fetchReply={ok:true,paymentId:'pay-999',amount:999,upiId:'testupi@bank',upiLink:'upi://pay?pa=testupi@bank&am=999.00',message:'Pay Rs999'};
 await run('startProPayment()');await new Promise(r=>setTimeout(r,30));
 ok('999 Pay sends plan all999',fetchCalls.length===1&&fetchCalls[0].action==='requestCandidateProPlan'&&fetchCalls[0].plan==='all999');
 ok('UPI shown only after Pay, amount 999',els.proPayUtr.style.display==='block'&&els.proUpiLink.href.includes('am=999'));
 ok('WhatsApp text carries 999 plan',decodeURIComponent(els.proWa.href).includes('Rs999')&&decodeURIComponent(els.proWa.href).includes('All Features'));
 // ₹399 still works with plan pro399
 run("openPro('pro399')");
 ok('399 modal amount/labels',els.proModalAmount.innerHTML.includes('₹399')&&els.proModalTitle.textContent==='HWP AI Pro');
 fetchCalls=[];fetchReply={ok:true,paymentId:'pay-399',amount:399,upiId:'testupi@bank',upiLink:'upi://pay?pa=testupi@bank&am=399.00',message:'Pay Rs399'};
 await run('startProPayment()');await new Promise(r=>setTimeout(r,30));
 ok('399 Pay sends plan pro399',fetchCalls.length===1&&fetchCalls[0].plan==='pro399');
 // active 999 state text
 run("CAND_PLAN={paidActive:true,paidTill:'2027-12-21T00:00:00.000Z',freeLeft:0,freeTotal:10,pro:{active:true,plan:'all999',amount:999,activeTill:'2027-12-21T00:00:00.000Z'}};renderPlan()");
 ok('active 999 dash label',els.proDash.innerHTML.includes('All Features Unlock Unlimited Active'));
 ok('active 999 plan note',els.planPanel.innerHTML.includes('All Features Unlock Unlimited active till'));
 ok('active badge text',els.profileProBadge.textContent.includes('ALL FEATURES'));
 // Work Options filtering (honest mapping: freelance/contract as stated)
 run("CAND_PLAN={paidActive:false,freeLeft:10,freeTotal:10,pro:{active:false}};renderWorkOptions()");
 ok('work options chips render',els.workOptions.innerHTML.includes('Work Options')&&els.workOptions.innerHTML.includes('Full-time')&&els.workOptions.innerHTML.includes('Part-time')&&els.workOptions.innerHTML.includes('Freelancing'));
 const counts=run("({full:workOptionCount('Full-time'),part:workOptionCount('Part-time'),free:workOptionCount('Freelancing')})");
 console.log('  live work-option counts:',JSON.stringify(counts));
 ok('full-time jobs exist live',counts.full>0);
 run("setWorkOption('Freelancing')");
 const freeRows=run("filteredRows(true).map(x=>workOptionOf(x.i))");
 ok('freelance tab filters only freelance/contract',freeRows.length===counts.free&&freeRows.every(t=>t==='Freelancing'));
 if(counts.free===0){
  ok('honest freelance empty state + register interest',els.jobsGrid.innerHTML.includes('No freelancing openings are live right now')&&els.jobsGrid.innerHTML.includes('registerFreelanceInterest'));
 }else{
  ok('freelance jobs shown in grid',els.jobsGrid.innerHTML.includes('card'));
 }
 run("setWorkOption('Part-time')");
 const partRows=run("filteredRows(true).map(x=>workOptionOf(x.i))");
 ok('part-time tab filters honestly',partRows.length===counts.part&&partRows.every(t=>t==='Part-time'));
 if(counts.part===0)ok('honest part-time empty state',els.jobsGrid.innerHTML.includes('No part-time openings are live right now'));
 run("setWorkOption('Full-time')");
 const fullRows=run("filteredRows(true).map(x=>workOptionOf(x.i))");
 ok('full-time tab filters',fullRows.length>0&&fullRows.every(t=>t==='Full-time'));
 run("setWorkOption('All')");
 // AI matched panel: incomplete profile prompt
 ['pSkills','pTitle','pHeadline','pIndustry','pCity','pPrefLoc','pExp','pJobType'].forEach(id=>el(id).value='');
 run('renderAiMatch()');
 ok('AI match incomplete-profile prompt',els.aiMatchPanel.innerHTML.includes('AI Matched Jobs for You')&&els.aiMatchPanel.innerHTML.includes('Complete My Profile'));
 // complete profile: sorted top jobs with % + reasons + working buttons
 el('pTitle').value='HR Executive';el('pSkills').value='Recruitment, Screening, Sourcing';
 el('pCity').value='Delhi';el('pPrefLoc').value='Delhi NCR';el('pExp').value='2 years';el('pJobType').value='Full-time';
 run('renderAiMatch()');
 const panel=els.aiMatchPanel.innerHTML;
 ok('AI match panel renders',panel.includes('🤖 AI Matched Jobs for You')&&panel.includes('% match'));
 ok('AI match reasons shown',/Skills match|Role match|Location match|Experience fit/.test(panel));
 ok('AI match Apply/View buttons',panel.includes('openApply(')&&panel.includes('openJD('));
 const scores=[...panel.matchAll(/✦ (\d+)% match/g)].map(m=>+m[1]);
 ok('AI match top 6 sorted desc',scores.length>0&&scores.length<=6&&scores.every((v,i)=>i===0||scores[i-1]>=v));
 const ai=run('aiMatchedJobs(6)');
 ok('aiMatchedJobs sorted with reasons',ai.ready&&ai.jobs.length===scores.length&&ai.jobs.every(j=>j.score>0&&Array.isArray(j.reasons)));
 console.log(`\n${pass} PASS, ${fail} FAIL`);process.exit(fail?1:0);
})();
