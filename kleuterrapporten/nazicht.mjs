import {leerlingActief} from '../klaswissel-model.mjs';
import {leerling,verlopen} from './rapport.mjs';

export const periodes=['kerst','juni'];
export const periodeNaam={kerst:'December',juni:'Juni'};

export function telKlas(klas,leerkracht,kinderen,rapporten) {
  const groep={klas,leerkracht};
  for(const periode of periodes) {
    const rij={klaar:[],aanpassen:[],nagelezen:[],concept:[],leeg:[]};
    for(const kind of kinderen) {
      const d=rapporten[periode].get(kind.id);
      const status=d && !verlopen(d)?d.status:'leeg';
      (rij[status]||rij.leeg).push(kind);
    }
    groep[periode]=rij;
  }
  return groep;
}

export function telWachtend(groepen,periodesTeTellen=periodes) {
  return groepen.reduce((som,g)=>som+periodesTeTellen.reduce((n,p)=>n+g[p].klaar.length,0),0);
}
export function melding(n) {
  if(!n) return 'Geen rapporten te beoordelen';
  return n===1?'1 rapport wacht op nazicht':n+' rapporten wachten op nazicht';
}

export function testOverzicht(test,jaar) {
  return ['K1','K2','K3'].map((klas,i)=>telKlas(klas,['Juf Roos','Juf Linde','Meester Bas'][i],
    test.klaslijst(klas),Object.fromEntries(periodes.map(p=>[p,test.rapporten(jaar,klas,p)]))));
}

// De startpagina vraagt alleen ingediende rapporten op. Geen namen of inhoud in de melding.
export function volgNazicht(api,db,jaar,alleenAantal,toon,fout) {
  const {collection,doc,onSnapshot,getDoc,query,where,documentId}=api;
  const klassen=collection(db,'schoolbeheer',jaar,'klassen');
  const groepen=new Map();
  let gestopt=false;
  function meldFout(e) {
    if(!gestopt){stop();fout(e);}
  }
  function ververs() {
    if(gestopt) return;
    const rijen=[];
    for(const g of groepen.values()) {
      if(!g.kerst||!g.juni) return;
      rijen.push(telKlas(g.klas,g.leerkracht,g.kinderen,g));
    }
    toon(rijen.sort((a,b)=>a.klas.localeCompare(b.klas,'nl')));
  }
  function volgKlas(ref,g) {
    if(!alleenAantal) {
      getDoc(doc(db,'klasleerkrachten',jaar+'_'+g.klas)).then(s=>{
        g.leerkracht=s.data()?.leerkracht_namen?.join(', ')||'';
        ververs();
      }).catch(e=>console.warn('Naam klasleerkracht niet beschikbaar',e));
    }
    for(const p of periodes) {
      const map=collection(ref,'kleuterrapporten',p,'kinderen');
      const gedeeld=query(map,where('feedback','==',''));
      const bron=alleenAantal?query(gedeeld,where('status','==','klaar')):gedeeld;
      g.stops.push(onSnapshot(bron,snap=>{
        if(snap.metadata.hasPendingWrites) return;
        g[p]=new Map(snap.docs.map(d=>{
          const {tijd,status}=d.data();
          return [d.id,{tijd,status}];
        }));
        ververs();
      },meldFout));
    }
  }
  const stopKlassen=onSnapshot(query(klassen,where(documentId(),'>=','K1'),where(documentId(),'<','K4')),snap=>{
    const aanwezig=new Set();
    for(const d of snap.docs) {
      if(!/^K[123][A-Za-z0-9_-]*$/.test(d.id)) continue;
      aanwezig.add(d.id);
      const g=groepen.get(d.id)||{klas:d.id,leerkracht:'',stops:[]};
      g.kinderen=(d.data().leerlingen||[]).filter(s=>leerlingActief(s,jaar)).map(leerling)
        .filter(k=>k.naam).sort((a,b)=>a.naam.localeCompare(b.naam,'nl'));
      if(!groepen.has(d.id)){
        groepen.set(d.id,g);
        volgKlas(d.ref,g);
      }
    }
    for(const [id,g] of groepen) if(!aanwezig.has(id)){
      g.stops.forEach(fn=>fn());
      groepen.delete(id);
    }
    ververs();
  },meldFout);
  function stop(){
    gestopt=true;
    stopKlassen();
    for(const g of groepen.values()) g.stops.forEach(fn=>fn());
  }
  return stop;
}
