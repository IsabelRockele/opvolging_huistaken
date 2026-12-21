export const dag=ms=>new Date(ms).toLocaleDateString('sv-SE',{timeZone:'Europe/Brussels'});
export function grens(d,eind=false){
 const middag=Date.parse(d+'T12:00:00Z')+(eind?86400000:0);
 const nacht=middag-12*3600000;
 const uur=Number(new Date(nacht).toLocaleString('nl-BE',{hour:'2-digit',hourCycle:'h23',timeZone:'Europe/Brussels'}));
 return new Date(nacht-uur*3600000);
}
export function status(v,nu=Date.now()){
 return !v?.actief?'Stopgezet':nu<v.vanaf.toMillis()?'Gepland':nu>=v.tot.toMillis()?'Afgelopen':'Actief';
}
export function bronnen(k,passen){
 const ids=k.leerkracht_uids||[], mails=k.leerkracht_emails||[];
 if(ids.length)return ids.map((uid,i)=>{
   const mail=[...passen].find(([m,p])=>p.uid===uid && mails.includes(m))?.[0] || (ids.length===1? k.hoofdleerkracht_email||mails[0]:'');
   return {uid,mail:mail||'',naam:mail||k.leerkracht_namen?.[i]||'Onbekend'};
 });
 return mails.flatMap(mail=>passen.get(mail)?.uid?[{mail,naam:mail,uid:passen.get(mail).uid}]:[]);
}
export function kies(p,keuze){
 if(!p?.actief || (p.tot && p.tot.toMillis()<=Date.now()))return null;
 if(p.extra && status(p.extra)==='Actief' && (p.los || keuze===p.extra.id))return {...p,...p.extra};
 return p.los?null:p;
}
