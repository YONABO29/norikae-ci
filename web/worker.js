let sources, feeds, names, sample;
function catalog(files) {
  const index=stopIndex(files);
  return [...index.values()].filter(s=>s.type==='0' || (s.type==='1' && s.children.length)).map(s=>[s.id,s.name]);
}
self.onmessage=async({data:m})=>{
  try {
    if (['demo','mito','load'].includes(m.action)) {
      const fixture=m.action==='mito'?mito:m.action==='demo'?demo:null;
      const candidate=fixture ? fixture.files : await Promise.all(m.files.map(async f=>{
        if (!f || f.size>MAX_BYTES) throw Error('Select two ZIP files ≤64 MiB each');
        return readZip(new Uint8Array(await f.arrayBuffer()));
      }));
      const choices=candidate.map(catalog);
      sources=candidate; feeds=null; sample=fixture?m.action:false;
      names=sample?['before.zip','after.zip']:m.files.map(f=>f.name);
      self.postMessage({type:'ready',names,choices,sample,config:fixture?.config||null});
      return;
    }
    const config=m.config;
    if (!feeds || feeds[0].date!==config.beforeDate || feeds[1].date!==config.afterDate) {
      feeds=null;
      feeds=[compileFeed(sources[0],config.beforeDate),compileFeed(sources[1],config.afterDate)];
    }
    const report=runChecks(feeds[0],feeds[1],config);
    self.postMessage({type:'report',report,config,markdown:markdown(report)});
  } catch(e) {
    self.postMessage({type:'error',message:String(e.message).slice(0,400)});
  }
};
