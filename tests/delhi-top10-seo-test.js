const fs=require('fs'),path=require('path');const dir=path.join(__dirname,'..');
let p=0,f=0;const ok=(c,m)=>{c?p++:(f++,console.log('FAIL',m))};
const files=fs.readdirSync(dir).filter(x=>x.endsWith('.html')&&!x.startsWith('google'));
const trio=['recruitment-agency-delhi.html','staffing-agency-delhi.html','placement-agency-delhi.html'];
for(const t of trio){
  let inbound=0;for(const file of files){if(file!==t&&fs.readFileSync(path.join(dir,file),'utf8').includes('href="'+t+'"'))inbound++}
  ok(inbound>=40,t+' inbound '+inbound);
  const s=fs.readFileSync(path.join(dir,t),'utf8');
  ok(s.includes('rel="canonical"'),t+' canonical');
  ok(!s.includes('noindex'),t+' indexable');
  ok(fs.readFileSync(path.join(dir,'sitemap.xml'),'utf8').includes(t),t+' sitemap');
}
const home=fs.readFileSync(path.join(dir,'index.html'),'utf8');
for(const t of trio)ok(home.includes('href="'+t+'"'),'homepage links '+t);
ok(home.includes('works remotely across Delhi NCR'),'homepage remote Delhi NCR, fake office nahi');
// broken internal links in changed scope
for(const file of files){const s=fs.readFileSync(path.join(dir,file),'utf8');
  for(const m of s.matchAll(/href="([a-z0-9-]+\.html)"/g))ok(fs.existsSync(path.join(dir,m[1])),file+' broken '+m[1]);}
console.log(`delhi-top10-seo: ${p} PASS / ${f} FAIL`);process.exit(f?1:0);
