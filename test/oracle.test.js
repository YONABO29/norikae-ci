// Independent forward enumeration: no profile code, event cuts or suffix indexes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compare,clock} from '../src/index.js';
import {tiny} from './helpers.js';

let seed=0x377915;
function random(limit) {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed%limit;
}
function network() {
  const raw=[], rows=[];
  for (let i=0;i<15;i++) {
    let t=random(76);
    const calls=[];
    const n=2+random(3);
    for (let j=0;j<n;j++) {
      const stop='ABCDE'[random(5)];
      const arr=t, dep=t+random(3);
      const pickup=random(9)!==0, drop=random(8)!==0;
      calls.push({stop,arr,dep,pickup,drop});
      rows.push(['t'+i,stop,j,clock(arr),clock(dep),+!pickup,+!drop]);
      t=dep+random(15)+1;
    }
    raw.push(calls);
  }
  return {raw,files:tiny(rows)};
}
function brute(trips,start,buffer,limit) {
  let best=Infinity;
  function search(at,ready,left) {
    if (at==='E') {best=Math.min(best,ready);return;}
    if (left===0 || ready>=best) return;
    for (const calls of trips) for (let i=0;i<calls.length-1;i++) {
      const entry=calls[i];
      if (entry.stop!==at || !entry.pickup || entry.dep<ready) continue;
      for (let j=i+1;j<calls.length;j++) {
        const exit=calls[j];
        if (exit.drop) search(exit.stop,exit.arr+(exit.stop==='E'?0:buffer),left-1);
      }
    }
  }
  search('A',start,limit+1);
  return best;
}
test('160 feed pairs × 60 seconds against exhaustive forward enumeration',()=>{
  let reachable=0, failed=0;
  for (let trial=0;trial<160;trial++) {
    const before=network(), after=network(), maxTransfers=random(4), minTransferSec=random(8);
    const toleranceSec=random(7), deadline=40+random(35);
    const c={id:'test',from:'A',to:'E',start:'00:00:00',end:'00:01:00',maxTransfers,
      minTransferSec,toleranceSec,arriveBy:clock(deadline)};
    const r=compare(before.files,after.files,{beforeDate:'2026-12-07',afterDate:'2026-12-14',checks:[c]}).results[0];
    let t=0,count=0;
    for (const interval of r.intervals) {
      assert.equal(clock(t),interval.start);
      for (let j=0;j<interval.durationSec;j++,t++) {
        const a=brute(before.raw,t,minTransferSec,maxTransfers), b=brute(after.raw,t,minTransferSec,maxTransfers);
        assert.equal(interval.before?.arrival,a===Infinity?undefined:clock(a),'before trial '+trial+' t='+t);
        assert.equal(interval.after?.arrival,b===Infinity?undefined:clock(b),'after trial '+trial+' t='+t);
        const fail=a!==Infinity && (b-a>toleranceSec || (a<=deadline && deadline<b));
        assert.equal(interval.failed,fail);
        if (a!==Infinity) reachable++;
        if (fail) { count++;failed++; }
      }
      assert.equal(clock(t),interval.end);
    }
    assert.equal(t,60);assert.equal(count,r.stats.failedSec);
  }
  assert.ok(reachable>2500);assert.ok(failed>500);
});
