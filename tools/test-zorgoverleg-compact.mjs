import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require('C:/Users/isabe/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=process.cwd(),mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json'};
const server=http.createServer((req,res)=>{
 const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://local').pathname));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',mime[path.extname(file)]||'text/plain');res.end(fs.readFileSync(file));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const appMock=`export const initializeApp=()=>({});export const getApps=()=>[{}];export const getApp=()=>({});`;
const authMock=`
export const getAuth=()=>({get currentUser(){return window.__user;},onAuthStateChanged:fn=>{queueMicrotask(()=>fn(window.__user));return()=>{};}});
export const onAuthStateChanged=(a,fn)=>{queueMicrotask(()=>fn(window.__user));return()=>{};};
export const signOut=async()=>{window.__user=null;localStorage.setItem('__signedOut','1');};
export const sendSignInLinkToEmail=async(a,email,options)=>{window.__sent.push({email,options});};
export const isSignInWithEmailLink=()=>location.search.includes('oobCode=');
export const signInWithEmailLink=async(a,email)=>{window.__signed=email;};
export const createUserWithEmailAndPassword=()=>{},signInWithEmailAndPassword=()=>{},sendPasswordResetEmail=()=>{},updatePassword=()=>{},updateEmail=()=>{},reauthenticateWithCredential=()=>{},EmailAuthProvider={};
`;
const dbMock=`
export class Timestamp{constructor(ms){this.ms=ms;}toMillis(){return this.ms;}toDate(){return new Date(this.ms);}static fromDate(d){return new Timestamp(+d);}static now(){return new Timestamp(Date.now());}}
const hydrate=v=>v&&typeof v==='object'&&'_ms'in v?new Timestamp(v._ms):Array.isArray(v)?v.map(hydrate):v&&typeof v==='object'&&!(v instanceof Timestamp)?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,hydrate(x)])):v;
export const getFirestore=()=>({});
export const doc=(db,...p)=>({path:p.join('/'),id:p.at(-1)});
export const collection=(db,...p)=>({...doc(db,...p),kind:'collection'});
const snap=r=>({...r,ref:r,exists:()=>r.path in window.__db,data:()=>hydrate(window.__db[r.path]),get:k=>hydrate(window.__db[r.path]?.[k])});
export const getDocFromServer=async r=>snap(r);
export const getDocsFromServer=async r=>{let docs=Object.keys(window.__db).filter(p=>p.startsWith(r.path+'/')&&!p.slice(r.path.length+1).includes('/')).map(p=>snap({path:p,id:p.split('/').at(-1)}));for(const c of r.constraints||[]){if(c.type==='where')docs=docs.filter(d=>{const v=d.data()?.[c.field];return c.op==='array-contains'?(v||[]).includes(c.value):c.op==='=='?v===c.value:true;});}return {docs,size:docs.length,empty:!docs.length,forEach:fn=>docs.forEach(fn)};};
export const setDoc=async(r,v)=>{if(window.__failWrites)throw Error('Test: opslag mislukt');window.__writes.push(r.path);window.__db[r.path]=v;};
export const updateDoc=async(r,v)=>{window.__writes.push(r.path);Object.assign(window.__db[r.path],v);window.__notify?.();};
export const serverTimestamp=()=>new Timestamp(Date.now());
export const onSnapshot=(r,fn)=>{if(location.pathname.endsWith('index.html'))return()=>{};const notify=async()=>fn(r.kind==='collection'?await getDocsFromServer(r):snap(r));if(r.path.startsWith('inspectiebezoeken/'))window.__notify=notify;queueMicrotask(notify);return()=>{};};
export const getDoc=getDocFromServer,getDocs=getDocsFromServer;
export const query=(r,...constraints)=>({...r,constraints}),where=(field,op,value)=>({type:'where',field,op,value}),orderBy=()=>({}),limit=()=>({});
export const deleteDoc=async r=>{window.__writes.push(r.path);delete window.__db[r.path];};
export const runTransaction=async(db,fn)=>fn({get:getDocFromServer,set:(r,v)=>{if(window.__failWrites)throw Error("Test: opslag mislukt");return setDoc(r,v);},update:updateDoc,delete:deleteDoc});
export class GeoPoint{};export class Bytes{};export class DocumentReference{};
`;
const contexts=[];
async function make(role='inspectie',opts={}){
 const context=await browser.newContext({viewport:{width:1400,height:1000}});contexts.push(context);
 const user={uid:role==='beheerder'?'admin':role==='secretariaat'?'sec':'inspecteur',email:role==='beheerder'?'admin@test.be':'inspecteur@test.be',emailVerified:true};
 const now=Date.now(),d=new Date(),y=d.getMonth()>=8?d.getFullYear():d.getFullYear()-1,year=`${y}-${y+1}`;
 const data={
  ['schoolrollen/'+user.uid]:{rol:role},
  'inspectiebezoeken/inspecteur@test.be':{actief:!opts.revoked,vanaf:{_ms:now-60000},tot:{_ms:now+(opts.expired?-1000:3600000)}},
  ['schoolbeheer/'+year+'/klassen/1A']:{leerlingen:[{id:'kind',first:'Test',last:'Leerling',gok:'ja',gokNote:'Onderwijsaanpak'}]},
  ['klasleerkrachten/'+year+'_1A']:{leerkracht_uids:['juf'],leerkracht_emails:[],leerkracht_namen:['Testjuf'],klas:'1A',schooljaar:year},
  ['overgangsbesprekingen/'+year+'/projecten/juf']:{klas:'1A',students:[{id:'kind',schoolbeheerId:'kind',firstName:'Test',lastName:'Leerling',sterktes:'Leest graag',medicalNote:'Testnotitie'}]},
  ['oudercontacten/'+year+'/projecten/juf']:{klas:'1A',leerlingen:[{id:'kind',naam:'Test Leerling',schoolbeheerId:'kind'}],oudercontacten:[{id:'oc',naam:'Oudergesprek',type:'gesprek',datum:'2026-10-21',gesprekken:{kind:{nl:'Leest graag',positief:'Goede start'}}}]},
  ['zorgoverleggen/'+year+'/klassen/1A/maanden/2026-10']:{entries:{kind:{doel:'Lezen',aanpak:'Samen oefenen'}}},
  'zorggroepen/groep':{schooljaar:year,naam:'Leesgroep',leerlingen:[{id:'kind',naam:'Test Leerling',klas:'1A'}],doelen:'Vlot lezen'},
  'handelingsplanCodes/kind':{dossierId:'kind'},
  'handelingsplannen/kind/plannen/plan':{kinddoel:'Ik lees vlot',startSchooljaar:year,laatstSchooljaar:year,aanpak:'Dagelijks oefenen',status:'actief',startdatum:year.slice(0,4)+'-09-01'},
  'handelingsplannen/kind/plannen/plan/historiek/een':{versie:1,datum:'2026-10-21',context:{schooljaar:year,klas:'1A'},plan:{kinddoel:'Ik lees vlot',aanpak:'Dagelijks oefenen'}}
 };
 if(opts.noRole)delete data['schoolrollen/'+user.uid];
 await context.addInitScript(({user,data,simulatie})=>{window.__user=user;window.__db=data;window.__writes=[];window.__sent=[];if(simulatie)localStorage.setItem('lindeSimuleerRol_'+user.uid,'inspectie');},{user,data,simulatie:opts.simulatie});
 await context.route('https://www.gstatic.com/firebasejs/**',async route=>{
  const url=route.request().url();let body=url.includes('firebase-app.js')?appMock:url.includes('firebase-auth.js')?authMock:url.includes('firebase-firestore.js')?dbMock:'';
  if(!body){await route.abort();return;}await route.fulfill({contentType:'text/javascript',body,headers:{'Access-Control-Allow-Origin':'*'}});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 return {page,errors,year};
}

try{
 fs.mkdirSync('tmp/zorg-export',{recursive:true});
 const {page,errors}=await make('zorgcoordinator');
 await page.context().route('https://cdnjs.cloudflare.com/**',r=>r.abort());
 await page.addInitScript(()=>{
  window.__db['zorgoverleggen/2026-2027/klassen/1A/maanden/2026-10']={entries:{kind:{nederlands:'Besproken in oktober'}}};
  window.__db['zorgoverleggen/2026-2027/klassen/1A/maanden/2026-11']={entries:{kind:{nederlands:'Leest korte woorden steeds vlotter.',zorgfase:'1'}}};
 });
 await page.context().route(base+'/**',async route=>{const file=path.join(root,new URL(route.request().url()).pathname);if(fs.existsSync(file))await route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});else await route.fulfill({status:404,body:''});});
 await page.goto(base+'/zorgoverleg.html');
 await page.locator('#klasSelect').selectOption('1A');
 await page.waitForSelector('.zorg-content');
 await page.locator('#maandSelect').selectOption('2026-12');
 await page.waitForFunction(()=>document.querySelector('.zorg-head')?.textContent.includes('dec 2026'));
 await page.getByRole('button',{name:'Nederlands',exact:false}).first().click();
 assert(!(await page.locator('.ingevulde-leerlingen').innerText()).includes('dec 2026'),'Alleen kijken mag december niet als ingevuld markeren');
 assert.equal(await page.locator('main > .tool-wegwijzer').count(),0);
 assert.equal(await page.locator('#zorgUitleg .tool-wegwijzer').count(),1);
 assert.equal(await page.locator('.compact-tools > details[open]').count(),0);
 assert.equal(await page.locator('.zorg-details[open]').count(),0);
 assert((await page.locator('.timeline').innerText()).includes('Leest korte woorden'));
 assert(!(await page.locator('.timeline').innerText()).includes('Besproken in oktober'));
 await page.locator('.besproken-historiek > summary').click();
 assert(await page.getByText('Besproken in oktober',{exact:false}).isVisible());
 await page.locator('.besproken-historiek > summary').click();
 await page.screenshot({path:'tmp/zorg-export/compact-echt.png',fullPage:true});
 const first=page.locator('.compact-tools > details').first();await first.locator('summary').first().click();
 await page.locator('#klasobservatieInput').fill('Test klasobservatie blijft bewaard');
 await page.locator('#klasobservatieSave').click();
 await page.waitForFunction(()=>__db['zorgoverleggen/2026-2027/klassen/1A/maanden/2026-12']?.klasobservatie==='Test klasobservatie blijft bewaard');
 await first.locator('summary').first().click();
 await page.locator('[data-current-field=nederlands]').fill('Nieuwe decembernotitie');
 await page.locator('#saveBtn').click();
 await page.waitForFunction(()=>__db['zorgoverleggen/2026-2027/klassen/1A/maanden/2026-12']?.entries?.kind?.nederlands==='Nieuwe decembernotitie');
 await page.locator('#bespreekBtn').click();
 await page.waitForFunction(()=>document.querySelector('.meeting-status').textContent.includes('Geen openstaande'));
 assert(await page.locator('#terugBespreekBtn').isVisible());
 await page.evaluate(()=>window.__failWrites=true);
 const dialogPromise=page.waitForEvent('dialog');
 const undoClick=page.locator('#terugBespreekBtn').click();
 const dialog=await dialogPromise;assert(dialog.message().includes('Terugzetten niet bewaard'));await dialog.dismiss();await undoClick;
 assert((await page.locator('.meeting-status').innerText()).includes('Geen openstaande'));
 await page.evaluate(()=>window.__failWrites=false);
 await page.locator('#terugBespreekBtn').click();
 await page.waitForFunction(()=>document.querySelector('.meeting-status').textContent.includes('Nog te bespreken'));
 assert(await page.locator('.vak-tab.te-bespreken').count()>0);
 assert.equal(await page.locator('#terugBespreekBtn').count(),0);
 assert.equal(await page.evaluate(()=>__db['zorgoverleggen/2026-2027/klassen/1A/maanden/2026-12'].entries.kind.nederlands),'Nieuwe decembernotitie');
 await page.locator('#bespreekBtn').click();
 await page.waitForFunction(()=>document.querySelector('.meeting-status').textContent.includes('Geen openstaande'));
 await page.setViewportSize({width:390,height:900});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert((await page.locator('.meeting-status').innerText()).includes('notities uit november 2026, december 2026'));
 await page.screenshot({path:'tmp/zorg-export/bespreekoverzicht-mobiel.png',fullPage:true});
 await page.locator('#maandSelect').selectOption('2026-11');
 await page.waitForFunction(()=>document.querySelector('.zorg-head')?.textContent.includes('nov 2026'));
 assert((await page.locator('.meeting-status').innerText()).includes('Geen openstaande'));
 await page.getByRole('button',{name:'Nederlands',exact:false}).first().click();
 await page.locator('[data-current-field=nederlands]').fill('Leest korte woorden steeds vlotter. Typfout verbeterd.');
 await page.locator('#saveBtn').click();
 await page.waitForFunction(()=>__db['zorgoverleggen/2026-2027/klassen/1A/maanden/2026-11']?.entries?.kind?.nederlands.endsWith('Typfout verbeterd.'));
 assert((await page.locator('.meeting-status').innerText()).includes('Na deze bespreking gewijzigd'));
 assert.equal(await page.evaluate(()=>__db['zorgoverleggen/2026-2027/klassen/1A/maanden/2026-12'].entries.kind.nederlands),'Nieuwe decembernotitie');
 assert.deepEqual(errors,[]);
 console.log('OK: echte pagina, compacte blokken, ingeklapte historie, klasobservatie bewaren, kindnotitie bewaren, besproken markeren, mobiel zonder overloop.');
}finally{await browser.close();server.close();}
