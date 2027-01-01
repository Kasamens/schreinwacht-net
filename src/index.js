/* Shrinewatch relay: passes the messages of an online match between two players whose devices cannot connect directly.
   One room per six digit code. Nothing of that is stored or logged.
   /hall runs the rooms in which friends meet, fight in turns and watch (hall.js).
   /stats takes the anonymous match summaries of players who have not switched them off (stats.js), and what players choose to tell us (feedback.js), and shows both to whoever knows the password (dashboard.js).
   /chemlab takes the same two things from another game, Chemlab, and keeps them apart (chemlab.js). */
import { DurableObject } from 'cloudflare:workers';
import { Stats, clean } from './stats.js';
import { cleanNote } from './feedback.js';
import { dashboard } from './dashboard.js';
import { Chemlab, cleanVisit } from './chemlab.js';
export { Stats, Chemlab };
export { Hall } from './hall.js';

const GAME = ['https://shrinewatch.com', 'https://test.shrinewatch.com', 'https://kasamens.github.io']; // pages that may use this relay
const allowed = o => GAME.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o || '');
/* CrazyGames and itch.io show the game under addresses of their own (itch.io: html-classic.itch.zone). It may do everything there that our own website may */
const APPS = ['capacitor://localhost', 'https://localhost']; // the phone app on iPhone and on Android
const fromGame = o => allowed(o) || APPS.includes(o) || /^https:\/\/(([\w-]+\.)*crazygames\.com|[\w-]+\.itch\.zone)$/.test(o || '');
const MAX_PLAYERS = 10, MAX_SIZE = 8000, MAX_PER_SECOND = 90;

export default {
  async fetch(request, env) {
    const url = new URL(request.url), [, kind, code] = url.pathname.match(/^\/(room|hall)\/(\d{6})$/) || [], side = url.searchParams.get('side');
    if (url.pathname === '/') return new Response('The Shrinewatch relay is running.');
    if (url.pathname.startsWith('/chemlab/')) return chemlab(request, env, url);
    if (url.pathname.startsWith('/stats')) return stats(request, env, url);
    if (!code || kind === 'room' && !/^[hg]$/.test(side || '')) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket only', { status: 426 });
    if (!fromGame(request.headers.get('Origin'))) return new Response('Not allowed', { status: 403 });
    if (kind === 'hall') return env.HALLS.get(env.HALLS.idFromName(code)).fetch(request);
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
};

async function stats(request, env, url) {
  const store = env.STATS.get(env.STATS.idFromName('all'));
  if (url.pathname === '/stats/feedback' && request.method === 'POST') return feedback(request, store);
  if (url.pathname !== '/stats/match') return dashboard(request, env, url, store);
  return take(request, 3000, clean, m => store.save(m));
}

/* one summary: checked, then stored */
async function take(request, size, clean, save) {
  if (request.method !== 'POST') return new Response('POST only', { status: 405 });
  if (!fromGame(request.headers.get('Origin'))) return new Response('Not allowed', { status: 403 });
  if (+request.headers.get('Content-Length') > size) return new Response('Too big', { status: 413 });
  const text = await request.text(); let m = null; try { m = text.length <= size ? clean(JSON.parse(text)) : null; } catch { }
  if (!m) return new Response('Not a summary', { status: 400 });
  const r = await save(m); return new Response(null, { status: r === 'saved' ? 204 : 429 });
}

async function chemlab(request, env, url) {
  const store = env.CHEMLAB.get(env.CHEMLAB.idFromName('all'));
  if (url.pathname === '/chemlab/visit') return take(request, 24000, cleanVisit, v => store.save(v));
  if (url.pathname === '/chemlab/feedback' && request.method === 'POST') return feedback(request, store);
  return new Response('Not found', { status: 404 });
}

/* the game reads the answer, so that it can tell the player whether the words arrived */
async function feedback(request, store) {
  const origin = request.headers.get('Origin'); if (!fromGame(origin)) return new Response('Not allowed', { status: 403 });
  const answer = status => new Response(null, { status, headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } });
  if (+request.headers.get('Content-Length') > 4000) return answer(413);
  const text = await request.text(); let m = null; try { m = text.length <= 4000 ? cleanNote(JSON.parse(text)) : null; } catch { }
  if (!m) return answer(400);
  return answer(await store.addNote(m, request.headers.get('CF-Connecting-IP') || '') === 'saved' ? 204 : 429);
}

export class Room extends DurableObject {
  counts = new WeakMap();
  constructor(ctx, env) { super(ctx, env); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }
  fetch(request) {
    if (this.ctx.getWebSockets().length >= MAX_PLAYERS) return new Response('Room full', { status: 429 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [new URL(request.url).searchParams.get('side')]); // the room sleeps while nobody talks
    return new Response(null, { status: 101, webSocket: client });
  }
  /* what the host says goes to the guests, and the other way round */
  webSocketMessage(ws, text) {
    if (typeof text !== 'string' || text.length > MAX_SIZE) return ws.close(1009, 'too big');
    const now = Date.now(), c = this.counts.get(ws) || { at: now, n: 0 }; if (now - c.at > 1000) { c.at = now; c.n = 0; } this.counts.set(ws, c); if (++c.n > MAX_PER_SECOND) return ws.close(1008, 'too fast');
    for (const other of this.ctx.getWebSockets(this.ctx.getTags(ws)[0] === 'h' ? 'g' : 'h')) try { other.send(text); } catch { }
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { } }
  webSocketError() { }
}
