const { initializeTestEnvironment,assertFails,assertSucceeds }=require('@firebase/rules-unit-testing');
const {doc,collection,getDocs,getDoc,setDoc,updateDoc,writeBatch,serverTimestamp}=require('firebase/firestore');
const assert=require('node:assert/strict');
const fs=require('node:fs');

async function test(){
  const {vorigeJuni,werkJuniKoppelingenBij}=await import('../kleuterrapporten/overgang.mjs');
  const nu=new Date(),y=nu.getUTCFullYear()-(nu.getUTCMonth()<7?1:0);
  const jaar=y+'-'+(y+1),oud=(y-1)+'-'+y;
  const env=await initializeTestEnvironment({projectId:'demo-rapport',firestore:{
    host:'127.0.0.1',port:8185,rules:fs.readFileSync('firestore.rules','utf8')
  }});
  try {
    const gebruiker=id=>env.authenticatedContext(id,{email:id+'@example.org'}).firestore();
    const directie=gebruiker('directie'),secretaris=gebruiker('secretariaat');
    for(const [bron,klas] of [['K1','K2'],['K2','K3']]) {
      const juf=gebruiker('juf'+klas);
      const leerling={id:'nieuw',previousStudentId:'oud',first:'Sam',start:y+'-08-01',end:(y+1)+'-07-31'};
      const klasData=werkJuniKoppelingenBij({klas,leerlingen:[leerling]},[leerling]);
      const doel='schoolbeheer/'+jaar+'/klassen/'+klas;
      const pad='schoolbeheer/'+oud+'/klassen/'+bron;
      const origineel=pad+'/kleuterrapporten/juni/kinderen/oud',lezen=pad+'/junilezen/oud';
      const rapport={tekst:'Voor Sam',kruisjes:['groen','rood']};
      assert.equal(vorigeJuni(klas,jaar,jaar,leerling,klasData.juniKoppelingen).klas,bron);
      assert.equal(vorigeJuni(klas,jaar,jaar,{id:'ander',first:'Sam'},klasData.juniKoppelingen),null);
      assert.equal(vorigeJuni(klas,oud,jaar,leerling,klasData.juniKoppelingen),null);
      await env.withSecurityRulesDisabled(async c=>{
        const db=c.firestore();
        for(const rol of ['directie','secretariaat']) await setDoc(doc(db,'schoolrollen',rol),{rol});
        await setDoc(doc(db,'klasleerkrachten',jaar+'_'+klas),{leerkracht_uids:[],leerkracht_emails:['juf'+klas+'@example.org']});
        await setDoc(doc(db,doel),klasData);
        await setDoc(doc(db,origineel),{...rapport,feedback:'intern',tijd:serverTimestamp(),status:'klaar',versie:1,uid:'a'});
        await setDoc(doc(db,pad+'/junilezen/ander'),rapport);
        await setDoc(doc(db,pad+'/kleuterrapporten/juni/kinderen/ander'),{...rapport,status:'nagelezen',tijd:serverTimestamp()});
      });
      const batch=writeBatch(directie);
      batch.update(doc(directie,origineel),{versie:2,status:'nagelezen',tijd:serverTimestamp(),uid:'directie'});
      batch.set(doc(directie,lezen),rapport);
      await assertSucceeds(batch.commit());
      const lees=()=>getDoc(doc(juf,lezen));
      assert.deepEqual((await assertSucceeds(lees())).data(),rapport);
      await assertFails(getDocs(collection(juf,pad+'/junilezen')));
      await assertFails(getDoc(doc(juf,pad+'/junilezen/ander')));
      await assertFails(getDoc(doc(juf,origineel)));
      await assertFails(getDoc(doc(juf,origineel.replace('/juni/','/kerst/'))));
      await assertFails(getDoc(doc(gebruiker('andere'),lezen)));
      await assertFails(setDoc(doc(juf,lezen),rapport));
      await assertFails(updateDoc(doc(juf,origineel),{tekst:'anders'}));
      await assertFails(updateDoc(doc(juf,doel),{juniKoppelingen:{}}));
      await assertFails(setDoc(doc(directie,lezen),{...rapport,feedback:'niet delen'}));
      klasData.leerlingen.unshift({id:'extra',first:'Sam'});
      await setDoc(doc(secretaris,doel),werkJuniKoppelingenBij(klasData));
      await assertSucceeds(lees());
      leerling.end='2020-01-01';
      await setDoc(doc(secretaris,doel),werkJuniKoppelingenBij(klasData));
      await assertFails(lees());
      leerling.end=(y+1)+'-07-31';
      await setDoc(doc(secretaris,doel),werkJuniKoppelingenBij(klasData));
      await env.withSecurityRulesDisabled(c=>updateDoc(doc(c.firestore(),origineel),{tijd:new Date('2020-01-01')}));
      await assertFails(lees());
      const wis=writeBatch(directie);
      wis.delete(doc(directie,origineel));wis.delete(doc(directie,lezen));
      await assertSucceeds(wis.commit());
    }
    console.log('K1 naar K2 en K2 naar K3 geslaagd.');
  } finally {await env.cleanup();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
