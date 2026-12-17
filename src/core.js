/* Ludo Royale: game rules + matchmaking. No Node/Workers APIs, so it runs anywhere.
   A "client" is { send(obj), close?(), ip } — the transport layer supplies it. */
const ST=[0,13,26,39],SAFE=new Set([0,8,13,21,26,34,39,47]);
const absOf=(q,s)=>(ST[q]+s)%52;
const rint=(lo,hi)=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return lo+Math.floor(a[0]/4294967296*(hi-lo))};

export class Match{
  constructor(seats,conns,speed=1){
    this.seats=seats;this.conns=conns;this.sp=speed;this.T=[0,1,2,3].map(()=>[-1,-1,-1,-1]);
    this.turn=seats.findIndex(Boolean);this.miss=[0,0,0,0];this.afk=[0,0,0,0];
    this.sixes=0;this.bonus=false;this.on=true;this.pend=null;
  }
  wait(ms){return new Promise(r=>setTimeout(r,ms*this.sp))}
  send(o){this.conns.forEach(c=>{if(c)c.send(o)})}
  legal(p,d){const out=[];let base=false;this.T[p].forEach((s,i)=>{if(s<0){if(d===6&&!base){base=true;out.push(i)}}else if(s+d<=56)out.push(i)});return out}
  hits(p,a){return this.T.some((ts,q)=>q!==p&&this.seats[q]&&ts.some(s=>s>=0&&s<=50&&absOf(q,s)===a))}
  threat(p,a){return this.T.some((ts,q)=>q!==p&&this.seats[q]&&ts.some(s=>{if(s<0||s>50)return false;const g=(a-absOf(q,s)+52)%52;return g>=1&&g<=6}))}
  ai(p,m,d){
    let b=m[0],bs=-1e9;
    for(const i of m){
      const s=this.T[p][i],n=s<0?0:s+d;let sc=n+Math.random()*2;
      if(s<0)sc+=40;
      if(n===56)sc+=100;else if(n>50)sc+=20;
      if(n<=50){const a=absOf(p,n);if(SAFE.has(a))sc+=18;else if(this.hits(p,a))sc+=90;else if(this.threat(p,a))sc-=25}
      if(s>=0&&s<=50&&this.threat(p,absOf(p,s)))sc+=25;
      if(sc>bs){bs=sc;b=i}
    }
    return b;
  }
  rollFor(p){
    const allBase=this.T[p].every(s=>s<0);let d=rint(1,7);
    if(allBase&&(this.miss[p]>=3||rint(0,5)===0))d=6;
    this.miss[p]=allBase&&d!==6?this.miss[p]+1:0;return d;
  }
  move(p,i,d){
    const t=this.T[p];t[i]=t[i]<0?0:t[i]+d;const caps=[];
    if(t[i]<=50){const a=absOf(p,t[i]);if(!SAFE.has(a))this.T.forEach((ts,q)=>{if(q!==p&&this.seats[q])ts.forEach((s,j)=>{if(s>=0&&s<=50&&absOf(q,s)===a){ts[j]=-1;caps.push([q,j])}})})}
    return caps;
  }
  ask(p,type,ms){
    return new Promise(res=>{
      const to=setTimeout(()=>{this.pend=null;res(null)},ms*this.sp);
      this.pend={p,type,done:v=>{clearTimeout(to);this.pend=null;res(v)}};
    });
  }
  onMsg(p,m){
    const k=this.pend;if(!k||k.p!==p||k.type!==m.t)return;
    if(m.t==='move'){if(Number.isInteger(m.i))k.done(m.i)}else k.done(true);
  }
  touch(p,ok){if(ok)this.afk[p]=0;else if(++this.afk[p]>=2)this.toBot(p)}
  toBot(p){
    if(this.seats[p]!=='h')return;
    this.seats[p]='c';this.conns[p]=null;this.send({t:'bot',p});
    if(!this.seats.includes('h'))this.stop();
  }
  drop(p){this.toBot(p)}
  stop(){
    this.on=false;if(this.pend)this.pend.done(null);
    const cs=this.conns.slice();this.conns=[null,null,null,null];
    setTimeout(()=>cs.forEach(c=>{try{c&&c.close&&c.close()}catch(e){}}),2000);
  }
  adv(bonus){
    if(bonus){this.bonus=true;return}
    this.bonus=false;this.sixes=0;let p=this.turn;do{p=(p+1)%4}while(!this.seats[p]);this.turn=p;
  }
  finish(w){
    const sc=q=>this.T[q].filter(s=>s===56).length*1000+this.T[q].reduce((a,s)=>a+Math.max(s,0),0);
    const fin=[0,1,2,3].filter(q=>this.seats[q]&&q!==w).sort((a,b)=>sc(b)-sc(a));fin.unshift(w);
    this.send({t:'over',fin});this.stop();
  }
  async run(){
    this.conns.forEach((c,p)=>{if(c)c.send({t:'start',me:p,seats:this.seats})});
    await this.wait(1200);
    while(this.on){
      const p=this.turn,hum=()=>this.seats[p]==='h';
      this.send({t:'turn',p,bonus:this.bonus});
      if(hum()){const r=await this.ask(p,'roll',15000);if(!this.on)return;this.touch(p,r)}else await this.wait(900);
      if(!this.on)return;
      const d=this.rollFor(p);this.sixes=d===6?this.sixes+1:0;
      if(this.sixes>=3){this.send({t:'rolled',p,d,mv:[],x:1});await this.wait(1700);this.adv(false);continue}
      const mv=this.legal(p,d);
      this.send({t:'rolled',p,d,mv});await this.wait(1000);
      if(!mv.length){await this.wait(600);this.adv(false);continue}
      let i;
      if(mv.length===1)i=mv[0];
      else if(!hum())i=this.ai(p,mv,d);
      else{const r=await this.ask(p,'move',20000);if(!this.on)return;this.touch(p,r!==null);i=mv.includes(r)?r:this.ai(p,mv,d)}
      const from=this.T[p][i],caps=this.move(p,i,d);
      this.send({t:'moved',p,i,d,caps});
      await this.wait((from<0?1:d)*150+450+(caps.length?700:0));
      if(this.T[p].every(s=>s===56)){this.finish(p);return}
      this.adv(d===6||caps.length>0||this.T[p][i]===56);
    }
  }
}

export class Matchmaker{
  /* cfg: { fillMs (0 = never fill with CPUs), sameIp (allow same-IP pairing), speed } */
  constructor(cfg){this.cfg=cfg;this.Q={2:[],4:[]}}
  join(c,n){c.n=n;c.at=Date.now();c.m=null;this.Q[n].push(c);this.tick()}
  leave(c){
    if(c.m)c.m.drop(c.seat);
    else if(c.n){const k=this.Q[c.n].indexOf(c);if(k>=0)this.Q[c.n].splice(k,1)}
  }
  take(n,fill){
    const pick=[],ips=new Set();
    for(const c of this.Q[n])if(this.cfg.sameIp||!c.ip||!ips.has(c.ip)){pick.push(c);ips.add(c.ip);if(pick.length===n)break}
    return pick.length===n||(fill&&pick.length)?pick:null;
  }
  launch(n,pick){
    const slots=n===2?[0,2]:[0,1,2,3],seats=['','','',''],conns=[null,null,null,null];
    slots.forEach(s=>seats[s]='c');
    for(let i=slots.length-1;i>0;i--){const j=rint(0,i+1);[slots[i],slots[j]]=[slots[j],slots[i]]}
    const m=new Match(seats,conns,this.cfg.speed||1);
    pick.forEach((c,k)=>{this.Q[n].splice(this.Q[n].indexOf(c),1);const s=slots[k];seats[s]='h';conns[s]=c;c.m=m;c.seat=s});
    m.turn=seats.findIndex(Boolean);
    m.run().catch(e=>{console.error(e);m.stop()});
    return m;
  }
  tick(){
    for(const n of [2,4]){
      const q=this.Q[n];if(!q.length)continue;
      let pick=this.take(n,false);
      if(!pick&&this.cfg.fillMs>0&&Date.now()-q[0].at>=this.cfg.fillMs)pick=this.take(n,true);
      if(pick)this.launch(n,pick);
      else q.forEach(c=>c.send({t:'q',have:q.length,need:n}));
    }
  }
}
