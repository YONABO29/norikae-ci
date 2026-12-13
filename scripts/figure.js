// Render the published diagram from the same demo report used by the tests.
import {writeFileSync} from 'node:fs';
import {compare} from '../src/index.js';
import {a,b,config} from '../test/helpers.js';
const r=compare(a,b,config).results[0], x=r.intervals[r.worst];
const [first,old]=x.before.legs, next=x.after.legs[1], missed=r.sensitivity.alternative.legs[1];
const hm=s=>s.slice(0,5), mins=s=>s/60;
const midnight=s=>s.split(':').reduce((a,n)=>a*60+Number(n),0);
const pos=s=>350+(midnight(s)-midnight('07:56:00'))/60*13;
const line=(x1,x2,y,color,extra='')=>'<path d="M'+x1+' '+y+'H'+x2+'" stroke="'+color+'" stroke-width="9" stroke-linecap="round" '+extra+'/>';
const dot=(x,y,c)=>'<circle cx="'+x+'" cy="'+y+'" r="9" fill="white" stroke="'+c+'" stroke-width="5"/>';
const txt=(x,y,str,sz=22,c='#102f40',weight=600,anchor='start')=>'<text x="'+x+'" y="'+y+'" font-size="'+sz+'" fill="'+c+'" font-weight="'+weight+'" text-anchor="'+anchor+'">'+str+'</text>';
for (const ja of [false,true]) {
  const tr=(jp,en)=>ja?jp:en;
  const green='#007c69', blue='#335cc2', red='#b83729', sub='#506577';
  const draw=(y,leg,late)=>{
    const color=late?red:green, at=pos(leg.departure), end=pos(leg.arrival);
    return [
      txt(45,y-3,late?tr('改正後','After'):tr('改正前','Before'),24,color,750),
      txt(45,y+28,hm(first.departure)+tr(' 発',' dep.'),18,sub),
      line(159,350,y,blue),dot(159,y,blue),line(350,at,y,'#b6c7ce','stroke-dasharray="1 13"'),
      line(at,end,y,color),dot(350,y,blue),dot(at,y,color),dot(end,y,color),
      txt(341,y+40,hm(first.arrival),20,sub,600,'end'),
      txt(at+8,y+40,hm(leg.departure),20,color),
      txt(end+18,y+8,hm(leg.arrival)+tr(' 着',' arr.'),24,color,750),
      txt((at+end)/2,y-22,tr('青葉支線','Branch'),18,color,600,'middle'),
      late?'<path d="M357 '+(y-43)+'l14 14m0 -14l-14 14" stroke="'+red+'" stroke-width="4" stroke-linecap="round"/>'
        +txt(385,y-30,hm(missed.departure)+tr(' 発に間に合わず',' missed'),19,red):'',
      txt(251,y-23,tr('みどり本線','Main line'),18,blue,600,'middle')
    ].join('\n');
  };
  const body=[
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 510" width="1200" height="510" font-family="DejaVu Sans,Noto Sans CJK JP,sans-serif">',
    '<rect width="1200" height="510" rx="23" fill="#f5f8fa"/>',
    '<path d="M23 0H1177Q1200 0 1200 23V132H0V23Q0 0 23 0" fill="#102f40"/>',
    txt(44,40,'NORIKAE CI     /     '+tr('みどり鉄道   ·   架空のダイヤ','MIDORI RAILWAY    ·    SYNTHETIC EXAMPLE'),17,'#70eacb',700),
    txt(44,95,tr('発車が1分早まると、到着は30分遅くなる','One minute earlier, thirty minutes later'),35,'#ffffff',700),
    txt(1155,87,'+'+mins(x.delaySec)+tr(' 分',' min'),40,'#ffbd9d',750,'end'),
    txt(44,176,tr('ゆのぎばる   →   柿川で乗換   →   青葉','Yunogibaru   →   transfer at Kakikawa   →   Aoba'),22),
    txt(1153,176,tr('乗換に必要な時間   2分','Required transfer   2 min'),20,sub,600,'end'),
    draw(250,old,false),draw(375,next,true),
    '<rect x="36" y="446" width="1128" height="45" rx="9" fill="#e0f3ed"/>',
    txt(58,476,tr('出発駅で乗車できる時刻が 07:24:01 〜 07:36:00 の場合に影響（12分間）','Affected ready times     07:24:01 – 07:36:00 inclusive     ·     12 minutes'),20,'#006753',650),
    '</svg>'].join('\n');
  writeFileSync(new URL('../docs/school'+(ja?'-ja':'')+'.svg',import.meta.url),body+'\n');
}
