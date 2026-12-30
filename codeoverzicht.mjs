import {proefAccount,schoolcode} from './schoolcode.mjs';

const dienst=location.origin==='https://isabelrockele.github.io'
 ? 'https://delinde-personeelsstatus.rockele.workers.dev/status'
 : location.hostname==='127.0.0.1' ? '/status' : '';
const namen={gekoppeld:'Authenticator gekoppeld',open:'Nog niet gekoppeld',
 nieuw:'Nog niet aangemeld',herstel:'Tijdelijke hersteltoegang',onbekend:'Controle nodig'};
const nodig=r=>['open','nieuw','herstel'].includes(r.status);
export function koppelOverzicht(auth,user,rol,claims){
 const el=id=>document.getElementById(id);
 const paneel=el('codeoverzicht'), lijst=el('coderijen'), info=el('codestand');
 const knop=el('codeververs'),filter=el('codefilter');
 if(!user||auth.currentUser!==user||rol!=='beheerder'||!proefAccount(user)||
    !proefAccount(claims)||schoolcode(claims)!=='code')return;
 let rijen=[],alleen=false,versie=0;
 function wis(){
   versie++;rijen=[];lijst.replaceChildren();info.textContent='';
   filter.hidden=true;knop.disabled=false;
 }
 function sluit(){wis();paneel.open=false;paneel.hidden=true}
 function teken(){
   lijst.replaceChildren();
   filter.setAttribute('aria-pressed',String(alleen));
   filter.textContent=alleen?'Iedereen tonen':'Alleen wie nog moet koppelen';
   for(const r of rijen){
     if(alleen&&!nodig(r))continue;
     const li=document.createElement('li'),mail=document.createElement('span'),badge=document.createElement('strong');
     mail.textContent=r.mail;badge.textContent=namen[r.status];badge.dataset.status=r.status;
     li.append(mail,badge);lijst.append(li);
   }
   if(alleen&&!lijst.childElementCount)lijst.textContent='Geen collega’s in deze selectie.';
 }
 async function laad(){
   wis();
   if(!dienst){info.textContent='De statusdienst is nog niet aangesloten.';knop.hidden=true;return}
   const poging=versie;
   knop.disabled=true;info.textContent='De koppelingen worden gecontroleerd…';
   try{
     if(auth.currentUser!==user)return sluit();
     const t=await user.getIdTokenResult(true);
     if(poging!==versie)return;
     if(auth.currentUser!==user||!proefAccount(t.claims)||schoolcode(t.claims)!=='code')return sluit();
     const r=await fetch(dienst,{method:'POST',headers:{Authorization:'Bearer '+t.token},
       cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});
     if(poging!==versie)return;
     if(r.status===403)return sluit();
     if(!r.ok)throw Error();
     const data=await r.json();
     if(poging!==versie||!paneel.open||auth.currentUser!==user)return;
     if(!Number.isSafeInteger(data.op)||!Array.isArray(data.rijen)||
       !data.rijen.every(x=>typeof x.mail==='string'&&Object.hasOwn(namen,x.status)))throw Error();
     rijen=data.rijen.sort((a,b)=>a.mail.localeCompare(b.mail,'nl'));
     const ja=rijen.filter(r=>r.status==='gekoppeld').length,open=rijen.filter(nodig).length;
     const tijd=new Date(data.op).toLocaleTimeString('nl-BE',{hour:'2-digit',minute:'2-digit'});
     info.textContent=ja+' van '+rijen.length+' gekoppeld · '+open+' nog te koppelen'+
       (ja+open<rijen.length?' · '+(rijen.length-ja-open)+' te controleren':'')+' · Bijgewerkt om '+tijd;
     filter.hidden=false;teken();
   }catch{if(poging===versie)info.textContent='De status is even niet beschikbaar. Probeer opnieuw.'}
   finally{if(poging===versie)knop.disabled=false}
 }
 paneel.hidden=false;
 paneel.ontoggle=()=>{alleen=false;if(paneel.open)laad();else wis()};
 knop.onclick=laad;filter.onclick=()=>{alleen=!alleen;teken()};
 auth.onAuthStateChanged(u=>{if(u!==user)sluit()});
 addEventListener('pagehide',()=>{paneel.open=false;wis()});
 new MutationObserver(()=>{if(el('beheer').hidden){paneel.open=false;wis()}})
   .observe(el('beheer'),{attributes:true,attributeFilter:['hidden']});
}
