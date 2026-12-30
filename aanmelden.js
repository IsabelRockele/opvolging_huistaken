import {dag,grens,status,bronnen,kies} from './regeling.mjs';
async function regelScherm(klassen,alle,jaar,lees,rol,simulatie=false){
 const vandaag=dag(Date.now()), einde=jaar.slice(-4)+'-08-31';
 const tekst=(id,t)=>el(id).textContent=t;
 const voeg=(doel,t,klik)=>{
   const n=document.createElement(klik?'button':'p');n.textContent=t;
   if(klik){n.type='button';n.onclick=klik}
   if(simulatie&&t==='Stopzetten'){n.disabled=true;n.onclick=null}
   el(doel).append(n);
 };
 const kiesMail=verbindMails(alle);
 const schermen=['mails','overzicht','beheer','regeling','kopie','handleiding'];
 const open=(id,focus=true)=>{
   for(const naam of schermen)toon(naam,id===naam);
   for(const knop of document.querySelectorAll('[data-scherm]')){
     knop.setAttribute('aria-pressed',String(knop.dataset.scherm===id));
     knop.onclick=()=>open(knop.dataset.scherm);
   }
   if(id&&focus){
     el(id).querySelector('h2')?.setAttribute('tabindex','-1');
     el(id).querySelector('h2')?.focus({preventScroll:true});
     el(id).scrollIntoView({block:'start'});
   }
 };
 for(const knop of document.querySelectorAll('[data-mail]')){
   knop.onclick=()=>{kiesMail(knop.dataset.mail);open('mails')};
 }
 toon('keuzes');toon('leerlingroutes',['beheerder','secretariaat'].includes(rol));
 tekst('beheerjaar',(rollen[rol]||'Hoofdbeheerder')+' · Schooljaar '+jaar);
 const start={klassen:'overzicht',regeling:'regeling',personeel:'beheer',mails:'mails'}[location.hash.slice(1)];
 if(start==='mails')kiesMail();
 open(start,false);
 function nieuwVast(klas=''){
   el('lijst').value='';el('lijst').onchange();open('beheer');
   el('klas').value=klas;el('klas').onchange();el('adres').focus();
 }
 el('groep').add(new Option('Kies een klas',''));
 for(const [klas,k] of klassen){
   el('groep').add(new Option(klas,klas));
   const kaart=document.createElement('article');
   el('koppelingen').append(kaart);
   function regel(t,actie,tag='p'){
     const n=document.createElement(actie?'button':tag);n.textContent=t;
     if(actie){n.type='button';n.onclick=actie}
     kaart.append(n);
   }
   regel(klas,null,'h3');
   if(!k.leerkracht_emails?.length)regel('Geen klasmail ingevuld');
   for(const adres of k.leerkracht_emails||[]){
     regel(adres);
     const toegang=alle.get(adres.trim().toLowerCase());
     const geldig=toegang?.actief&&(!toegang.tot||toegang.tot.toMillis()>Date.now());
     const info=!toegang?'Nog geen nieuwe toegang voor dit adres':!geldig?'Toegang ingetrokken of verlopen':
       toegang.los?'Alleen tijdelijke toegang':!toegang.uid?'Toegang bewaard · eerste aanmelding nog nodig':'Account gekoppeld';
     regel(info,null,'small');
   }
   for(const [,p] of alle)if(p.extra?.klas===klas && ['Gepland','Actief'].includes(status(p.extra)))
     regel(status(p.extra)+' · '+p.extra.naam+' tot en met '+dag(p.extra.tot.toMillis()-1));
   regel('Vervanging regelen voor '+klas,()=>{open('regeling');vul('',null,klas);el('invaller').focus()});
   regel('Vaste collega toevoegen aan '+klas,()=>nieuwVast(klas));
 }
 function laadBron(){
   const k=klassen.get(el('groep').value), lijst=k?bronnen(k,alle):[];
   el('vaste').replaceChildren();
   if(lijst.length!==1)el('vaste').add(new Option('Kies een vaste leerkracht',''));
   for(const b of lijst)el('vaste').add(new Option(b.naam,b.uid));
   tekst('uitlegKlas',!k?'':lijst.length?'De bestaande klaslijst van '+k.klas+' blijft behouden.':'De vaste leerkracht moet eerst met een bevestigd schoolaccount gekoppeld worden.');
   el('plan').disabled=simulatie||!lijst.length;
 }
 let bewerk='';
 function kiesRol(){
   const zorg=el('invalrol').value==='zorgleerkracht';
   toon('zorgmelding',zorg);toon('klaskeuze',!zorg);
   el('groep').required=el('vaste').required=!zorg;
   if(zorg)el('plan').disabled=simulatie;else laadBron();
 }
 el('invalrol').onchange=kiesRol;
 function vul(mail='',v=null,klas=''){
   el('nieuw').hidden=!v;
   bewerk=mail;
   el('invalmail').value=mail;el('invaller').value=v?.naam||'';
   el('groep').value=v?.klas||klas;el('invalrol').value=v && !v.klas?'zorgleerkracht':'klasleerkracht';
   el('invalrol').disabled=!!v;kiesRol();
   if(v)el('vaste').value=v.bron;
   for(const id of ['invalmail','groep','vaste','vanaf','invaller'])el(id).disabled=!!v;
   el('vanaf').min=v?dag(v.vanaf.toMillis()):vandaag;
   el('vanaf').max=el('tot').max=einde;
   el('vanaf').value=v?dag(v.vanaf.toMillis()):vandaag;
   el('tot').value=v?dag(v.tot.toMillis()-1):'';
   el('tot').min=v?dag(v.tot.toMillis()):vandaag;
   tekst('plan',v?'Verlenging bewaren':'Vervanging opslaan');tekst('melding','');
 }
 el('groep').onchange=laadBron;el('nieuw').onclick=()=>vul();vul();
 const beheerder=auth.currentUser;
 async function bewaar(mail,v){
   if(simulatie)return;
   const oud=alle.get(mail);
   const rol=v.klas?'klasleerkracht':'zorgleerkracht';
   if(mail===beheerder.email.toLowerCase() || mail===v.bronMail || (v.actief && oud && (oud.rol!==rol||(!v.klas&&!oud.los)||oud.bron||!oud.actief||(v.bron&&oud.uid===v.bron)||oud.tot?.toMillis()<v.tot.toMillis())))
     throw Error('Kies een ander persoonlijk adres of controleer de bestaande personeelsrol.');
   const log=doc(collection(db,'vervangHistoriek'));
   await runTransaction(db,async tx=>{
     const ref=pas(mail), nu=(await tx.get(ref)).data();
     if(!!nu!==!!oud || nu?.extra?.id!==oud?.extra?.id || nu?.uid!==oud?.uid || nu?.op?.toMillis()!==oud?.op?.toMillis())throw Error('De toegang is intussen gewijzigd. Vernieuw de pagina.');
     const audit={door:beheerder.uid,op:serverTimestamp()};
     const extra={...v,...audit,id:log.id};
     if(nu)tx.update(ref,{extra});
     else tx.set(ref,{...audit,uid:'',rol,klas:'',jaar,bron:'',tot:null,actief:true,los:true,extra});
     tx.set(log,{mail,extra});
   });
   bevestigOpslag(mail,'tijdelijk',v.actief);
   location.hash='regeling';location.reload();
 }
 async function probeer(fn){
   try{await fn()}catch(e){tekst('melding',e.code?'Bewaren mislukt. Vernieuw en controleer de koppeling.':e.message);el('melding').scrollIntoView()}
 }
 if(!simulatie)el('inplannen').onsubmit=e=>{
   e.preventDefault();probeer(async()=>{
     const mail=el('invalmail').value.trim().toLowerCase(),naam=el('invaller').value.trim();
     const zorg=el('invalrol').value==='zorgleerkracht';
     const klas=zorg?'':el('groep').value, bron=zorg?'':el('vaste').value;
     const b=zorg?{mail:''}:bronnen(klassen.get(klas),alle).find(x=>x.uid===bron);
     if(!naam||!b)throw Error('Controleer de naam en de vaste leerkracht.');
     if(!bewerk && ['Actief','Gepland'].includes(status(alle.get(mail)?.extra)))throw Error('Deze collega heeft al een vervanging. Verleng of stop ze eerst.');
     const vanaf=grens(el('vanaf').value),tot=grens(el('tot').value,true);
     if(tot<=vanaf || tot<=new Date())throw Error('Controleer de periode.');
     if(!confirm(mail+' toegang geven tot '+(klas||'alle klassen als zorgleerkracht')+' van '+dag(vanaf)+' tot en met '+dag(tot-1)+'?'))return;
     await bewaar(mail,{naam,bron,bronMail:b.mail,klas,jaar,vanaf:Timestamp.fromDate(vanaf),tot:Timestamp.fromDate(tot),actief:true});
   });
 };
 for(const [mail,p] of alle){
   if(p.rol==='klasleerkracht'&&p.actief)el('collegas').append(new Option(mail,mail));
   const v=p.extra;
   if(!v || !['Actief','Gepland'].includes(status(v)))continue;
   voeg('lopende',status(v)+' · '+v.naam+' ('+mail+') · '+(v.klas||'schoolbrede zorg')+' · '+dag(v.vanaf.toMillis())+' t/m '+dag(v.tot.toMillis()-1));
   voeg('lopende','Voorbeeldmail voor '+v.naam,()=>{open('mails');kiesMail('tijdelijk',mail)});
   voeg('lopende','Verlengen',()=>{vul(mail,v);el('tot').focus()});
   voeg('lopende','Stopzetten',()=>{if(confirm('Vervanging van '+v.naam+' in '+(v.klas||'schoolbrede zorg')+' stopzetten? De vaste toegang blijft behouden.'))probeer(()=>bewaar(mail,{...v,actief:false}))});
 }
 if(!simulatie)try{
   const laatst=JSON.parse(sessionStorage.getItem('beheerResultaat')||'null');
   sessionStorage.removeItem('beheerResultaat');
   if(laatst?.door===beheerder.uid&&Date.now()-laatst.tijd<60000){
     const {mail,type,actief}=laatst;
     const p=alle.get(mail);
     const bericht=type==='tijdelijk'?(actief?'Vervanging bewaard':'Vervanging stopgezet'):(actief?'Toegang bewaard':'Toegang ingetrokken');
     tekst('opslagtekst',bericht+' voor '+mail+'. Er is geen e-mail verstuurd.');
     toon('naOpslag');
     if(actief&&uitnodiging(mail,p,type)){
       toon('naOpslagMail');
       el('naOpslagMail').onclick=()=>{open('mails');kiesMail(type,mail)};
     }
     if(type==='vast'&&[...el('lijst').options].some(o=>o.value===mail)){
       el('lijst').value=mail;el('lijst').onchange();
     }
   }
 }catch{}
 const logs=(await lees('vervangHistoriek')).map(d=>d.data()).sort((a,b)=>a.extra.op.toMillis()-b.extra.op.toMillis());
 const laatste=new Map();
 for(const {mail,extra:v} of logs){
   const wie=[...alle].find(([,p])=>p.uid===v.door)?.[0]||v.door;
   const vorige=laatste.get(mail),actie=!v.actief?'Stopgezet':vorige?.actief && vorige.tot.toMillis()>v.op.toMillis()?'Verlengd':'Ingepland';
   laatste.set(mail,v);
   const regel=document.createElement('p');
   regel.textContent=v.op.toDate().toLocaleString('nl-BE')+' · '+actie+' door '+wie+' · '+v.naam+' ('+mail+') · '+(v.klas||'schoolbrede zorg')+' · '+dag(v.vanaf.toMillis())+' t/m '+dag(v.tot.toMillis()-1);
   el('historiek').prepend(regel);
 }
}


function bevestigOpslag(mail,type,actief){
 try{sessionStorage.setItem('beheerResultaat',JSON.stringify({mail,type,actief,door:auth.currentUser.uid,tijd:Date.now()}))}catch{}
}

function uitnodiging(mail,p,soort,nu=Date.now()){
 const tijdelijk=soort==='tijdelijk';
 if(!p?.actief||!['klasleerkracht','zorgleerkracht'].includes(p.rol)||(p.tot&&p.tot.toMillis()<=nu))return null;
 const v=tijdelijk?p.extra:p;
 if(tijdelijk?(!v||!['Actief','Gepland'].includes(status(v,nu))):p.los)return null;
 const datum=ms=>new Date(ms).toLocaleDateString('nl-BE',{timeZone:'Europe/Brussels',day:'numeric',month:'long',year:'numeric'});
 const rol=p.rol==='zorgleerkracht'?'zorgleerkracht':'klasleerkracht';
 const waar=v.klas?' voor '+v.klas:'';
 const periode=tijdelijk?' van '+datum(v.vanaf.toMillis())+' tot en met '+datum(v.tot.toMillis()-1):v.tot?' tot en met '+datum(v.tot.toMillis()-1):'';
 const link=new URL('aanmelden.html',location.href).href;
 const intro=tijdelijk
   ? 'Bedankt dat je de vervanging opneemt. Je krijgt als '+rol+waar+periode+' toegang tot de schooltools. Meld je vanaf de eerste dag van je vervanging aan. De tijdelijke toegang stopt vanzelf na de laatste dag.'
   : 'Welkom bij GO! Basisschool De Linde! We hebben je toegang als '+rol+waar+periode+' klaargezet.';
 return {
  onderwerp:(tijdelijk?'Je vervanging':'Welkom bij De Linde')+waar+' · Aanmelden bij de schooltools',
  tekst:`Dag ${tijdelijk?v.naam:'collega'},

${intro}

Open op je computer ${link}
Meld je aan met ${mail}.

Heb je al een account bij onze schooltools? Kies ‘Inloggen’ met je eigen wachtwoord. Ben je het vergeten? Gebruik ‘Wachtwoord vergeten’.

Gebruik je onze schooltools voor het eerst?
1. Vul het e-mailadres hierboven in, kies zelf een wachtwoord. Open ‘Eerste keer aanmelden’ en klik op ‘Eerste keer registreren’.
2. Open de bevestigingsmail van noreply@huiswerkapp-a311e.firebaseapp.com en bevestig je e-mailadres. Kijk ook bij ongewenste e-mail.
3. Ga terug naar de aanmeldpagina en kies ‘Inloggen’.

Heb je Schooltools al gekoppeld? Gebruik de code die nu bij Schooltools staat. Anders helpt het aanmeldscherm je stap voor stap.

1. Zoek Microsoft Authenticator op je gsm. Het icoon is een blauw hangslot met een poppetje. Heb je de app nog niet? Installeer Microsoft Authenticator van Microsoft Corporation via Google Play of de App Store.
2. Open de app. Tik rechtsboven op + en kies ‘Ander account (Google, Facebook, enzovoort)’.
3. Klik op je laptop op ‘Mijn QR-code maken’. Scan de QR-code met de app. Typ de zes cijfers bij Schooltools / DeLinde op je laptop en klik op ‘Code bevestigen’.
4. Klik na de bevestiging op ‘Afmelden’. Meld je opnieuw aan met je e-mailadres en wachtwoord.
5. Wacht tot de zes cijfers in de app veranderen. Vul de nieuwe code in. Na het zesde cijfer wordt de code automatisch gecontroleerd.

${v.klas?(tijdelijk&&!p.los?'Kies op de startpagina ‘Naar vervanging '+v.klas+'’. ':'')+'Controleer of je '+v.klas+' ziet. Werk verder met de bestaande klaslijst.':'Je vindt de zorgtools op de startpagina.'} Klopt er iets niet? Antwoord gerust op deze mail. Deel je wachtwoord, QR-code of zescijferige code met niemand.

Vriendelijke groeten

Het schoolteam
GO! Basisschool De Linde`
 };
}

function standaardMail(soort){
 if(soort==='inspectie')return {
   onderwerp:'Uw bezoek aan GO! Basisschool De Linde',
   tekst:`Beste inspecteur,

U kunt de schooltools al vóór uw fysieke bezoek raadplegen zodra de afgesproken toegangsperiode ingaat. U kunt de gegevens alleen lezen.

De eerste keer
1. Open de persoonlijke uitnodiging die u apart ontvangt van noreply@huiswerkapp-a311e.firebaseapp.com. Kijk ook bij ongewenste e-mail.
2. Klik op de link en vul het werkmailadres in waarop u de uitnodiging ontving.
3. Kies zelf een wachtwoord van minstens 12 tekens, herhaal het en klik op ‘Bewaren en verdergaan’.

Bij elk volgend bezoek
Bewaar deze vaste aanmeldpagina bij uw favorieten.
${new URL('inspectie-aanmelden.html',location.href).href}
Meld u daar aan met uw werkmailadres en wachtwoord. U hebt geen nieuwe uitnodiging nodig. Via ‘Wachtwoord vergeten?’ kunt u zelf een nieuw wachtwoord kiezen.

Deel uw uitnodiging en wachtwoord met niemand. Is de uitnodiging verlopen voordat u een wachtwoord kon kiezen? Neem dan contact op met de school. Meld u na gebruik af. Op de afgesproken eindtijd stopt uw toegang automatisch.

Met vriendelijke groeten
De directie
GO! Basisschool De Linde`};
 const tijdelijk=soort==='tijdelijk';
 return {
   onderwerp:(tijdelijk?'Je vervanging bij De Linde':'Welkom bij De Linde')+' · Schooltools',
   tekst:`Dag collega,

${tijdelijk?'Bedankt dat je de vervanging opneemt. Je tijdelijke toegang loopt van de eerste tot en met de laatste afgesproken dag.':'Welkom bij GO! Basisschool De Linde!'}

Open ${new URL('aanmelden.html',location.href).href} en gebruik het schooladres waarop je deze mail krijgt.

Heb je al een account? Kies ‘Inloggen’ en gebruik je eigen wachtwoord.
Meld je je voor het eerst aan? Kies zelf een wachtwoord. Open ‘Eerste keer aanmelden’ en klik op ‘Eerste keer registreren’. Bevestig je adres via de mail van noreply@huiswerkapp-a311e.firebaseapp.com. Kijk ook bij ongewenste e-mail. Ga daarna terug en kies ‘Inloggen’.

${tijdelijk?'Heb je ook een eigen klas? Klik dan op ‘Naar vervanging’ bij de juiste klas. ':''}Gebruik de bestaande klaslijst. Ontbreekt er iets? Antwoord gerust op deze mail.

Vriendelijke groeten
Het schoolteam
GO! Basisschool De Linde`};
}

function verbindMails(alle){
 const lijst=el('ontvanger');
 let type='vast';
 function toonMail(inhoud){
   el('onderwerp').value=inhoud.onderwerp;el('berichttekst').value=inhoud.tekst;toon('mailvak');
 }
 let reeks=0;
 function leeg(){
   reeks++;toon('mailvak',false);
   el('voorbeeldstatus').textContent=el('onderwerp').value=el('berichttekst').value='';
 }
 function kiesSoort(){
   leeg();
   const inspectie=type==='inspectie';
   toon('inspectieroute',inspectie);toon('personeelsmail',!inspectie);
   el('mailtitel').textContent='Voorbeeldmail · '+({vast:'Nieuwe collega',tijdelijk:'Vervanger',inspectie:'Inspectie'})[type];
   el('mailuitleg').textContent=inspectie?'Kopieer deze uitleg naar je mailprogramma. Verstuur eenmalig de persoonlijke uitnodiging zodra de toegang ingaat. Dat kan al vóór het fysieke bezoek.':'Kopieer de mail naar je mailprogramma. Stuur hem zodra je de toegang hebt ingesteld.';
   toonMail(standaardMail(type));
   lijst.replaceChildren(new Option('Algemene mail',''));
   if(inspectie)return;
   for(const [mail,p] of alle){
     if(!uitnodiging(mail,p,type))continue;
     const v=type==='tijdelijk'?p.extra:p;
     lijst.add(new Option(mail+' · '+(v.klas||rollen[p.rol]),mail));
   }
   toon('personeelsmail',lijst.options.length>1);
 }
 async function lees(){
   const mail=lijst.value,id=reeks;
   if(!mail)return standaardMail(type);
   try{
     const p=(await getDocFromServer(pas(mail))).data();
     if(id!==reeks)return;
     const inhoud=uitnodiging(mail,p,type);
     if(!inhoud)throw Error();
     return inhoud;
   }catch{
     if(id===reeks){leeg();el('voorbeeldstatus').textContent='De toegang is niet meer geldig of kon niet gecontroleerd worden. Vernieuw Beheer.'}
   }
 }
 lijst.onchange=async()=>{
   leeg();const inhoud=await lees();if(!inhoud)return;
   el('onderwerp').value=inhoud.onderwerp;el('berichttekst').value=inhoud.tekst;toon('mailvak');
 };
 for(const [id,veld] of [['kopieOnderwerp','onderwerp'],['kopieTekst','berichttekst']]){
   el(id).onclick=async()=>{
     const inhoud=await lees();if(!inhoud)return;
     if(el('onderwerp').value!==inhoud.onderwerp||el('berichttekst').value!==inhoud.tekst){
       await lijst.onchange();el('voorbeeldstatus').textContent='De toegang is gewijzigd. Controleer de nieuwe tekst vóór je kopieert.';return;
     }
     const v=el(veld);
     try{await navigator.clipboard.writeText(v.value);el('voorbeeldstatus').textContent='Gekopieerd. Plak dit met Ctrl + V in je eigen e-mail.'}
     catch{v.focus();v.select();el('voorbeeldstatus').textContent='Druk op Ctrl + C om de selectie te kopiëren.'}
   };
 }
 return (keuze='vast',mail='')=>{
   type=keuze;kiesSoort();
   if(mail){lijst.value=mail;if(lijst.value)lijst.onchange()}
 };
}

import {schoolcode,bewaakHerstel,proefAccount} from './schoolcode.mjs?v=gsm7a';
import {terugNaarGratis,afmeldenGratis} from './zisa-koppeling.mjs?v=gsm7team1';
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
const el=id=>document.getElementById(id);
function toon(id,ja=true){
 el(id).hidden=!ja;
 if(id==='login'){
   if(ja)el('schoolmelding').append(el('bericht'));
   else el('voorbereiding').before(el('bericht'));
 }
}
const oog=el('oog'),veld=el('wachtwoord');
function toonWachtwoord(tonen){
 veld.type=tonen?'text':'password';
 oog.setAttribute('aria-pressed',String(tonen));
 oog.title=tonen?'Wachtwoord verbergen':'Wachtwoord tonen';
 oog.setAttribute('aria-label',oog.title);
}
oog.addEventListener('click',()=>toonWachtwoord(veld.type==='password'));
el('account').addEventListener('submit',()=>toonWachtwoord(false));
document.addEventListener('visibilitychange',()=>{if(document.hidden)toonWachtwoord(false)});
window.addEventListener('pagehide',()=>toonWachtwoord(false));

const meld=t=>el('bericht').textContent=t;
const terugDoel=new URLSearchParams(location.search).get('naLogin');
const gsmToestel=navigator.userAgentData?.mobile??/Android.*Mobile|iPhone|iPod/i.test(navigator.userAgent);
const huiswerkGsm=fase==='school'&&location.pathname.endsWith('/aanmelden.html')&&
  (terugDoel==='huiswerkklas-gsm'||(terugDoel==='huiswerkklas'&&gsmToestel));
// Een snelkoppeling kan ook op de algemene login uitkomen. Daar nooit automatisch
// doorsturen: dezelfde pagina dient voor de beveiligde toegang tot Schooltools.
const gsmKnop=fase==='school'&&gsmToestel&&!terugDoel&&location.pathname.endsWith('/aanmelden.html')
  ?el('openHuiswerkpas'):null;
async function toonGsmKnop(){
  if(!gsmKnop)return;
  gsmKnop.hidden=true;
  if(document.hidden||auth.currentUser||loginBegonnen||sessionStorage.getItem('zisaTerug'))return;
  try{
    const {leesPas}=await import('./huiswerkpas.mjs?v=gsm7team1');
    const geldig=await leesPas();
    gsmKnop.hidden=!geldig||document.hidden||!!auth.currentUser||loginBegonnen;
  }catch{gsmKnop.hidden=true}
}
function openGsmLijst(){
  sessionStorage.removeItem('zisaTerug');
  location.replace('huiswerkklas.html?modus=gsm&naCode=1&v=gsm7b');
}
// Een geïnstalleerde app kan een eerder geopend aanmeldscherm hervatten.
let controleBezig=false,loginBegonnen=false;
async function hervatHuiswerk(){
  if(!huiswerkGsm||!gsmToestel||loginBegonnen||controleBezig||auth.currentUser)return false;
  controleBezig=true;
  try{
    const {leesPas}=await import('./huiswerkpas.mjs?v=gsm7team1');
    if(await leesPas()&&!loginBegonnen&&!auth.currentUser){
      openGsmLijst();return true;
    }
  }catch{
    // Een onbereikbare pas geeft nooit toegang tot gegevens.
    meld('Controleer je verbinding. De gsm-pas kon niet worden gecontroleerd.');
  }finally{controleBezig=false}
  return false;
}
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
     meld(['auth/invalid-verification-code','auth/invalid-totp-code','auth/invalid-totp-verification-code'].includes(err.code)?'Wacht op de volgende code in je app en probeer opnieuw.':
       err.code==='auth/invalid-credential'?'Controleer je e-mailadres en wachtwoord.':
       err.code==='auth/email-already-in-use'?'Je hebt al een account. Kies Inloggen.':
       err.code==='auth/weak-password'?'Kies een sterker wachtwoord.':
       err.code==='auth/operation-not-allowed'||err.code==='auth/unsupported-first-factor'?'De authenticator is nog niet beschikbaar in Firebase. Je huidige aanmelding blijft werken.':
       err.code==='auth/requires-recent-login'?'Meld af, log opnieuw in en open meteen Beheer.':
       err.code==='auth/too-many-requests'?'Te veel pogingen. Probeer later opnieuw.':
       'Dit is niet gelukt. Meld opnieuw aan of vraag hulp aan de school.');
     if(id==='controle' && !el('factor').hidden) el('code').focus();
     else window.scrollTo(0,0);
   } finally {knop.disabled=false}
 });
}
let netGekoppeld=false;
async function uit(){
 wisSleutel();
 if(!netGekoppeld)await afmeldenGratis(auth);
 await signOut(auth);
 if(netGekoppeld)sessionStorage.setItem('schoolcodeUitleg','ja');
 location.reload();
}
actie('uit','click',uit);
actie('herstel','click',async()=>{
 if(!el('mail').reportValidity())return;
 await sendPasswordResetEmail(auth,el('mail').value.trim());
 meld('Controleer je mailbox als je al een account hebt.');
});
actie('account','submit',async e=>{
 loginBegonnen=true;
 if(fase==='school')await setPersistence(auth,browserSessionPersistence);
 const login=e.submitter?.value==='nieuw'?createUserWithEmailAndPassword:signInWithEmailAndPassword;
 try {
   const {user}=await login(auth,el('mail').value.trim(),el('wachtwoord').value);
   await start(user);
 } catch(err){
   if(err.code!=='auth/multi-factor-auth-required') throw err;
   const resolver=getMultiFactorResolver(auth,err);
   const hint=resolver.hints.find(h=>h.factorId==='totp');
   if(!hint) throw err;
   toon('login',false);toon('factor');toon('uit');
   meld(netGekoppeld?'Wacht tot de zes cijfers in Microsoft Authenticator veranderen. Vul de nieuwe code in.':'');
   toon('koppelCode',false);toon('autoCode');
   bevestig=async code=>{
     const {user}=await resolver.resolveSignIn(TOTP.assertionForSignIn(hint.uid,code));
     await start(user,true);
   };
   const veld=el('code');
   veld.setAttribute('aria-describedby','autoCode');
   veld.oninput=()=>{
     if(!veld.disabled && /^[0-9]{6}$/.test(veld.value)){
       veld.form.requestSubmit(veld.form.querySelector('button'));
     }
   };
   veld.focus();
 } finally {el('wachtwoord').value=''}
});
actie('controle','submit',async()=>{
 const veld=el('code'),code=veld.value;
 if(veld.disabled || !/^[0-9]{6}$/.test(code))return;
 veld.disabled=true;
 veld.value='';
 try{await bevestig(code)}finally{veld.disabled=false}
});
async function start(user,verseCode=false){
 if(fase==='school'&&proefAccount(user)){
   const {controleerProef}=await import('./toestelproef.mjs?v=gsm7team1');
   if(!await controleerProef(auth,db,user,(await user.getIdTokenResult()).claims)){
     await aanmelding(null);meld('Je aanmelding is verlopen of beëindigd. Meld je opnieuw aan.');return;
   }
 }
 if(fase==='school' && user && location.pathname.endsWith('/beheer.html') && schoolcode((await user.getIdTokenResult()).claims)){
   const {voorbeeldRol,toonVoorbeeld}=await import('./beheervoorbeeld.mjs');
   const rol=voorbeeldRol(user);
   if(rol){
     toon('verder');
     meld('Open de simulatie opnieuw via Rol aanpassen op de startpagina.');
     if(!user?.email || rol==='ongeldig')return;
     const p=(await getDocFromServer(pas(user.email.toLowerCase()))).data();
     if(!p?.actief||p.uid!==user.uid||p.rol!=='beheerder'||(p.tot&&p.tot.toMillis()<=Date.now()))return;
     if((await getDocFromServer(doc(db,'schoolrollen',user.uid))).data()?.rol!=='beheerder')return;
     toonVoorbeeld(rol);
     meld('Aangemeld als '+user.email);
     await beheer(rol,true);return;
   }
 }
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
 await aanmelding(user,verseCode);
}
function wisSleutel(){
 el('code').oninput=null;
 el('code').value='';el('sleutel').textContent='';
 el('qr').removeAttribute('src');el('qr').hidden=true;
 el('uitleg').querySelector('details').open=false;
}
window.addEventListener('pagehide',()=>{wisSleutel();bevestig=null});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function instellen(user,ref){
 el('code').oninput=null;
 el('code').removeAttribute('aria-describedby');
 toon('autoCode',false);toon('koppelCode');
 await user.reload();
 const factor=multiFactor(user);
 if(factor.enrolledFactors.length){
   meld('Je authenticator is al gekoppeld. Meld af en opnieuw aan om je code in te vullen.');
   return;
 }
 meld('Beveilig je schoolaccount. Je hoeft dit maar een keer in te stellen.');
 toon('factor');toon('uitleg');toon('controle',false);toon('maakCode');
 el('maakCode').onclick=async()=>{
   const knop=el('maakCode');
   knop.disabled=true;
   try{
     const geheim=await TOTP.generateSecret(await factor.getSession());
     if(auth.currentUser!==user)return;
     el('sleutel').textContent=geheim.secretKey;
     if(typeof window.qrcode==='function'){
       const qr=window.qrcode(0,'M');
       qr.addData(geheim.generateQrCodeUrl('DeLinde','Schooltools'));
       qr.make();el('qr').src=qr.createDataURL(6,24);toon('qr');
     }else el('uitleg').querySelector('details').open=true;
     toon('maakCode',false);toon('scanblok');toon('controle');
     meld('Scan de QR-code of voer de sleutel handmatig in.');
     el('scanblok').scrollIntoView({block:'start'});
     bevestig=async code=>{
       const p=(await getDocFromServer(ref)).data();
       if(auth.currentUser!==user||!kies(p,null)||(p.uid&&p.uid!==user.uid)||factor.enrolledFactors.length)throw Error();
       await factor.enroll(TOTP.assertionForEnrollment(geheim,code),'Schooltools De Linde');
       wisSleutel();bevestig=null;toon('factor',false);
       netGekoppeld=true;
       meld('Je authenticator is gekoppeld!');
       toon('laatsteStap');
       el('uit').textContent='Afmelden';
       el('uit').focus();
     };
   }catch{
     wisSleutel();meld('De koppeling kon niet starten. Meld af en opnieuw aan of vraag de hoofdbeheerder om hulp.');
   }finally{knop.disabled=false}
 };
}
async function aanmelding(user,verseCode=false){
 if(!user){
   netGekoppeld=sessionStorage.getItem('schoolcodeUitleg')==='ja';
   sessionStorage.removeItem('schoolcodeUitleg');
   toon('login');meld(netGekoppeld?'Meld je opnieuw aan met je e-mailadres en wachtwoord. Hou je gsm bij de hand.':'');return;
 }
 toon('login',false);toon('factor',false);toon('uit');
 const token=await user.getIdTokenResult();
 if(token.claims.firebase?.sign_in_provider!=='password'){meld('Meld je aan met je schooladres en wachtwoord.');return}
 const mail=user.email.toLowerCase(), ref=pas(mail);
 let p;
 try{p=(await getDocFromServer(ref)).data()}
 catch(e){if(user.emailVerified||e.code!=='permission-denied')throw e}
 if(!user.emailVerified && (!p || (kies(p,null)&&(!p.uid||p.uid===user.uid)))){
   await sendEmailVerification(user);
   await signOut(auth);
   meld('Bevestig je e-mailadres via de mail. Kijk ook bij ongewenste mail. Meld daarna opnieuw aan.'+(fase==='proef'?' Open vervolgens Beheer.':''));
   el('uit').textContent='Terug naar aanmelden';return;
 }

 if(!kies(p,null) || (p.uid && p.uid!==user.uid) || (p.tot && p.tot.toMillis()<=Date.now())){
   meld('Er is geen actieve toegang voor dit account. Contacteer de school.');return;
 }
 const stap=schoolcode(token.claims);
 if(!stap || (stap==='herstel' && new URLSearchParams(location.search).has('koppelen'))){
   await instellen(user,ref);return;
 }
 if(!p.uid) await runTransaction(db,async tx=>{
   const nu=(await tx.get(ref)).data();
   if(!nu.uid) tx.update(ref,{uid:user.uid});
 });
 const rolRef=doc(db,'schoolrollen',user.uid);
 const bevestigd=await runTransaction(db,async tx=>{
   const nu=(await tx.get(ref)).data(), rol=(await tx.get(rolRef)).data();
   if(nu.uid!==user.uid || !nu.actief || nu.rol!==p.rol) throw Error();
   if(rol?.rol!==nu.rol) tx.set(rolRef,{rol:nu.rol},{merge:true});
   return nu;
 });
 const terug=new URLSearchParams(location.search).get('naLogin');
 if(verseCode&&gsmToestel&&huiswerkGsm&&stap==='code'){
   const {kiesToestel}=await import('./toestelproef.mjs?v=gsm7team1');
   try{await kiesToestel(auth,db,user,token.claims,bevestigd)}
   catch{
     await signOut(auth);
     await aanmelding(null);
     meld('Huiswerkklas kon deze gsm niet onthouden. Meld opnieuw aan en laat het vinkje uit.');return;
   }
 }
 if(huiswerkGsm){openGsmLijst();return}
 if(terugNaarGratis())return;
 if(['huiswerkklas','huiswerkklas-gsm'].includes(terug)) el('verder').href+='?naLogin='+terug;
 if(!location.pathname.endsWith('/beheer.html') || !['directie','secretariaat','zorgcoordinator','beheerder'].includes(p.rol)){
   location.replace(el('verder').href);return;
 }
 bewaakHerstel(token.claims);meld('Aangemeld als '+mail);toon('verder');
 await beheer(p.rol);
 if(p.rol==='beheerder'&&proefAccount(token.claims)&&stap==='code'){
   import('./codeoverzicht.mjs').then(m=>m.koppelOverzicht(auth,user,p.rol,token.claims))
     .catch(()=>{el('codeoverzicht').hidden=true});
 }
 if(p.rol==='beheerder'&&proefAccount(token.claims)){
   (await import('./toestelproef.mjs?v=gsm7team1')).bewaakProef(auth,db,user,token.claims);
 }
 if(p.rol==='beheerder')toon('herstelUitleg');
}

async function beheer(rol,simulatie=false){
 toon('bezoek');
 const datum=new Date(), y=datum.getFullYear()-(datum.getMonth()<8?1:0), jaar=y+'-'+(y+1);
 backUp(db,auth,rol,jaar,simulatie);
 const lees=async naam=>(await getDocsFromServer(collection(db,naam))).docs;
 const klassen=new Map(), passen=new Map(), alle=new Map();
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
   const p=d.data();alle.set(d.id,p);
   if(p.los || !Object.hasOwn(rollen,p.rol) || (rol!=='beheerder'&&!p.rol.endsWith('leerkracht')) || p.uid===auth.currentUser.uid) continue;
   passen.set(d.id,p);
   optie('lijst',d.id+' · '+rollen[p.rol]+(p.actief?(p.tot?.toMillis()<=Date.now()?' · verlopen':''):' · ingetrokken'),d.id);
 }
 function velden(){
   const klas=el('klas').value, k=klassen.get(klas), leraar=el('rol').value==='klasleerkracht';
   toon('zorg',el('rol').value==='zorgleerkracht');toon('vasteKlasKeuze',leraar);if(!leraar)el('klas').value='';el('klas').required=leraar;
   el('bron').replaceChildren();optie('bron','Geen vervanging','');
   toon('vervang',false);el('einde').required=false;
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
     if(!!nu!==!!oud || (nu && (nu.op?.toMillis()!==oud.op?.toMillis()||nu.uid!==oud.uid||nu.extra?.id!==oud.extra?.id)))throw Error();
     const ids=new Set();
     if(oud?.klas && oud.jaar===jaar) ids.add(oud.jaar+'_'+oud.klas);
     if(actief && klas) ids.add(jaar+'_'+klas);
     const docs=await Promise.all([...ids].map(id=>tx.get(doc(db,'klasleerkrachten',id))));
     tx.set(ref,{...p,...(oud?.extra?{extra:oud.extra}:{}),actief,door:auth.currentUser.uid,op:serverTimestamp()});
     for(const d of docs){
       if(!d.exists()||d.data().actief===false)throw Error('Klas niet beschikbaar');
       const mails=(d.data().leerkracht_emails||[]).filter(m=>m!==mail);
       if(actief && d.id===jaar+'_'+klas)mails.push(mail);
       tx.update(d.ref,{leerkracht_emails:mails,laatsteKoppeling:mail});
     }
   });
   bevestigOpslag(mail,'vast',actief);location.hash='personeel';location.reload();
 }
 if(!simulatie){actie('wijzig','submit',()=>opslaan(true));actie('stop','click',()=>opslaan(false))}
 velden();await regelScherm(klassen,alle,jaar,lees,rol,simulatie);
}
await auth.authStateReady();
if(fase==='school')await setPersistence(auth,browserSessionPersistence);
if(huiswerkGsm){
  document.querySelector('#account h2').textContent='Aanmelden bij Huiswerkklas';
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)hervatHuiswerk()});
}
if(gsmKnop){
  gsmKnop.onclick=openGsmLijst;
  document.addEventListener('visibilitychange',toonGsmKnop);
}
if(!await hervatHuiswerk())start(auth.currentUser).catch(()=>meld('Aanmelden mislukt. Meld af en probeer opnieuw.'));
if(gsmToestel&&(huiswerkGsm||gsmKnop)&&!auth.currentUser){
  import('./huiswerkpas.mjs?v=gsm7team1').then(m=>m.volgPas(huiswerkGsm?hervatHuiswerk:toonGsmKnop))
    .catch(()=>{if(gsmKnop)gsmKnop.hidden=true});
}
