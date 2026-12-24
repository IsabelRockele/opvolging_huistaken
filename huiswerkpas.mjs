// De vaste opslag bevat alleen een aparte anonieme Firebase-gebruiker.
// Schooltools gebruikt uitsluitend de standaardapp met vensteropslag.
import {initializeApp,getApps} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,signInAnonymously,signOut,setPersistence,browserLocalPersistence,onAuthStateChanged}
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,setDoc,getDocFromServer,deleteDoc,onSnapshot}
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {firebaseConfig} from './config.js';
import {schoolcode} from './schoolcode.mjs?v=gsm7a';

const naam='huiswerk-gsm-v1';
const pas=(db,uid)=>doc(db,'huiswerkToestellen',uid);
async function eigenApp(){
  const app=getApps().find(a=>a.name===naam)||initializeApp(firebaseConfig,naam);
  const auth=getAuth(app);
  await auth.authStateReady();
  return {auth,db:getFirestore(app)};
}

export async function vergeetPas(){
  const {auth,db}=await eigenApp();
  const u=auth.currentUser;
  if(!u)return;
  try{
    await Promise.race([deleteDoc(pas(db,u.uid)),new Promise((_,nee)=>setTimeout(()=>nee(Error('Geen verbinding')),5000))]);
  }finally{await signOut(auth)}
}

// Een vast personeelslid met een extra opdracht behoudt de eigen vaste toegang.
export function maakBewijs(user,t,p){
  let tot=p.tot??null;
  if(p.los&&(!tot||p.extra.tot.toMillis()<tot.toMillis()))tot=p.extra.tot;
  return {door:user.uid,start:t.auth_time,mail:user.email.toLowerCase(),rol:p.rol,
    opdracht:p.los?p.extra.id:p.bron,tot,wijziging:p.op??null};
}
export function pasEinde(b){
  return Math.min((b.start+604800)*1000,b.tot?.toMillis()??Infinity);
}
export async function maakPas(school,schoolDb,user,t,bewijs){
  if(schoolcode(t)!=='code'||school.currentUser!==user||bewijs.door!==user.uid)throw Error('Geen toegang');
  await vergeetPas();
  const {auth,db}=await eigenApp();
  try{
    await setPersistence(auth,browserLocalPersistence);
    const {user:kind}=await signInAnonymously(auth);
    if(!kind.isAnonymous||school.currentUser!==user)throw Error('Ongeldige sessie');
    await setDoc(pas(schoolDb,kind.uid),bewijs);
    if(!(await getDocFromServer(pas(db,kind.uid))).exists())throw Error('Geen toegang');
    sessionStorage.removeItem('lindeKlasKeuze');
    await signOut(school);
  }catch(e){
    await signOut(auth);
    throw e;
  }
}

// Ook als een ander venster de pas pas na het hervatten doorgeeft.
export async function volgPas(controle){
  const {auth}=await eigenApp();
  return onAuthStateChanged(auth,()=>{if(!document.hidden)controle()});
}

export async function leesPas(){
  if(!(navigator.userAgentData?.mobile??/Android.*Mobile|iPhone|iPod/i.test(navigator.userAgent)))return null;
  const {auth,db}=await eigenApp(),u=auth.currentUser;
  if(!u?.isAnonymous)return null;
  const ref=pas(db,u.uid);
  let snap;
  try{snap=await getDocFromServer(ref)}catch(e){
    if(e.code!=='permission-denied')throw e;
    await signOut(auth);return null;
  }
  if(!snap.exists()){await signOut(auth);return null}
  const einde=pasEinde(snap.data());
  if(!Number.isFinite(einde)||Date.now()>=einde){await signOut(auth);return null}
  return {auth,db,u,ref,einde};
}

export async function openPas(terug){
  const geldig=await leesPas();
  if(!geldig)return null;
  const {auth,db,u,ref,einde}=geldig;
  let klaar=false;
  const sluit=async()=>{
    if(klaar)return;
    klaar=true;
    document.documentElement.style.visibility='hidden';
    try{if(auth.currentUser===u)await signOut(auth)}finally{location.replace(terug)}
  };
  onAuthStateChanged(auth,nu=>{if(nu?.uid!==u.uid)sluit()});
  onSnapshot(ref,s=>{if(!s.exists()&&!s.metadata.fromCache)sluit()},sluit);
  setTimeout(sluit,einde-Date.now());
  const controle=async()=>{
    if(document.hidden)return;
    if(Date.now()>=einde)return sluit();
    try{if(!(await getDocFromServer(ref)).exists())sluit()}catch(e){
      if(e.code==='permission-denied')return sluit();
      // Bij een netwerkonderbreking eerst opnieuw controleren. De pas niet wissen.
      if(!klaar)location.reload();
    }
  };
  document.addEventListener('visibilitychange',controle);
  window.addEventListener('pageshow',e=>{if(e.persisted)controle()});
  return {db,user:u};
}
