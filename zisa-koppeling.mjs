// De schoolpagina geeft nooit een wachtwoord of een Firebase-token mee in een link.
const sleutel='zisaTerug';
export const oefening=location.origin==='http://127.0.0.1:18654';
export const gratisActief=oefening||location.href.startsWith('https://isabelrockele.github.io/opvolging_huistaken/');
const geldig=s=>/^[a-zA-Z0-9_-]{43}$/.test(s||'');
export function onthoud(stap){
 if(!geldig(stap))throw Error('Ongeldige aanvraag');
 sessionStorage.setItem(sleutel,JSON.stringify({stap,tot:Date.now()+300000}));
}
export function terugNaarGratis(){
 const tekst=sessionStorage.getItem(sleutel);
 sessionStorage.removeItem(sleutel);
 if(!gratisActief||!tekst)return false;
 let aanvraag;
 try{aanvraag=JSON.parse(tekst)}catch{return false}
 if(!geldig(aanvraag?.stap)||!(aanvraag.tot>Date.now()))return false;
 location.replace('zisa-start.html?stap='+aanvraag.stap);
 return true;
}
export async function afmeldenGratis(auth){
 sessionStorage.removeItem('zisaSchooldag');
 sessionStorage.removeItem(sleutel);
 if(auth.currentUser?.email&&(navigator.userAgentData?.mobile??/Android.*Mobile|iPhone|iPod/i.test(navigator.userAgent))){
   try{await (await import('./huiswerkpas.mjs?v=gsm7team1')).vergeetPas()}catch{alert('Controleer de afmelding ook in Huiswerkklas.')}
 }
 if(!gratisActief||!auth.currentUser)return;
 if(!oefening&&!sessionStorage.getItem('zisaGestart')&&
    !(await import('./schoolcode.mjs?v=gsm7a')).proefAccount(auth.currentUser))return;
 sessionStorage.removeItem('zisaGestart');
 try{
   const token=await auth.currentUser.getIdToken();
   const r=await fetch(oefening?'./uit':'https://delinde-zisa-gratis.rockele.workers.dev/uit',
     {method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
     ...(oefening?{headers:{Authorization:'Bearer '+token}}:{headers:{'Content-Type':'application/json'},body:JSON.stringify({token})})});
   if(!r.ok)throw Error();
 }catch{
   alert('Schooltools meldt je af. Sluit ook alle geopende vensters van Zisa’s Tools. De afmelding daar kon niet worden bevestigd.');
 }
}
