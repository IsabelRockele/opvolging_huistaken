import {firebaseConfig,fase} from './config.js';
import {controleerAccount} from './schoolcontrole.mjs';
import {backUp} from './beheer-backup.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,signOut,signInWithEmailAndPassword,createUserWithEmailAndPassword,
 sendPasswordResetEmail,sendEmailVerification,getMultiFactorResolver,multiFactor,
 TotpMultiFactorGenerator as TOTP,browserSessionPersistence,setPersistence}
 from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,getDocsFromServer,collection,runTransaction,
 serverTimestamp,Timestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

const app=initializeApp(firebaseConfig), auth=getAuth(app), db=getFirestore(app);
const el=id=>document.getElementById(id), toon=(id,ja=true)=>el(id).hidden=!ja;
const meld=t=>el('bericht').textContent=t;
const pas=mail=>doc(db,'schooltoegang',mail);
const rollen={klasleerkracht:'Klasleerkracht',zorgleerkracht:'Zorgleerkracht',
 directie:'Directie',zorgcoordinator:'Zorgcoördinator',secretariaat:'Secretariaat'};
let bevestig;
function actie(id,event,fn){
 el(id).addEventListener(event,async e=>{
   e.preventDefault();
   const knop=e.submitter || e.target;
   knop.disabled=true;
   try {await fn(e)}
   catch(err){
     meld(err.code==='auth/invalid-verification-code'?'Controleer de actuele code.':
       err.code==='auth/invalid-credential'?'Controleer je e-mailadres en wachtwoord.':
       err.code==='auth/email-already-in-use'?'Je hebt al een account. Kies Inloggen.':
       err.code==='auth/weak-password'?'Kies een sterker wachtwoord.':
       err.code==='auth/operation-not-allowed'||err.code==='auth/unsupported-first-factor'?'De authenticator is nog niet beschikbaar in Firebase. Je huidige aanmelding blijft werken.':
       err.code==='auth/requires-recent-login'?'Meld af, log opnieuw in en open meteen Beheer.':
       err.code==='auth/too-many-requests'?'Te veel pogingen. Probeer later opnieuw.':
       'Dit is niet gelukt. Meld opnieuw aan of vraag hulp aan de school.');
     window.scrollTo(0,0);
   } finally {knop.disabled=false}
 });
}
async function uit(){await signOut(auth);location.reload()}
actie('uit','click',uit);
actie('herstel','click',async()=>{
 await sendPasswordResetEmail(auth,el('mail').value.trim());
 meld('Controleer je mailbox als je al een account hebt.');
});
actie('account','submit',async e=>{
 const login=e.submitter?.value==='nieuw'?createUserWithEmailAndPassword:signInWithEmailAndPassword;
 try {
   const {user}=await login(auth,el('mail').value.trim(),el('wachtwoord').value);
   await start(user);
 } catch(err){
   if(err.code!=='auth/multi-factor-auth-required') throw err;
   const resolver=getMultiFactorResolver(auth,err);
   const hint=resolver.hints.find(h=>h.factorId==='totp');
   if(!hint) throw err;
   toon('login',false);toon('factor');toon('uit');meld('Open je authenticator-app.');
   bevestig=async code=>{
     const {user}=await resolver.resolveSignIn(TOTP.assertionForSignIn(hint.uid,code));
     await start(user);
   };
 } finally {el('wachtwoord').value=''}
});
actie('controle','submit',async()=>{
 const code=el('code').value;el('code').value='';await bevestig(code);
});
async function start(user){
 if(fase!=='school'){
   toon('verder');
   if(!user){
     meld('Beheer vindt geen actieve aanmelding. Meld hier aan met je bestaande schoolaccount.');
     toon('registreren',false);toon('login');return;
   }
   toon('login',false);toon('factor',false);
   toon('uit');
   const rol=(await getDocFromServer(doc(db,'schoolrollen',user.uid))).data()?.rol;
   if(rol!=='beheerder'){meld('De proef is alleen voor de hoofdbeheerder.');return}
   toon('voorbereiding');
   el('mailstatus').textContent=user.emailVerified?'Je e-mailadres is bevestigd.':'Je e-mailadres moet nog bevestigd worden.';
   if(fase!=='proef'){
     meld('De voorbereiding loopt. Je huidige aanmelding blijft werken.');
     return;
   }
   const status=await controleerAccount(auth,user,multiFactor);
   if(!status.instellen){meld(status.tekst);return}
   meld(user.emailVerified?'Test de tweede stap met je beheeraccount.':'Bevestig eerst je schooladres. Open daarna opnieuw Beheer.');
   if(!user.emailVerified)el('begin').textContent='Bevestigingsmail sturen';
   toon('begin');
   actie('begin','click',async()=>{
     if(user.emailVerified && !confirm('Na het bevestigen heb je je telefoon nodig bij elke nieuwe aanmelding met dit account, ook voor Bibi. Doorgaan?'))return;
     await aanmelding(user);
     toon('begin',false);
   });
   return;
 }
 await aanmelding(user);
}
async function aanmelding(user){
 if(!user){toon('login');meld('Gebruik je eigen schoolaccount.');return}
 toon('login',false);toon('factor',false);toon('uit');
 if(!user.emailVerified){
   await sendEmailVerification(user);
   await signOut(auth);
   meld('Bevestig je e-mailadres via de mail. Kijk ook bij ongewenste mail. Meld daarna opnieuw aan.'+(fase==='proef'?' Open vervolgens Beheer.':''));
   el('uit').textContent='Terug naar aanmelden';return;
 }
 const mail=user.email.toLowerCase(), ref=pas(mail);
 const p=fase==='proef'?{actief:true,uid:user.uid}:(await getDocFromServer(ref)).data();
 if(!p?.actief || (p.uid && p.uid!==user.uid) || (p.tot && p.tot.toMillis()<=Date.now())){
   meld('Er is geen actieve toegang voor dit account. Contacteer de school.');return;
 }
 if((await user.getIdTokenResult()).claims.firebase?.sign_in_second_factor!=='totp'){
   const m=multiFactor(user);
   if(m.enrolledFactors.length){meld('Meld af en log opnieuw in met je code.');return}
   const secret=await TOTP.generateSecret(await m.getSession());
   el('sleutel').textContent=secret.secretKey;
   if(typeof window.qrcode==='function'){
     const qr=window.qrcode(0,'M');
     // Firebase 10.12 plaatst beide labels letterlijk in de otpauth-URI.
     // Houd deze vrij van spaties en onderscheid de vermelding van Microsoft 365.
     qr.addData(secret.generateQrCodeUrl('DeLinde','Schooltools'));
     qr.make();
     el('qr').src=qr.createDataURL(7,28);
     toon('qr');
   }
   toon('voorbereiding',false);
   toon('factor');toon('uitleg');meld('Stel je authenticator-app één keer in.');
   bevestig=async code=>{
     await m.enroll(TOTP.assertionForEnrollment(secret,code),'School');
     el('sleutel').textContent='';el('qr').removeAttribute('src');toon('qr',false);
     bevestig=null;toon('factor',false);await signOut(auth);
     meld('Gelukt. Log nu opnieuw in met je wachtwoord en code.');
     if(fase==='proef'){location.replace('index.html');return}
     toon('login');
     toon('uitleg',false);toon('uit',false);
   };return;
 }
 if(fase!=='school')return;
 if(!p.uid) await runTransaction(db,async tx=>{
   const nu=(await tx.get(ref)).data();
   if(!nu.uid) tx.update(ref,{uid:user.uid});
 });
 const rolRef=doc(db,'schoolrollen',user.uid);
 await runTransaction(db,async tx=>{
   const nu=(await tx.get(ref)).data(), rol=(await tx.get(rolRef)).data();
   if(nu.uid!==user.uid || !nu.actief || nu.rol!==p.rol) throw Error();
   if(rol?.rol!==nu.rol) tx.set(rolRef,{rol:nu.rol},{merge:true});
 });
 const terug=new URLSearchParams(location.search).get('naLogin');
 if(['huiswerkklas','huiswerkklas-gsm'].includes(terug)) el('verder').href+='?naLogin='+terug;
 if(!location.pathname.endsWith('/beheer.html') || !['directie','secretariaat','zorgcoordinator','beheerder'].includes(p.rol)){
   location.replace(el('verder').href);return;
 }
 meld('Aangemeld als '+mail);toon('verder');
 await beheer(p.rol);
}

async function beheer(rol){
 toon('bezoek');
 const datum=new Date(), y=datum.getFullYear()-(datum.getMonth()<8?1:0), jaar=y+'-'+(y+1);
 backUp(db,auth,rol,jaar);
 const lees=async naam=>(await getDocsFromServer(collection(db,naam))).docs;
 const klassen=new Map(), passen=new Map();
 const optie=(id,label,v)=>el(id).add(new Option(label,v));
 for(const [id,label] of Object.entries(rollen))
   if(rol==='beheerder'|| id.endsWith('leerkracht')) optie('rol',label,id);
 optie('klas','Geen klas','');
 for(const d of await lees('klasleerkrachten')){
   const k=d.data();
   if(k.actief===false || !k.klas || d.id!==jaar+'_'+k.klas) continue;
   klassen.set(k.klas,k);optie('klas',k.klas,k.klas);
 }
 optie('lijst','Nieuwe collega','');
 for(const d of await lees('schooltoegang')){
   const p=d.data();
   if(!Object.hasOwn(rollen,p.rol) || (rol!=='beheerder'&&!p.rol.endsWith('leerkracht')) || p.uid===auth.currentUser.uid) continue;
   passen.set(d.id,p);
   optie('lijst',d.id+' · '+rollen[p.rol]+(p.actief?(p.tot?.toMillis()<=Date.now()?' · verlopen':''):' · ingetrokken'),d.id);
 }
 function velden(){
   const klas=el('klas').value, k=klassen.get(klas), leraar=el('rol').value==='klasleerkracht';
   toon('zorg',el('rol').value==='zorgleerkracht');el('klas').required=leraar;
   el('bron').replaceChildren();optie('bron','Geen vervanging','');
   if(leraar && k) for(const uid of k.leerkracht_uids||[]){
     const naam=[...passen].find(([,p])=>p.uid===uid)?.[0];
   const i=k.leerkracht_uids.indexOf(uid);
   optie('bron','Vervang '+(naam||k.leerkracht_namen?.[i]||'leerkracht …'+uid.slice(-6))+' in '+klas,uid);
   }
   toon('vervang',leraar);el('einde').required=false;
 }
 el('bron').onchange=()=>el('einde').required=!!el('bron').value;
 el('klas').onchange=el('rol').onchange=velden;
 el('lijst').onchange=()=>{
   const mail=el('lijst').value,p=passen.get(mail);
   el('adres').value=mail;el('adres').readOnly=!!p;toon('stop',!!p?.actief);
   el('rol').value=p?.rol||'klasleerkracht';el('klas').value=p?.klas||'';velden();
   el('bron').value=p?.bron||'';el('bron').onchange();
   el('einde').value=p?.tot?new Date(p.tot.toMillis()-1).toLocaleDateString('sv-SE',{timeZone:'Europe/Brussels'}):'';
 };
 async function opslaan(actief){
   const mail=el('adres').value.trim().toLowerCase(), oud=passen.get(mail);
   if(oud && !el('lijst').value){meld('Kies dit adres bij bestaande toegang.');window.scrollTo(0,0);return}
   const dag=el('einde').value, klas=el('klas').value, bron=el('bron').value;
   if(actief && dag && Intl.DateTimeFormat().resolvedOptions().timeZone!=='Europe/Brussels'){
     meld('Zet je toestel op de tijdzone Brussel voor een einddatum.');window.scrollTo(0,0);return;
   }
   const eind=dag?new Date(dag+'T00:00:00'):null;
   if(eind) eind.setDate(eind.getDate()+1);
   if(actief && eind && eind<=new Date()){meld('Kies een geldige einddatum.');window.scrollTo(0,0);return}
   const p=actief?{uid:oud?.uid||'',rol:el('rol').value,jaar,klas,bron,tot:eind?Timestamp.fromDate(eind):null}:oud;
   if(!confirm(actief?mail+' toegang geven als '+rollen[p.rol]+' '+klas+(bron?' met toegang tot de klastools tot en met '+dag:'')+'?':'Toegang intrekken voor '+mail+'?'))return;
   await runTransaction(db,async tx=>{
     const ref=pas(mail), nu=(await tx.get(ref)).data();
     if(!!nu!==!!oud || (nu && (!nu.op.isEqual(oud.op)||nu.uid!==oud.uid)))throw Error();
     const ids=new Set();
     if(oud?.klas) ids.add(oud.jaar+'_'+oud.klas);
     if(actief && klas) ids.add(jaar+'_'+klas);
     const docs=await Promise.all([...ids].map(id=>tx.get(doc(db,'klasleerkrachten',id))));
     tx.set(ref,{...p,actief,door:auth.currentUser.uid,op:serverTimestamp()});
     for(const d of docs){
       if(!d.exists())continue;
       const mails=(d.data().leerkracht_emails||[]).filter(m=>m!==mail);
       if(actief && d.id===jaar+'_'+klas)mails.push(mail);
       tx.update(d.ref,{leerkracht_emails:mails,laatsteKoppeling:mail});
     }
   });
   location.reload();
 }
 actie('wijzig','submit',()=>opslaan(true));actie('stop','click',()=>opslaan(false));
 velden();toon('beheer');
}
if(fase==='school')await setPersistence(auth,browserSessionPersistence);
await auth.authStateReady();
start(auth.currentUser).catch(()=>meld('Aanmelden mislukt. Meld af en probeer opnieuw.'));
