const fs=require('fs'),path=require('path');const dir=path.join(__dirname,'..');
let p=0,f=0;const ok=(c,m)=>{c?p++:(f++,console.log('FAIL',m))};
const files=fs.readdirSync(dir).filter(x=>x.endsWith('.html')&&!x.startsWith('google'));
// sales-telecalling page ab orphan nahi: kam se kam 20 page se link
let inlinks=0;for(const file of files){if(file!=='sales-telecalling-recruitment.html'&&fs.readFileSync(path.join(dir,file),'utf8').includes('sales-telecalling-recruitment.html'))inlinks++}
ok(inlinks>=20,'sales-telecalling inlinks '+inlinks);
// title 72 se zyada nahi, desc 170 se zyada nahi
for(const file of files){const s=fs.readFileSync(path.join(dir,file),'utf8');
 const t=(s.match(/<title>(.*?)<\/title>/)||[])[1]||'';ok(t.length<=72,file+' title '+t.length);
 const d=(s.match(/name="description" content="([^"]*)"/)||[])[1]||'';ok(d.length<=170,file+' desc '+d.length);}
// book purani price site par nahi
for(const file of files){const s=fs.readFileSync(path.join(dir,file),'utf8');
 ok(!/₹\s?(399|1499|1,499)/.test(s),file+' purani book price');
 if(file.includes('book'))ok(!/₹\s?499/.test(s),file+' book 499');}
console.log(`seo-autofix: ${p} PASS / ${f} FAIL`);process.exit(f?1:0);
