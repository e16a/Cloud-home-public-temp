import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarAt, validateWish, createHttpStore, createLocalStore } from '../web/store.js';
const at = value => new Date(`${value}T12:00:00Z`);
test('annual season crosses New Year and releases three gifts per day', () => {
  for (const [day, active, year, gifts] of [
    ['2026-12-01',true,2026,3],['2026-12-24',true,2026,72],
    ['2027-01-06',true,2026,111],['2027-01-07',false,2026,111],
    ['2027-11-30',false,2026,111],['2027-12-01',true,2027,3],
  ]) {
    const state=calendarAt(at(day));
    assert.deepEqual([state.active,state.year,state.gifts.length],[active,year,gifts]);
    assert.equal(new Set(state.gifts.map(item=>item.id)).size,gifts);
  }
});
test('calendar uses configured timezone and supports a same-year season', () => {
  assert.equal(calendarAt(new Date('2026-11-30T16:01:00Z')).active,true);
  assert.equal(calendarAt(new Date('2026-11-30T15:59:00Z')).active,false);
  const config={start:'12-10',end:'12-31',timeZone:'UTC'};
  assert.equal(calendarAt(at('2027-01-01'),config).year,2026);
  assert.equal(calendarAt(at('2026-12-10'),config).gifts.length,3);
  for(const start of ['02-29','02-30','13-01','1-01']) assert.throws(()=>calendarAt(at('2026-12-24'),{start}));
  assert.throws(()=>calendarAt(at('2026-12-24'),{timeZone:'Invalid/Zone'}));
});
test('wish validation counts Unicode characters and rejects unreleased gifts', () => {
  const state=calendarAt(at('2026-12-24'));
  const wish={id:'12345678-1234-4234-8234-123456789abc',gift:state.gifts[0].id,body:' 🎄 '.repeat(1).trim().repeat(160),sender:'家人'};
  assert.equal([...validateWish(wish,state).body].length,160);
  assert.throws(()=>validateWish({...wish,body: wish.body+'🎄'},state));
  assert.throws(()=>validateWish({...wish,gift:'2026-12-25-0'},state));
  assert.throws(()=>validateWish({...wish,id:'../../../escape'},state));
  assert.throws(()=>validateWish(wish,{...state,accepting:false}));
  assert.equal(validateWish({...wish,body:'<img src=x onerror=alert(1)>'},state).body,'<img src=x onerror=alert(1)>');
});
test('factories are lazy; HTTP errors remain explicit rather than saving elsewhere', async () => {
  const old=globalThis.location; globalThis.location=new URL('https://home.example/');
  try {
    assert.equal(createLocalStore({namespace:'example'}).scope,'device');
    assert.throws(()=>createLocalStore({namespace:'a/b'}));
    for(const url of ['https://other.example/api','/api?key=x','/api#x']) assert.throws(()=>createHttpStore({url}));
    let options;
    const store=createHttpStore({url:'/api/christmas',fetch:async(url,init)=>{
      options=init; return {ok:false,status:401,json:async()=>({error:'login required'})};
    }});
    await assert.rejects(store.saveWish({body:'hello'}),error=>error.status===401);
    assert.equal(options.credentials,'same-origin'); assert.equal(options.headers['X-Home-Christmas'],'1');
  } finally { globalThis.location=old; }
});
