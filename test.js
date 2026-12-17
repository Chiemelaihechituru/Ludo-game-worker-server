import {Match,Matchmaker} from './src/core.js';
const mk=(ip,log)=>({ip,log:log||[],send(o){this.log.push(o);this.on&&this.on(o)},close(){}});
const bot=(m,p,c)=>{c.on=x=>{
  if(x.t==='turn'&&x.p===p)setImmediate(()=>m.onMsg(p,{t:'roll'}));
  if(x.t==='rolled'&&x.p===p&&x.mv.length>1)setImmediate(()=>m.onMsg(p,{t:'move',i:x.mv[x.mv.length-1]}))}};
const play=async(seats,humans,silent=[])=>{
  const conns=[null,null,null,null],ev=[];let m;
  seats.forEach((s,p)=>{if(s==='h'){const c=mk('x');if(p===humans[0])c.on=null;conns[p]=c;
    if(!silent.includes(p))bot(null,p,c)}});
  m=new Match(seats.slice(),conns,0.001);
  seats.forEach((s,p)=>{if(s==='h'){const c=conns[p],prev=c.on;c.on=x=>{if(p===humans[0])ev.push(x);prev&&(()=>{
    if(x.t==='turn'&&x.p===p)setImmediate(()=>m.onMsg(p,{t:'roll'}));
    if(x.t==='rolled'&&x.p===p&&x.mv.length>1)setImmediate(()=>m.onMsg(p,{t:'move',i:x.mv[x.mv.length-1]}))})()}}});
  if(!humans.length)m.send=o=>ev.push(o);
  await Promise.race([m.run(),new Promise((_,j)=>setTimeout(()=>j(new Error('timeout')),20000))]);
  return {ev,m};
};
const must=(c,msg)=>{if(!c)throw new Error(msg)};
(async()=>{
  let n=0;
  for(let i=0;i<30;i++)for(const s of [['c','c','c','c'],['c','','c','']]){
    const {ev,m}=await play(s,[]);const o=ev.find(e=>e.t==='over');
    must(o&&o.fin.length===s.filter(Boolean).length,'no over');must(m.T[o.fin[0]].every(x=>x===56),'winner not home');n++}
  for(let i=0;i<15;i++){
    let r=await play(['h','c','c','c'],[0]);must(r.ev.find(e=>e.t==='over'),'human4 no over');
    r=await play(['h','','h',''],[0,2]);must(r.ev.find(e=>e.t==='over'),'human2 no over');n+=2}
  // AFK: seat 2 never answers -> becomes CPU, match still finishes
  {const r=await play(['h','','h',''],[0,2],[2]);
   must(r.ev.some(e=>e.t==='bot'&&e.p===2),'afk not replaced');must(r.ev.find(e=>e.t==='over'),'afk no over')}
  // Matchmaking: 4 distinct IPs match; same-IP pair is never matched together
  {const mm=new Matchmaker({fillMs:0,sameIp:false,speed:0.001});
   const cs=['a','b','c','d'].map(ip=>mk(ip));cs.forEach(c=>mm.join(c,4));
   must(cs.every(c=>c.m&&c.m===cs[0].m),'4p not matched');
   const seats=new Set(cs.map(c=>c.seat));must(seats.size===4,'seats not unique');
   cs[0].m.stop();
   const x=mk('same'),y=mk('same');mm.join(x,2);mm.join(y,2);must(!x.m&&!y.m,'same-IP matched');
   const z=mk('other');mm.join(z,2);must(x.m&&z.m&&x.m===z.m&&!y.m,'distinct-IP pair failed');
   [x,y,z].forEach(c=>c.m&&c.m.stop())}
  // Fill: a lone player gets CPUs after fillMs
  {const mm=new Matchmaker({fillMs:30,sameIp:false,speed:0.001});const a=mk('q');mm.join(a,4);
   must(!a.m,'matched too early');await new Promise(r=>setTimeout(r,60));mm.tick();
   must(a.m&&a.m.seats.filter(s=>s==='c').length===3,'fill failed');a.m.stop()}
  // No fill when fillMs=0
  {const mm=new Matchmaker({fillMs:0,sameIp:false,speed:0.001});const a=mk('q');mm.join(a,2);
   await new Promise(r=>setTimeout(r,60));mm.tick();must(!a.m,'filled despite 0')}
  console.log('ALL OK, matches simulated:',n+31);process.exit(0);
})().catch(e=>{console.error('FAIL',e.message);process.exit(1)});
