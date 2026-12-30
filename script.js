import { magPuntenboek } from './puntenboek-toegang.mjs';
import { periodeStart, periodeDagen, periodeEind, periodes, periodeRecord, magBevestigen } from "./refter-periodes.js?v=20261130-1";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signOut, updatePassword, updateEmail, reauthenticateWithCredential, EmailAuthProvider } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, collection, query, where, getDocs, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { kleuterKlassen, magKleuterrapporten } from './kleuterrapporten/rapport.mjs';
import * as rapportFirestore from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { volgNazicht, testOverzicht, telWachtend, melding as nazichtMelding } from './kleuterrapporten/nazicht.mjs?v=10';
import { oefenklas } from './kleuterrapporten/testklas.mjs';
import { deadlineVoorbij } from './nieuwjaarsbrieven-model.mjs';

import {firebaseConfig} from './config.js';
import {afmeldenGratis,gratisActief,oefening as lokaleBrug} from './zisa-koppeling.mjs?v=gsm7a';
const app = initializeApp(firebaseConfig);
import { initAccountbeheer } from './accountbeheer-info.js?v=20260904-1';
import { initKlassenBackup } from './klassen-backup.js?v=20260904-1';
import {verbindTegel,bewaakDag} from './zisa-dag.mjs';
import {verbindVerkoop} from './verkoop-tab.mjs';
const auth = getAuth(app);
const db = getFirestore(app);
export { db };

function toonPortaalLaden(isLaden, fout=false) {
  const keuzes = document.querySelector('#ingelogd-kaart .portaal-keuzes');
  const melding = document.getElementById('portaalLaadmelding');
  if (keuzes) keuzes.style.display = isLaden ? 'none' : '';
  if (melding) {
    melding.style.display = isLaden || fout ? '' : 'none';
    if (fout) melding.innerHTML = '<strong style="display:block;color:#8a3b35;font-size:18px;margin-bottom:6px">De persoonlijke tools konden niet volledig worden geladen.</strong>Vernieuw de pagina. Blijft dit terugkomen, controleer dan de internetverbinding en klasmailkoppeling.';
  }
}

onAuthStateChanged(auth, async (user) => {
  document.getElementById('schoolBeheerKnop')?.remove();
  document.getElementById('beheerControle')?.close();
  if (!user) {
    sessionStorage.removeItem('lindeKlasKeuze');
    const boek = document.getElementById('puntenboekKeuzeKnop');
    if (boek) boek.style.display = 'none';
    if (document.getElementById('auth')) location.replace('aanmelden.html'+location.search);
    const authBox = document.getElementById('auth');
    if (authBox) authBox.style.display = '';
    return;
  }

  const isIndex =
    location.pathname.endsWith('index.html') ||
    location.pathname === '/' ||
    location.pathname.endsWith('/opvolging_huistaken/');

  if (isIndex) {
    try {
      const t = (await user.getIdTokenResult()).claims;
      const {schoolcode,bewaakHerstel,proefAccount}=await import('./schoolcode.mjs?v=gsm7a');
      if (!schoolcode(t)) throw Error();
      const proef=proefAccount(t)?await import('./toestelproef.mjs'):null;
      if(proef&&!await proef.controleerProef(auth,db,user,t))throw Error();
      bewaakHerstel(t);
      const p = (await import('./bewaking.mjs')).portaal((await getDoc(doc(db,'schooltoegang', user.email.toLowerCase()))).data(),user);
      if (!p?.actief || p.uid !== user.uid || (p.tot && p.tot.toMillis() <= Date.now())) throw Error();
      window.vervangKlas = p.bron ? p.klas : '';
      if ((await getDoc(doc(db,'schoolrollen',user.uid))).data()?.rol!==p.rol) throw Error();
      proef?.bewaakProef(auth,db,user,t);
      if (['beheerder','secretariaat','zorgcoordinator','directie'].includes(p.rol)) {
        const a=document.createElement('a');
        a.href='beheer.html'; a.textContent='Beheer'; a.className='knop-banner'; a.id='schoolBeheerKnop';
        const keuze=p.rol==='beheerder'&&new URLSearchParams(location.search).get('beheerder')!=='1'
          ? sessionStorage.getItem('lindeGekozenRol_'+user.uid) : null;
        const voorbeeld=['secretariaat','directie','zorgcoordinator'].includes(keuze);
        if(voorbeeld){
          a.href+='?voorbeeld='+keuze;
          a.title='Beheer bekijken zonder iets te wijzigen';
        }
        if(p.rol==='beheerder'&&!voorbeeld){
          if(keuze==='beheerder'||new URLSearchParams(location.search).get('beheerder')==='1') document.querySelector('.banner-account-tekst')?.after(a);
        } else {
          a.className='portaal-pdfknop';
          a.style.cssText='display:inline-flex;background:#006961;color:white;padding:10px 24px;border-radius:10px;margin-bottom:12px;font-weight:bold;text-decoration:none';
          document.querySelector('#portaalLaadmelding')?.before(a);
        }
      }
    } catch { location.replace('aanmelden.html'); return; }
    const naLogin = new URLSearchParams(location.search).get('naLogin');
    if (naLogin === 'huiswerkklas' || naLogin === 'huiswerkklas-gsm') {
      location.href = naLogin === 'huiswerkklas-gsm'
        ? 'huiswerkklas.html?modus=gsm'
        : 'huiswerkklas.html?v=20260910-alleen-naar-huis-pdf-1';
      return;
    }
    const kaart = document.getElementById('ingelogd-kaart');
    const emailSpan = document.getElementById('ingelogd-email');
    const puntenboekKnop = document.getElementById('puntenboekKeuzeKnop');
    if (puntenboekKnop) {
      puntenboekKnop.style.display = magPuntenboek(user) ? '' : 'none';
    }
    if (kaart) {
      if (emailSpan) emailSpan.textContent = user.email || '';
      toonPortaalLaden(true);
      const publiekeAgendaLinks = document.getElementById('publiekeAgendaLinks');
      if (publiekeAgendaLinks) publiekeAgendaLinks.style.display = 'none';
      kaart.style.display = '';
      document.body.classList.add('start-ingelogd');
      const authBox = document.getElementById('auth');
      if (authBox) authBox.style.display = 'none';
      toonSchooloverzichtKnopAlsNodig(user);
    } else {
      const authBox = document.getElementById('auth');
      if (authBox && !document.getElementById('naarDashboardLink')) {
        const p = document.createElement('p');
        p.id = 'naarDashboardLink';
        p.style.marginTop = '8px';
        p.innerHTML = 'U bent ingelogd. <a href="dashboard.html">Ga naar de huiswerkapp</a>.';
        authBox.insertAdjacentElement('afterend', p);
      }
    }
  }
});

// Past knoppen toe op basis van rol-data (gebruikt door cache én verse data)
function magKlasafsprakenTesten(user) {
  if(window.vervangKlas) return true;
  return String(user?.email || '').toLowerCase() === 'isabel.rockele@bsdelinde.net';
}

function huidigSchooljaarVoorMeldingen() {
  const now = new Date();
  const start = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${start + 1}`;
}

let meldingenControleTimer = null;
function zetAppMeldingenBadge(aantal = 0) {
  try {
    if (aantal > 0 && navigator.setAppBadge) navigator.setAppBadge(aantal).catch(() => {});
    else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
  } catch (_) {}
}
function meldingIsAfgehandeldVoor(m, user, zorgRol) {
  const status = zorgRol
    ? (m.careAcks?.[user.uid]?.status || '')
    : (m.done || m.ackStatus === 'done' ? 'done' : m.ackStatus === 'read' ? 'read' : '');
  return m.responseType === 'read' ? ['read', 'done'].includes(status) : status === 'done';
}

function toonRefterHerinneringOpStart(rol, klasDocs) {
  document.getElementById('portaalRefterHerinnering')?.remove();
  if (rol !== 'klasleerkracht') return;
  const nu=new Date(),vandaag=`${nu.getFullYear()}-${String(nu.getMonth()+1).padStart(2,'0')}-${String(nu.getDate()).padStart(2,'0')}`;
  const jaar=huidigSchooljaarVoorMeldingen(),van=jaar.slice(0,4)+'-09-01',tot=jaar.slice(5)+'-06-30';
  if(vandaag<van||vandaag>tot)return;
  const open=[];
  klasDocs.filter(x=>x.snap?.exists()).forEach(x=>{
    const bron=x.snap.data(),vrij=d=>[0,3,6].includes(new Date(d+'T12:00:00').getDay())||(bron.vrijeDagen||[]).some(v=>d>=v.start&&d<=v.end)||(bron.refterVrijeDagen||[]).some(v=>{const start=v.date||v.datum||v.start;return d>=start&&d<=(v.end||start);});
    const week=periodes(van,tot).find(w=>{
      if(w>vandaag||!magBevestigen(w,vandaag,vrij))return false;
      if(periodeRecord(bron.refterBevestigingen,w))return false;
      if(bron.processed?.refterWeken)return !periodeRecord(bron.processed.refterWeken,w);
      const laatste=periodeDagen(w).filter(d=>!vrij(d)).at(-1);
      return !bron.processed?.refter||bron.processed.refter<laatste;
    });
    if(week)open.push(week);
  });
  if(!open.length)return;
  const weekSleutel=open.sort()[0];
  const format=d=>new Date(d+'T12:00:00').toLocaleDateString('nl-BE',{day:'numeric',month:'long'});
  const blok = document.createElement('a');
  blok.id = 'portaalRefterHerinnering';
  blok.className = 'portaal-refter-herinnering';
  blok.href = 'schoolbeheer.html?v=20260910-compacte-klaslijst-1&open=refter';
  blok.target = '_self';
  blok.rel = 'noopener';
  blok.innerHTML = `<span><strong>⚠ Refterlijst nakijken en bevestigen</strong>Controleer ${format(weekSleutel)} tot en met ${format(periodeEind(weekSleutel))}. Ook een kort maanddeel moet apart bevestigd worden, ook wanneer niemand afwezig was.</span><span class="refter-herinnering-knop">Nu nakijken</span>`;
  document.getElementById('administratiePortaalGrid')?.insertAdjacentElement('beforebegin', blok);
}

async function toonOpvallendeStartmeldingen(user, rol, koppelingSnaps = [], planHerhaling = true) {
  if (planHerhaling) {
    clearInterval(meldingenControleTimer);
    meldingenControleTimer = setInterval(
      () => toonOpvallendeStartmeldingen(user, rol, koppelingSnaps, false).catch(console.warn),
      5 * 60 * 1000
    );
  }
  const bestaand = document.getElementById('portaalActieveMeldingen');
  if (bestaand) bestaand.remove();
  document.getElementById('portaalRefterHerinnering')?.remove();
  if (!user || rol === 'secretariaat') {
    zetAppMeldingenBadge(0);
    return;
  }
  const zorgRol = ['beheerder', 'zorgcoordinator', 'zorgleerkracht'].includes(rol);
  const schooljaar = huidigSchooljaarVoorMeldingen();
  const gekoppeld = new Set();
  koppelingSnaps.forEach(snap => snap?.docs?.forEach(d => {
    const x = d.data() || {};
    if (x.schooljaar === schooljaar && x.klas) gekoppeld.add(String(x.klas).toUpperCase());
    else if (d.id.startsWith(schooljaar + '_')) gekoppeld.add(d.id.slice(schooljaar.length + 1).toUpperCase());
  }));
  const klassen = zorgRol ? ['K1','K2','K3','1A','2A','3A','4A','5A','6A'] : [...gekoppeld];
  if (!klassen.length) {
    zetAppMeldingenBadge(0);
    return;
  }
  const vandaag = new Date().toISOString().slice(0,10);
  const docs = await Promise.all(klassen.map(async klas => ({klas,snap:await getDoc(doc(db,'schoolbeheer',schooljaar,'klassen',klas))})));
  toonRefterHerinneringOpStart(rol, docs);
  const kandidaten = [];
  docs.forEach(({klas,snap}) => {
    if (!snap.exists()) return;
    (snap.data().messages || []).forEach(m => {
      if (m.archived || (m.visibleUntil && m.visibleUntil < vandaag)) return;
      const oud = !Array.isArray(m.targetClasses) && typeof m.targetCare === 'undefined';
      const bestemd = oud || (zorgRol ? m.targetCare === true : (m.targetClasses || []).includes(klas));
      if (bestemd) kandidaten.push(m);
    });
  });
  const afgehandeldeGroepen = new Set(kandidaten.filter(m => meldingIsAfgehandeldVoor(m, user, zorgRol)).map(m => m.groupId || m.id));
  const meldingen = new Map();
  kandidaten.forEach(m => {
    const sleutel = m.groupId || m.id;
    if (!afgehandeldeGroepen.has(sleutel)) meldingen.set(sleutel, m);
  });
  zetAppMeldingenBadge(meldingen.size);
  if (!meldingen.size) return;
  // Op het keuzescherm toont de gedeelde meldingenmodule voortaan alleen het
  // compacte icoon in de hoofdbalk. De oude grote gele kaart blijft weg.
  return;
  const blok = document.createElement('div');
  blok.id = 'portaalActieveMeldingen';
  blok.style.cssText = 'margin:0 0 18px;background:#fff4bf;border:2px solid #e1a900;border-radius:16px;padding:16px 18px;box-shadow:0 5px 16px rgba(91,65,0,.13);color:#463500';
  const regels = [...meldingen.values()].slice(0,3).map(m => `<li style="margin:5px 0"><strong>${String(m.text||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}</strong>${m.due?` <span style="font-size:14px">(in orde tegen ${m.due})</span>`:''}</li>`).join('');
  blok.innerHTML = `<div style="display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><strong style="font-size:20px">📣 Nieuwe melding${meldingen.size===1?'':'en'}</strong><ul style="margin:7px 0 0;padding-left:22px">${regels}</ul>${meldingen.size>3?`<div style="font-size:14px">en nog ${meldingen.size-3} andere</div>`:''}</div><a href="schoolbeheer.html" target="_self" rel="noopener" style="background:#2f7450;color:white;text-decoration:none;font-weight:800;padding:11px 16px;border-radius:12px">Bekijken en antwoorden</a></div>`;
  document.getElementById('portaalHulpbalk')?.insertAdjacentElement('beforebegin', blok);
}

function pasRustigePortaalrubriekenToe(rolNaam, isSecretariaat, heeftKlasbeheer, isSchoolBreed) {
  const secties = [...document.querySelectorAll('#ingelogd-kaart .portaal-sectie')];
  const sleutelVan = sectie => sectie.classList.contains('zorgblok') ? 'zorg' : sectie.classList.contains('organisatieblok') ? 'organisatie' : sectie.classList.contains('leerlabo-blok') ? 'leerlabo' : 'administratie';
  const zichtbareTegels = sectie => [...sectie.querySelectorAll('.portaal-tegel')].some(tegel => tegel.style.display !== 'none');
  const rolSleutel = rolNaam || (isSecretariaat ? 'secretariaat' : heeftKlasbeheer ? 'klasleerkracht' : isSchoolBreed ? 'schoolbreed' : 'gebruiker');
  const opslagSleutel = 'lindeOpenRubriek_' + rolSleutel;
  const standaard = isSecretariaat ? 'administratie' : heeftKlasbeheer ? 'organisatie' : isSchoolBreed ? 'zorg' : 'organisatie';
  const bewaard = localStorage.getItem(opslagSleutel);
  let gekozen = bewaard === '__alles_dicht__' ? null : (bewaard || standaard);
  const zichtbareSecties = secties.filter(zichtbareTegels);
  if (gekozen && !zichtbareSecties.some(s => sleutelVan(s) === gekozen)) gekozen = sleutelVan(zichtbareSecties[0] || secties[0]);

  secties.forEach(sectie => {
    sectie.style.display = zichtbareTegels(sectie) ? '' : 'none';
    const kop = sectie.querySelector('.portaal-sectie-kop');
    if (!kop) return;
    const sleutel = sleutelVan(sectie);
    const inhoud = [...sectie.querySelectorAll('.portaal-tegel')]
      .filter(tegel => tegel.style.display !== 'none')
      .map(tegel => {
        const titel = tegel.querySelector('.portaal-title')?.textContent.trim();
        return titel === 'Mijn klasorganisatie'
          ? `${titel} (klaslijst, refterlijst, lijst activiteiten + aankopen en maximumfactuur)`
          : titel;
      })
      .filter(Boolean);
    const samenvatting = kop.querySelector(':scope > span');
    if (samenvatting) {
      samenvatting.textContent = inhoud.join(' • ');
      samenvatting.title = inhoud.join(', ');
    }
    sectie.classList.toggle('is-collapsed', sleutel !== gekozen);
    kop.setAttribute('role', 'button');
    kop.setAttribute('tabindex', '0');
    kop.setAttribute('aria-expanded', String(sleutel === gekozen));
    const open = event => {
      event?.preventDefault();
      event?.stopPropagation();
      const stondOpen = !sectie.classList.contains('is-collapsed');
      if (stondOpen) {
        sectie.classList.add('is-collapsed');
        kop.setAttribute('aria-expanded', 'false');
        localStorage.setItem(opslagSleutel, '__alles_dicht__');
        return;
      }
      secties.forEach(andere => {
        const actief = andere === sectie;
        andere.classList.toggle('is-collapsed', !actief);
        andere.querySelector('.portaal-sectie-kop')?.setAttribute('aria-expanded', String(actief));
      });
      localStorage.setItem(opslagSleutel, sleutel);
    };
    kop.onclick = open;
    kop.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } };
  });
}

let stopRapportMeldingen;
function startRapportMeldingen(user,rol,oefenen=false) {
  const badge=document.getElementById('rapportBadge'),alarm=document.getElementById('rapportAlarm');
  const proef=document.getElementById('testRapportBadge');
  if(!badge||!alarm||!proef) return;
  const jaar=huidigSchooljaarVoorMeldingen();
  const stop=[];
  if(rol==='directie') {
    stop.push(volgNazicht(rapportFirestore,db,jaar,true,groepen=>{
      const aantal=telWachtend(groepen);
      badge.hidden=alarm.hidden=aantal===0;
      badge.textContent=nazichtMelding(aantal);
      alarm.textContent='Kleuterrapporten · '+nazichtMelding(aantal)+' →';
    },e=>{
      console.warn('Rapportmelding niet beschikbaar',e);
      alarm.hidden=true;
      badge.hidden=false;
      badge.textContent='Aantal niet beschikbaar';
    }));
  }
  if(oefenen) {
    const test=oefenklas(user.uid);
    const ververs=()=>{
      try {
        const n=telWachtend(testOverzicht(test,jaar));
        proef.textContent='Oefening · '+nazichtMelding(n);
        proef.hidden=n===0;
      } catch {proef.hidden=true;}
    };
    ververs();
    window.addEventListener('storage',ververs);
    stop.push(()=>window.removeEventListener('storage',ververs));
  }
  stopRapportMeldingen=()=>{
    stop.forEach(fn=>fn());
    badge.hidden=alarm.hidden=proef.hidden=true;
  };
}

let stopNieuwjaarsHerinnering = null;
function toonNieuwjaarsHerinnering(tegel, tonen) {
  stopNieuwjaarsHerinnering?.();
  stopNieuwjaarsHerinnering = null;
  if (!tegel || !tonen || !auth.currentUser) return;
  stopNieuwjaarsHerinnering = onSnapshot(doc(db, 'schoolbeheer', huidigSchooljaarVoorMeldingen(), 'instellingen', 'nieuwjaarsbrieven'), snap => {
    tegel.querySelector('.nieuwjaars-deadline')?.remove();
    const deadline = snap.data()?.deadline;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline || '')) return;
    const blok = document.createElement('span');
    blok.className = 'nieuwjaars-deadline';
    const datum = new Date(deadline + 'T12:00:00Z').toLocaleDateString('nl-BE', {day:'numeric', month:'long', year:'numeric',timeZone:'Europe/Brussels'});
    const kop = document.createElement('strong');
    kop.textContent = deadlineVoorbij(deadline) ? '⛔ Nieuwjaarsbrieven: deadline voorbij' : '✉️ Nieuwjaarsbrieven in orde brengen';
    const tekst = document.createElement('span');
    tekst.textContent = deadlineVoorbij(deadline)
      ? `De deadline was ${datum}. Wijzigingen verlopen nu via het secretariaat.`
      : `Vul voor elk kind het aantal in of kies ‘Geen brieven gewenst’, uiterlijk op ${datum}.`;
    const actie = document.createElement('span');
    actie.className = 'nieuwjaars-deadline-actie';
    actie.textContent = 'Nieuwjaarsbrieven bekijken →';
    blok.append(kop, tekst, actie);
    blok.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      window.open('schoolbeheer.html?open=nieuwjaarsbrieven', '_self', 'noopener');
    });
    tegel.querySelector('.portaal-open')?.before(blok);
  }, err => console.warn('Nieuwjaarsbrievenherinnering laden mislukt', err));
}

function pasKnoppenToe(huistakenKnop, overgangKnop, schoolbeheerKnop, bestellingenKnop, oudercontactKnop, schoolKnop, groeigroepenKnop, zorgoverlegKnop, huiswerkklasKnop, klasafsprakenKnop, isSchoolBreed, isSecretariaat, heeftKlasbeheer, rolNaam = '', toonRapporten = false) {
  function vulTegel(tegel, href, icoon, titel, tekst) {
    if (!tegel) return;
    tegel.href = href;
    tegel.target = '_self';
    tegel.rel = 'noopener';
    tegel.innerHTML =
      '<span class="portaal-tegel-icoon">' + icoon + '</span>' +
      '<span class="portaal-title">' + titel + '</span>' +
      '<span class="portaal-desc">' + tekst + '</span>' +
      '<span class="portaal-open">Openen</span>';
  }

  const kleuterKnop = document.getElementById('kleuterRapportKnop');
  if (kleuterKnop) kleuterKnop.style.display =
    toonRapporten ? '' : 'none';
  if (rolNaam === 'inspectie') {
    document.body.classList.remove('beheerder-account');
    document.getElementById('beheerder-rolwissel')?.remove();
    document.querySelectorAll('.banner-account .knop-banner').forEach(el=>{if(!el.getAttribute('onclick')?.includes('uitloggenVanIndex'))el.style.display='none';});
    document.querySelectorAll('.portaal-tegel').forEach(el => el.style.display = 'none');
    const inspectieTegels = [
      [overgangKnop,'overgang','Overgangsbespreking'],[oudercontactKnop,'oudercontact','Oudercontact'],
      [zorgoverlegKnop,'zorgoverleg','Zorgoverleg'],[document.getElementById('handelingsplanKeuzeKnop'),'handelingsplan','Handelingsplan'],
      [groeigroepenKnop,'groeigroepen','Groeigroepen'],[document.getElementById('gokOverzichtKeuzeKnop'),'gok','GOK-overzicht']
    ];
    const leesUrl={overgang:'overgangsbespreking.html',oudercontact:'oudercontact.html',zorgoverleg:'zorgoverleg.html',handelingsplan:'handelingsplan.html',groeigroepen:'groeigroepen.html',gok:'gok-overzicht.html'};
    inspectieTegels.forEach(([el,id,label])=>{if(el){vulTegel(el,leesUrl[id],'📖',label,'De vertrouwde tool bekijken — alleen lezen.');el.style.display='';}});
    pasRustigePortaalrubriekenToe('zorgleerkracht',false,false,true);
    document.querySelectorAll('#ingelogd-kaart .portaal-sectie').forEach(sectie=>{sectie.style.display=[...sectie.querySelectorAll('.portaal-tegel')].some(el=>el.style.display!=='none')?'':'none';});
    for(const id of ['portaalHulpbalk','eersteKeerChecklist','publiekeAgendaLinks']){const el=document.getElementById(id);if(el)el.style.display='none';}
    return;
  }
  if (schoolKnop) schoolKnop.style.display = 'none';
  if (groeigroepenKnop) groeigroepenKnop.style.display = (isSchoolBreed || heeftKlasbeheer) ? '' : 'none';
  if (oudercontactKnop) oudercontactKnop.style.display = (isSchoolBreed || heeftKlasbeheer) ? '' : 'none';
  if (zorgoverlegKnop) zorgoverlegKnop.style.display = (isSchoolBreed || heeftKlasbeheer) ? '' : 'none';
  const handelingsplanKnop = document.getElementById('handelingsplanKeuzeKnop');
  if (handelingsplanKnop) handelingsplanKnop.style.display = (isSchoolBreed || rolNaam === 'beheerder' || rolNaam === 'klasleerkracht') ? '' : 'none';
  if (huiswerkklasKnop) huiswerkklasKnop.style.display = ['beheerder','directie','secretariaat','zorgcoordinator','klasleerkracht','zorgleerkracht'].includes(rolNaam) ? '' : 'none';
  if (klasafsprakenKnop) klasafsprakenKnop.style.display = 'none';
  const naametikettenKnop = document.getElementById('naametikettenKeuzeKnop');
  if (naametikettenKnop) naametikettenKnop.style.display = (isSchoolBreed || isSecretariaat || heeftKlasbeheer) ? '' : 'none';
  const woSpelenKnop = document.getElementById('woSpelenKeuzeKnop');
  const magWoSpelen = heeftKlasbeheer || ['directie', 'zorgleerkracht', 'zorgcoordinator'].includes(rolNaam);
  if (woSpelenKnop) woSpelenKnop.style.display = magWoSpelen ? '' : 'none';
  const zisaSpelgeneratorKnop = document.getElementById('zisaSpelgeneratorKeuzeKnop');
  if (zisaSpelgeneratorKnop) {
    zisaSpelgeneratorKnop.style.display = gratisActief || !isSecretariaat ? '' : 'none';
    if (gratisActief) {
      zisaSpelgeneratorKnop.href = lokaleBrug ? 'http://localhost:18655/start' : 'https://tools.jufzisa.be/school-start.html#start';
      if(!lokaleBrug){verbindTegel(zisaSpelgeneratorKnop,auth);bewaakDag(auth)}
      zisaSpelgeneratorKnop.querySelector('.portaal-desc').textContent = 'Maak werkbladen, puzzels en leerspellen. Je bent al aangemeld via Schooltools.';
    }
  }
  const taalgroeiKnop = document.getElementById('taalgroeiKeuzeKnop');
  if (taalgroeiKnop) taalgroeiKnop.style.display = !isSecretariaat ? '' : 'none';
  const zisaKlasraceKnop = document.getElementById('zisaKlasraceKeuzeKnop');
  const magZisaKlasrace = heeftKlasbeheer || ['beheerder', 'directie', 'zorgleerkracht', 'zorgcoordinator'].includes(rolNaam);
  if (zisaKlasraceKnop) zisaKlasraceKnop.style.display = magZisaKlasrace && rolNaam !== 'secretariaat' ? '' : 'none';
  const klasnummersKnop = document.getElementById('klasnummersKeuzeKnop');
  if (klasnummersKnop) klasnummersKnop.style.display = (isSchoolBreed || heeftKlasbeheer) && !isSecretariaat ? '' : 'none';
  const afwezigheidsattestenKnop = document.getElementById('afwezigheidsattestenKeuzeKnop');
  const magAfwezigheidsattesten = heeftKlasbeheer || ['beheerder','directie','zorgcoordinator','zorgleerkracht'].includes(rolNaam);
  if (afwezigheidsattestenKnop) afwezigheidsattestenKnop.style.display = magAfwezigheidsattesten && !isSecretariaat ? '' : 'none';
  const voorbladenKnop = document.getElementById('voorbladenKeuzeKnop');
  if (voorbladenKnop) voorbladenKnop.style.display = (heeftKlasbeheer || ['directie','zorgleerkracht'].includes(rolNaam)) ? '' : 'none';
  const gokOverzichtKnop = document.getElementById('gokOverzichtKeuzeKnop');
  if (gokOverzichtKnop) gokOverzichtKnop.style.display = !isSecretariaat && (heeftKlasbeheer || isSchoolBreed) ? '' : 'none';
  const fotoOverzichtKnop = document.getElementById('fotoOverzichtKeuzeKnop');
  if (fotoOverzichtKnop) fotoOverzichtKnop.style.display = '';
  if (schoolbeheerKnop) {
    schoolbeheerKnop.style.display = (isSecretariaat || isSchoolBreed || heeftKlasbeheer) ? '' : 'none';
    if (isSecretariaat) {
      vulTegel(schoolbeheerKnop, 'schoolbeheer.html?v=20260910-compacte-klaslijst-1', '📋', 'Administratie & meldingen', 'Beheer klaslijsten, stuur meldingen, koppel leerkrachten en bereid het schooljaar voor.');
    } else if (isSchoolBreed) {
      vulTegel(schoolbeheerKnop, 'schoolbeheer.html?v=20260910-compacte-klaslijst-1', '🏫', 'Klaslijsten & opvolging', 'Bekijk per klas de lijsten, meldingen, refter, activiteiten en aankopen.');
    } else {
      vulTegel(schoolbeheerKnop, 'schoolbeheer.html?v=20260910-compacte-klaslijst-1', '🏫', 'Mijn klasorganisatie', 'Open je klaslijst, meldingen, refter, activiteiten en aankopen.');
    }
  }
  toonNieuwjaarsHerinnering(schoolbeheerKnop, !isSecretariaat && (isSchoolBreed || heeftKlasbeheer));
  if (bestellingenKnop) bestellingenKnop.style.display = (isSecretariaat || heeftKlasbeheer || rolNaam === 'directie') ? '' : 'none';
  const schoolverkoopKnop = document.getElementById('schoolverkoopKeuzeKnop');
  // De tegel volgt de rolweergave. Schoolverkoop controleert zelf de drie toegelaten accounts.
  const magSchoolverkoop = ['beheerder', 'secretariaat', 'zorgcoordinator'].includes(rolNaam);
  if (schoolverkoopKnop) schoolverkoopKnop.style.display = magSchoolverkoop ? '' : 'none';
  if (schoolverkoopKnop && magSchoolverkoop) verbindVerkoop(schoolverkoopKnop,auth);
  const publiekeAgendaLinks = document.getElementById('publiekeAgendaLinks');
  if (publiekeAgendaLinks) publiekeAgendaLinks.style.display = 'none';
  const hulpbalk = document.getElementById('portaalHulpbalk');
  const checklist = document.getElementById('eersteKeerChecklist');
  const magGebruikershulp = isSchoolBreed || isSecretariaat || heeftKlasbeheer;
  const checklistSleutel = 'lindeEersteChecklist_' + (auth.currentUser?.uid || 'onbekend');
  const hulpVerborgen = localStorage.getItem(checklistSleutel) === 'klaar';
  let toonChecklist = false;
  if (checklist) {
    toonChecklist = heeftKlasbeheer && !isSchoolBreed && !isSecretariaat && !hulpVerborgen;
    checklist.style.display = toonChecklist ? 'flex' : 'none';
  }
  if (hulpbalk) hulpbalk.style.display = magGebruikershulp && !toonChecklist && !hulpVerborgen ? 'flex' : 'none';

  // Afwezigheidsattesten horen alleen bij klasleerkrachten en zorgrollen.
  const organisatieGrid = document.getElementById('organisatiePortaalGrid');
  if (afwezigheidsattestenKnop) {
    if (organisatieGrid) organisatieGrid.appendChild(afwezigheidsattestenKnop);
  }
  const organisatieTegels = document.querySelectorAll('.organisatieblok .portaal-tegel');
  if (isSecretariaat) {
    organisatieTegels.forEach(tegel => { tegel.style.display = 'none'; });
    if (afwezigheidsattestenKnop) afwezigheidsattestenKnop.style.display = 'none';
  } else {
    // Tegels zonder rolgestuurde id (zoals klasagenda) opnieuw zichtbaar maken bij een rolwissel.
    organisatieTegels.forEach(tegel => { if (!tegel.id) tegel.style.display = ''; });
  }

  if (rolNaam === 'secretariaat') {
    document.querySelectorAll('.zorgblok .portaal-tegel').forEach(tegel => {
      tegel.style.display = tegel === gokOverzichtKnop ? '' : 'none';
    });
    const uitleg = gokOverzichtKnop?.querySelector('.portaal-desc');
    if (uitleg) uitleg.textContent = 'Bekijk de GOK-gegevens per klas. Alleen lezen.';
  }


  if (isSecretariaat) {
    if (huistakenKnop) huistakenKnop.style.display = 'none';
    if (overgangKnop) overgangKnop.style.display = 'none';
    return;
  }

  if (isSchoolBreed) {
    vulTegel(huistakenKnop, 'schooloverzicht.html?mode=huistaken', '&#128218;', 'Huistaken per klas', 'Kies eerst een klas en open daarna de huistakenopvolging van die klas.');
    vulTegel(overgangKnop, 'schooloverzicht.html?mode=overgang', '&#128196;', 'Overgang per klas', 'Kies eerst een klas en bekijk of vul de overgangsbespreking aan.');
    vulTegel(oudercontactKnop, 'schooloverzicht.html?mode=oudercontact', '&#128172;', 'Oudercontact per klas', 'Kies eerst een klas en open daarna de oudercontactvoorbereidingen.');
  } else {
    vulTegel(huistakenKnop, 'dashboard.html', '&#128230;', 'Huistaken opvolgen', 'Open de opvolging van je klas voor het afgeven van huistaken per leerling.');
    vulTegel(overgangKnop, 'overgangsbespreking.html?v=20260910-foto-1', '&#128196;', 'Overgangsbespreking', 'Werk leerlingenfiches bij en bereid de overdracht naar de volgende klas voor.');
    vulTegel(oudercontactKnop, 'oudercontact.html', '&#128172;', 'Oudercontact', 'Bereid gesprekken per leerling voor en maak een nette PDF voor ouders.');
  }
}

// Toont rolwissel-paneel voor beheerder (alleen zichtbaar voor jou)
function toonBeheerderRolwissel(user) {
  // Verwijder eerder paneel als het er al is (bij herlaad)
  const bestaand = document.getElementById('beheerder-rolwissel');
  if (bestaand) bestaand.remove();

  const simuleerSleutel = 'lindeSimuleerRol_' + user.uid;
  const huidigeSimulatie = localStorage.getItem(simuleerSleutel) || 'klasleerkracht';
  const kleuter = sessionStorage.getItem('lindeKleuterRol_'+user.uid)===huidigeSimulatie;

  const rollen = [
    { id: 'beheerder',     label: '🛠 Beheerder' },
    { id: 'klasleerkracht', label: 'Klasleerkracht · lager' },
    { id: 'klasleerkracht', label: 'Klasleerkracht · kleuter', kleuterRol:true },
    { id: 'directie', label: 'Directie' },
    { id: 'zorgcoordinator', label: 'Zorgcoördinator' },
    { id: 'zorgleerkracht', label: 'Zorgleerkracht · lager' },
    { id: 'zorgleerkracht', label: 'Zorgleerkracht · kleuter', kleuterRol:true },
    { id: 'secretariaat',   label: '📋 Secretariaat' },
    { id: 'inspectie', label: '📖 Inspectie (alleen lezen)' },
  ];

  const paneel = document.createElement('details');
  paneel.id = 'beheerder-rolwissel';
  const knop = document.createElement('summary');
  knop.textContent = 'Rol aanpassen · '+rollen.find(r=>r.id===huidigeSimulatie && !!r.kleuterRol===kleuter).label;
  const menu = document.createElement('div');
  paneel.append(knop,menu);
  paneel.addEventListener('keydown',e=>{
    if(e.key==='Escape'){paneel.open=false;knop.focus();}
  });
  document.addEventListener('click',e=>{if(!paneel.contains(e.target)) paneel.open=false;});

  rollen.forEach(({ id, label, kleuterRol=false }) => {
    const knop = document.createElement('button');
    knop.textContent = label;
    const actief = id === huidigeSimulatie && kleuterRol===kleuter;
    knop.style.cssText = [
      'border:none', 'border-radius:8px', 'padding:7px 12px',
      'font-size:13px', 'cursor:pointer', 'text-align:left',
      actief
        ? 'background:#3b82f6; color:#fff; font-weight:600;'
        : 'background:#334155; color:#cbd5e1;'
    ].join(';');
    knop.onclick = () => {
      sessionStorage.setItem('lindeKleuterRol_'+user.uid,kleuterRol?id:'');
      localStorage.setItem(simuleerSleutel, id);
      sessionStorage.setItem('lindeGekozenRol_' + user.uid, id);
      location.reload();
    };
    menu.appendChild(knop);
  });

  const hulpKnop = document.createElement('button');
  hulpKnop.textContent = '❓ Beheerdershulp';
  hulpKnop.style.cssText = 'border:1px solid #64748b;border-radius:8px;padding:8px 12px;font-size:13px;cursor:pointer;text-align:left;background:#f8fafc;color:#1e293b;font-weight:700;margin-top:3px;';
  hulpKnop.onclick = () => window.openBeheerderHulp();
  menu.appendChild(hulpKnop);

  document.querySelector('.banner-account-tekst')?.append(paneel);
}

window.openBeheerderHulp = function () {
  const laag = document.getElementById('beheerderHulp');
  if (laag) laag.classList.add('open');
};
window.sluitBeheerderHulp = function () {
  const laag = document.getElementById('beheerderHulp');
  if (laag) laag.classList.remove('open');
};
window.openGebruikersHulp = function () { document.getElementById('gebruikersHulp')?.classList.add('open'); };
window.sluitGebruikersHulp = function () { document.getElementById('gebruikersHulp')?.classList.remove('open'); };
window.openHulpbericht = function () {
  const onderdeel = document.getElementById('hulpberichtDetails');
  if (onderdeel) { onderdeel.open = true; }
  setTimeout(() => onderdeel?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
};
window.sluitEersteKeerChecklist = function () {
  const sleutel = 'lindeEersteChecklist_' + (auth.currentUser?.uid || 'onbekend');
  localStorage.setItem(sleutel, 'klaar');
  const box = document.getElementById('eersteKeerChecklist');
  if (box) box.style.display = 'none';
  const hulpbalk = document.getElementById('portaalHulpbalk');
  if (hulpbalk) hulpbalk.style.display = 'none';
};
window.maakProbleemtekst = function () {
  const watDoen = document.getElementById('hulpWatDoen')?.value.trim() || '(niet ingevuld)';
  const watMis = document.getElementById('hulpWatMis')?.value.trim() || '(niet ingevuld)';
  const verwacht = document.getElementById('hulpVerwacht')?.value.trim() || '(niet ingevuld)';
  const tekst = [
    'Hulpbericht schooltool',
    '',
    'Wat wilde ik doen?',
    watDoen,
    '',
    'Wat ging er mis?',
    watMis,
    '',
    'Wat had ik verwacht?',
    verwacht,
    '',
    'Automatische gegevens:',
    `E-mailadres: ${auth.currentUser?.email || 'onbekend'}`,
    `Pagina: ${location.href}`,
    `Tijdstip: ${new Date().toLocaleString('nl-BE')}`,
    `Browser: ${navigator.userAgent}`
  ].join('\n');
  const veld = document.getElementById('probleemtekst');
  if (veld) veld.value = tekst;
  return tekst;
};
window.kopieerHulpbericht = async function () {
  const tekst = window.maakProbleemtekst();
  try { await navigator.clipboard.writeText(tekst); alert('Het hulpbericht is gekopieerd.'); }
  catch { alert('Automatisch kopiëren is geblokkeerd. Gebruik dan de knop om het hulpbericht via e-mail te openen.'); }
};
window.mailHulpbericht = function () {
  const watDoen = document.getElementById('hulpWatDoen')?.value.trim();
  const watMis = document.getElementById('hulpWatMis')?.value.trim();
  if (!watDoen || !watMis) {
    alert('Vul eerst in wat je wilde doen en wat er misging.');
    (!watDoen ? document.getElementById('hulpWatDoen') : document.getElementById('hulpWatMis'))?.focus();
    return;
  }
  const tekst = window.maakProbleemtekst();
  const onderwerp = 'Hulpvraag schooltool - ' + (auth.currentUser?.email || 'onbekende gebruiker');
  window.location.href = `mailto:isabel.rockele@bsdelinde.net?subject=${encodeURIComponent(onderwerp)}&body=${encodeURIComponent(tekst)}`;
};

// Zet gesimuleerde rol om naar isSchoolBreed / isSecretariaat / heeftKlasbeheer
function gesimuleerdePaspoorten(gesimuleerdRol) {
  return {
    isSchoolBreed:  ['beheerder', 'zorgleerkracht', 'directie', 'zorgcoordinator'].includes(gesimuleerdRol),
    isSecretariaat: ['beheerder', 'secretariaat'].includes(gesimuleerdRol),
    heeftKlasbeheer: gesimuleerdRol === 'klasleerkracht',
  };
}

// Alleen een snelkoppeling. Het bord zelf gebruikt de aangemelde gebruiker.
async function toonEigenContractbord(user) {
  const knop = document.getElementById('bibiContractbordKnop');
  if (!knop || user.isAnonymous || !user.email) return;
  const invoer = new TextEncoder().encode('bibi-tegel-v1:' + user.uid);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', invoer));
  const sleutel = Array.from(bytes, x => x.toString(16).padStart(2,'0')).join('');
  if (sleutel !== '13f41fca872418476d84719da57be2ea0973cde4f15581b4417816a86cca7190') return;
  if (auth.currentUser?.uid === user.uid) knop.style.display = '';
}

async function toonSchooloverzichtKnopAlsNodig(user) {
  const bibi = document.getElementById('bibiContractbordKnop');
  if (bibi) bibi.style.display = 'none';
  stopRapportMeldingen?.();
  const huistakenKnop = document.getElementById('huistakenKeuzeKnop');
  const overgangKnop = document.getElementById('overgangKeuzeKnop');
  const schoolKnop = document.getElementById('schooloverzichtKnop');
  const schoolbeheerKnop = document.getElementById('schoolbeheerKeuzeKnop');
  const bestellingenKnop = document.getElementById('bestellingenKeuzeKnop');
  const oudercontactKnop = document.getElementById('oudercontactKeuzeKnop');
  const groeigroepenKnop = document.getElementById('groeigroepenKeuzeKnop');
  const zorgoverlegKnop = document.getElementById('zorgoverlegKeuzeKnop');
  const huiswerkklasKnop = document.getElementById('huiswerkklasKeuzeKnop');
  const klasafsprakenKnop = document.getElementById('klasafsprakenKeuzeKnop');
  const naametikettenKnop = document.getElementById('naametikettenKeuzeKnop');
  const woSpelenKnop = document.getElementById('woSpelenKeuzeKnop');
  const afwezigheidsattestenKnop = document.getElementById('afwezigheidsattestenKeuzeKnop');
  const voorbladenKnop = document.getElementById('voorbladenKeuzeKnop');
  if (schoolKnop) schoolKnop.style.display = 'none';
  if (schoolbeheerKnop) schoolbeheerKnop.style.display = 'none';
  if (bestellingenKnop) bestellingenKnop.style.display = 'none';
  if (oudercontactKnop) oudercontactKnop.style.display = 'none';
  if (groeigroepenKnop) groeigroepenKnop.style.display = 'none';
  if (zorgoverlegKnop) zorgoverlegKnop.style.display = 'none';
  const handelingsplanKnop = document.getElementById('handelingsplanKeuzeKnop');
  if (handelingsplanKnop) handelingsplanKnop.style.display = 'none';
  if (huiswerkklasKnop) huiswerkklasKnop.style.display = 'none';
  if (klasafsprakenKnop) klasafsprakenKnop.style.display = magKlasafsprakenTesten(user) ? '' : 'none';
  if (naametikettenKnop) naametikettenKnop.style.display = 'none';
  if (woSpelenKnop) woSpelenKnop.style.display = 'none';
  const taalgroeiKnop = document.getElementById('taalgroeiKeuzeKnop');
  if (taalgroeiKnop) taalgroeiKnop.style.display = 'none';
  const klasnummersKnop = document.getElementById('klasnummersKeuzeKnop');
  if (klasnummersKnop) klasnummersKnop.style.display = 'none';
  if (afwezigheidsattestenKnop) afwezigheidsattestenKnop.style.display = 'none';
  if (voorbladenKnop) voorbladenKnop.style.display = 'none';
  const kleuterKnop = document.getElementById('kleuterRapportKnop');
  if (kleuterKnop) kleuterKnop.style.display = 'none';
  const oefenKnop=document.getElementById('kleuterTestKnop');
  if(oefenKnop) oefenKnop.style.display='none';
  if (!user) return;

  // Toon meteen op basis van gecachte rol (vorige sessie) — geen wachttijd
  const cacheKey = 'lindeRolCache_' + user.uid;


  // Haal verse rol op van Firestore op de achtergrond en update + sla op in cache
  try {
    const rolRef = doc(db, "schoolrollen", user.uid);
    const email = (user.email || '').toLowerCase();
    const uidQuery = query(collection(db, "klasleerkrachten"), window.schoolFilter(where,"leerkracht_uids", "array-contains", user.uid));
    const emailQuery = query(collection(db, "klasleerkrachten"), window.schoolFilter(where,"leerkracht_emails", "array-contains", email));
    const [rolResult, uidResult, emailResult] = await Promise.allSettled([getDoc(rolRef), getDocs(uidQuery), getDocs(emailQuery)]);
    if (rolResult.status !== 'fulfilled') throw rolResult.reason;
    const rolSnap = rolResult.value;
    const rol = rolSnap.exists() ? String(rolSnap.data().rol || '').toLowerCase() : '';
    const isBeheerder = rol === 'beheerder';
    const gekoppeld = kleuterKlassen([uidResult,emailResult],huidigSchooljaarVoorMeldingen()).length>0;
    if (isBeheerder || rol === 'directie' || (rol === 'zorgleerkracht' && rolSnap.data()?.kleuterrapporten === true)) {
      import('./kleuterrapporten/opruimen.mjs?v=9').then(m=>m.ruimOp(db,user.uid,rol==='directie'))
        .catch(e=>console.warn('Controle bewaartermijn kleuterrapporten mislukt',e));
    }

    // ── Beheerder: toon rolwissel-paneel en pas gesimuleerde rol toe ──
    if (isBeheerder) {
      const inspectieSleutel='lindeSimuleerRol_'+user.uid;
      const gekozenSleutel='lindeGekozenRol_'+user.uid;
      const netGekozenRol=sessionStorage.getItem(gekozenSleutel);
      localStorage.setItem(inspectieSleutel, netGekozenRol || 'klasleerkracht');
      if(new URLSearchParams(location.search).get('beheerder')==='1'){
        sessionStorage.setItem(gekozenSleutel,'beheerder');localStorage.setItem(inspectieSleutel,'beheerder');history.replaceState(null,'','index.html');
      }
      if(localStorage.getItem(inspectieSleutel)==='inspectie'){
        pasKnoppenToe(huistakenKnop,overgangKnop,schoolbeheerKnop,bestellingenKnop,oudercontactKnop,schoolKnop,groeigroepenKnop,zorgoverlegKnop,huiswerkklasKnop,klasafsprakenKnop,false,false,false,'inspectie');
        document.body.classList.add('beheerder-account');
        toonBeheerderRolwissel(user);
        toonPortaalLaden(false);return;
      }
      document.body.classList.add('beheerder-account');



      toonBeheerderRolwissel(user);
      const simuleerSleutel = 'lindeSimuleerRol_' + user.uid;
      const gesimuleerdRol = localStorage.getItem(simuleerSleutel) || 'beheerder';
      const beheer = gesimuleerdRol==='beheerder';
      const kleuter = sessionStorage.getItem('lindeKleuterRol_'+user.uid)===gesimuleerdRol;
      if(beheer) initAccountbeheer(app,auth);
      if(oefenKnop) oefenKnop.style.display=beheer?'':'none';
      startRapportMeldingen(user,gesimuleerdRol,beheer);
      const puntenboekKnop = document.getElementById('puntenboekKeuzeKnop');
      if (puntenboekKnop) {
        puntenboekKnop.style.display = beheer && magPuntenboek(user) ? '' : 'none';
      }
      const { isSchoolBreed, isSecretariaat, heeftKlasbeheer } = gesimuleerdePaspoorten(gesimuleerdRol);
      pasKnoppenToe(huistakenKnop, overgangKnop, schoolbeheerKnop, bestellingenKnop, oudercontactKnop, schoolKnop, groeigroepenKnop, zorgoverlegKnop, huiswerkklasKnop,
        klasafsprakenKnop,
        isSchoolBreed, isSecretariaat, heeftKlasbeheer, gesimuleerdRol, magKleuterrapporten(gesimuleerdRol,kleuter,kleuter));
      if (klasafsprakenKnop) klasafsprakenKnop.style.display = beheer && magKlasafsprakenTesten(user) ? '' : 'none';
      pasRustigePortaalrubriekenToe(gesimuleerdRol,isSecretariaat,heeftKlasbeheer,isSchoolBreed);
      toonPortaalLaden(false);
      toonOpvallendeStartmeldingen(user, gesimuleerdRol, [uidResult.value, emailResult.value].filter(Boolean)).catch(console.warn);
      return;
    }

    if (!rol || rol === 'inspectie') {
      const {toegang} = await import('./inspectie-toegang.mjs?v=20261022-1');
      const toegangInspectie = await toegang(user);
      if (toegangInspectie.rol === 'inspectie') {
        if (!toegangInspectie.geldig) { location.href='inspectie.html'; return; }
        localStorage.removeItem(cacheKey);
        pasKnoppenToe(huistakenKnop,overgangKnop,schoolbeheerKnop,bestellingenKnop,oudercontactKnop,schoolKnop,groeigroepenKnop,zorgoverlegKnop,huiswerkklasKnop,klasafsprakenKnop,false,false,false,'inspectie');
        toonPortaalLaden(false);return;
      }
    }
    const isSchoolBreed = ['directie', 'zorgcoordinator', 'zorgleerkracht'].includes(rol);
    const isSecretariaat = rol === 'secretariaat';

    let heeftKlasbeheer = false;
    if (!isSecretariaat) {
      const snaps = [uidResult, emailResult].filter(result => result.status === 'fulfilled').map(result => result.value);
      heeftKlasbeheer = snaps.some(snap => !snap.empty);
    }

    // Sla op in cache voor volgende keer
    localStorage.setItem(cacheKey, JSON.stringify({ isSchoolBreed, isSecretariaat, heeftKlasbeheer, rol }));

    // Update knoppen met verse data (corrigeert cache indien nodig)
    if (rol !== 'inspectie') await toonEigenContractbord(user).catch(() => {});
    pasKnoppenToe(huistakenKnop, overgangKnop, schoolbeheerKnop, bestellingenKnop, oudercontactKnop, schoolKnop, groeigroepenKnop, zorgoverlegKnop, huiswerkklasKnop,
      klasafsprakenKnop,
      isSchoolBreed, isSecretariaat, heeftKlasbeheer, rol, magKleuterrapporten(rol,rolSnap.data()?.kleuterrapporten,gekoppeld));
    if(rol==='directie') startRapportMeldingen(user,rol);
    if (klasafsprakenKnop) klasafsprakenKnop.style.display = magKlasafsprakenTesten(user) ? '' : 'none';
    pasRustigePortaalrubriekenToe(rol,isSecretariaat,heeftKlasbeheer,isSchoolBreed);
    toonPortaalLaden(false);
    const rolVoorMeldingen = heeftKlasbeheer && !isSchoolBreed ? 'klasleerkracht' : rol;
    toonOpvallendeStartmeldingen(user, rolVoorMeldingen, [uidResult.value, emailResult.value].filter(Boolean)).catch(console.warn);

  } catch (err) {
    console.error('Rol controleren mislukt:', err);
    if (schoolbeheerKnop) schoolbeheerKnop.style.display = 'none';
    if (bestellingenKnop) bestellingenKnop.style.display = 'none';
    toonPortaalLaden(false, true);
  }
}

window.register = function () {
  const email = document.getElementById("email").value;
  const password = document.getElementById("password").value;
  createUserWithEmailAndPassword(auth, email, password)
    .then((userCredential) => {
      alert("Account aangemaakt! Je bent nu ingelogd.");
    })
    .catch((error) => {
      if (error.code === 'auth/email-already-in-use') {
        alert("Dit e-mailadres heeft al een account. Probeer alstublieft in te loggen.");
      } else {
        alert("Fout bij registreren: " + error.message);
      }
    });
};

window.login = function () {
  const email = document.getElementById("email").value;
  const password = document.getElementById("password").value;
  signInWithEmailAndPassword(auth, email, password)
    .catch(async (error) => {
      if (error.code === 'auth/multi-factor-auth-required') {
        document.getElementById('password').value = '';
        const {getMultiFactorResolver, TotpMultiFactorGenerator} =
          await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js');
        const resolver = getMultiFactorResolver(auth,error);
        const hint = resolver.hints.find(h => h.factorId === 'totp');
        if (!hint) return alert('Neem contact op met de beheerder voor je tweede stap.');
        const venster = document.getElementById('tweedeStap');
        const form = venster.querySelector('form');
        const melding = venster.querySelector('p');
        const knop = form.querySelector('button[type=submit]');
        melding.textContent = '';
        form.reset();
        form.onsubmit = async e => {
          e.preventDefault();
          knop.disabled = true;
          try {
            const bewijs = TotpMultiFactorGenerator.assertionForSignIn(hint.uid,form.elements.code.value);
            await resolver.resolveSignIn(bewijs);
            venster.close();
          } catch (fout) {
            const reden = /^auth\/[a-z0-9-]{1,70}$/.test(fout?.code) ? fout.code : '';
            const uitleg = {
              'auth/invalid-verification-code':'Wacht op de volgende code bij De Linde en vul die meteen in.',
              'auth/invalid-totp-code':'Wacht op de volgende code bij De Linde en vul die meteen in.',
              'auth/invalid-totp-verification-code':'Wacht op de volgende code bij De Linde en vul die meteen in.',
              'auth/too-many-requests':'Te veel pogingen. Wacht even voor je opnieuw aanmeldt.',
              'auth/network-request-failed':'Controleer je internetverbinding en probeer opnieuw.',
              'auth/invalid-multi-factor-session':'De aanmeldsessie is verlopen. Klik op Annuleren en meld opnieuw aan.',
              'auth/session-expired':'De aanmeldsessie is verlopen. Klik op Annuleren en meld opnieuw aan.'
            };
            melding.textContent = (uitleg[reden] || 'De aanmelding is niet gelukt. Klik op Annuleren en meld opnieuw aan.')
              + (reden ? ' (' + reden + ')' : ' (controlevenster)');
            form.elements.code.focus?.();
          } finally { form.reset(); knop.disabled = false; }
        };
        venster.onclose = () => { form.reset(); form.onsubmit = null; };
        venster.showModal();
        return;
      }
      alert("Fout bij inloggen: " + error.message);
    });
};

window.wachtwoordVergeten = function () {
  const email = document.getElementById("email").value;
  if (!email) {
    alert("Vul alstublieft uw e-mailadres in het e-mailveld in en klik dan op 'Wachtwoord vergeten?'.");
    return;
  }
  sendPasswordResetEmail(auth, email)
    .then(() => {
      alert("Er is een e-mail naar u verzonden om uw wachtwoord opnieuw in te stellen. Controleer uw inbox.");
    })
    .catch((error) => {
      alert("Fout: " + error.message);
    });
};

window.wijzigWachtwoordVanStart = function () {
  const user = auth.currentUser;
  if (!user) {
    alert("Log eerst in om uw wachtwoord te wijzigen.");
    return;
  }
  const nieuwWachtwoord = prompt("Voer uw nieuwe wachtwoord in (minstens 6 tekens).");
  if (!nieuwWachtwoord) return;
  if (nieuwWachtwoord.length < 6) {
    alert("Het wachtwoord is te kort. Gebruik minstens 6 tekens.");
    return;
  }
  updatePassword(user, nieuwWachtwoord)
    .then(() => {
      alert("Wachtwoord is gewijzigd.");
    })
    .catch((err) => {
      if (err.code === "auth/requires-recent-login") {
        alert("Voor de veiligheid moet u opnieuw inloggen. Log uit, log opnieuw in met het tijdelijke wachtwoord en probeer daarna opnieuw.");
      } else {
        alert("Wachtwoord wijzigen lukte niet: " + err.message);
      }
    });
};

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then(registration => {
        console.log('ServiceWorker registratie succesvol!');
      })
      .catch(err => {
        console.log('ServiceWorker registratie mislukt: ', err);
      });
  });
}

window.uitloggenVanIndex = function () {
  stopRapportMeldingen?.();
  if(auth.currentUser) {
    sessionStorage.removeItem('lindeKleuterRol_'+auth.currentUser.uid);
    sessionStorage.removeItem('lindeGekozenRol_'+auth.currentUser.uid);
    localStorage.removeItem('lindeSimuleerRol_'+auth.currentUser.uid);
  }
  document.getElementById('beheerder-rolwissel')?.remove();
  document.body.classList.remove('beheerder-account');
  clearInterval(meldingenControleTimer);
  zetAppMeldingenBadge(0);
  afmeldenGratis(auth).then(()=>signOut(auth))
    .then(() => {
      const kaart = document.getElementById('ingelogd-kaart');
      if (kaart) kaart.style.display = 'none';
      const schoolKnop = document.getElementById('schooloverzichtKnop');
      const schoolbeheerKnop = document.getElementById('schoolbeheerKeuzeKnop');
      const bestellingenKnop = document.getElementById('bestellingenKeuzeKnop');
      const oudercontactKnop = document.getElementById('oudercontactKeuzeKnop');
      const groeigroepenKnop = document.getElementById('groeigroepenKeuzeKnop');
      const zorgoverlegKnop = document.getElementById('zorgoverlegKeuzeKnop');
      const huiswerkklasKnop = document.getElementById('huiswerkklasKeuzeKnop');
      const publiekeAgendaLinks = document.getElementById('publiekeAgendaLinks');
      if (schoolKnop) schoolKnop.style.display = 'none';
      if (schoolbeheerKnop) schoolbeheerKnop.style.display = 'none';
      if (bestellingenKnop) bestellingenKnop.style.display = 'none';
      if (oudercontactKnop) oudercontactKnop.style.display = 'none';
      if (groeigroepenKnop) groeigroepenKnop.style.display = 'none';
      if (zorgoverlegKnop) zorgoverlegKnop.style.display = 'none';
      const handelingsplanKnop = document.getElementById('handelingsplanKeuzeKnop');
      if (handelingsplanKnop) handelingsplanKnop.style.display = 'none';
      if (huiswerkklasKnop) huiswerkklasKnop.style.display = 'none';
      if (publiekeAgendaLinks) publiekeAgendaLinks.style.display = '';
      document.body.classList.remove('start-ingelogd');
      const authBox = document.getElementById('auth');
      if (authBox) {
        authBox.style.display = '';
        authBox.classList.remove('reeds-ingelogd');
      }
    })
    .catch((err) => {
      alert('Uitloggen lukte niet: ' + err.message);
    });
};

window.wijzigEmailVanStart = async function () {
  const user = auth.currentUser;
  if (!user?.email) {
    alert("Log eerst in om het e-mailadres te wijzigen.");
    return;
  }

  const nieuwEmail = (prompt("Vul het nieuwe e-mailadres in.", user.email) || "").trim().toLowerCase();
  if (!nieuwEmail || nieuwEmail === user.email.toLowerCase()) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nieuwEmail)) {
    alert("Dit lijkt geen geldig e-mailadres. Controleer het adres en probeer opnieuw.");
    return;
  }

  if (!confirm(
    `Je wijzigt je inlogadres van ${user.email} naar ${nieuwEmail}.\n\n` +
    "Je gegevens blijven behouden. De beheerder moet hetzelfde nieuwe adres ook bij jouw klas invullen. Doorgaan?"
  )) return;

  const huidigWachtwoord = prompt("Vul ter beveiliging het wachtwoord van je huidige account in.");
  if (!huidigWachtwoord) return;

  try {
    const credential = EmailAuthProvider.credential(user.email, huidigWachtwoord);
    await reauthenticateWithCredential(user, credential);
    await updateEmail(user, nieuwEmail);
    alert(
      `Het inlogadres is gewijzigd naar ${nieuwEmail}.\n\n` +
      "Geef dit adres door aan de beheerder, zodat zij het ook bij jouw klas invult. Log daarna opnieuw in met het nieuwe adres en je bestaande wachtwoord."
    );
    await afmeldenGratis(auth);
    await signOut(auth);
  } catch (err) {
    const meldingen = {
      "auth/email-already-in-use": "Dit e-mailadres wordt al door een ander account gebruikt.",
      "auth/invalid-credential": "Het huidige wachtwoord is niet juist.",
      "auth/wrong-password": "Het huidige wachtwoord is niet juist.",
      "auth/invalid-email": "Het nieuwe e-mailadres is niet geldig.",
      "auth/too-many-requests": "Er zijn te veel pogingen gedaan. Wacht even en probeer later opnieuw.",
      "auth/operation-not-allowed": "Firebase laat deze wijziging momenteel niet toe. Neem contact op met de beheerder."
    };
    alert("E-mailadres wijzigen lukte niet.\n\n" + (meldingen[err.code] || err.message));
  }
};
