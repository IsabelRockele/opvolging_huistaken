const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const api=require('firebase/firestore');
const {doc,setDoc,getDoc,serverTimestamp}=api;
const assert=require('node:assert/strict');

async function test(){
 const {schrijfKlasfeedback}=await import('../kleuterrapporten/klasfeedback.mjs');
 const env=await initializeTestEnvironment({projectId:'demo-rapport',firestore:{host:'127.0.0.1',port:8185,rules:require('fs').readFileSync('firestore.rules','utf8')}});
 try{
  const klas='K2',jaar='2026-2027',periode='juni',uid='directie';
  const pad='schoolbeheer/'+jaar+'/klassen/'+klas+'/kleuterrapporten/'+periode;
  const groep=Array.from({length:30},(_,i)=>['test'+i,{status:'klaar',versie:1,tekst:'Tekst',kruisjes:['groen'],feedback:i===3?'Eerder bericht':'',uid:'juf'}]);
  await env.withSecurityRulesDisabled(async c=>{
    const db=c.firestore();
    await setDoc(doc(db,'schoolrollen/directie'),{rol:'directie'});
    await setDoc(doc(db,'klasleerkrachten/'+jaar+'_K2'),{leerkracht_uids:['juf'],leerkracht_emails:[]});
    await Promise.all(groep.map(([id,d])=>setDoc(doc(db,pad,'kinderen',id),{...d,tijd:serverTimestamp()})));
  });
  const db=u=>env.authenticatedContext(u,{email:u+'@test.example'}).firestore();
  const bericht={tekst:'Klasbericht',versie:1,aanpassen:['test0','test2']};
  await assertSucceeds(schrijfKlasfeedback(api,db(uid),{klas,jaar,periode,uid},bericht,groep));
  const juf=db('juf');
  assert.equal((await getDoc(doc(juf,pad))).data().tekst,'Klasbericht');
  assert.equal((await getDoc(doc(juf,pad,'kinderen','test0'))).data().status,'aanpassen');
  assert.equal((await getDoc(doc(juf,pad,'kinderen','test3'))).data().feedback,'Eerder bericht');
  assert.equal((await getDoc(doc(juf,pad,'kinderen','test3'))).data().status,'nagelezen');
  await assertFails(getDoc(doc(db('ander'),pad)));
  await assertFails(setDoc(doc(juf,pad),{...bericht,versie:2,tijd:serverTimestamp(),uid:'juf'}));
  await assertSucceeds(schrijfKlasfeedback(api,db(uid),{klas,jaar,periode,uid},{versie:2,tekst:'Prima',aanpassen:[]},[]));
  console.log('Klasfeedback en 30 junirapporten geslaagd.');
 }finally{await env.cleanup();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
