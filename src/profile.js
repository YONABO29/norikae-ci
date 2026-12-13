import {platforms,clock} from './feed.js';

// Compare by earliest arrival, then fewest rides, then latest departure.
function better(a,b) {
  if (!a || !b) return a||b;
  if (a.arrival!==b.arrival) return a.arrival<b.arrival ? a:b;
  if (a.rides!==b.rides) return a.rides<b.rides ? a:b;
  return a.dep>b.dep ? a:b;
}
function firstAtOrAfter(entries,t) {
  let lo=0,hi=entries.length;
  while (lo<hi) {
    const mid=(lo+hi)>>>1;
    if (entries[mid].dep<t) lo=mid+1; else hi=mid;
  }
  return lo;
}
function indexDepartures(map) {
  for (const entries of map.values()) {
    entries.sort((a,b)=>a.dep-b.dep);
    let best=null;
    for (let i=entries.length-1;i>=0;i--) {
      best=better(entries[i],best);
      entries[i].best=best;
    }
  }
}
function selectRule(rules,a,b) {
  let chosen=null, tied=false;
  for (const r of rules) {
    if ((r.a && r.a!==a.id) || (r.b && r.b!==b.id) ||
        (r.x && r.x!==a.route) || (r.y && r.y!==b.route)) continue;
    if (!chosen || r.rank>chosen.rank) { chosen=r; tied=false; }
    else if (r.rank===chosen.rank) tied=true;
  }
  if (tied) throw Error('Ambiguous transfer: '+a.id+' → '+b.id);
  return chosen;
}
function onward(feed,prev,run,stop,at,buffer,budget) {
  let best=null;
  for (const [target,rules] of feed.links.get(stop)) {
    const entries=prev.get(target);
    if (!entries) continue;
    // Most stops have no filters. One binary search is sufficient in that case.
    if (rules.length===0 || (rules.length===1 && !rules[0].rank)) {
      const rule=rules[0];
      if (rule?.kind==='3') continue;
      const ready=at+Math.max(buffer,rule?.floor||0);
      const take=entries[firstAtOrAfter(entries,ready)]?.best;
      if (take) best=better(take,best);
    } else {
      for (let i=firstAtOrAfter(entries,at+buffer);i<entries.length;i++) {
        const entry=entries[i];
        if (best && entry.dep>best.arrival) break;
        if ((budget.left-=rules.length)>0) {
          const rule=selectRule(rules,run.trip,entry.run.trip);
          if (!rule && stop!==target) continue;
          if (rule?.kind==='3' || at+(rule?.floor||0)>entry.dep) continue;
          best=better(entry,best);
        } else throw Error('Too many scoped transfer comparisons, use a smaller feed');
      }
    }
  }
  return best;
}

// Each round considers one more vehicle. Scanning backwards keeps through-rides
// independent of pickup/drop-off restrictions at intermediate stops.
export function profile(feed,from,to,buffer,maxTransfers) {
  const origins=platforms(feed.stops,from), ends=new Set(platforms(feed.stops,to));
  if (origins.some(id=>ends.has(id))) throw Error('Origin overlaps destination');
  let prev=new Map();
  const budget={left:25000000};
  for (let round=0;round<=maxTransfers;round++) {
    const next=new Map();
    for (const run of feed.runs) {
      const calls=run.trip.calls;
      let tail=null;
      for (let i=calls.length-1;i>=0;i--) {
        const c=calls[i], at=c.arr+run.offset;
        if (tail && c.pickup) {
          if (!next.has(c.stop)) next.set(c.stop,[]);
          next.get(c.stop).push({run,from:c.stop,dep:c.dep+run.offset,...tail});
        }
        if (!c.drop) continue;
        let after=null;
        if (!ends.has(c.stop)) {
          if (!round) continue;
          after=onward(feed,prev,run,c.stop,at,buffer,budget);
          if (!after) continue;
        }
        const arrival=after?.arrival??at, rides=1+(after?.rides||0);
        if (!tail || arrival<tail.arrival || (arrival===tail.arrival && rides<tail.rides))
          tail={to:c.stop,arr:at,arrival,rides,next:after};
      }
    }
    indexDepartures(next);
    prev=next;
  }
  const starts=origins.flatMap(id=>prev.get(id)||[]);
  indexDepartures(new Map([[from,starts]]));
  return {
    events:starts.map(e=>e.dep),
    at(t) { return starts[firstAtOrAfter(starts,t)]?.best||null; }
  };
}

export function itinerary(feed,entry) {
  if (!entry) return null;
  const legs=[];
  for (let p=entry;p;p=p.next) {
    const trip=p.run.trip;
    legs.push({trip:trip.id,route:trip.route,label:trip.label,
      from:p.from,fromName:feed.stops.get(p.from).name,to:p.to,toName:feed.stops.get(p.to).name,
      departure:clock(p.dep),arrival:clock(p.arr),waitSec:p.next?p.next.dep-p.arr:null});
  }
  return {arrival:clock(entry.arrival),legs};
}
