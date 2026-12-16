import {periodes,periodeNaam,telWachtend,melding} from './nazicht.mjs';

const kolommen={klaar:'Na te lezen',nagelezen:'Nagelezen',aanpassen:'Aanpassen',concept:'Concept',leeg:'Niet gestart'};
const uitleg={
  klaar:'De leerkracht heeft op ‘Ik ben klaar’ geklikt. De directie kan het rapport nu nalezen.',
  nagelezen:'De directie heeft het rapport goedgekeurd. De leerkracht mag het afdrukken.',
  aanpassen:'De directie vraagt een wijziging. Na de aanpassing klikt de leerkracht opnieuw op ‘Ik ben klaar’.',
  concept:'De leerkracht heeft al iets ingevuld en bewaard, maar het rapport nog niet ingediend.',
  leeg:'De leerkracht heeft nog niets ingevuld voor deze periode.'
};
function maak(tag,tekst) {
  const el=document.createElement(tag);
  if(tekst!==undefined) el.textContent=tekst;
  return el;
}

export function directieOverzicht(openRapport) {
  const $=id=>document.getElementById(id);
  for(const [fase,label] of Object.entries(kolommen)) {
    const item=maak('div');
    item.dataset.fase=fase;
    item.append(maak('dt',label),maak('dd',uitleg[fase]));
    $('faseLegende').append(item);
  }
  const open=new Map();
  let groepen=[],periode=null;
  $('wachttotaal').onclick=()=>{
    const p=telWachtend(groepen,[periode])?periode:periodes.find(x=>telWachtend(groepen,[x]));
    if(!p) return;
    periode=p;
    teken();
    const groep=groepen.find(g=>g[p].klaar.length);
    openRapport(groep.klas,p,groep[p].klaar[0].id,true);
  };
  function teken() {
    const totaal=telWachtend(groepen);
    $('wachttotaal').textContent=melding(totaal);
    $('wachttotaal').dataset.open=String(totaal>0);
    $('wachttotaal').disabled=!totaal;
    $('nazichtPeriodes').replaceChildren(...periodes.map(p=>{
      const knop=maak('button',periodeNaam[p]+' · '+telWachtend(groepen,[p])+' na te lezen');
      knop.setAttribute('aria-pressed',String(p===periode));
      knop.onclick=()=>{periode=p;teken();};
      return knop;
    }));
    const tabel=maak('table'),kop=tabel.createTHead().insertRow();
    kop.append(maak('th','Klas en leerkracht'));
    for(const [fase,label] of Object.entries(kolommen)) {
      const cel=maak('th',label);
      cel.dataset.fase=fase;
      cel.scope='col';
      kop.append(cel);
    }
    const inhoud=tabel.createTBody();
    for(const groep of groepen) {
      const {klas,leerkracht}=groep,rij=inhoud.insertRow(),titel=maak('th',klas);
      titel.scope='row';
      titel.append(maak('small',leerkracht));
      rij.append(titel);
      const sleutel=klas+periode,keuze=open.get(sleutel)??'klaar';
      for(const [status,label] of Object.entries(kolommen)) {
        const aantal=groep[periode][status].length;
        const cel=rij.insertCell();
        cel.dataset.fase=status;
        cel.dataset.label=label;
        if(!aantal){cel.append(maak('span','0'));continue;}
        const knop=maak('button',aantal);
        knop.title=uitleg[status];
        knop.setAttribute('aria-label',klas+' · '+label+' · '+aantal);
        if(status==='klaar') {
          knop.title='Open het eerste wachtende rapport van '+klas;
          knop.onclick=()=>openRapport(klas,periode,groep[periode].klaar[0].id,true);
        } else {
          knop.setAttribute('aria-expanded',String(keuze===status));
          knop.onclick=()=>{open.set(sleutel,keuze===status?'klaar':status);teken();};
        }
        cel.append(knop);
      }
      if(!groep[periode][keuze]?.length) continue;
      const namen=inhoud.insertRow().insertCell();
      namen.colSpan=6;
      namen.className='namen';
      namen.dataset.fase=keuze;
      namen.append(maak('strong',kolommen[keuze]+' · '+klas+' '));
      for(const kind of groep[periode][keuze]) {
        const knop=maak('button',kind.naam);
        knop.onclick=()=>openRapport(klas,periode,kind.id,keuze==='klaar');
        namen.append(knop);
      }
    }
    $('nazichtLijst').replaceChildren(groepen.length?tabel:maak('p','Geen kleuterklassen voor dit schooljaar.'));
  }
  return {
    start(jaar){
      groepen=[];
      periode=null;
      open.clear();
      $('nazichtJaar').textContent=jaar;
      $('nazichtPeriodes').replaceChildren();
      $('wachttotaal').textContent='';
      $('wachttotaal').disabled=true;
      $('nazichtLijst').textContent='Overzicht laden…';
    },
    toon(data,voorkeur){
      groepen=data;
      periode??=telWachtend(data,[voorkeur])?voorkeur:periodes.find(p=>telWachtend(data,[p]))||voorkeur;
      teken();
    },
    fout(e){
      groepen=[];
      $('wachttotaal').disabled=true;
      console.warn('Nazicht laden mislukt',e);
      $('wachttotaal').textContent='';
      $('nazichtPeriodes').replaceChildren();
      $('nazichtLijst').textContent='Overzicht niet beschikbaar. Vernieuw de pagina om opnieuw te proberen.';
    }
  };
}
