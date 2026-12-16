import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,collection,doc,getDoc,getDocs,query,where,onSnapshot,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {leerlingActief} from './klaswissel-model.mjs';
import {leerling,sjabloon,kleuterKlassen,magKleuterrapporten,verlopen} from './kleuterrapporten/rapport.mjs';
import {maakPdf} from './kleuterrapporten/pdf.mjs';

const app=initializeApp({apiKey:'AIzaSyA7KxXMvZ4dzBQDut3CMyWUblLte2tFzoQ',authDomain:'huiswerkapp-a311e.firebaseapp.com',projectId:'huiswerkapp-a311e'});
const db=getFirestore(app);
const $=id=>document.getElementById(id);
const labels={leeg:'Nog niet gestart',concept:'Concept',klaar:'Bij de directie',aanpassen:'Aanpassen',nagelezen:'Nagelezen · klaar voor afdruk'};
const nu=new Date(), start=nu.getFullYear()-(nu.getMonth()<7?1:0);
for(let j=start+1;j>=start-3;j--) $('jaar').add(new Option(j+'–'+(j+1),j+'-'+(j+1),false,j===start));
$('periode').value=nu.getMonth()<7?'juni':'kerst';

let gebruiker,rol,breed,schrijf,controle,jaar,klas,periode,model,pad,stop;
let stopDecember,decemberData;
let kinderen=[],rapporten=new Map(),index=0,versie=0,kruisjes=[],vuil=false,feedbackVuil=false,timer,bezig;
const huidig=()=>kinderen[index];
const rapport=kind=>rapporten.get(kind.id) || {versie:0,status:'leeg',tekst:'',feedback:'',kruisjes:[]};
const meld=t=>$('melding').textContent=t;
function fout(e) {
  console.error(e);
  meld(e.code==='permission-denied'?'Geen toegang. Controleer de klaskoppeling en de Firebase-regels voor kleuterrapporten.':e.message);
}

onAuthStateChanged(getAuth(app),async user=>{
  if(gebruiker) { location.reload(); return; }
  if(!user) { location.replace('index.html'); return; }
  gebruiker=user;
  try {
    const profiel=(await getDoc(doc(db,'schoolrollen',user.uid))).data();
    const echt=profiel?.rol || '';
    rol=echt==='beheerder'?localStorage.getItem('lindeSimuleerRol_'+user.uid)||echt:echt;
    breed=['beheerder','directie','zorgleerkracht','zorgcoordinator'].includes(rol);
    schrijf=['','klasleerkracht','zorgleerkracht','beheerder'].includes(rol);
    controle=['directie','beheerder'].includes(rol);
    if(!magKleuterrapporten(rol,profiel?.kleuterrapporten,true)) throw Error('Geen toegang tot kleuterrapporten.');
    $('rol').textContent=rol==='zorgcoordinator'?'Zorgcoördinator · alleen lezen':rol||'Klasleerkracht';
    $('keuze').hidden=false;
    await laad(true);
  } catch(e) { fout(e); }
});

async function laad(ookKlassen) {
  stop?.();
  stopDecember?.();
  decemberData=null;
  $('december').hidden=true;
  $('werk').hidden=true;
  $('keuze').inert=true;
  meld('Klaslijst laden…');
  try {
    jaar=$('jaar').value;
    periode=$('periode').value;
    if(ookKlassen) {
      let ids=['K1','K2','K3'];
      if(breed) {
        const snap=await getDocs(collection(db,'schoolbeheer',jaar,'klassen'));
        ids.push(...snap.docs.map(d=>d.id));
      } else {
        const koppelingen=collection(db,'klasleerkrachten');
        const resultaten=await Promise.allSettled([
          getDocs(query(koppelingen,where('leerkracht_uids','array-contains',gebruiker.uid))),
          getDocs(query(koppelingen,where('leerkracht_emails','array-contains',gebruiker.email.toLowerCase())))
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
    const lijst=(await getDoc(ref)).data()?.leerlingen || [];
    kinderen=lijst.filter(s=>leerlingActief(s,jaar)).map(leerling).filter(k=>k.naam).sort((a,b)=>a.naam.localeCompare(b.naam,'nl'));
    if(!kinderen.length) return meld('Geen actieve kinderen in deze klas.');
    if(new Set(kinderen.map(k=>k.id)).size!==kinderen.length) throw Error('Dubbele leerlingcode. Controleer de klaslijst.');
    pad=collection(ref,'kleuterrapporten',periode,'kinderen');
    $('tabel').src='kleuterrapporten/sjablonen/'+model.nummer+'.png';
    $('kop').src='kleuterrapporten/sjablonen/'+model.groep+'.png';
    rapporten=new Map();
    index=0;
    $('teller').textContent='';
    meld('Rapporten laden…');
    if(periode==='juni') {
      $('december').hidden=false;
      stopDecember=onSnapshot(collection(ref,'kleuterrapporten','kerst','kinderen'),snap=>{
        decemberData=new Map(snap.docs.filter(d=>!verlopen(d.data())).map(d=>[d.id,d.data()]));
        toonDecember();
      },()=>{
        decemberData=false;
        toonDecember();
      });
    }
    stop=onSnapshot(pad,snap=>{
      if(snap.metadata.hasPendingWrites) return;
      rapporten=new Map(snap.docs.filter(d=>!verlopen(d.data())).map(d=>[d.id,d.data()]));
      overzicht();
      if($('werk').hidden || (!bezig && !vuil && !feedbackVuil && rapport(huidig()).versie!==versie)) toon();
      else if(!bezig && !vuil && rapport(huidig()).versie===versie) status(rapport(huidig()));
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
    !oud?'Geen decemberrapport beschikbaar.':oud.tekst||'De babbelbox is leeg.';
  $('vorigBlad').hidden=!oud;
  $('vorigeVakjes').replaceChildren();
  if(!oud) return;
  const vorig=sjabloon(klas,'kerst');
  $('vorigeTabel').src='kleuterrapporten/sjablonen/'+vorig.nummer+'.png';
  for(const v of vorig.vakken) {
    if(oud.kruisjes[v.rij]!==v.kleur) continue;
    const kruis=document.createElement('span');
    kruis.style.cssText=positieVak(v);
    kruis.textContent='×';
    $('vorigeVakjes').append(kruis);
  }
}

function overzicht() {
  $('kind').replaceChildren(...kinderen.map((k,i)=>new Option(k.naam+' · '+labels[rapport(k).status],i,false,i===index)));
  const aantal=s=>kinderen.filter(k=>rapport(k).status===s).length;
  $('teller').textContent=aantal('klaar')+' na te lezen · '+aantal('aanpassen')+' aan te passen · '+aantal('nagelezen')+'/'+kinderen.length+' nagelezen';
}

function groei() {
  const t=$('tekst');
  t.style.height='auto';
  t.style.height=t.scrollHeight+'px';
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
  $('positie').textContent=(index+1)+' van '+kinderen.length;
  $('vorige').disabled=index===0;
  $('volgende').disabled=index===kinderen.length-1;
  $('kind').value=index;
  $('naam').textContent=k.naam;
  $('roepnaam').textContent=k.voor;
  toonDecember();
  $('tekst').value=d.tekst;
  $('tekst').readOnly=!schrijf;
  $('reactie').textContent=d.feedback?'Feedback directie\n'+d.feedback:'';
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
  $('termijn').textContent=vervalt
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
$('tekst').oninput=()=>{groei();gewijzigd();};
$('feedback').oninput=()=>feedbackVuil=!!$('feedback').value;
window.onbeforeunload=e=>{if(vuil||feedbackVuil||bezig){e.preventDefault();e.returnValue='';}};

async function bewaar(doel='concept') {
  clearTimeout(timer);
  if(bezig && !await bezig) return false;
  if(doel==='concept'&&!vuil) return true;
  const kind=huidig(),ref=doc(pad,kind.id),basis=versie;
  const review=['aanpassen','nagelezen'].includes(doel);
  const tekst=$('tekst').value,keuzes=[...kruisjes],feedback=$('feedback').value.trim();
  if(doel==='aanpassen'&&!feedback){$('opslag').textContent='Vul eerst je feedback in.';return false;}
  $('opslag').textContent='Opslaan…';
  bezig=runTransaction(db,async tx=>{
    const oud=(await tx.get(ref)).data();
    if((oud?.versie||0)!==basis) throw Error('Een collega heeft dit rapport gewijzigd. Kopieer je eigen tekst en laad de laatste versie.');
    const data={versie:basis+1,status:doel,tekst,kruisjes:keuzes,feedback:review?feedback:oud?.feedback||'',tijd:serverTimestamp(),uid:gebruiker.uid};
    tx.set(ref,data);
    return data;
  }).then(data=>{
    versie=data.versie;
    if(rapport(kind).versie<versie) rapporten.set(kind.id,data);
    vuil=tekst!==$('tekst').value||keuzes.some((v,i)=>kruisjes[i]!==v);
    overzicht();
    if(review || doel==='klaar') toon();
    else if(!vuil) status(rapport(kind));
    $('opslag').textContent=vuil?'Nog niet opgeslagen':'Opgeslagen';
    return true;
  }).catch(e=>{
    $('opslag').textContent='Niet opgeslagen. '+e.message;
    $('herlaad').hidden=false;
    return false;
  }).finally(()=>bezig=null);
  return bezig;
}
$('herlaad').onclick=()=>{
  if(confirm('Lokale wijzigingen laten vallen en de opgeslagen versie tonen?')) {clearTimeout(timer);toon();}
};
$('bewaar').onclick=()=>bewaar();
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
function wissel(i,veld) {
  const waarde=veld && $(veld).value;
  if(veld) $(veld).value=({jaar,klas,periode})[veld];
  $('kind').value=index;
  actie(async()=>{
    if(feedbackVuil && !confirm('Niet verzonden feedback laten vallen?')) return;
    if(!await bewaar()) return;
    if(veld) { $(veld).value=waarde; await laad(veld==='jaar'); }
    else { index=i; toon(); }
  });
}
for(const veld of ['jaar','klas','periode']) $(veld).onchange=()=>wissel(0,veld);
$('kind').onchange=()=>wissel(Number($('kind').value));
$('vorige').onclick=()=>wissel(index-1);
$('volgende').onclick=()=>wissel(index+1);
$('selectie').onchange=()=>$('extra').disabled=$('selectie').value==='kaft';

async function uitvoer(print) {
  if(!await bewaar()) return;
  const selectie=$('selectie').value;
  const groep=selectie==='een'?[huidig()]:kinderen.filter(k=>selectie==='kaft'||rapport(k).status==='nagelezen');
  if(!groep.length) return meld('Er zijn nog geen nagelezen rapporten.');
  if(selectie==='een' && rapport(huidig()).status!=='nagelezen' && !confirm('De directie heeft deze versie nog niet goedgekeurd. Toch een proefversie maken?')) return;
  meld('PDF maken…');
  const bestand=await maakPdf(model,jaar,groep.map(k=>({...k,...rapport(k)})),$('extra').checked,selectie==='kaft');
  const url=URL.createObjectURL(bestand);
  const link=document.createElement('a');
  link.href=url;
  link.download=[klas,jaar,periode,selectie==='een'?huidig().naam:selectie].join('-')+'.pdf';
  meld('');
  if(print) {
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
$('pdf').onclick=()=>actie(()=>uitvoer(false));
$('print').onclick=()=>actie(()=>uitvoer(true));
