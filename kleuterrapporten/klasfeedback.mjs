export function beslissingen(rapporten,aanpassen) {
  return rapporten.map(([id,d])=>[id,{...d,status:aanpassen.includes(id)?'aanpassen':'nagelezen',versie:d.versie+1}]);
}

export async function schrijfKlasfeedback(api,db,context,bericht,wachtend) {
  const {doc,runTransaction,serverTimestamp}=api;
  const {jaar,klas,periode,uid}=context;
  const ref=doc(db,'schoolbeheer',jaar,'klassen',klas,'kleuterrapporten',periode);
  return runTransaction(db,async tx=>{
    const vorige=(await tx.get(ref)).data();
    if((vorige?.versie||0)!==bericht.versie-1) throw Error('De klasfeedback is intussen gewijzigd. Kopieer je tekst en vernieuw de pagina.');
    const docs=await Promise.all(wachtend.map(([id])=>tx.get(doc(ref,'kinderen',id))));
    const gecontroleerd=docs.map((snap,i)=>{
      const [id,basis]=wachtend[i],oud=snap.data();
      if(oud?.status!=='klaar'||oud.versie!==basis.versie) throw Error('Een rapport is intussen gewijzigd. Controleer de selectie opnieuw.');
      return [id,oud];
    });
    tx.set(ref,{...bericht,uid,tijd:serverTimestamp()});
    const wijzigingen=beslissingen(gecontroleerd,bericht.aanpassen);
    wijzigingen.forEach(([id,d],i)=>{
      tx.update(docs[i].ref,{status:d.status,versie:d.versie,tijd:serverTimestamp(),uid});
      if(d.status==='nagelezen'&&periode==='juni'&&['K1','K2'].includes(klas)) {
        tx.set(doc(db,'schoolbeheer',jaar,'klassen',klas,'junilezen',id),{tekst:d.tekst,kruisjes:d.kruisjes});
      }
    });
    return wijzigingen;
  });
}
