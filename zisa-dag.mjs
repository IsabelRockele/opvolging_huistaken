const worker='https://delinde-zisa-gratis.rockele.workers.dev';
const sleutel='zisaSchooldag';
const geldig=s=>/^[a-zA-Z0-9_-]{43}$/.test(s||'');
const minuut=60000;
let bezig=false,gestart=false;
async function stuur(pad,data){
 const r=await fetch(worker+pad,{method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',body:JSON.stringify(data),signal:AbortSignal.timeout(18000)});
 if(!r.ok)throw Object.assign(Error('Geen schooltoegang'),{status:r.status});
 return r.json();
}
function lees(){return JSON.parse(sessionStorage.getItem(sleutel)||'[]').filter(x=>x.einde>Date.now())}
function schrijf(lijst){
 if(lijst.length)sessionStorage.setItem(sleutel,JSON.stringify(lijst));
 else sessionStorage.removeItem(sleutel);
}
export function bewaakDag(auth){
 if(gestart)return;
 gestart=true;
 async function vernieuw(){
   if(bezig||!auth.currentUser)return;
   const user=auth.currentUser;
   const lijst=lees().filter(x=>x.uid===user.uid);
   schrijf(lijst);
   if(!lijst.some(x=>x.volgende<=Date.now()))return;
   bezig=true;
   try{
     const token=await user.getIdToken(true);
     for(const x of lijst){
       if(auth.currentUser!==user||!lees().some(y=>y.dag===x.dag))return;
       try{
         const {einde}=await stuur('/dag',{token,dag:x.dag});
         schrijf(lees().map(y=>y.dag===x.dag?{...y,einde,volgende:Date.now()+22*minuut}:y));
       }catch(e){
         if(e.status===403)schrijf(lees().filter(y=>y.dag!==x.dag));
       }
     }
   }catch{}finally{bezig=false}
 }
 setInterval(vernieuw,minuut);
 addEventListener('pageshow',vernieuw);
 addEventListener('online',vernieuw);
 document.addEventListener('visibilitychange',vernieuw);
 vernieuw();
}
export function verbindTegel(tegel,auth){
 tegel.target='_blank';
 tegel.rel='noopener noreferrer';
 tegel.onclick=e=>{
   if(e.button!==0)return;
   e.preventDefault();
   const user=auth.currentUser;
   if(!user)return;
   const id=crypto.randomUUID();
   const kanaal=new BroadcastChannel('zisa-tegel-'+id);
   const timer=setTimeout(()=>kanaal.close(),60000);
   kanaal.onmessage=async({data})=>{
     if(!geldig(data?.vraag))return;
     kanaal.onmessage=null;
     try{
       const token=await user.getIdToken(true);
       if(auth.currentUser!==user)throw Error();
       const {code,dag,einde}=await stuur('/start',{token,vraag:data.vraag,schooldag:true});
       if(auth.currentUser!==user||!geldig(code)||!geldig(dag)||!(einde>Date.now()))throw Error();
       sessionStorage.setItem('zisaGestart','1');
       schrijf([...lees(),{uid:user.uid,dag,einde,volgende:Date.now()+22*minuut}]);
       bewaakDag(auth);
       kanaal.postMessage({code});
     }catch{kanaal.postMessage({fout:true})}
     finally{clearTimeout(timer);kanaal.close()}
   };
   window.open('https://tools.jufzisa.be/school-start.html#tegel.'+id,'_blank','noopener,noreferrer');
 };
}
