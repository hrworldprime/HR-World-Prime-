# Visibility Ranking Gap Fix — 20 Dec 2026

## Aaj kya kiya
- Gap mila: author page (nidhi-tanwar.html) sirf 10 pages se, books.html 9 se, about page 8 se linked tha; baaki job/service pages se koi internal link nahi tha.
- Ek aur risk mila: local author page ek redirect stub se overwrite ho chuki thi (live page full thi, push nahi hua tha). Live/remote version se local restore kar diya, taaki galti se push hokar page kharab na ho.
- 26 pages ke footer me About HR World Prime / Author: Nidhi Tanwar / HWP Books links jode (jaha missing the).
- Sitemap me author + books priority 0.8 se 0.9. Sitemap kul 37 URL, author page included, canonical hai, noindex nahi.

## Kya change hua
- Author, Books aur About — teeno ab 35-35 pages se internal linked hain (pehle 10 / 9 / 8).
- Google/Bing crawler ko har page se author-book-company ka raasta milta hai; ye index/ranking signal hai, ranking ka vaada nahi.
- Jo pehle ho chuka (hreflang, schema, llms.txt, robots, IndexNow key) dobara nahi kiya. Fake ranking claim nahi.

## Output kya raha
- Test: visibility-ranking 45 PASS / 0 FAIL, seo-autofix regression 114 PASS / 0 FAIL.
- Note: local ai-hub.html aur tests/author-profile-test.js me ruke hue "author inside hub" kaam ke adhure changes hain — ye push nahi kiye gaye, kyunki Nidhi ne alag author page hi thik kaha tha. Future push se pehle inhe check karna hoga.
