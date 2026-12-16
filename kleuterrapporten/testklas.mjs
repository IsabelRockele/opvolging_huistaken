import {sjabloon} from './rapport.mjs';
import {beslissingen} from './klasfeedback.mjs';

const namen=[
  ['Mila','Appelboom',''],
  ['Finn','Bosbes','klaar'],
  ['Noor','Klaproos','aanpassen'],
  ['Sam','Madelief','nagelezen'],
  ['Lina','Sterrenbos','concept']
];

export function oefenklas(uid) {
  const sleutel='linde-kleutertest-v1:'+uid;
  const lees=()=>JSON.parse(localStorage.getItem(sleutel)||'{}');
  const klaslijst=klas=>namen.map(([voor,achter],i)=>({
    id:'test-'+klas+'-'+i,naam:achter+' '+voor,voor,
    juni:klas==='K1'?null:{klas:klas==='K2'?'K1':'K2',nummer:i}
  }));

  function voorbeeld(klas,periode,i,vorig=false) {
    const [voor,,status]=namen[i];
    if(!vorig&&!status) return null;
    const model=sjabloon(klas,periode);
    const tekst=vorig
      ? voor+', dit jaar heb je vaak met andere kinderen in de bouwhoek gespeeld. Je hielp je vriendjes om samen een hoge toren te maken. Veel plezier in je nieuwe klas!'
      : voor+', je vertelt enthousiast in de kring. '+(periode==='kerst'
        ? 'Bij het voorlezen ontdek je telkens weer iets nieuws op de prenten. We oefenen nog om elkaar te laten uitspreken.'
        : 'Je luistert nu ook aandachtig naar de verhalen van je klasgenootjes. Wat een fijne stap vooruit!');
    return {versie:1,status:vorig?'nagelezen':status,tekst,
      kruisjes:Array.from({length:model.aantal},(_,j)=>!vorig&&status==='concept'&&j>3?'':j%7===3?'rood':periode==='juni'&&klas!=='K1'&&j%6===1?'geel':'groen'),
      feedback:!vorig&&status==='aanpassen'?'Kun je nog een voorbeeld geven van hoe Noor in de klas samenspeelt?':''};
  }
  function rapporten(jaar,klas,periode) {
    const data=lees()[[jaar,klas,periode].join('/') ]||{};
    const map=new Map();
    klaslijst(klas).forEach(({id},i)=>{
      const d=data[id]||voorbeeld(klas,periode,i);
      if(d) map.set(id,d);
    });
    return map;
  }
  return {
    klaslijst,rapporten,
    bericht:(jaar,klas,periode)=>lees()[['feedback',jaar,klas,periode].join('/')],
    beoordeel(jaar,klas,periode,bericht,wachtend){
      const opslag=lees(),pad=[jaar,klas,periode].join('/'),sleutelBericht='feedback/'+pad;
      const huidig=rapporten(jaar,klas,periode);
      if((opslag[sleutelBericht]?.versie||0)!==bericht.versie-1 ||
          wachtend.some(([id,d])=>huidig.get(id)?.versie!==d.versie)) {
        throw Error('De voorbeelden zijn gewijzigd. Vernieuw de pagina.');
      }
      const updates=beslissingen(wachtend,bericht.aanpassen);
      opslag[sleutelBericht]=bericht;
      opslag[pad]??={};
      for(const [id,d] of updates) opslag[pad][id]=d;
      localStorage.setItem(sleutel,JSON.stringify(opslag));
      return updates;
    },
    dienKlasIn(jaar,klas,periode,concepten) {
      const opslag=lees(),pad=[jaar,klas,periode].join('/');
      const huidig=rapporten(jaar,klas,periode);
      opslag[pad]??={};
      for(const [id,d] of concepten) {
        if(huidig.get(id)?.versie!==d.versie) throw Error('De voorbeelden zijn gewijzigd. Vernieuw de pagina.');
        opslag[pad][id]={...d,status:'klaar',versie:d.versie+1};
      }
      localStorage.setItem(sleutel,JSON.stringify(opslag));
    },
    vorig:oud=>voorbeeld(oud.klas,'juni',oud.nummer,true),
    async bewaar(jaar,klas,periode,id,basis,invoer) {
      const opslag=lees(),pad=[jaar,klas,periode].join('/');
      const oud=rapporten(jaar,klas,periode).get(id);
      if((oud?.versie||0)!==basis) throw Error('De oefening is in een ander venster gewijzigd. Vernieuw de pagina.');
      const data={...invoer,versie:basis+1,feedback:invoer.feedback??oud?.feedback??''};
      opslag[pad]??={};
      opslag[pad][id]=data;
      localStorage.setItem(sleutel,JSON.stringify(opslag));
      return data;
    },
    reset:()=>localStorage.removeItem(sleutel)
  };
}
