import assert from 'node:assert/strict';
import {bespreekStatus,registreerBespreking,legEerdereBesprekingenVast,laatsteBespreking,zetBesprekingTerug} from '../zorgoverleg-bespreking.mjs';
const fields=['nederlands','wiskunde'];
const months=[
  {maand:'2026-09',data:{entries:{a:{nederlands:'September'}}}},
  {maand:'2026-10',data:{entries:{a:{wiskunde:'Oktober'}}}},
  {maand:'2026-11',data:{entries:{a:{nederlands:'November'},b:{wiskunde:'Andere leerling'}},groupActions:[{studentKeys:['c'],actie:'Groep lezen'}]}},
  {maand:'2026-12',data:{entries:{a:{wiskunde:'December'}}}}
];
const status=()=>bespreekStatus('a',months,'2026-12',fields);
assert.deepEqual(status().open.map(x=>x.maand),['2026-11','2026-12']);
assert.deepEqual(status().open[0].openVelden,['nederlands']);
assert.deepEqual(status().open[1].openVelden,['wiskunde']);
months[3].data.besprekingen={a:registreerBespreking({},status(),'2026-12-03','2026-12-03T10:00:00Z')};
assert.equal(status().open.length,0);
// Opening November must still see the discussion recorded in December.
assert.equal(bespreekStatus('a',months,'2026-11',fields).open.length,0);
assert.equal(bespreekStatus('a',months,'2026-11',fields).maanden.find(m=>m.maand==='2026-11').datum,'2026-12-03');
const reload=JSON.parse(JSON.stringify(months));
assert.equal(bespreekStatus('a',reload,'2026-12',fields).open.length,0);
assert.equal(bespreekStatus('b',months,'2026-12',fields).open.length,1);
assert.equal(bespreekStatus('c',months,'2026-12',fields).open.length,1);
months[2].data.updatedAt='Nieuw bewaartijdstip';
assert.equal(status().open.length,0);
months[3].data.entries.a.nederlands='Nieuwe aanvulling';
assert.deepEqual(status().open.map(x=>x.maand),['2026-12']);
assert.deepEqual(status().open[0].openVelden,['nederlands']);
assert.equal(months[2].data.entries.a.nederlands,'November');
assert.equal(bespreekStatus('niemand',months,'2026-12',fields).open.length,0);
months[2].data.groupActions[0].evaluatie='Nieuwe evaluatie';
const groupStatus=bespreekStatus('c',months,'2026-12',fields);
months[3].data.besprekingen.c=registreerBespreking({},groupStatus,'2026-12-03','2026-12-03T11:00:00Z');
assert.equal(bespreekStatus('c',months,'2026-12',fields).open.length,0);
months[2].data.groupActions[0].actie='Andere actie';
assert.equal(bespreekStatus('c',months,'2026-12',fields).open.length,1);
assert.equal(bespreekStatus('a',[{maand:'2027-09',data:{entries:{a:{nederlands:'Nieuw schooljaar'}}}}],'2027-09',fields).open.length,1);
months[3].data.besprekingen=legEerdereBesprekingenVast(months[3].data.besprekingen,['a'],months,'2026-12',fields,'2026-12-03T12:00:00Z');
months[1].data.entries.a.wiskunde='Aangepaste oktobernotitie';
assert(status().open.some(item=>item.maand==='2026-10'));
console.log('OK: september/oktober besproken, november/december open, markeren en herladen, nieuwe aanvulling per onderdeel, groepsactie en isolatie per kind.');
const undoMonths=[{maand:'2026-10',data:{entries:{a:{nederlands:'Oktober'}}}},{maand:'2026-11',data:{entries:{a:{nederlands:'November'},b:{nederlands:'Andere leerling'}}}},{maand:'2026-12',data:{entries:{a:{wiskunde:'December'}}}},{maand:'2027-01',data:{entries:{}}}];
const undoStatus=()=>bespreekStatus('a',undoMonths,'2027-01',fields);
undoMonths[2].data.besprekingen={a:registreerBespreking({},undoStatus(),'2026-12-03','2026-12-03T10:00:00Z')};
assert.equal(undoStatus().open.length,0);
assert.equal(laatsteBespreking(undoStatus()).length,2);
undoMonths[3].data.besprekingen={a:zetBesprekingTerug({},undoStatus(),'2027-01-03T10:00:00Z')};
assert.deepEqual(undoStatus().open.map(x=>x.maand),['2026-11','2026-12']);
assert.deepEqual(undoStatus().open.map(x=>x.openVelden),[['nederlands'],['wiskunde']]);
assert(undoStatus().maanden[0].besproken);
assert.equal(laatsteBespreking(undoStatus()).length,0);
assert.equal(bespreekStatus('a',JSON.parse(JSON.stringify(undoMonths)),'2027-01',fields).open.length,2);
assert.equal(undoMonths[1].data.entries.a.nederlands,'November');
assert.equal(undoMonths[1].data.entries.b.nederlands,'Andere leerling');
undoMonths[3].data.besprekingen.a=registreerBespreking(undoMonths[3].data.besprekingen.a,undoStatus(),'2027-01-03','2027-01-03T11:00:00Z');
assert.equal(undoStatus().open.length,0);
console.log('OK: laatste bespreking terugzetten over maandgrens, historiek en notities behouden, onderdelen heropenen, herladen en opnieuw bespreken.');
