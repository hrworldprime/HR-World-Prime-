/* Update 5.12 - festival offer: Upcoming Offers, FEST20 20% OFF festival window me,
   ek time par ek hi coupon (bada wala), Book par koi coupon nahi.
   Update 5.11 - coupon offer visible on Client/Candidate payment screen (Tap to Apply), Book par nahi.
   Update 5.8 - payment screen: Choose how to pay, UPI active + Scan QR,
   Card/Net Banking/Wallet Activating soon, first-buy coupon NEWHUB10%.
   UPI ID screen par likhi show nahi hoti. */
(function () {
  var UPI = "8700722831@nyes";
  var COUPON = "NEWHUB10%";
  var FEST_COUPON = "FEST20";
  /* Festival list 2027 (REPORT.md verify ki gayi dates). Code festival se
     7 din pehle se festival ke din tak active rahega, baaki time Upcoming. */
  var FESTIVALS = [
    { name: "Makar Sankranti / Pongal", start: "2027-01-14", end: "2027-01-15", label: "14–15 Jan 2027" },
    { name: "Republic Day", start: "2027-01-26", end: "2027-01-26", label: "26 Jan 2027" },
    { name: "Eid-ul-Fitr", start: "2027-03-10", end: "2027-03-10", label: "10 Mar 2027" },
    { name: "Holi", start: "2027-03-23", end: "2027-03-23", label: "23 Mar 2027" },
    { name: "Bakrid (Eid-ul-Zuha)", start: "2027-05-17", end: "2027-05-17", label: "17 May 2027" },
    { name: "Independence Day", start: "2027-08-15", end: "2027-08-15", label: "15 Aug 2027" },
    { name: "Raksha Bandhan", start: "2027-08-17", end: "2027-08-17", label: "17 Aug 2027" },
    { name: "Ganesh Chaturthi", start: "2027-09-04", end: "2027-09-04", label: "4 Sep 2027" },
    { name: "Navratri", start: "2027-09-30", end: "2027-09-30", label: "30 Sep 2027" },
    { name: "Dussehra", start: "2027-10-09", end: "2027-10-09", label: "9 Oct 2027" },
    { name: "Diwali", start: "2027-10-29", end: "2027-10-29", label: "29 Oct 2027" },
    { name: "Christmas", start: "2027-12-25", end: "2027-12-25", label: "25 Dec 2027" }
  ];
  function istToday() {
    var d = new Date(Date.now() + (5.5 * 60 + new Date().getTimezoneOffset()) * 60000);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDays(iso, n) {
    var d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function festivalState() {
    var today = istToday();
    for (var i = 0; i < FESTIVALS.length; i++) {
      var f = FESTIVALS[i], from = addDays(f.start, -7);
      if (today >= from && today <= f.end) return { active: true, fest: f, from: from };
      if (today < from) return { active: false, fest: f, from: from };
    }
    return { active: false, fest: null, from: "" };
  }
  var css = ""
    + ".hwp-pay-ov{position:fixed;inset:0;background:rgba(4,24,15,.72);z-index:99999;display:flex;align-items:flex-end;justify-content:center;padding:0}"
    + "@media(min-width:640px){.hwp-pay-ov{align-items:center;padding:20px}}"
    + ".hwp-pay-box{background:#fffdf6;color:#0b1a13;width:100%;max-width:480px;max-height:94vh;overflow:auto;border-radius:20px 20px 0 0;border-top:4px solid #cfac5c;padding:22px;box-sizing:border-box;font-family:Figtree,system-ui,sans-serif}"
    + "@media(min-width:640px){.hwp-pay-box{border-radius:20px}}"
    + ".hwp-pay-box h3{font-family:Marcellus,Georgia,serif;font-size:1.5rem;margin:0 0 2px}"
    + ".hwp-pay-item{color:#4f6358;margin:0 0 4px}.hwp-pay-amt{font-size:1.7rem;font-weight:800;color:#072a1d}"
    + ".hwp-pay-old{text-decoration:line-through;color:#8a8a7a;font-size:1rem;font-weight:600;margin-right:8px}"
    + ".hwp-pay-disc{color:#1b6a4a;font-weight:700;font-size:.95rem}"
    + ".hwp-pay-opts{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0}"
    + ".hwp-pay-opt{border:1.5px solid #0b3a2733;border-radius:14px;padding:14px;text-align:left;background:#fff;cursor:pointer;font:inherit;width:100%;box-sizing:border-box}"
    + ".hwp-pay-opt b{display:block;font-size:1.02rem}.hwp-pay-opt span{color:#4f6358;font-size:.85rem}"
    + ".hwp-pay-opt.sel{border-color:#cfac5c;background:#fdf6e0;box-shadow:0 0 0 2px #cfac5c55}"
    + ".hwp-pay-tag{display:inline-block;background:#072a1d;color:#ecd394;border-radius:20px;padding:2px 9px;font-size:.72rem;font-weight:700;margin-top:6px}"
    + ".hwp-pay-qr{text-align:center;margin:8px 0}.hwp-pay-qr img{width:190px;height:190px;border:1px solid #0b3a2722;border-radius:14px;background:#fff}"
    + ".hwp-pay-qr p{margin:6px 0 0;color:#4f6358;font-size:.9rem;font-weight:600}"
    + ".hwp-pay-coupon{display:flex;gap:8px;margin:14px 0 4px}.hwp-pay-coupon input{flex:1;padding:12px;border:1.5px dashed #cfac5c;border-radius:12px;font:inherit;text-transform:uppercase;box-sizing:border-box;min-width:0}"
    + ".hwp-pay-coupon button{border:1.5px solid #072a1d;background:#072a1d;color:#ecd394;border-radius:12px;padding:12px 18px;font-weight:700;cursor:pointer;font:inherit}"
    + ".hwp-pay-offer{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#072a1d;color:#f4f1e4;border:1.5px solid #cfac5c;border-radius:14px;padding:12px 14px;margin:14px 0 0;cursor:pointer;font:inherit;width:100%;box-sizing:border-box;text-align:left}.hwp-pay-offer b{color:#ecd394}.hwp-pay-offer .hwp-pay-tap{background:linear-gradient(120deg,#ecd394,#b8923f);color:#0b1a13;border-radius:20px;padding:4px 12px;font-size:.78rem;font-weight:800;white-space:nowrap}"
    + ".hwp-pay-msg{min-height:1.3em;font-size:.92rem;margin:6px 0}.hwp-pay-msg.err{color:#b3261e}.hwp-pay-msg.ok{color:#1b6a4a;font-weight:700}"
    + ".hwp-pay-go{display:block;width:100%;text-align:center;background:linear-gradient(120deg,#ecd394,#b8923f);color:#0b1a13;border:0;border-radius:30px;padding:16px;font-size:1.1rem;font-weight:800;cursor:pointer;text-decoration:none;box-sizing:border-box;font-family:inherit}"
    + ".hwp-pay-utr{margin-top:16px;border-top:1px solid #0b3a2722;padding-top:14px}.hwp-pay-utr input{width:100%;padding:12px;border:1px solid #0b3a2733;border-radius:12px;font:inherit;box-sizing:border-box;margin:8px 0}"
    + ".hwp-pay-utr button{width:100%;border:1.5px solid #072a1d;background:transparent;color:#072a1d;border-radius:30px;padding:13px;font-weight:700;cursor:pointer;font:inherit}"
    + ".hwp-pay-close{float:right;border:0;background:transparent;font-size:1.4rem;cursor:pointer;color:#4f6358;line-height:1}"
    + ".hwp-pay-note{color:#4f6358;font-size:.85rem;margin-top:10px}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  function fmt(n) { return "₹" + (Math.round(n * 100) / 100).toLocaleString("en-IN", { minimumFractionDigits: (n % 1 ? 2 : 0), maximumFractionDigits: 2 }); }
  function qrFile(amt) { return "/assets/hwp-qr-" + String(amt).replace(".", "-") + ".svg?v=5.12"; }
  function upiLink(amt, item) {
    return "upi://pay?pa=" + UPI + "&pn=" + encodeURIComponent("HR World Prime")
      + "&am=" + amt + "&cu=INR&tn=" + encodeURIComponent(item);
  }
  function firstBuyUsed() { try { return localStorage.getItem("hwp_first_buy_used") === "1"; } catch (e) { return false; } }

  /* Update 5.8: Buy Click / Payment Done / Payment Not Done notification
     mail + CRM save, background me, screen stuck nahi hogi. */
  var NOTIFY_ENDPOINT = window.HWP_OTP_ENDPOINT
    || "https://script.google.com/macros/s/AKfycbxwSfCps5LACXDDgxvw356B2kK7octtKrTjQgS5yWd9C5C-6_JAzl2cdbF_2J8jqIbO/exec";
  function notifyPay(event, item, base, payable, applied, utr, sessionId) {
    try {
      var token = "";
      try {
        var s = JSON.parse(localStorage.getItem("hwp_session") || "null");
        if (s && s.token) token = s.token;
      } catch (e) {}
      var payload = JSON.stringify({
        action: "paymentNotify", token: token,
        data: {
          event: event, item: item, amount: base, payable: payable,
          coupon: (typeof applied === "string" ? applied : (applied ? COUPON : "")), utr: utr || "",
          page: location.pathname, sessionId: sessionId
        }
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(NOTIFY_ENDPOINT, new Blob([payload], { type: "text/plain;charset=utf-8" }));
      } else {
        fetch(NOTIFY_ENDPOINT, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: payload, keepalive: true }).catch(function () {});
      }
    } catch (e) {}
  }

  function openPay(item, price, couponAllowed) {
    var base = Math.round(price * 100) / 100, payable = base, applied = "", appliedPct = 0;
    var ov = document.createElement("div"); ov.className = "hwp-pay-ov";
    ov.innerHTML = '<div class="hwp-pay-box" role="dialog" aria-label="Payment">'
      + '<button class="hwp-pay-close" aria-label="Close">&times;</button>'
      + "<h3>Payment</h3>"
      + '<p class="hwp-pay-item"></p>'
      + '<div><span class="hwp-pay-old" style="display:none"></span><span class="hwp-pay-amt"></span></div>'
      + '<div class="hwp-pay-disc" style="display:none"></div>'
      + "<p style=\"font-weight:700;margin:16px 0 0\">Choose how to pay</p>"
      + '<div class="hwp-pay-opts">'
      + '<button type="button" class="hwp-pay-opt sel" data-m="upi"><b>UPI</b><span>Any UPI app · Scan QR</span></button>'
      + '<button type="button" class="hwp-pay-opt" data-m="Card"><b>Card</b><span>Debit / Credit · Visa · RuPay</span><br><span class="hwp-pay-tag">Activating soon</span></button>'
      + '<button type="button" class="hwp-pay-opt" data-m="Net Banking"><b>Net Banking</b><span>All major banks</span><br><span class="hwp-pay-tag">Activating soon</span></button>'
      + '<button type="button" class="hwp-pay-opt" data-m="Wallet"><b>Wallet</b><span>Paytm · PhonePe · Amazon Pay</span><br><span class="hwp-pay-tag">Activating soon</span></button>'
      + "</div>"
      + '<div class="hwp-pay-qr"><img alt="Scan to Pay QR"><p>Scan to Pay</p></div>'
      + '<button type="button" class="hwp-pay-offer hwp-pay-fest"><span></span><span class="hwp-pay-tap"></span></button>'
      + '<button type="button" class="hwp-pay-offer hwp-pay-first"><span>First Buy Offer: <b>10% OFF</b> — Use Code <b>NEWHUB10%</b></span><span class="hwp-pay-tap">Tap to Apply</span></button>'
      + '<div class="hwp-pay-coupon"><input placeholder="Coupon code" aria-label="Coupon code" autocomplete="off"><button type="button">Apply</button></div>'
      + '<p class="hwp-pay-msg"></p>'
      + '<a class="hwp-pay-go"></a>'
      + '<div class="hwp-pay-utr"><b>Payment Done — Enter UTR</b>'
      + '<input placeholder="UTR / transaction reference" aria-label="UTR">'
      + "<button type=\"button\">Submit UTR for Verification</button>"
      + '<p class="hwp-pay-note">Credits / access activate after payment verification by our team.</p></div>'
      + "</div>";
    document.body.appendChild(ov);
    var q = function (s) { return ov.querySelector(s); };
    q(".hwp-pay-item").textContent = item;
    var fest = festivalState();
    if (couponAllowed === false) {
      q(".hwp-pay-coupon").style.display = "none";
      ov.querySelectorAll(".hwp-pay-offer").forEach(function (x) { x.style.display = "none"; });
    } else if (fest.fest) {
      var fb = q(".hwp-pay-fest");
      if (fest.active) {
        fb.querySelector("span").innerHTML = "Festival Offer (" + fest.fest.name + "): <b>20% OFF</b> — Use Code <b>FEST20</b>";
        fb.querySelector(".hwp-pay-tap").textContent = "Tap to Apply";
      } else {
        fb.querySelector("span").innerHTML = "Upcoming Festival Offer: <b>20% OFF</b> on " + fest.fest.name + " (" + fest.fest.label + ") — Code <b>FEST20</b>";
        fb.querySelector(".hwp-pay-tap").textContent = "Coming Soon";
      }
    } else {
      q(".hwp-pay-fest").style.display = "none";
    }
    function render() {
      q(".hwp-pay-amt").textContent = fmt(payable);
      q(".hwp-pay-old").style.display = applied ? "" : "none";
      q(".hwp-pay-old").textContent = fmt(base);
      var d = q(".hwp-pay-disc");
      d.style.display = applied ? "" : "none";
      if (applied) d.textContent = (applied === FEST_COUPON ? "Festival discount 20%" : "First-buy discount 10%") + " applied: −" + fmt(base - payable) + " · Payable " + fmt(payable);
      q(".hwp-pay-qr img").src = qrFile(payable);
      var go = q(".hwp-pay-go");
      go.href = upiLink(payable, item);
      go.textContent = "Pay · " + fmt(payable);
    }
    render();
    var sessionId = "pay-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
    var settled = false;
    notifyPay("Buy Click", item, base, payable, applied, "", sessionId);
    /* Screen khuli chhod di aur 10 minute me payment complete nahi hua
       to Payment Not Done mail jayega. */
    var notDoneTimer = setTimeout(function () {
      if (!settled) {
        settled = true;
        notifyPay("Payment Not Done", item, base, payable, applied, "", sessionId);
      }
    }, 10 * 60 * 1000);
    function onPageHide() {
      if (!settled) {
        settled = true;
        notifyPay("Payment Not Done", item, base, payable, applied, "", sessionId);
      }
    }
    window.addEventListener("pagehide", onPageHide);
    function close() {
      clearTimeout(notDoneTimer);
      window.removeEventListener("pagehide", onPageHide);
      if (!settled) {
        settled = true;
        notifyPay("Payment Not Done", item, base, payable, applied, "", sessionId);
      }
      ov.remove();
    }
    q(".hwp-pay-close").onclick = close;
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
    ov.querySelectorAll(".hwp-pay-opt").forEach(function (b) {
      b.onclick = function () {
        var m = q(".hwp-pay-msg");
        if (b.dataset.m === "upi") {
          ov.querySelectorAll(".hwp-pay-opt").forEach(function (x) { x.classList.remove("sel"); });
          b.classList.add("sel"); m.className = "hwp-pay-msg"; m.textContent = "";
        } else {
          m.className = "hwp-pay-msg err";
          m.textContent = b.dataset.m + " payments are being activated. Please pay via UPI for now, or connect on WhatsApp 8700722831.";
        }
      };
    });
    function applyCoupon() {
      var code = q(".hwp-pay-coupon input").value.trim().toUpperCase();
      var m = q(".hwp-pay-msg");
      var pct = code === FEST_COUPON ? 20 : (code === COUPON ? 10 : 0);
      if (!pct) {
        if (!applied) { payable = base; render(); }
        m.className = "hwp-pay-msg err"; m.textContent = "Coupon not valid. Please check the code.";
        return;
      }
      if (code === FEST_COUPON && !fest.active) {
        m.className = "hwp-pay-msg err";
        m.textContent = fest.fest
          ? "Festival offer starts 7 days before " + fest.fest.name + " (" + fest.fest.label + "). Use code FEST20 then for 20% OFF."
          : "Festival offer is not active right now.";
        return;
      }
      if (code === COUPON && firstBuyUsed()) {
        m.className = "hwp-pay-msg err";
        m.textContent = "This first-buy coupon has already been used on this account/device.";
        return;
      }
      /* Ek time par ek hi coupon: bada wala lagega. */
      if (pct <= appliedPct) {
        m.className = "hwp-pay-msg ok";
        m.textContent = "Coupon " + applied + " (" + appliedPct + "% OFF) is already applied — only one coupon can be used at a time, the bigger discount applies. Payable " + fmt(payable) + ".";
        return;
      }
      applied = code; appliedPct = pct;
      payable = Math.round(base * (1 - pct / 100) * 100) / 100;
      render();
      m.className = "hwp-pay-msg ok";
      m.textContent = "Coupon applied: " + pct + "% " + (code === FEST_COUPON ? "festival" : "first-buy") + " discount. Payable " + fmt(payable) + ".";
    }
    q(".hwp-pay-coupon button").onclick = applyCoupon;
    q(".hwp-pay-first").onclick = function () {
      q(".hwp-pay-coupon input").value = COUPON;
      applyCoupon();
    };
    q(".hwp-pay-fest").onclick = function () {
      q(".hwp-pay-coupon input").value = FEST_COUPON;
      applyCoupon();
    };
    q(".hwp-pay-utr button").onclick = function () {
      var utr = q(".hwp-pay-utr input").value.trim();
      var m = q(".hwp-pay-msg");
      if (!utr) { m.className = "hwp-pay-msg err"; m.textContent = "Please enter the UTR / transaction reference."; return; }
      if (applied === COUPON) { try { localStorage.setItem("hwp_first_buy_used", "1"); } catch (e) {} }
      if (!settled) {
        settled = true;
        clearTimeout(notDoneTimer);
        window.removeEventListener("pagehide", onPageHide);
        notifyPay("Payment Done", item, base, payable, applied, utr, sessionId);
      }
      var text = "Hello HR World Prime, I have paid " + fmt(payable) + " for " + item
        + (applied ? " (coupon " + applied + " applied, original " + fmt(base) + ")" : "")
        + ". UTR: " + utr + ". Please verify and activate.";
      window.open("https://wa.me/918700722831?text=" + encodeURIComponent(text), "_blank");
    };
  }
  window.HWPPay = openPay;

  /* UPI ID likhi hui screen par show na ho (dynamic content samet) */
  function scrub(root) {
    var w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
    var n;
    while ((n = w.nextNode())) {
      if (n.nodeValue && n.nodeValue.indexOf(UPI) > -1) {
        n.nodeValue = n.nodeValue.split(UPI).join("").replace(/Pay by UPI to:\s*/g, "Pay by UPI").replace(/\s{2,}/g, " ");
      }
    }
  }
  scrub();
  new MutationObserver(function () { scrub(); }).observe(document.body, { childList: true, subtree: true });

  /* Candidate Guru Pay buttons (₹99 / ₹49) - card me jodo, layout same */
  document.querySelectorAll("h2").forEach(function (h) {
    if (h.textContent.trim() === "Guru Plan" && h.parentElement && !h.parentElement.querySelector(".hwp-guru-pay")) {
      var d = document.createElement("div"); d.className = "hwp-guru-pay";
      d.innerHTML = '<button type="button" class="btn gold" data-hwp-item="HWP Guru Plan (2 months)" data-hwp-price="99">Pay ₹99</button> '
        + '<button type="button" class="btn gold" data-hwp-item="HWP Guru Top-up" data-hwp-price="49">Pay ₹49 Top-up</button>';
      h.parentElement.appendChild(d);
    }
  });

  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-hwp-price], .buyNow, #bookPay, .btn-pay");
    if (!t) return;
    if (t.dataset && t.dataset.hwpPrice) {
      e.preventDefault(); e.stopPropagation();
      openPay(t.dataset.hwpItem || "HR World Prime", parseFloat(t.dataset.hwpPrice));
    } else if (t.classList.contains("buyNow")) {
      e.preventDefault(); e.stopPropagation();
      openPay(t.dataset.name || "Credits / Plan", parseFloat(t.dataset.price));
    } else if (t.id === "bookPay" || t.classList.contains("btn-pay")) {
      e.preventDefault(); e.stopPropagation();
      openPay("The Real Side of HR — Book", 499, false);
    }
  }, true);
})();
