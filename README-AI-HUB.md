# HR World Prime AI Hub — Web Page + Free Backend

CRM-type AI Hub, pura free. Koi paid service nahi hai.

- **Web page:** `ai-hub.html` (GitHub Pages par live hoga)
- **Backend:** `backend/Code.gs` (Google Apps Script + Google Sheet — free)
- **Data:** aapki private Google Sheet mein save hota hai

## Roles (login OTP se)

| Role | Kaun | Kya dikhega |
|---|---|---|
| Owner | careers.hrworldprime@outlook.in, info.hrworldprime@gmail.com | Clients + Candidates + Dashboard + Team |
| HR / Team | Owner jise add kare | **Sirf Candidates** (client data backend se block hai) |

Login: email daalo → OTP us email par aayega (10 minute valid, ek baar use hoga) → login.
Session 12 ghante chalta hai, phir dobara OTP.

## Setup — sirf ek baar, ~10 minute (sab free)

### Step 1: Google Sheet + Backend
1. [sheets.google.com](https://sheets.google.com) par ek nayi sheet banao, naam rakho **HR World Prime AI Hub Data**.
   - **Sheet ko private rakho. Share mat karo, publish mat karo.**
2. Sheet mein **Extensions → Apps Script** kholo.
3. Wahan ka purana code delete karke is repo ki `backend/Code.gs` file ka pura code paste karo.
4. Upar function list se **`setup`** chuno aur **Run** dabao. Permission maange toh apne Google account se Allow karo.
   - Isse Candidates, Clients, Users, Otps, Sessions sheets ban jayengi.
5. **Deploy → New deployment → type: Web app** chuno.
   - Execute as: **Me**
   - Who has access: **Anyone**  *(page ko backend se baat karne ke liye zaroori hai; data phir bhi OTP + role check ke peeche hai)*
6. Deploy karke **Web app URL** copy karo ( `https://script.google.com/macros/s/.../exec` jaisa hoga ).

### Step 2: Page ko backend se jodo
1. Is repo ki `ai-hub.html` file kholo.
2. Upar `const BACKEND_URL = "";` wali line mein apna Web app URL paste karo:
   ```js
   const BACKEND_URL = "https://script.google.com/macros/s/XXXX/exec";
   ```
3. Save / commit karo.

### Step 3: GitHub Pages on karo
1. Repo **Settings → Pages** mein jao.
2. Source: **Deploy from a branch**, Branch: **main**, folder **/ (root)** → Save.
3. Kuch minute mein page live hoga:
   `https://hrworldprime.github.io/HR-World-Prime-/ai-hub.html`

### Step 4: Test karo (verify)
1. Page kholo, candidate form mein ek test entry bharo → Sheet ke **Candidates** tab mein row aani chahiye, aur careers.hrworldprime@outlook.in par notification mail.
2. **Team Login** → owner email daalo → OTP mail par aayega → login karke Dashboard, Candidates, Clients, Team sab dikhna chahiye.
3. Team tab se ek HR email add karo → us email se login karke dekho: sirf Candidates dikhne chahiye, Clients nahi.

## Security notes — data secure rakhne ke liye

- **Google Sheet private rakho.** Kisi ke saath share mat karo. Data sirf aapke Google account mein hai.
- **Role check server-side hai** (`Code.gs` mein). HR login wala banda API ko seedha call karke bhi client data nahi nikaal sakta — backend har request par role verify karta hai.
- **OTP:** 6 digit, 10 minute mein expire, ek baar use, 5 galat try par band, 15 minute mein max 3 OTP request. OTP sheet mein hash hokar save hota hai, plain nahi.
- **Session:** random token, server par save, 12 ghante mein expire. HR ko remove karte hi uske live session turant band ho jate hain.
- **Public sirf candidate form hai.** Baaki sab kuch login ke peeche hai.
- **GitHub code mein koi password/secret nahi hai.** Owner email sirf pehchan hai — login ke liye us inbox ka OTP phir bhi chahiye.
- Form input validate/sanitise hota hai (length limit, email check, spreadsheet formula-injection block).
- **Agar Web app URL leak ho jaye** ya shak ho: Apps Script mein **Deploy → Manage deployments → Archive** karke naya deployment banao, naya URL `ai-hub.html` mein daal do. Purana link turant bekaar ho jayega.
- HR users sirf owner add/remove kar sakta hai (CRM ke Team tab se, ya Sheet ke Users tab mein row jod/ghatakar).
- Google ki free quota: OTP/notification mail MailApp se jati hai (roz ki free limit ke andar). Zyada volume par mail ruk sakti hai, data phir bhi save hota rahega.

## Roz ka kaam

- Candidate form bharega → data Sheet + CRM mein, owner ko mail notification.
- HR team candidates ko pipeline mein aage badhayegi: New → Screened → Interview → Shortlisted → Placed.
- Clients sirf owner ko dikhenge.
- Contact visibility page par: WhatsApp **8700722831**, email **careers.hrworldprime@outlook.in**.
