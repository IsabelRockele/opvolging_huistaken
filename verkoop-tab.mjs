// Het schoolbewijs blijft in het schooltabblad. Elk verkoopvenster heeft een eigen kanaal.
const sleutel='schoolverkoopTabs';
const kanalen=new Map();
let bewaakt=false;

function bewaar(){
  const lijst=Array.from(kanalen.values(),x=>x.info);
  if(lijst.length)sessionStorage.setItem(sleutel,JSON.stringify(lijst));
  else sessionStorage.removeItem(sleutel);
}
function sluit(id){
  const item=kanalen.get(id);
  if(!item)return;
  item.kanaal.postMessage({stop:true});
  item.kanaal.close();
  kanalen.delete(id);
  bewaar();
}
function luister(auth,info){
  const {id,uid}=info;
  if(kanalen.has(id))return;
  const kanaal=new BroadcastChannel('verkoop-'+id);
  const item={info,kanaal};
  kanalen.set(id,item);
  if(auth.currentUser?.uid!==uid || info.tot<=Date.now())return sluit(id);
  kanaal.onmessage=async({data})=>{
    if(data?.stop||auth.currentUser?.uid!==uid||info.tot<=Date.now())return sluit(id);
    if(!data?.vraag||item.bezig)return;
    item.bezig=true;
    const user=auth.currentUser;
    const stuur=antwoord=>{
      if(kanalen.get(id)===item && user===auth.currentUser)
        kanaal.postMessage({vraag:data.vraag,...antwoord});
    };
    try{
      const {verkoopDienst}=await import('../schoolverkoop/schoolverbinding.mjs');
      if(!verkoopDienst)return stuur({fout:'instellen'});
      const bewijs=await user.getIdToken(true);
      if(kanalen.get(id)!==item||user!==auth.currentUser)return;
      const r=await fetch(verkoopDienst,{method:'POST',redirect:'error',cache:'no-store',
        headers:{Authorization:'Bearer '+bewijs},signal:AbortSignal.timeout(20000)});
      if(!r.ok)return stuur({fout:r.status===403?'geweigerd':'verbinding'});
      const {token,uid:verkoopUid,tot}=await r.json();
      stuur({token,uid:verkoopUid,tot,email:user.email});
    }catch{stuur({fout:'verbinding'});}
    finally{item.bezig=false;}
  };
}
export function hervatVerkoop(auth){
  if(bewaakt)return;
  bewaakt=true;
  const herstel=()=>{
    const lijst=JSON.parse(sessionStorage.getItem(sleutel)||'[]');
    for(const info of lijst)luister(auth,info);
    bewaar();
  };
  herstel();
  auth.onAuthStateChanged(user=>{
    for(const [id,item] of kanalen)if(item.info.uid!==user?.uid)sluit(id);
  });
  addEventListener('pagehide',()=>{
    for(const item of kanalen.values())item.kanaal.close();
    kanalen.clear();
  });
  addEventListener('pageshow',e=>{if(e.persisted)herstel()});
}
export function verbindVerkoop(tegel,auth){
  tegel.onclick=e=>{
    e.preventDefault();
    if(!auth.currentUser)return;
    hervatVerkoop(auth);
    for(const [id,item] of kanalen)if(item.info.tot<=Date.now())sluit(id);
    const id=crypto.randomUUID();
    luister(auth,{id,uid:auth.currentUser.uid,tot:Date.now()+12*3600000});
    bewaar();
    window.open(tegel.href+'#verkoop.'+id,'_blank','noopener,noreferrer');
  };
}
