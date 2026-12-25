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
