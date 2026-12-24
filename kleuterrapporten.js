import {schrijfKlasfeedback} from './kleuterrapporten/klasfeedback.mjs';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,collection,doc,getDoc,getDocs,query,where,onSnapshot,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {leerlingActief} from './klaswissel-model.mjs';
import {leerling,sjabloon,kleuterKlassen,magKleuterrapporten,verlopen} from './kleuterrapporten/rapport.mjs';
import {maakPdf} from './kleuterrapporten/pdf.mjs?v=4';
import {startEditor,leesweergave} from './kleuterrapporten/babbelbox.mjs';
import {vorigeJuni} from './kleuterrapporten/overgang.mjs';
import * as firestore from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {volgNazicht,testOverzicht,telWachtend,melding,periodeNaam} from './kleuterrapporten/nazicht.mjs?v=10';
import {directieOverzicht} from './kleuterrapporten/directie.mjs?v=7';

const app=initializeApp((await import('./config.js')).firebaseConfig);
const oefenen=location.pathname.endsWith('/kleuterrapporten-test.html');
if(oefenen!==document.body.hasAttribute('data-testklas')) throw Error('Onbekende rapportpagina');
const db=oefenen?null:getFirestore(app);
let test;
const $=id=>document.getElementById(id);
const editor=startEditor(gewijzigd);
const labels={leeg:'Nog niet gestart',concept:'Concept',klaar:'Bij de directie',aanpassen:'Aanpassen',nagelezen:'Nagelezen · klaar voor afdruk'};
const nu=new Date(), start=nu.getFullYear()-(nu.getMonth()<7?1:0);
for(let j=start+1;j>=start-3;j--) $('jaar').add(new Option(j+'–'+(j+1),j+'-'+(j+1),false,j===start));
$('periode').value=nu.getMonth()<7?'juni':'kerst';

let gebruiker,rol,breed,schrijf,controle,jaar,klas,periode,model,pad,stop;
let stopDecember,decemberData;
let stopJuni;
let kinderen=[],rapporten=new Map(),index=0,versie=0,kruisjes=[],vuil=false,feedbackVuil=false,timer,bezig;
const huidig=()=>kinderen[index];
const rapport=kind=>rapporten.get(kind.id) || {versie:0,status:'leeg',tekst:'',feedback:'',kruisjes:[]};
const meld=t=>$('melding').textContent=t;
let stopNazicht,nazichtJaar,simulatie=false;
const hoofd=document.querySelector('main');
let leesRonde=false;
const directie=directieOverzicht((groep,p,id,wachtend)=>actie(async()=>{
  if(feedbackVuil&&!confirm('Niet verzonden feedback laten vallen?')) return;
  if(!await bewaar()) return;
  if(!Array.from($('klas').options).some(o=>o.value===groep)) $('klas').add(new Option(groep,groep));
  $('klas').value=groep;
  $('periode').value=p;
  await laad(false,id,wachtend);
}));
new ResizeObserver(()=>hoofd.style.setProperty('--balk',$('leesbalk').offsetHeight+'px')).observe($('leesbalk'));

function wachtlijst() {
  return kinderen.map((k,i)=>rapport(k).status==='klaar'?i:-1).filter(i=>i>=0);
}
function leesNavigatie() {
  if(!leesRonde) return;
  const lijst=wachtlijst();
  const ander=lijst.some(i=>i!==index);
  $('leestitel').textContent=(oefenen?'Test · ':'')+klas+' · '+periodeNaam[periode]+' · '+huidig().naam+
    (lijst.length?' · '+lijst.length+' na te lezen':' · Klas klaar');
  $('vorigRapport').disabled=!ander;
  $('volgendRapport').disabled=!ander&&lijst.length>0;
  $('volgendRapport').textContent=lijst.length?'Volgende rapport →':'Klas klaar · Naar overzicht';
  $('naarFeedback').hidden=rapport(huidig()).status!=='klaar';
}
function beginLezen() {
  leesRonde=true;
  hoofd.classList.add('lezen');
  $('leesbalk').hidden=false;
  leesNavigatie();
  document.querySelector('aside').scrollTop=0;
  document.querySelector('article').scrollLeft=0;
  $('werk').scrollIntoView({block:'start'});
}
function terugOverzicht() {
  if(feedbackVuil&&!confirm('Niet verzonden feedback laten vallen?')) return;
  if(feedbackVuil){$('feedback').value='';feedbackVuil=false;}
  leesRonde=false;
  hoofd.classList.remove('lezen');
  $('leesbalk').hidden=true;
  $('nazicht').scrollIntoView();
}
function blader(richting) {
  const lijst=wachtlijst();
  if(!lijst.length) return terugOverzicht();
  if(richting<0) lijst.reverse();
  const volgend=lijst.find(i=>(i-index)*richting>0)??lijst[0];
  if(volgend!==index) wissel(volgend);
}
$('overzichtTerug').onclick=terugOverzicht;
$('volgendRapport').onclick=()=>blader(1);
$('vorigRapport').onclick=()=>blader(-1);
$('naarBabbel').onclick=()=>$('babbel').scrollIntoView();
$('naarFeedback').onclick=()=>{
  $('review').scrollIntoView({block:'center'});
  $('feedback').focus({preventScroll:true});
};
function verversNazicht() {
  $('nazicht').hidden=!controle;
  $('naarNazicht').hidden=!controle;
  if(oefenen) {
    const data=testOverzicht(test,jaar);
    $('testNazicht').textContent='Oefening · '+melding(telWachtend(data));
    if(controle) {
      if(nazichtJaar!==jaar) directie.start(jaar);
      directie.toon(data,periode);
    }
    nazichtJaar=controle?jaar:null;
    return;
  }
  if(!controle||nazichtJaar===jaar) return;
  stopNazicht?.();
  nazichtJaar=jaar;
  directie.start(jaar);
  stopNazicht=volgNazicht(firestore,db,jaar,false,data=>directie.toon(data,periode),directie.fout);
}
$('naarNazicht').onclick=()=>$('nazicht').scrollIntoView();
function fout(e) {
  console.error(e);
  meld(e.code==='permission-denied'?'Geen toegang. Controleer de klaskoppeling en de Firebase-regels voor kleuterrapporten.':e.message);
}

function kiesRol(naam) {
  rol=naam;
  breed=['beheerder','directie','zorgleerkracht','zorgcoordinator'].includes(rol);
  schrijf=['','klasleerkracht','zorgleerkracht','beheerder'].includes(rol);
  controle=rol==='directie';
  $('rol').textContent=({zorgcoordinator:'Zorgcoördinator · alleen lezen',directie:'Directie',beheerder:'Beheerder',zorgleerkracht:'Zorgleerkracht'}[rol]||'Klasleerkracht');
}

onAuthStateChanged(getAuth(app),async user=>{
  if(gebruiker) { location.reload(); return; }
  if(!user) { location.replace('index.html'); return; }
  gebruiker=user;
  try {
    const profiel=(await getDoc(doc(getFirestore(app),'schoolrollen',user.uid))).data();
    const echt=profiel?.rol || '';
    if(oefenen) {
      if(echt!=='beheerder') throw Error('Het testklasje is alleen beschikbaar voor de beheerder.');
      const {oefenklas}=await import('./kleuterrapporten/testklas.mjs?v=8');
      test=oefenklas(user.uid);
      kiesRol(new URLSearchParams(location.search).get('nazicht')==='1'?'directie':'klasleerkracht');
      $('testkeuze').hidden=false;
      $('jaar').disabled=true;
      $('klas').replaceChildren(...['K1','K2','K3'].map(k=>new Option('Test '+k,k)));
      $('klas').value='K2';
      $('periode').value='kerst';
      $('oefenrol').value=rol;
      function wisselRol(volgende,naarOverzicht=false) {
        $('oefenrol').value=rol;
        actie(async()=>{
          if(feedbackVuil&&!confirm('Niet verzonden oefenfeedback laten vallen?')) return;
          if(!await bewaar()) return;
          kiesRol(volgende);
          $('oefenrol').value=rol;
          await laad(false);
          if(naarOverzicht) $('nazicht').scrollIntoView();
        });
      }
      $('oefenrol').onchange=()=>wisselRol($('oefenrol').value);
      $('testNazicht').onclick=()=>wisselRol('directie',true);
      $('herbegin').onclick=()=>actie(async()=>{
        if(!confirm('Alleen de oefenrapporten van K1, K2 en K3 in deze browser terugzetten naar de voorbeelden?')) return;
        clearTimeout(timer);
        if(bezig) await bezig;
        test.reset(); kladjes.clear();
        vuil=feedbackVuil=false;
        await laad(false);
      });
    } else {
      simulatie=echt==='beheerder';
      kiesRol(echt==='beheerder'?localStorage.getItem('lindeSimuleerRol_'+user.uid)||'klasleerkracht':echt);
      const kleuterzorg=simulatie?sessionStorage.getItem('lindeKleuterRol_'+user.uid)==='zorgleerkracht':profiel?.kleuterrapporten;
      if(!magKleuterrapporten(rol,kleuterzorg,true)) throw Error('Geen toegang tot kleuterrapporten.');
      $('testmelding').hidden=!simulatie;
      if(simulatie&&controle){
        $('testmelding').prepend('Directievoorbeeld · Je kunt alle klassen bekijken. Feedback en goedkeuring zijn voorbehouden aan de directie. ');
        for(const id of ['feedback','goed','terug']) $(id).disabled=true;
      }
    }
    $('keuze').hidden=false;
    await laad(true);
  } catch(e) { fout(e); }
});

async function laad(ookKlassen,gekozenId,wachtend=false) {
  stop?.();
  stopDecember?.();
  stopBericht?.(); berichtGeladen=false; klasBericht=null;
  stopKindFeedback?.();
  persoonlijk.clear();
  $('feedbackKader').close();
  $('klasTekst').value='';
  $('kindFeedback').replaceChildren();
  $('algemeneFeedback').textContent='';
  $('toonFeedback').hidden=true;
  decemberData=null;
  $('december').hidden=true;
  $('werk').hidden=true;
  $('keuze').inert=true;
  meld('Klaslijst laden…');
  try {
    jaar=$('jaar').value;
    periode=$('periode').value;
    verversNazicht();
    function openGekozen() {
      if(!gekozenId) return;
      index=kinderen.findIndex(k=>k.id===gekozenId);
      if(index<0) throw Error('Dit kind staat niet meer op de actieve klaslijst.');
    }
    function toonGekozen() {
      if(!gekozenId) return;
      gekozenId=null;
      if(!wachtend) return $('werk').scrollIntoView();
      if(rapport(huidig()).status!=='klaar') {
        const eerste=wachtlijst()[0];
        if(eerste===undefined) return terugOverzicht();
        index=eerste;
        toon();
      }
      beginLezen();
    }
    if(oefenen) {
      klas=$('klas').value;
      model=sjabloon(klas,periode);
      kinderen=test.klaslijst(klas);
      for(const kind of kinderen) if(kind.juni) kind.juni.jaar=(start-1)+'-'+start;
      rapporten=test.rapporten(jaar,klas,periode);
      volgBericht();
      decemberData=test.rapporten(jaar,klas,'kerst');
      $('december').hidden=periode!=='juni';
      $('tabel').src='kleuterrapporten/sjablonen/'+model.nummer+'.png';
      $('kop').src='kleuterrapporten/sjablonen/'+model.groep+'.png';
      index=ookKlassen?0:index;
      openGekozen();
      overzicht();
      toon();
      toonGekozen();
      return;
    }
    if(ookKlassen) {
      let ids=['K1','K2','K3'];
      if(breed) {
        const snap=await getDocs(collection(db,'schoolbeheer',jaar,'klassen'));
        ids.push(...snap.docs.map(d=>d.id));
      } else {
        const koppelingen=collection(db,'klasleerkrachten');
        const resultaten=await Promise.allSettled([
          getDocs(query(koppelingen,window.schoolFilter(where,'leerkracht_uids','array-contains',gebruiker.uid))),
          getDocs(query(koppelingen,window.schoolFilter(where,'leerkracht_emails','array-contains',gebruiker.email.toLowerCase())))
        ]);
        if(resultaten.every(r=>r.status==='rejected')) throw resultaten[0].reason;
        ids=kleuterKlassen(resultaten,jaar);
      }
      $('klas').replaceChildren(...[...new Set(ids)].filter(id=>/^K[123][a-zA-Z0-9_-]*$/.test(id)).sort().map(id=>new Option(id,id)));
    }
    klas=$('klas').value;
    if(!klas) return meld('Geen kleuterklas gekoppeld voor dit schooljaar.');
    model=sjabloon(klas,periode);
    const ref=doc(db,'schoolbeheer',jaar,'klassen',klas);
    const klasData=(await getDoc(ref)).data()||{};
    const lijst=klasData.leerlingen || [];
    kinderen=lijst.filter(s=>leerlingActief(s,jaar)).map(s=>({
      ...leerling(s),juni:vorigeJuni(klas,jaar,start+'-'+(start+1),s,klasData.juniKoppelingen)
    })).filter(k=>k.naam).sort((a,b)=>a.naam.localeCompare(b.naam,'nl'));
    if(!kinderen.length) return meld('Geen actieve kinderen in deze klas.');
    if(new Set(kinderen.map(k=>k.id)).size!==kinderen.length) throw Error('Dubbele leerlingcode. Controleer de klaslijst.');
    pad=collection(ref,'kleuterrapporten',periode,'kinderen');
    $('tabel').src='kleuterrapporten/sjablonen/'+model.nummer+'.png';
    $('kop').src='kleuterrapporten/sjablonen/'+model.groep+'.png';
    rapporten=new Map();
    volgBericht(doc(ref,'kleuterrapporten',periode));
    index=0;
    openGekozen();
    $('teller').textContent='';
    meld('Rapporten laden…');
    if(periode==='juni') {
      $('december').hidden=false;
      stopDecember=onSnapshot(leesRapporten(collection(ref,'kleuterrapporten','kerst','kinderen')),snap=>{
        decemberData=new Map(snap.docs.filter(d=>!verlopen(d.data())).map(d=>[d.id,d.data()]));
        toonDecember();
      },()=>{
        decemberData=false;
        toonDecember();
      });
    }
    stop=onSnapshot(leesRapporten(pad),{includeMetadataChanges:true},snap=>{
      if(snap.metadata.hasPendingWrites) return;
      rapporten=new Map(snap.docs.filter(d=>!verlopen(d.data())).map(d=>[d.id,d.data()]));
      overzicht();
      if($('werk').hidden || (!bezig && !vuil && !feedbackVuil && rapport(huidig()).versie!==versie)) toon();
      else if(!bezig && !vuil && rapport(huidig()).versie===versie) status(rapport(huidig()));
      if(!snap.metadata.fromCache) toonGekozen();
    },fout);
  } finally { $('keuze').inert=false; }
}

function positieVak(v) {
  return 'left:'+v.links/15+'%;top:'+v.boven/21.22+'%;width:'+v.breedte/15+'%;height:'+v.hoogte/21.22+'%';
}

function toonDecember() {
  if(periode!=='juni') return;
  const kind=huidig();
  const oud=decemberData && decemberData.get(kind.id);
  $('vorigeTitel').textContent='Decemberrapport van '+kind.naam+' · alleen lezen';
  $('vorigeTekst').textContent=decemberData===null?'Laden…':decemberData===false?'Decemberrapport laden mislukt.':
    !oud?'Geen decemberrapport beschikbaar.':'De babbelbox is leeg.';
  if(oud?.tekst) leesweergave($('vorigeTekst'),oud.tekst);
  $('vorigBlad').hidden=!oud;
  $('vorigeVakjes').replaceChildren();
  if(!oud) return;
  const vorig=sjabloon(klas,'kerst');
  $('vorigeTabel').src='kleuterrapporten/sjablonen/'+vorig.nummer+'.png';
  toonKruisjes($('vorigeVakjes'),vorig,oud.kruisjes);
}

function toonKruisjes(vakjes,vorig,keuzes) {
  vakjes.replaceChildren();
  for(const v of vorig.vakken) {
    if(keuzes[v.rij]!==v.kleur) continue;
    const kruis=document.createElement('span');
    kruis.style.cssText=positieVak(v);
    kruis.textContent='×';
    vakjes.append(kruis);
  }
}

function sluitJuni() {
  stopJuni?.();
  stopJuni=null;
  $('juniInhoud').hidden=true;
  $('juniTekst').replaceChildren();
  $('juniVakjes').replaceChildren();
}
$('juniSluit').onclick=()=>$('juniDialoog').close();
$('juniDialoog').onclose=sluitJuni;
$('juniOpen').onclick=()=>{
  const kind=huidig(),oud=kind.juni;
  if(!oud) return;
  sluitJuni();
  const modelOud=sjabloon(oud.klas,'juni');
  $('juniTitel').textContent=kind.naam+' · juni '+oud.jaar.slice(-4)+' · '+oud.klas+' · alleen lezen';
  $('juniMelding').textContent='Junirapport laden…';
  $('juniDialoog').showModal();
  $('juniDialoog').scrollTop=0;
  function toonJuni(data) {
    if(!data) {sluitJuni();$('juniMelding').textContent='Geen junirapport beschikbaar.';return;}
    $('juniMelding').textContent='';
    $('juniInhoud').hidden=false;
    $('juniTabel').src='kleuterrapporten/sjablonen/'+modelOud.nummer+'.png';
    $('juniNaam').textContent=kind.voor;
    $('juniNaam').style.fontSize=Math.min(3.2,32/kind.voor.length)+'cqw';
    leesweergave($('juniTekst'),data.tekst||'De babbelbox is leeg.');
    toonKruisjes($('juniVakjes'),modelOud,data.kruisjes);
  }
  if(oefenen) return toonJuni(test.vorig(oud));
  const ref=doc(db,'schoolbeheer',oud.jaar,'klassen',oud.klas,'junilezen',oud.id);
  stopJuni=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
    if(!snap.metadata.fromCache) toonJuni(snap.data());
  },()=>{
    sluitJuni();
    $('juniMelding').textContent='Er is geen goedgekeurd junirapport beschikbaar voor dit kind of de bewaartermijn is verstreken.';
  });
};

const magFeedback=()=>!simulatie&&['','klasleerkracht','directie'].includes(rol);
const leesRapporten=map=>magFeedback()?map:query(map,where('feedback','==',''));
const persoonlijk=new Map();
const opmerking=k=>oefenen?rapport(k).feedback:persoonlijk.get(k.id);
let stopKindFeedback;
let stopBericht, klasBericht, berichtGeladen=false, verzenden=false;
const kladjes=new Map();
const berichtSleutel=()=>[jaar,klas,periode].join('/');
function volgBericht(ref) {
  if(!magFeedback()) return;
  function ontvang(data) {
    berichtGeladen=true;
    klasBericht=data;
    toonFeedbackKader();
  }
  if(oefenen) return ontvang(test.bericht(jaar,klas,periode));
  stopKindFeedback=onSnapshot(collection(ref,'kindfeedback'),snap=>{
    persoonlijk.clear();
    for(const d of snap.docs) if(!verlopen(d.data())) persoonlijk.set(d.id,d.data().tekst);
    toonFeedbackKader();
  },fout);
  stopBericht=onSnapshot(ref,snap=>{
    if(!snap.metadata.hasPendingWrites) ontvang(snap.data());
  },e=>{
    console.warn('Klasfeedback niet geladen',e);
    meld('Klasfeedback niet beschikbaar. Vernieuw de pagina.');
  });
}
function toonFeedbackKader() {
  $('openFeedback').hidden=!controle;
  $('openFeedback').disabled=$('naarKlasfeedback').disabled=!berichtGeladen;
  if(!magFeedback()) {
    $('toonFeedback').hidden=true;
    return;
  }
  const tekst=klasBericht&&!verlopen(klasBericht)?klasBericht.tekst:'';
  const vermeld=kinderen.filter(k=>opmerking(k)||rapport(k).status==='aanpassen');
  const leeg=!tekst&&!vermeld.length;
  const aantal=vermeld.filter(k=>rapport(k).status==='aanpassen').length;
  $('toonFeedback').textContent='Feedback bekijken'+(aantal?' · '+aantal+' aan te passen':'');
  if(leeg) $('feedbackKader').close();
  $('toonFeedback').hidden=leeg;
  $('feedbackTitel').textContent='Feedback van de directie · '+klas+' · '+periodeNaam[periode]+' '+jaar;
  $('algemeneFeedback').textContent=tekst?'Voor de hele klas\n'+tekst:'';
  $('kindFeedback').replaceChildren(...vermeld.map(k=>{
    const d=rapport(k),rij=document.createElement('div'),knop=document.createElement('button');
    knop.textContent=k.naam+' · '+labels[d.status];
    knop.onclick=()=>{ $('feedbackKader').close(); wissel(kinderen.indexOf(k),null,true); };
    rij.append(knop,document.createTextNode(opmerking(k)||'Zie het klasbericht.'));
    return rij;
  }));
}
$('sluitFeedback').onclick=()=>$('feedbackKader').close();
$('toonFeedback').onclick=()=>{
  if(!magFeedback()) return;
  $('feedbackKader').showModal();
  $('feedbackKader').scrollTop=0;
};
let teBeoordelen=[],basisBericht=0;
function aangevinkt(){
  return Array.from($('klasSelectie').querySelectorAll('input:checked'),el=>el.value);
}
function bewaarKlad(){
  const tekst=$('klasTekst').value,aanpassen=aangevinkt();
  if(tekst===(klasBericht?.tekst||'')&&!aanpassen.length) kladjes.delete(berichtSleutel());
  else kladjes.set(berichtSleutel(),{tekst,aanpassen,versie:basisBericht});
  const n=aanpassen.length;
  $('rondAf').textContent='Afronden · '+(teBeoordelen.length-n)+' goedkeuren · '+n+' aanpassen';
}
$('klasTekst').oninput=bewaarKlad;
$('klasSelectie').onchange=bewaarKlad;
$('sluitKlas').onclick=()=>$('klasDialoog').close();
$('klasDialoog').oncancel=e=>{if(verzenden)e.preventDefault();};
$('openFeedback').onclick=$('naarKlasfeedback').onclick=()=>{
  if(!controle||!berichtGeladen) return;
  const klad=kladjes.get(berichtSleutel());
  basisBericht=klad?.versie??klasBericht?.versie??0;
  $('klasTitel').textContent=(oefenen?'Test · ':'')+'Klasfeedback · '+klas+' · '+periodeNaam[periode]+' '+jaar;
  $('klasResultaat').textContent='';
  $('klasTekst').value=klad?.tekst??(klasBericht&&!verlopen(klasBericht)?klasBericht.tekst:'');
  teBeoordelen=kinderen.filter(k=>rapport(k).status==='klaar').map(k=>[k.id,rapport(k),k.naam]);
  $('klasSelectie').replaceChildren(...teBeoordelen.map(([id,,naam])=>{
    const label=document.createElement('label'),vak=document.createElement('input');
    vak.type='checkbox';vak.value=id;vak.checked=!!klad?.aanpassen.includes(id);
    label.append(vak,' '+naam);
    return label;
  }));
  $('klasBesluit').hidden=!teBeoordelen.length;
  bewaarKlad();
  $('klasDialoog').showModal();
  $('klasDialoog').scrollTop=0;
};
async function verstuurKlas(afronden) {
  if(verzenden||!controle||!berichtGeladen) return;
  const tekst=$('klasTekst').value.trim(),aanpassen=aangevinkt();
  const bericht={tekst,aanpassen,versie:basisBericht+1};
  const resultaat=$('klasResultaat');
  function waarschuwing(t){resultaat.textContent=t;resultaat.scrollIntoView({block:'nearest'});}
  if(!tekst&&(!afronden||aanpassen.length||klasBericht?.tekst)) return waarschuwing('Schrijf eerst je klasfeedback. Laat een eerder bericht staan als je het wilt behouden.');
  if(!afronden&&aanpassen.length) return waarschuwing('Je hebt kinderen aangevinkt. Kies Afronden of verwijder de vinkjes om alleen feedback te sturen.');
  if(afronden&&feedbackVuil) return waarschuwing('Er staat nog een niet-verzonden opmerking bij dit kind. Verstuur die eerst of neem ze over in het klasbericht en maak het vak bij dit kind leeg.');
  const groep=afronden?teBeoordelen:[];
  const namen=groep.filter(([id])=>aanpassen.includes(id)).map(([, ,naam])=>naam);
  const vraag=afronden?[
    (oefenen?'Test · ':'')+klas+' · '+periodeNaam[periode],
    namen.length?'Aanpassing vragen bij '+namen.join(', ')+'.':'Geen aanpassingen gevraagd.',
    (groep.length-namen.length)+' rapport(en) goedkeuren. Doorgaan?'
  ].join('\n\n'):'Dit klasbericht versturen zonder de rapportstatussen te wijzigen?';
  if(!confirm(vraag)) return;
  verzenden=true;
  $('klasDialoog').inert=true;
  try {
    const updates=oefenen?test.beoordeel(jaar,klas,periode,bericht,groep)
      :await schrijfKlasfeedback(firestore,db,{jaar,klas,periode,uid:gebruiker.uid},bericht,groep);
    for(const [id,d] of updates) if(rapporten.get(id)?.versie<d.versie) rapporten.set(id,d);
    if((klasBericht?.versie||0)<bericht.versie) klasBericht=bericht;
    kladjes.delete(berichtSleutel());
    $('klasDialoog').close();
    overzicht();
    if(afronden) toon();
    if(oefenen) verversNazicht();
    $('opslag').textContent=afronden?'Nazicht van de klas afgerond.':'Klasfeedback verstuurd.';
  } catch(e) {waarschuwing('Niet verstuurd. '+e.message);}
  finally {verzenden=false;$('klasDialoog').inert=false;}
}
$('stuurBericht').onclick=()=>verstuurKlas(false);
$('rondAf').onclick=()=>verstuurKlas(true);

function overzicht() {
  toonFeedbackKader();
  $('kind').replaceChildren(...kinderen.map((k,i)=>new Option(k.naam+' · '+labels[rapport(k).status],i,false,i===index)));
  const aantal=s=>kinderen.filter(k=>rapport(k).status===s).length;
  $('teller').textContent=aantal('klaar')+' na te lezen · '+aantal('aanpassen')+' aan te passen · '+aantal('nagelezen')+'/'+kinderen.length+' nagelezen';
  leesNavigatie();
}

function groei() {
  const n=$('roepnaam');
  n.style.fontSize='3.25cqw';
  if(n.scrollWidth>n.clientWidth) n.style.fontSize=(3.2*n.clientWidth/n.scrollWidth)+'cqw';
}
new ResizeObserver(groei).observe($('tabel'));

function toon() {
  const k=huidig(),d=rapport(k);
  meld('');
  vuil=feedbackVuil=false;
  versie=d.versie;
  kruisjes=Array.from({length:model.aantal},(_,i)=>d.kruisjes[i]||'');
  $('werk').hidden=false;
  $('positie').textContent=(oefenen?'Test · ':'')+(index+1)+' van '+kinderen.length;
  $('vorige').disabled=index===0;
  $('volgende').disabled=index===kinderen.length-1;
  $('kind').value=index;
  $('naam').textContent=k.naam;
  $('juniOpen').hidden=breed||!k.juni;
  $('roepnaam').textContent=k.voor;
  toonDecember();
  editor.laad(d.tekst,schrijf);
  $('kindLabel').textContent='Feedback over '+k.naam;
  toonFeedbackKader();
  $('feedback').value='';
  $('review').hidden=!controle || d.status!=='klaar';
  $('invoer').hidden=!schrijf;
  $('info').textContent=schrijf?'Klik één vakje per rij aan. Klik opnieuw om het kruisje weg te halen. Wijzigingen worden automatisch bewaard als concept.':'';
  $('opslag').textContent='';
  $('herlaad').hidden=true;
  $('cellen').replaceChildren(...model.vakken.map(v=>{
    const b=document.createElement('button');
    b.style.cssText=positieVak(v);
    b.setAttribute('aria-label','Rij '+(v.rij+1)+' '+v.kleur);
    b.disabled=!schrijf;
    b.onclick=()=>{
      kruisjes[v.rij]=kruisjes[v.rij]===v.kleur?'':v.kleur;
      gewijzigd();
    };
    return b;
  }));
  status(d);
  groei();
}
function status(d) {
  const datum=d.tijd?.toDate?.().toLocaleDateString('nl-BE');
  const vervalt=d.tijd?.toDate?.();
  if(vervalt) vervalt.setUTCFullYear(vervalt.getUTCFullYear()+1);
  $('termijn').textContent=oefenen?'Oefenrapporten worden alleen in deze browser bewaard.':vervalt
    ? 'Download de pdf vóór '+vervalt.toLocaleDateString('nl-BE',{timeZone:'Europe/Brussels'})+'. Daarna wordt dit rapport automatisch verwijderd.'
    : 'Elk rapport blijft één jaar na de laatste opslag beschikbaar. Download de pdf om het langer te bewaren.';
  $('status').textContent=labels[d.status]+(datum?' · '+datum:'');
  $('klaar').disabled=d.status==='klaar';
  $('bewaar').disabled=!vuil;
  Array.from($('cellen').children).forEach((b,i)=>{
    const v=model.vakken[i],aan=kruisjes[v.rij]===v.kleur;
    b.textContent=aan?'×':'';
    b.setAttribute('aria-pressed',aan);
  });
}
function gewijzigd() {
  vuil=true;
  status({status:'concept'});
  $('opslag').textContent='Nog niet opgeslagen';
  clearTimeout(timer);
  timer=setTimeout(()=>bewaar(),900);
}
$('feedback').oninput=()=>feedbackVuil=!!$('feedback').value;
window.onbeforeunload=e=>{if(vuil||feedbackVuil||bezig||verzenden||kladjes.size){e.preventDefault();e.returnValue='';}};

async function bewaar(doel='concept') {
  clearTimeout(timer);
  if(bezig && !await bezig) return false;
  if(doel==='concept'&&!vuil) return true;
  if(simulatie&&controle) return false;
  const kind=huidig(),basis=versie;
  const review=['aanpassen','nagelezen'].includes(doel);
  const tekst=review?rapport(kind).tekst:editor.waarde(),keuzes=[...kruisjes],feedback=$('feedback').value.trim();
  if(tekst.length>15000){$('opslag').textContent='De tekst met opmaak is te lang. Kort de tekst in of wis een deel van de opmaak.';return false;}
  if(doel==='aanpassen'&&!feedback){$('opslag').textContent='Vul eerst je feedback in.';return false;}
  $('opslag').textContent='Opslaan…';
  const opslaan=oefenen?test.bewaar(jaar,klas,periode,kind.id,basis,{
    tekst,kruisjes:keuzes,status:doel,feedback:review&&feedback?feedback:undefined
  }):runTransaction(db,async tx=>{
    const ref=doc(pad,kind.id);
    const oud=(await tx.get(ref)).data();
    if((oud?.versie||0)!==basis) throw Error('Een collega heeft dit rapport gewijzigd. Kopieer je eigen tekst en laad de laatste versie.');
    const data={versie:basis+1,status:doel,tekst,kruisjes:keuzes,feedback:'',tijd:serverTimestamp(),uid:gebruiker.uid};
    if(oud?.feedback) throw Error('Vernieuw de pagina voordat je dit rapport wijzigt.');
    tx.set(ref,data);
    if(review&&feedback) tx.set(doc(pad.parent,'kindfeedback',kind.id),{tekst:feedback,tijd:serverTimestamp()});
    if(doel==='nagelezen' && periode==='juni' && ['K1','K2'].includes(klas)) {
      tx.set(doc(db,'schoolbeheer',jaar,'klassen',klas,'junilezen',kind.id),{tekst,kruisjes:keuzes});
    }
    return data;
  });
  bezig=opslaan.then(data=>{
    versie=data.versie;
    if(rapport(kind).versie<versie) rapporten.set(kind.id,data);
    vuil=tekst!==editor.waarde()||keuzes.some((v,i)=>kruisjes[i]!==v);
    overzicht();
    if(review || doel==='klaar') toon();
    else if(!vuil) status(rapport(kind));
    if(oefenen) verversNazicht();
    $('opslag').textContent=vuil?'Nog niet opgeslagen':oefenen?'Opgeslagen in het testklasje':'Opgeslagen';
    return true;
  }).catch(e=>{
    $('opslag').textContent='Niet opgeslagen. '+e.message;
    $('herlaad').hidden=false;
    return false;
  }).finally(()=>bezig=null);
  return bezig;
}
$('herlaad').onclick=()=>{
  if(confirm('Lokale wijzigingen laten vallen en de opgeslagen versie tonen?')) {clearTimeout(timer);if(oefenen) laad(false);else toon();}
};
$('bewaar').onclick=()=>bewaar();
$('klasKlaar').onclick=()=>actie(async()=>{
  if(!schrijf||!await bewaar()) return;
  const concepten=kinderen.filter(k=>rapport(k).status==='concept');
  if(!concepten.length) {
    $('opslag').textContent='Er zijn geen concepten om in te dienen.';
    return;
  }
  const onvolledig=concepten.filter(k=>{
    const d=rapport(k);
    return !d.tekst.trim()||d.kruisjes.length!==model.aantal||d.kruisjes.includes('');
  });
  const vraag=[
    (oefenen?'Test · ':'')+klas+' · '+periodeNaam[periode]+' '+jaar,
    concepten.length+' van de '+kinderen.length+' rapporten indienen bij de directie?',
    'Alleen concepten worden ingediend. Alle andere rapporten blijven ongewijzigd.',
    onvolledig.length?'Let op, er ontbreken kruisjes of tekst bij '+onvolledig.map(k=>k.naam).join(', ')+'. Toch indienen?':''
  ].filter(Boolean).join('\n\n');
  if(!confirm(vraag)) return;
  const gekozen=concepten.map(k=>[k.id,rapport(k)]);
  $('opslag').textContent='Rapporten indienen…';
  try {
    if(oefenen) {
      test.dienKlasIn(jaar,klas,periode,gekozen);
      rapporten=test.rapporten(jaar,klas,periode);
      verversNazicht();
    } else {
      await runTransaction(db,async tx=>{
        const klasDoc=await tx.get(doc(db,'schoolbeheer',jaar,'klassen',klas));
        const actief=new Set((klasDoc.data()?.leerlingen||[]).filter(s=>leerlingActief(s,jaar)).map(s=>leerling(s).id));
        const docs=await Promise.all(gekozen.map(([id])=>tx.get(doc(pad,id))));
        for(const [i,snap] of docs.entries()) {
          const [id,basis]=gekozen[i],d=snap.data();
          if(!actief.has(id)||d?.status!=='concept'||d.versie!==basis.versie||verlopen(d)) {
            throw Error('De klaslijst of een rapport is gewijzigd. Vernieuw de pagina en controleer de rapporten.');
          }
          tx.update(snap.ref,{status:'klaar',versie:d.versie+1,tijd:serverTimestamp(),uid:gebruiker.uid});
        }
      });
      for(const [id,d] of gekozen) {
        if(rapporten.get(id)?.versie===d.versie) rapporten.set(id,{...d,status:'klaar',versie:d.versie+1,tijd:null});
      }
    }
    overzicht();
    toon();
    $('opslag').textContent=gekozen.length+(gekozen.length===1?' rapport ingediend':' rapporten ingediend')+(oefenen?' in het testklasje.':'.');
  } catch(e) { $('opslag').textContent='Niets ingediend. '+e.message; }
});
async function actie(fn) {
  const main=document.querySelector('main');
  if(main.inert) return;
  main.inert=true;
  try { await fn(); } catch(e) { fout(e); } finally {main.inert=false;}
}
for(const [id,doel] of Object.entries({klaar:'klaar',goed:'nagelezen',terug:'aanpassen'})) {
  $(id).onclick=()=>actie(async()=>{
    if(doel==='klaar' && kruisjes.includes('') && !confirm('Er zijn nog lege rijen. Toch doorsturen naar de directie?')) return;
    await bewaar(doel);
  });
}
function wissel(i,veld,vanFeedback=false) {
  const waarde=veld && $(veld).value;
  if(veld) $(veld).value=({jaar,klas,periode})[veld];
  $('kind').value=index;
  actie(async()=>{
    if(feedbackVuil && !confirm('Niet verzonden feedback laten vallen?')) return;
    if(!await bewaar()) return;
    if(veld) { $(veld).value=waarde; await laad(veld==='jaar'); }
    else { index=i; toon(); if(leesRonde) beginLezen(); else if(vanFeedback) $('werk').scrollIntoView(); }
  });
}
for(const veld of ['jaar','klas','periode']) $(veld).onchange=()=>wissel(0,veld);
$('kind').onchange=()=>wissel(Number($('kind').value));
$('vorige').onclick=()=>wissel(index-1);
$('volgende').onclick=()=>wissel(index+1);
$('selectie').onchange=()=>$('extra').parentElement.hidden=['kaft','eenKaft'].includes($('selectie').value);

async function uitvoer(modus) {
  if(!await bewaar()) return;
  const selectie=$('selectie').value;
  const enkel=['een','eenKaft'].includes(selectie),kaft=['kaft','eenKaft'].includes(selectie);
  const groep=enkel?[huidig()]:kinderen.filter(k=>kaft||rapport(k).status==='nagelezen');
  if(!groep.length) return meld('Er zijn nog geen nagelezen rapporten.');
  const concept=selectie==='een' && rapport(huidig()).status!=='nagelezen';
  if(concept && modus!=='voorbeeld' && !confirm('De directie heeft deze versie nog niet goedgekeurd. Toch een proefversie maken?')) return;
  meld('PDF maken…');
  const bestand=await maakPdf(model,jaar,groep.map(k=>({...k,...rapport(k)})),$('extra').checked,kaft,oefenen);
  const url=URL.createObjectURL(bestand);
  const link=document.createElement('a');
  link.href=url;
  link.download=(oefenen?'TEST-':'')+[klas,jaar,kaft?'voorblad':periode,enkel?huidig().naam:selectie].join('-')+'.pdf';
  meld('');
  if(modus==='voorbeeld') {
    $('proefTitel').textContent=(concept?'Proefversie · ':'')+$('selectie').selectedOptions[0].text+' · '+(enkel?huidig().naam:klas);
    $('download').href=url;
    $('download').download=link.download;
    $('proefPdf').src=url;
    $('proef').showModal();
    $('proef').onclose=()=>{
      $('proefPdf').removeAttribute('src');
      $('download').removeAttribute('href');
      URL.revokeObjectURL(url);
    };
    return;
  }
  if(modus==='print') {
    document.getElementById('afdrukblad')?.remove();
    const frame=document.createElement('iframe');
    frame.id='afdrukblad';
    frame.style.cssText='position:fixed;left:-200vw;top:0;width:100vw;height:100vh;border:0';
    frame.title='Afdrukvoorbeeld';
    frame.onload=()=>frame.contentWindow.print();
    frame.src=url;
    document.body.append(frame);
    meld('Geen afdrukvenster? ');
    link.textContent='Download de pdf en druk die af.';
    $('melding').append(link);
    setTimeout(()=>{frame.remove();if(link.isConnected) meld('');},120000);
  } else link.click();
  setTimeout(()=>URL.revokeObjectURL(url),120000);
}
for(const id of ['voorbeeld','pdf','print']) $(id).onclick=()=>actie(()=>uitvoer(id));
$('sluit').onclick=()=>$('proef').close();
$('proefPrint').onclick=()=>$('proefPdf').contentWindow.print();
