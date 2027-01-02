// Update 6.2 - Buy Now fix live: Credits tab ke 7 Buy Now button (4 Credit Pack + 3 Hiring Plan) payment screen se connect, click par Choose how to pay khulega, Buy Click/Payment Done/Payment Not Done notification jayegi, peeche silent request band, purani "Online payment is being set up" line hati. Nidhi Ma'am approval 2027-01-02 08:27 IST "Live kar do Buy Now fix" (preview approve). Code lock lagu, ye live unke bole par. Data delete/change 0, design/amount/coupon same.
// Update 6.1 - Sab account fix live: 10 screen dark words, naya golden logo sab jagah, header puri chaudi, form do column, width fitting kata nahi, sidebar fitting, purana cache show nahi. Nidhi Ma'am approval 2027-01-02 08:14 IST "Live kar do sab account fix" (10 preview approve). Code lock lagu, ye live unke bole par. Data delete/change 0, design emerald/gold same.
// Update 6.0 - Sab fix live: homepage registration button naam saaf, header puri chaudi, purana logo har jagah naya golden final logo, account screens light words dark visible. Nidhi Ma'am approval 2027-01-02 08:03 IST "Live kar do sab fix", pehle code lock order. Version counting: 5.9 ke baad 6.0 (5.19 ke baad agla 6.0). Data delete/change 0.
// Update 6.0 - Guru Assistant fix: HWP Guru + HWP Assistant dono button click par hamesha khulen, logged-in owner/team par login modal aur gate panel nahi rokega. Nidhi Ma'am approval 2027-01-02 07:57 IST "Live kar do Guru Assistant fix". Asli change owner-login file me, website par sirf version naam badla, baaki sab same.
// Update 6.0 - Candidate screen better: candidate ke samne exact 5 Recommended Companies (profile match, Details + Apply candidate account se, company phone/email screen par nahi), Owner/Team candidate card naam cut fix + Loading top 10 stuck fix. Nidhi Ma'am approval 2027-01-02 07:40 IST "Live kar do candidate screen better".
// Update 6.0 - ATS 3 templates exactly Fresher / Experience / Freelancer / Project, Choose Template cards gold highlight tick ek click select, gyan paragraph screen par nahi. Nidhi Ma'am approval 2027-01-02 07:39 IST "Live kar do 3 templates". Asli change ats-resume-builder.html + owner-login ATS tab me, website par sirf version naam badla, baaki sab same.
// Update 6.0 - Intern Account live (Daily Task 160 carry forward, Clients/Candidates/Institutes/Inquiries, 9 AM timing, evening report, owner live updates). Nidhi Ma'am approval 2027-01-02 07:26 IST "Live kar do intern account". Intern screen owner-login file me, backend Hub @116. Website par sirf version naam badla, baaki sab same.
// Update 6.0 - vertical sidebar Candidate + Client dashboard (upar green tabs left column me, active gold, baaki sab same) + Client Jobs tab Post a Job creation ke saath (My Jobs, Edit/Close/Reopen, Salary public par nahi, candidate side team verify/approval rule same). Nidhi Ma'am approval 2027-01-02 07:08 IST "Live kar do chaaro accounts me". Owner + Team sidebar owner-login file me alag se. Gyan nahi, light-words/coupon/festival/layout preserve.
// Update 6.0 - form layout fix: Share Hiring Requirement + Company Profile + Candidate Profile form side khali layout sahi, fields do column barabar (Nidhi Ma'am approval 2027-01-02 07:00 IST "Live kar do layout fix"). Sirf layout, fields/naam/button/design same, gyan wapas nahi, light-words + coupon + festival preserve.
// Update 6.0 - festival offer Upcoming Offers Client/Candidate dashboard par, FEST20 20% OFF festival window (festival se 7 din pehle se festival din tak), ek time par ek coupon bada wala, Book par discount nahi (Nidhi Ma'am approval 2027-01-02 06:56 IST).
// Update 6.0 - coupon offer visible (First Buy Offer 10% OFF NEWHUB10%, Tap to Apply) Client/Candidate payment par, Book par nahi (Nidhi Ma'am approval 2027-01-02 06:54 IST "Han live kar do").
// Update 6.0 - gyan explanatory paragraphs removed from all account screens (Nidhi Ma'am approval 2027-01-02 06:52 IST "Live kar do sab accounts se hata kar"). Source HTML se paragraph hate, heading/button/form/price same. 5.9 light-words colours preserve.
// Update 5.9 - payment screen (Choose how to pay, UPI + Scan QR, Card/Net Banking/Wallet Activating soon, first-buy coupon) + 5.6 final logo layer same.
// Wajah: favicon.svg/logo.svg ke andar final logo tha, lekin purana logo phone
// cache se dikh raha tha (CSS url(../favicon.svg) bina version ke tha).
// Isliye naya naam final-logo.svg?v=6.2 har jagah, taaki purana cache dikh hi na sake.
// Update 5.5 wala layout layer waise ka waisa rakha hai.
// Rollback: ye file hata do, purani files waise ki waise hain.
const CSS = "\n/* Update 5.5 - Claude artifact PURA layout: forest band, orbit, pill nav, card grid, cream bg */\n:root{--bg:#f6f5ef;--card:#fff;--ink:#0b1a13;--muted:#4f6358;--forest:#072a1d;--gold:#cfac5c;--gold2:#ecd394;--line:#0b3a2722}\nhtml{scroll-behavior:smooth}\nbody{background:var(--bg)!important;color:var(--ink)!important;font:16px/1.6 Figtree,system-ui,sans-serif!important;margin:0!important}\nh1,h2,h3{font-family:Marcellus,Georgia,serif!important;font-weight:400!important;line-height:1.15!important}\nh1{font-size:clamp(2.3rem,7vw,4.2rem)!important}h2{font-size:1.9rem!important}h3{font-size:1.3rem!important}\n.wrap,.w,main.wrap,.container{max-width:1060px!important;margin-left:auto!important;margin-right:auto!important;padding-left:20px!important;padding-right:20px!important;box-sizing:border-box!important}\n/* sticky forest top bar with gold pill nav (artifact .top/.tab) */\nheader,.topbar,.site-header{background:var(--forest)!important;color:#f4f1e4!important;border-bottom:1px solid var(--gold)!important;position:sticky!important;top:0!important;z-index:50!important}\nheader a,header nav a,.topbar a,.navlinks a,.links a{color:#f4f1e4!important;text-decoration:none!important}\nheader nav a,.navlinks a,.links a{border:1px solid transparent!important;border-radius:30px!important;padding:7px 14px!important;font-weight:600!important;font-size:.92rem!important;display:inline-block!important}\nheader nav a:hover,.navlinks a:hover,.links a:hover{border-color:var(--gold)!important;color:var(--gold2)!important}\nheader .brand,header .logo{font-family:Marcellus,Georgia,serif!important;color:var(--gold2)!important}\nmain .brand{font-family:Marcellus,Georgia,serif!important;color:var(--ink)!important}\nmain .brand b,main .brand strong{color:var(--ink)!important}\nmain .brand small{color:var(--muted)!important}\n.brand strong,.brand b,.logo b{color:var(--gold2)!important;font-family:Marcellus,Georgia,serif!important;letter-spacing:.04em}\n.brand small,.logo small{color:#cfe0d4!important}\n.brand-mark,.mark{border-radius:50%!important;border:1px solid var(--gold)!important}\n.topbar{font-size:.85rem!important;padding:6px 0!important}\n/* artifact band hero */\n.hero,.band,.page-hero,.hero-section{background:radial-gradient(circle at 85% 20%,#1b6a4a,var(--forest) 60%)!important;color:#f4f1e4!important;padding:52px 0!important;position:relative!important;overflow:hidden!important}\n.hero h1,.hero h2,.band h1,.band h2{color:#f4f1e4!important}\n.hero p,.band p,.hero .lead,.hero .sub{color:#e6e2d0!important}\n.hero .eyebrow,.band .eyebrow{color:var(--gold2)!important;letter-spacing:.18em!important;text-transform:uppercase!important;font-size:.8rem!important;font-weight:600!important}\n.hero-grid,.split{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))!important;gap:36px!important;align-items:center!important}\n.hero canvas,.band canvas{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;opacity:.55!important;pointer-events:none!important}\n/* artifact orbit */\n.u55-orbit{position:relative;width:min(340px,86vw);aspect-ratio:1;margin:auto}\n.u55-ring{position:absolute;inset:8%;border:1px solid #cfac5c77;border-radius:50%;animation:u55spin 28s linear infinite}\n.u55-ring span{position:absolute;width:92px;margin:-19px 0 0 -46px;padding:7px 0;text-align:center;border:1px solid var(--gold);border-radius:30px;background:#072a1dee;color:var(--gold2);font-size:.85rem;animation:u55spin 28s linear infinite reverse}\n.u55-ring span:nth-child(1){left:50%;top:0}.u55-ring span:nth-child(2){left:100%;top:50%}.u55-ring span:nth-child(3){left:50%;top:100%}.u55-ring span:nth-child(4){left:0;top:50%}\n.u55-core{position:absolute;inset:32%;border-radius:50%;display:grid;place-items:center;font:1.8rem Marcellus,serif;color:#0b1a13;background:radial-gradient(circle,#fbeab8,#b8923f);animation:u55glow 3s ease-in-out infinite}\n@keyframes u55spin{to{transform:rotate(360deg)}}@keyframes u55glow{50%{box-shadow:0 0 55px 14px #cfac5c88}}\n.u55-find{margin:20px 0 6px;max-width:440px}.u55-find input{background:#ffffff14!important;color:#fff!important;border:1px solid var(--gold)!important;border-radius:30px!important;padding:14px 20px!important;width:100%!important;box-sizing:border-box!important}\n.u55-find input::placeholder{color:#d5ddd4}.u55-find a{display:inline-block;margin:8px 12px 0 0;color:var(--gold2)!important;font-weight:600}\n/* buttons gold pill */\n.btn,button,.cta,input[type=submit],.nav-cta{display:inline-block;margin:8px 8px 0 0;padding:12px 24px!important;border:1px solid var(--gold)!important;border-radius:30px!important;font-weight:600!important;text-decoration:none!important;cursor:pointer;font-family:Figtree,system-ui,sans-serif!important}\n.btn.primary,.btn-primary,.gold,.cta-m,button[type=submit],#sendBtn,#pwBtn,#verifyBtn{background:linear-gradient(120deg,#ecd394,#b8923f)!important;color:#0b1a13!important;border:0!important}\n.btn.secondary{background:transparent!important;color:#f4f1e4!important}\n/* sections + card grid (artifact .grid/.card) */\n.section,section{padding-top:34px!important;padding-bottom:34px!important}\n.path-grid,.grid,.cards,.card-grid,.ecosystem-grid{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(250px,1fr))!important;gap:18px!important}\n.card,.path-card,.job-card,.panel,article.card{background:var(--card)!important;color:var(--ink)!important;border:1px solid var(--line)!important;border-top:3px solid var(--gold)!important;border-radius:12px!important;padding:22px!important;transition:transform .25s,box-shadow .25s;box-shadow:none!important}\n.card:hover,.path-card:hover,.job-card:hover{transform:translateY(-6px);box-shadow:0 16px 34px #0004!important}\n.card p,.path-card p{color:var(--muted)!important}\n.card a,.path-card a{font-weight:600}\n.section-head,.sec-head{max-width:760px;margin-bottom:22px}\n.eyebrow{color:#8a6d2f!important;letter-spacing:.16em!important;text-transform:uppercase!important;font-size:.8rem!important;font-weight:600!important}\n/* forms as artifact cards, two-column fields */\nform.card{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))!important;gap:0 22px!important}\nform.card .field{margin-bottom:14px}\nlabel{font-weight:600!important}\ninput,select,textarea{display:block;width:100%;box-sizing:border-box;padding:12px!important;margin-top:4px;border:1px solid var(--line)!important;border-radius:8px!important;background:var(--bg)!important;color:var(--ink)!important;font-family:Figtree,system-ui,sans-serif!important}\n.tabs,.method{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}\n.tab-on,.tab-in,.method button{border:1px solid var(--gold)!important;border-radius:30px!important;padding:7px 14px!important;font-weight:600!important;background:transparent!important;color:var(--ink)!important;text-decoration:none!important}\n.tab-on,.method button.on{background:var(--forest)!important;color:var(--gold2)!important}\n/* signin/registration/dashboard band header area */\nmain.wrap>.brand{margin-top:26px}\nmain.wrap>h1{margin-top:18px}\n/* footer forest band */\nfooter{background:var(--forest)!important;color:#f4f1e4!important;border-top:1px solid var(--gold)!important;padding:34px 0!important}\nfooter a{color:var(--gold2)!important}\n:focus-visible{outline:3px solid var(--gold)!important;outline-offset:2px}\n@media(max-width:640px){.hero,.band{padding:36px 0!important}header nav a,.navlinks a{padding:6px 10px!important}}\n@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}\n";
const JS = "\n(function(){\nvar still=matchMedia('(prefers-reduced-motion:reduce)').matches;\ndocument.querySelectorAll('.hero,.band').forEach(function(b){\n if(b.querySelector('canvas'))return;\n var c=document.createElement('canvas');b.prepend(c);var g=c.getContext('2d');\n var p=Array.from({length:45},function(){return{x:Math.random(),y:Math.random(),a:(Math.random()-.5)/1500,b:(Math.random()-.5)/1500}});\n (function draw(){var w=c.width=c.clientWidth,h=c.height=c.clientHeight;if(!w||!h)return;\n  p.forEach(function(n,i){if(!still){n.x=(n.x+n.a+1)%1;n.y=(n.y+n.b+1)%1}\n   g.fillStyle='#ecd394';g.fillRect(n.x*w,n.y*h,2,2);\n   p.slice(i+1).forEach(function(m){var d=Math.hypot((n.x-m.x)*w,(n.y-m.y)*h);if(d<110){g.strokeStyle='rgba(207,172,92,'+(1-d/110)+')';g.beginPath();g.moveTo(n.x*w,n.y*h);g.lineTo(m.x*w,m.y*h);g.stroke()}})});\n  if(!still)requestAnimationFrame(draw)})();\n});\nvar q=document.getElementById('u55q'),res=document.getElementById('u55res');\nif(q&&res){var map=[[/job|work|career|resume|fresher/i,'candidate-registration.html','Register as a candidate'],[/job|opening|vacan/i,'jobs.html','View jobs'],[/hire|staff|compan|recruit/i,'company-registration.html','Register your company'],[/freelance|gig|project/i,'freelance-gig-jobs-india.html','Freelance work']];\nq.addEventListener('input',function(){var v=q.value.trim();var m=map.filter(function(x){return x[0].test(v)});\nres.innerHTML=!v?'':m.length?m.map(function(x){return '<a href=\"'+x[1]+'\">'+x[2]+'</a>'}).join(''):'<a href=\"connect.html\">Ask our team</a>';});}\n})();\n";

// Update 5.9 - light words visible (preview v2 colours, Nidhi Ma'am approval 2027-01-02 06:48 IST "2nd vala apply to all").
// Sirf light words ka colour thoda dark, design/layout/gold box/size/font/weight/position same.
const CSS59 = "main h1,.card h2{color:#33544a!important}h1 .gold{color:#5c430f!important}.sub,.card p,.card li,.role span,.row span{color:#5a6b60!important}label,.card h3{color:#9a7b2d!important}input::placeholder,textarea::placeholder{color:#8a968c!important}.card{color:#33544a!important}input,select,textarea{color:#33544a!important}.row b,.role b,main .brand b{color:#33544a!important}.card a{color:#9a7b2d!important}#panel-candidates .cand-name{color:#33544a!important}#panel-candidates .cand-qual{color:#5a6b60!important}#panel-candidates .cand-profile,#panel-candidates .cand-chip,#panel-candidates .cand-page-label{color:#9a7b2d!important}";

// Update 6.0: Upcoming Offers section sirf Client + Candidate dashboard par.
const FESTIVAL_OFFERS = '<section id="hwp-upcoming-offers" style="margin:26px 0">'
  + '<div style="background:#072a1d;color:#f4f1e4;border:1.5px solid #cfac5c;border-radius:16px;padding:18px 20px">'
  + '<span style="display:inline-block;background:linear-gradient(120deg,#ecd394,#b8923f);color:#0b1a13;border-radius:20px;padding:3px 12px;font-size:.78rem;font-weight:800">Festival Coupon</span>'
  + '<h2 style="color:#ecd394;margin:10px 0 4px">Upcoming Offers</h2>'
  + '<p style="margin:0;font-size:1.15rem;font-weight:700">UP TO 20% OFF — On every festival</p>'
  + '<p style="margin:6px 0 0;color:#e6e2d0">Use code <b style="color:#ecd394">FEST20</b> during festival offer days. One coupon at a time — the bigger discount applies.</p></div>'
  + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-top:12px">'
  + [["Makar Sankranti / Pongal","14–15 Jan 2027"],["Republic Day","26 Jan 2027"],["Eid-ul-Fitr","10 Mar 2027"],["Holi","23 Mar 2027"],["Bakrid (Eid-ul-Zuha)","17 May 2027"],["Independence Day","15 Aug 2027"],["Raksha Bandhan","17 Aug 2027"],["Ganesh Chaturthi","4 Sep 2027"],["Navratri","30 Sep 2027"],["Dussehra","9 Oct 2027"],["Diwali","29 Oct 2027"],["Christmas","25 Dec 2027"]]
    .map(function (f) {
      return '<div style="background:#fff;border:1px solid #0b3a2722;border-top:3px solid #cfac5c;border-radius:12px;padding:14px 16px">'
        + '<b style="color:#33544a">' + f[0] + '</b><br><span style="color:#5a6b60">' + f[1] + '</span><br>'
        + '<span style="display:inline-block;background:#072a1d;color:#ecd394;border-radius:20px;padding:2px 10px;font-size:.75rem;font-weight:700;margin-top:8px">Up to 20% OFF</span></div>';
    }).join("")
  + '</div></section>';

// Update 6.0: form.card grid se fields right narrow column me ja rahe the, left side khali tha.
// form.card block, andar .grid do column; registration (fields seedha form me) do column hi rahega.
const CSS513 = "form.card:has(>.grid){display:block!important}"
  + "form.card>.grid{display:grid!important;grid-template-columns:1fr 1fr!important;gap:0 22px!important}"
  + "form.card:not(:has(>.grid)){display:grid!important;grid-template-columns:1fr 1fr!important;gap:0 22px!important}"
  + "form.card:not(:has(>.grid))>:not(.field){grid-column:1/-1}"
  + "@media(max-width:640px){form.card>.grid,form.card:not(:has(>.grid)){grid-template-columns:1fr!important}}";

const CSS514 = "@media(min-width:861px){"
+ "main.wrap{max-width:1240px!important;display:grid!important;grid-template-columns:232px minmax(0,1fr)!important;column-gap:24px!important;align-items:start!important}"
+ "main.wrap>*{grid-column:2;min-width:0}"
+ "main.wrap>.tabs{grid-column:1;grid-row:1/span 40;display:flex!important;flex-direction:column!important;flex-wrap:nowrap!important;align-items:stretch!important;gap:8px!important;position:sticky!important;top:20px!important;margin:0!important;padding:16px 14px!important;background:#072a1d!important;border:1.5px solid #cfac5c!important;border-radius:18px!important;max-height:calc(100vh - 40px);overflow-y:auto;overflow-x:hidden}"
+ "main.wrap>.tabs .tab{width:100%!important;text-align:left!important;margin:0!important;background:transparent!important;color:#f4f1e4!important;border:1px solid transparent!important;border-radius:12px!important;padding:11px 13px!important;white-space:normal!important}"
+ "main.wrap>.tabs .tab:hover{background:rgba(207,172,92,.18)!important}"
+ "main.wrap>.tabs .tab.on{background:linear-gradient(120deg,#ecd394,#b8923f)!important;color:#0b1a13!important;border-color:#cfac5c!important}"
+ ".hwp-side-brand{display:flex;align-items:center;gap:10px;padding:2px 4px 14px;border-bottom:1px solid rgba(207,172,92,.45);margin-bottom:6px}"
+ ".hwp-side-brand img{width:42px;height:42px;border-radius:50%;object-fit:cover}"
+ ".hwp-side-brand b{color:#ecd394;font-family:Marcellus,Georgia,serif;letter-spacing:.04em;line-height:1.15}"
+ ".hwp-side-brand small{display:block;color:#cfe0d4;font-size:.68rem;letter-spacing:.14em}"
+ "main.wrap>.top .brand{visibility:hidden}"
+ "}"
+ "@media(max-width:860px){main.wrap{display:block!important}"
+ "main.wrap>.tabs{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;position:sticky!important;top:0!important;z-index:20!important;background:#072a1d!important;border:1.5px solid #cfac5c!important;border-radius:16px!important;padding:10px!important;scrollbar-width:none}"
+ "main.wrap>.tabs::-webkit-scrollbar{display:none}"
+ "main.wrap>.tabs .tab{flex:0 0 auto!important;width:auto!important;background:transparent!important;color:#f4f1e4!important;border:1px solid transparent!important;border-radius:12px!important;margin:0!important}"
+ "main.wrap>.tabs .tab.on{background:linear-gradient(120deg,#ecd394,#b8923f)!important;color:#0b1a13!important}"
+ ".hwp-side-brand{display:none!important}}"
+ ".hwp-job-card{background:#fff;border:1px solid #0b3a2722;border-top:3px solid #cfac5c;border-radius:14px;padding:18px}"
+ ".hwp-job-card h3{margin:0 0 6px;color:#33544a}"
+ ".hwp-job-meta{color:#5a6b60;font-size:.95rem}"
+ ".hwp-job-status{display:inline-block;border-radius:20px;padding:2px 11px;font-size:.78rem;font-weight:800;background:#072a1d;color:#ecd394}"
+ ".hwp-job-status.closed{background:#e8e2d2;color:#5a6b60}"
+ ".hwp-job-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}";

const JS514 = String.raw`
(function(){
function esc(t){var d=document.createElement('div');d.textContent=t==null?'':String(t);return d.innerHTML;}
var tabs=document.querySelector('main.wrap>.tabs');
if(tabs&&!tabs.querySelector('.hwp-side-brand')){
  var brand=document.createElement('div');brand.className='hwp-side-brand';
  brand.innerHTML='<img src="/final-logo.svg?v=6.2" alt="HR World Prime logo"><span><b>HWP AI HUB</b><small>HR WORLD PRIME</small></span>';
  tabs.insertBefore(brand,tabs.firstChild);
}
var isCompany=/company-dashboard/.test(location.pathname);
if(!isCompany||!tabs||document.getElementById('panel-jobs'))return;
var reqTab=tabs.querySelector('[data-panel="requirement"]');
var jobsTab=document.createElement('button');
jobsTab.className='tab';jobsTab.type='button';jobsTab.dataset.panel='jobs';jobsTab.textContent='Jobs';
if(reqTab&&reqTab.nextSibling)tabs.insertBefore(jobsTab,reqTab.nextSibling);else tabs.appendChild(jobsTab);
var panel=document.createElement('section');
panel.className='panel';panel.id='panel-jobs';
panel.innerHTML='<div class="card">'
+'<div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap"><h2 style="margin:0">My Jobs</h2>'
+'<button class="btn gold" type="button" id="hwpPostJobBtn" style="margin:0">+ Post a Job</button></div>'
+'<div id="hwpJobsList" style="display:grid;gap:14px;margin-top:16px"></div></div>'
+'<form class="card" id="hwpJobForm" style="display:none;margin-top:18px"><h2 id="hwpJobFormTitle">Post a Job</h2>'
+'<div class="grid">'
+'<div class="field"><label>Job Title / Profile *</label><input id="hj_role" placeholder="e.g. Sales Executive" required></div>'
+'<div class="field"><label>Job Location *</label><input id="hj_location" placeholder="e.g. Gurugram" required></div>'
+'<div class="field"><label>Number of Openings *</label><input id="hj_openings" type="number" min="1" placeholder="e.g. 5" required></div>'
+'<div class="field"><label>Experience Required</label><select id="hj_experience"><option>Fresher</option><option>0-1 years</option><option>1-3 years</option><option>3-5 years</option><option>5+ years</option></select></div>'
+'<div class="field"><label>Work Mode</label><select id="hj_mode"><option>On-site</option><option>Hybrid</option><option>Remote</option></select></div>'
+'<div class="field"><label>Salary / Package</label><input id="hj_salary" placeholder="e.g. ₹25,000 - ₹35,000 per month"></div>'
+'<div class="field"><label>Skills</label><input id="hj_skills" placeholder="e.g. Sales, CRM, Hindi, English"></div>'
+'<div class="field"><label>Joining Timeline</label><input id="hj_timeline" placeholder="e.g. Immediate / 15 days"></div>'
+'</div>'
+'<div class="field"><label>Job Description</label><textarea id="hj_description" placeholder="Role, responsibilities and requirements"></textarea></div>'
+'<button class="btn gold" type="submit" id="hwpJobSubmit">Post Job</button>'
+'<button class="btn light" type="button" id="hwpJobCancel">Cancel</button>'
+'<div class="ok" id="hwpJobOk" style="display:none;margin-top:12px"></div></form>';
var reqPanel=document.getElementById('panel-requirement');
if(reqPanel&&reqPanel.nextSibling)reqPanel.parentNode.insertBefore(panel,reqPanel.nextSibling);
else if(reqPanel)reqPanel.parentNode.appendChild(panel);
function showPanel(id){
  document.querySelectorAll('.tab').forEach(function(x){x.classList.toggle('on',x.dataset.panel===id);});
  document.querySelectorAll('.panel').forEach(function(x){x.classList.toggle('on',x.id==='panel-'+id);});
  window.scrollTo({top:0,behavior:'smooth'});
}
jobsTab.onclick=function(){drawJobs();showPanel('jobs');};
if(location.hash==='#jobs'){drawJobs();showPanel('jobs');}
function loadJobs(){try{return JSON.parse(localStorage.getItem('hwp_company_requirements')||'[]')||[];}catch(e){return[];}}
function saveJobs(list){try{localStorage.setItem('hwp_company_requirements',JSON.stringify(list));}catch(e){}}
function fmtDate(d){if(!d)return '';var x=new Date(d);return isNaN(x)?'':x.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});}
var editIndex=-1;
function drawJobs(){
  var list=loadJobs();var box=document.getElementById('hwpJobsList');if(!box)return;
  if(!list.length){box.innerHTML='<p style="color:#5a6b60;margin:0">No jobs yet.</p>';return;}
  box.innerHTML=list.slice().reverse().map(function(r,ri){
    var i=list.length-1-ri;var closed=String(r.status||'Open').toLowerCase()==='closed';
    var meta=[r.location,r.mode,(r.openings?r.openings+' opening(s)':''),r.experience].filter(Boolean).join(' · ');
    return '<div class="hwp-job-card"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:start">'
    +'<h3>'+esc(r.role||'Job')+'</h3><span class="hwp-job-status'+(closed?' closed':'')+'">'+(closed?'Closed':'Open')+'</span></div>'
    +(meta?'<div class="hwp-job-meta">'+esc(meta)+'</div>':'')
    +(r.salary?'<div class="hwp-job-meta">'+esc(r.salary)+'</div>':'')
    +(r.skills?'<div class="hwp-job-meta">'+esc(r.skills)+'</div>':'')
    +((r.description||r.notes)?'<div class="hwp-job-meta" style="margin-top:6px">'+esc(r.description||r.notes)+'</div>':'')
    +(r.date?'<div class="hwp-job-meta" style="margin-top:6px">'+esc(fmtDate(r.date))+'</div>':'')
    +'<div class="hwp-job-actions"><button class="btn light" type="button" data-hj-edit="'+i+'" style="margin:0">Edit</button>'
    +'<button class="btn light" type="button" data-hj-toggle="'+i+'" style="margin:0">'+(closed?'Reopen':'Close')+'</button></div></div>';
  }).join('');
  box.querySelectorAll('[data-hj-edit]').forEach(function(b){b.onclick=function(){startEdit(Number(b.dataset.hjEdit));};});
  box.querySelectorAll('[data-hj-toggle]').forEach(function(b){b.onclick=function(){toggleJob(Number(b.dataset.hjToggle));};});
}
function val(id){return document.getElementById(id).value.trim();}
function setVal(id,v){document.getElementById(id).value=v||'';}
function openForm(edit){
  document.getElementById('hwpJobForm').style.display='block';
  document.getElementById('hwpJobFormTitle').textContent=edit?'Edit Job':'Post a Job';
  document.getElementById('hwpJobSubmit').textContent=edit?'Save Job':'Post Job';
  document.getElementById('hwpJobForm').scrollIntoView({behavior:'smooth',block:'start'});
}
function startEdit(i){
  var r=loadJobs()[i];if(!r)return;editIndex=i;
  setVal('hj_role',r.role);setVal('hj_location',r.location);setVal('hj_openings',r.openings);
  setVal('hj_experience',r.experience||'Fresher');setVal('hj_mode',r.mode||'On-site');
  setVal('hj_salary',r.salary);setVal('hj_skills',r.skills);
  setVal('hj_timeline',r.timeline);setVal('hj_description',r.description||r.notes);
  openForm(true);
}
function persist(r,list,index){
  saveJobs(list);drawJobs();
  var stat=document.getElementById('statReq');if(stat)stat.textContent=list.length;
  if(window.HWPAuth&&HWPAuth.portal){
    HWPAuth.portal('company','portalSaveRequirement',r).then(function(res){
      if(res&&res.ok&&res.requirement){
        var fresh=loadJobs();
        if(index>=0&&fresh[index]){fresh[index].id=res.requirement.id;fresh[index].status=res.requirement.status||fresh[index].status;}
        saveJobs(fresh);drawJobs();
      }
    }).catch(function(){});
  }
}
function toggleJob(i){
  var list=loadJobs();var r=list[i];if(!r)return;
  r.status=String(r.status||'Open').toLowerCase()==='closed'?'Open':'Closed';
  persist(r,list,i);
}
document.getElementById('hwpPostJobBtn').onclick=function(){
  editIndex=-1;document.getElementById('hwpJobForm').reset();openForm(false);
};
document.getElementById('hwpJobCancel').onclick=function(){
  editIndex=-1;document.getElementById('hwpJobForm').style.display='none';
};
document.getElementById('hwpJobForm').addEventListener('submit',function(e){
  e.preventDefault();
  var list=loadJobs();
  var old=editIndex>=0?list[editIndex]:null;
  var r={id:old&&old.id?old.id:'',role:val('hj_role'),location:val('hj_location'),
    openings:val('hj_openings'),experience:val('hj_experience'),mode:val('hj_mode'),
    salary:val('hj_salary'),skills:val('hj_skills'),description:val('hj_description'),
    timeline:val('hj_timeline'),notes:val('hj_description'),
    status:old&&old.status?old.status:'Open',date:old&&old.date?old.date:new Date().toISOString()};
  var index;
  if(editIndex>=0){list[editIndex]=r;index=editIndex;}else{list.push(r);index=list.length-1;}
  persist(r,list,index);
  var ok=document.getElementById('hwpJobOk');
  ok.textContent=editIndex>=0?'Job saved in your account.':'Job posted in your account.';
  ok.style.display='block';
  editIndex=-1;
  setTimeout(function(){document.getElementById('hwpJobForm').style.display='none';ok.style.display='none';},1600);
});
drawJobs();
setInterval(drawJobs,8000);
})();
`;

const CSS_RCAND = ".hwp-rc-head{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}"
+ ".hwp-rc-head h2{margin:0}"
+ ".hwp-rc-profile{color:#9a7b2d;font-weight:700;margin:6px 0 0}"
+ ".hwp-rc-list{display:grid;gap:14px;margin-top:16px}"
+ ".hwp-rc-card{background:linear-gradient(165deg,#FFFDF8,#FBF7EC);border:1px solid #eee3cb;border-top:3px solid #cfac5c;border-radius:18px;padding:18px;box-shadow:0 6px 22px rgba(0,26,21,.10)}"
+ ".hwp-rc-row{display:flex;align-items:center;gap:14px;flex-wrap:wrap}"
+ ".hwp-rc-rank{flex:0 0 auto;width:40px;height:40px;border-radius:50%;background:#072a1d;color:#ecd394;display:grid;place-items:center;font-weight:800;border:1.5px solid #cfac5c}"
+ ".hwp-rc-main{flex:1 1 220px;min-width:0}"
+ ".hwp-rc-company{font-size:19px;font-weight:800;color:#123128;line-height:1.3;overflow-wrap:anywhere}"
+ ".hwp-rc-opening{color:#4E5A4E;font-size:15px;margin-top:2px;overflow-wrap:anywhere}"
+ ".hwp-rc-match{display:inline-block;margin-top:8px;background:linear-gradient(120deg,#ecd394,#b8923f);color:#0b1a13;border-radius:20px;padding:2px 12px;font-size:.8rem;font-weight:800}"
+ ".hwp-rc-actions{display:flex;gap:8px;flex-wrap:wrap;margin-left:auto}"
+ ".hwp-rc-actions .btn{margin:0}"
+ ".hwp-rc-detail{margin-top:14px;border-top:1px solid #eee3cb;padding-top:12px;color:#33544a}"
+ ".hwp-rc-detail h4{margin:12px 0 4px;color:#9a7b2d}"
+ ".hwp-rc-detail p,.hwp-rc-detail li{color:#4E5A4E}"
+ ".hwp-rc-detail ul{margin:0;padding-left:20px}"
+ ".hwp-rc-detail a{color:#9a7b2d;font-weight:700}"
+ ".hwp-rc-msg{margin-top:10px;font-weight:700;color:#0b3d2c}"
+ ".hwp-rc-msg.err{color:#8a2b1d}"
+ ".hwp-rc-empty{color:#5a6b60;margin:0}"
+ "@media(max-width:640px){.hwp-rc-actions{margin-left:54px}}";

const JS_RCAND = String.raw`
(function(){
'use strict';
var STOP={the:1,and:1,for:1,with:1,job:1,jobs:1,work:1,india:1,indian:1};
function esc(t){return String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function words(x){
  var seen={},out=[];
  String(x||'').toLowerCase().split(/[^a-z0-9+#.]+/).forEach(function(w){
    w=w.replace(/^\.+|\.+$/g,'');
    if(w.length>2&&!STOP[w]&&!seen[w]){seen[w]=1;out.push(w);}
  });
  return out;
}
function has(hay,w){return hay.indexOf(w)>-1;}
function normCompany(v){
  return String(v==null?'':v).toLowerCase().replace(/&/g,' and ')
    .replace(/\([^)]*\)/g,' ')
    .replace(/\b(private limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp|inc\.?|company|co\.)\b/g,' ')
    .replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
}
// Match %: candidate profile ke bhare hue signals ke hisaab se earned/possible.
// Weights backend matchJob_ jaise: profile-title 3, skill 2, industry 2,
// location 2, experience 1. Job ke skills/category/description par partial
// credit hai taaki sirf title-word par match atke nahi. Cap 98%.
function scoreJob(profile,job){
  var title=String(job.title||'').toLowerCase();
  var cat=String(job.category||'').toLowerCase();
  var loc=String(job.location||'').toLowerCase();
  var mode=String(job.mode||'').toLowerCase();
  var skills=String(job.skills||'').toLowerCase();
  var desc=String(job.description||'').toLowerCase();
  var about=String(job.aboutCompany||'').toLowerCase();
  var earned=0,possible=0,roleScore=0,reasons=[];
  words(profile.profile).forEach(function(w){
    possible+=3;
    if(has(title,w)){earned+=3;reasons.push('Matches your profile');}
    else if(has(cat,w)||has(skills,w)){earned+=1.5;reasons.push('Matches your profile');}
    else if(has(desc,w)){earned+=1;}
  });
  words(profile.skills).forEach(function(w){
    possible+=2;
    if(has(skills,w)||has(title,w)||has(cat,w)){earned+=2;reasons.push('Matches your skill: '+w);}
    else if(has(desc,w)){earned+=1;reasons.push('Matches your skill: '+w);}
  });
  words(profile.industry).forEach(function(w){
    possible+=2;
    if(has(cat,w)||has(about,w)){earned+=2;reasons.push('Matches your industry');}
    else if(has(desc,w)){earned+=1;}
  });
  roleScore=earned;
  var phrase=String(profile.profile||'').toLowerCase().trim();
  if(phrase.split(/\s+/).length>1){
    possible+=2;
    if(has(title,phrase)){earned+=2;roleScore+=2;reasons.push('Matches your profile');}
  }
  var city=String(profile.location||profile.city||'').toLowerCase().split(',')[0].trim();
  if(city){
    possible+=2;
    if(has(loc,city)){earned+=2;reasons.push('In your preferred location');}
    else if(mode==='remote'&&/remote|work from home/.test(city)){earned+=2;reasons.push('Remote role');}
  }
  var exp=String(profile.experience||'').toLowerCase().trim();
  if(exp){
    possible+=1;
    var jexp=String(job.experience||'').toLowerCase();
    if(jexp&&has(jexp,exp)){earned+=1;reasons.push('Experience fits');}
    else if(/fresher/.test(exp)&&(/fresher/.test(jexp)||/(^|[^0-9])0\s*-/.test(jexp))){earned+=1;reasons.push('Experience fits');}
  }
  var seen={},uniq=[];
  reasons.forEach(function(r){if(!seen[r]){seen[r]=1;uniq.push(r);}});
  var pct=possible>0?Math.min(98,Math.round(100*earned/possible)):0;
  return {score:earned,roleScore:roleScore,possible:possible,pct:pct,reasons:uniq};
}
function hasProfileSignal(profile){
  return !!(words(profile.profile).length||words(profile.skills).length
    ||words(profile.industry).length
    ||String(profile.location||profile.city||'').trim());
}
// Exact 5: score>0 wali verified openings, ek company ek hi baar (uska best
// opening), top 5. Kam matched hon to utni hi — padding/fake company nahi.
function pickTop5(profile,jobs){
  if(!hasProfileSignal(profile)||!Array.isArray(jobs))return [];
  var best={},order=[];
  jobs.forEach(function(job){
    if(!job||!job.id||!job.company||!job.title)return;
    var key=normCompany(job.company);
    if(!key)return;
    var s=scoreJob(profile,job);
    if(s.score<=0||s.roleScore<=0)return; // sirf city/experience match par company recommend nahi
    var cur=best[key];
    if(!cur){best[key]={job:job,score:s.score,pct:s.pct,reasons:s.reasons,openings:1};order.push(key);}
    else{
      cur.openings+=1;
      if(s.score>cur.score||(s.score===cur.score&&String(job.title)<String(cur.job.title))){
        cur.job=job;cur.score=s.score;cur.pct=s.pct;cur.reasons=s.reasons;
      }
    }
  });
  return order.map(function(k){return best[k];})
    .sort(function(a,b){
      return b.score-a.score||b.pct-a.pct
        ||String(a.job.company).localeCompare(String(b.job.company));
    })
    .slice(0,5);
}
function applyPayload(job){
  return {jobId:job.id,title:job.title,company:job.company,location:job.location};
}
function detailHtml(job){
  function list(t){return String(t||'').split(';').map(function(x){return x.trim();}).filter(Boolean);}
  var desc=list(job.description),elig=list(job.eligibility);
  var skills=list(String(job.skills||'').replace(/,/g,';'));
  var web=String(job.website||'');
  var html='';
  if(desc.length)html+='<h4>Job Description</h4><ul>'+desc.map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul>';
  if(elig.length)html+='<h4>Candidate Requirements</h4><ul>'+elig.map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul>';
  if(skills.length)html+='<h4>Key Skills</h4><p>'+esc(skills.join(' · '))+'</p>';
  if(job.aboutCompany)html+='<h4>About Company</h4><p>'+esc(job.aboutCompany)+'</p>';
  html+='<h4>Opening Details</h4><p>'+esc(job.title)+' · '+esc(job.location)
    +(job.experience?' · '+esc(job.experience):'')
    +(job.mode?' · '+esc(job.mode):'')
    +(job.jobType?' · '+esc(job.jobType):'')
    +(job.category?' · '+esc(job.category):'')+'</p>';
  if(/^https?:\/\//i.test(web))html+='<p><a href="'+esc(web)+'" target="_blank" rel="noopener">Company Website</a></p>';
  return html;
}
// Whitelist render: sirf company/opening/location/match + detail fields.
// job object me phone/email/salary aa bhi jaye to yaha render nahi hoga.
function cardHtml(item,index,applied){
  var job=item.job;
  var done=!!(applied&&applied[job.id]);
  return '<div class="hwp-rc-card" data-rc-job="'+esc(job.id)+'">'
    +'<div class="hwp-rc-row">'
    +'<div class="hwp-rc-rank">'+(index+1)+'</div>'
    +'<div class="hwp-rc-main"><div class="hwp-rc-company">'+esc(job.company)+'</div>'
    +'<div class="hwp-rc-opening">'+esc(job.title)+' · '+esc(job.location)+'</div>'
    +'<span class="hwp-rc-match">'+item.pct+'% Match</span></div>'
    +'<div class="hwp-rc-actions">'
    +'<button class="btn light small hwp-rc-details" type="button" data-rc-details="'+esc(job.id)+'" aria-expanded="false">Details</button>'
    +(done
      ?'<button class="btn small" type="button" disabled>Applied ✓</button>'
      :'<button class="btn small hwp-rc-apply" type="button" data-rc-apply="'+esc(job.id)+'">Apply</button>')
    +'</div></div>'
    +'<div class="hwp-rc-detail" id="hwp-rc-detail-'+esc(job.id)+'" hidden>'+detailHtml(job)+'</div>'
    +'<div class="hwp-rc-msg" data-rc-msg="'+esc(job.id)+'" hidden></div>'
    +'</div>';
}
function renderCardsHtml(items,applied){
  return items.map(function(item,i){return cardHtml(item,i,applied);}).join('');
}
window.HWPRecommendedCompanies={
  scoreJob:scoreJob,pickTop5:pickTop5,applyPayload:applyPayload,
  renderCardsHtml:renderCardsHtml,normCompany:normCompany
};

// ---- DOM wiring (sirf candidate dashboard, sirf candidate session) ----
if(!/candidate-dashboard/.test(location.pathname))return;
var tabs=document.querySelector('main.wrap>.tabs')||document.querySelector('.tabs');
if(!tabs||document.getElementById('panel-recommended-companies'))return;
var session=null;
try{session=window.HWPAuth&&HWPAuth.getSession&&HWPAuth.getSession();}catch(e){}
if(!session||session.type!=='candidate')return; // guest: tab/panel banta hi nahi

var tab=document.createElement('button');
tab.className='tab';tab.type='button';tab.dataset.panel='recommended-companies';
tab.textContent='Recommended Companies';
var recTab=tabs.querySelector('[data-panel="recommended"]');
if(recTab&&recTab.nextSibling)tabs.insertBefore(tab,recTab.nextSibling);
else if(recTab)tabs.appendChild(tab);
else tabs.appendChild(tab);

var panel=document.createElement('section');
panel.className='panel';panel.id='panel-recommended-companies';
panel.innerHTML='<div class="card"><div class="hwp-rc-head"><h2>Recommended Companies</h2></div>'
  +'<p class="hwp-rc-profile" id="hwpRcProfile" hidden></p>'
  +'<div class="hwp-rc-list" id="hwpRcList"><p class="hwp-rc-empty">Loading recommended companies…</p></div></div>';
var recPanel=document.getElementById('panel-recommended');
if(recPanel&&recPanel.nextSibling)recPanel.parentNode.insertBefore(panel,recPanel.nextSibling);
else if(recPanel)recPanel.parentNode.appendChild(panel);
else tabs.parentNode.appendChild(panel);

var listEl=document.getElementById('hwpRcList');
var profileEl=document.getElementById('hwpRcProfile');
var currentItems=[],appliedMap={},loaded=false,loading=false,profileSig='',lastProfile={};

function localProfile(){
  try{return JSON.parse(localStorage.getItem('hwp_candidate')||'{}')||{};}
  catch(e){return {};}
}
function localApplied(){
  try{return JSON.parse(localStorage.getItem('hwp_applied_jobs')||'{}')||{};}
  catch(e){return {};}
}
function sigOf(p){
  return [p.profile,p.skills,p.industry,p.location,p.city,p.experience].join('|');
}
function withTimeout(promise,ms){
  return Promise.race([promise,new Promise(function(_,reject){
    setTimeout(function(){reject(new Error('TIMEOUT'));},ms);
  })]);
}
function emptyState(text,retry){
  listEl.innerHTML='<p class="hwp-rc-empty">'+esc(text)+'</p>'
    +(retry?'<p style="margin-top:12px"><button class="btn light small" type="button" id="hwpRcRetry" style="margin:0">Retry</button></p>':'');
  var b=document.getElementById('hwpRcRetry');
  if(b)b.onclick=function(){load(true);};
}
function bindCards(){
  listEl.querySelectorAll('[data-rc-details]').forEach(function(b){
    b.onclick=function(){
      var d=document.getElementById('hwp-rc-detail-'+b.dataset.rcDetails);
      if(!d)return;
      d.hidden=!d.hidden;
      b.setAttribute('aria-expanded',d.hidden?'false':'true');
      b.textContent=d.hidden?'Details':'Hide Details';
    };
  });
  listEl.querySelectorAll('[data-rc-apply]').forEach(function(b){
    b.onclick=function(){apply(b);};
  });
}
function draw(profile){
  var line=[profile.profile,profile.location||profile.city].filter(Boolean).join(' · ');
  profileEl.textContent=line;
  profileEl.hidden=!line;
  if(!hasProfileSignal(profile)){
    emptyState('Complete your profile — job profile, skills and preferred location — and recommended companies will appear here.',false);
    return;
  }
  if(!currentItems.length){
    emptyState('No matching company opening right now. Complete your profile and turn on Job Alerts.',false);
    return;
  }
  listEl.innerHTML=renderCardsHtml(currentItems,appliedMap)
    +(currentItems.length<5
      ?'<p class="hwp-rc-empty">More matching companies will appear here as new verified openings come.</p>'
      :'');
  bindCards();
}
function load(force){
  if(loading)return;
  var local=localProfile();
  if(loaded&&!force&&sigOf(local)===profileSig){
    var fresh=localApplied();
    Object.keys(fresh).forEach(function(k){appliedMap[k]=fresh[k];});
    if(currentItems.length)draw(lastProfile);
    return;
  }
  loading=true;
  listEl.innerHTML='<p class="hwp-rc-empty">Loading recommended companies…</p>';
  var jobsP=withTimeout(HWPAuth.portal('candidate','portalJobs',{}),25000);
  var getP=withTimeout(HWPAuth.portal('candidate','portalGet',{}),25000)
    .catch(function(){return null;});
  Promise.all([jobsP,getP]).then(function(out){
    loading=false;
    var jobsRes=out[0],getRes=out[1];
    if(!jobsRes||!jobsRes.ok||!Array.isArray(jobsRes.jobs)){
      loaded=false;
      emptyState('Please sign in again to see recommended companies in your candidate account.',true);
      return;
    }
    var profile=localProfile();
    if(getRes&&getRes.ok&&getRes.profile){
      Object.keys(getRes.profile).forEach(function(k){
        if(getRes.profile[k]!==''&&getRes.profile[k]!=null)profile[k]=getRes.profile[k];
      });
    }
    appliedMap=localApplied();
    if(getRes&&getRes.ok&&getRes.applications){
      Object.keys(getRes.applications).forEach(function(k){
        appliedMap[k]=getRes.applications[k];
      });
    }
    profileSig=sigOf(localProfile());lastProfile=profile;
    currentItems=pickTop5(profile,jobsRes.jobs);
    loaded=true;
    draw(profile);
  }).catch(function(){
    loading=false;loaded=false;
    emptyState('Recommended companies could not load. Please retry.',true);
  });
}
function apply(btn){
  var jobId=btn.dataset.rcApply;
  var item=currentItems.filter(function(x){return String(x.job.id)===String(jobId);})[0];
  if(!item)return;
  var msg=listEl.querySelector('[data-rc-msg="'+jobId+'"]');
  btn.disabled=true;btn.textContent='Applying…';
  if(msg){msg.hidden=true;msg.className='hwp-rc-msg';}
  HWPAuth.portal('candidate','portalApply',applyPayload(item.job)).then(function(res){
    if(res&&res.ok){
      appliedMap[jobId]=new Date().toISOString();
      try{localStorage.setItem('hwp_applied_jobs',JSON.stringify(appliedMap));}catch(e){}
      var stat=document.getElementById('statApplied');
      if(stat)stat.textContent=Object.keys(appliedMap).length;
      btn.textContent='Applied ✓';
      if(msg){msg.textContent='Application submitted successfully. It is saved in your Applied Jobs.';msg.hidden=false;}
    }else{
      btn.disabled=false;btn.textContent='Apply';
      if(msg){
        msg.textContent=(res&&res.error)||'Application could not be submitted. Please retry.';
        msg.className='hwp-rc-msg err';msg.hidden=false;
      }
    }
  }).catch(function(){
    btn.disabled=false;btn.textContent='Apply';
    if(msg){
      msg.textContent='Application could not be submitted. Please sign in again and retry.';
      msg.className='hwp-rc-msg err';msg.hidden=false;
    }
  });
}
function showPanel(){
  document.querySelectorAll('.tab').forEach(function(x){
    x.classList.toggle('on',x.dataset.panel==='recommended-companies');
  });
  document.querySelectorAll('.panel').forEach(function(x){
    x.classList.toggle('on',x.id==='panel-recommended-companies');
  });
  window.scrollTo({top:0,behavior:'smooth'});
  load(false);
}
tab.onclick=showPanel;
if(location.hash==='#recommended-companies')showPanel();
})();
`;


// Update 6.0: header puri chaudi, registration button naam saaf, final logo har jagah.
const CSS60 = "header,.topbar,.site-header{width:100%!important;max-width:none!important;margin:0!important;border-radius:0!important;left:0!important;right:0!important;box-sizing:border-box!important}"
+ ".header-in,.nav-wrap,.topbar-in,header .wrap,header .container{width:100%!important;max-width:1240px!important;margin-left:auto!important;margin-right:auto!important;box-sizing:border-box!important}"
+ "header a[href*='company-registration']{background:#fff!important;color:#0b2e21!important;border:1.5px solid #cfac5c!important;font-weight:800!important}"
+ "header a[href*='candidate-registration']{background:linear-gradient(120deg,#ecd394,#b8923f)!important;color:#0b1a13!important;border:1.5px solid #cfac5c!important;font-weight:800!important}"
+ "header a[href*='registration'] span,header a[href*='registration'] b{color:inherit!important}"
+ ".brand-mark,.mark,.logo-mark{background:url(/final-logo.svg?v=6.2) center/cover no-repeat!important;color:transparent!important}"
+ ".brand-mark::before,.brand-mark::after,.mark::before,.mark::after,.logo-mark::before,.logo-mark::after{content:none!important}"
+ "header .brand img,header .logo img,.brand-logo{content:url(/final-logo.svg?v=6.2)!important;object-fit:cover!important;border-radius:50%!important}";
// Update 6.0: account screens light words aur dark (preview 04/05), niche wale words bhi dikhen.
const CSS60_ACCOUNT = "main h1{color:#0f3527!important}.card h2{color:#0b2e21!important}"
+ "h1 .gold{color:#5c430f!important}.sub,.card p,.card li,.role span,.row span{color:#2c3a32!important}"
+ "label,.card h3{color:#664a10!important}input::placeholder,textarea::placeholder{color:#46554c!important}"
+ ".card{color:#0f3527!important}input,select,textarea{color:#0f3527!important}"
+ ".row b,.role b,main .brand b{color:#0f3527!important}.card a{color:#664a10!important}"
+ "#panel-candidates .cand-name{color:#0f3527!important}#panel-candidates .cand-qual{color:#33473c!important}"
+ "#panel-candidates .cand-profile,#panel-candidates .cand-chip,#panel-candidates .cand-page-label{color:#664a10!important}";


// Update 6.1: sab account fix — style body ke aakhir me lagega taaki page ki purani
// cream-heading CSS se upar rahe (6.0 me heading halki reh gayi thi).
const CSS61 = "html,body{overflow-x:hidden!important;max-width:100%!important}"
+ "header,.topbar,.site-header{width:100%!important;max-width:none!important;margin:0!important;border-radius:0!important;box-sizing:border-box!important}"
+ "img.mark,.brand img,header .brand img,header .logo img,.brand-logo{content:url(/final-logo.svg?v=6.2)!important;object-fit:cover!important;border-radius:50%!important}"
+ ".brand-mark,.mark,.logo-mark{background-image:url(/final-logo.svg?v=6.2)!important;background-size:cover!important;background-position:center!important}"
+ "header a[href*='company-registration']{background:#fff!important;color:#0b2e21!important;-webkit-text-fill-color:#0b2e21!important;border:1.5px solid #cfac5c!important;font-weight:800!important}"
+ "header a[href*='candidate-registration']{background:linear-gradient(120deg,#ecd394,#b8923f)!important;color:#0b1a13!important;-webkit-text-fill-color:#0b1a13!important;border:1.5px solid #cfac5c!important;font-weight:800!important}"
+ "img{max-width:100%!important}";
const CSS61_ACCOUNT = "body main.wrap>h1,body main h1{color:#0b2e21!important;-webkit-text-fill-color:#0b2e21!important;background:none!important}"
+ "body main h1 .gold,body main h1 span{color:#7a5a12!important;-webkit-text-fill-color:#7a5a12!important;background:none!important}"
+ "body .card h2,body .panel h2,body section h2,body .card h3{color:#0b2e21!important;-webkit-text-fill-color:#0b2e21!important}"
+ "body label{color:#5c430f!important}body .sub,body .card p,body .card li{color:#2c3a32!important}"
+ "body main .brand b,body main .brand strong{color:#0b2e21!important}body main .brand small{color:#3d4f45!important}"
+ "body input::placeholder,body textarea::placeholder{color:#46554c!important;opacity:1!important}"
+ "body input,body select,body textarea{color:#0b2e21!important;width:100%!important;max-width:100%!important;box-sizing:border-box!important}"
+ "body main.wrap{width:100%!important;box-sizing:border-box!important;overflow-x:hidden!important}"
+ "body form.card:has(>.grid){display:block!important}body form.card>.grid{display:grid!important;grid-template-columns:1fr 1fr!important;gap:0 22px!important}"
+ "body .stats{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))!important;gap:14px!important}"
+ "body .card>button,body form>button[type=submit]{display:block!important;width:100%!important;max-width:100%!important;margin:12px 0 0!important;text-align:center!important;box-sizing:border-box!important}"
+ "body .tabs{background:transparent!important}body .tabs a,body .tab-in{color:#0b2e21!important;-webkit-text-fill-color:#0b2e21!important;background:#fff!important}"
+ "body .tab-on{background:#072a1d!important;color:#ecd394!important;-webkit-text-fill-color:#ecd394!important}"
+ "body .signout{color:#0b2e21!important;-webkit-text-fill-color:#0b2e21!important;background:#fff!important;border:1.5px solid #cfac5c!important}"
+ "@media(max-width:640px){body form.card>.grid{grid-template-columns:1fr!important}}";
const JS61 = "(function(){try{"
+ "document.querySelectorAll('img.mark,.brand img,header img').forEach(function(i){"
+ "var a=(i.getAttribute('alt')||'').toLowerCase();"
+ "if(i.classList.contains('mark')||a.indexOf('logo')>-1){i.src='/final-logo.svg?v=6.2';}});"
+ "}catch(e){}})();";


// Update 6.2: Credits tab Buy Now fix — packBtn/planBtn payment screen se jude nahi the,
// click peeche silent request bhej deta tha. Ab capture me rok kar HWPPay khulega
// (notification payment screen ke andar se hi jati hai), silent request band.
const JS62 = String.raw`
(function(){
var MAP={249:"5 Credits",499:"10 Credits",1499:"25 Credits",3499:"100 Credits",
1999:"30 Days Hiring Plan",4299:"90 Days Hiring Plan",9999:"365 Days Hiring Plan"};
function amountOf(btn){
  var d=btn.dataset||{};
  var p=parseFloat(d.price||d.hwpPrice||d.amount||"");
  if(p>0&&MAP[p])return p;
  for(var k in d){var v=parseFloat(String(d[k]).replace(/[^0-9.]/g,""));if(MAP[v])return v;}
  var el=btn;
  for(var i=0;i<6&&el;i++){
    var t=(el.textContent||"").replace(/,/g,"");
    var m=t.match(/₹\s*([0-9]+(?:\.[0-9]+)?)/);
    if(m&&MAP[parseFloat(m[1])])return parseFloat(m[1]);
    el=el.parentElement;
  }
  return 0;
}
function nameOf(btn,amt){
  var d=btn.dataset||{};
  if(d.name)return d.name;
  if(d.hwpItem)return d.hwpItem;
  return MAP[amt]||"Credits / Plan";
}
function openPay(name,amt){
  if(window.HWPPay){window.HWPPay(name,amt);return;}
  var sc=document.createElement("script");
  sc.src="/assets/hwp-pay.js?v=6.2";
  sc.onload=function(){if(window.HWPPay)window.HWPPay(name,amt);};
  document.body.appendChild(sc);
}
document.addEventListener("click",function(e){
  var t=e.target.closest?e.target.closest(".packBtn,.planBtn"):null;
  if(!t)return;
  var amt=amountOf(t);
  if(!amt)return;
  e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
  openPay(nameOf(t,amt),amt);
},true);
// Purani "Online payment is being set up..." line screen se hatao (backend text).
function scrubNote(){
  try{
    var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),n;
    while((n=w.nextNode())){
      if(n.nodeValue&&/Online payment is being set up/i.test(n.nodeValue)){
        n.nodeValue=n.nodeValue.replace(/Online payment is being set up[^.]*\.?\s*/i,"");
      }
    }
  }catch(e){}
}
scrubNote();
try{new MutationObserver(function(){scrubNote();}).observe(document.body,{childList:true,subtree:true});}catch(e){}
})();
`;

const ACCOUNT_PAGES = ["/company-dashboard.html","/candidate-dashboard.html","/candidate-signin.html","/company-signin.html","/candidate-registration.html","/company-registration.html"];

export async function onRequest(context) {
  const response = await context.next();
  const type = response.headers.get("content-type") || "";
  const path = new URL(context.request.url).pathname;
  if (type.includes("text/css")) {
    let css = await response.text();
    css = css.replace(/url\((["']?)(?:\.\.\/|\/|\.\/)?(?:favicon|logo|final-logo)\.svg(?:\?v=[^)"']*)?\1\)/g, "url(/final-logo.svg?v=6.2)");
    const h = new Headers(response.headers);
    h.delete("content-length"); h.delete("etag");
    h.set("x-hwp-update", "6.2");
    h.set("cache-control", "no-store, max-age=0, must-revalidate");
    return new Response(css, { status: response.status, statusText: response.statusText, headers: h });
  }
  if (!type.includes("text/html")) return response;
  let html = await response.text();
  // Update 5.6 logo: har purana logo reference naye naam final-logo.svg?v=6.2 par
  html = html.replace(/https:\/\/hrworldprime\.github\.io\/HR-World-Prime-\/og-image\.(?:jpg|svg)(\?v=[^"']*)?/g, "https://hrworldprime.com/og-image.svg?v=6.2");
  html = html.replace(/(["'])og-image\.(?:jpg|svg)(\?v=[^"']*)?(["'])/g, "$1https://hrworldprime.com/og-image.svg?v=6.2$3");
  html = html.replace(/https:\/\/hrworldprime\.com\/(?:favicon|logo|final-logo)\.svg(\?v=[^"']*)?/g, "https://hrworldprime.com/final-logo.svg?v=6.2");
  html = html.replace(/(["'])(?:\.\.\/|\/|\.\/)?(?:favicon|logo|final-logo)\.svg(\?v=[^"']*)?(["'])/g, "$1/final-logo.svg?v=6.2$3");
  html = html.replace(/url\((["']?)(?:\.\.\/|\/|\.\/)?(?:favicon|logo|final-logo)\.svg(?:\?v=[^)"']*)?\1\)/g, "url(/final-logo.svg?v=6.2)");
  // JS ke andar embedded purana logo (LOGO="data:image/...") bhi final logo par
  html = html.replace(/LOGO\s*=\s*"data:image\/[^"]*"/g, 'LOGO="/final-logo.svg?v=6.2"');
  html = html.replace(/LOGO\s*=\s*'data:image\/[^']*'/g, "LOGO='/final-logo.svg?v=6.2'");
  // alt="HR World Prime logo" wale img ka data URI src bhi final logo par
  html = html.replace(/src=(["'])data:image\/[^"']*\1([^>]*alt=["'][^"']*logo[^"']*["'])/gi, 'src="/final-logo.svg?v=6.2"$2');
  html = html.replace(/(<img[^>]*alt=["'][^"']*logo[^"']*["'][^>]*src=)(["'])data:image\/[^"']*\2/gi, '$1"/final-logo.svg?v=6.2"');
  // Connect Us: visible wording badlo, wa.me link same rakho, number screen par nahi
  html = html.replace(/WhatsApp\s*(?:\+?91[\s-]?)?87007[\s-]?22831/g, "Connect Us");
  html = html.replace(/>\s*(?:\+?91[\s-]?)?87007[\s-]?22831\s*</g, ">Connect Us<");
  html = html.replace(/WhatsApp Us/g, "Connect Us").replace(/Message us on WhatsApp/g, "Connect Us").replace(/Buy on WhatsApp/g, "Connect Us").replace(/Chat on WhatsApp/g, "Connect Us");
  if (!html.includes('rel="icon"') && html.includes("</head>")) html = html.replace("</head>", '<link rel="icon" href="/final-logo.svg?v=6.2"></head>');
  if (!html.includes('property="og:image"') && html.includes("</head>")) html = html.replace("</head>", '<meta property="og:image" content="https://hrworldprime.com/og-image.svg?v=6.2"></head>');
  html = html.replace(/\?v=(?:5\.[0-9]+|6\.[0-9]+)[a-z0-9]*/g, "?v=6.2");
  if (!html.includes("Update 5.4") && !html.includes("Update 5.5")) {
    const fonts = html.includes("Marcellus") ? "" : '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700&family=Marcellus&display=swap" rel="stylesheet">';
    const style = fonts + '<style id="hwp-update-5-5-layout">' + CSS + '</style>';
    html = html.includes("</head>") ? html.replace("</head>", style + "</head>") : style + html;
    const script = '<script id="hwp-update-5-5-layout-js">' + JS + '<\/script>';
    html = html.includes("</body>") ? html.replace("</body>", script + "</body>") : html + script;
  }
  // Update 5.9: UPI ID likhi hui screen par show nahi hogi
  html = html.split("8700722831@nyes").join("").replace(/Pay by UPI to:\s*/g, "Pay by UPI");
  if (!html.includes("hwp-pay.js")) {
    const pay = '<script src="/assets/hwp-pay.js?v=6.2" defer><\/script>';
    html = html.includes("</body>") ? html.replace("</body>", pay + "</body>") : html + pay;
  }

  // Update 5.9: account screens par light words visible (v2 colours)
  if (ACCOUNT_PAGES.includes(path) || ACCOUNT_PAGES.includes(path + ".html")) {
    const s59 = '<style id="hwp-update-5-9-visible-words">' + CSS59 + '</style>';
    html = html.includes("</head>") ? html.replace("</head>", s59 + "</head>") : s59 + html;
  }


  // Update 6.0: form layout fix account screens par
  if (ACCOUNT_PAGES.includes(path) || ACCOUNT_PAGES.includes(path + ".html")) {
    const s513 = '<style id="hwp-update-5-15-form-layout">' + CSS513 + '</style>';
    html = html.includes("</head>") ? html.replace("</head>", s513 + "</head>") : s513 + html;
  }


  // Update 6.0: vertical sidebar Candidate + Client dashboard, Client Jobs tab + Post a Job.
  if (path === "/company-dashboard.html" || path === "/company-dashboard" || path === "/candidate-dashboard.html" || path === "/candidate-dashboard") {
    const s514 = '<style id="hwp-update-5-15-sidebar">' + CSS514 + '</style>';
    html = html.includes("</head>") ? html.replace("</head>", s514 + "</head>") : s514 + html;
    const j514 = '<script id="hwp-update-5-15-sidebar-js">' + JS514 + '<\/script>';
    html = html.includes("</body>") ? html.replace("</body>", j514 + "</body>") : html + j514;
  }

  // Update 6.0: Recommended Companies sirf candidate dashboard par.
  if (path === "/candidate-dashboard.html" || path === "/candidate-dashboard") {
    const srcCss = '<style id="hwp-recommended-companies-css">' + CSS_RCAND + '</style>';
    html = html.includes("</head>") ? html.replace("</head>", srcCss + "</head>") : srcCss + html;
    const srcJs = '<script id="hwp-recommended-companies-js">' + JS_RCAND + '<\/script>';
    html = html.includes("</body>") ? html.replace("</body>", srcJs + "</body>") : html + srcJs;
  }

  // Update 6.0: Upcoming Offers Client + Candidate dashboard par, foot se pehle.
  if ((path === "/company-dashboard.html" || path === "/company-dashboard" || path === "/candidate-dashboard.html" || path === "/candidate-dashboard") && !html.includes("hwp-upcoming-offers")) {
    if (html.includes('<p class="foot">')) html = html.replace('<p class="foot">', FESTIVAL_OFFERS + '<p class="foot">');
    else if (html.includes("</main>")) html = html.replace("</main>", FESTIVAL_OFFERS + "</main>");
  }

  // Update 6.0: sab fix CSS har page par, account par dark words extra.
  {
    let css60 = CSS60;
    if (ACCOUNT_PAGES.includes(path) || ACCOUNT_PAGES.includes(path + ".html")) css60 += CSS60_ACCOUNT;
    const s60 = '<style id="hwp-update-6-0-all-fix">' + css60 + '</style>';
    html = html.includes("</head>") ? html.replace("</head>", s60 + "</head>") : s60 + html;
  }

  // Update 6.1: For Clients/For Candidates bina bole likha tha — sirf Clients/Candidates.
  html = html.replace(/>For Clients</g, ">Clients<").replace(/>For Candidates</g, ">Candidates<");
  // Update 6.1: purani logo image files (png/jpg/webp) bhi final logo par.
  html = html.replace(/(["'])(?:\.\.\/|\/|\.\/)?(?:hr-logo|brand-logo)[^"']*\.(?:svg|png|jpe?g|webp)(\?v=[^"']*)?(["'])/gi, "$1/final-logo.svg?v=6.2$3");
  // Update 6.1: sab account fix style + logo script body ke aakhir me (sabse upar jeetega).
  {
    let css61 = CSS61;
    if (ACCOUNT_PAGES.includes(path) || ACCOUNT_PAGES.includes(path + ".html")) css61 += CSS61_ACCOUNT;
    const s61 = '<style id="hwp-update-6-1-all-account">' + css61 + '</style>'
      + '<script id="hwp-update-6-1-logo">' + JS61 + '<\/script>';
    const bi = html.lastIndexOf("</body>");
    html = bi > -1 ? html.slice(0, bi) + s61 + html.slice(bi) : html + s61;
  }

  // Update 6.2: Buy Now fix sirf company dashboard Credits tab par.
  if (path === "/company-dashboard.html" || path === "/company-dashboard") {
    const j62 = '<script id="hwp-update-6-2-buy-now">' + JS62 + '<\/script>';
    const bi62 = html.lastIndexOf("</body>");
    html = bi62 > -1 ? html.slice(0, bi62) + j62 + html.slice(bi62) : html + j62;
  }
  const headers = new Headers(response.headers);
  headers.delete("content-length"); headers.delete("etag");
  headers.set("x-hwp-update", "6.2");
  headers.set("cache-control", "no-store, max-age=0, must-revalidate");
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
}
