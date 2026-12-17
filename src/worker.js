import {DurableObject} from 'cloudflare:workers';
import {Matchmaker} from './core.js';

export default {
  async fetch(req, env) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Ludo Royale server is running.');
    const stub = env.LOBBY.get(env.LOBBY.idFromName('main'));
    return stub.fetch(req);
  }
};

const MAX_PER_IP = 3;

export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const f = env.BOT_FILL_SECONDS;
    this.mm = new Matchmaker({
      fillMs: (f === undefined || f === '' ? 25 : Number(f)) * 1000,
      sameIp: env.ALLOW_SAME_IP === '1'
    });
    this.socks = 0; this.iv = 0; this.ips = new Map();
  }

  async fetch(req) {
    const ip = req.headers.get('CF-Connecting-IP') || '';
    if (ip && (this.ips.get(ip) || 0) >= MAX_PER_IP) return new Response('Too many connections', {status: 429});
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    this.socks++; this.ips.set(ip, (this.ips.get(ip) || 0) + 1);
    if (!this.iv) this.iv = setInterval(() => this.mm.tick(), 1000);

    const c = {
      ip, n: 0, at: 0, m: null, seat: -1, dead: false,
      send: o => { try { server.send(JSON.stringify(o)); } catch (e) {} },
      close: () => { try { server.close(1000, 'done'); } catch (e) {} }
    };
    server.addEventListener('message', e => {
      if (typeof e.data !== 'string' || e.data.length > 256) return;
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'join') { if (!c.n && (m.n === 2 || m.n === 4)) this.mm.join(c, m.n); }
      else if (c.m) c.m.onMsg(c.seat, m);
    });
    const end = () => {
      if (c.dead) return; c.dead = true;
      this.mm.leave(c); c.close();
      const k = (this.ips.get(ip) || 1) - 1; k ? this.ips.set(ip, k) : this.ips.delete(ip);
      if (--this.socks <= 0 && this.iv) { clearInterval(this.iv); this.iv = 0; }
    };
    server.addEventListener('close', end);
    server.addEventListener('error', end);
    return new Response(null, {status: 101, webSocket: client});
  }
}
