// Visibility ranking gap test — internal linking + sitemap + author page integrity
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
let pass=0,fail=0; const ok=(c,m)=>{c?pass++:(fail++,console.log('FAIL',m));};
const pages=fs.readdirSync(root).filter(f=>f.endsWith('.html')&&f!=='google48ef0167f9431bd5.html');
const sm=fs.readFileSync(path.join(root,'sitemap.xml'),'utf8');
ok(sm.includes('nidhi-tanwar.html'),'author in sitemap');
ok((sm.match(/<url>/g)||[]).length>=37,'sitemap >=37 urls');
const author=fs.readFileSync(path.join(root,'nidhi-tanwar.html'),'utf8');
ok(author.length>15000,'author page full, not stub');
ok(!author.includes('http-equiv="refresh"'),'author page no redirect stub');
ok(author.includes('rel="canonical"'),'author canonical');
ok(!author.includes('noindex'),'author indexable');
for(const t of ['about-hr-world-prime.html','nidhi-tanwar.html','books.html']){
  const linking=pages.filter(p=>p!==t&&p!=='ai-hub.html'&&fs.readFileSync(path.join(root,p),'utf8').includes(`href="${t}"`));
  ok(linking.length>=30,`${t} linked from >=30 pages (got ${linking.length})`);
  console.log(t,'internal links from',linking.length,'pages');
}
for(const p of pages){ if(p==='ai-hub.html')continue;
  const s=fs.readFileSync(path.join(root,p),'utf8');
  ok(!s.includes('noindex'),p+' indexable');
}
console.log(`visibility-ranking: ${pass} PASS / ${fail} FAIL`);
process.exit(fail?1:0);
