/* Invisible exact IST timing record — camera jaisa, screen par koi text nahi.
   Sirf footer me chhota live IST clock (HH:MM:SS) chalta hai.
   Record backend Activity Log me jata hai jab endpoint deploy hoga. */
(function(){
 var ENDPOINT=window.HWP_ACTIVITY_ENDPOINT||'';
 var start=Date.now();
 function ist(d){try{return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(d||new Date());}catch(e){return (d||new Date()).toISOString();}}
 function clock(){try{return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date());}catch(e){return '';}}
 function elapsed(){var s=Math.floor((Date.now()-start)/1000);var h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return (h?h+'h ':'')+(m||h?m+'m ':'')+x+'s';}
 function page(){return location.pathname.split('/').pop()||'index.html';}
 function send(action,extra){
  var d={timestamp_ist:ist()+' IST',time_hhmmss:clock(),elapsed:elapsed(),action:action,source:'hrworldprime.kesug.com/'+page()};
  if(extra)for(var k in extra)d[k]=extra[k];
  if(ENDPOINT){try{navigator.sendBeacon(ENDPOINT,new Blob([JSON.stringify(d)],{type:'text/plain'}));}catch(e){}}
  return d;
 }
 window.HWPRecord=send;
 /* Footer live IST clock — sirf timing, koi label text nahi */
 function mountClock(){
  var host=document.querySelector('footer .wrap')||document.querySelector('footer')||document.body;
  if(!host||document.getElementById('hwpIstClock'))return;
  var el=document.createElement('div');el.id='hwpIstClock';el.setAttribute('aria-hidden','true');
  el.style.cssText='font-size:12px;letter-spacing:.14em;opacity:.65;text-align:center;padding:10px 0 2px;font-variant-numeric:tabular-nums;';
  host.appendChild(el);
  var tick=function(){el.textContent=clock()+' IST';};tick();setInterval(tick,1000);
 }
 document.addEventListener('DOMContentLoaded',function(){
  mountClock();
  send('Page Open');
  document.querySelectorAll('a[href*="company-registration"],a[href*="candidate-registration"]').forEach(function(a){
   a.addEventListener('click',function(){send(a.href.indexOf('company')>-1?'Company Registration Click':'Candidate Registration Click');});
  });
  /* Sign In / Submit record form page ke inline handler se jata hai (naam/email/phone ke saath), duplicate nahi */
 });
 window.addEventListener('pagehide',function(){send('Page Close');});
})();
