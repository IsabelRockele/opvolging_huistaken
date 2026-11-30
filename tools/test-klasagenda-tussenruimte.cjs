const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const testCode = "const results=[];\nfunction check(ok,label){if(!ok)throw Error(label);}\nfunction run(markup,place,label){\n const host=document.getElementById('notesBody');host.innerHTML=markup;\n const r=document.createRange();place(host,r);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r);\n const height=host.getBoundingClientRect().height;\n applyFontSizePt(4);\n const small=host.getBoundingClientRect().height;\n check(small<height-5,label+' hoogte moet dalen: '+height+' -> '+small);\n check(host.textContent.includes('Boven')&&host.textContent.includes('Onder'),label+' tekst behouden');\n check(host.querySelector('strong').textContent==='Boven',label+' vet behouden');\n applyFontSizePt(8);\n check(host.getBoundingClientRect().height>small+3,label+' terug groter');\n const saved=host.innerHTML;host.innerHTML=saved;\n check(host.innerHTML===saved,label+' archief rondreis');\n results.push(label+': OK ('+height+' -> '+small+')');\n}\ntry{\n run('<div><strong>Boven</strong></div><div><br></div><div>Onder</div>',(h,r)=>r.setStart(h.children[1],0),'lege div');\n run('<strong>Boven</strong><br><br>Onder',(h,r)=>r.setStart(h,2),'br in hoofdvak');\n run('<p><strong>Boven</strong><br><br>Onder</p>',(h,r)=>r.setStart(h.firstChild,2),'br in alinea');\n run('<div><strong>Boven</strong><span>\\n\\nOnder</span></div>',(h,r)=>r.setStart(h.querySelector('span').firstChild,1),'tekst-regeleinden');\n document.getElementById('result').textContent='PASS '+results.join(' | ');\n}catch(e){document.getElementById('result').textContent='FAIL '+e.stack;}\n";
const browser = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const dir = path.resolve('tmp/agenda-spacing');
fs.mkdirSync(dir,{recursive:true});
for (const file of ['klasagenda_1stegraadv2.html','klasagenda_2degraadv2.html']) {
 const source=fs.readFileSync(file,'utf8');
 const code=source.slice(source.indexOf('  function getCaretBlock(){'),source.indexOf('  function updateFontsizeSelect(){'));
 const html='<!doctype html><style>#notesBody{font:16px/1.28 Arial;white-space:pre-wrap;width:600px}p{margin:0}</style><div id="notesBody" contenteditable="true"></div><pre id="result"></pre><script>'+code+testCode+'</script>';
 const fixture=path.join(dir,'test.html');fs.writeFileSync(fixture,html);
 const output=execFileSync(browser,['--headless','--disable-gpu','--no-first-run','--user-data-dir='+path.join(dir,'chrome-profile'),'--dump-dom','file:///'+fixture.replaceAll('\\','/')],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:30000});
 const result=output.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
 assert.ok(result?.startsWith('PASS '),result || 'Geen browserresultaat');
 console.log(file+': '+result);
}
