import {readFileSync,readdirSync} from 'node:fs';
export const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
export function files(path) {
  return Object.fromEntries(readdirSync(new URL('../'+path,import.meta.url)).filter(f=>f.endsWith('.txt')).map(f=>[f.slice(0,-4),read(path+'/'+f)]));
}
export const a=files('examples/before'), b=files('examples/after');
export const config=JSON.parse(read('examples/checks.json'));
export function tiny(rows) {
  const trips=[...new Set(rows.map(r=>r[0]))];
  return {
    agency:a.agency,calendar:a.calendar,routes:'route_id,route_short_name\nx,X',
    stops:'stop_id,stop_name\nA,A\nB,B\nC,C\nD,D\nE,E',
    trips:'route_id,service_id,trip_id\n'+trips.map(id=>'x,daily,'+id).join('\n'),
    stop_times:'trip_id,stop_id,stop_sequence,arrival_time,departure_time,pickup_type,drop_off_type\n'+
      rows.map(([id,stop,seq,arr,dep=arr,pick=0,drop=0])=>[id,stop,seq,arr,dep,pick,drop].join(',')).join('\n')
  };
}
