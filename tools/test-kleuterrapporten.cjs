// Alleen uitvoeren tegen een lokale Firestore-emulator.
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, collection, getDoc, query, where, writeBatch, getDocs, setDoc, deleteDoc, serverTimestamp, runTransaction } = require('firebase/firestore');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');

async function test(){
  const {sjabloon, regels, kleuterKlassen, magKleuterrapporten} = await import('../kleuterrapporten/rapport.mjs');
  const docs=['2026-2027_1A','2025-2026_K1','2026-2027_K2'].map(id=>({id}));
  assert.deepEqual(kleuterKlassen([{value:{docs}}],'2026-2027'),['K2']);
  assert.equal(magKleuterrapporten('klasleerkracht',false,false),false);
  assert.equal(magKleuterrapporten('',false,true),true);
  assert.equal(magKleuterrapporten('zorgleerkracht',false,true),false);
  assert.equal(magKleuterrapporten('zorgleerkracht',true,false),true);
  for(const [i,klas] of ['K1','K2','K3'].entries()){
    assert.equal(sjabloon(klas,'kerst').vakken.length,[30,32,38][i]);
    assert.equal(sjabloon(klas,'juni').vakken.length,[30,54,60][i]);
  }
  assert.deepEqual(regels('abcd\n\nef',t=>t.length*600),['ab','cd','','ef']);
  const env=await initializeTestEnvironment({projectId:'demo-rapport',firestore:{
    host:'127.0.0.1',port:8185,rules:readFileSync('firestore.rules','utf8')
  }});
  try {
    await env.withSecurityRulesDisabled(async context=>{
      const db=context.firestore();
      for(const rol of ['klasleerkracht','directie','zorgleerkracht','zorgcoordinator','secretariaat','inspectie'])
        await setDoc(doc(db,'schoolrollen',rol),{rol,kleuterrapporten:rol==='zorgleerkracht'});
      await setDoc(doc(db,'schoolrollen','anderezorg'),{rol:'zorgleerkracht'});
      await setDoc(doc(db,'klasleerkrachten','2026-2027_K2'),{leerkracht_uids:[],leerkracht_emails:['klasleerkracht@example.org']});
    });
    const map='schoolbeheer/2026-2027/klassen/K2/kleuterrapporten/kerst/kinderen';
    const db=uid=>env.authenticatedContext(uid,{email:uid+'@example.org'}).firestore();
    const schrijf=(uid,versie,status,feedback='',tekst='Test')=>setDoc(doc(db(uid),map,'a'),{
      versie,status,tekst,kruisjes:['groen','rood'],feedback,uid,tijd:serverTimestamp()
    });
    for(const uid of ['secretariaat','inspectie','onbekend','anderezorg']) await assertFails(getDocs(collection(db(uid),map)));
    await assertFails(schrijf('anderezorg',1,'concept'));
    await assertFails(getDocs(collection(db('klasleerkracht'),map.replace('K2','K3'))));
    await assertSucceeds(schrijf('klasleerkracht',1,'concept'));
    await assertSucceeds(getDocs(query(collection(db('zorgcoordinator'),map),where('feedback','==',''))));
    await assertFails(schrijf('zorgcoordinator',2,'klaar'));
    await assertSucceeds(schrijf('zorgleerkracht',2,'klaar'));
    await assertFails(schrijf('klasleerkracht',3,'nagelezen'));
    await assertFails(schrijf('directie',3,'nagelezen','','Gewijzigd'));
    const priv=map.replace('/kinderen','/kindfeedback');
    await assertFails(schrijf('directie',3,'aanpassen','Herbekijk'));
    await assertFails(schrijf('directie',3,'aanpassen'));
    const directie=db('directie'), batch=writeBatch(directie);
    batch.update(doc(directie,map,'a'),{versie:3,status:'aanpassen',uid:'directie',tijd:serverTimestamp()});
    batch.set(doc(directie,priv,'a'),{tekst:'Herbekijk',tijd:serverTimestamp()});
    await assertSucceeds(batch.commit());
    await assertSucceeds(schrijf('klasleerkracht',4,'klaar','','Gewijzigd'));
    await assertSucceeds(schrijf('directie',5,'nagelezen','','Gewijzigd'));
    await assertFails(schrijf('zorgleerkracht',6,'concept','Prima'));
    await assertSucceeds(schrijf('zorgleerkracht',6,'concept'));
    assert.equal((await getDoc(doc(db('klasleerkracht'),priv,'a'))).data().tekst,'Herbekijk');
    await assertSucceeds(getDoc(doc(db('zorgleerkracht'),map,'nieuw')));
    await assertFails(deleteDoc(doc(db('directie'),map,'a')));
    await env.withSecurityRulesDisabled(async context=>{
      await setDoc(doc(context.firestore(),map,'oud'),{tijd:new Date('2020-03-01')});
    });
    await assertFails(deleteDoc(doc(db('anderezorg'),map,'oud')));
    await assertFails(deleteDoc(doc(db('klasleerkracht'),map,'oud')));
    await assertSucceeds(deleteDoc(doc(db('directie'),map,'oud')));
    const ids=Array.from({length:30},(_,i)=>'test'+i);
    await env.withSecurityRulesDisabled(async context=>{
      const school=context.firestore();
      await setDoc(doc(school,'schoolbeheer/2026-2027/klassen/K2'),{leerlingen:ids.map(id=>({id}))});
      await Promise.all(ids.map(id=>setDoc(doc(school,map,id),{
        versie:1,status:'concept',tijd:serverTimestamp(),uid:'klasleerkracht',
        tekst:'Test',feedback:'',kruisjes:['rood','groen']
      })));
    });
    const juf=db('klasleerkracht');
    await assertSucceeds(runTransaction(juf,async tx=>{
      const klas=await tx.get(doc(juf,'schoolbeheer/2026-2027/klassen/K2'));
      const docs=await Promise.all(klas.data().leerlingen.map(k=>tx.get(doc(juf,map,k.id))));
      docs.forEach(d=>tx.update(d.ref,{versie:2,status:'klaar',tijd:serverTimestamp(),uid:'klasleerkracht'}));
    }));
    assert.equal((await getDocs(collection(juf,map))).docs.filter(d=>d.data().status==='klaar').length,30);
    console.log('Rapporten en rolcontroles geslaagd.');
  } finally { await env.cleanup(); }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
