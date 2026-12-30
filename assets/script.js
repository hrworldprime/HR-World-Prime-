document.documentElement.classList.add('js');
document.addEventListener('DOMContentLoaded',()=>{
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const year=document.getElementById('year'); if(year) year.textContent=new Date().getFullYear();

 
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

 
 const els=document.querySelectorAll('.reveal');
 if(reduced||!('IntersectionObserver' in window)){els.forEach(e=>e.classList.add('in'));}
 else{
  const io=new IntersectionObserver(es=>es.forEach(e=>{
   if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}
  }),{threshold:.05,rootMargin:'0px 0px -5% 0px'});
  els.forEach(e=>io.observe(e));
  
  requestAnimationFrame(()=>els.forEach(e=>{
   const r=e.getBoundingClientRect();
   if(r.top<window.innerHeight&&r.bottom>0)e.classList.add('in');
  }));
  
  setTimeout(()=>els.forEach(e=>e.classList.add('in')),1500);
 }

 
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


// HWP motion layer: scroll progress, reveal choreography and sticky-header state.
(function(){
  function initHwpMotion(){
    var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var header=document.querySelector('header');
    var bar=document.createElement('div');
    bar.className='hwp-motion-progress';
    bar.setAttribute('aria-hidden','true');
    bar.innerHTML='<span></span>';
    if(document.body)document.body.appendChild(bar);
    var fill=bar.firstElementChild;
    function update(){
      var max=document.documentElement.scrollHeight-window.innerHeight;
      var progress=max>0?Math.min(1,Math.max(0,window.scrollY/max)):0;
      if(fill)fill.style.transform='scaleX('+progress+')';
      if(header)header.classList.toggle('hwp-scrolled',window.scrollY>12);
    }
    update();
    window.addEventListener('scroll',update,{passive:true});
    window.addEventListener('resize',update,{passive:true});
    if(reduce||!('IntersectionObserver' in window)){
      document.querySelectorAll('.hwp-reveal').forEach(function(el){el.classList.add('hwp-visible');});
      return;
    }
    var targets=document.querySelectorAll('.hero-copy,.network-card,section .eyebrow,section h2,section .sub,.card,.panel,.step,.row,.contact,.cta-band,.faq-item,footer .footer-grid>div');
    targets.forEach(function(el,i){
      if(el.closest('.hero')){return;}
      el.classList.add('hwp-reveal');
      if(el.classList.contains('card')||el.classList.contains('panel')||el.classList.contains('contact'))el.setAttribute('data-hwp-delay',String((i%3)+1));
    });
    document.documentElement.classList.add('hwp-motion-ready');
    var observer=new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if(entry.isIntersecting){entry.target.classList.add('hwp-visible');observer.unobserve(entry.target);}
      });
    },{threshold:.08,rootMargin:'0px 0px -36px 0px'});
    targets.forEach(function(el){if(!el.closest('.hero'))observer.observe(el);else el.classList.add('hwp-visible');});
    window.setTimeout(function(){targets.forEach(function(el){if(el.getBoundingClientRect().top<window.innerHeight)el.classList.add('hwp-visible');});},900);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initHwpMotion,{once:true});
  else initHwpMotion();
})();
