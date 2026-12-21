export const zorgTools = [
  ['overgang','Overgangsbespreking'], ['oudercontact','Oudercontact'], ['zorgoverleg','Zorgoverleg'],
  ['handelingsplan','Handelingsplan'], ['groeigroepen','Groeigroepen'], ['gok','GOK-overzicht']
];
export function selectie(g){
  const ids=g?.tools;
  if(!Array.isArray(ids)||new Set(ids).size!==ids.length)return [];
  const gekozen=zorgTools.filter(([id])=>ids.includes(id));
  return gekozen.length===ids.length?gekozen:[];
}
export const namen=g=>selectie(g).map(([,label])=>label).join(', ');
