// Anonymous random chat. No database, no accounts, nothing saved to disk.
// Run: node server.js   (needs Node 18+, no other packages)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { check } = require('./filter');

const PORT = process.env.PORT || 3000;
const MAX_LEN = 500;
const REPORTS_TO_BAN = 3;
const BAN_MS = 60 * 60 * 1000;

const clients = new Map();   // id -> { res, partner, waiting, ip, lastMsg, last }
let queue = [];              // ids waiting for a partner
const reports = new Map();   // ip -> count   (memory only)
const bans = new Map();      // ip -> until timestamp

const send = (c, obj) => c && c.res.write('data: ' + JSON.stringify(obj) + '\n\n');
const broadcastCount = () => { for (const c of clients.values()) send(c, { type: 'online', n: clients.size }); };

function leave(id, notify = true) {
  queue = queue.filter(x => x !== id);
  const c = clients.get(id);
  if (!c) return;
  c.waiting = false;
  if (c.partner) {
    const p = clients.get(c.partner);
    if (p) { p.partner = null; if (notify) send(p, { type: 'partner_left' }); }
    c.partner = null;
  }
}

function find(id) {
  const c = clients.get(id);
  if (!c) return;
  leave(id, true);
  // pick the first waiting person who is not the one we just skipped
  const idx = queue.findIndex(x => x !== id && x !== c.last && clients.get(x) && clients.get(x).last !== id);
  if (idx === -1) {
    c.waiting = true; queue.push(id);
    send(c, { type: 'waiting' });
    return;
  }
  const [pid] = queue.splice(idx, 1);
  const p = clients.get(pid);
  c.partner = pid; p.partner = id; c.waiting = p.waiting = false;
  send(c, { type: 'matched' }); send(p, { type: 'matched' });
}

function body(req) {
  return new Promise(r => {
    let d = '';
    req.on('data', x => { d += x; if (d.length > 5000) req.destroy(); });
    req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } });
  });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const ip = crypto.createHash('sha256').update(String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim()).digest('hex').slice(0, 16);

  if (url.pathname === '/events') {
    if ((bans.get(ip) || 0) > Date.now()) { res.writeHead(403); return res.end('banned'); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    const id = crypto.randomUUID();
    clients.set(id, { res, partner: null, waiting: false, ip, lastMsg: 0, last: null });
    send(clients.get(id), { type: 'hello', id });
    broadcastCount();
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(ping); leave(id); clients.delete(id); broadcastCount(); });
    return;
  }

  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    const b = await body(req);
    const c = clients.get(b.id);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (!c) return res.end('{"ok":false}');
    const action = url.pathname.slice(5);

    if (action === 'find') { find(b.id); }
    else if (action === 'skip') { c.last = c.partner; leave(b.id, true); find(b.id); }
    else if (action === 'stop') { c.last = c.partner; leave(b.id, true); send(c, { type: 'idle' }); }
    else if (action === 'send') {
      const text = String(b.text || '').trim().slice(0, MAX_LEN);
      const p = c.partner && clients.get(c.partner);
      if (!text || !p) return res.end('{"ok":false}');
      if (Date.now() - c.lastMsg < 400) { send(c, { type: 'blocked', reason: 'اهدى شوية، بتبعت بسرعة' }); return res.end('{"ok":false}'); }
      c.lastMsg = Date.now();
      const bad = check(text);
      if (bad) { send(c, { type: 'blocked', reason: bad }); return res.end('{"ok":false}'); }
      send(p, { type: 'msg', text });
    }
    else if (action === 'report') {
      const p = c.partner && clients.get(c.partner);
      if (p) {
        const n = (reports.get(p.ip) || 0) + 1; reports.set(p.ip, n);
        if (n >= REPORTS_TO_BAN) { bans.set(p.ip, Date.now() + BAN_MS); reports.delete(p.ip); send(p, { type: 'banned' }); }
        c.last = c.partner;
        send(c, { type: 'reported' });
        leave(b.id, true);
        if (n >= REPORTS_TO_BAN) p.res.end();
      }
    }
    return res.end('{"ok":true}');
  }

  // static files
  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  const full = path.join(__dirname, 'public', path.normalize(file).replace(/^(\.\.[/\\])+/, ''));
  if (!full.startsWith(path.join(__dirname, 'public'))) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (e, data) => {
    if (e) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(full)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, () => console.log('Running on http://localhost:' + PORT));
