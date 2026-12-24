import {firebaseConfig} from './config.js';
import {initializeApp, getApps, getApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth, onAuthStateChanged, signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore, doc, getDocFromServer, setDoc, onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app), db = getFirestore(app);
import {zorgTools,selectie} from './inspectie-keuze.mjs';
export {zorgTools};
export const zorgToolUrl = tool => ({overgang:'overgangsbespreking.html',oudercontact:'oudercontact.html',zorgoverleg:'zorgoverleg.html',handelingsplan:'handelingsplan.html',groeigroepen:'groeigroepen.html',gok:'gok-overzicht.html'}[tool] || 'inspectie.html');
export const readyUser = () => new Promise(resolve => {const stop=onAuthStateChanged(auth,u=>{stop();resolve(u);});});
export function geldigBezoek(g, now=Date.now()) {
  return g?.actief===true && selectie(g).length>0 && g.vanaf?.toMillis?.()<=now && g.tot?.toMillis?.()>now;
}
export async function toegang(user) {
  const snap=await getDocFromServer(doc(db,'schoolrollen',user.uid));
  const rol=snap.data()?.rol||'';
  if(rol==='beheerder') return {rol, simulatie:localStorage.getItem('lindeSimuleerRol_'+user.uid)==='inspectie'};
  if(rol && rol!=='inspectie') return {rol};
  if(!user.emailVerified) return {rol};
  const bezoek=await getDocFromServer(doc(db,'inspectiebezoeken',user.email.toLowerCase()));
  if(!bezoek.exists()) return {rol};
  const geldig=geldigBezoek(bezoek.data());
  if(!rol && geldig)await setDoc(doc(db,'schoolrollen',user.uid),{rol:'inspectie',inspectieEmail:user.email.toLowerCase()});
  return {rol:'inspectie', bezoek:bezoek.data(), geldig};
}
export function blokkeer(tekst) {
  document.documentElement.classList.remove('zorg-toegang-controleren');
  document.body.replaceChildren();
  const main=document.createElement('main');main.style.cssText='max-width:650px;margin:70px auto;padding:28px;font:18px Arial;background:#fff;border:1px solid #ddd;border-radius:16px';
  const h=document.createElement('h1');h.textContent='Geen toegang';
  const p=document.createElement('p');p.textContent=tekst;
  const a=document.createElement('a');a.href='index.html';a.textContent='Terug naar het startscherm';
  const logout=document.createElement('button');logout.type='button';logout.textContent='Uitloggen en met een ander account aanmelden';
  logout.style.cssText='display:block;margin-top:20px;padding:12px;cursor:pointer';
  logout.onclick=async()=>{logout.disabled=true;try{await signOut(auth);location.replace('index.html');}catch{p.textContent='Uitloggen lukte niet. Controleer je verbinding en probeer opnieuw.';logout.disabled=false;}};
  main.append(h,p,a,logout);document.body.append(main);
}
let gate;
export function vereisZorgToegang(tool) {
  return gate ||= (async()=>{
    const user=await readyUser();
    if(!user){location.replace(tool==='inspectie'?'inspectie-aanmelden.html':'index.html');return new Promise(()=>{});}
    try {
      const t=await toegang(user);
      if(t.rol==='inspectie'||t.simulatie){
        if(!t.simulatie&&!t.geldig){blokkeer('Je inspectietoegang is nog niet begonnen, afgelopen of ingetrokken, of er zijn nog geen onderdelen gekozen.');return new Promise(()=>{});}
        t.tools=t.simulatie?zorgTools:selectie(t.bezoek);
        if(tool!=='inspectie'&&!t.tools.some(([id])=>id===tool)){
          location.replace('inspectie.html');
          return new Promise(()=>{});
        }
        activeerLeesstand(user,t,tool);
        document.documentElement.classList.remove('zorg-toegang-controleren');
        return {...t,alleenLezen:true};
      }
      if(tool!=='gok' && (t.rol==='secretariaat'||(t.rol==='beheerder'&&localStorage.getItem('lindeSimuleerRol_'+user.uid)==='secretariaat'))){
        blokkeer('Voor leerling en zorg kan het secretariaat alleen het GOK-overzicht bekijken.');return new Promise(()=>{});
      }
      document.documentElement.classList.remove('zorg-toegang-controleren');
      return t;
    }catch(e){blokkeer('De toegangscontrole kon niet worden uitgevoerd. Probeer opnieuw via het startscherm.');return new Promise(()=>{});}
  })();
}
function activeerLeesstand(user,t,tool){
  if(window.inspectieAlleenLezen)return;
  Object.defineProperty(window,'inspectieAlleenLezen',{value:true,writable:false});
  document.documentElement.classList.add('inspectie-leesstand');
  window.inspectieHeeftOnderdeel=id=>t.tools.some(([tool])=>tool===id);
  const css=document.createElement('link');css.rel='stylesheet';css.href='inspectie-leesstand.css?v=20261021-2';document.head.append(css);
  const bar=document.createElement('aside');bar.id='inspectieLeesbalk';bar.setAttribute('aria-label','Inspectie leesstand');
  const title=document.createElement('strong');title.textContent='Inspectie — alleen lezen';bar.append(title);
  const nav=document.createElement('nav');
  for(const [id,label]of t.tools){const a=document.createElement('a');a.href=zorgToolUrl(id);a.textContent=label;if(id===tool)a.setAttribute('aria-current','page');nav.append(a);}
  bar.append(nav);
  const back=document.createElement('a');back.href='index.html';back.textContent='Startscherm';
  bar.append(back);document.body.prepend(bar);
  const logout=document.createElement('button');logout.type='button';logout.textContent='Uitloggen';logout.onclick=()=>signOut(auth).then(()=>location.replace(t.simulatie?'index.html':'inspectie-aanmelden.html'));bar.append(logout);
  const navField=el=>el.closest('#inspectieLeesbalk') || /zoek|search|filter|schooljaar|maandSelect|klasSelect|keuzeKlas|keuzeLeerling|jaarSelect|rapportPeriode|ptFilter|sort/i.test(el.id||'') || /filter|search/.test(el.className||'');
  const mutation=el=>{
    if(el.closest('#inspectieLeesbalk'))return false;
    const code=[el.id,el.title,el.getAttribute('onclick'),el.textContent].join(' ');
    return /bewaar|opsla|toevoeg|verwijder|wissen|bewerken|nieuw|herstel|import|doorgeven|doorsturen|kopie|overzetten|bevestig|genereer|verdeel|reset|wijzig|samenvoeg|openModal\(|openKlasKoppelingen|saveStudent|saveAndGo|addGroup|remove|delete|saveBtn|carry|✏|🗑/i.test(code);
  };
  const lock=()=>{
    const status=document.getElementById('saveStatusText');if(status&&status.textContent!=='Alleen lezen')status.textContent='Alleen lezen';
    document.querySelectorAll('input,textarea,select,[contenteditable="true"]').forEach(el=>{
      if(navField(el)){if(el.disabled)el.disabled=false;return;}
      if(el.tagName==='TEXTAREA'||el.tagName==='INPUT'&&['text','email','number','date','time','datetime-local'].includes(el.type)){if(!el.readOnly)el.readOnly=true;}
      else if(el.matches('input,select')&&!el.disabled)el.disabled=true;
      if(el.hasAttribute('contenteditable'))el.setAttribute('contenteditable','false');
    });
    document.querySelectorAll('button,label[for],#headerImportBtn').forEach(el=>{if(mutation(el)&&!el.hidden)el.hidden=true;});
    document.querySelectorAll('[draggable="true"]').forEach(el=>el.setAttribute('draggable','false'));
  };
  lock();let scheduled=false;
  const observer=new MutationObserver(()=>{if(!scheduled){scheduled=true;queueMicrotask(()=>{scheduled=false;lock();});}});
  observer.observe(document.body,{childList:true,subtree:true});
  document.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&mutation(b)){e.preventDefault();e.stopImmediatePropagation();}},true);
  document.addEventListener('dblclick',e=>{if(e.target.closest('[ondblclick]')){e.preventDefault();e.stopImmediatePropagation();}},true);
  document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();},true);
  document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();e.stopImmediatePropagation();}},true);
  if(!t.simulatie){
    let grant=t.bezoek;
    const check=()=>{if(!geldigBezoek(grant)) {clearInterval(timer);observer.disconnect();blokkeer('Je tijdelijke inspectietoegang is afgelopen of ingetrokken.');}else document.documentElement.classList.remove('zorg-toegang-controleren');};
    const timer=setInterval(check,1000);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)document.documentElement.classList.add('zorg-toegang-controleren');else check();});
    window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();else check()});
    window.addEventListener('pagehide',()=>document.documentElement.classList.add('zorg-toegang-controleren'));
    onSnapshot(doc(db,'inspectiebezoeken',user.email.toLowerCase()),s=>{
      grant=s.data();
      if(geldigBezoek(grant)&&!grant.gewijzigdOp?.isEqual(t.bezoek.gewijzigdOp)){
        document.documentElement.classList.add('zorg-toegang-controleren');
        location.replace('inspectie.html');
        return;
      }
      check();
    },()=>{grant=null;check();});
  }
}
