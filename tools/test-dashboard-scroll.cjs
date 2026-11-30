const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync('dashboard.js', 'utf8');
const events = [];
class Element {
  constructor() { this.style = {}; this.listeners = {}; this.children = []; this.left = 0; this.scrollTop = 0; this.clientWidth = 600; this.scrollWidth = 1800; }
  appendChild(child) { this.children.push(child); }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  getBoundingClientRect() { return {left:20}; }
  get scrollLeft() { return this.left; }
  set scrollLeft(value) { const width = this.id === 'fixedBottomScroll' ? parseFloat(this.children[0].style.width) : this.scrollWidth; const next = Math.max(0,Math.min(value,width-this.clientWidth)); if(next !== this.left) { this.left=next; events.push(()=>this.listeners.scroll?.forEach(fn=>fn())); } }
}
const container = new Element();
const body = new Element();
const dag = new Element(), week = new Element();
let columns = [1,2,3];
let resize;
const window = {addEventListener(){},openDagToevoegen(){},voegWeekKolomToe(){}};
const ctx = vm.createContext({window,console,huidigeModus:'dag',document:{body,createElement:()=>new Element(),getElementById:id=>({tabelContainer:container,rapportperiode:{value:'1'},btnDagToevoegen:dag,btnWeekToevoegen:week}[id] || {})},ResizeObserver:class {constructor(fn){resize=fn;} observe(){}},getDocRef:()=>({path:'test/klas'}),getDagKolommenArray:()=>columns,getWeekKolommenArray:()=>columns,prepareDataForDetailPages(){},renderTabelDag(){container.scrollLeft=0;ctx.ensureFixedBottomScroller();},renderTabelWeek(){container.scrollLeft=0;ctx.ensureFixedBottomScroller();}});
vm.runInContext(source.slice(source.indexOf("let laatsteTabelWeergave = ''"),source.indexOf('function prepareDataForDetailPages()')),ctx);
vm.runInContext(source.slice(source.indexOf('function ensureFixedBottomScroller()')),ctx);
function flush(){let n=0;while(events.length){assert.ok(++n<100,'Geen scroll-lus');events.shift()();}}
ctx.renderHoofdweergave();flush();
const bar=body.children[0];
assert.equal(container.scrollLeft,1200);assert.equal(bar.scrollLeft,1200);
columns.push(4);container.scrollWidth=2000;
ctx.renderHoofdweergave();flush();
assert.equal(container.scrollLeft,1400);assert.equal(bar.scrollLeft,1400);
// Terugbladeren en een statuswijziging behouden de gekozen positie.
bar.scrollLeft=350;flush();assert.equal(container.scrollLeft,350);
ctx.renderHoofdweergave();flush();assert.equal(container.scrollLeft,350);
// Ook na meerdere renders is er maar één balk en één synchronisatielistener.
assert.equal(body.children.length,1);assert.equal(container.listeners.scroll.length,1);
vm.runInContext("huidigeModus='week'",ctx);ctx.renderHoofdweergave();flush();
assert.equal(container.scrollLeft,1400);assert.equal(week.style.display,'inline-block');assert.equal(dag.style.display,'none');
container.clientWidth=500;bar.clientWidth=500;resize();flush();
assert.equal(container.scrollLeft,1500);assert.equal(bar.scrollLeft,1500);
console.log('OK: nieuwe kolom, asynchrone scroll-events, terugbladeren, herhaalde renders, weekmodus en vensterbreedte.');
