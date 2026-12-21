const fs=require('fs'),vm=require('vm');
const html=fs.readFileSync(__dirname+'/../job-openings.html','utf8');
const hub=fs.readFileSync(__dirname+'/../ai-hub.html','utf8');
const backend=fs.readFileSync(__dirname+'/../backend/Code.gs','utf8');
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:fail++;console.log((c?'PASS':'FAIL')+' '+n)};
ok('no Pan India on jobs screen',!html.includes('Pan India'));
ok('UPI ID not in job-openings source (only at Pay)',!html.includes('@nyes'));
ok('no HR email in source',!(html.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)||[]).length);
const phones=[...new Set(html.match(/(?<![\dA-Fa-f-])[6-9]\d{9}(?![\dA-Fa-f-])/g)||[])];
ok('only company WhatsApp phone in source',phones.length===1&&phones[0]==='8700722831');
['HWP Pro','only ₹399','₹399 / 90 days','Priority Badge','Profile Boost','Job Recommendations',
 'Recruiter Direct Message','Get HWP Pro','Pay ₹399 for HWP Pro','UPI details appear only on the Pay screen',
 'proModal','proPayBtn','proUtrInput','startProPayment','submitProUtr','sendProMessage',
 'requestCandidateProPlan','submitCandidateProPaymentProof','sendCandidateProMessage','proRecommendations']
 .forEach(f=>ok('screen: '+f,html.includes(f)));
ok('backend amount 399 / 90 days',backend.includes('CANDIDATE_PRO_AMOUNT = 399')&&backend.includes('CANDIDATE_PRO_DAYS = 90'));
ok('backend Pro sheets',backend.includes('CandidateProPlans')&&backend.includes('CandidateProMessages'));
ok('backend verify routing Pro',backend.includes('verifyCandidateProPayment_'));
ok('backend boost in registration preview',backend.includes('score += 100'));
ok('backend boost in search sort',backend.includes('proFirst'));
ok('backend preview proBadge',backend.includes('proBadge: !!activeProEmails_()'));
ok('backend message Pro-only gate',backend.includes('Recruiter direct message is a HWP Pro benefit'));
ok('ai-hub Pro badge render',hub.includes('cand-pro-badge')&&hub.includes('HWP PRO'));
// run script with DOM stub
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
const els={};
function el(id){if(!els[id])els[id]={id,style:{},value:'',textContent:'',innerHTML:'',checked:true,disabled:false,className:'',files:[],
 classList:{toggle(){},add(){}},addEventListener(){},querySelector(){return{value:''}},scrollIntoView(){},appendChild(){},reset(){}};return els[id]}
let fetchCalls=[],fetchReply={ok:true};
const ctx={console,location:{protocol:'https:',origin:'https://hrworldprime.github.io',pathname:'/HR-World-Prime-/job-openings.html',search:'',hash:''},
 document:{getElementById:el,querySelectorAll:()=>[],querySelector:(q)=>q.includes('preference')?{value:'WhatsApp + Email'}:{value:''},createElement:()=>({style:{}})},
 localStorage:{getItem:()=>null,setItem(){}},sessionStorage:{getItem:()=>'test-token',setItem(){}},
 navigator:{},URLSearchParams,
 fetch:(u,o)=>{fetchCalls.push(JSON.parse(o.body));return Promise.resolve({json:()=>Promise.resolve(fetchReply)})},
 URL,Date,Math,JSON,Object,Array,String,Number,RegExp,Set,Promise,setTimeout,clearTimeout};
ctx.window=ctx;vm.createContext(ctx);
try{vm.runInContext(script,ctx);ok('script runs',true)}catch(e){ok('script runs: '+e.message,false)}
const run=c=>vm.runInContext(c,ctx);
(async()=>{
 // locked dashboard shows Get Pro
 run("CAND_PLAN={paidActive:false,freeLeft:10,freeTotal:10,pro:{active:false,amount:399,days:90}};renderProDash()");
 ok('locked Pro dashboard + price',els.proDash.innerHTML.includes('only ₹399')&&els.proDash.innerHTML.includes('Get HWP Pro'));
 // openPro shows modal, UPI still hidden
 run('openPro()');
 ok('Pay modal opens, UPI section hidden before Pay',els.proModal.style.display==='flex'&&els.proPayUtr.style.display==='none');
 // Pay click -> backend returns UPI, only then shown
 fetchCalls=[];fetchReply={ok:true,paymentId:'pay-1',amount:399,upiId:'testupi@bank',upiLink:'upi://pay?pa=testupi@bank&am=399.00',message:'Pay Rs399'};
 await run('startProPayment()');await new Promise(r=>setTimeout(r,30));
 ok('Pay click calls backend',fetchCalls.length===1&&fetchCalls[0].action==='requestCandidateProPlan');
 ok('UPI shown only after Pay',els.proPayUtr.style.display==='block'&&els.proUpiId.textContent.includes('testupi@bank'));
 ok('UPI link amount 399',els.proUpiLink.href.includes('am=399'));
 // UTR validation
 fetchCalls=[];el('proUtrInput').value='12';
 await run('submitProUtr()');await new Promise(r=>setTimeout(r,30));
 ok('short UTR blocked',fetchCalls.length===0&&els.proPayMsg.textContent.includes('valid UTR'));
 els.proUtrInput.value='UTR123456789';
 fetchReply={ok:true,submitted:true,plan:{paidActive:false,freeLeft:10,freeTotal:10,pro:{active:false,paymentPendingVerification:true}},message:'UTR submitted.'};
 await run('submitProUtr()');await new Promise(r=>setTimeout(r,30));
 ok('UTR submitted to backend',fetchCalls.length===1&&fetchCalls[0].action==='submitCandidateProPaymentProof'&&fetchCalls[0].utr==='UTR123456789');
 // active dashboard: badge, recommendations, message box
 el('pTitle').value='HR Executive';el('pSkills').value='Recruitment, Screening';el('pCity').value='Delhi';el('pHeadline').value='';el('pIndustry').value='';el('pPrefLoc').value='Delhi NCR';
 run("CAND_PLAN={paidActive:false,freeLeft:10,freeTotal:10,pro:{active:true,activeTill:'2027-03-21T00:00:00.000Z'}};renderProDash()");
 const dash=els.proDash.innerHTML;
 ok('active badge shown',dash.includes('PRIORITY BADGE')&&els.profileProBadge.style.display==='inline-flex');
 ok('recommendations rendered with Apply',dash.includes('Recommended jobs for you')&&dash.includes('recoCard')&&dash.includes('openApply('));
 ok('recruiter message box rendered',dash.includes('Message the recruiter directly')&&dash.includes('proMsgText'));
 const recos=run('proRecommendations()');
 ok('recommendations are 6 live jobs',Array.isArray(recos)&&recos.length===6);
 // message validation + send
 fetchCalls=[];el('proMsgText').value='hi';el('proMsgStatus');el('proMsgBtn');
 await run('sendProMessage()');await new Promise(r=>setTimeout(r,30));
 ok('short message blocked',fetchCalls.length===0&&els.proMsgStatus.textContent.includes('write your message'));
 els.proMsgText.value='Hello, I am an HR Executive looking for openings in Delhi.';
 fetchReply={ok:true,sent:true,message:'Message sent to the HR World Prime recruiter.'};
 await run('sendProMessage()');await new Promise(r=>setTimeout(r,30));
 ok('message sent to backend',fetchCalls.length===1&&fetchCalls[0].action==='sendCandidateProMessage');
 ok('message success shown',els.proMsgStatus.textContent.includes('Message sent'));
 console.log(`\n${pass} PASS, ${fail} FAIL`);process.exit(fail?1:0);
})();
