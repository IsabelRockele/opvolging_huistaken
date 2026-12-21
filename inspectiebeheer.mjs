import {app,auth,db,readyUser,blokkeer} from './inspectie-toegang.mjs?v=20261022-1';
import {doc,getDocFromServer,getDocsFromServer,collection,runTransaction,updateDoc,Timestamp,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {sendSignInLinkToEmail} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
const $=id=>document.getElementById(id), user=await readyUser();

import {voorbeeldRol,toonVoorbeeld} from './beheervoorbeeld.mjs';
import {beheerders} from './backup.mjs';
import {koppelVoorbeeldmail} from './inspectiemail.mjs?v=toegang4';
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
const simulatie=voorbeeldRol(user);
if(!echteRol||simulatie&&(echteRol!=='beheerder'||simulatie==='ongeldig')){
  blokkeer('Meld je aan met je schooladres en wachtwoord als beheerder.');
}else{
  if(simulatie)toonVoorbeeld(simulatie);
  if(!simulatie&&echteRol==='beheerder')$('test').hidden=false;
  else $('test').remove();
  const demoBezoeken=new Map();
  const voorbeeld=koppelVoorbeeldmail($,async adres=>demoBezoeken.get(adres)||(await getDocFromServer(doc(db,'inspectiebezoeken',adres))).data());
  $('beheer').hidden=false;
  const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const email=()=>$('email').value.trim().toLowerCase();
  const status=s=>$('status').textContent=s;
  if(!simulatie&&echteRol==='beheerder')$('test').onclick=()=>localStorage.setItem('lindeSimuleerRol_'+user.uid,'inspectie');
  const opgeslagen=new Map(), verzonden=new Map();
  let wijzigAdres='';
  function nieuw(){
    voorbeeld.sluit();
    wijzigAdres='';
    $('form').hidden=false;$('nogeen').hidden=true;
    $('email').value='';$('email').readOnly=false;
    $('bewaar').textContent='Inspecteur toevoegen';
    $('email').focus();
    status('De gekozen periode blijft staan. Vul het volgende persoonlijke werkadres in.');
  }
  $('nogeen').onclick=nieuw;
  function knop(t,fn){
    const b=document.createElement('button');b.type='button';b.textContent=t;
    if(fn)b.onclick=fn;else b.disabled=true;
    return b;
  }
  function kaart(s){
    const g=s.data(), row=document.createElement('div');row.className='entry';
    const nu=Date.now(), geldig=g.actief&&g.tot.toMillis()>nu;
    const kop=document.createElement('h3');kop.textContent=s.id;
    const info=document.createElement('p');
    const tijd=t=>t.toDate().toLocaleString('nl-BE',{dateStyle:'short',timeStyle:'short'});
    info.textContent=(!g.actief?'Ingetrokken':!geldig?'Afgelopen':g.vanaf.toMillis()>nu?'Gepland':'Actief')+' · '+tijd(g.vanaf)+' tot '+tijd(g.tot);
    const feedback=document.createElement('p');feedback.setAttribute('role','status');
    feedback.textContent=verzonden.get(s.id)||'';
    row.append(kop,info);
    if(geldig){
      const mail=knop('Voorbeeldmail',()=>voorbeeld.open(s.id).catch(e=>feedback.textContent=e.message));
      const stuur=knop('Uitnodiging versturen',simulatie?null:async()=>{
        if(!confirm('Persoonlijke uitnodiging nu versturen naar '+s.id+'?'))return;
        stuur.disabled=true;
        try{
          const recent=(await getDocFromServer(s.ref)).data();
          if(!recent?.actief||recent.tot.toMillis()<=Date.now()||!recent.gewijzigdOp.isEqual(g.gewijzigdOp))throw Error('Het bezoek is gewijzigd. Vernieuw de lijst.');
          if(recent.vanaf.toMillis()>Date.now())throw Error('De toegang begint later. Verstuur de uitnodiging vanaf '+tijd(recent.vanaf)+'.');
          await sendSignInLinkToEmail(auth,s.id,{url:new URL('inspectie-aanmelden.html',location.href).href,handleCodeInApp:true});
          feedback.textContent='Uitnodiging verstuurd naar '+s.id+' om '+new Date().toLocaleTimeString('nl-BE')+'.';
          verzonden.set(s.id,feedback.textContent);
        }catch(e){feedback.textContent='Geen uitnodiging verstuurd. '+(e.code==='auth/quota-exceeded'?'De daglimiet is bereikt. Probeer morgen opnieuw.':e.message)}
        finally{stuur.disabled=false}
      });
      const stap2=document.createElement('strong');stap2.textContent='2. Stuur zelf de uitleg via je mailprogramma';
      const stap3=document.createElement('strong');stap3.textContent='3. Verstuur de uitnodiging zodra de toegang ingaat';
      row.append(stap2,mail,stap3,stuur,feedback);
    }
    const edit=knop(geldig?'Uren wijzigen':'Nieuw bezoek plannen',()=>{
      voorbeeld.sluit();wijzigAdres=s.id;$('form').hidden=false;$('nogeen').hidden=false;
      $('email').value=s.id;$('email').readOnly=true;
      $('bewaar').textContent=geldig?'Nieuwe uren bewaren':'Nieuw bezoek bewaren';
      if(!geldig){$('vanaf').value='';$('tot').value=''}
      if(geldig){$('vanaf').value=local(g.vanaf.toDate());$('tot').value=local(g.tot.toDate())}
      $('vanaf').focus();status('Controleer de toegangsperiode voor '+s.id+'.');
    });
    row.append(edit);
    if(geldig)row.append(knop('Toegang intrekken',simulatie?null:async()=>{
      if(!confirm('Alleen de toegang van '+s.id+' nu intrekken?'))return;
      try{
        await updateDoc(s.ref,{actief:false,gewijzigdDoor:user.uid,gewijzigdOp:serverTimestamp()});
        verzonden.delete(s.id);
        $('form').hidden=true;$('nogeen').hidden=false;status('Toegang ingetrokken voor '+s.id+'.');await refresh();
      }catch(e){feedback.textContent='Intrekken mislukt. Vernieuw de lijst en probeer opnieuw.'}
    }));
    return {row,geldig};
  }
  async function refresh(eerst){
    voorbeeld.sluit();
    const rows=await getDocsFromServer(collection(db,'inspectiebezoeken'));
    demoBezoeken.clear();opgeslagen.clear();$('lijst').replaceChildren();$('oudeLijst').replaceChildren();
    rows.forEach(s=>{
      opgeslagen.set(s.id,s);
      const {row,geldig}=kaart(s);
      const doel=geldig?$('lijst'):$('oudeLijst');
      if(s.id===eerst)doel.prepend(row);else doel.append(row);
    });
    if(simulatie&&!$('lijst').childElementCount){
      for(const nr of [1,2,3]){
        const id='inspecteur'+nr+'@voorbeeld.invalid';
        const data={actief:true,vanaf:Timestamp.fromDate(new Date()),tot:Timestamp.fromDate(new Date(Date.now()+3600000))};
        demoBezoeken.set(id,data);
        const {row}=kaart({id,data:()=>data});
        row.querySelector('h3').textContent='Oefenvoorbeeld · inspecteur '+nr;
        $('lijst').append(row);
      }
    }
    $('archief').hidden=!$('oudeLijst').childElementCount;
    $('geen').hidden=!!$('lijst').childElementCount;
  }
  if(!simulatie)$('form').onsubmit=async e=>{
    e.preventDefault();
    const adres=email(),vanaf=new Date($('vanaf').value),tot=new Date($('tot').value);
    if(adres===user.email?.toLowerCase())return status('Vul het werkadres van de inspecteur in.');
    if(!Number.isFinite(+vanaf)||!Number.isFinite(+tot)||tot<=vanaf||tot<=new Date())return status('Controleer de begin- en eindtijd. De eindtijd moet in de toekomst liggen.');
    if(opgeslagen.has(adres)&&wijzigAdres!==adres)return status('Dit adres staat al in de lijst. Kies daar Uren wijzigen of Nieuw bezoek plannen.');
    $('bewaar').disabled=true;
    try{
      const ref=doc(db,'inspectiebezoeken',adres);
      await runTransaction(db,async tx=>{
        const bestaand=(await tx.get(ref)).data(),oud=opgeslagen.get(adres)?.data();
        if(!!bestaand!==!!oud||bestaand&&!bestaand.gewijzigdOp.isEqual(oud.gewijzigdOp))throw Error('gewijzigd');
        tx.set(ref,{actief:true,vanaf:Timestamp.fromDate(vanaf),tot:Timestamp.fromDate(tot),gewijzigdDoor:user.uid,gewijzigdOp:serverTimestamp()});
      });
      verzonden.delete(adres);
    }catch(e){status(e.message==='gewijzigd'?'Het bezoek is intussen gewijzigd. Vernieuw de lijst.':'Bewaren mislukt. Controleer het werkadres en de verbinding. Gebruik geen personeelsaccount.');return}
    finally{$('bewaar').disabled=false}
    voorbeeld.sluit();$('form').hidden=true;$('nogeen').hidden=false;status(adres+' is bewaard. Er is nog geen mail verstuurd. Voeg nog iemand toe of ga hieronder naar stap 2.');
    await refresh(adres).catch(()=>status('Het bezoek is bewaard. Vernieuw de lijst om verder te gaan.'));
  };
  $('refresh').onclick=()=>refresh().catch(()=>status('Vernieuwen mislukt. Probeer opnieuw.'));
  await refresh().catch(()=>status('Bezoeken konden niet geladen worden. Vernieuw de lijst.'));
}
