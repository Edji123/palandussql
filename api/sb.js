/* Palandus — proxy seguro para o Supabase (Vercel Serverless Function)
   Ficheiro: api/sb.js   (URL no site: /api/sb/...)
   Variáveis de ambiente no Vercel (Settings > Environment Variables):
     SUPABASE_URL   https://xxxx.supabase.co
     SUPABASE_KEY   a chave pública (publishable/anon) — fica SÓ aqui, nunca no HTML
     PROXY_SECRET   o mesmo segredo que puseste no SQL (update 18)
   Faz 3 coisas: (1) esconde a chave e o endereço do Supabase do HTML; (2) limita tentativas de login
   (3 erradas => bloqueio, guardado na base de dados); (3) passa o IP real ao servidor. */
'use strict';
const { Readable } = require('stream');
const ALLOW = /^\/(rest|auth|storage)\/v1\//;
const DENY = [/^\/auth\/v1\/admin(\/|$)/, /^\/rest\/v1\/rpc\/(auth_gate_|_proxy_)/, /^\/storage\/v1\/(s3|upload\/resumable)(\/|$)/];
const PASS = ['authorization', 'content-type', 'accept', 'accept-language', 'prefer', 'range', 'content-profile', 'accept-profile', 'x-client-info', 'x-upsert', 'if-none-match', 'if-match', 'cache-control'];
const OUT = ['content-type', 'content-range', 'cache-control', 'etag', 'accept-ranges', 'content-disposition', 'retry-after', 'location'];
const MAXB = 4.4 * 1024 * 1024;

const send = (res, code, obj, extra) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); for (const k in extra || {}) res.setHeader(k, extra[k]); res.end(JSON.stringify(obj)); };
const ipOf = req => String(req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || '').trim().slice(0, 45);
function body(req) {
  return new Promise((ok, no) => { const a = []; let n = 0; req.on('data', c => { n += c.length; if (n > MAXB) { no(Object.assign(new Error('big'), { big: 1 })); req.destroy(); return; } a.push(c); }); req.on('end', () => ok(Buffer.concat(a))); req.on('error', no); });
}
const mins = s => { const m = Math.ceil(s / 60); return m <= 1 ? '1 minuto' : m + ' minutos'; };

module.exports = async function handler(req, res) {
  const BASE = String(process.env.SUPABASE_URL || '').replace(/\/$/, ''), KEY = process.env.SUPABASE_KEY || '', SEC = process.env.PROXY_SECRET || '';
  if (!BASE || !KEY || SEC.length < 24) return send(res, 503, { msg: 'Servidor mal configurado.' });
  const origin = req.headers.origin;
  if (origin) { let h = ''; try { h = new URL(origin).host; } catch (e) { /* inválido */ } if (h !== String(req.headers.host || '')) return send(res, 403, { msg: 'Origem não permitida.' }); }
  const raw = String(req.url || '/'); const q = raw.indexOf('?'); let path, qs = '';
  const sp = new URLSearchParams(q < 0 ? '' : raw.slice(q + 1));
  if (sp.has('__p')) { path = sp.get('__p') || '/'; if (path[0] !== '/') path = '/' + path; sp.delete('__p'); { const pv = sp.get('path'); if (pv !== null && ('/' + pv) === path) sp.delete('path'); } const r = sp.toString(); qs = r ? '?' + r : ''; }
  else { path = (q < 0 ? raw : raw.slice(0, q)).replace(/^\/api\/sb/, ''); qs = q < 0 ? '' : raw.slice(q); }
  let dec; try { dec = decodeURIComponent(path); } catch (e) { return send(res, 400, { msg: 'Pedido inválido.' }); }
  if (!ALLOW.test(path) || dec.indexOf('..') >= 0 || dec.indexOf('\\') >= 0 || /[\u0000-\u001f]/.test(dec) || DENY.some(r => r.test(dec))) return send(res, 403, { msg: 'Pedido não permitido.' });
  const method = String(req.method || 'GET').toUpperCase();
  if (!/^(GET|HEAD|POST|PUT|PATCH|DELETE)$/.test(method)) return send(res, 405, { msg: 'Método não permitido.' });

  let buf; if (method !== 'GET' && method !== 'HEAD') { try { buf = await body(req); } catch (e) { return send(res, e.big ? 413 : 400, { msg: e.big ? 'Ficheiro demasiado grande (máx. 4 MB).' : 'Pedido inválido.' }); } }
  const ip = ipOf(req);
  const rpc = async (fn, email) => { const r = await fetch(BASE + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json', ...(/^sb_/.test(KEY) ? {} : { Authorization: 'Bearer ' + KEY }) }, body: JSON.stringify({ p_secret: SEC, p_email: email, p_ip: ip }) }); if (!r.ok) throw new Error('gate ' + r.status); const t = await r.text(); return t ? JSON.parse(t) : null; };

  // ---- limite de tentativas: só no login com palavra-passe ----
  const isPw = method === 'POST' && dec === '/auth/v1/token' && /(^|[?&])grant_type=password(&|$)/.test(qs);
  let email = '';
  if (isPw) {
    try { email = String(JSON.parse(buf.toString('utf8') || '{}').email || '').trim().toLowerCase().slice(0, 254); } catch (e) { email = ''; }
    if (!email) return send(res, 400, { msg: 'Indica o e-mail.' });
    try {
      const g = await rpc('auth_gate_check', email);
      if (!g || g.ok !== true) { const s = (g && g.retry) || 900; return send(res, 429, { error: 'too_many_attempts', msg: 'Demasiadas tentativas falhadas. Tenta novamente daqui a ' + mins(s) + '.', retry_after: s }, { 'Retry-After': String(s) }); }
    } catch (e) { return send(res, 503, { msg: 'Não foi possível verificar a segurança do login agora. Tenta daqui a pouco.' }); }
  }

  const h = { apikey: KEY, 'x-pal-proxy': SEC, 'x-pal-ip': ip, 'x-forwarded-for': ip };
  for (const k of PASS) if (req.headers[k] !== undefined) h[k] = String(req.headers[k]);
  if (!/^sb_/.test(KEY) && (!h.authorization || /^Bearer\s+sb_proxy$/.test(h.authorization))) h.authorization = 'Bearer ' + KEY;
  else if (/^Bearer\s+sb_proxy$/.test(h.authorization || '')) delete h.authorization;
  let up; try { up = await fetch(BASE + path + qs, { method, headers: h, body: buf && buf.length ? buf : undefined, redirect: 'manual' }); } catch (e) { return send(res, 502, { msg: 'Sem ligação ao servidor.' }); }

  if (isPw) {
    try {
      if (up.ok) await rpc('auth_gate_ok', email);
      else if (up.status === 400 || up.status === 401 || up.status === 422) {
        const f = await rpc('auth_gate_fail', email);
        if (f && f.locked) { const s = f.retry || 900; return send(res, 429, { error: 'too_many_attempts', msg: 'Demasiadas tentativas falhadas. Conta bloqueada por ' + mins(s) + '.', retry_after: s }, { 'Retry-After': String(s) }); }
        const left = f && f.left != null ? f.left : 0;
        return send(res, up.status, { error: 'invalid_credentials', msg: 'E-mail ou palavra-passe errados. ' + (left === 1 ? 'Resta 1 tentativa.' : 'Restam ' + left + ' tentativas.') });
      }
    } catch (e) { /* já respondemos ao erro real do Supabase abaixo */ }
  }
  res.statusCode = up.status;
  for (const k of OUT) { const v = up.headers.get(k); if (v) res.setHeader(k, v); }
  if (!up.headers.get('cache-control')) res.setHeader('Cache-Control', 'no-store');
  if (!up.body || method === 'HEAD') return res.end();
  Readable.fromWeb(up.body).on('error', () => res.end()).pipe(res);
};
