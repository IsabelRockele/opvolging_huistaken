export function verlopen(rapport,nu=new Date()) {
  const tijd=rapport.tijd?.toDate?.();
  if(!tijd) return false;
  tijd.setUTCFullYear(tijd.getUTCFullYear()+1);
  return tijd<=nu;
}

export function kleuterKlassen(resultaten, jaar) {
  const ids=resultaten.flatMap(r=>r.value?.docs||[])
    .filter(d=>d.id.startsWith(jaar+'_'))
    .map(d=>d.id.slice(jaar.length+1))
    .filter(id=>/^K[123][a-zA-Z0-9_-]*$/.test(id));
  return [...new Set(ids)];
}

export function magKleuterrapporten(rol, zorg, gekoppeld) {
  if(rol==='zorgleerkracht') return zorg===true;
  if(['directie','zorgcoordinator','beheerder'].includes(rol)) return true;
  return (rol==='' || rol==='klasleerkracht') && gekoppeld;
}

// Coördinaten in de originele sjablonen, herleid tot een breedte van 1500.
const tabellen = {
  K1kerst: [5,[1036,1213,1384],[327,406,486,565,645,724,817,897,976,1070,1149,1242,1322,1401,1495,1574]],
  K1juni: [8,[1036,1213,1384],[381,460,540,619,713,792,885,965,1044,1138,1217,1297,1376,1455,1549,1628]],
  K2kerst: [1,[1029,1205,1384],[356,435,514,594,673,767,860,954,1047,1141,1220,1314,1407,1501,1594,1688,1767]],
  K2juni: [3,[920,1075,1234,1384],[331,410,489,583,676,770,864,957,1051,1130,1223,1317,1409,1539,1632,1712,1791,1885,1964]],
  K3kerst: [4,[1054,1231,1402],[320,401,481,560,653,747,841,920,1014,1093,1186,1266,1345,1439,1518,1611,1691,1770,1864,1943]],
  K3juni: [7,[920,1075,1234,1384],[298,379,459,538,632,711,790,870,963,1056,1136,1229,1323,1416,1496,1575,1655,1734,1813,1907,2000]]
};

export function sjabloon(klas, periode) {
  const groep = klas.slice(0,2);
  const [nummer,x,y] = tabellen[groep+periode];
  const kleuren = x.length === 4 ? ['groen','geel','rood'] : ['groen','rood'];
  const vakken = y.slice(1).flatMap((onder,rij) => kleuren.map((kleur,i) => ({
    rij,kleur,links:x[i],boven:y[rij],breedte:x[i+1]-x[i],hoogte:onder-y[rij]
  })));
  return {groep,nummer,vakken,aantal:y.length-1,periode};
}

export function leerling(s) {
  const naam = (s.naam || s.name || '').trim();
  const delen = naam.includes(',') ? naam.split(',').reverse() : naam.split(/\s+/);
  const voor = (s.first || s.firstName || s.voornaam || delen[0]).trim();
  const achter = (s.last || s.lastName || s.achternaam || delen.slice(1).join(' ')).trim();
  const volledig = (achter+' '+voor).trim();
  return {naam:volledig,voor:voor || achter,id:encodeURIComponent(String(s.id || 'naam_'+volledig))};
}

export function regels(tekst, breedte) {
  const resultaat = [];
  for (const alinea of tekst.split('\n')) {
    let regel = '';
    for (const woord of alinea.trim().split(/\s+/)) {
      const samen = regel ? regel+' '+woord : woord;
      if (breedte(samen)<=1250) { regel=samen; continue; }
      if (regel) resultaat.push(regel);
      regel='';
      for (const letter of woord) {
        if (breedte(regel+letter)>1250) { resultaat.push(regel); regel=''; }
        regel+=letter;
      }
    }
    resultaat.push(regel);
  }
  return resultaat;
}
