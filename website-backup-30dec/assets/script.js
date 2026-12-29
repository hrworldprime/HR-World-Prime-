document.documentElement.classList.add('js');
document.addEventListener('DOMContentLoaded',()=>{
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const year=document.getElementById('year'); if(year) year.textContent=new Date().getFullYear();

 /* Audience tabs: active state from URL hash */
 function syncAudience(){
  const h=location.hash.replace('#','');
  document.querySelectorAll('[data-audience]').forEach(a=>{
   const on=a.dataset.audience===h;
   a.classList.toggle('active',on);
   if(on)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-seg]').forEach(a=>{
   a.classList.toggle('active',a.dataset.seg===(h||'clients'));
  });
 }
 syncAudience(); window.addEventListener('hashchange',syncAudience);

 /* FAQ accordion */
 document.querySelectorAll('.faq-item').forEach(item=>{
  const btn=item.querySelector('.faq-q'),panel=item.querySelector('.faq-a');
  btn.addEventListener('click',()=>{
   const open=item.classList.contains('open');
   document.querySelectorAll('.faq-item.open').forEach(o=>{
    o.classList.remove('open');o.querySelector('.faq-a').style.maxHeight='0';
    o.querySelector('.faq-q').setAttribute('aria-expanded','false');
   });
   if(!open){item.classList.add('open');panel.style.maxHeight=panel.scrollHeight+'px';
    btn.setAttribute('aria-expanded','true');}
  });
 });

 /* Scroll reveal */
 const els=document.querySelectorAll('.reveal');
 if(reduced||!('IntersectionObserver' in window)){els.forEach(e=>e.classList.add('in'));}
 else{
  const io=new IntersectionObserver(es=>es.forEach(e=>{
   if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}
  }),{threshold:.05,rootMargin:'0px 0px -5% 0px'});
  els.forEach(e=>io.observe(e));
  /* Anything already on screen shows immediately, no waiting on observer */
  requestAnimationFrame(()=>els.forEach(e=>{
   const r=e.getBoundingClientRect();
   if(r.top<window.innerHeight&&r.bottom>0)e.classList.add('in');
  }));
  /* Safety: never leave content hidden — reveal all after 1.5s regardless */
  setTimeout(()=>els.forEach(e=>e.classList.add('in')),1500);
 }

 /* Smooth page transition (internal pages only) */
 if(!reduced){
  document.querySelectorAll('a[href$=".html"]').forEach(a=>{
   a.addEventListener('click',e=>{
    if(e.metaKey||e.ctrlKey||a.target==='_blank')return;
    e.preventDefault();document.body.classList.add('leaving');
    setTimeout(()=>{location.href=a.href;},240);
   });
  });
  window.addEventListener('pageshow',()=>document.body.classList.remove('leaving'));
 }
});
