import {compileFeed,runChecks,clock} from '../src/index.js';
import {performance} from 'node:perf_hooks';

const count=Number(process.argv[2]??10000);
if (!Number.isInteger(count) || count<10 || count>25000) throw Error('Use 10–25000 trips');
const files={agency:'agency_timezone\nAsia/Tokyo',routes:'route_id\nlocal',
  calendar_dates:'service_id,date,exception_type\nD,20261207,1\nD,20261214,1',
  stops:'stop_id,stop_name\n'+Array.from({length:19},(_,i)=>i+',Station '+i).join('\n'),
  trips:'trip_id,route_id,service_id\n'+Array.from({length:count},(_,i)=>i+',local,D').join('\n')};
function timetable(change) {
  const lines=['trip_id,stop_sequence,stop_id,arrival_time,departure_time'];
  for (let i=0;i<count;i++) {
    const offset=(i%2)*9, start=21600+Math.floor(i/2)*12+(i%2)*(1200+120-change);
    for (let j=0;j<10;j++) {
      const t=clock(start+120*j);
      lines.push([i,j,j+offset,t,t].join(','));
    }
  }
  return {...files,stop_times:lines.join('\n')};
}
const before=timetable(0),after=timetable(75);
const config={beforeDate:'2026-12-07',afterDate:'2026-12-14',checks:[
  {id:'synthetic',from:'0',to:'18',start:'06:00:00',end:'07:00:00',minTransferSec:180,maxTransfers:1,toleranceSec:0}
]};
const start=performance.now();
const a=compileFeed(before,config.beforeDate), b=compileFeed(after,config.afterDate);
const middle=performance.now();
const r=runChecks(a,b,config).results[0];
const finish=performance.now();
console.log(JSON.stringify({node:process.version,model:'synthetic corridor, single OD',tripsPerFeed:count,
  stopTimesPerFeed:count*10,parseBothMs:Math.round(middle-start),compareMs:Math.round(finish-middle),
  intervals:r.intervals.length,peakRssMiB:Math.round(process.resourceUsage().maxRSS/1024),status:r.status}));
