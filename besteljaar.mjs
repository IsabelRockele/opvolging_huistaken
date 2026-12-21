import {doc,getDoc,setDoc,onSnapshot,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

const tekst=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const getal=v=>Math.max(0,parseInt(v,10)||0);
const label={bezig:'Bezig',klaar:'Klaar',besteld:'Besteld',geleverd:'Geleverd'};
const jaar=y=>y+'-'+(y+1);
const basis=2026;
const klassen=['1A','2A','3A','4A','5A','6A'];
const leeg=()=>({naam:'',stock:0});
function kopie(v){
  return {kinderen:getal(v.kinderen),reserve:getal(v.reserve),fase:'bezig',
    methodes:v.methodes.map(m=>({naam:m.naam||'',uitgever:m.uitgever||'',
      delen:(m.delen||[]).map(d=>({naam:d.naam||'',stock:getal(d.stock)})),
      leerkrachtMateriaal:(m.leerkrachtMateriaal||[]).map(d=>({naam:d.naam||'',stock:getal(d.stock),aantal:getal(d.aantal??1)}))
    }))};
}
const knop=(actie,titel,stijl='')=>`<button type="button" class="${stijl}" data-doe="${actie}">${titel}</button>`;
const veld=(pad,naam,waarde,nr=false)=>`<label>${naam}<input data-pad="${pad}" type="${nr?'number':'text'}" ${nr?'required min="0" max="999" step="1"':'maxlength="150"'} value="${tekst(waarde)}"></label>`;
const badge=f=>`<span class="by-fase ${label[f]?f:''}">${label[f]||'Nog niet gestart'}</span>`;
const bestel=(o,d,lk)=>d.bestel!==undefined&&d.bestel!==''?getal(d.bestel):Math.max(0,(lk?getal(d.aantal):getal(o.kinderen)+getal(o.reserve))-getal(d.stock));
function totaal(o){
  return o.methodes.reduce((som,m)=>som+m.delen.reduce((s,d)=>s+bestel(o,d,false),0)+m.leerkrachtMateriaal.reduce((s,d)=>s+bestel(o,d,true),0),0);
}

export function lopendBesteljaar(){
  const dag=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Brussels'});
  return jaar(Number(dag.slice(0,4))-(dag.slice(5,7)<'09'?1:0));
}

export function plaatsBesteljaar({db,user,rol,eigen,actief,bron}){
  const app=document.getElementById('app-scherm');
  if(app.querySelector('#besteljaar'))return;
  const eigenKlassen=klassen.filter(k=>eigen.includes(k));
  const dubbel=rol==='beheerder'&&eigenKlassen.length>0;
  let beheer=!dubbel&&['secretariaat','directie','beheerder'].includes(rol);
  const toegelaten=beheer?klassen:eigenKlassen;
  if(!beheer&&!dubbel&&(rol!=='klasleerkracht'||!toegelaten.length))return;
  const nu=parseInt(lopendBesteljaar(),10);
  const volgend=nu+1;
  let y=basis, klas=toegelaten.includes(actief)?actief:toegelaten[0], detail=false;
  let stop=[],reeks=0,bezig=false,gewijzigd=false,waarschuwing=false,ontwerp=null,deadline=null,deadlineVuil=false;
  const orders=new Map();
  const balk=document.createElement('section');
  balk.id='besteljaar';
  app.querySelector('header').after(balk);
  balk.innerHTML=`<div class="by-balk">
    <strong>Werkboeken</strong>
    <label>Schooljaar <select id="by-jaar">${Array.from({length:volgend-basis+1},(_,i)=>`<option value="${basis+i}">${jaar(basis+i)}</option>`).join('')}</select></label>
    <span id="by-snel">${knop('volgend',beheer?'Bestellingen '+jaar(volgend)+' opvolgen':'Bestellingen '+jaar(volgend)+' voorbereiden','primair')}</span>
    ${dubbel?'<span id="by-rol">'+knop('wissel','Alle klassen opvolgen')+'</span>':''}
    <span id="by-terug" hidden>${knop('terug','Terug naar Bestellingen')}</span>
    </div><div id="by-paneel" hidden><div id="by-kop"></div><div id="by-deadline"></div>
    <p id="by-info" role="status"></p><div id="by-inhoud"></div></div>`;
  const el=id=>balk.querySelector('#by-'+id);
  const meld=(s,f=false)=>{el('info').textContent=s;el('info').classList.toggle('fout',f)};
  const jaarRef=()=>doc(db,'werkboekjaren',jaar(y));
  const orderRef=(k,j=y)=>doc(db,'werkboekjaren',jaar(j),'klassen',k);
  const verlies=()=>!(gewijzigd||deadlineVuil)||confirm('Je wijzigingen zijn nog niet bewaard. Toch doorgaan?');
  window.addEventListener('beforeunload',e=>{if(gewijzigd||deadlineVuil||bezig){e.preventDefault();e.returnValue=''}});
  function schakel(n,k=klas,wissel=false){
    if(bezig||!verlies()){el('jaar').value=y;return}
    if(wissel){
      beheer=!beheer;
      el('snel').innerHTML=knop('volgend','Bestellingen '+jaar(volgend)+(beheer?' opvolgen':' voorbereiden'),'primair');
      el('rol').innerHTML=knop('wissel',beheer?'Mijn klas voorbereiden':'Alle klassen opvolgen');
      k=eigenKlassen[0];
    }
    stop.forEach(f=>f());stop=[];const id=++reeks;
    y=n;klas=k;detail=false;orders.clear();deadline=ontwerp=null;
    gewijzigd=deadlineVuil=waarschuwing=false;
    const oud=y===basis;
    el('jaar').value=y;el('paneel').hidden=oud;el('terug').hidden=oud;el('snel').hidden=!oud;
    app.classList.toggle('by-open',!oud);
    if(oud)return;
    el('kop').innerHTML=`<h2>${beheer?'Bestellingen opvolgen':'Werkboeken voorbereiden'} · ${jaar(y)}</h2>`+
      (!beheer&&toegelaten.length>1?`<label>Klas <select id="by-klas">${toegelaten.map(c=>`<option ${c===klas?'selected':''}>${c}</option>`).join('')}</select></label>`:'');
    el('inhoud').innerHTML='';el('deadline').innerHTML='';meld('Bestellingen laden…');
    const fout=()=>{if(id===reeks){waarschuwing=true;meld('Laden mislukt. Controleer je toegang en verbinding en open het schooljaar opnieuw.',true)}};
    stop.push(onSnapshot(jaarRef(),s=>{
      if(id!==reeks||s.metadata.hasPendingWrites||deadlineVuil)return;
      deadline=s.data()||{};toonDeadline();
    },fout));
    for(const c of beheer?klassen:[klas]){
      stop.push(onSnapshot(orderRef(c),s=>{
        if(id!==reeks||s.metadata.hasPendingWrites)return;
        const data=s.data()||null;
        if(!beheer&&gewijzigd&&!bezig&&((data?.versie||0)!==(ontwerp?.versie||0))){
          waarschuwing=true;meld('Een collega heeft deze bestelling gewijzigd. Heropen het schooljaar om de laatste versie te zien.',true);return;
        }
        orders.set(c,data);
        if(!beheer&&!gewijzigd)ontwerp=data?structuredClone(data):null;
        if(!gewijzigd&&!waarschuwing){if(el('info').textContent==='Bestellingen laden…')meld('');toon()}
      },fout));
    }
  }
  function toonDeadline(){
    const d=deadline||{};
    el('deadline').innerHTML=beheer&&y>=nu?`<div class="by-rij"><label>Invullen tegen<input type="date" id="by-datum" value="${tekst(d.datum)}"></label>
      <label class="breed">Bericht aan alle klassen<input maxlength="500" id="by-tekst" value="${tekst(d.tekst)}"></label>
      ${knop('deadline','Deadline bewaren')}</div>`:
      `<p>${d.datum?'Invullen tegen <strong>'+tekst(d.datum.split('-').reverse().join('/'))+'</strong>':'Nog geen deadline.'} ${tekst(d.tekst)}</p>`;
  }
  function toon(){
    const vak=el('inhoud');
    if(beheer&&!detail){
      vak.innerHTML=`<div class="by-scroll"><table><thead><tr><th>Klas</th><th>Voorbereiding</th><th>Besteld</th><th>Geleverd</th><th></th></tr></thead><tbody>${klassen.map(c=>{
        const o=orders.get(c),f=o?.fase;
        return `<tr><th>${c}</th><td>${o===undefined?'Laden…':badge(['geleverd','besteld'].includes(f)?'klaar':f)}</td>
          <td>${['geleverd','besteld'].includes(f)?'Ja':'—'}</td><td>${f==='geleverd'?'Ja':'—'}</td>
          <td>${o?knop('open:'+c,'Bekijk '+c):''}</td></tr>`;
      }).join('')}</tbody></table></div>`;return;
    }
    const o=beheer?orders.get(klas):ontwerp;
    if(!o){
      vak.innerHTML=`<h3>Klas ${klas}</h3><p>Nog geen bestelling voor ${jaar(y)}.</p>`+
        (y>=nu&&!beheer?`<p>Neem de methodes, onderdelen en voorraad uit ${jaar(y-1)} over. Controleer de aantallen en pas ze aan. De vorige lijst blijft bewaard. Handmatig aangepaste bestelaantallen worden opnieuw berekend.</p>${knop('start','Lijst overnemen en voorbereiden','primair')}`:'');return;
    }
    const bewerk=!beheer&&y>=nu&&['bezig','klaar'].includes(o.fase);
    vak.innerHTML=`<div class="by-rij">${beheer?knop('overzicht','← Alle klassen'):''}<h3>Klas ${klas}</h3>${badge(o.fase)}
      ${knop('print','Afdrukken / PDF')}</div>`+
      (bewerk?`<p>Vul de beschikbare voorraad in. Per deel bestellen we het aantal leerlingen plus reserve, verminderd met de voorraad. Je kunt het bestelaantal per deel aanpassen. Laat het veld leeg voor de automatische berekening. Na een wijziging moet je de bestelling opnieuw klaarzetten.</p>`:'')+
      `<form id="by-form"><fieldset ${bewerk?'':'disabled'}><div class="by-rij">${veld('kinderen','Leerlingen',o.kinderen,true)}${veld('reserve','Reserve',o.reserve,true)}</div>
      ${o.methodes.map((m,i)=>{
        const pad='methodes.'+i;
        return `<section class="by-methode"><div class="by-rij">${veld(pad+'.naam','Methode',m.naam)}${veld(pad+'.uitgever','Uitgever',m.uitgever)}
        ${bewerk?knop('weg:'+i,'Methode verwijderen','weg'):''}</div>`+
        ['delen','leerkrachtMateriaal'].map((type,t)=>{
          const naam=t?'Leerkrachtmateriaal':'Werkboek';
          return m[type].map((d,j)=>{
            const z=pad+'.'+type+'.'+j;
            return `<div class="by-rij">${veld(z+'.naam',naam,d.naam)}${t?veld(z+'.aantal','Nodig',d.aantal,true):''}
              ${veld(z+'.stock','Voorraad',d.stock,true)}<label>Aantal aanpassen<input data-pad="${z}.bestel" type="number" min="0" max="1998" placeholder="Auto" value="${tekst(d.bestel)}"></label><strong>Bestellen <output data-som="${z}">${bestel(o,d,t)}</output></strong>
              ${bewerk?knop('wis:'+i+':'+type+':'+j,'Verwijderen','weg'):''}</div>`;
          }).join('')+(bewerk?knop('deel:'+i+':'+type,t?'+ Leerkrachtmateriaal':'+ Deel'):'');
        }).join('')+'</section>';
      }).join('')}${bewerk?knop('nieuw','+ Methode toevoegen'):''}</fieldset></form>
      <div class="by-rij by-voet"><strong>Totaal te bestellen <output id="by-totaal">${totaal(o)}</output></strong>
      ${bewerk?knop('concept','Concept bewaren')+knop('klaar','Mijn bestelling is klaar','primair'):''}
      ${beheer&&y>=nu?({bezig:'De leerkracht werkt nog aan deze lijst.',klaar:knop('besteld','Als besteld markeren','primair'),besteld:knop('klaar','Besteld ongedaan maken')+knop('geleverd','Als geleverd markeren','primair'),geleverd:knop('besteld','Geleverd ongedaan maken')}[o.fase]||''):''}
      </div>`;
  }
  function vuil(){
    gewijzigd=true;ontwerp.fase='bezig';
    if(!waarschuwing)meld('Nog niet bewaard. Kies Concept bewaren of Mijn bestelling is klaar.');
  }
  balk.addEventListener('change',e=>{
    if(e.target===el('jaar'))schakel(Number(e.target.value));
    if(e.target===el('klas')){schakel(y,e.target.value);e.target.value=klas}
  });
  balk.addEventListener('submit',e=>e.preventDefault());
  balk.addEventListener('input',e=>{
    const v=e.target;
    if(v.closest('#by-deadline')){deadlineVuil=true;return}
    if(!v.dataset.pad||!ontwerp||beheer)return;
    const delen=v.dataset.pad.split('.'),sleutel=delen.pop();
    delen.reduce((x,k)=>x[k],ontwerp)[sleutel]=v.type==='number'&&v.value!==''?getal(v.value):v.value;
    vuil();
    const status=el('inhoud').querySelector('.by-fase');
    if(status)status.outerHTML=badge('bezig');
    for(const som of balk.querySelectorAll('[data-som]')){
      const [,i,type,j]=som.dataset.som.split('.');
      som.textContent=bestel(ontwerp,ontwerp.methodes[i][type][j],type==='leerkrachtMateriaal');
    }
    el('totaal').textContent=totaal(ontwerp);
  });
  async function vorige(){
    if(y-1===basis){
      const groep='graad'+Math.ceil(Number(klas[0])/2);
      const team=bron().groepId===groep?bron():(await getDoc(doc(db,'klasbeheer_teams','bestellingen_'+jaar(basis)+'_'+groep))).data();
      const slot=['L1','L2'].find(l=>team.instellingen[l]?.klasNr===klas);
      if(!slot||team.instellingen.schooljaar!==jaar(basis))throw Error('bron');
      return kopie({...team.instellingen[slot],methodes:team.werkboeken[slot]});
    }
    const snap=await getDoc(orderRef(klas,y-1));
    if(snap.exists())return kopie(snap.data());
    if(confirm('Er is geen lijst voor het vorige schooljaar. Wil je met een lege lijst starten?'))return kopie({methodes:[]});
    return null;
  }
  async function bewaar(ref,data){
    const nieuw={...data,versie:(data.versie||0)+1,op:serverTimestamp(),door:user.uid};
    await setDoc(ref,nieuw);
    return nieuw;
  }
  balk.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-doe]');
    if(!btn||bezig)return;
    const [a,i,type,j]=btn.dataset.doe.split(':');
    if(a==='wissel'&&dubbel)return schakel(y===basis?volgend:y,klas,true);
    if(a==='volgend')return schakel(volgend,beheer?klas:toegelaten.includes(actief)?actief:klas);
    if(a==='terug')return schakel(basis,klas,beheer&&dubbel);
    if(a==='print')return window.print();
    if(a==='open'||a==='overzicht'){detail=a==='open';if(detail)klas=i;meld('');toon();return}
    if(waarschuwing){meld('Open het schooljaar opnieuw om de laatste versie te laden.',true);return}
    if(['nieuw','weg','deel','wis'].includes(a)){
      const lijst=ontwerp.methodes;
      if(a==='nieuw')lijst.push({naam:'',uitgever:'',delen:[leeg()],leerkrachtMateriaal:[]});
      if(a==='weg'){
        if(!confirm('Deze methode en alle delen uit '+jaar(y)+' verwijderen?'))return;
        lijst.splice(i,1);
      }
      if(a==='deel')lijst[i][type].push(type==='delen'?leeg():{...leeg(),aantal:1});
      if(a==='wis'){
        if(!confirm('Dit onderdeel uit '+jaar(y)+' verwijderen?'))return;
        lijst[i][type].splice(j,1);
      }
      vuil();toon();
      if(a==='nieuw')balk.querySelector('[data-pad="methodes.'+(lijst.length-1)+'.naam"]').focus();
      return;
    }
    if(!beheer&&a!=='start'){
      if(!el('form').reportValidity())return;
      if(a==='klaar'&&(!ontwerp.methodes.length||ontwerp.methodes.some(m=>!m.naam.trim()||![...m.delen,...m.leerkrachtMateriaal].length||[...m.delen,...m.leerkrachtMateriaal].some(d=>!d.naam.trim())))){
        meld('Vul voor elke methode een naam en minstens één benoemd onderdeel in.',true);return;
      }
    }
    bezig=true;balk.inert=true;
    try{
      if(a==='deadline'){
        if(!deadline)return;
        deadlineVuil=true;
        deadline=await bewaar(jaarRef(),{versie:deadline.versie||0,datum:el('datum').value,tekst:el('tekst').value.trim()});
        deadlineVuil=false;meld('Deadline en bericht bewaard voor alle zes klassen.');return;
      }
      let data=beheer?orders.get(klas):ontwerp;
      if(a==='start'){
        data=await vorige();
        if(!data)return;
        if(orders.get(klas))throw Error('versie');
      }
      const fase=a==='start'||a==='concept'?'bezig':a;
      const opgeslagen=await bewaar(orderRef(klas),{...data,fase});
      orders.set(klas,opgeslagen);
      if(!beheer)ontwerp=opgeslagen;
      gewijzigd=false;toon();
      meld('Bewaard voor '+klas+' · '+jaar(y)+' · '+label[fase]+'.');
    }catch(err){
      meld(err.message==='bron'?'De huidige lijst past niet bij deze klas of dit schooljaar. Controleer de klaskoppeling.':'Niet bewaard. Controleer de verbinding en je rechten. Mogelijk wijzigde een collega de lijst. Open het schooljaar opnieuw.',true);
    }finally{bezig=false;balk.inert=false}
  });
}
