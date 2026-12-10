const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
(async()=>{
 const {berekenJaarbudget}=await import('../maximumfactuur-budget.mjs');
 const activities=[{categorie:'gwp',date:'2026-10-01',price:150},{categorie:'gwp',date:'2026-12-01',price:200,priceUnknown:true},{date:'2026-10-01',price:12}];
 const before=JSON.stringify(activities),b=berekenJaarbudget({activiteiten:activities},'2026-2027','2026-10-30',105);
 assert.equal(b.besteedCent,1200);assert.equal(b.geplandCent,0);assert.equal(b.onbekend,0);assert.equal(JSON.stringify(activities),before);
 const html=fs.readFileSync('schoolbeheer.html','utf8');
 const c=vm.createContext({isoDatum:()=> '2026-10-30',Date});vm.runInContext(html.slice(html.indexOf('    function mfActiviteitOpOuderfactuur'),html.indexOf('    function activiteitenBudgetHtml')),c);
 assert.equal(c.mfActiviteitOpOuderfactuur(activities[0]),false);assert.equal(c.mfActiviteitOpOuderfactuur(activities[2]),true);
 const ocHtml=fs.readFileSync('oudercontact.html','utf8');const oc={type:'verplicht',datum:'2026-10-01',gesprekken:{oud:{nl:'Bestaande voorbereiding',tijd:'16:00'}}};
 const state={leerlingen:[{id:'oud',naam:'Andere leerling'},{id:'eray',naam:'Eray',schoolbeheerId:'e'}]};
 const o=vm.createContext({state,ocLeerlingenOpDatum:()=>[state.leerlingen[0]]});
 vm.runInContext(ocHtml.slice(ocHtml.indexOf('function getLeerlingenVoorOc(oc)'),ocHtml.indexOf('function renderLeerlingenSidebar()')),o);
 const gesprekken=JSON.stringify(oc.gesprekken);assert.equal(o.getLeerlingenVoorOc(oc).length,1);oc.extraLeerlingen=['eray'];assert.equal(o.getLeerlingenVoorOc(oc).length,2);assert.equal(JSON.stringify(oc.gesprekken),gesprekken);
 // A transferred child remains available after an old project snapshot arrives.
 const roster=[{id:'central-eray',first:'Eray',last:'Orhan',start:'2026-10-05',end:'2027-06-30',inactief:true}];
 const ctx=vm.createContext({state:{leerlingen:[{id:'existing-eray',naam:'Eray Orhan',schoolbeheerId:'old-id'}]},schooljaar:'2026-2027',activeKlasId:'1A',beheerKlas:'',activeKlasNaam:'',klasPeildatum:()=> '2026-10-30'});
 vm.runInContext(ocHtml.slice(ocHtml.indexOf('function naamKey('),ocHtml.indexOf('function markDirty()')),ctx);
 vm.runInContext(ocHtml.slice(ocHtml.indexOf('let centraleOcLeerlingen=[];'),ocHtml.indexOf('async function laadLeerlingenUitSchoolbeheer()'))+'globalThis.setRoster=x=>centraleOcLeerlingen=x;',ctx);
 ctx.setRoster(roster);ctx.voegCentraleOcLeerlingenToe();
 assert.equal(ctx.state.leerlingen.length,1);assert.equal(ctx.state.leerlingen[0].id,'existing-eray');assert.equal(ctx.state.leerlingen[0].schoolbeheerId,'central-eray');
 assert.equal(ctx.ocLeerlingenOpDatum('2026-10-29').length,1);
 assert.equal(ctx.ocLeerlingenOpDatum('2026-10-01').length,0);
 ctx.state.leerlingen=[];ctx.voegCentraleOcLeerlingenToe();assert.equal(ctx.state.leerlingen[0].naam,'Eray Orhan');
 assert.match(ocHtml,/state.oudercontacten = Array.isArray\(data.oudercontacten\)[^;]+;\s+voegCentraleOcLeerlingenToe\(\);/);
 // Both meeting types sort by appointment time, with untimed children by surname.
 o.state.leerlingen=[{id:'z',naam:'Anna Zaman',achternaam:'Zaman',voornaam:'Anna'},{id:'v',naam:'Zoe Van Doorslaer',achternaam:'Van Doorslaer',voornaam:'Zoe'},{id:'a',naam:'Zoe Ahmed',achternaam:'Ahmed',voornaam:'Zoe'}];
 o.ocLeerlingenOpDatum=()=>o.state.leerlingen;
 const meeting={type:'verplicht',gesprekken:{z:{tijd:'15:00'},a:{tijd:'17:00'}}};
 assert.equal(o.getLeerlingenVoorOc(meeting).map(l=>l.id).join(','),'z,a,v');
 meeting.gesprekken={};
 assert.equal(o.getLeerlingenVoorOc(meeting).map(l=>l.id).join(','),'a,v,z');
 meeting.gesprekken={z:{tijd:'15:00'},a:{tijd:'15:00'}};
 assert.equal(o.getLeerlingenVoorOc(meeting).map(l=>l.id).join(','),'a,z,v');
 meeting.type='uitnodiging';meeting.uitgenodigden=['z','v','a'];meeting.gesprekken={};
 assert.equal(o.getLeerlingenVoorOc(meeting).map(l=>l.id).join(','),'a,v,z');
 meeting.gesprekken={z:{tijd:'15:00'},a:{tijd:'17:00'}};
 assert.equal(o.getLeerlingenVoorOc(meeting).map(l=>l.id).join(','),'z,a,v');
 // Parse every inline module, including event handlers defined in it.
 for(const file of ['schoolbeheer.html','oudercontact.html']){const source=fs.readFileSync(file,'utf8');for(const match of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)){const code=match[1].replace(/^\s*import\s[\s\S]*?;\s*$/gm,'');new vm.Script("(async()=>{"+code+"})",{filename:file});}}
 console.log('GWP uitgesloten van budget en ouderfactuur; extra leerling zichtbaar met behoud van bestaande voorbereidingen; scripts geldig.');
})().catch(e=>{console.error(e);process.exitCode=1});

