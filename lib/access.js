'use strict';

const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const { check } = require('./validate');

const local = host => ['localhost','127.0.0.1','[::1]','::1'].includes(host);
function configuration(env) {
  const host = env.HOST || '127.0.0.1', production = env.NODE_ENV === 'production';
  const password = env.SHOP_PASSWORD || '', origin = env.PUBLIC_ORIGIN || '';
  if (production || !local(host) || origin || password) {
    check(password.length >= 16 && password.length <= 1024 && !/^(your_|changeme|example)/i.test(password), 'Set SHOP_PASSWORD to a private value of 16 to 1024 characters.', 500);
  }
  if (origin) {
    const u = new URL(origin);
    check(u.origin === origin && u.protocol === 'https:', 'PUBLIC_ORIGIN must be an HTTPS origin without a trailing slash.', 500);
  }
  check(!production || origin, 'Set PUBLIC_ORIGIN for production HTTPS access.', 500);
  const port = Number(env.PORT || 3000);
  check(Number.isInteger(port) && port > 0 && port <= 65535, 'Invalid PORT.', 500);
  const backupHours=Number(env.BACKUP_INTERVAL_HOURS || (production?24:0));
  check(Number.isInteger(backupHours) && backupHours>=0 && backupHours<=8760,'BACKUP_INTERVAL_HOURS must be a whole number from 0 to 8760.',500);
  if(env.SHOP_ID)check(production && origin && env.DEMO_MODE!=='1' && !!env.DATA_DIR,'A managed shop requires production HTTPS, a dedicated data directory and live mode.',500);
  return { host, port, production, password, origin, backupHours,tenantId:env.SHOP_ID,backupKey:env.SHOP_BACKUP_KEY, demo:env.DEMO_MODE === '1', dataDir:env.DATA_DIR, shop:env.SHOP_NAME || '' };
}

function access(config) {
  const sessions = new Map(), quotas = new Map(), hour = 3600000;
  const digest = s => createHash('sha256').update(s).digest();
  const expected = digest(config.password);
  function sweep(map,now) { for (const [k,v] of map) if (v.expires <= now) map.delete(k); }
  function limit(req, group, cap, duration) {
    const now = Date.now(), key = group + '/' + req.socket.remoteAddress;
    let record = quotas.get(key);
    if (!record || record.expires <= now) {
      if (quotas.size >= 4096) { sweep(quotas,now); check(quotas.size < 4096, 'Server is busy. Try again later.', 429); }
      record = { count:0, expires:now+duration }; quotas.set(key,record);
    }
    check(++record.count <= cap, 'Too many requests. Try again later.', 429);
  }
  function verifyOrigin(req) {
    const host = req.headers.host || '';
    check(/^[a-z0-9.:[\]-]+$/i.test(host) && URL.canParse('http://'+host), 'Invalid request host.', 403);
    const url = new URL('http://' + host);
    const localAccess=local(url.hostname) && (!config.tenantId || (req.method==='GET' && req.url==='/api/health'));
    const allowed = localAccess || (config.origin && host.toLowerCase() === new URL(config.origin).host);
    check(allowed, 'Unrecognized request host.', 403);
    if (!['GET','HEAD'].includes(req.method)) {
      const origin = req.headers.origin;
      check(req.headers['sec-fetch-site'] !== 'cross-site' && (!origin || origin === config.origin || (local(url.hostname) && origin === url.origin)), 'Cross-site request rejected.', 403);
    }
  }
  const token = req => (req.headers.cookie || '').match(/(?:^|;\s*)bol_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  function authenticated(req) {
    if (!config.password) return true;
    const key = token(req), session = sessions.get(key);
    if (session && session.expires > Date.now()) return true;
    sessions.delete(key); return false;
  }
  const cookie = (value,age) => `bol_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${config.origin ? '; Secure' : ''}`;
  function login(req,res,body) {
    limit(req,'login',10,hour/4);
    const candidate = body.password;
    check(typeof candidate==='string' && candidate.length<=1024,'Enter a valid password.');
    check(config.password && timingSafeEqual(expected,digest(candidate)), 'Incorrect shop password.', 401);
    sweep(sessions,Date.now());
    if (sessions.size >= 128) sessions.delete(sessions.keys().next().value);
    sessions.delete(token(req));
    const key = randomBytes(32).toString('hex');
    sessions.set(key,{ expires:Date.now()+12*hour }); res.setHeader('Set-Cookie',cookie(key,43200));
  }
  function logout(req,res) { sessions.delete(token(req)); res.setHeader('Set-Cookie',cookie('',0)); }
  return { verifyOrigin, authenticated, login, logout, limit };
}
module.exports = { access, configuration };
