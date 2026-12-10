// Vergelijk de inhoud, niet de opslagdatum: opnieuw bewaren maakt geen nieuw bespreekpunt.
export function bespreekInhoud(studentKey, source, fields) {
  const entry=source.entries?.[studentKey]||{};
  const waarden=Object.fromEntries([...new Set([...fields,'zorgfase'])].sort().map(field=>[field,String(entry[field]??'').trim()]).filter(([,value])=>value));
  const groepen=(source.groupActions||[]).filter(g=>(g.studentKeys||[]).includes(studentKey))
    .map(g=>Object.fromEntries(['groep','actie','evaluatie'].map(field=>[field,String(g[field]??'').trim()])))
    .filter(g=>Object.values(g).some(Boolean)).map(g=>JSON.stringify(g)).sort();
  return Object.keys(waarden).length||groepen.length?JSON.stringify({waarden,groepen}):'';
}
export function bespreekStatus(studentKey, months, selectedMonth, fields) {
  const relevant=months.filter(m=>m.maand<=selectedMonth).sort((a,b)=>a.maand.localeCompare(b.maand));
  const besproken={};
  // Een bespreking kan later geregistreerd zijn dan de maand van de notities.
  for(const item of months){
    for(const [month,record] of Object.entries(item.data?.besprekingen?.[studentKey]||{})){
      if(!besproken[month]||String(record.vastgelegdOp)>String(besproken[month].vastgelegdOp))besproken[month]=record;
    }
  }
  const maanden=relevant.map(item=>{
    const inhoud=bespreekInhoud(studentKey,item.data||{},fields),record=besproken[item.maand];
    // De school bevestigde dat september en oktober 2026 al voor iedereen besproken zijn.
    const eerderBesproken=!record&&['2026-09','2026-10'].includes(item.maand);
    const klaar=!!inhoud&&(eerderBesproken||record?.inhoud===inhoud);
    const waarden=inhoud?JSON.parse(inhoud).waarden:{};
    const vorigeWaarden=record?.inhoud?JSON.parse(record.inhoud).waarden:{};
    const openVelden=klaar?[]:Object.keys(waarden).filter(field=>waarden[field]!==vorigeWaarden[field]);
    return {maand:item.maand,inhoud,besproken:klaar,datum:record?.datum||'',vastgelegdOp:record?.vastgelegdOp||'',eerderBesproken,openVelden};
  }).filter(item=>item.inhoud);
  return {maanden,open:maanden.filter(item=>!item.besproken)};
}
export function laatsteBespreking(status){
  const geregistreerd=status.maanden.filter(item=>item.datum&&item.vastgelegdOp);
  const laatste=geregistreerd.map(item=>item.vastgelegdOp).sort().at(-1);
  return geregistreerd.filter(item=>item.vastgelegdOp===laatste);
}
export function zetBesprekingTerug(existing,status,vastgelegdOp){
  const result={...(existing||{})};
  // Een nieuw record overschrijft de status, ook als die in een vorige maand staat.
  for(const item of laatsteBespreking(status))result[item.maand]={inhoud:'',datum:'',vastgelegdOp};
  return result;
}
export function registreerBespreking(existing,status,datum,vastgelegdOp) {
  const result={...(existing||{})};
  for(const item of status.open)result[item.maand]={inhoud:item.inhoud,datum,vastgelegdOp};
  return result;
}
export function legEerdereBesprekingenVast(existing,studentKeys,months,selectedMonth,fields,vastgelegdOp) {
  const result={...(existing||{})};
  for(const key of studentKeys){
    const eerdere=bespreekStatus(key,months,selectedMonth,fields).maanden.filter(item=>item.eerderBesproken);
    if(!eerdere.length)continue;
    result[key]={...(result[key]||{})};
    for(const item of eerdere)result[key][item.maand]={inhoud:item.inhoud,datum:'',vastgelegdOp};
  }
  return result;
}
