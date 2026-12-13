#!/usr/bin/env node
import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tables,MAX_BYTES,readZip} from '../src/io.js';
import {compare} from '../src/index.js';
import {markdown} from '../src/report.js';

const usage='norikae BEFORE AFTER CHECKS.json [--json] [--review]\n'+
  'BEFORE and AFTER: local GTFS ZIP files or directories.\n'+
  'Exit 0 pass, 1 regression, 2 invalid input or no baseline. --review allows regressions.\n';
async function load(path) {
  const info=await stat(path);
  if (!info.isDirectory()) {
    if (info.size>MAX_BYTES) throw Error('ZIP > 64 MiB');
    return readZip(await readFile(path));
  }
  const files=Object.create(null);
  let total=0;
  for (const t of tables) {
    const file=join(path,t+'.txt');
    let meta;
    try { meta=await stat(file); } catch (e) { if (e.code==='ENOENT') continue; throw e; }
    if (!meta.isFile() || (total+=meta.size)>MAX_BYTES) throw Error('Invalid or oversized table: '+t);
    files[t]=new TextDecoder('utf-8',{fatal:true}).decode(await readFile(file));
  }
  return files;
}
async function main(args) {
  if (args.includes('--help')) return process.stdout.write(usage);
  const params=args.filter(x=>!x.startsWith('--'));
  if (params.length!==3 || args.some(x=>x.startsWith('--') && !['--json','--review'].includes(x))) throw Error(usage);
  const [a,b,checks]=params;
  if ((await stat(checks)).size>1048576) throw Error('Checks file > 1 MiB');
  const config=JSON.parse((await readFile(checks,'utf8')).replace(/^\uFEFF/,''));
  const result=compare(await load(a),await load(b),config);
  process.stdout.write(args.includes('--json') ? JSON.stringify(result,null,2)+'\n':markdown(result));
  process.exitCode=result.status==='NO_BASELINE'?2:result.status==='FAIL'&&!args.includes('--review')?1:0;
}
main(process.argv.slice(2)).catch(e=>{
  process.stderr.write('Norikae CI: '+String(e.message).replace(/[\x00-\x1f\x7f]/g,' ').slice(0,450)+'\n');
  process.exitCode=2;
});
