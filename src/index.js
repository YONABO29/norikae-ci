import {time,clock,compileFeed} from './feed.js';
import {itinerary,profile} from './profile.js';
export {readZip} from './io.js';
export {compileFeed,clock,time,stopIndex} from './feed.js';

function fields(obj,keys) {
  if (!obj || typeof obj!=='object' || Array.isArray(obj)) throw Error('Expected a JSON object');
  for (const k of Object.keys(obj)) if (!keys.includes(k)) throw Error('Unknown option: '+k);
}
function validateCheck(c) {
  fields(c,['id','from','to','afterFrom','afterTo','start','end','minTransferSec','maxTransfers','toleranceSec','arriveBy']);
  for (const key of ['id','from','to','afterFrom','afterTo']) {
    if (key.startsWith('after') && !(key in c)) continue;
    if (typeof c[key]!=='string' || !c[key].trim()) throw Error('Missing or invalid '+key);
  }
  if (!/^[a-zA-Z0-9._-]{1,60}$/.test(c.id)) throw Error('Invalid check id');
  if (time(c.end)<=time(c.start)) throw Error('Expected start < end (use 24:xx:xx after midnight)');
  if ('arriveBy' in c) time(c.arriveBy);
  for (const [key,max] of [['maxTransfers',4],['toleranceSec',359999],['minTransferSec',86400]])
    if (!Number.isInteger(c[key]) || c[key]<0 || c[key]>max) throw Error('Invalid '+key+' (0–'+max+')');
}
export function compareCheck(before,after,c) {
  validateCheck(c);
  if (before.timezone!==after.timezone) throw Error('Mismatched agency timezones');
  const from=c.afterFrom??c.from, to=c.afterTo??c.to;
  const old=profile(before,c.from,c.to,c.minTransferSec,c.maxTransfers);
  const revised=profile(after,from,to,c.minTransferSec,c.maxTransfers);
  const lo=time(c.start), hi=time(c.end), deadline=c.arriveBy ? time(c.arriveBy):null;
  // A departure at second d is still catchable at d. It disappears at d + 1.
  const edges=new Set([lo,hi]);
  for (const p of [old,revised]) for (const d of p.events) if (d>=lo && d<hi-1) edges.add(d+1);
  const cuts=[...edges].sort((a,b)=>a-b);
  const stats={windowSec:hi-lo,baselineSec:0,failedSec:0,lostSec:0,deadlineMissSec:0,
    improvedSec:0,gainedSec:0,slowerSec:0,maxDelaySec:0,maxSavingSec:0};
  const intervals=[];
  let lastA,lastB;
  for (let i=1;i<cuts.length;i++) {
    const start=cuts[i-1], end=cuts[i], length=end-start;
    const a=old.at(start), b=revised.at(start);
    if (i>1 && a===lastA && b===lastB) {
      const prev=intervals.at(-1);
      prev.end=clock(end); prev.durationSec+=length;
      continue;
    }
    lastA=a; lastB=b;
    const delta=a&&b ? b.arrival-a.arrival : null;
    const missed=!!a && deadline!==null && a.arrival<=deadline && (!b || b.arrival>deadline);
    const fail=!!a && (!b || delta>c.toleranceSec || missed);
    const change=!a ? (b?'gained':'neither') : !b ? 'lost' :
      delta>0?'slower':delta<0?'faster':'same';
    intervals.push({start:clock(start),end:clock(end),durationSec:length,change,
      delaySec:delta,missedDeadline:missed,failed:fail,before:itinerary(before,a),after:itinerary(after,b)});
  }
  let worst=0;
  const score=r=>[r.failed?1:0,r.change==='lost'?1:0,r.missedDeadline?1:0,
    r.change==='gained'?1:0,r.failed?r.delaySec||0:Math.abs(r.delaySec||0),r.durationSec];
  function moreSevere(a,b) {
    const x=score(a), y=score(b);
    for (let i=0;i<x.length;i++) if (x[i]!==y[i]) return x[i]>y[i];
    return false;
  }
  for (const [i,r] of intervals.entries()) {
    const n=r.durationSec;
    if (r.before) stats.baselineSec+=n;
    if (r.failed) stats.failedSec+=n;
    if (r.missedDeadline) stats.deadlineMissSec+=n;
    if (r.change==='lost') stats.lostSec+=n;
    if (r.change==='gained') stats.gainedSec+=n;
    if (r.change==='faster') stats.improvedSec+=n;
    if (r.change==='slower') stats.slowerSec+=n;
    stats.maxDelaySec=Math.max(stats.maxDelaySec,r.delaySec??0);
    stats.maxSavingSec=Math.max(stats.maxSavingSec,-(r.delaySec??0));
    if (moreSevere(r,intervals[worst])) worst=i;
  }
  const status=stats.baselineSec===0?'NO_BASELINE':stats.failedSec?'FAIL':'PASS';
  let sensitivity=null;
  const focus=intervals[worst];
  if (focus.failed && c.maxTransfers && c.minTransferSec) {
    // A witness, not a recommendation. Keep GTFS minimums and prohibitions intact.
    const relaxed=profile(after,from,to,0,c.maxTransfers).at(time(focus.start));
    if (relaxed && (!focus.after || relaxed.arrival<time(focus.after.arrival))) {
      const alt=itinerary(after,relaxed);
      const gaps=alt.legs.slice(0,-1).map(l=>l.waitSec);
      const wait=Math.min(...gaps);
      if (wait<c.minTransferSec) sensitivity={interval:worst,at:alt.legs[gaps.indexOf(wait)].toName,
        waitSec:wait,shortSec:c.minTransferSec-wait,alternative:alt};
    }
  }
  return {id:c.id,status,check:c,fromName:before.stops.get(c.from).name,toName:before.stops.get(c.to).name,
    afterFromName:after.stops.get(from).name,afterToName:after.stops.get(to).name,stats,worst,sensitivity,intervals};
}
export function runChecks(before,after,config) {
  fields(config,['beforeDate','afterDate','checks']);
  if (before.date!==config.beforeDate || after.date!==config.afterDate) throw Error('Service dates do not match');
  if (!Array.isArray(config.checks) || !config.checks.length || config.checks.length>100)
    throw Error('Expected 1–100 checks');
  const ids=new Set();
  const results=config.checks.map(c=>{
    validateCheck(c);
    if (ids.has(c.id)) throw Error('Duplicate check id: '+c.id);
    ids.add(c.id);
    return compareCheck(before,after,c);
  });
  const summary=feed=>({date:feed.date,timezone:feed.timezone,runs:feed.runs.length,calls:feed.calls,warnings:feed.warnings});
  return {schemaVersion:1,before:summary(before),after:summary(after),
    status:results.some(r=>r.status==='NO_BASELINE')?'NO_BASELINE':results.some(r=>r.status==='FAIL')?'FAIL':'PASS',results};
}
export function compare(filesA,filesB,config) {
  return runChecks(compileFeed(filesA,config.beforeDate),compileFeed(filesB,config.afterDate),config);
}
