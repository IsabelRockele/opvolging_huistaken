import { leerlingActief } from './klaswissel-model.mjs';
﻿// Importeer Firebase services
import { getAuth, onAuthStateChanged, signOut, updatePassword } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore, doc, onSnapshot, setDoc as firestoreSetDoc, updateDoc as firestoreUpdateDoc, getDoc, getDocs, collection, query, where,
  arrayUnion, arrayRemove, deleteField
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { probeerVeiligheidskopie } from "./firebase-veiligheid.js";

const auth = getAuth();
const db = getFirestore();

// Globale variabelen
let currentUser;
let targetUserId = null;
let beheerKlasLabel = '';
let beheerNaamLabel = '';
let beheerKlasId = '';
let schoolbeheerSyncGedaan = false;
let huidigeRol = '';
let heeftSchoolbredeToegang = false;
// AANGEPAST: huidigeModus NIET meer uit localStorage lezen, zodat je bij elke keer naar
// het dashboard terugkeert eerst het keuzescherm ziet (Per Week / Per Dag / Gedrag / Klasbeheer).
// De keuze blijft wel behouden binnen de huidige sessie, via het gebruik van setModus() hieronder.
let huidigeModus = null;
window.huidigeModus = huidigeModus;
let klasOverzichtChartInstance = null; // Voor de klasoverzicht-grafiek
let kolomMigratieUitgevoerd = false;   // voorkomt herhaalde migraties in één sessie
const schooljaar = (() => {
  const now = new Date();
  const start = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${start + 1}`;
})();
const schooljaarKey = schooljaar.replace(/[^a-z0-9]+/gi, "_");
const SCHOOLBREDE_ROLLEN = ['directie', 'zorgcoordinator', 'zorgleerkracht', 'beheerder'];
function vergelijkKlassen(a,b){const sleutel=v=>{const s=String(v||'').toUpperCase(),k=s.match(/^K(\d+)(.*)$/),l=s.match(/^(\d+)(.*)$/);return k?[0,+k[1],k[2]]:l?[1,+l[1],l[2]]:[2,999,s]};const x=sleutel(a),y=sleutel(b);return x[0]-y[0]||x[1]-y[1]||x[2].localeCompare(y[2],'nl')}
function schoolbeheerGroepVoorKlas(klas) {
  const nummer = Number(String(klas || '').match(/\d+/)?.[0]);
  if (nummer >= 1 && nummer <= 2) return 'graad1';
  if (nummer >= 3 && nummer <= 4) return 'graad2';
  if (nummer >= 5 && nummer <= 6) return 'graad3';
  return '';
}

async function dashboardVeiligheidskopie(ref, reden) {
  return probeerVeiligheidskopie(ref, {
    reden,
    schooljaar,
    klas: beheerKlasId || beheerKlasLabel || '',
    gebruiker: currentUser?.email || currentUser?.uid || ''
  }, (melding, err) => {
    console.warn(melding, err);
    const status = document.getElementById('saveStatusText');
    if (status) status.textContent = 'Let op: reservekopie mislukt';
  });
}

async function setDoc(ref, data, options) {
  await dashboardVeiligheidskopie(ref, 'Huistaken vóór opslag');
  return firestoreSetDoc(ref, data, options);
}

async function updateDoc(ref, data) {
  await dashboardVeiligheidskopie(ref, 'Huistaken vóór wijziging');
  return firestoreUpdateDoc(ref, data);
}

async function bepaalDashboardToegang(params) {
  const rolSnap = await getDoc(doc(db, "schoolrollen", currentUser.uid));
  const echteRol = rolSnap.exists() ? String(rolSnap.data().rol || '').toLowerCase() : '';
  huidigeRol = echteRol === 'beheerder'
    ? String(localStorage.getItem('lindeSimuleerRol_' + currentUser.uid) || 'beheerder').toLowerCase()
    : echteRol;
  heeftSchoolbredeToegang = SCHOOLBREDE_ROLLEN.includes(huidigeRol);

  targetUserId = params.get('beheerUid') || currentUser.uid;
  beheerKlasLabel = params.get('klas') || '';
  beheerKlasId = params.get('klasId') || beheerKlasLabel || '';
  beheerNaamLabel = params.get('naam') || '';
  if (heeftSchoolbredeToegang) return;

  const email = String(currentUser.email || '').toLowerCase();
  const snaps = await Promise.all([
    getDocs(query(collection(db, 'klasleerkrachten'), where('leerkracht_uids', 'array-contains', currentUser.uid))),
    email ? getDocs(query(collection(db, 'klasleerkrachten'), where('leerkracht_emails', 'array-contains', email))) : Promise.resolve({ docs: [] })
  ]);
  const eigenKlassen = new Set();
  snaps.forEach(snap => snap.docs.forEach(d => {
    const item = d.data() || {};
    if (item.actief === false || String(item.schooljaar || schooljaar) !== schooljaar) return;
    const klas = String(item.klas || item.klasId || '').trim();
    if (klas) eigenKlassen.add(klas);
  }));

  // Een klasleerkracht werkt altijd in het eigen document. Parameters voor een
  // andere leerkracht of klas worden genegeerd, ook bij een handmatig aangepaste URL.
  targetUserId = currentUser.uid;
  const gevraagdeKlas = beheerKlasId || beheerKlasLabel;
  const eigenKlas = eigenKlassen.has(gevraagdeKlas)
    ? gevraagdeKlas
    : [...eigenKlassen].sort(vergelijkKlassen)[0] || '';
  beheerKlasId = eigenKlas;
  beheerKlasLabel = eigenKlas;
  beheerNaamLabel = '';
}

let leerkrachtData = {
  leerlingen: [],
  weekKolommen: {},
  dagKolommen: {},
  weekDatums: {},
  huistakenWeek: {},
  huistakenDag: {}
};

const statusOpties = ["op tijd", "te laat", "onvolledig", "niet gemaakt", "ziek", "geen"];
const kleuren = {
  "op tijd": "op-tijd", "te laat": "te-laat", "onvolledig": "onvolledig",
  "niet gemaakt": "niet-gemaakt", "ziek": "ziek", "geen": "", "niet-aanwezig": "niet-aanwezig"
};
const chartKleuren = {
  "op tijd": "#c8f7c5", "te laat": "#ffe0b3",
  "onvolledig": "#fff9c4", "niet gemaakt": "#f8d7da", "ziek": "#d0e7ff",
  "geen": "#f0f0f0"
};
const dagNamen = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
function naamKey(naam){
  const woorden = String(naam || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return woorden.sort().join('|');
}
function leerlingNaamSchoolbeheer(s) {
  const first = (s.firstName || s.first || s.voornaam || '').trim();
  const last = (s.lastName || s.last || s.achternaam || '').trim();
  const direct = (s.naam || s.name || s.fullName || s.volledigeNaam || '').trim();
  if (first && last) return `${last}, ${first}`;
  if (first || last) return first || last;
  return direct;
}
function isActieveSchoolbeheerLeerling(s) {
  return leerlingActief(s,schooljaar);
}
function isSchoolbeheerLeerling(leerling) {
  return Boolean(leerling?.schoolbeheerId || String(leerling?.id || '').startsWith('schoolbeheer_'));
}
function naamHeeftAchternaamVoorop(naam) {
  return String(naam || '').includes(',');
}
function dedupeLeerlingenOpNaam(leerlingen) {
  const perNaam = new Map();
  (leerlingen || []).forEach(leerling => {
    const key = naamKey(leerling.naam);
    if (!key) return;
    const bestaande = perNaam.get(key);
    if (!bestaande) {
      perNaam.set(key, leerling);
      return;
    }
    if (isSchoolbeheerLeerling(bestaande) && !isSchoolbeheerLeerling(leerling)) {
      perNaam.set(key, leerling);
    } else if (
      isSchoolbeheerLeerling(bestaande)
      && isSchoolbeheerLeerling(leerling)
      && !naamHeeftAchternaamVoorop(bestaande.naam)
      && naamHeeftAchternaamVoorop(leerling.naam)
    ) {
      perNaam.set(key, leerling);
    }
  });
  return [...perNaam.values()];
}

// --- HELPERS VOOR DOCREF & BASISDOC ---
const getDocRef = () => doc(db, "leerkrachten", targetUserId || currentUser.uid);

function schooljaarVanDatum(datum) {
  const match = String(datum || '').match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (!match) return '';
  const jaar = Number(match[1]);
  const maand = Number(match[2]);
  const start = maand >= 8 ? jaar : jaar - 1;
  return `${start}-${start + 1}`;
}

function detecteerInhoudSchooljaar(data) {
  const datums = [];
  Object.values(data.weekDatums || {}).forEach(periode => {
    if (periode && typeof periode === 'object') datums.push(...Object.values(periode));
  });
  Object.values(data.dagKolommen || {}).forEach(periode => {
    if (Array.isArray(periode)) datums.push(...periode);
    else if (periode && typeof periode === 'object') datums.push(...Object.keys(periode));
  });
  return datums.map(schooljaarVanDatum).find(Boolean) || String(data.schooljaar || '');
}

function maakHuistakenArchief(data) {
  return {
    leerlingen: data.leerlingen || [],
    weekKolommen: data.weekKolommen || {},
    dagKolommen: data.dagKolommen || {},
    weekDatums: data.weekDatums || {},
    huistakenWeek: data.huistakenWeek || {},
    huistakenDag: data.huistakenDag || {},
    bewaardOp: new Date().toISOString()
  };
}

// Zet bij een nieuw schooljaar automatisch ook de oude weken, dagen en
// registraties in het archief. Vroeger werd alleen het jaartal aangepast,
// waardoor de inhoud van twee schooljaren door elkaar bleef staan.
async function ensureLeerkrachtDocExists() {
  const ref = getDocRef();
  const snap = await getDoc(ref);
  const bestaandeData = snap.exists() ? snap.data() : {};
  const inhoudSchooljaar = detecteerInhoudSchooljaar(bestaandeData);
  const heeftOudeInhoud = snap.exists() && inhoudSchooljaar && inhoudSchooljaar !== schooljaar;

  await setDoc(ref, {
    eigenaar_uid: currentUser.uid,
    eigenaar_email: currentUser.email || "",
    klas: beheerKlasId || beheerKlasLabel || "",
    klasNaam: beheerKlasLabel || beheerKlasId || "",
    schooljaar,
    ...(heeftOudeInhoud ? {
      archiefHuistaken: {
        ...(bestaandeData.archiefHuistaken || {}),
        [inhoudSchooljaar.replace(/[^a-z0-9]+/gi, "_")]: maakHuistakenArchief(bestaandeData)
      },
      leerlingen: [],
      weekKolommen: { 1: [], 2: [], 3: [] },
      dagKolommen: { 1: [], 2: [], 3: [] },
      weekDatums: {},
      huistakenWeek: {},
      huistakenDag: {},
      huistakenSignalen: {},
      huistakenSignalenSchooljaar: schooljaar
    } : {}),
    ...(snap.exists() ? {} : {
      weekKolommen: { 1: [], 2: [], 3: [] },
      dagKolommen:  { 1: [], 2: [], 3: [] },
      weekDatums:   {},
      huistakenWeek: {},
      huistakenDag:  {}
    })
  }, { merge: true });
}

/** Robuuste uitleesfuncties die zowel array- als object-vorm aankunnen */
function getWeekKolommenArray(periode) {
  const raw = leerkrachtData.weekKolommen?.[periode];
  if (Array.isArray(raw)) return [...raw].sort((a,b)=>a-b);
  if (raw && typeof raw === 'object') return Object.keys(raw).map(Number).sort((a,b)=>a-b);
  return [];
}
function getDagKolommenArray(periode) {
  const raw = leerkrachtData.dagKolommen?.[periode];
  if (Array.isArray(raw)) return [...raw].sort();
  if (raw && typeof raw === 'object') return Object.keys(raw).sort();
  return [];
}

/** Detecteer en migreer oude object-vorm naar array-vorm (éénmalig per sessie) */
async function migrateKolommenIfNeeded(data) {
  if (kolomMigratieUitgevoerd) return;
  const updates = {};
  for (const periode of [1,2,3]) {
    const dagRaw = data.dagKolommen?.[periode];
    if (dagRaw && !Array.isArray(dagRaw) && typeof dagRaw === 'object') {
      updates[`dagKolommen.${periode}`] = Object.keys(dagRaw).sort();
    }
    const weekRaw = data.weekKolommen?.[periode];
    if (weekRaw && !Array.isArray(weekRaw) && typeof weekRaw === 'object') {
      updates[`weekKolommen.${periode}`] = Object.keys(weekRaw).map(Number).sort((a,b)=>a-b);
    }
  }
  if (Object.keys(updates).length > 0) {
    await updateDoc(getDocRef(), updates);
    kolomMigratieUitgevoerd = true;
  }
}
function updateBeheerHeader() {
  const ondertitel = document.querySelector('.header .ondertitel');
  if (!ondertitel) return;
  if (targetUserId && currentUser && targetUserId !== currentUser.uid) {
    const delen = ['Schooloverzicht'];
    if (beheerKlasLabel) delen.push(beheerKlasLabel);
    if (beheerNaamLabel) delen.push(beheerNaamLabel);
    ondertitel.textContent = delen.join(' - ');
  } else {
    ondertitel.textContent = 'Dashboard huistaken';
  }
}


// --- KLASSENNAVIGATIE voor zorg/directie-rollen ---
async function laadKlassenNavigatie() {
  try {
    if (!heeftSchoolbredeToegang) return;  // Klasleerkracht: geen navigatiebalk

    // Haal alle klassen op uit klasleerkrachten
    const snap = await getDocs(collection(db, 'klasleerkrachten'));
    const klassen = [];
    snap.forEach(d => {
      const data = d.data();
      // Filter op huidig schooljaar
      if (data.actief === false) return;
      if (String(data.schooljaar || schooljaar) !== schooljaar) return;
      const klasId = (data.klas || '').trim();
      const uid = Array.isArray(data.leerkracht_uids) ? data.leerkracht_uids[0] : null;
      const naam = data.klasNaam || klasId;
      if (klasId && uid) klassen.push({ klasId, uid, naam });
    });

    if (klassen.length < 2) return;
    klassen.sort((a, b) => vergelijkKlassen(a.klasId,b.klasId));

    const nav = document.getElementById('klassennavigatie');
    const knoppen = document.getElementById('klassennavigatie-knoppen');
    if (!nav || !knoppen) return;

    knoppen.innerHTML = '';
    // Actieve klas = beheerKlasId uit URL, of als we onze eigen klas bekijken: leeg
    const actieveKlas = beheerKlasId || beheerKlasLabel;

    klassen.forEach(({ klasId, uid, naam }) => {
      const btn = document.createElement('button');
      btn.className = 'klasnav-knop' + (klasId === actieveKlas ? ' actief' : '');
      btn.textContent = naam;
      btn.title = `Ga naar klas ${naam}`;
      btn.addEventListener('click', () => {
        const p = new URLSearchParams(window.location.search);
        p.set('beheerUid', uid);
        p.set('klas', klasId);
        p.set('klasId', klasId);
        p.delete('naam');
        window.location.href = `dashboard.html?${p.toString()}`;
      });
      knoppen.appendChild(btn);
    });

    nav.style.display = 'block';
  } catch (err) {
    console.warn('Klassennavigatie laden mislukt:', err);
  }
}

async function bepaalDashboardKlas() {
  if (beheerKlasId || beheerKlasLabel) return beheerKlasId || beheerKlasLabel;
  const email = (currentUser.email || '').toLowerCase();
  const gevonden = [];
  try {
    const uidQuery = query(collection(db, "klasleerkrachten"), where("leerkracht_uids", "array-contains", targetUserId || currentUser.uid));
    const emailQuery = query(collection(db, "klasleerkrachten"), where("leerkracht_emails", "array-contains", email));
    const snaps = await Promise.all([getDocs(uidQuery), getDocs(emailQuery)]);
    snaps.forEach(snap => snap.forEach(d => {
      const item = d.data();
      if (String(item.schooljaar || schooljaar) === schooljaar && item.klas) {
        gevonden.push(String(item.klas).trim());
      }
    }));
  } catch (err) {
    console.warn("Klas zoeken voor dashboard mislukt", err);
  }
  gevonden.sort(vergelijkKlassen);
  beheerKlasId = gevonden[0] || '';
  return beheerKlasId;
}

async function laadLeerlingenUitSchoolbeheerVoorDashboard() {
  const klas = await bepaalDashboardKlas();
  if (!klas) return 0;
  try {
    const groep = schoolbeheerGroepVoorKlas(klas);
    let groepSnap = null;
    if (groep) {
      try {
        groepSnap = await getDoc(doc(db, "schoolbeheer_groepen", `${schooljaar}_${groep}`));
      } catch (err) {
        // Een gewone klasleerkracht mag een nog niet aangemaakt groepsdocument
        // niet altijd opvragen. Dat mag de geldige klaslijst op de bestaande
        // locatie niet blokkeren.
        console.info("Groepsklaslijst niet beschikbaar; bestaande klaslijst wordt gebruikt.", err);
      }
    }
    let bronLeerlingen;
    const centraleSnap=await getDoc(doc(db, "schoolbeheer", schooljaar, "klassen", klas));
    if(centraleSnap.exists()) {
      bronLeerlingen=centraleSnap.data().leerlingen||[];
    } else if (groepSnap?.exists()) {
      // De huidige Schoolbeheer-app bewaart de klaslijsten per graadgroep.
      // Ook een lege klaslijst is hier een geldige, leidende lijst.
      bronLeerlingen = groepSnap.data().klassen?.[klas]?.leerlingen || [];
    } else {
      // Compatibiliteit met klaslijsten die nog op de vroegere locatie staan.
      const oudSnap = await getDoc(doc(db, "schoolbeheer", schooljaar, "klassen", klas));
      if (!oudSnap.exists()) return 0;
      bronLeerlingen = oudSnap.data().leerlingen || [];
    }
    const bestaandeLeerlingen = dedupeLeerlingenOpNaam(leerkrachtData.leerlingen || []);
    const bestaande = new Map(bestaandeLeerlingen.map(l => [naamKey(l.naam), l]));
    const leerlingen = [];
    let aantalNieuwe = 0;
    bronLeerlingen.filter(isActieveSchoolbeheerLeerling).forEach(s => {
      const naam = leerlingNaamSchoolbeheer(s);
      const key = naamKey(naam);
      if (!naam) return;
      if (bestaande.has(key)) {
        const bestaand = bestaande.get(key);
        leerlingen.push({
          ...bestaand,
          naam,
          schoolbeheerId: s.id || bestaand.schoolbeheerId || '',
          schooljaar,
          klas,
          startDatum: s.start || bestaand.startDatum || `${schooljaar.slice(0,4)}-09-01`,
          eindDatum: s.end || `${schooljaar.slice(5,9)}-06-30`
        });
        return;
      }
      aantalNieuwe += 1;
      leerlingen.push({
        id: `schoolbeheer_${klas}_${s.id || key.replace(/[^a-z0-9]+/g, "_")}`,
        naam,
        schoolbeheerId: s.id || '',
        schooljaar,
        klas,
        startDatum: s.start || `${schooljaar.slice(0,4)}-09-01`,
        eindDatum: s.end || `${schooljaar.slice(5,9)}-06-30`
      });
    });
    leerlingen.sort((a,b)=>a.naam.localeCompare(b.naam,'nl'));

    // Schoolbeheer is de bron van waarheid voor de gekozen klas en het huidige
    // schooljaar. Zo blijven leerlingen uit een vroegere klas of een oud
    // schooljaar niet in het huistakenoverzicht van deze leerkracht staan.
    const lijstGewijzigd = JSON.stringify(leerlingen) !== JSON.stringify(bestaandeLeerlingen);
    if (!lijstGewijzigd) return 0;
    leerkrachtData.leerlingen = leerlingen;
    await setDoc(getDocRef(), { leerlingen, schooljaar, klas: klas || '' }, { merge: true });
    return aantalNieuwe;
  } catch (err) {
    console.warn("Leerlingen uit schoolbeheer laden voor dashboard mislukt", err);
    return 0;
  }
}

function toonDashboardLaadstandVoorModus(modus) {
  if (!modus) return;
  const keuze = document.getElementById('modus-keuzescherm');
  const content = document.getElementById('content');
  const titel = document.getElementById('weergave-titel');
  const tabel = document.getElementById('tabelContainer');
  const btnTerug = document.getElementById('btnTerugNaarKeuze');
  if (keuze) keuze.style.display = 'none';
  if (content) content.style.display = 'block';
  if (btnTerug) btnTerug.style.display = '';
  if (titel && !titel.textContent.trim()) titel.textContent = `Huistakenoverzicht per ${modus} laden...`;
  if (tabel && !tabel.textContent.trim()) {
    tabel.innerHTML = '<div class="directe-laadmelding">De lijst met leerlingen wordt geladen...</div>';
  }
}

// --- INIT & AUTH ---
document.addEventListener('DOMContentLoaded', () => {
  const startParams = new URLSearchParams(window.location.search);
  toonDashboardLaadstandVoorModus(startParams.get('modus'));
  onAuthStateChanged(auth, async (user) => {
    if (user) {
      currentUser = user;
      const params = new URLSearchParams(window.location.search);
      await bepaalDashboardToegang(params);
      huidigeModus = params.get('modus') || null;
      window.huidigeModus = huidigeModus;
      toonDashboardLaadstandVoorModus(huidigeModus);
      if (targetUserId === currentUser.uid) await ensureLeerkrachtDocExists();
      updateBeheerHeader();   // verzeker dat basisdoc bestaat (klaslijst blijft ongewijzigd)
      await laadKlassenNavigatie();
      setupEventListeners();
      koppelDataEnRender();
    } else {
      window.location.href = 'index.html';
    }
  });
});

function setupEventListeners() {
  document.getElementById('logoutBtn').addEventListener('click', () => signOut(auth));
  document.getElementById('wijzigWachtwoordBtn').addEventListener('click', wijzigWachtwoord);
  document.getElementById('nieuwSchooljaarBtn').addEventListener('click', startNieuwSchooljaar);
  const gedragKnop = document.querySelector('button.gedrag');
  if (gedragKnop) gedragKnop.onclick = () => {
    window.location.href = 'gedragsopvolging.html' + window.location.search;
  };
  document.getElementById('kiesModusWeek').addEventListener('click', () => setModus('week'));
  document.getElementById('kiesModusDag').addEventListener('click', () => setModus('dag'));
  document.getElementById('wisselModusBtn').addEventListener('click', wisselModus);
  // NIEUW: terug-knop naar keuzescherm (toont weer Per Week / Per Dag / Gedrag / Klasbeheer)
  const btnTerug = document.getElementById('btnTerugNaarKeuze');
  if (btnTerug) {
    btnTerug.addEventListener('click', () => {
      huidigeModus = null;
      updateUIModus();
      // Scroll terug naar boven zodat je het keuzescherm goed ziet
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  document.getElementById('addLeerlingBtn').addEventListener('click', voegLeerlingToe);
  const periodeSelect = document.getElementById('rapportperiode');
  const params = new URLSearchParams(window.location.search);
  const bewaardePeriode =
    params.get('periode')
    || localStorage.getItem(`dashboardRapportperiode_${targetUserId || currentUser?.uid || "eigen"}`)
    || localStorage.getItem('dashboardRapportperiode_laatst');
  if (bewaardePeriode && [...periodeSelect.options].some(o => o.value === bewaardePeriode)) {
    periodeSelect.value = bewaardePeriode;
    localStorage.setItem(`dashboardRapportperiode_${targetUserId || currentUser?.uid || "eigen"}`, periodeSelect.value);
    localStorage.setItem('dashboardRapportperiode_laatst', periodeSelect.value);
  }
  periodeSelect.addEventListener('change', () => {
    localStorage.setItem(`dashboardRapportperiode_${targetUserId || currentUser?.uid || "eigen"}`, periodeSelect.value);
    localStorage.setItem('dashboardRapportperiode_laatst', periodeSelect.value);
    renderHoofdweergave();
  });
  document.getElementById('toonOverzichtBtn').addEventListener('click', toonKlasOverzicht);
  document.getElementById('printOverzichtBtn').addEventListener('click', () => window.print());
  document.getElementById('printAlleLeerlingenBtn').addEventListener('click', genereerBulkPdf);
}

// --- DATA & RENDERING ---
function koppelDataEnRender() {
  const docRef = getDocRef();
  onSnapshot(docRef, async (docSnap) => {
    const data = docSnap.exists() ? docSnap.data() : {};
    leerkrachtData = {
      leerlingen: data.leerlingen || [],
      weekKolommen: data.weekKolommen || {},
      dagKolommen: data.dagKolommen || {},
      weekDatums: data.weekDatums || {},
      huistakenWeek: data.huistakenWeek || {},
      huistakenDag: data.huistakenDag || {}
    };
    await migrateKolommenIfNeeded(data);
    initializeerDataStructuur();
    if (!schoolbeheerSyncGedaan) {
      schoolbeheerSyncGedaan = true;
      await laadLeerlingenUitSchoolbeheerVoorDashboard();
    }
    await bewaarHuistakenSignalenAlsGewijzigd(data.huistakenSignalen || {});
    updateUIModus();
  });
}

function initializeerDataStructuur() {
  for (const periode of [1, 2, 3]) {
    if (!leerkrachtData.weekKolommen[periode]) leerkrachtData.weekKolommen[periode] = [];
    if (!leerkrachtData.dagKolommen[periode]) leerkrachtData.dagKolommen[periode] = [];
    if (!leerkrachtData.weekDatums[periode]) leerkrachtData.weekDatums[periode] = {};
  }
}

let laatsteTabelWeergave = '';

function renderHoofdweergave() {
  if (!huidigeModus) return;
  const container = document.getElementById('tabelContainer');
  const periode = document.getElementById('rapportperiode').value;
  const kolommen = huidigeModus === 'week' ? getWeekKolommenArray(periode) : getDagKolommenArray(periode);
  const weergave = JSON.stringify([getDocRef().path, huidigeModus, periode, kolommen]);
  const naarLaatsteKolom = weergave !== laatsteTabelWeergave;
  const vorigeScrollLeft = container.scrollLeft;
  const vorigeScrollTop = container.scrollTop;
  prepareDataForDetailPages();
  document.getElementById('weergave-titel').textContent = `Huistakenoverzicht per ${huidigeModus}`;
  try {
    if (huidigeModus === 'week') renderTabelWeek();
    else renderTabelDag();
    // Pas na de opbouw van tabel en schuifbalken is de volledige breedte bekend.
    container.scrollLeft = naarLaatsteKolom ? container.scrollWidth : vorigeScrollLeft;
    container.scrollTop = naarLaatsteKolom ? 0 : vorigeScrollTop;
    laatsteTabelWeergave = weergave;
  } catch (e) {
    console.error(e);
    document.getElementById("tabelContainer").innerHTML =
      `<p style="color:#a00">Er is iets misgelopen bij het laden. Herlaad de pagina of probeer opnieuw.</p>`;
  }
}

function prepareDataForDetailPages() {
  localStorage.setItem('detailPaginaData', JSON.stringify({
    ...leerkrachtData,
    huidigeModus,
    huidigePeriode: document.getElementById("rapportperiode").value,
    dashboardReturnUrl: `dashboard.html${window.location.search || ''}`
  }));
}

// --- MODUS BEHEER ---
function setModus(modus) {
  huidigeModus = modus;
  window.huidigeModus = huidigeModus;
  // AANGEPAST: niet meer in localStorage bewaren, zodat elke terugkeer naar dashboard
  // opnieuw start bij het keuzescherm.
  updateUIModus();
}
function wisselModus() { setModus(huidigeModus === 'week' ? 'dag' : 'week'); }

function updateUIModus() {
  const isModusGekozen = !!huidigeModus;
  window.huidigeModus = huidigeModus;
  document.getElementById('modus-keuzescherm').style.display = isModusGekozen ? 'none' : 'block';
  document.getElementById('content').style.display = isModusGekozen ? 'block' : 'none';
  // Terug-knop in header enkel tonen wanneer een weergave actief is
  const btnTerug = document.getElementById('btnTerugNaarKeuze');
  if (btnTerug) btnTerug.style.display = isModusGekozen ? '' : 'none';
  if (isModusGekozen) {
    document.getElementById('wisselModusBtn').textContent = `Wissel naar weergave per ${huidigeModus === 'week' ? 'dag' : 'week'}`;
    renderHoofdweergave();
  }
}

// --- TABEL RENDERING ---
function renderTabelWeek() {
  const periode = document.getElementById("rapportperiode").value;
  const weekKolommen = getWeekKolommenArray(periode);
  const container = document.getElementById("tabelContainer");

  if (leerkrachtData.leerlingen.length === 0) {
    container.innerHTML = "<p>Voeg een leerling toe om te beginnen.</p>";
    return;
  }

  const headHTML = weekKolommen.map(weekNum => {
    const datum = leerkrachtData.weekDatums[periode]?.[weekNum] || '';
    return `<th>
      Week ${weekNum} <button class="kolom-verwijder-knop" onclick="window.verwijderWeekKolom('${periode}', ${weekNum})">X</button><br>
      <input type="date" value="${datum}" onchange="window.updateWeekDatum('${periode}', ${weekNum}, this.value)">
    </th>`;
  }).join('');

  const bodyHTML = leerkrachtData.leerlingen.sort((a, b) => a.naam.localeCompare(b.naam)).map(leerling => {
    const weekData = leerkrachtData.huistakenWeek[leerling.id]?.[periode] || {};
    let rowHTML = `<tr>${createLeerlingCelHTML(leerling)}`;
    rowHTML += weekKolommen.map(weekNum => {
      if (leerling.startWeek && weekNum < leerling.startWeek) {
        return `<td><div class="status-cel niet-aanwezig">Niet aanwezig</div></td>`;
      }
      const datum = leerkrachtData.weekDatums[periode]?.[weekNum] || '';
      if (leerlingNietAanwezigOpDatum(leerling, datum)) {
        return `<td><div class="status-cel niet-aanwezig">Niet aanwezig</div></td>`;
      }
      const data = weekData[weekNum] || { status: 'op tijd', opmerking: '' };
      return `<td>${createStatusCelHTML(leerling.id, periode, weekNum, data, 'week')}</td>`;
    }).join('');
    return rowHTML + '<td></td></tr>';
  }).join('');

  container.innerHTML = `
    <table>
      <thead><tr><th>Leerling</th>${headHTML}<th><button class="kolom-toevoegen-knop" onclick="window.voegWeekKolomToe('${periode}')">+</button></th></tr></thead>
      <tbody>${bodyHTML}</tbody>
    </table>`;
    ensureFixedBottomScroller(); 
    if (window.__fixedScrollUpdate) window.__fixedScrollUpdate();
    setupBottomHScroll();
}


function renderTabelDag() {
  const periode = document.getElementById("rapportperiode").value;
  const dagKolommen = getDagKolommenArray(periode);
  const container = document.getElementById("tabelContainer");

  if (leerkrachtData.leerlingen.length === 0) {
    container.innerHTML = "<p>Voeg een leerling toe om te beginnen.</p>";
    return;
  }

  const headHTML = dagKolommen.map(datum => {
    const dagNaam = dagNamen[new Date(datum + 'T12:00:00').getDay()];
    return `<th>
      <span>${dagNaam.toUpperCase()}</span>
      <input type="date" value="${datum}" onchange="window.updateDagDatum('${periode}', '${datum}', this.value)">
      <button class="kolom-verwijder-knop" onclick="window.verwijderDagKolom('${periode}', '${datum}')">X</button>
    </th>`;
  }).join('');

  const bodyHTML = leerkrachtData.leerlingen
    .sort((a, b) => a.naam.localeCompare(b.naam))
    .map(leerling => {
      const dagData = leerkrachtData.huistakenDag[leerling.id]?.[periode] || {};
      let rowHTML = `<tr>${createLeerlingCelHTML(leerling)}`;
      rowHTML += dagKolommen.map(datum => {
        if (leerling.startDatum && datum < leerling.startDatum) {
          return `<td><div class="status-cel niet-aanwezig">Niet aanwezig</div></td>`;
        }
        if (leerlingNietAanwezigOpDatum(leerling, datum)) {
          return `<td><div class="status-cel niet-aanwezig">Niet aanwezig</div></td>`;
        }
        const data = dagData[datum] || { status: 'op tijd', opmerking: '' };
        return `<td>${createStatusCelHTML(leerling.id, periode, datum, data, 'dag')}</td>`;
      }).join('');
      return rowHTML + '<td></td></tr>';
    }).join('');

  // + knop om eenvoudig nieuwe dag toe te voegen
  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Leerling</th>
          ${headHTML}
          <th>
            <button class="kolom-toevoegen-knop" title="Nieuwe dag toevoegen" onclick="window.openDagToevoegen('${periode}')">+</button>
          </th>
        </tr>
      </thead>
      <tbody>${bodyHTML}</tbody>
    </table>`;
    ensureFixedBottomScroller(); 
    if (window.__fixedScrollUpdate) window.__fixedScrollUpdate();
    setupBottomHScroll();
}

// --- HULP FUNCTIES ---
function leerlingNietAanwezigOpDatum(leerling, datum) {
  if (!datum) return false;
  if (leerling.startDatum && datum < leerling.startDatum) return true;
  if (leerling.eindDatum && datum > leerling.eindDatum) return true;
  return false;
}
function createLeerlingCelHTML(leerling) {
  const periode = document.getElementById("rapportperiode")?.value || '';
  const query = new URLSearchParams({
    naam: leerling.naam,
    modus: huidigeModus || '',
    periode
  });
  return `<td><div class="leerling-cel">
    <span class="leerling-naam" title="${leerling.naam}"><a href="leerling.html?${query.toString()}">${leerling.naam}</a></span>
    <button class="verwijder-knop" onclick="window.verwijderLeerling('${leerling.id}')" title="Verwijder ${leerling.naam}"><svg viewBox="0 0 16 16"><path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5Zm2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5Zm3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0V6Z"/><path d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1v1ZM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4H4.118ZM2.5 3V2h11v1h-11Z"/></svg></button>
  </div></td>`;
}

function createStatusCelHTML(leerlingId, periode, identifier, data, modus) {
  const status = data.status;
  const className = kleuren[status] || '';
  const optionsHTML = statusOpties.map(optie => {
    const isSelected = (optie === status) ? 'selected' : '';
    const optionClassName = kleuren[optie] || '';
    return `<option value="${optie}" class="${optionClassName}" ${isSelected}>${optie}</option>`;
  }).join('');
  const params = JSON.stringify({ leerlingId, periode, identifier, modus });
  const onchangeAttr = `window.updateStatus(${params}, this.value)`;
  const selectHTML = `<select class="${className}" onchange="${onchangeAttr.replace(/"/g, '&quot;')}">${optionsHTML}</select>`;
  let opmerkingHTML = '';
  if (['te laat', 'onvolledig', 'niet gemaakt'].includes(status)) {
    const titel = data.opmerking ? `Opmerking: ${data.opmerking}` : 'Voeg opmerking toe';
    opmerkingHTML = `<span class="opmerking-icoon" title="${titel}" onclick='window.bewerkOpmerking(${params})'>💬</span>`;
  }
  return `<div class="status-cel">${selectHTML}${opmerkingHTML}</div>`;
}

// --- DATA MANIPULATIE ---
async function sendUpdate(payload) {
  await setDoc(getDocRef(), payload, { merge: true });
  await bewaarHuistakenSignalen();
}

function berekenHuistakenSignalen() {
  const signalen = {};
  const probleemStatussen = ["te laat", "onvolledig", "niet gemaakt"];
  const MIN_PROBLEMEN_PER_PERIODE = 2;
  (leerkrachtData.leerlingen || []).forEach(leerling => {
    const perPeriode = {};
    for (const [bronNaam, bron] of Object.entries({week: leerkrachtData.huistakenWeek || {}, dag: leerkrachtData.huistakenDag || {}})) {
      const leerlingData = bron[leerling.id] || {};
      Object.entries(leerlingData).forEach(([periode, periodeData]) => {
        perPeriode[periode] ||= { totaal: 0, statussen: new Set(), bron: new Set() };
        Object.values(periodeData || {}).forEach(cel => {
          if (cel?.status && probleemStatussen.includes(cel.status)) {
            perPeriode[periode].totaal++;
            perPeriode[periode].statussen.add(cel.status);
            perPeriode[periode].bron.add(bronNaam);
          }
        });
      });
    }
    const probleemPeriodes = Object.entries(perPeriode)
      .filter(([,info]) => info.totaal >= MIN_PROBLEMEN_PER_PERIODE)
      .map(([periode, info]) => ({ periode, totaal: info.totaal, statussen: [...info.statussen] }))
      .sort((a,b)=>String(a.periode).localeCompare(String(b.periode), 'nl', { numeric: true }));
    if (probleemPeriodes.length >= 2) {
      signalen[naamKey(leerling.naam)] = {
        leerlingId: leerling.id,
        naam: leerling.naam,
        melding: "Deze leerling was doorheen het schooljaar regelmatig niet volledig in orde met huistaken en/of lessen. Blijft een aandachtspunt voor opvolging.",
        probleemPeriodes,
        schooljaar
      };
    }
  });
  return signalen;
}

async function bewaarHuistakenSignalen() {
  try {
    await setDoc(getDocRef(), { huistakenSignalen: berekenHuistakenSignalen(), huistakenSignalenSchooljaar: schooljaar }, { merge: true });
  } catch (err) {
    console.warn("Huistaken-signalen bewaren mislukt", err);
  }
}

async function bewaarHuistakenSignalenAlsGewijzigd(bestaandeSignalen) {
  const nieuweSignalen = berekenHuistakenSignalen();
  if (JSON.stringify(nieuweSignalen) === JSON.stringify(bestaandeSignalen || {})) return;
  try {
    await setDoc(getDocRef(), { huistakenSignalen: nieuweSignalen, huistakenSignalenSchooljaar: schooljaar }, { merge: true });
  } catch (err) {
    console.warn("Huistaken-signalen bijwerken mislukt", err);
  }
}

window.updateStatus = async (params, nieuweStatus) => {
  const { leerlingId, periode, identifier, modus } = params;
  const dataKey = modus === 'week' ? 'huistakenWeek' : 'huistakenDag';

  // Huidige opmerking ophalen (indien aanwezig)
  const currentCell = leerkrachtData[dataKey]?.[leerlingId]?.[periode]?.[identifier] || {};
  const currentOpmerking = currentCell.opmerking || '';

  // Als status 'op tijd' is en er geen opmerking is: veld verwijderen om ruimte te besparen
  if (nieuweStatus === 'op tijd' && !currentOpmerking) {
    const payload = { [dataKey]: { [leerlingId]: { [periode]: { [identifier]: deleteField() } } } };
    await sendUpdate(payload);
    return;
  }

  // Voor alle andere statussen: opslaan (met opmerking indien nodig)
  const isCommentStatus = ['te laat', 'onvolledig', 'niet gemaakt'].includes(nieuweStatus);
  const cellDataPayload = { status: nieuweStatus, opmerking: isCommentStatus ? currentOpmerking : '' };

  const finalPayload = {
    [dataKey]: { [leerlingId]: { [periode]: { [identifier]: cellDataPayload } } }
  };
  await sendUpdate(finalPayload);
};


window.bewerkOpmerking = async (params) => {
  const { leerlingId, periode, identifier, modus } = params;
  const dataKey = modus === 'week' ? 'huistakenWeek' : 'huistakenDag';
  const currentCell = leerkrachtData[dataKey]?.[leerlingId]?.[periode]?.[identifier] || {};
  const huidigeStatus = currentCell.status || 'op tijd';
  const currentOpmerking = currentCell.opmerking || '';

  const nieuweOpmerking = prompt("Voer hier de opmerking in:", currentOpmerking);
  if (nieuweOpmerking === null) return;

  // Opmerking leeg + status 'op tijd'  => hele cel schrappen
  if (!nieuweOpmerking && huidigeStatus === 'op tijd') {
    const payload = { [dataKey]: { [leerlingId]: { [periode]: { [identifier]: deleteField() } } } };
    await sendUpdate(payload);
    return;
  }

  // Anders: enkel de opmerking bijwerken
  const payload = {
    [dataKey]: { [leerlingId]: { [periode]: { [identifier]: { opmerking: nieuweOpmerking } } } }
  };
  await sendUpdate(payload);
};

window.voegWeekKolomToe = async (periode) => {
  const weekKolommen = getWeekKolommenArray(periode);
  const laatsteWeek = weekKolommen.length > 0 ? Math.max(...weekKolommen) : 0;
  await updateDoc(getDocRef(), { [`weekKolommen.${periode}`]: arrayUnion(laatsteWeek + 1) });
};

window.verwijderWeekKolom = async (periode, weekNum) => {
  if (!confirm(`Zeker dat je Week ${weekNum} wilt verwijderen?`)) return;
  const updates = {};
  updates[`weekKolommen.${periode}`] = arrayRemove(weekNum);
  updates[`weekDatums.${periode}.${weekNum}`] = deleteField();
  leerkrachtData.leerlingen.forEach(l => {
    updates[`huistakenWeek.${l.id}.${periode}.${weekNum}`] = deleteField();
  });
  await updateDoc(getDocRef(), updates);
};

window.updateWeekDatum = async (periode, weekNum, nieuweDatum) => {
  await sendUpdate({ weekDatums: { [periode]: { [weekNum]: nieuweDatum } } });
};

window.voegDagKolomToe = async (nieuweDatum, periode) => {
  if (nieuweDatum) {
    await updateDoc(getDocRef(), { [`dagKolommen.${periode}`]: arrayUnion(nieuweDatum) });
  }
};

window.openDagToevoegen = async (periode) => {
  const vandaag = new Date().toISOString().split('T')[0];
  const nieuweDatum = prompt("Nieuwe dag toevoegen (formaat: JJJJ-MM-DD):", vandaag);
  if (!nieuweDatum) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nieuweDatum)) {
    alert("Ongeldige datum. Gebruik het formaat JJJJ-MM-DD.");
    return;
  }
  await window.voegDagKolomToe(nieuweDatum, periode);
};

window.verwijderDagKolom = async (periode, datum) => {
  if (!confirm("Zeker dat je deze dag wilt verwijderen?")) return;
  const updates = {};
  updates[`dagKolommen.${periode}`] = arrayRemove(datum);
  leerkrachtData.leerlingen.forEach(l => {
    updates[`huistakenDag.${l.id}.${periode}.${datum}`] = deleteField();
  });
  await updateDoc(getDocRef(), updates);
};

window.updateDagDatum = async (periode, oudeDatum, nieuweDatum) => {
  if (oudeDatum === nieuweDatum || !nieuweDatum) return;
  const dagKolommen = getDagKolommenArray(periode);
  const newKolommen = dagKolommen.map(d => d === oudeDatum ? nieuweDatum : d).sort();
  const updates = {};
  updates[`dagKolommen.${periode}`] = newKolommen;
  leerkrachtData.leerlingen.forEach(l => {
    const dagData = leerkrachtData.huistakenDag[l.id]?.[periode]?.[oudeDatum];
    if (dagData) {
      updates[`huistakenDag.${l.id}.${periode}.${nieuweDatum}`] = dagData;
      updates[`huistakenDag.${l.id}.${periode}.${oudeDatum}`] = deleteField();
    }
  });
  await updateDoc(getDocRef(), updates);
};

window.voegLeerlingToe = async () => {
  try {
    const input = document.getElementById('nieuweLeerlingNaam');
    const naam = (input.value || '').trim();
    if (!naam) { alert('Geef een naam op.'); return; }
    if (leerkrachtData.leerlingen.some(l => naamKey(l.naam) === naamKey(naam))) {
      alert('Deze naam staat al in de lijst.');
      return;
    }

    const nieuweLeerling = { id: `id_${Date.now()}`, naam };

    if (huidigeModus === 'week') {
      const startWeek = parseInt(
        prompt(`In welke week start ${naam}? (Laat leeg of typ 1 indien vanaf begin)`),
        10
      );
      if (!isNaN(startWeek) && startWeek > 0) nieuweLeerling.startWeek = startWeek;
    } else { // huidigeModus === 'dag'
      const vandaag = new Date().toISOString().split('T')[0];
      const startDatum = prompt(`Op welke datum start ${naam}? (Formaat: JJJJ-MM-DD)`, vandaag);
      if (startDatum) nieuweLeerling.startDatum = startDatum;
    }

    await setDoc(getDocRef(), { leerlingen: arrayUnion(nieuweLeerling) }, { merge: true });
    input.value = '';
  } catch (err) {
    console.error(err);
    alert('Toevoegen mislukt. Controleer uw internetverbinding en probeer opnieuw. (Details in console)');
  }
};

window.verwijderLeerling = async (leerlingId) => {
  const leerling = leerkrachtData.leerlingen.find(l => l.id === leerlingId);
  if (!leerling) return;
  const vandaag = new Date().toISOString().split('T')[0];
  const eindDatum = prompt(`Vanaf welke datum is ${leerling.naam} niet meer in de klas?\n\nDe historiek blijft bewaard.`, leerling.eindDatum || vandaag);
  if (!eindDatum) return;

  const leerlingen = leerkrachtData.leerlingen.map(l => l.id === leerlingId ? { ...l, eindDatum } : l);
  await setDoc(getDocRef(), { leerlingen }, { merge: true });
};

// --- AUTH & BEHEER FUNCTIES ---
async function startNieuwSchooljaar() {
  const bevestiging = prompt(`Nieuw schooljaar starten voor ${schooljaar}?\n\nDe huidige dashboardgegevens worden bewaard in archiefHuistaken.${schooljaarKey}. Daarna haalt dashboard de klaslijst uit schoolbeheer.\n\nTyp NIEUW SCHOOLJAAR om te bevestigen.`);
  if (bevestiging !== 'NIEUW SCHOOLJAAR') return;
  const archief = maakHuistakenArchief(leerkrachtData);
  await setDoc(getDocRef(), {
    archiefHuistaken: { [schooljaarKey]: archief },
    leerlingen: [],
    weekKolommen: { 1: [], 2: [], 3: [] },
    dagKolommen: { 1: [], 2: [], 3: [] },
    weekDatums: {},
    huistakenWeek: {},
    huistakenDag: {},
    schooljaar
  }, { merge: true });
  schoolbeheerSyncGedaan = false;
  const toegevoegd = await laadLeerlingenUitSchoolbeheerVoorDashboard();
  alert(`Nieuw schooljaar gestart. ${toegevoegd} leerling(en) uit schoolbeheer toegevoegd. Het oude dashboard staat in het archiefveld en is niet gewist.`);
}

function wijzigWachtwoord() {
  const nieuwWachtwoord = prompt("Voer uw nieuwe wachtwoord in (min. 6 tekens).");
  if (nieuwWachtwoord && nieuwWachtwoord.length >= 6) {
    updatePassword(currentUser, nieuwWachtwoord)
      .then(() => alert("Wachtwoord is succesvol gewijzigd."))
      .catch(err => alert("Fout: " + err.message));
  } else if (nieuwWachtwoord) {
    alert("Wachtwoord te kort.");
  }
}

// --- RAPPORTAGE FUNCTIES ---
function toonKlasOverzicht() {
  const periode = document.getElementById("rapportperiode").value;

  // Telling per categorie
  const tellingTotaal = { "op tijd": 0, "te laat": 0, "onvolledig": 0, "niet gemaakt": 0, "ziek": 0 };
  // Voor top-3 per categorie
  const tellingPerStudent = { "te laat": {}, "onvolledig": {}, "niet gemaakt": {}, "ziek": {} };

  for (const leerling of leerkrachtData.leerlingen) {
    const dataBron = huidigeModus === 'week' ? leerkrachtData.huistakenWeek : leerkrachtData.huistakenDag;
    const kolommen   = huidigeModus === 'week' ? getWeekKolommenArray(periode) : getDagKolommenArray(periode);
    const leerlingData = dataBron[leerling.id]?.[periode] || {};

    kolommen.forEach(kolom => {
      if (huidigeModus === 'week' && leerling.startWeek && kolom < leerling.startWeek) return;
      if (huidigeModus === 'dag'  && leerling.startDatum && kolom < leerling.startDatum) return;

      const data = leerlingData[kolom] || { status: 'op tijd', opmerking: '' };
      if (tellingTotaal[data.status] !== undefined) tellingTotaal[data.status]++;
      if (tellingPerStudent[data.status]) {
        tellingPerStudent[data.status][leerling.naam] = (tellingPerStudent[data.status][leerling.naam] || 0) + 1;
      }
    });
  }

  const dialog      = document.getElementById('klasOverzichtDialog');
  const chartCanvas = document.getElementById('klasOverzichtChart');
  const detailsDiv  = document.getElementById('klasOverzichtText');

  // Vernietig vorige grafiek indien aanwezig
  if (klasOverzichtChartInstance) {
    klasOverzichtChartInstance.destroy();
    klasOverzichtChartInstance = null;
  }

  // Tekstuele samenvatting + top 3’s
  let detailsHTML = "<h3>Top 3 per categorie</h3>";
  for (const [status, studenten] of Object.entries(tellingPerStudent)) {
    const gesorteerd = Object.entries(studenten)
      .map(([naam, aantal]) => ({ naam, aantal }))
      .sort((a, b) => b.aantal - a.aantal);
    if (gesorteerd.length > 0) {
      const top3 = gesorteerd.slice(0, 3);
      const statusTitel = status.charAt(0).toUpperCase() + status.slice(1);
      detailsHTML += `<h4>${statusTitel}</h4><ol>`;
      top3.forEach(item => { detailsHTML += `<li>${item.naam} (${item.aantal}×)</li>`; });
      detailsHTML += `</ol>`;
    }
  }

  // NIEUW: Top 3 totaal (te laat + onvolledig + niet gemaakt)
  const probleemStatussen = ["te laat", "onvolledig", "niet gemaakt"];
  const totaalPerLeerling = {};
  probleemStatussen.forEach(st => {
    for (const [naam, aantal] of Object.entries(tellingPerStudent[st])) {
      totaalPerLeerling[naam] = (totaalPerLeerling[naam] || 0) + aantal;
    }
  });
  const topTotaal = Object.entries(totaalPerLeerling)
    .map(([naam, aantal]) => ({ naam, aantal }))
    .sort((a, b) => b.aantal - a.aantal)
    .slice(0, 3);
  if (topTotaal.length > 0) {
    detailsHTML += `<h3>Top 3 totaal (te laat + onvolledig + niet gemaakt)</h3><ol>`;
    topTotaal.forEach(item => { detailsHTML += `<li>${item.naam} (${item.aantal}×)</li>`; });
    detailsHTML += `</ol>`;
  }

  // NIEUW: compacte samenvatting met percentages
  const totaal = Object.values(tellingTotaal).reduce((a, b) => a + b, 0);
  const samenvattingLijst = ["op tijd","te laat","onvolledig","niet gemaakt","ziek"]
    .filter(key => tellingTotaal[key] > 0);
  if (samenvattingLijst.length > 0) {
    detailsHTML += "<h3>Samenvatting</h3><ul>";
    samenvattingLijst.forEach(key => {
      const pct = totaal > 0 ? Math.round((tellingTotaal[key] / totaal) * 100) : 0;
      detailsHTML += `<li><strong>${key}</strong>: ${tellingTotaal[key]} (${pct}%)</li>`;
    });
    detailsHTML += "</ul>";
  } else {
    detailsHTML += `<p>Er zijn nog geen registraties voor de gekozen weergave en periode.</p>`;
  }
  detailsDiv.innerHTML = detailsHTML;

  // Grafiek (filter '0' en verberg 'geen' indien ooit aanwezig)
  const chartKeys = ["op tijd","te laat","onvolledig","niet gemaakt","ziek"]
    .filter(k => tellingTotaal[k] > 0);
  const chartData = chartKeys.map(k => tellingTotaal[k]);
  const chartLabels = chartKeys.map(k => {
    const pct = totaal > 0 ? Math.round((tellingTotaal[k] / totaal) * 100) : 0;
    return `${k} (${pct}%)`;
  });
  const chartColors = chartKeys.map(k => chartKleuren[k]);

  klasOverzichtChartInstance = new Chart(chartCanvas.getContext('2d'), {
    type: 'pie',
    data: { labels: chartLabels, datasets: [{ data: chartData, backgroundColor: chartColors }] },
    options: { responsive: true, plugins: { legend: { position: 'bottom' } } }
  });

  // BELANGRIJK: toon de dialoog
  dialog.showModal();
}


function berekenLeerlingData(leerling, periode) {
  const telling = {};
  statusOpties.forEach(optie => telling[optie] = 0);
  const statusDetails = {"te laat": [], "onvolledig": [], "niet gemaakt": [], "ziek": []};

  if (huidigeModus === 'week') {
    const weekKolommen = getWeekKolommenArray(periode);
    const weekData = leerkrachtData.huistakenWeek[leerling.id]?.[periode] || {};
    const weekDatums = leerkrachtData.weekDatums[periode] || {};
    weekKolommen.forEach(weekNum => {
      if (leerling.startWeek && weekNum < leerling.startWeek) return;
      const data = weekData[weekNum] || { status: 'op tijd', opmerking: '' };
      if (telling[data.status] !== undefined) telling[data.status]++;
      if (statusDetails[data.status]) {
        const datumString = weekDatums[weekNum];
        const formattedDate = datumString ? `${datumString.split('-')[2]}/${datumString.split('-')[1]}` : `Week ${weekNum}`;
        const opmerking = data.opmerking ? ` (${data.opmerking})` : '';
        statusDetails[data.status].push(`${formattedDate}${opmerking}`);
      }
    });
  } else { // modus === 'dag'
    const dagKolommen = getDagKolommenArray(periode);
    const dagData = leerkrachtData.huistakenDag[leerling.id]?.[periode] || {};
    dagKolommen.forEach(datum => {
      if (leerling.startDatum && datum < leerling.startDatum) return;
      const data = dagData[datum] || { status: 'op tijd', opmerking: '' };
      if (telling[data.status] !== undefined) telling[data.status]++;
      if (statusDetails[data.status]) {
        const formattedDate = `${datum.split('-')[2]}/${datum.split('-')[1]}`;
        const opmerking = data.opmerking ? ` (${data.opmerking})` : '';
        statusDetails[data.status].push(`${formattedDate}${opmerking}`);
      }
    });
  }
  return { telling, statusDetails };
}

async function genereerBulkPdf() {
  const periode = document.getElementById("rapportperiode").value;
  const gesorteerdeLeerlingen = [...leerkrachtData.leerlingen].sort((a, b) => a.naam.localeCompare(b.naam));
  if (gesorteerdeLeerlingen.length === 0) {
    alert("Er zijn geen leerlingen om een rapport voor te genereren.");
    return;
  }

  const progressDialog = document.getElementById('progressDialog');
  const progressBar = document.getElementById('progressBar');
  const progressText = document.getElementById('progressText');
  progressDialog.showModal();

  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF('p', 'mm', 'a4');
  const container = document.getElementById('pdf-render-container');

  // Schoollogo één keer vooraf inladen om als voettekst op elke pagina te plaatsen.
  // Als het bestand niet bestaat, wordt gewoon geen voettekst getoond.
  let logoDataUrl = null;
  let logoRatio = 1; // breedte / hoogte
  try {
    logoDataUrl = await new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        logoRatio = img.naturalWidth / img.naturalHeight || 1;
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('logo niet gevonden'));
      img.src = 'afbeeldingen/schoollogo.png';
      // Time-out zodat we niet eindeloos blijven wachten
      setTimeout(() => reject(new Error('logo timeout')), 2000);
    });
  } catch (e) {
    console.info('Schoollogo niet beschikbaar, PDF wordt zonder voettekst gemaakt.');
  }

  for (let i = 0; i < gesorteerdeLeerlingen.length; i++) {
    const leerling = gesorteerdeLeerlingen[i];

    const { telling, statusDetails } = berekenLeerlingData(leerling, periode);

    // Kleuren per status (zelfde als chart)
    const statusKleurenRand = {
      'op tijd': '#9ec4a3',
      'te laat': '#e8b87a',
      'onvolledig': '#ddd08c',
      'niet gemaakt': '#d99090',
      'ziek': '#a0c2e0',
      'geen': '#c0c0c0'
    };

    // Bouw de samenvatting op als visuele kaarten per status
    let samenvattingHTML = `<h3 style="margin:0 0 14px 0; font-size: 14pt; color: #3d3a36;">📋 Samenvatting</h3>`;
    samenvattingHTML += `<div style="display: flex; flex-direction: column; gap: 10px;">`;

    // Op tijd altijd eerst
    if (telling['op tijd'] > 0) {
      samenvattingHTML += `
        <div style="background: #fff; border: 1px solid #ddd; border-left: 5px solid ${statusKleurenRand['op tijd']}; padding: 10px 14px; border-radius: 6px;">
          <div style="font-weight: bold; font-size: 11pt;">✓ Op tijd</div>
          <div style="font-size: 10pt; color: #555;">${telling['op tijd']} keer</div>
        </div>
      `;
    }

    for (const [status, detailLijst] of Object.entries(statusDetails)) {
      if (detailLijst.length > 0) {
        const statusNaam = status.charAt(0).toUpperCase() + status.slice(1);
        const rand = statusKleurenRand[status] || '#ccc';
        const detailsHTML = detailLijst
          .map(d => `<div style="margin-top: 3px;">• ${d}</div>`)
          .join('');
        samenvattingHTML += `
          <div style="background: #fff; border: 1px solid #ddd; border-left: 5px solid ${rand}; padding: 10px 14px; border-radius: 6px;">
            <div style="font-weight: bold; font-size: 11pt;">${statusNaam}</div>
            <div style="font-size: 10pt; color: #555; margin-bottom: 4px;">${detailLijst.length} keer</div>
            <div style="font-size: 9.5pt; color: #666; font-style: italic; line-height: 1.45;">${detailsHTML}</div>
          </div>
        `;
      }
    }
    samenvattingHTML += `</div>`;

    container.innerHTML = `
      <div style="font-family: Arial, sans-serif; padding: 30px; color: #222;">
        <div style="text-align:center; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 3px solid #d99775;">
          <h1 style="margin:0; font-size: 22pt; color: #3d3a36;">Overzicht opvolging huistaken</h1>
          <h2 style="margin:8px 0 0 0; font-size: 16pt; font-weight: normal; color: #555;">${leerling.naam}</h2>
          <p style="margin:4px 0 0 0; font-size: 12pt; color: #777;">Rapportperiode ${periode}</p>
        </div>

        <div style="display: flex; justify-content: center; margin: 16px 0 32px 0;">
          <canvas id="pdf-chart-${leerling.id}" width="300" height="300"></canvas>
        </div>

        <div id="pdf-samenvatting" style="font-size: 11pt; margin-top: 16px;">${samenvattingHTML}</div>
      </div>
    `;

    // Chart per leerling
    const totaal = Object.values(telling).reduce((a, b) => a + b, 0);
    new Chart(document.getElementById(`pdf-chart-${leerling.id}`).getContext('2d'), {
      type: 'pie',
      data: {
        labels: Object.keys(telling).map(key => {
          const waarde = telling[key];
          if (waarde === 0) return '';
          const percentage = totaal > 0 ? Math.round((waarde / totaal) * 100) : 0;
          return `${key} (${percentage}%)`;
        }).filter(l => l !== ''),
        datasets: [{
          data: Object.values(telling).filter(v => v > 0),
          backgroundColor: Object.keys(telling).filter(k => telling[k] > 0).map(k => chartKleuren[k])
        }]
      },
      options: {
        animation: false,
        responsive: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: { font: { size: 12 }, padding: 12 }
          }
        }
      }
    });

    // Even wachten zodat de chart EN het schoollogo zeker gerenderd zijn voor de screenshot
    await new Promise(r => setTimeout(r, 250));

    // Render naar PDF
    const canvas = await html2canvas(container, { scale: 2, backgroundColor: '#ffffff' });
    const imgData = canvas.toDataURL('image/png');
    const imgProps = pdf.getImageProperties(imgData);

    const pageWidth  = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    if (i > 0) pdf.addPage();

    // Plaats de afbeelding proportioneel — met marges bovenaan/links en onderaan ruimte voor voettekst
    const marge = 10; // mm marge boven en onder pagina
    const voettekstRuimte = logoDataUrl ? 28 : 0; // mm ruimte onderaan voor logo (alleen als logo bestaat)
    const maxBreedte = pageWidth - (2 * marge);
    const beschikbareHoogte = pageHeight - (2 * marge) - voettekstRuimte;
    const schaal = maxBreedte / imgProps.width;
    const berekendeHoogte = imgProps.height * schaal;

    // Als de inhoud te hoog is, schalen we terug zodat alles past (inclusief voettekst)
    let finaleBreedte = maxBreedte;
    let finaleHoogte = berekendeHoogte;
    if (berekendeHoogte > beschikbareHoogte) {
      const schaalH = beschikbareHoogte / imgProps.height;
      finaleBreedte = imgProps.width * schaalH;
      finaleHoogte = beschikbareHoogte;
    }

    // Centreer horizontaal
    const xOffset = (pageWidth - finaleBreedte) / 2;
    pdf.addImage(imgData, 'PNG', xOffset, marge, finaleBreedte, finaleHoogte);

    // Voettekst: schoollogo onderaan (binnen afdrukgebied, dus marge vanaf rand)
    if (logoDataUrl) {
      const logoHoogte = 20; // mm  — pas dit getal aan om het logo groter/kleiner te maken
      const logoBreedte = logoHoogte * logoRatio;
      const logoX = (pageWidth - logoBreedte) / 2;
      const logoY = pageHeight - marge - logoHoogte;
      pdf.addImage(logoDataUrl, 'PNG', logoX, logoY, logoBreedte, logoHoogte);
    }

    // voortgang
    const progress = Math.round(((i + 1) / gesorteerdeLeerlingen.length) * 100);
    progressBar.style.width = progress + '%';
    progressText.textContent = `Rapport ${i + 1} / ${gesorteerdeLeerlingen.length} (${leerling.naam})`;
  }

  progressDialog.close();
  pdf.save(`Rapporten Periode ${periode}.pdf`);
  container.innerHTML = '';
}
function setupBottomHScroll(){
  const container = document.getElementById('tabelContainer');
  if (!container) return;

  // 1) Zorg voor een wrapper rond de table
  let content = container.querySelector('.grid-content');
  let table   = container.querySelector('table');
  if (!content){
    if (!table) return; // nog niets gerenderd
    container.innerHTML = `<div class="grid-content"></div>`;
    content = container.querySelector('.grid-content');
    content.appendChild(table);
  }else{
    table = content.querySelector('table');
    if (!table) return;
  }

  // 2) Maak of hergebruik de sticky onderbalk
  let bar = container.querySelector('.fake-hscroll');
  if (!bar){
    bar = document.createElement('div');
    bar.className = 'fake-hscroll';
    bar.innerHTML = `<div class="hscroll-inner"></div>`;
    container.appendChild(bar);
  }
  const inner = bar.querySelector('.hscroll-inner');

  // 3) Breedte + sync
  const syncWidths = () => {
    inner.style.width = table.scrollWidth + 'px';
    bar.scrollLeft = container.scrollLeft;
  };

  let lock = false;
  bar.addEventListener('scroll', () => {
    if (lock) return; lock = true;
    container.scrollLeft = bar.scrollLeft;
    lock = false;
  });
  container.addEventListener('scroll', () => {
    if (lock) return; lock = true;
    bar.scrollLeft = container.scrollLeft;
    lock = false;
  });

  // 4) Reageren op maatwijzigingen
  if (!table.__roAttached){
    new ResizeObserver(syncWidths).observe(table);
    table.__roAttached = true;
  }
  window.addEventListener('resize', syncWidths);

  // 5) Init + extra ticks
  syncWidths();
  setTimeout(syncWidths, 50);
  setTimeout(syncWidths, 300);
}

// --- ALTIJD ZICHTBARE HORIZONTALE SCROLLER (vast op body) ---
function ensureFixedBottomScroller() {
  const container = document.getElementById('tabelContainer');
  if (!container) return;

  // balk aanmaken of hergebruiken
  let bar = document.getElementById('fixedBottomScroll');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'fixedBottomScroll';
    bar.style.cssText = [
      'position:fixed','left:0','bottom:0','width:100%','height:20px',
      'overflow-x:auto','overflow-y:hidden',
      'background:rgba(255,255,255,0.96)','border-top:1px solid #ccc',
      'box-shadow:0 -2px 6px rgba(0,0,0,.06)','z-index:2147483647'
    ].join(';');
    const inner = document.createElement('div');
    inner.className = 'hscroll-inner';
    bar.appendChild(inner);
    document.body.appendChild(bar);
  }
  const inner = bar.querySelector('.hscroll-inner');

  // meten + sync
  function sync() {
    const tbl = container.querySelector('table');
    const total = (tbl ? tbl.scrollWidth : container.scrollWidth) || 0;
    // Gebruik dezelfde zichtbare breedte, zodat beide balken even ver kunnen scrollen.
    bar.style.left = container.getBoundingClientRect().left + 'px';
    bar.style.width = container.clientWidth + 'px';
    inner.style.width = total + 'px';
    bar.scrollLeft = container.scrollLeft;
  }

  // 2-weg synchronisatie
  let lock = false;
  bar.onscroll = () => { if (lock) return; lock = true; container.scrollLeft = bar.scrollLeft; lock = false; };
  container.addEventListener('scroll', () => { if (lock) return; lock = true; bar.scrollLeft = container.scrollLeft; lock = false; });

  // updates bij render/resize
  new MutationObserver(sync).observe(container, { childList:true, subtree:true });
  new ResizeObserver(sync).observe(container);
  window.addEventListener('resize', sync);

  // eerste metingen + late ticks
  sync(); setTimeout(sync, 50); setTimeout(sync, 300);
}
// --- FAB (zwevende +) na elke render opnieuw plaatsen en koppelen ---
function ensureFab() {
  const c = document.getElementById('tabelContainer');
  if (!c) return;
  let fab = document.getElementById('fabDagToevoegen');
  if (!fab) {
    fab = document.createElement('button');
    fab.id = 'fabDagToevoegen';
    fab.className = 'fab';
    fab.title = 'Dag toevoegen';
    fab.setAttribute('aria-label', 'Dag toevoegen');
    fab.textContent = '+';
    c.appendChild(fab);
  }
  fab.onclick = () => {
    // na toevoegen willen we naar de nieuwste (rechter) kolom kunnen kijken
    window.__scrollToEndOnce = true;
    if (typeof openDagToevoegen === 'function') {
      openDagToevoegen();
    } else if (typeof voegDagKolomToe === 'function') {
      voegDagKolomToe();
    } else {
      alert('Functie om dag toe te voegen niet gevonden.');
    }
  };
}

function scrollToEndIfNeeded(){
  if (!window.__scrollToEndOnce) return;
  const c = document.getElementById('tabelContainer');
  if (c) c.scrollLeft = c.scrollWidth;
  window.__scrollToEndOnce = false;
}

// Hook: roep na elke (her)render aan
const _origRenderDagTabel  = typeof renderDagTabel  === 'function' ? renderDagTabel  : null;
const _origRenderWeekTabel = typeof renderWeekTabel === 'function' ? renderWeekTabel : null;

if (_origRenderDagTabel) {
  window.renderDagTabel = function(...args){
    const res = _origRenderDagTabel.apply(this, args);
    ensureFab();        // FAB terugzetten
    scrollToEndIfNeeded();
    return res;
  };
}
if (_origRenderWeekTabel) {
  window.renderWeekTabel = function(...args){
    const res = _origRenderWeekTabel.apply(this, args);
    ensureFab();
    scrollToEndIfNeeded();
    return res;
  };
}

// Eerste binding (voor het geval er al content staat)
document.addEventListener('DOMContentLoaded', ensureFab);
// --- Knoppen naast de titel: click-gedrag + zichtbaar per modus ---
function __bindTitelKnoppen(){
  const btnDag  = document.getElementById('btnDagToevoegen');
  const btnWeek = document.getElementById('btnWeekToevoegen');

  if (btnDag) {
    btnDag.onclick = () => {
      window.__scrollToEndOnce = true;
      if (typeof openDagToevoegen === 'function')      openDagToevoegen(document.getElementById("rapportperiode").value);
      else if (typeof voegDagKolomToe === 'function')  voegDagKolomToe(new Date().toISOString().split('T')[0], document.getElementById("rapportperiode").value);
      else alert('Dag toevoegen: functie niet gevonden.');
    };
  }
  if (btnWeek) {
    btnWeek.onclick = () => {
      window.__scrollToEndOnce = true;
      if (typeof openWeekToevoegen === 'function')      openWeekToevoegen(document.getElementById("rapportperiode").value);
      else if (typeof voegWeekKolomToe === 'function')  voegWeekKolomToe(document.getElementById("rapportperiode").value);
      else alert('Week toevoegen: functie niet gevonden.');
    };
  }
}

function __scrollToEndIfNeeded(){
  if (!window.__scrollToEndOnce) return;
  const c = document.getElementById('tabelContainer');
  if (c) c.scrollLeft = c.scrollWidth;
  window.__scrollToEndOnce = false;
}

function __updateTitelActiesVisibility(){
  const modus = window.huidigeModus || 'dag';
  const btnDag  = document.getElementById('btnDagToevoegen');
  const btnWeek = document.getElementById('btnWeekToevoegen');
  if (btnDag)  btnDag.style.display  = (modus === 'dag')  ? 'inline-block' : 'none';
  if (btnWeek) btnWeek.style.display = (modus === 'week') ? 'inline-block' : 'none';
}

// Hooks na render: knoppen binden, zichtbaar maken en evt. autoscroll
const __origRenderDagTabel  = (typeof renderTabelDag  === 'function') ? renderTabelDag  : null;
const __origRenderWeekTabel = (typeof renderTabelWeek === 'function') ? renderTabelWeek : null;

if (__origRenderDagTabel) {
  window.renderTabelDag = function(...args){
    const r = __origRenderDagTabel.apply(this, args);
    __bindTitelKnoppen(); __updateTitelActiesVisibility(); __scrollToEndIfNeeded();
    return r;
  };
}
if (__origRenderWeekTabel) {
  window.renderTabelWeek = function(...args){
    const r = __origRenderWeekTabel.apply(this, args);
    __bindTitelKnoppen(); __updateTitelActiesVisibility(); __scrollToEndIfNeeded();
    return r;
  };
}

// Bij moduswissel & bij eerste load
document.getElementById('wisselModusBtn')?.addEventListener('click', () => {
  setTimeout(() => { __bindTitelKnoppen(); __updateTitelActiesVisibility(); }, 0);
});
document.addEventListener('DOMContentLoaded', () => {
  __bindTitelKnoppen();
  __updateTitelActiesVisibility();
});
// --- Titelknoppen: binden, modus detecteren op basis van titel, en zichtbaar maken ---
(function(){
  function bindTitelKnoppen(){
    const btnDag  = document.getElementById('btnDagToevoegen');
    const btnWeek = document.getElementById('btnWeekToevoegen');

    if (btnDag && !btnDag.__bound) {
      btnDag.__bound = true;
      btnDag.addEventListener('click', () => {
        window.__scrollToEndOnce = true;
        if (typeof openDagToevoegen === 'function')      openDagToevoegen(document.getElementById("rapportperiode").value);
        else if (typeof voegDagKolomToe === 'function')  voegDagKolomToe(new Date().toISOString().split('T')[0], document.getElementById("rapportperiode").value);
        else alert('Dag toevoegen: functie niet gevonden.');
      });
    }
    if (btnWeek && !btnWeek.__bound) {
      btnWeek.__bound = true;
      btnWeek.addEventListener('click', () => {
        window.__scrollToEndOnce = true;
        if (typeof openWeekToevoegen === 'function')      openWeekToevoegen(document.getElementById("rapportperiode").value);
        else if (typeof voegWeekKolomToe === 'function')  voegWeekKolomToe(document.getElementById("rapportperiode").value);
        else alert('Week toevoegen: functie niet gevonden.');
      });
    }
  }

  function detectModusViaTitel(){
    const h2 = document.getElementById('weergave-titel');
    const txt = (h2?.textContent || '').toLowerCase();
    // Voorbeelden die uw app toont: "Huistakenoverzicht per week" / "… per dag"
    if (txt.includes('per week')) return 'week';
    if (txt.includes('per dag'))  return 'dag';
    // fallback: kijk naar selectie-knop (indien aanwezig)
    return (window.huidigeModus || 'dag');
  }

  function updateKnoppenVisibility(){
    const modus = detectModusViaTitel();
    const btnDag  = document.getElementById('btnDagToevoegen');
    const btnWeek = document.getElementById('btnWeekToevoegen');
    if (btnDag)  btnDag.style.display  = (modus === 'dag')  ? 'inline-block' : 'none';
    if (btnWeek) btnWeek.style.display = (modus === 'week') ? 'inline-block' : 'none';
  }

  function scrollToEndIfNeeded(){
    if (!window.__scrollToEndOnce) return;
    const c = document.getElementById('tabelContainer');
    if (c) c.scrollLeft = c.scrollWidth;
    window.__scrollToEndOnce = false;
  }

  // Veranderingen in titel/tabel detecteren en knoppen bijwerken
  const titel = document.getElementById('weergave-titel');
  const container = document.getElementById('tabelContainer');
  const obs = new MutationObserver(() => {
    bindTitelKnoppen();
    updateKnoppenVisibility();
    scrollToEndIfNeeded();
  });
  if (titel)     obs.observe(titel,     { childList: true, characterData: true, subtree: true });
  if (container) obs.observe(container, { childList: true, subtree: true });

  // Bij moduswisselknop en bij de eerste load ook bijwerken
  document.getElementById('wisselModusBtn')?.addEventListener('click', () => {
    setTimeout(() => { bindTitelKnoppen(); updateKnoppenVisibility(); }, 0);
  });
  document.addEventListener('DOMContentLoaded', () => {
    bindTitelKnoppen();
    updateKnoppenVisibility();
  });
})();
