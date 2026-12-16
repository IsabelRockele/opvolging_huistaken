import {collection,query,where,getDocsFromServer,getDocFromServer,deleteDoc,writeBatch,doc} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {verlopen} from './rapport.mjs';

// Dagelijks bij portaalgebruik door directie, beheerder of de kleuterzorgleerkracht.
// Firebase controleert bij elke verwijdering opnieuw de actuele opslagtijd.
export async function ruimOp(db,uid,directie=false) {
  const nu=new Date();
  const sleutel='kleuterrapportenControle_'+uid;
  const vandaag=nu.toISOString().slice(0,10);
  if(localStorage.getItem(sleutel)===vandaag) return;
  const grens=new Date(nu);
  grens.setUTCFullYear(grens.getUTCFullYear()-1);
  // Eerste ingebruikname december 2026. Ook eerder gekozen schooljaren meenemen.
  if(grens<new Date('2026-12-16')) return;
  for(let j=2023;j<=nu.getFullYear()+1;j++) {
    for(const klas of ['K1','K2','K3']) {
      for(const periode of ['kerst','juni']) {
        const map=collection(db,'schoolbeheer',j+'-'+(j+1),'klassen',klas,'kleuterrapporten',periode,'kinderen');
        if(directie) {
          const bericht=await getDocFromServer(map.parent);
          if(bericht.exists()&&verlopen(bericht.data(),nu)) await deleteDoc(bericht.ref);
          const reacties=await getDocsFromServer(query(collection(map.parent,'kindfeedback'),where('tijd','<=',grens)));
          for(const d of reacties.docs) if(verlopen(d.data(),nu)) await deleteDoc(d.ref);
        }
        const oud=await getDocsFromServer(query(map,directie?where('tijd','<=',grens):where('feedback','==','')));
        for(const d of oud.docs) {
          if(!verlopen(d.data(),nu)) continue;
          const batch=writeBatch(db);
          batch.delete(d.ref);
          if(periode==='juni' && klas!=='K3') {
            batch.delete(doc(db,'schoolbeheer',j+'-'+(j+1),'klassen',klas,'junilezen',d.id));
          }
          await batch.commit();
        }
      }
    }
  }
  localStorage.setItem(sleutel,vandaag);
}
