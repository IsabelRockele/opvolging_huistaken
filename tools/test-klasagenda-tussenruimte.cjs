const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
for(const file of ['klasagenda_1stegraadv2.html','klasagenda_2degraadv2.html']) {
 const html=fs.readFileSync(file,'utf8');
 const child={style:{fontSize:'12pt'}};
 let block={id:'',textContent:'',style:{},closest:()=>true,querySelector:()=>null,querySelectorAll:()=>[child]};
 const ctx=vm.createContext({getCaretBlock:()=>block,window:{getSelection:()=>({rangeCount:1,isCollapsed:true})}});
 vm.runInContext(html.slice(html.indexOf('  function legeMededelingenRegel(){'),html.indexOf('  function updateFontsizeSelect(){')),ctx);
 ctx.applyFontSizePt(4);
 assert.equal(block.style.fontSize,'4pt');assert.equal(block.style.lineHeight,'1.28');assert.equal(child.style.fontSize,'inherit');
 ctx.applyFontSizePt(6);assert.equal(block.style.fontSize,'6pt');
 block.textContent='Mededeling';block.style={};ctx.applyFontSizePt(4);assert.equal(block.style.fontSize,undefined);
 block.textContent='';block.id='notesBody';ctx.applyFontSizePt(4);assert.equal(block.style.fontSize,undefined);
 block.id='';block.closest=()=>false;ctx.applyFontSizePt(4);assert.equal(block.style.fontSize,undefined);
 block.closest=()=>true;block.querySelector=()=>({});ctx.applyFontSizePt(4);assert.equal(block.style.fontSize,undefined);
}
console.log('OK: lege tussenregel kleiner en groter; tekst, pictogrammen, andere vakken en volledige mededelingen blijven behouden.');
