const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
for(const file of ['klasagenda_1stegraadv2.html','klasagenda_2degraadv2.html']) {
 const html=fs.readFileSync(file,'utf8');
 const nodes=[['16px','8px'],['16px','12px'],['24px','18px'],['16px','24px'],['16px','normal'],['16px','18.4px']].map(([fontSize,lineHeight])=>({style:{},computed:{fontSize,lineHeight}}));
 const root={style:{},computed:{fontSize:'16px',lineHeight:'20.48px'},querySelectorAll:()=>nodes};
 const ctx=vm.createContext({document:{getElementById:()=>root},getComputedStyle:el=>el.computed});
 vm.runInContext(html.slice(html.indexOf('  function herstelMededelingenRegelhoogte(){'),html.indexOf('  function scheduleLayoutSync(){')),ctx);
 ctx.herstelMededelingenRegelhoogte();
 assert.deepEqual(nodes.map(n=>n.style.lineHeight),['1.28','1.28','1.28',undefined,undefined,undefined]);
 assert.equal(root.style.lineHeight,undefined);
 assert.ok(html.includes('optie.disabled = miniBarInPanel && Number(optie.value) < 1.15'));
}
console.log('OK: te kleine regelafstand en vaste hoogte bij grotere letters hersteld; voldoende regelafstand behouden.');
