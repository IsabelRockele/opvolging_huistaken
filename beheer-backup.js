import {bronnen,selectie,bestandsnaam} from './backup.mjs';
import {backupWaarde} from './klassen-backup.js';
import {getDocsFromServer,getDocFromServer,collection,doc} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
export function backUp(db,auth,rol,jaar,simulatie=false){
 const el=id=>document.getElementById(id);
 const beperkt=rol==='secretariaat';
 const scope=beperkt?'Klaslijsten, GOK en klaskoppelingen.':'Centrale klasdocumenten met GOK, klaskoppelingen, overgangsprojecten en overdrachtsdossiers.';
 el('omvang').textContent=scope+' Dit is een back-up van deze onderdelen van alle klassen.';
 el('schooljaar').value=jaar;
 el('kopie').hidden=false;
 if(simulatie){el('download').disabled=true;return}
 const user=auth.currentUser;
 async function controle(){
   if(auth.currentUser?.uid!==user.uid) throw Error();
   const token=await user.getIdTokenResult();
   const p=(await getDocFromServer(doc(db,'schooltoegang',user.email.toLowerCase()))).data();
   const echt=(await getDocFromServer(doc(db,'schoolrollen',user.uid))).data();
   if(token.claims.firebase?.sign_in_provider!=='password'||!p?.actief||p.uid!==user.uid||p.rol!==rol||echt?.rol!==rol||(p.tot&&p.tot.toMillis()<=Date.now()))throw Error();
 }
 const knop=el('download'), status=t=>el('voortgang').textContent=t;
 knop.onclick=async()=>{
   const jaar=el('schooljaar').value.trim();
   if(!/^\d{4}-\d{4}$/.test(jaar)||Number(jaar.slice(0,4))+1!==Number(jaar.slice(-4)))return status('Vul een schooljaar in zoals 2026-2027.');
   knop.disabled=true;
   const sources=[], documents=[],classes=[], startedAt=new Date().toISOString();
   try{
     status('Bezig met verzamelen. Laat dit scherm open.');
     await controle();
     for(const path of bronnen(jaar,rol)){
       const snap=await getDocsFromServer(collection(db,path));
       let count=0;
       for(const d of snap.docs){
         const data=d.data();
         if(path==='klasleerkrachten' && (data.schooljaar||d.id.split('_')[0])!==jaar)continue;
         const inhoud=selectie(rol,path,data);
         documents.push({path:d.ref.path,data:backupWaarde(inhoud)});count++;
         if(path.endsWith('/klassen'))classes.push({klas:d.id,leerlingen:(inhoud.leerlingen||[]).length,gok:(inhoud.leerlingen||[]).filter(s=>s.gok==='ja').length});
       }
       sources.push({path,count,ok:true,readAt:new Date().toISOString()});
     }
     if(!classes.length)return status('Geen klassen gevonden. Controleer het schooljaar. Er is niets gedownload.');
     await controle();
     const nu=new Date(), naam=bestandsnaam(jaar,rol,nu);
     const data={format:beperkt?'school-klaslijsten-v1':'school-klassen-backup-v1',projectId:db.app.options.projectId,schooljaar:jaar,startedAt,finishedAt:nu.toISOString(),complete:true,scope,sources,classes,documents,errors:[],warnings:sources.filter(s=>!s.count).map(s=>'Leeg '+s.path)};
     const a=document.createElement('a');
     a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
     a.download=naam;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
     status('Download aangevraagd voor '+classes.length+' klassen. Controleer of '+naam+' in de gekozen map staat. Laat het bestand gesloten.'+(data.warnings.length?' Een of meer onderdelen waren leeg. Controleer het schooljaar.':''));
   }catch{status('Back-up mislukt. Er is geen bestand gedownload. Controleer je verbinding en meld opnieuw aan.')}
   finally{knop.disabled=false}
 };
}
