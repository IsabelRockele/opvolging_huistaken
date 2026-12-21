import {auth, toegang} from './inspectie-toegang.mjs?v=inspectie2';
import {browserSessionPersistence,setPersistence,isSignInWithEmailLink,signInWithEmailLink,signInWithEmailAndPassword,updatePassword,sendPasswordResetEmail,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';

const el=id=>document.getElementById(id);
const link=location.href;
const uitnodiging=isSignInWithEmailLink(auth,link);
if(location.search || location.hash) history.replaceState(null,'','inspectie-aanmelden.html');
const email=()=>el('email').value.trim().toLowerCase();
const melding=tekst=>{el('status').textContent=tekst;if(tekst)el('status').focus()};
const geweigerd='Dit account heeft nu geen inspectietoegang. Controleer het werkadres en de afgesproken periode bij de school.';
function toonVelden(schakelaar, velden){
  const vak=el(schakelaar);
  const pasAan=()=>{for(const veld of velden)el(veld).type=vak.checked?'text':'password'};
  const verberg=()=>{vak.checked=false;pasAan()};
  vak.addEventListener('change',pasAan);
  vak.form.addEventListener('submit',verberg);
  vak.form.addEventListener('reset',verberg);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)verberg()});
  window.addEventListener('pagehide',verberg);
  verberg();
}
toonVelden('zichtbaar',['wachtwoord']);
toonVelden('vergelijk',['nieuw','herhaal']);
function controleer(){
  const eerste=el('nieuw').value, tweede=el('herhaal').value;
  const rest=el('nieuw').minLength-Array.from(eerste).length;
  const lengte=rest>0?'Nog '+rest+(rest===1?' teken.':' tekens.'):'Lang genoeg.';
  const gelijk=!tweede?'':eerste===tweede?' De wachtwoorden zijn gelijk.':' De wachtwoorden verschillen.';
  el('controle').textContent=lengte+gelijk;
  if(el('status').textContent.startsWith('De wachtwoorden verschillen'))el('status').textContent='';
  return rest<=0;
}
el('keuze').addEventListener('input',controleer);
let bezig=false, inspecteur=null;
async function actief(user){
  if(!user?.emailVerified || user!==auth.currentUser)return false;
  const t=await toegang(user);
  return t.rol==='inspectie' && t.geldig===true && user===auth.currentUser;
}
async function voerUit(actie){
  if(bezig)return;
  bezig=true;
  const knoppen=document.querySelectorAll('button');
  knoppen.forEach(b=>b.disabled=true);
  melding('');
  try{await actie()}catch(e){
    const fout={
      'auth/network-request-failed':'Controleer uw internetverbinding en probeer opnieuw.',
      'auth/too-many-requests':'Te veel pogingen. Wacht even en probeer opnieuw.',
      'auth/requires-recent-login':'Meld u af en kies Wachtwoord vergeten? om een nieuw wachtwoord in te stellen.',
      'auth/weak-password':'Kies een sterker wachtwoord.',
      'auth/password-does-not-meet-requirements':'Kies een langer wachtwoord met hoofdletters, kleine letters, cijfers en een speciaal teken.',
      'auth/expired-action-code':'De uitnodiging is verlopen. Vraag de school een nieuwe uitnodiging.',
      'auth/invalid-action-code':'De uitnodiging is ongeldig of al gebruikt. Meld u aan met uw wachtwoord of vraag de school een nieuwe uitnodiging.',
      'auth/invalid-credential':'Controleer uw werkadres en wachtwoord of kies Wachtwoord vergeten?',
      'auth/wrong-password':'Controleer uw werkadres en wachtwoord of kies Wachtwoord vergeten?',
      'auth/user-not-found':'Controleer uw werkadres en wachtwoord of kies Wachtwoord vergeten?'
    };
    melding(fout[e.code] || (uitnodiging&&!inspecteur?'Controleer uw werkadres. Is de uitnodiging al gebruikt of verlopen? Meld u aan met uw wachtwoord of vraag de school een nieuwe uitnodiging.':'Dat lukte niet. Controleer uw verbinding en probeer opnieuw.'));
  }finally{bezig=false;knoppen.forEach(b=>b.disabled=false)}
}
async function afmelden(){
  await signOut(auth);
  inspecteur=null;
  el('keuze').reset();
  location.replace('inspectie-aanmelden.html');
}
el('stop').onclick=()=>voerUit(afmelden);
el('login').onsubmit=e=>{
  e.preventDefault();
  voerUit(async()=>{
    await setPersistence(auth,browserSessionPersistence);
    let user;
    try{
      const resultaat=uitnodiging?await signInWithEmailLink(auth,email(),link)
        :await signInWithEmailAndPassword(auth,email(),el('wachtwoord').value);
      user=resultaat.user;
      if(!await actief(user)){
        await signOut(auth);
        melding(geweigerd);
        return;
      }
      if(!uitnodiging){location.replace('inspectie.html');return}
      inspecteur=user;
      el('adres').textContent=el('gebruiker').value=user.email;
      el('login').hidden=el('terug').hidden=true;
      el('keuze').hidden=false;
      el('nieuw').focus();
    }catch(err){
      if(user && auth.currentUser===user)await signOut(auth);
      throw err;
    }finally{el('wachtwoord').value=''}
  });
};
el('keuze').onsubmit=e=>{
  e.preventDefault();
  voerUit(async()=>{
    const wachtwoord=el('nieuw').value;
    if(!controleer()){el('nieuw').focus();return}
    if(wachtwoord!==el('herhaal').value){melding('De wachtwoorden verschillen. Vul twee keer hetzelfde wachtwoord in.');return}
    if(!await actief(inspecteur)){
      await signOut(auth);
      inspecteur=null;
      el('keuze').reset();
      el('keuze').hidden=true;
      el('terug').hidden=false;
      melding(geweigerd);
      return;
    }
    await updatePassword(inspecteur,wachtwoord);
    el('keuze').reset();
    location.replace('inspectie.html');
  });
};
el('herstel').onclick=()=>voerUit(async()=>{
  if(!el('email').reportValidity())return;
  try{await sendPasswordResetEmail(auth,email())}
  catch(e){if(e.code!=='auth/user-not-found')throw e}
  melding('Als dit adres een account heeft, ontvangt u een e-mail om uw wachtwoord te herstellen. Kijk ook bij ongewenste e-mail. Kom daarna terug naar deze pagina.');
});
el('toonLogin').hidden=el('huidig').hidden=el('herstel').hidden=el('wachtwoord').disabled=uitnodiging;
el('wachtwoord').required=!uitnodiging;
el('terug').hidden=!uitnodiging;
el('tip').hidden=uitnodiging;
if(uitnodiging){
  el('titel').textContent='Uw uitnodiging openen';
  el('info').textContent='Vul het werkadres in waarop u deze uitnodiging ontving. Daarna kiest u zelf uw wachtwoord.';
  el('submit').textContent='Verder naar wachtwoord kiezen';
}
el('login').hidden=false;
melding('');
