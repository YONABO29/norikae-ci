// Tiny, deterministic build: concatenate internal modules in dependency order.
// No network or third-party bundler. Tests also run the embedded worker.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tables} from '../src/io.js';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const read=p=>readFileSync(p,'utf8');
const embed=obj=>JSON.stringify(obj).replaceAll('<','\\u003c').replaceAll('\u2028','\\u2028').replaceAll('\u2029','\\u2029');
function example(side) {
  const files={};
  for (const t of tables) {
    try { files[t]=read('examples/'+side+'/'+t+'.txt'); }
    catch(e) { if (e.code!=='ENOENT') throw e; }
  }
  return files;
}
const demo={files:['before','after'].map(example),config:JSON.parse(read('examples/checks.json'))};
const mito={files:['mito/before','mito/after'].map(example),config:JSON.parse(read('examples/mito/checks.json'))};
const modules=['io','feed','profile','index','report'].map(mod=>read('src/'+mod+'.js')
  .replace(/^(?:import |export \{).*$/gm,'').replace(/^export /gm,'')).join('\n');
const worker="'use strict';\nconst demo="+embed(demo)+',mito='+embed(mito)+';\n'+modules+'\n'+read('web/worker.js');
const page=read('web/page.html').replace('/* STYLES */',()=>read('web/style.css'))
  .replace('/* APPLICATION */',()=>"'use strict';\nconst workerCode="+embed(worker)+';\n'+read('web/ui.js'));
mkdirSync('dist',{recursive:true});
writeFileSync('dist/norikae.html',page);
console.log('Built dist/norikae.html ('+Buffer.byteLength(page)+' bytes)');
