const $=id=>document.getElementById(id);
let lang='ja', state=null, active=0, selected=0, worker, sources=null, pending=false;
const t=(ja,en)=>lang==='ja'?ja:en;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
  lock:'M6 10h12v11H6zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 2.83c-.8.35-1 .7-1 2M12 17h.01',
  edit:'M4 16l12-12 4 4L8 20H4zM13 7l4 4',
  upload:'M4 15v5h16v-5M12 16V3M7 8l5-5 5 5',
  download:'M4 15v5h16v-5M12 3v13M7 11l5 5 5-5',
  plus:'M12 5v14M5 12h14',arrow:'M3 12h17M14 6l6 6-6 6',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',close:'M6 6l12 12M6 18L18 6',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  alert:'M12 3L2 21H22ZM12 9v5M12 17h.01'
};
function icon(id) {
  return '<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[id]+'"/></svg></i>';
}
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
function localize() {
  document.documentElement.lang=lang;
  document.querySelectorAll('[data-ja]').forEach(el=>el.textContent=el.dataset[lang]);
  $('lang').textContent=t('EN','日本語');
  $('add').ariaLabel=t('検査区間を追加','Add a check');
  $('dates').innerHTML=state?esc(state.config.beforeDate)+icon('arrow')+esc(state.config.afterDate):t('新旧の運行日を指定してください','Select two service dates');
  $('sample').textContent=sources?.sample==='mito'?t('水戸駅 · 2本抜粋','Mito · Two trains'):sources?.sample?t('みどり鉄道 · 架空デモ','Midori · Demo'):t('ローカルデータ','Local data');
  if (state) render();
}
$('lang').onclick=()=>{lang=t('en','ja');localize();};
function label(id) {
  if (!sources?.sample) return id;
  const labels={
    'mito-180':t('乗換3分の想定','3 min buffer'),
    'mito-240':t('乗換4分の想定','4 min buffer'),
    school:t('朝の通学','School run'),
    'last-bus':t('最終バス','Last bus'),
    express:t('夕方の快速','Evening express')
  };
  return Object.hasOwn(labels,id)?labels[id]:id;
}
const seconds=x=>x.split(':').map(Number).reduce((a,b)=>a*60+b);
const hhmm=s=>[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).join(':');
const short=s=>s.replace(/^(\d+:\d\d):00$/,'$1');
const endpoint=r=>hhmm(seconds(r.end)-1);
function duration(sec,html=false) {
  const unit=s=>html?'<em>'+s+'</em>':s;
  const m=Math.floor(sec/60), s=sec%60;
  return (m?m+unit(t('分','m')):'')+(s||!m?s+unit(t('秒','s')):'');
}
function tag(status,wide=false) {
  const fail=status==='FAIL', warn=status==='NO_BASELINE';
  return '<span class="tag '+(warn?'warn':fail?'bad':'')+'">'+(warn?t('比較不能','No baseline'):
    fail?(wide?t('要確認','Review'):t('注意','Fail')):t('合格','Pass'))+'</span>';
}
function recovery() {
    $('notice').hidden=false;
    $('notice').innerHTML='<button id="retry">'+t('条件を入力','Set rules')+'</button> <button id="back">'+t('デモに戻る','Load sample')+'</button>';
    $('retry').onclick=()=>editCheck(true); $('back').onclick=demoMode;
}
function showError(e) {
  if (sources && !state && !sources.sample) recovery();
  $('busy').hidden=true;
  const m=String(e?.message||e);
  const msg=t('検査を完了できませんでした。','Review could not be completed. ')+(state?t('前回の結果を表示しています。','Showing the previous result. '):'');
  const tips=[
    [/outside service calendar/,'指定日がデータの対象期間外です。運行日を変更してください。'],
    [/Missing time/,'時刻が空欄の便には対応していません。'],
    [/frequency|transfer_type|flexible/,'このデータには未対応の運行方式が含まれます。'],
    [/start < end/,'終了時刻を開始より後にしてください。深夜は24時以上で指定できます。'],
    [/HH:MM:SS/,'時刻を 07:30:00 の形式で入力してください。'],
    [/Unknown stop_id/,'停留所IDを確認してください。新旧で異なる場合は改正後のIDも指定できます。'],
    [/overlaps/,'出発地と到着地には異なる駅を指定してください。']
  ];
  $('error').textContent=msg+(lang==='ja'?(tips.find(a=>a[0].test(m))?.[1]||''):'')+'\n'+m;
  $('error').hidden=false;
  $('error').scrollIntoView({block:'nearest'});
}
function startWorker() {
  if (worker) worker.terminate();
  const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}));
  worker=new Worker(url); URL.revokeObjectURL(url);
  worker.onerror=event=>showError(event.message||'Worker failed');
  worker.onmessage=({data})=>{
    $('busy').hidden=true;
    if (data.type==='error') return showError(data.message);
    if (data.type==='ready') {
      state=null; sources=data; active=0; $('workspace').hidden=true; $('notice').hidden=true;
      localize();
      if (sources.sample) return send({action:'review',config:data.config});
      if (pending) return send({action:'review',config:pending});
      return editCheck(true);
    }
    if (data.type==='report') {
      state=data; state.edited=JSON.stringify(state.config)!==JSON.stringify(sources.config);
      active=Math.min(active,data.report.results.length-1);
      selected=data.report.results[active].worst;
      $('workspace').hidden=false; localize();
    }
  };
}
function send(msg) {
  $('error').hidden=true; $('busy').hidden=false; worker.postMessage(msg);
}
function demoMode() { pending=false; send({action:'demo'}); }
$('reset').onclick=demoMode;
$('mito').onclick=()=>{pending=false;send({action:'mito'});};
$('cancel').onclick=()=>{startWorker();demoMode();};
function modal(heading,html) {
  $('heading').textContent=heading; $('body').innerHTML=html;
  if (!$('modal').open) $('modal').showModal();
}
$('close').onclick=()=>$('modal').close();
$('modal').onclose=()=>{
  if (state || !sources || sources.sample || !$('busy').hidden) return;
  recovery();
};
function getResult() { return state.report.results[active]; }
function render() {
  const {results,before,after}=state.report;
  const r=getResult(), c=r.check, stats=r.stats;
  const warnings=[...new Set([...before.warnings,...after.warnings])];
  $('mito').hidden=sources.sample!=='demo';
  $('reset').hidden=sources.sample==='demo' && !state.edited;
  const isMito=sources.sample==='mito';
  $('notice').hidden=!warnings.length && !isMito;
  const warningText={
    NO_ACTIVE_TRIPS:t('運行便がない日があります。','No active trips on one date.'),
    TIMED_AS_SCHEDULED:t('接続待ちは時刻表どおりに判定します。','Timed transfers use published times.'),
    REQUEST_STOPS_EXCLUDED:t('予約制の乗降は除外しています。','Request boarding/alighting excluded.'),
    ESTIMATED_TIMES:t('概算時刻を含みます。','Includes estimated times.'),
    PATHWAYS_NOT_ROUTED:t('構内経路は計算対象外です。','Pathways are not routed.')
  };
  $('notice').textContent=(isMito?t('JR東日本水戸支社の2026年3月改正発表（3ページ）から2本の時刻だけを再構成。乗換条件と日付は検査用の仮定です。「到達不可」はこの2本に限った結果です。','Reconstructed from two trains in JR East Mito’s March 2026 announcement, page 3. Buffers and dates are assumptions. “No journey” only concerns this pair.')+' ': '')+warnings.map(w=>warningText[w]||w).join(' ');
  $('count').textContent=results.length;
  $('list').innerHTML=results.map((x,i)=>'<button class="case" data-n="'+i+'" aria-pressed="'+(i===active)+'"><div class="caseTop"><b>'+
    esc(label(x.id))+'</b>'+tag(x.status)+'</div><div class="route">'+esc(x.fromName)+' → '+esc(x.toName)+'</div></button>').join('');
  $('list').querySelectorAll('button').forEach(el=>el.onclick=()=>{
    active=+el.dataset.n; selected=getResult().worst; render();
    const item=$('list').children[active]; item.focus({preventScroll:true});
    item.scrollIntoView({block:'nearest',inline:'nearest'});
  });
  $('rules').innerHTML=[
    [t('検査時間','Window'),short(c.start)+'–'+short(c.end)],
    [t('乗換時間','Min. transfer'),duration(c.minTransferSec)],
    [t('乗換上限','Transfers'),c.maxTransfers+t('回','')],
    [t('許容する遅れ','Tolerance'),duration(c.toleranceSec)],
    [t('到着目標','Arrive by'),c.arriveBy?short(c.arriveBy):'—']
  ].map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('');
  const metric=(name,num,cls='')=>'<div class="metric"><p>'+name+'</p><span class="value '+cls+'">'+num+'</span></div>';
  const lost=stats.lostSec>0, gain=!stats.slowerSec && !lost && stats.maxSavingSec>0;
  const first=lost?metric(t('到達不可の時間幅','Lost window'),duration(stats.lostSec,true),'red'):
    gain?metric(t('最大短縮','Max. saving'),'−'+duration(stats.maxSavingSec,true),'green'):
    metric(t('最大の到着遅れ','Max. delay'),stats.baselineSec?(stats.maxDelaySec?'+':'')+duration(stats.maxDelaySec,true):'—',stats.maxDelaySec?'red':'');
  const changed=stats.failedSec||stats.improvedSec+stats.gainedSec||stats.slowerSec;
  const impacted=stats.failedSec?t('基準超過の時間幅','Failed window'):stats.improvedSec+stats.gainedSec?t('改善した時間幅','Better window'):t('遅くなる時間幅','Slower window');
  const pct=(100*(lost?stats.lostSec:changed)/stats.windowSec).toFixed(1).replace(/\.0$/,'');
  $('result').innerHTML='<div class="resultHead"><div class="pair"><h2>'+esc(r.fromName)+'</h2>'+icon('arrow')+'<h2>'+esc(r.toName)+'</h2></div>'+tag(r.status,true)+'</div>'+
    ((r.fromName!==r.afterFromName||r.toName!==r.afterToName)?'<p class="sub">'+t('改正後 ','After ')+esc(r.afterFromName)+' → '+esc(r.afterToName)+'</p>':'')+
    '<div class="measurements">'+first+(lost?metric(t('改正前に着けた時間幅','Baseline window'),duration(stats.baselineSec,true)):metric(impacted,duration(changed,true)))+metric(lost?t('到達不可の割合','Lost share'):t('検査時間に占める割合','Share of window'),pct+'<em>%</em>')+'</div>'+
    '<div class="intervalTitle"><h3>'+t('駅に着く時刻ごとの影響','Impact by origin-ready time')+'</h3><div class="legend" id="legend"></div></div>'+
    '<div class="track" id="track"></div><div class="labels" id="labels"></div><div class="focus" id="focus"></div>'+
    '<p class="helper">'+t('棒を選ぶと、その時間帯の最速経路を表示します。割合は人数ではなく、検査時間に対する比率です。','Select a segment to inspect the fastest journey. Shares measure ready times, not people.')+'</p>';
  const lo=seconds(c.start);
  $('labels').innerHTML=Array.from({length:5},(_,i)=>'<span>'+short(hhmm(lo+Math.floor(stats.windowSec*i/4)))+'</span>').join('');
  const colors={same:'#d9e4ea',slower:'#c74e3e',minor:'#f9c160',lost:'#803649',faster:'#48d7ae',neither:'#b2bfca'};
  const names={same:t('変化なし','Same'),slower:t('遅れ','Late'),minor:t('許容内','Minor'),lost:t('到達不可','Lost'),faster:t('改善','Better'),neither:t('両方なし','Neither')};
  const keys=new Set();
  $('track').innerHTML=r.intervals.map((x,i)=>{
    const key=x.change==='gained'?'faster':x.change==='slower'&&!x.failed?'minor':x.change;
    keys.add(key);
    const width=100*x.durationSec/stats.windowSec;
    const msg=x.start+' – '+endpoint(x)+' · '+names[key];
    const disp=x.delaySec?(x.delaySec>0?'+':'−')+duration(Math.abs(x.delaySec)):names[key];
    return '<button aria-label="'+msg+'" title="'+msg+'" class="segment '+(['slower','lost'].includes(key)?'dark':'')+'" style="width:'+width+'%;--color:'+colors[key]+'">'+
      (width>=24 && disp.length<=8 && key!=='same'?disp:'')+'</button>';
  }).join('');
  $('legend').innerHTML=[...keys].map(k=>'<span style="--color:'+colors[k]+'">'+names[k]+'</span>').join('');
  [...$('track').children].forEach((el,i)=>el.onclick=()=>{selected=i; focusPanel();});
  focusPanel();
}
function journey(path,after,interval) {
  const cls=!after?'':interval.failed?'negative':(['faster','gained'].includes(interval.change)?'positive':'');
  return '<section class="journey '+cls+'"><div class="heading"><span>'+ (after?t('改正後','After'):t('改正前','Before'))+
    '</span><strong class="'+(cls==='negative'?'red':cls?'green':'')+'">'+(path?short(path.arrival)+t(' 着',' arrival'):t('到達不可','No journey'))+
    '</strong></div>'+(path?path.legs.map((leg,i)=>{
      const stop=(tm,name,pos)=>'<div class="stop"><time>'+short(tm)+'</time><div class="pin '+pos+'"></div><b>'+esc(name)+'</b></div>';
      const timeWidth=(short(leg.arrival).length>5||short(leg.departure).length>5)?'69px':'44px';
      return '<div class="leg" style="--clock:'+timeWidth+';--rail:' +['#008874','#4169bd','#7846ab','#b47309','#547184'][i]+'">'+
        stop(leg.departure,leg.fromName,'top')+'<div class="stop"><time style="visibility:hidden">'+(short(leg.arrival).length>5||short(leg.departure).length>5?'00:00:00':'00:00')+'</time><div class="rail"></div><div class="lineInfo">'+esc(leg.label)+'<span>'+esc(leg.trip)+'</span></div></div>'+
        stop(leg.arrival,leg.toName,'bottom')+'</div>'+(leg.waitSec!==null?'<div class="transfer">'+icon('clock')+t('乗換 ','Transfer ')+duration(leg.waitSec)+'</div>':'');
    }).join(''):'<p class="empty">'+t('指定した乗換条件で、この運行日内に目的地に着く便がありません。','No journey meets these rules on this service day.')+'</p>')+'</section>';
}
function focusPanel() {
  const r=getResult(), x=r.intervals[selected], s=r.sensitivity;
  [...$('track').children].forEach((el,i)=>el.setAttribute('aria-pressed',String(i===selected)));
  const head=t('この時間帯に駅に着いた場合','Ready at the origin during this interval');
  const deadline=x.missedDeadline?t('到着目標 '+short(r.check.arriveBy)+' を超過','Newly misses '+short(r.check.arriveBy)):'';
  let note='';
  if (s && selected===s.interval) {
    const legs=s.alternative.legs;
    const i=legs.findIndex(l=>l.waitSec===s.waitSec);
    const next=legs[i+1], at=esc(s.at);
    note='<div class="why">'+icon('alert')+'<div><b>'+t(at+'での乗り換えに'+duration(s.shortSec)+'不足',
      'Connection at '+at+' is '+duration(s.shortSec)+' short')+'</b><p>'+
      t('改正後の別経路は'+short(legs[i].arrival)+'着 → '+short(next.departure)+'発。乗換時間は'+duration(s.waitSec)+'で、設定した'+duration(r.check.minTransferSec)+'に届きません。',
        'A revised option arrives at '+short(legs[i].arrival)+' and departs at '+short(next.departure)+'. This leaves '+duration(s.waitSec)+' of the required '+duration(r.check.minTransferSec)+'.')+
      '</p><details><summary>'+t('条件を緩めた参考経路','Hypothetical itinerary')+'</summary><p>'+
      t('この区間の最初の1秒について、設定した乗換時間だけを0秒にした仮定です。実際の乗り換えは推奨しません。',
        'At the first second of this interval, only the user buffer is set to zero. This is not a travel recommendation.')+'</p>'+
      legs.map(l=>esc(l.fromName)+' '+short(l.departure)+' → '+esc(l.toName)+' '+short(l.arrival)+' ('+esc(l.trip)+')').join('<br>')+'</details></div></div>';
  }
  if (r.status==='NO_BASELINE') note='<div class="why">'+t('改正前に到達可能な便が一つもないため、合否を判定できません。','No reachable baseline across this window. This is not a pass.')+'</div>';
  $('focus').innerHTML='<div class="intervalTitle"><b>'+x.start+' – '+endpoint(x)+'</b><div class="controls"><button id="prev" aria-label="'+t('前の時間帯','Previous interval')+'" '+(!selected?'disabled':'')+'>'+icon('left')+'</button><span>'+(selected+1)+' / '+r.intervals.length+'</span><button id="next" aria-label="'+t('次の時間帯','Next interval')+'" '+(selected===r.intervals.length-1?'disabled':'')+'>'+icon('right')+'</button></div></div>'+
    '<p class="caption">'+head+(deadline?' · <strong class="red">'+deadline+'</strong>':'')+'</p><div class="journeys">'+journey(x.before,false,x)+journey(x.after,true,x)+'</div>'+note;
  for (const [key,d] of [['prev',-1],['next',1]]) $(key).onclick=()=>{
    selected+=d;focusPanel();$(key).focus({preventScroll:true});
  };
}
$('load').onclick=()=>{
  const file=(key,name,accept,required=true)=>'<label>'+name+'<input type="file" id="'+key+'" accept="'+accept+'" '+(required?'required':'')+'></label>';
  modal(t('GTFS を読み込む','Load GTFS feeds'),'<form id="uploadForm"><p>'+t('時刻表は端末内だけで処理します。現在の検査を置き換えます。','Files stay on this device. This replaces the current review.')+'</p><div class="stack">'+
    file('oldZip',t('改正前の ZIP','Before ZIP'),'.zip')+file('newZip',t('改正後の ZIP','After ZIP'),'.zip')+
    file('cfg',t('検査設定 JSON（任意）','Checks JSON (optional)'),'.json',false)+
    '<p class="helper">'+t('ZIP 1つあたり、圧縮時と対象テーブル展開時それぞれ最大64 MiB。設定を省略すると、次の画面で駅と運行日を選べます。','64 MiB per ZIP and per set of expanded tables. Without JSON, choose dates and stops next.')+'</p></div>'+
    '<div class="actions"><button type="submit" class="primary">'+t('読み込む','Load feeds')+'</button></div></form>');
  $('uploadForm').onsubmit=async ev=>{
    ev.preventDefault();
    const rules=$('cfg').files[0], files=[$('oldZip').files[0],$('newZip').files[0]];
    $('modal').close();
    try {
      if (rules && rules.size>1048576) throw Error('Checks file > 1 MiB');
      pending=rules?JSON.parse((await rules.text()).replace(/^\uFEFF/,'')):false;
      send({action:'load',files});
    } catch(e) {showError(e);}
  };
};
function editCheck(adding) {
  const checks=state?.config.checks||[];
  let n=checks.length+1;
  while (checks.some(c=>c.id==='check-'+n)) n++;
  const c=adding?{id:'check-'+n,start:'07:00:00',end:'09:00:00',minTransferSec:120,maxTransfers:2,toleranceSec:300}:getResult().check;
  const input=(key,title,val,type='text',attrs='required')=>'<label>'+title+'<input id="v'+key+'" value="'+esc(val)+'" type="'+type+'" '+attrs+'></label>';
  const stop=(key,title,side)=>{
    const options=sources.choices[side].map(([id,name])=>'<option value="'+esc(id)+'">'+esc(name)+' · '+esc(id)+'</option>').join('');
    return '<label>'+title+'<input list="options'+key+'" id="v'+key+'" autocomplete="off" value="'+esc(c[key])+'" '+
      (side?'placeholder="'+t('変更なし','Same ID')+'"':'required')+'><datalist id="options'+key+'">'+options+'</datalist></label>';
  };
  const date=(k,name)=>input(k,name,state?.config[k]||'','date');
  const integer=(k,name,max)=>input(k,name,c[k],'number','min="0" max="'+max+'" step="1" required');
  modal(adding?t('検査区間を追加','New journey check'):t('判定条件を編集','Edit rules'),
    '<form id="checkForm"><div class="grid">'+date('beforeDate',t('改正前の運行日','Before service date'))+
    date('afterDate',t('改正後の運行日','After service date'))+'<p class="wide helper">'+t('運行日は全区間共通です。駅名で検索し、候補から駅IDを選んでください。','Dates apply to all checks. Search by name and choose a stop ID.')+'</p>'+
    input('id',t('検査名（英数字・._-）','Check ID'),c.id,'text','required maxlength="60" pattern="[a-zA-Z0-9._\\-]+"')+
    integer('maxTransfers',t('乗換上限（回）','Max transfers'),4)+
    stop('from',t('出発地 ID','Origin ID'),0)+stop('to',t('到着地 ID','Destination ID'),0)+
    '<details class="wide" '+(c.afterFrom||c.afterTo?'open':'')+'><summary>'+t('改正後の駅IDが異なる場合','Stop IDs changed')+'</summary><div class="grid">'+
    stop('afterFrom',t('改正後の出発地 ID','New origin ID'),1)+stop('afterTo',t('改正後の到着地 ID','New destination ID'),1)+'</div></details>'+
    input('start',t('開始時刻','Start time'),c.start)+input('end',t('終了時刻（含まない）','End (exclusive)'),c.end)+
    integer('minTransferSec',t('乗換時間（秒）','Min. transfer (sec)'),86400)+integer('toleranceSec',t('許容する遅れ（秒）','Tolerance (sec)'),359999)+
    input('arriveBy',t('到着目標（任意）','Arrive by (optional)'),c.arriveBy,'text','placeholder="08:30:00"')+
    '<p class="helper">'+t('時刻は秒まで入力。深夜1時は 25:00:00 と指定できます。','Include seconds. Use 25:00:00 after midnight.')+'</p></div>'+
    '<div class="actions">'+(!adding&&checks.length>1?'<button type="button" id="remove" class="red">'+t('この検査を削除','Remove check')+'</button>':'')+
    '<button class="primary" type="submit">'+t('比較する','Compare')+'</button></div></form>');
  const val=k=>$('v'+k).value.trim();
  if ($('remove')) $('remove').onclick=()=>{
    const config=structuredClone(state.config);
    config.checks.splice(active,1); $('modal').close(); send({action:'review',config});
  };
  $('checkForm').onsubmit=ev=>{
    ev.preventDefault();
    const config={beforeDate:val('beforeDate'),afterDate:val('afterDate'),checks:[...checks]};
    const item={};
    for (const k of ['id','from','to','afterFrom','afterTo','start','end','arriveBy']) if (val(k)) item[k]=val(k);
    for (const k of ['minTransferSec','toleranceSec','maxTransfers']) item[k]=Number(val(k));
    config.checks[adding?checks.length:active]=item;
    $('modal').close();
    send({action:'review',config});
    if (adding) worker.addEventListener('message',event=>{
      if (event.data.type==='report') {
        active=config.checks.length-1; selected=getResult().worst; render();
        $('list').children[active].scrollIntoView({block:'nearest',inline:'nearest'});
      }
    },{once:true});
  };
}
$('edit').onclick=()=>editCheck(false);
$('add').onclick=()=>editCheck(true);
function download(name,data,type) {
  const url=URL.createObjectURL(new Blob([data],{type}));
  const el=document.createElement('a'); el.href=url;el.download=name;el.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
$('save').onclick=()=>{
  modal(t('結果・設定を保存','Export results and rules'),'<p>'+t('全区間を保存します。JSON の結果には停留所名と便IDが含まれます。','Exports all checks. Result JSON includes stop names and trip IDs.')+'</p><div class="stack">'+
    ['report.json','summary.md','checks.json'].map((file,i)=>'<button id="save'+i+'">'+icon('download')+file+' · '+
    [t('検査結果','Detailed results'),t('比較表','Summary'),t('再検査用の設定','Reusable rules')][i]+'</button>').join('')+'</div>');
  $('save0').onclick=()=>download('report.json',JSON.stringify(state.report,null,2)+'\n','application/json');
  $('save1').onclick=()=>download('summary.md',state.markdown,'text/markdown');
  $('save2').onclick=()=>download('checks.json',JSON.stringify(state.config,null,2)+'\n','application/json');
};
$('guide').onclick=()=>modal(t('使い方と判定範囲','Guide and limits'),
  '<div class="stack"><p>'+t('① デモでは3区間を選べます。時間帯の棒を選ぶと、改正前後の経路を確認できます。','① Pick a demo check and select a bar segment to inspect the two journeys.')+'</p><p>'+
  t('② 新旧の GTFS Schedule ZIP を読み込み、実際の運行日、出発地、到着地を指定します。駅IDの変更にも対応します。','② Load two GTFS Schedule ZIPs and set service dates, origin and destination. New stop IDs can be mapped.')+'</p><p>'+
  t('③ 乗れる状態で出発地に着いた時刻から、最も早く着く経路を1秒単位で比較します。同秒の発車には乗れるものとします。設定の終了時刻は含まず、画面の区間表示は両端を含みます。','③ Compares earliest arrivals for every integer second ready at the origin. Same-second boarding is allowed. Settings exclude the end. Displayed intervals include both endpoints.')+'</p><p>'+
  t('④ 以前は着けたのに到達できない、許容秒数を超えて遅れる、以前は守れた到着目標を外すと要確認です。改正前が全時間帯で到達不可なら比較不能です。','④ Flags lost journeys, delays above tolerance and newly missed deadlines. An empty baseline is inconclusive.')+'</p><p>'+
  t('⑤ 比較結果と設定は保存できます。元のファイルは送信も保存もされません。ページを閉じると作業内容は消えます。','⑤ Export the report and rules before closing. Files are processed in memory and are not uploaded or retained.')+'</p></div><hr><h3>'+
  t('検査の前提','Scope')+'</h3><p>'+
  t('同じ停留所ID、または transfers.txt に明記された乗り換えだけを使います。別ホームを自動では結びません。駅IDを端点にすると全子ホームが対象です。徒歩経路、遅延、前後の運行日は含みません。乗換時間は設定値とデータ指定の最小時間の大きい方です。','Only same-stop and explicit transfers are used. Platforms are grouped only at journey endpoints. No street walking, delays or adjacent service days. The greater of the requested buffer and the feed minimum applies.')+'</p><p>'+
  t('時刻未設定の便、時刻が不定の頻度運行、乗り通し規則などはエラーになります。デモの駅・便・座標は架空です。','Missing times, non-exact frequencies and linked-trip rules are rejected. Demo stops, coordinates and trips are fictional.')+'</p>');
localize();
try {startWorker();demoMode();} catch(e) {showError(e);}
