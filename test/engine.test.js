import test from 'node:test';
import assert from 'node:assert/strict';
import {a,b,config,files,read,tiny} from './helpers.js';
import {time,clock,compileFeed,compare} from '../src/index.js';
import {profile} from '../src/profile.js';
import {csv} from '../src/io.js';
const day=config.beforeDate;
const demo=compare(a,b,config);
const [school,night,express]=demo.results;
const single=(over={},after=b)=>compare(a,after,{...config,checks:[{...config.checks[0],...over}]}).results[0];
const base=tiny([['one','B',10,'7:20:00'],['one','A',1,'7:10:00'],['two','B',2,'7:22:00'],['two','C',5,'7:30:00']]);
const query=(f,sec=120,max=1,from='A',to='C',start='07:00:00')=>profile(compileFeed(f,day),from,to,sec,max).at(time(start));
const withRules=(lines,extra='')=>({...base,transfers:'from_stop_id,to_stop_id,transfer_type,min_transfer_time'+extra+'\n'+lines});

test('service-day time parser and strict validation',()=>{
  assert.equal(clock(time('7:02:03')),'07:02:03');
  assert.equal(time('25:00:00'),90000);
  for (const x of ['0:60:01','10:00','-1:00:00',null,'00:01:61']) assert.throws(()=>time(x));
});
test('UTF-8 BOM, CRLF, escaped quote, comma and embedded newline',()=>{
  assert.deepEqual([...csv('\uFEFFa,b\r\n"A, ""C""\nD",\r\n')],[['a','b'],['A, "C"\nD','']]);
  assert.throws(()=>[...csv('a,b\n"z')],/unclosed/);
  assert.throws(()=>[...csv('a,"b"c')],/quotation/);
});
test('one minute earlier costs 30 minutes only in a 720-second window',()=>{
  const r=school.intervals[school.worst];
  assert.equal(school.status,'FAIL');
  assert.deepEqual([r.start,r.end,r.durationSec,r.delaySec],['07:24:01','07:36:01',720,1800]);
  assert.equal(school.stats.deadlineMissSec,720);
  assert.equal(school.stats.failedSec,720);
  assert.equal(r.before.legs[0].trip,'M103');
  assert.equal(r.after.legs[1].trip,'R-B205');
  assert.equal(school.sensitivity.shortSec,60);
});
test('last bus after midnight is lost within part of the window',()=>{
  const r=night.intervals[night.worst];
  assert.equal(r.after,null); assert.equal(r.before.arrival,'24:32:00');
  assert.equal(night.stats.lostSec,1079); assert.equal(night.sensitivity.waitSec,120);
});
test('nonstop express overtakes local',()=>{
  assert.equal(express.status,'PASS'); assert.equal(express.stats.maxSavingSec,1080);
  assert.equal(express.intervals[0].after.legs[0].trip,'R-E401');
});
test('independent published two-trip Mito example and stricter transfer policy',()=>{
  const root='examples/mito/';
  const report=compare(files(root+'before'),files(root+'after'),JSON.parse(read(root+'checks.json')));
  const [three,four]=report.results;
  assert.equal(three.stats.maxSavingSec,35*60); assert.equal(three.status,'PASS');
  assert.equal(three.intervals[0].before.legs[0].waitSec,26*60);
  assert.equal(three.intervals[0].after.legs[0].waitSec,3*60);
  assert.equal(four.stats.lostSec,301); assert.equal(four.status,'FAIL');
});
test('same timetable passes despite new trip IDs',()=>{
  const changed={...a,trips:a.trips.replaceAll('M10','Q10'),stop_times:a.stop_times.replaceAll('M10','Q10')};
  assert.equal(compare(a,changed,config).status,'PASS');
});
test('tolerance inclusive, independent arrival deadline exclusive of lateness only',()=>{
  assert.equal(single({toleranceSec:1800,arriveBy:'08:43:00'}).status,'PASS');
  assert.equal(single({toleranceSec:1800,arriveBy:'08:42:59'}).status,'FAIL');
  assert.equal(single({toleranceSec:1799,arriveBy:'08:43:00'}).status,'FAIL');
});
test('empty reachable baseline is inconclusive even with new service',()=>{
  assert.equal(single({start:'11:00:00',end:'11:00:01'}).status,'NO_BASELINE');
  const gained=compare({...a,calendar_dates:'service_id,date,exception_type\ndaily,20261207,2'},b,config);
  assert.equal(gained.status,'NO_BASELINE'); assert.equal(gained.results[0].stats.gainedSec,2400);
});
test('reject incorrect IDs unless new feed endpoint mapping is explicit',()=>{
  const x={...b,stops:b.stops.replaceAll('YNG','YY'),stop_times:b.stop_times.replaceAll('YNG','YY')};
  assert.throws(()=>single({},x),/stop_id/);
  assert.equal(single({afterFrom:'YY'},x).stats.failedSec,720);
});
test('reject ill-defined checks and unknown options',()=>{
  for (const o of [{id:''},{maxTransfers:5},{maxTransfers:0.1},{start:'08:00:00'},
    {minTransferSec:-1},{from:'AOB'},{tolerance:1},{arriveBy:'bad'}]) assert.throws(()=>single(o));
  assert.throws(()=>compare(a,b,{...config,checks:[config.checks[0],config.checks[0]]}),/Duplicate/);
  assert.throws(()=>compare(a,{...b,agency:b.agency.replace('Asia/Tokyo','Etc/UTC')},config),/timezone/);
});
test('calendar weekday selection, removal, addition and calendar_dates-only feeds',()=>{
  const f={...base,calendar:base.calendar.replace('daily,1','daily,0')};
  assert.equal(query(f),null);
  f.calendar_dates='service_id,date,exception_type\ndaily,20261207,1';
  assert.ok(query(f)); delete f.calendar; assert.ok(query(f));
  f.calendar_dates+='\ndaily,20261207,2';assert.throws(()=>query(f),/Duplicate/);
  assert.throws(()=>compileFeed(base,'2032-01-01'),/outside/);
  assert.throws(()=>compileFeed(base,'2026-02-29'),/Invalid date/);
});
test('arbitrary sequence gaps, unsorted calls, same-second transfer and one-second miss',()=>{
  assert.equal(query(base).arrival,time('07:30:00'));
  assert.equal(query(base,121),null);
  assert.equal(query(base,120,0),null);
  assert.equal(query(base,120,1,'A','C','7:10:01'),null);
});
test('feed transfer floor cannot be bypassed by reducing user buffer',()=>{
  assert.equal(query(withRules('B,B,2,121'),0),null);
  assert.ok(query(withRules('B,B,2,120'),0));
  assert.equal(query(withRules('B,B,3,')),null);
  assert.equal(compileFeed(withRules('B,B,1,'),day).warnings[0],'TIMED_AS_SCHEDULED');
  assert.throws(()=>query(withRules('B,B,4,')),/Unsupported/);
});
test('specific pair overrides generic rule, ties fail closed',()=>{
  const suffix=',from_trip_id,to_trip_id';
  assert.ok(query(withRules('B,B,3,,,\nB,B,0,,one,two',suffix)));
  assert.equal(query(withRules('B,B,0,,,\nB,B,3,,one,two',suffix)),null);
  assert.throws(()=>query(withRules('B,B,0,,one,\nB,B,3,,,two',suffix)),/Ambiguous/);
});
test('station as endpoint, with cross-platform connection only by explicit rule',()=>{
  const f={...base,stop_times:base.stop_times.replace('two,B,','two,D,'),
    stops:'stop_id,stop_name,location_type,parent_station\nA,A,0,\nB,B,0,S\nC,C,0,\nD,D,0,S\nS,Station,1,'};
  assert.equal(query(f),null);assert.ok(query(f,120,0,'S','C'));
  f.transfers='from_stop_id,to_stop_id,transfer_type,min_transfer_time\nB,D,2,120';
  assert.ok(query(f)); f.transfers=f.transfers.replace('B,D','D,B');assert.equal(query(f),null);
  f.transfers=f.transfers.replace('D,B','S,S');assert.ok(query(f));
});
test('stop restrictions exclude boarding/alighting but allow staying aboard',()=>{
  const f=tiny([['x','A',1,'7:00:00'],['x','B',2,'7:10:00','7:10:00',1,1],['x','C',3,'7:20:00']]);
  assert.ok(query(f)); assert.equal(query(f,0,0,'A','B'),null);assert.equal(query(f,0,0,'B','C'),null);
  f.stop_times=f.stop_times.replace('7:00:00,0,0','7:00:00,2,0');
  assert.equal(query(f),null);
});
test('exact frequency uses exclusive end and rejects approximate service',()=>{
  const f={...base,frequencies:'trip_id,start_time,end_time,headway_secs,exact_times\none,7:00:00,7:10:00,300,1'};
  assert.equal(query(f,0,0,'A','B','7:00:01').dep,time('07:05:00'));
  assert.equal(query(f,0,0,'A','B','7:05:01'),null);
  f.frequencies=f.frequencies.slice(0,-1)+'0'; assert.throws(()=>query(f),/Non-exact/);
});
test('invalid tables do not yield a false pass',()=>{
  for (const x of [{trips:base.trips+'\nx,daily,one'}, {stop_times:base.stop_times.replace('B,10','B,1')},
    {stops:base.stops.replace('A,A','F,F')},{stop_times:base.stop_times.replace('7:20:00','')},
    {stop_times:base.stop_times.replaceAll('7:20:00','7:00:00')},{routes:'route_id,route_id\nx,x'}])
    assert.throws(()=>query({...base,...x}));
});
test('scoped rule falls back to the next available departure',()=>{
  const f=withRules('B,B,3,,one,two',',from_trip_id,to_trip_id');
  f.trips+='\nx,daily,three';
  f.stop_times+='\nthree,B,1,7:23:00,7:23:00,0,0\nthree,C,2,7:45:00,7:45:00,0,0';
  assert.equal(query(f).arrival,time('07:45:00'));
});
test('same stop can be revisited and staying aboard is free',()=>{
  const f=tiny([['loop','A',1,'7:01:00'],['loop','B',2,'7:03:00'],['loop','A',3,'7:05:00'],['loop','C',4,'7:09:00']]);
  assert.equal(query(f,900,0).dep,time('07:05:00'));
  assert.equal(query(f,900,0,'B','C').arrival,time('07:09:00'));
});
test('a second-exact loss is not hidden by surrounding unaffected journeys',()=>{
  const r=single({start:'07:24:00',end:'07:24:02'});
  assert.equal(r.stats.failedSec,1);
  assert.equal(r.intervals[0].change,'same');
  assert.equal(r.intervals[1].delaySec,1800);
});
test('a removed service exception reports no active trips inside a valid range',()=>{
  const revised={...b,calendar_dates:'service_id,date,exception_type\ndaily,20261214,2'};
  const report=compare(a,revised,config);
  assert.deepEqual(report.after.warnings,['NO_ACTIVE_TRIPS']);
  assert.equal(report.results[0].stats.lostSec,2400);
  assert.equal(report.status,'FAIL');
});
