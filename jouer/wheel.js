/* Volants et manettes USB : détection, calibration guidée, lecture */
(function(g){
function load(k){try{return JSON.parse(localStorage.getItem(k)||'null');}catch(e){return null;}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}
function pads(){try{return navigator.getGamepads?navigator.getGamepads():[];}catch(e){return [];}}
const BTN={0:'horn',1:'doors',2:'lights',3:'engine',4:'gearDown',5:'gearUp',6:'cam'};
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}
let box=null;
function say(t,sub){if(!box){box=document.createElement('div');box.style.cssText='position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;background:rgba(10,14,18,.94);color:#fff;font:700 22px Overpass,Arial,sans-serif;padding:26px 36px;border-radius:14px;border:3px solid #f2c418;text-align:center;max-width:70%;pointer-events:none';document.body.appendChild(box);}
  if(t===null){box.remove();box=null;return;}box.innerHTML=t+(sub?'<div style="font:600 15px Arial;opacity:.75;margin-top:10px">'+sub+'</div>':'');}
function Wheel(slot){this.slot=slot;this.cfg=load('ligne7.wheel.'+slot);this.idx=-1;this.prev={};this.busy=false;this.name=slot===1?'Joueur 1':'Joueur 2';
  try{const i=sessionStorage.getItem('ligne7.wheelidx.'+slot);if(i!==null)this.idx=+i;}catch(e){}}
Wheel.pads=function(){return Array.from(pads()).filter(p=>p&&p.connected);};
Wheel.prototype.pad=function(){const p=pads()[this.idx];return p&&p.connected?p:null;};
Wheel.prototype.step=function(){const o={s:0,up:false,down:false,ev:[],ok:false};if(this.busy||!this.cfg)return o;const p=this.pad();if(!p)return o;o.ok=true;const c=this.cfg;
  const ax=a=>p.axes[a]===undefined?0:p.axes[a];
  if(c.steer){const s=c.steer,d=Math.sign(s.r-s.c)||1,x=(ax(s.ax)-s.c)*d;let v=x>=0?x/(Math.abs(s.r-s.c)||1):x/(Math.abs(s.l-s.c)||1);v=Math.max(-1,Math.min(1,v));if(Math.abs(v)<0.03)v=0;o.s=-v;}
  const pedal=d=>{if(!d)return 0;if(d.btn!==undefined){const b=p.buttons[d.btn];return b?b.value:0;}const v=(ax(d.ax)-d.r)/((d.p-d.r)||1);return Math.max(0,Math.min(1,v));};
  o.up=pedal(c.thr)>0.12;o.down=pedal(c.brk)>0.12;
  const used=[c.thr&&c.thr.btn,c.brk&&c.brk.btn];
  for(const k in BTN){const b=p.buttons[+k];const on=!!(b&&b.pressed)&&!used.includes(+k);if(on&&!this.prev[k])o.ev.push(BTN[k]);this.prev[k]=on;}
  return o;};
/* attend que f() renvoie une valeur vraie (Échap = annule) */
Wheel.wait=function(f,cancel){return new Promise(res=>{const t=setInterval(()=>{if(cancel.v){clearInterval(t);res(null);return;}let r=null;try{r=f();}catch(e){}if(r){clearInterval(t);res(r);}},40);});};
Wheel.prototype.calib=async function(force,exclude){
  if(this.busy)return false;this.busy=true;const cancel={v:false},esc=e=>{if(e.code==='Escape')cancel.v=true;};addEventListener('keydown',esc,true);
  const fin=async(ok,msg)=>{removeEventListener('keydown',esc,true);if(msg){say(msg);await sleep(1200);}say(null);this.busy=false;return ok;};
  try{
  const snap=()=>Array.from(pads()).map(p=>p&&p.connected?{a:Array.from(p.axes),b:Array.from(p.buttons).map(x=>x.value)}:null);
  say('<b>'+this.name+'</b> : appuie sur un bouton de ton volant','Échap = jouer au clavier');
  let base=snap();
  const idx=await Wheel.wait(()=>{const ps=pads();for(let i=0;i<ps.length;i++){const p=ps[i];if(!p||!p.connected||(exclude&&exclude.includes(i)))continue;if(Array.from(p.buttons).some(b=>b.pressed))return i+1;}return 0;},cancel);
  if(!idx)return fin(false);this.idx=idx-1;try{sessionStorage.setItem('ligne7.wheelidx.'+this.slot,String(this.idx));}catch(e){}
  const P=()=>pads()[this.idx];const id=P().id;
  if(!force&&this.cfg&&this.cfg.id===id&&this.cfg.steer&&this.cfg.thr&&this.cfg.brk)return fin(true,'Volant reconnu ✔');
  const cfg={id};
  await sleep(500);
  /* volant */
  say('<b>'+this.name+'</b> : tourne le volant <b>à fond à droite</b>','puis garde-le');
  base=Array.from(P().axes);
  const ax=await Wheel.wait(()=>{const a=P().axes;let b=-1,m=0.45;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-base[i]);if(d>m){m=d;b=i;}}return b>=0?b+1:0;},cancel);
  if(!ax)return fin(false);const A=ax-1,c=base[A];let r=P().axes[A];
  await sleep(900);r=P().axes[A];
  say('<b>'+this.name+'</b> : remets le volant <b>droit</b>');
  await Wheel.wait(()=>Math.abs(P().axes[A]-c)<0.12,cancel);await sleep(600);
  say('<b>'+this.name+'</b> : tourne le volant <b>à fond à gauche</b>');
  await Wheel.wait(()=>Math.abs(P().axes[A]-c)>0.45&&Math.sign(P().axes[A]-c)!==Math.sign(r-c),cancel);await sleep(900);
  const l=P().axes[A];
  cfg.steer={ax:A,c,r,l};
  say('<b>'+this.name+'</b> : remets le volant <b>droit</b>');
  await Wheel.wait(()=>Math.abs(P().axes[A]-c)<0.12,cancel);await sleep(500);
  /* pédales */
  const pedal=async(txt,excl)=>{say('<b>'+this.name+'</b> : '+txt,'appuie à fond puis relâche');
    const b0=Array.from(P().axes);
    const hit=await Wheel.wait(()=>{const p=P(),a=p.axes;for(let i=0;i<a.length;i++){if(excl.includes(i))continue;if(Math.abs(a[i]-b0[i])>0.4)return {ax:i};}for(let i=0;i<p.buttons.length;i++){if(p.buttons[i].value>0.5&&!(cfg.usedBtn||[]).includes(i))return {btn:i};}return null;},cancel);
    if(!hit)return null;
    if(hit.btn!==undefined){cfg.usedBtn=(cfg.usedBtn||[]).concat(hit.btn);await Wheel.wait(()=>P().buttons[hit.btn].value<0.2,cancel);return {btn:hit.btn};}
    const a=hit.ax;let pk=P().axes[a];const t0=Date.now();
    while(Date.now()-t0<1500){const v=P().axes[a];if(Math.abs(v-b0[a])>Math.abs(pk-b0[a]))pk=v;await sleep(40);}
    say('<b>'+this.name+'</b> : relâche la pédale');
    await Wheel.wait(()=>Math.abs(P().axes[a]-pk)>0.5*Math.abs(pk-b0[a]),cancel);await sleep(500);
    return {ax:a,r:P().axes[a],p:pk};};
  const th=await pedal('appuie sur l\'<b>accélérateur</b>',[A]);if(!th)return fin(false);
  const used=[A];if(th.ax!==undefined)used.push(th.ax);
  const br=await pedal('appuie sur le <b>frein</b>',used);if(!br)return fin(false);
  cfg.thr=th;cfg.brk=br;this.cfg=cfg;save('ligne7.wheel.'+this.slot,cfg);
  return fin(true,'Volant prêt ✔');
  }catch(e){return fin(false);}
};
g.Wheel=Wheel;
})(window);
