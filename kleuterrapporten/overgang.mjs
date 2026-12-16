// Alleen een officiële doorschuiving kan een nieuwe koppeling maken.
// Bij wijzigingen in de klaslijst behouden we alleen bevestigde koppelingen.
export function werkJuniKoppelingenBij(klas, nieuw=[]) {
  if(!['K2','K3'].includes(klas.klas)) return klas;
  const koppelingen = new Map(Object.entries(klas.juniKoppelingen || {}).map(([oud,k])=>[k.id,oud]));
  for(const s of nieuw) {
    if(s.id && s.previousStudentId) koppelingen.set(s.id,s.previousStudentId);
  }
  if(!koppelingen.size && !klas.juniKoppelingen) return klas;
  const resultaat=new Map();
  klas.leerlingen.forEach((s,i)=>{
    const oud=koppelingen.get(s.id);
    if(!oud || oud!==s.previousStudentId || s.startNiet || s.inactief || s.actief===false) return;
    if(resultaat.has(oud)) throw Error('Dubbele koppeling met vorig schooljaar. Controleer de klaslijst.');
    resultaat.set(oud,{id:s.id,i,start:s.start||s.startDatum||'',end:s.end||s.eindDatum||''});
  });
  klas.juniKoppelingen=Object.fromEntries(resultaat);
  return klas;
}

export function vorigeJuni(klas,jaar,huidigJaar,kind,koppelingen) {
  const bron={K2:'K1',K3:'K2'}[klas];
  const oud=kind.previousStudentId;
  if(!bron || jaar!==huidigJaar || !oud || koppelingen?.[oud]?.id!==kind.id) return null;
  const begin=Number(jaar.slice(0,4));
  return {jaar:(begin-1)+'-'+begin,klas:bron,id:encodeURIComponent(oud)};
}
