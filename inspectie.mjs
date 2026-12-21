import {vereisZorgToegang,zorgToolUrl} from './inspectie-toegang.mjs?v=keuze1';
import {signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {auth} from './inspectie-toegang.mjs?v=keuze1';
const toegang=await vereisZorgToegang('inspectie');
if(!toegang.alleenLezen){location.replace('index.html');await new Promise(()=>{});}
const zorgTools=toegang.tools;
const tool=new URLSearchParams(location.search).get('tool');
if(zorgTools.some(([id])=>id===tool))location.replace(zorgToolUrl(tool));
else{
  document.getElementById('viewer').hidden=false;
  document.getElementById('toegang').textContent='Kies een onderdeel. U kunt alleen lezen wat de school voor u heeft opengesteld.';
  document.getElementById('titel').textContent='Kies een tool';
  document.querySelector('.controls').hidden=true;
  for(const [id,label] of zorgTools){const a=document.createElement('a');a.href=zorgToolUrl(id);a.className='button';a.textContent=label;document.getElementById('tools').append(a);}
  document.getElementById('status').textContent='Gegevens bekijken, wisselen van klas en leerling en door de rubrieken bladeren blijft mogelijk. Bewerken en opslaan zijn uitgeschakeld.';
  document.getElementById('logout').onclick=()=>signOut(auth).then(()=>location.href=toegang.simulatie?'index.html':'inspectie-aanmelden.html');
}
