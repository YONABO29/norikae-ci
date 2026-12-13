import {records} from './io.js';

export function time(value) {
  const parts=typeof value==='string' && /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(value);
  if (!parts) throw Error('Expected HH:MM:SS, got '+String(value).slice(0,50));
  return +parts[1]*3600 + +parts[2]*60 + +parts[3];
}
export function clock(s) {
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(x=>String(x).padStart(2,'0')).join(':');
}
function dateKey(s) {
  if (typeof s!=='string' || !/^(\d{8}|\d{4}-\d{2}-\d{2})$/.test(s)) throw Error('Invalid date: '+s);
  const key=s.replaceAll('-','');
  const iso=key.slice(0,4)+'-'+key.slice(4,6)+'-'+key.slice(6);
  if (!Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString().slice(0,10)!==iso)
    throw Error('Invalid date: '+s);
  return key;
}
function natural(s, field) {
  if (!/^\d+$/.test(s) || !Number.isSafeInteger(+s)) throw Error('Invalid '+field+': '+s);
  return +s;
}
function insert(map, id, value, field) {
  if (!id || map.has(id)) throw Error('Missing or duplicate '+field+': '+id);
  map.set(id,value);
}
function lookup(map,id,field) {
  if (!map.has(id)) throw Error('Unknown '+field+': '+id);
  return map.get(id);
}
const days=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
function calendar(files,date) {
  const key=dateKey(date);
  const active=new Set(), known=new Set(), seen=new Set();
  const day=days[new Date(key.slice(0,4)+'-'+key.slice(4,6)+'-'+key.slice(6)).getUTCDay()];
  let earliest='99999999',latest='00000000';
  for (const row of records(files,'calendar','service_id start_date end_date '+days.join(' '),true)) {
    const id=row.service_id, a=dateKey(row.start_date), b=dateKey(row.end_date);
    if (a>b || !id || known.has(id) || days.some(d=>!['0','1'].includes(row[d]))) throw Error('Invalid calendar: '+id);
    known.add(id);
    if (a<earliest) earliest=a;
    if (b>latest) latest=b;
    if (key>=a && key<=b && row[day]==='1') active.add(id);
  }
  for (const row of records(files,'calendar_dates','service_id date exception_type',true)) {
    const id=row.service_id, on=dateKey(row.date);
    if (!id || !['1','2'].includes(row.exception_type)) throw Error('Invalid calendar_dates: '+id);
    known.add(id);
    if (on<earliest) earliest=on;
    if (on>latest) latest=on;
    if (on!==key) continue;
    if (seen.has(id)) throw Error('Duplicate service exception: '+id);
    seen.add(id);
    if (row.exception_type==='1') active.add(id); else active.delete(id);
  }
  if (!known.size) throw Error('Missing service calendar');
  if (key<earliest || key>latest) throw Error('Date outside service calendar: '+date+' ('+earliest+'–'+latest+')');
  return {active,known};
}
export function stopIndex(files) {
  const stops=new Map();
  for (const r of records(files,'stops','stop_id stop_name')) {
    const id=r.stop_id, type=r.location_type||'0';
    insert(stops,id,{id,name:r.stop_name||id,type,parent:r.parent_station,children:[]},'stop_id');
  }
  for (const stop of stops.values()) if (stop.type==='0' && stop.parent) {
    const parent=lookup(stops,stop.parent,'parent_station');
    if (parent.type!=='1') throw Error('Invalid parent_station: '+stop.parent);
    parent.children.push(stop.id);
  }
  return stops;
}
export function platforms(stops,id) {
  const stop=lookup(stops,id,'stop_id');
  if (stop.type==='0') return [id];
  if (stop.type==='1' && stop.children.length) return stop.children;
  throw Error('No platform at '+id);
}

function transferRules(files,stops,trips,routes,warnings) {
  const links=new Map();
  let count=0;
  for (const r of records(files,'transfers','from_stop_id to_stop_id transfer_type',true)) {
    const kind=r.transfer_type||'0';
    if (!['0','1','2','3'].includes(kind)) throw Error('Unsupported transfer_type: '+kind);
    if (kind==='1') warnings.add('TIMED_AS_SCHEDULED');
    const floor=kind==='2' || r.min_transfer_time ? natural(r.min_transfer_time,'min_transfer_time'):0;
    for (const side of ['from','to']) {
      const tid=r[side+'_trip_id'], rid=r[side+'_route_id'];
      if (rid) lookup(routes,rid,'route_id');
      if (tid && lookup(trips,tid,'trip_id').route!==rid && rid) throw Error('Trip/route mismatch: '+tid);
    }
    const a=r.from_trip_id, b=r.to_trip_id, x=r.from_route_id, y=r.to_route_id;
    const rank=a&&b ? 5 : (a&&y)||(b&&x) ? 4 : a||b ? 3 : x&&y ? 2 : x||y ? 1 : 0;
    const rule={kind,floor,rank,a,b,x,y};
    const targets=platforms(stops,r.to_stop_id);
    for (const from of platforms(stops,r.from_stop_id)) {
      if (!links.has(from)) links.set(from,new Map());
      const dests=links.get(from);
      for (const to of targets) {
        if (++count>250000) throw Error('Too many expanded transfer pairs');
        if (!dests.has(to)) dests.set(to,[]);
        dests.get(to).push(rule);
      }
    }
  }
  for (const stop of stops.values()) if (stop.type==='0') {
    if (!links.has(stop.id)) links.set(stop.id,new Map());
    const dests=links.get(stop.id);
    if (!dests.has(stop.id)) dests.set(stop.id,[]);
  }
  return links;
}
function board(value) {
  if (!/^[0123]?$/.test(value||'')) throw Error('Invalid pickup/drop-off value');
  return !value || value==='0';
}

// Compile one service day. The numeric time axis deliberately never folds at midnight.
export function compileFeed(files,date) {
  const {active,known}=calendar(files,date);
  const stops=stopIndex(files), routes=new Map(), trips=new Map(), warnings=new Set();
  const timezones=new Set();
  for (const row of records(files,'agency','agency_timezone')) {
    if (!row.agency_timezone) throw Error('Missing agency_timezone');
    timezones.add(row.agency_timezone);
  }
  if (timezones.size!==1) throw Error('Expected one agency timezone');
  if (files.pathways) warnings.add('PATHWAYS_NOT_ROUTED');
  for (const r of records(files,'routes','route_id'))
    insert(routes,r.route_id,r.route_short_name||r.route_long_name||r.route_id,'route_id');
  for (const r of records(files,'trips','trip_id route_id service_id')) {
    if (!known.has(r.service_id)) throw Error('Unknown service_id: '+r.service_id);
    const trip={id:r.trip_id,route:r.route_id,label:lookup(routes,r.route_id,'route_id'),
      active:active.has(r.service_id),calls:[],runs:[]};
    insert(trips,r.trip_id,trip,'trip_id');
  }
  const links=transferRules(files,stops,trips,routes,warnings);
  let inputCalls=0;
  for (const r of records(files,'stop_times','trip_id stop_sequence stop_id arrival_time departure_time')) {
    const trip=lookup(trips,r.trip_id,'trip_id');
    if (!trip.active) continue;
    if (++inputCalls>1000000) throw Error('More than 1,000,000 active stop times');
    if (r.start_pickup_drop_off_window || r.end_pickup_drop_off_window || !r.stop_id)
      throw Error('Unsupported flexible service: '+trip.id);
    const s=lookup(stops,r.stop_id,'stop_id');
    if (s.type!=='0') throw Error('Not a boarding stop: '+s.id);
    if (r.timepoint==='0') warnings.add('ESTIMATED_TIMES');
    if ([r.pickup_type,r.drop_off_type].some(v=>v==='2'||v==='3')) warnings.add('REQUEST_STOPS_EXCLUDED');
    const seq=natural(r.stop_sequence,'stop_sequence');
    if (!r.arrival_time || !r.departure_time) throw Error('Missing time on '+trip.id+' at '+s.id);
    trip.calls.push({stop:s.id,seq,arr:time(r.arrival_time),dep:time(r.departure_time),
      pickup:board(r.pickup_type),drop:board(r.drop_off_type)});
  }
  for (const r of records(files,'frequencies','trip_id start_time end_time headway_secs',true)) {
    const trip=lookup(trips,r.trip_id,'trip_id');
    if (!trip.active) continue;
    if (r.exact_times!=='1') throw Error('Non-exact frequency: '+trip.id);
    const start=time(r.start_time), end=time(r.end_time), step=natural(r.headway_secs,'headway_secs');
    if (!step || end<=start) throw Error('Invalid frequency: '+trip.id);
    trip.runs.push({start,end,step});
  }
  let calls=0;
  const runs=[];
  for (const trip of trips.values()) {
    if (!trip.active) continue;
    const list=trip.calls.sort((a,b)=>a.seq-b.seq);
    if (list.length<2) throw Error('Too few stop times: '+trip.id);
    for (let i=0;i<list.length;i++) {
      const c=list[i], prev=list[i-1];
      if (c.arr>c.dep || (prev && (c.seq===prev.seq || c.arr<prev.dep)))
        throw Error('Invalid sequence/times: '+trip.id+' at '+c.stop);
    }
    function add(offset) {
      calls+=list.length;
      if (calls>1000000) throw Error('More than 1,000,000 expanded stop times');
      if (list.at(-1).dep+offset>=360000) throw Error('Time exceeds 99:59:59');
      runs.push({trip,offset});
    }
    if (!trip.runs.length) add(0);
    let prev=-1;
    for (const f of trip.runs.sort((a,b)=>a.start-b.start)) {
      if (f.start<prev) throw Error('Overlapping frequencies: '+trip.id);
      prev=f.end;
      for (let t=f.start;t<f.end;t+=f.step) add(t-list[0].dep);
    }
  }
  if (!runs.length) warnings.add('NO_ACTIVE_TRIPS');
  return {date,stops,links,runs,timezone:[...timezones][0],warnings:[...warnings],calls};
}
