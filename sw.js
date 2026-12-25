/* HWP AI HUB offline shell — offline-mode-26dec
   Page internet bina/slow par bhi khule; online par hamesha fresh page.
   Backend data (script.google.com) kabhi cache nahi hota. */
const HWP_CACHE = "hwp-offline-v2";
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(HWP_CACHE)
      .then((cache) => cache.addAll(["./index.html","./ai-hub.html","./job-openings.html","./jobs.html",
          "./contact.html","./hire-staff.html","./about-hr-world-prime.html","./faq.html",
          "./books.html","./hwp-books-store.html","./ats-resume-builder.html",
          "./hr-internship.html","./offline-website.js"]))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== HWP_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const isPage = req.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/");
  if (isPage) {
    /* Network-first: online = fresh, offline/slow = last saved page turant */
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(HWP_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match("./index.html")))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((hit) => {
      const fresh = fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(HWP_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => hit);
      return hit || fresh;
    })
  );
});
