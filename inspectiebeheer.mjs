import {app,auth,db,readyUser,blokkeer} from './inspectie-toegang.mjs?v=20261022-1';
import {doc,getDocFromServer,getDocsFromServer,collection,setDoc,updateDoc,Timestamp,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {sendSignInLinkToEmail} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
const $=id=>document.getElementById(id), user=await readyUser();

import {beheerders} from './backup.mjs';
import {koppelVoorbeeldmail} from './inspectiemail.mjs';
async function beheerRol(){
  if(!user?.email)return null;
  const token=await user.getIdTokenResult();
  if(token.claims.firebase?.sign_in_provider!=='password')return null;
  const p=(await getDocFromServer(doc(db,'schooltoegang',user.email.toLowerCase()))).data();
  if(!p?.actief||p.uid!==user.uid||!beheerders.includes(p.rol)||(p.tot&&p.tot.toMillis()<=Date.now()))return null;
  const rol=(await getDocFromServer(doc(db,'schoolrollen',user.uid))).data()?.rol;
  return rol===p.rol?rol:null;
}
const echteRol=await beheerRol().catch(()=>null);
if(!echteRol){
  blokkeer('Meld je aan met je schooladres en wachtwoord als beheerder.');
}else{
  if(echteRol==='beheerder')$('test').hidden=false;
  else $('test').remove();
  const voorbeeld=koppelVoorbeeldmail($,async adres=>(await getDocFromServer(doc(db,'inspectiebezoeken',adres))).data());
  $('beheer').hidden=false;
  const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  $('vanaf').value=local(new Date());$('tot').value=local(new Date(Date.now()+7*86400000));
  const email=()=>$('email').value.trim().toLowerCase();
  const status=s=>$('status').textContent=s;
  if(echteRol==='beheerder')$('test').onclick=()=>localStorage.setItem('lindeSimuleerRol_'+user.uid,'inspectie');
  async function refresh(){voorbeeld.sluit();
    const rows=await getDocsFromServer(collection(db,'inspectiebezoeken'));$('lijst').replaceChildren();
    if(rows.empty){$('lijst').textContent='Nog geen inspecteurs ingesteld.';return;}
    rows.forEach(s=>{
      const g=s.data(),row=document.createElement('div');row.className='entry';
      const state=!g.actief?'Ingetrokken':g.tot.toMillis()<=Date.now()?'Afgelopen':g.vanaf.toMillis()>Date.now()?'Nog niet begonnen':'Actief';
      const p=document.createElement('p');p.textContent=`${s.id} — ${state} — ${g.vanaf.toDate().toLocaleString('nl-BE')} tot ${g.tot.toDate().toLocaleString('nl-BE')}`;
      const edit=document.createElement('button');edit.textContent='Selecteren';edit.onclick=()=>{voorbeeld.sluit();$('email').value=s.id;$('vanaf').value=local(g.vanaf.toDate());$('tot').value=local(g.tot.toDate());};
      const revoke=document.createElement('button');revoke.textContent='Toegang intrekken';revoke.disabled=!g.actief;
      revoke.onclick=async()=>{try{await updateDoc(s.ref,{actief:false,gewijzigdDoor:user.uid,gewijzigdOp:serverTimestamp()});status('Toegang ingetrokken.');await refresh();}catch(e){status('Intrekken mislukt: '+e.message);}};
      row.append(p,edit);
      if(g.actief && g.tot.toMillis()>Date.now()){
        const stuur=document.createElement('button');stuur.textContent='Aanmeldlink versturen';
        stuur.onclick=async()=>{
          if(!confirm('Persoonlijke aanmeldlink versturen naar '+s.id+'?'))return;
          stuur.disabled=true;
          try{
            const nu=(await getDocFromServer(s.ref)).data();
            if(!nu?.actief||nu.tot.toMillis()<=Date.now()||!nu.gewijzigdOp.isEqual(g.gewijzigdOp))throw Error('Controleer de periode en vernieuw de lijst.');
            await sendSignInLinkToEmail(auth,s.id,{url:new URL('inspectie-aanmelden.html',location.href).href,handleCodeInApp:true});
            status('Aanmeldlink verstuurd naar '+s.id+'.');
          }catch(e){status('Versturen mislukt. '+e.message)}
          finally{stuur.disabled=false}
        };
        row.append(stuur);
        const mail=document.createElement('button');mail.textContent='Voorbeeldmail';
        mail.onclick=()=>voorbeeld.open(s.id).catch(e=>status(e.message));
        row.append(mail);
      }
      row.append(revoke);$('lijst').append(row);
    });
  }
  $('form').onsubmit=async e=>{
    e.preventDefault();const vanaf=new Date($('vanaf').value),tot=new Date($('tot').value);
    if(email()===user.email?.toLowerCase()){status('Gebruik het persoonlijke e-mailadres van de inspecteur, niet je eigen beheerdersaccount.');return;}
    if(!Number.isFinite(+vanaf)||!Number.isFinite(+tot)||tot<=vanaf||tot<=new Date()){status('Kies een geldige periode met een einddatum in de toekomst.');return;}
    try{await setDoc(doc(db,'inspectiebezoeken',email()),{actief:true,vanaf:Timestamp.fromDate(vanaf),tot:Timestamp.fromDate(tot),gewijzigdDoor:user.uid,gewijzigdOp:serverTimestamp()});status('Toegang bewaard. Er is nog geen e-mail verstuurd. Kies bij het bezoek hieronder Voorbeeldmail om de uitleg te kopiëren.');await refresh();}catch(e){status('Bewaren mislukt: '+e.message);}
  };
  $('refresh').onclick=()=>refresh().catch(e=>status(e.message));
  await refresh().catch(e=>status('Bezoeken konden niet geladen worden: '+e.message));
}

