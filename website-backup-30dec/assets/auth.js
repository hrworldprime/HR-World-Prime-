/* HR World Prime — Secure Login: OTP + Password (candidate + company)
   OTP: Mobile number -> OTP registered email par -> verify -> session -> dashboard.
   Password: registration par set, backend me salted hash only, login par verify.
   Password plain kabhi localStorage/mail/log me nahi jata.
   Deploy ke baad Apps Script Web app URL yaha dalo (ek line), phir zip upload. */
window.HWP_OTP_ENDPOINT = window.HWP_OTP_ENDPOINT || 'https://script.google.com/macros/s/AKfycbxwSfCps5LACXDDgxvw356B2kK7octtKrTjQgS5yWd9C5C-6_JAzl2cdbF_2J8jqIbO/exec';
/* Activity Log bhi isi backend par jayega (camera record) */
if (window.HWP_OTP_ENDPOINT) window.HWP_ACTIVITY_ENDPOINT = window.HWP_OTP_ENDPOINT;

(function () {
  var SESSION_KEY = 'hwp_session'; // {token,type,name,email,phone,expiresAt}

  function api(payload) {
    if (!window.HWP_OTP_ENDPOINT) {
      return Promise.reject(new Error('NOT_DEPLOYED'));
    }
    return fetch(window.HWP_OTP_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // preflight avoid
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); });
  }

  function getSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (s && s.token && (!s.expiresAt || Date.now() < s.expiresAt)) return s;
    } catch (e) {}
    return null;
  }

  function setSession(s) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {}
  }

  function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  /* Naya registration isi device par direct dashboard gaya tha —
     usi device ke liye 7 din ka registration pass (server data nahi khulta). */
  function regPass(type) {
    try {
      var p = JSON.parse(localStorage.getItem('hwp_reg_pass_' + type) || 'null');
      return !!(p && p.at && Date.now() - p.at < 7 * 24 * 60 * 60 * 1000);
    } catch (e) { return false; }
  }

  window.HWPAuth = {
    endpointReady: function () { return !!window.HWP_OTP_ENDPOINT; },
    requestOtp: function (type, phone) {
      return api({ action: 'requestOtp', type: type, phone: phone });
    },
    /* Registration par password set (backend salted hash save karta hai).
       token diya ho to password change/reset (OTP login ke baad). */
    setPassword: function (type, phone, email, name, password, token) {
      return api({ action: 'setPassword', type: type, phone: phone,
        email: email, name: name, password: password, token: token || '' });
    },
    loginPassword: function (type, phone, password) {
      return api({ action: 'loginPassword', type: type, phone: phone, password: password })
        .then(function (res) {
          if (res && res.ok && res.token) {
            setSession({
              token: res.token, type: res.type, name: res.name || '',
              email: res.email || '', phone: res.phone || '',
              expiresAt: res.expiresAt || 0
            });
          }
          return res;
        });
    },
    verifyOtp: function (type, phone, otp) {
      return api({ action: 'verifyOtp', type: type, phone: phone, otp: otp })
        .then(function (res) {
          if (res && res.ok && res.token) {
            setSession({
              token: res.token, type: res.type, name: res.name || '',
              email: res.email || '', phone: res.phone || '',
              expiresAt: res.expiresAt || 0
            });
          }
          return res;
        });
    },
    getSession: getSession,
    /* Portal account API: session token server par account pehchanta hai,
       isliye har company/candidate ko sirf apna data milta hai. */
    portal: function (type, action, data) {
      var s = getSession();
      if (!s || s.type !== type) return Promise.reject(new Error('NO_SESSION'));
      return api({ action: action, type: type, token: s.token, data: data || {} });
    },
    /* Dashboard guard: OTP session ya isi-device registration pass na ho to Sign In. */
    guard: function (type) {
      var s = getSession();
      if (s && s.type === type) {
        if (window.HWP_OTP_ENDPOINT) {
          api({ action: 'validateSession', token: s.token, type: type })
            .then(function (res) {
              if (!res || !res.ok) {
                clearSession();
                if (!regPass(type)) location.replace(type + '-signin.html');
              }
            })
            .catch(function () { /* network fail: session expiry tak rehne do */ });
        }
        return true;
      }
      if (regPass(type)) return true;
      location.replace(type + '-signin.html');
      return false;
    },
    signOut: function (type) {
      var s = getSession();
      if (s && s.token && window.HWP_OTP_ENDPOINT) {
        try {
          navigator.sendBeacon(window.HWP_OTP_ENDPOINT,
            new Blob([JSON.stringify({ action: 'logout', token: s.token })],
              { type: 'text/plain' }));
        } catch (e) {}
      }
      clearSession();
      try {
        localStorage.removeItem('hwp_reg_pass_' + type);
        localStorage.removeItem('hwp_' + type);
        sessionStorage.removeItem('hwp_' + type);
      } catch (e) {}
      location.href = type + '-signin.html';
    }
  };
})();
