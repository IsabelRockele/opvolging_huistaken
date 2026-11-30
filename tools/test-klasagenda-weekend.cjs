const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
for (const file of ['klasagenda_1stegraadv2.html','klasagenda_2degraadv2.html']) {
 const html = fs.readFileSync(file,'utf8');
 let bottom = 66, scale = 1;
 const context = vm.createContext({document:{createRange:()=>({selectNodeContents(){},getClientRects:()=>[{height:20*scale,bottom:bottom*scale}]})}});
 const start = html.indexOf('  function weekendTekstLooptOver(');
 vm.runInContext(html.slice(start,html.indexOf('  function upgradeWeekendToEditable()',start)),context);
 const vak = {offsetHeight:68,clientTop:1,clientHeight:66,scrollHeight:73,scrollTop:0,getBoundingClientRect:()=>({top:0,height:68*scale})};
 assert.equal(context.weekendTekstLooptOver(vak),false,'Drie zichtbare regels passen, ook wanneer onderpadding scrollHeight vergroot');
 bottom=85;
 assert.equal(context.weekendTekstLooptOver(vak),true,'Een extra regel buiten het vak geeft een waarschuwing');
 bottom=66;vak.scrollTop=19;
 assert.equal(context.weekendTekstLooptOver(vak),true,'Automatisch scrollen verbergt echte overloop niet');
 vak.scrollTop=0;scale=1.25;
 assert.equal(context.weekendTekstLooptOver(vak),false,'Passende tekst bij geschaalde weergave');
 bottom=85;
 assert.equal(context.weekendTekstLooptOver(vak),true,'Overlopende tekst bij geschaalde weergave');
 for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  if(match[1].includes('src=') || /application\/(ld\+)?json/.test(match[1])) continue;
  const code=match[2].replace(/^\s*import .*;\s*$/gm,'').replace(/^\s*export\s*\{[^}]*\};?\s*$/gm,'');
  new vm.Script(code,{filename:file});
 }
}
console.log('OK: passende weekendtekst, echte overloop, scrollen, schaal en scripts van beide agendas.');
