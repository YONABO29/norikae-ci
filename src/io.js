// The browser and the CLI use the same byte parser. No paths are extracted.
export const tables = ['agency','routes','trips','stops','stop_times','calendar','calendar_dates','transfers','frequencies','pathways'];
export const MAX_BYTES = 64 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', {fatal:true});
const crcLookup = Uint32Array.from({length:256}, (_, n) => {
  for (let k=0; k<8; k++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
export function crc32(bytes) {
  let c = -1;
  for (const b of bytes) c = (c >>> 8) ^ crcLookup[(c ^ b) & 255];
  return (c ^ -1) >>> 0;
}
async function inflate(bytes, size) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = new Uint8Array(size);
  let p=0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    if (p+value.length > size) {
      await reader.cancel();
      throw Error('ZIP expands beyond its declared length');
    }
    out.set(value,p); p += value.length;
  }
  if (p !== size) throw Error('Incomplete compressed member');
  return out;
}
export async function readZip(bytes) {
  if (bytes.byteLength>MAX_BYTES) throw Error('ZIP > 64 MiB');
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = p=>data.getUint16(p,true), u32 = p=>data.getUint32(p,true);
  let tail=bytes.length-22;
  const limit=Math.max(0,tail-65535);
  while (tail>=limit && (u32(tail)!==0x06054b50 || tail+22+u16(tail+20)!==bytes.length)) tail--;
  if (tail<limit) throw Error('Invalid ZIP directory');
  const entries=u16(tail+10);
  if (entries>4096 || u16(tail+4) || u16(tail+6) || u16(tail+8)!==entries)
    throw Error('Split ZIP, ZIP64 or too many members');
  let p=u32(tail+16), total=0, root;
  if (p+u32(tail+12)!==tail) throw Error('Invalid ZIP offsets');
  const result = Object.create(null);
  for (let i=0; i<entries; i++) {
    if (p+46>tail || u32(p)!==0x02014b50) throw Error('Invalid ZIP member');
    const flags=u16(p+8), method=u16(p+10), crc=u32(p+16), packed=u32(p+20), size=u32(p+24);
    const n=u16(p+28), local=u32(p+42);
    const nameBytes=bytes.subarray(p+46,p+46+n);
    p+=46+n+u16(p+30)+u16(p+32);
    if (p>tail) throw Error('Truncated ZIP directory');
    const path = new TextDecoder().decode(nameBytes);
    if (path.includes('__MACOSX/')) continue;
    const file=path.split('/').at(-1);
    if (!file.endsWith('.txt') || !tables.includes(file.slice(0,-4))) continue;
    const table=file.slice(0,-4), dir=path.slice(0,-file.length);
    root ??= dir;
    if (dir!==root || Object.hasOwn(result,table) || dir.split('/').includes('..'))
      throw Error('Duplicate or ambiguous GTFS paths: '+file);
    if ((flags & 1) || ![0,8].includes(method)) throw Error('Unsupported ZIP compression/encryption');
    total+=size;
    if (total>MAX_BYTES) throw Error('GTFS tables > 64 MiB');
    if (local+30>tail || u32(local)!==0x04034b50 || u16(local+8)!==method || u16(local+26)!==n ||
        !nameBytes.every((b,i)=>b===bytes[local+30+i])) throw Error('Invalid ZIP local header');
    const start=local+30+n+u16(local+28);
    if (start+packed>u32(tail+16)) throw Error('Truncated ZIP data');
    const payload=bytes.subarray(start,start+packed);
    const raw=method===0 ? payload : await inflate(payload,size);
    if (raw.length!==size || crc32(raw)!==crc) throw Error(file+': ZIP checksum mismatch');
    result[table]=decoder.decode(raw);
  }
  if (p!==tail || !result.stops) throw Error('Expected one GTFS ZIP with stops.txt');
  return result;
}

// Explicit state machine so that quotes, embedded commas and line breaks are unambiguous.
export function* csv(text, file='CSV') {
  let row=[], value='', state=0, line=1;
  for (let i=text.charCodeAt(0)===65279 ? 1:0; i<=text.length; i++) {
    const ch=text[i];
    if (state===1) {
      if (ch===undefined) throw Error(file+': unclosed quote at '+line);
      if (ch==='"') {
        if (text[i+1]==='"') { value+='"'; i++; }
        else state=2;
      } else value+=ch;
    } else if (ch===',' || ch==='\r' || ch==='\n' || ch===undefined) {
      if (row.length>=1024) throw Error(file+': too many columns');
      row.push(value); value=''; state=0;
      if (ch===',') continue;
      if (ch==='\r' && text[i+1]==='\n') i++;
      if (row.length>1 || row[0]!=='') yield row;
      row=[]; line++;
    } else if (ch==='"' && !value && state===0) state=1;
    else if (state===2 || ch==='"') throw Error(file+': invalid quotation at '+line);
    else value+=ch;
    if (value.length>131072) throw Error(file+': field too long');
  }
}
export function* records(files, table, required, optional=false) {
  const name=table+'.txt';
  if (files[table]==null && optional) return;
  if (typeof files[table]!=='string') throw Error('Missing '+name);
  const it=csv(files[table], name);
  const header=it.next().value?.map(s=>s.trim());
  if (!header || header.includes('') || new Set(header).size!==header.length)
    throw Error(name+': missing or duplicate column');
  for (const key of required.split(' ').filter(Boolean)) if (!header.includes(key))
    throw Error(name+': missing '+key);
  let index=1;
  for (const cells of it) {
    index++;
    if (cells.length!==header.length) throw Error(name+': wrong column count on record '+index);
    const row=Object.create(null);
    for (let i=0; i<header.length; i++) row[header[i]]=cells[i].trim();
    yield row;
  }
}
