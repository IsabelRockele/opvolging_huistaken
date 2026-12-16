import {periodes,periodeNaam,telWachtend,melding} from './nazicht.mjs';

const kolommen={klaar:'Na te lezen',nagelezen:'Nagelezen',aanpassen:'Aanpassen',concept:'Concept',leeg:'Niet gestart'};
function maak(tag,tekst) {
  const el=document.createElement(tag);
  if(tekst!==undefined) el.textContent=tekst;
  return el;
}

export function directieOverzicht(openRapport) {
  const $=id=>document.getElementById(id);
  const open=new Map();
  let groepen=[],periode=null;
  function teken() {
    const totaal=telWachtend(groepen);
    $('wachttotaal').textContent=melding(totaal);
    $('wachttotaal').dataset.open=String(totaal>0);
    $('nazichtPeriodes').replaceChildren(...periodes.map(p=>{
      const knop=maak('button',periodeNaam[p]+' · '+telWachtend(groepen,[p])+' na te lezen');
      knop.setAttribute('aria-pressed',String(p===periode));
      knop.onclick=()=>{periode=p;teken();};
      return knop;
    }));
    const tabel=maak('table'),kop=tabel.createTHead().insertRow();
    for(const titel of ['Klas en leerkracht',...Object.values(kolommen)]) kop.append(maak('th',titel));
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
        if(!aantal){cel.textContent='0';continue;}
        const knop=maak('button',aantal);
        if(status==='klaar') knop.className='wacht';
        knop.setAttribute('aria-label',klas+' · '+label+' · '+aantal);
        knop.setAttribute('aria-expanded',String(keuze===status));
        knop.onclick=()=>{open.set(sleutel,keuze===status?'':status);teken();};
        cel.append(knop);
      }
      if(!groep[periode][keuze]?.length) continue;
      const namen=inhoud.insertRow().insertCell();
      namen.colSpan=6;
      namen.className='namen';
      namen.append(maak('strong',kolommen[keuze]+' · '+klas+' '));
      for(const kind of groep[periode][keuze]) {
        const knop=maak('button',kind.naam);
        knop.onclick=()=>openRapport(klas,periode,kind.id);
        namen.append(knop);
      }
    }
    $('nazichtLijst').replaceChildren(groepen.length?tabel:maak('p','Geen kleuterklassen voor dit schooljaar.'));
  }
  return {
    start(jaar){
      periode=null;
      open.clear();
      $('nazichtJaar').textContent=jaar;
      $('nazichtPeriodes').replaceChildren();
      $('wachttotaal').textContent='';
      $('nazichtLijst').textContent='Overzicht laden…';
    },
    toon(data,voorkeur){
      groepen=data;
      periode??=telWachtend(data,[voorkeur])?voorkeur:periodes.find(p=>telWachtend(data,[p]))||voorkeur;
      teken();
    },
    fout(e){
      console.warn('Nazicht laden mislukt',e);
      $('wachttotaal').textContent='';
      $('nazichtPeriodes').replaceChildren();
      $('nazichtLijst').textContent='Overzicht niet beschikbaar. Vernieuw de pagina om opnieuw te proberen.';
    }
  };
}
