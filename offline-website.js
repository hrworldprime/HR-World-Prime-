/* HWP website offline — offline-mode-26dec (Nidhi Ma'am order 26 Dec 02:46 IST)
   Website pages internet bina/slow par bhi khulein, enquiry data device par
   save ho, internet wapas aate hi sync ho. Layout move nahi. */
(function () {
  "use strict";
  var Q_KEY = "hwpWebsiteEnquiryQueueV1";
  function load() { try { var v = JSON.parse(localStorage.getItem(Q_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function save(q) { try { localStorage.setItem(Q_KEY, JSON.stringify(q)); } catch (e) {} }
  function pill() {
    if (!document.body) return;
    var q = load(), offline = navigator.onLine === false;
    var el = document.getElementById("hwpOfflinePill");
    if (!offline && !q.length) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement("button");
      el.id = "hwpOfflinePill"; el.type = "button";
      el.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:9999;border:0;" +
        "border-radius:999px;padding:9px 14px;font:600 12.5px Inter,system-ui,sans-serif;" +
        "background:#123524;color:#f7ead2;box-shadow:0 8px 24px rgba(0,0,0,.25);cursor:pointer";
      el.title = "Tap to sync now";
      el.addEventListener("click", sync);
      document.body.appendChild(el);
    }
    el.textContent = offline
      ? ("Offline mode" + (q.length ? " · " + q.length + " saved on this device" : " · Website is ready"))
      : (q.length + " saved · tap to sync");
  }
  function sync() {
    var q = load();
    if (!q.length || navigator.onLine === false) { pill(); return; }
    var item = q[0];
    window.open(item.url, "_blank");
    q.shift(); save(q); pill();
  }
  window.hwpWebsiteOfflinePending = function () { return load().length; };
  window.hwpWebsiteOfflineSync = sync;
  /* Enquiry form: offline ho to data save, online par WhatsApp sync.
     Capture phase taaki purana handler offline me khali WhatsApp na khole. */
  document.addEventListener("submit", function (e) {
    var f = e.target;
    if (!f || f.id !== "hwpEnquiry" || navigator.onLine !== false) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var d = new FormData(f);
    var name = String(d.get("name") || "").trim(), city = String(d.get("city") || "").trim(),
        role = String(d.get("role") || "").trim();
    var err = document.getElementById("hwpEnquiryErr");
    if (!name || !city || !role) {
      if (err) { err.textContent = "Please fill your name, city and role."; err.style.display = "block"; }
      return;
    }
    if (err) err.style.display = "none";
    var lines = ["Hello HR World Prime, I have an enquiry.", "I am a: " + d.get("type"), "Name: " + name];
    if (String(d.get("company") || "").trim()) lines.push("Company/Institute: " + String(d.get("company")).trim());
    lines.push("City: " + city, "Role: " + role);
    if (String(d.get("detail") || "").trim()) lines.push("Openings/Experience: " + String(d.get("detail")).trim());
    if (String(d.get("message") || "").trim()) lines.push("Message: " + String(d.get("message")).trim());
    lines.push("Source: " + location.pathname.split("/").pop());
    var url = "https://wa.me/918700722831?text=" + encodeURIComponent(lines.join("\n"));
    var q = load();
    if (!q.some(function (x) { return x.url === url; })) {
      q.push({ url: url, queuedAt: new Date().toISOString() }); save(q);
    }
    if (err) {
      err.textContent = "Saved on this device. It will sync automatically when internet is back.";
      err.style.display = "block";
    }
    pill();
  }, true);
  window.addEventListener("online", pill);
  window.addEventListener("offline", pill);
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
      setTimeout(pill, 500);
    });
  }
  setTimeout(pill, 1500);
})();

/* HWP header brand + public footer cleanup — 30 Dec 2026 (Nidhi Ma'am order):
   header [logo] HWP AI HUB main, niche chota HR WORLD PRIME;
   public footer se Internal Access / Owner Login / Team Login hatao (cached purane page par bhi). */
(function(){
  var LOGO="data:image/webp;base64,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";
  function cleanFooter(){
    var footers=document.querySelectorAll('footer');
    footers.forEach(function(f){
      f.querySelectorAll('a').forEach(function(a){
        var t=(a.textContent||'').trim();
        if(t==='Owner Login'||t==='Team Login'||/owner-login\.html/.test(a.getAttribute('href')||''))a.remove();
      });
      f.querySelectorAll('h1,h2,h3,h4,strong,span,div,p').forEach(function(el){
        if(el.children.length===0&&(el.textContent||'').trim()==='Internal Access'){
          var box=el.parentElement;
          el.remove();
          if(box&&box!==f&&!(box.textContent||'').trim())box.remove();
        }
      });
    });
  }
  function brand(){
    var el=document.querySelector('header .logo,header .brand,.brand');
    if(!el||el.getAttribute('data-hwp-brand'))return;
    el.setAttribute('data-hwp-brand','1');
    el.setAttribute('aria-label','HWP AI HUB — HR World Prime home');
    el.style.cssText+=';display:inline-flex;align-items:center;gap:10px;text-decoration:none;line-height:1.05';
    el.innerHTML='<img src="'+LOGO+'" alt="HR World Prime logo" width="44" height="44" style="width:44px;height:44px;border-radius:50%;object-fit:cover;flex:0 0 auto">'
      +'<span style="display:flex;flex-direction:column;gap:2px">'
      +'<span style="font-size:18px;font-weight:850;letter-spacing:.045em;white-space:nowrap">HWP AI HUB</span>'
      +'<span style="font-size:10px;font-weight:700;letter-spacing:.22em;white-space:nowrap;opacity:.85">HR WORLD PRIME</span></span>';
  }
  function run(){try{cleanFooter();brand();}catch(e){}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);
  else run();
})();
