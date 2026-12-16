import test from 'node:test';
import assert from 'node:assert/strict';
import {telKlas,telWachtend,testOverzicht,melding} from '../kleuterrapporten/nazicht.mjs';
import {oefenklas} from '../kleuterrapporten/testklas.mjs';

test('Elke periode telt alleen actuele rapporten uit de klaslijst',()=>{
  const kinderen=['a','b','c','d','e'].map(id=>({id}));
  const kerst=new Map([
    ['a',{status:'klaar'}],['b',{status:'concept'}],['c',{status:'aanpassen'}],
    ['d',{status:'nagelezen'}],['vertrokken',{status:'klaar'}],
    ['e',{status:'klaar',tijd:{toDate:()=>new Date(0)}}]
  ]);
  const groep=telKlas('K2','Juf',kinderen,{kerst,juni:new Map([['a',{status:'klaar'}]])});
  assert.equal(telWachtend([groep]),2);
  assert.equal(telWachtend([groep],['kerst']),1);
  assert.equal(groep.kerst.leeg[0].id,'e');
  assert.equal(groep.kerst.klaar[0].id,'a');
  assert.equal(groep.juni.leeg.length,4);
  assert.equal(melding(1),'1 rapport wacht op nazicht');
});

test('Oefenoverzicht volgt feedback, opnieuw indienen, goedkeuring en reset',async()=>{
  const opslag=new Map();
  globalThis.localStorage={getItem:k=>opslag.get(k),setItem:(k,v)=>opslag.set(k,v),removeItem:k=>opslag.delete(k)};
  const test=oefenklas('test'),jaar='2026-2027';
  const aantal=()=>telWachtend(testOverzicht(test,jaar));
  const id=test.klaslijst('K2')[1].id;
  assert.equal(aantal(),6);
  for(const [versie,status,verwacht] of [[1,'aanpassen',5],[2,'klaar',6],[3,'nagelezen',5]]) {
    await test.bewaar(jaar,'K2','kerst',id,versie,{status});
    assert.equal(aantal(),verwacht);
  }
  test.reset();
  assert.equal(aantal(),6);
});
