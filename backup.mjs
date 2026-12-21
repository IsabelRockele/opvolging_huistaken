export const beheerders=['beheerder','secretariaat','zorgcoordinator','directie'];
export function bronnen(jaar,rol){
 if(!beheerders.includes(rol)) throw Error('Geen toegang tot back-ups.');
 const p=['schoolbeheer/'+jaar+'/klassen','klasleerkrachten'];
 if(rol!=='secretariaat') p.push('overgangsbesprekingen/'+jaar+'/projecten','overgangsbesprekingen/'+jaar+'/dossiers');
 return p;
}
function kies(data,velden){
 return Object.fromEntries(velden.filter(k=>Object.hasOwn(data,k) && ['string','boolean','number'].includes(typeof data[k])).map(k=>[k,data[k]]));
}
export function selectie(rol,pad,data){
 if(!beheerders.includes(rol)) throw Error('Geen beheerrol');
 if(rol!=='secretariaat') return data;
 if(pad==='klasleerkrachten'){
   const k=kies(data,['schooljaar','klas','klasId','klasNaam','actief']);
   for(const veld of ['leerkracht_uids','leerkracht_emails','leerkracht_namen'])
     if(Array.isArray(data[veld])) k[veld]=data[veld].filter(x=>typeof x==='string');
   return k;
 }
 if(!/^schoolbeheer\/\d{4}-\d{4}\/klassen$/.test(pad)) throw Error('Geen klaslijst');
 return {...kies(data,['klas','klasId','klasNaam','schooljaar']),leerlingen:(data.leerlingen||[]).map(l=>
   kies(l,['id','naam','first','last','firstName','lastName','klasnummer','nummer','startDatum','eindDatum','actief','inactief','gok']))};
}
export function bestandsnaam(jaar,rol,nu){
 return (rol==='secretariaat'?'klaslijsten-GOK-koppelingen-':'klassen-met-overdracht-')+jaar+'-'+nu.toISOString().replace(/[:.]/g,'-')+'.json';
}
