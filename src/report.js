// Report only validated identifiers, dates, counts and clocks in CI Markdown.
// Names, trip IDs and full witness itineraries remain available in JSON.
export function markdown(report) {
  const lines=['# Norikae CI · '+report.status,'',
    report.before.date+' → '+report.after.date+' · Service-day seconds · End times are exclusive.','',
    '| Check | Result | Failed / window (s) | Lost (s) | Max delay (s) | Focus interval | Arrival before → after |',
    '|---|---|---:|---:|---:|---|---|'];
  for (const r of report.results) {
    const f=r.intervals[r.worst], s=r.stats;
    lines.push('| \x60'+r.id+'\x60 | '+r.status+' | '+s.failedSec+' / '+s.windowSec+' | '+s.lostSec+' | '+
      s.maxDelaySec+' | '+f.start+' → '+f.end+' | '+(f.before?.arrival||'—')+' → '+(f.after?.arrival||'—')+' |');
  }
  lines.push('');
  for (const r of report.results) {
    const s=r.sensitivity;
    if (s) lines.push('- \x60'+r.id+'\x60 at '+r.intervals[s.interval].start+': alternative with a '+s.waitSec+
      ' s connection ('+s.shortSec+' s below the requested buffer). Sensitivity only.');
    if (r.stats.deadlineMissSec) lines.push('- \x60'+r.id+'\x60: newly misses deadline for '+r.stats.deadlineMissSec+' s of ready times.');
    if (r.status==='NO_BASELINE') lines.push('- \x60'+r.id+'\x60: no reachable baseline journey. Check dates, stops and window.');
  }
  for (const side of ['before','after']) for (const warning of report[side].warnings) lines.push('- '+side+': '+warning);
  lines.push('','Durations measure origin-ready times, not riders. Same stop or explicit transfers only. No adjacent service days.');
  return lines.join('\n')+'\n';
}
