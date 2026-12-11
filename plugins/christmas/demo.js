import { mountChristmas } from './web/christmas.js';

const canvas = document.querySelector('#background'), ctx = canvas.getContext('2d');
const box = (x,y,w,h,color) => { ctx.fillStyle=color; ctx.fillRect(x*1200,y*500,w*1200,h*500); };
box(0,0,1,1,'#293e44'); box(0,.58,1,.42,'#676043');
for(let i=0;i<60;i++) box((Math.sin(i*31.7)*.5+.5),.03+(Math.cos(i*13.4)*.5+.5)*.49,.0018,.003,'#b7bda8');
ctx.fillStyle='#374d4d'; ctx.beginPath(); ctx.moveTo(0,290);
for(let i=0;i<=24;i++) ctx.lineTo(i*50,265+Math.sin(i*2.7)*18); ctx.lineTo(1200,300); ctx.lineTo(0,300); ctx.fill();
box(.66,.44,.25,.35,'#b2a081'); box(.67,.46,.23,.32,'#c6b394');
ctx.fillStyle='#704a31'; ctx.beginPath(); ctx.moveTo(.63*1200,.46*500);ctx.lineTo(.765*1200,.19*500);ctx.lineTo(.94*1200,.46*500);ctx.closePath();ctx.fill();
for(let i=0;i<4;i++) box(.69+i*.045,.405+i*.012,.029,.008,'#97663b');
box(.85,.21,.03,.17,'#847964');box(.845,.205,.04,.018,'#b7a486');
box(.76,.60,.055,.18,'#614a36');box(.70,.54,.038,.06,'#ead297');box(.84,.54,.038,.06,'#ead297');
box(.715,.54,.004,.06,'#65563f');box(.855,.54,.004,.06,'#65563f');
box(.51,.43,.018,.35,'#6e5038');
for(let i=0;i<5;i++){ctx.fillStyle=i%2?'#465e48':'#536b4b';ctx.fillRect((.455+i*.006)*1200,(.33+i*.021)*500,(.13-i*.008)*1200,.12*500);}
for(let i=0;i<55;i++){ const x=(Math.sin(i*17.1)*.5+.5),y=.62+(Math.sin(i*3.1)*.5+.5)*.36; box(x,y,.006,.012,i%3?'#59603c':'#8c8960'); }

const status = document.querySelector('#demo-status'), enabled = document.querySelector('#enabled');
const preview = document.querySelector('#preview'), date = document.querySelector('#date');
let plugin;
const make = () => mountChristmas({
  target:'#garden', namespace:'christmas-plugin-demo', enabled:false, theme:'dark',
  now:()=>preview.checked ? new Date(`${date.value}T12:00:00Z`) : new Date(),
  horizon:.58, groundRows:[.75,.87,.98],
  surfaces:[
    {id:'demo-roof',points:[[.63,.46],[.765,.19],[.94,.46]],depth:.025},
    {id:'demo-chimney',points:[[.845,.205],[.885,.205]],depth:.022},
    {id:'demo-tree',points:[[.455,.46],[.49,.33],[.55,.33],[.585,.46]],depth:.018},
  ],
  occluders:[{x:.63,y:.18,width:.32,height:.61},{x:.45,y:.32,width:.14,height:.47}],
  music:{src:'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Silent%20Night.mp3',
    credit:'Silent Night — Kevin MacLeod (incompetech.com). CC BY 4.0.',
    source:'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100075',license:'https://creativecommons.org/licenses/by/4.0/',volume:.3},
});
plugin=make();
enabled.addEventListener('change',async()=>{
  if(!plugin) plugin=make();
  try { const state=await plugin.setEnabled(enabled.checked); status.textContent=enabled.checked ? state?.packing ? '正在收好这一季；留影保存成功后才收起。' : '已开启。祝福只存在这台设备；音乐默认静音。' : '已关闭，画面与控件已经移除。'; }
  catch { status.textContent='暂时未能开启，请检查接入配置。'; }
});
for(const control of [preview,date])control.addEventListener('change',()=>{if(enabled.checked) plugin?.refresh();});
document.querySelector('#remove').addEventListener('click',async()=>{await plugin?.destroy();plugin=null;enabled.checked=false;status.textContent='插件已卸载。已保存的祝福和留影仍然保留。';});
