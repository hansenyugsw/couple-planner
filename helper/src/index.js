// Couple Planner helper: lets the planner read and write ONE iCloud calendar.
//
// Secrets, set in Cloudflare (Settings > Variables and Secrets), never in this code:
//   APPLE_ID            the Apple Account email
//   APPLE_APP_PASSWORD  an app-specific password from account.apple.com
//   CALENDAR_NAME       the exact name of the calendar to use
//   HOUSEHOLD_CODE      the planner's invite code
//
// Who gets in: every request carries the phone's Firebase sign-in. The helper asks Firestore for the
// household document with that sign-in, and Firestore's rules only return it to household members.
// The household comes from HOUSEHOLD_CODE, not from the request, so other households are refused.

const PROJECT = 'couple-planner-ca153';
const ORIGIN = 'https://hansenyugsw.github.io';
const APPLE = 'https://caldav.icloud.com/';
const SETTINGS = ['APPLE_ID', 'APPLE_APP_PASSWORD', 'CALENDAR_NAME', 'HOUSEHOLD_CODE'];
const MAX_BODY = 200_000;

class Problem extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': ORIGIN, Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET, PUT, DELETE',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match',
      'Access-Control-Max-Age': '86400', 'Cache-Control': 'no-store'
    };
    const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    try {
      const missing = SETTINGS.filter((k) => !String(env[k] || '').trim());
      if (url.pathname === '/' && req.method === 'GET') {
        return new Response(missing.length
          ? `The helper is running, but these settings are missing: ${missing.join(', ')}`
          : 'The helper is running and all four settings are filled in. Paste this page\'s address into the planner.',
        { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
      }
      if (url.pathname !== '/events') throw new Problem(404, 'not-found', 'Nothing here.');
      if (missing.length) throw new Problem(503, 'setup', `The helper is missing these settings: ${missing.join(', ')}.`);
      await requireMember(req, env);

      const cal = await findCalendar(env);
      if (req.method === 'GET') {
        const xml = await listEvents(env, cal, url.searchParams);
        return new Response(xml, { headers: { ...cors, 'Content-Type': 'application/xml; charset=utf-8' } });
      }
      if (req.method === 'PUT') return json(200, await putEvent(req, env, cal, url.searchParams));
      if (req.method === 'DELETE') return json(200, await deleteEvent(req, env, cal, url.searchParams));
      throw new Problem(405, 'method', 'Not supported.');
    } catch (e) {
      if (e instanceof Problem) return json(e.status, { code: e.code, message: e.message });
      return json(502, { code: 'apple-down', message: 'The helper could not reach iCloud. It will try again.' });
    }
  }
};

/* ---------- Who is asking ---------- */

async function requireMember(req, env) {
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer [\w.-]+$/.test(auth)) throw new Problem(401, 'signin', 'This phone is not signed in to the planner.');
  const code = env.HOUSEHOLD_CODE.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/households/${code}?mask.fieldPaths=createdAt`,
    { headers: { Authorization: auth } });
  if (r.ok) return;
  if (r.status === 401) throw new Problem(401, 'signin', 'This phone\'s sign-in has expired. Reopen the planner.');
  if (r.status === 403 || r.status === 404) throw new Problem(403, 'household', 'The helper is set up for a different household. Check that HOUSEHOLD_CODE matches your invite code.');
  throw new Problem(503, 'members', 'The helper could not check who is asking. It will try again.');
}

/* ---------- Talking to iCloud ---------- */

const trusted = (u) => u.protocol === 'https:' && (u.hostname === 'icloud.com' || u.hostname.endsWith('.icloud.com')) && (u.port === '' || u.port === '443');

// Follows redirects by hand so the password is only ever sent to icloud.com.
async function dav(env, method, target, { headers = {}, body } = {}) {
  let u = new URL(target);
  const basic = btoa(`${env.APPLE_ID.trim()}:${env.APPLE_APP_PASSWORD.replace(/\s/g, '')}`);
  for (let hop = 0; hop < 5; hop++) {
    if (!trusted(u)) throw new Problem(502, 'apple-address', 'iCloud sent the helper to an unexpected address, so it stopped.');
    const r = await fetch(u, { method, body, redirect: 'manual', headers: { ...headers, Authorization: `Basic ${basic}`, 'User-Agent': 'CouplePlanner/1.0' } });
    const loc = r.headers.get('Location');
    if (r.status >= 300 && r.status < 400 && loc) { u = new URL(loc, u); continue; }
    if (r.status === 401) throw new Problem(502, 'apple-signin', 'Apple did not accept the sign-in. Check APPLE_ID and APPLE_APP_PASSWORD in Cloudflare.');
    if (r.status === 429 || r.status >= 500) throw new Problem(502, 'apple-down', 'iCloud is not answering right now. It will try again.');
    return { r, u };
  }
  throw new Problem(502, 'apple-address', 'iCloud redirected the helper too many times.');
}

const xmlHeaders = (depth) => ({ 'Content-Type': 'application/xml; charset=utf-8', Depth: depth });
const propfind = async (env, url, depth, props) => {
  const { r, u } = await dav(env, 'PROPFIND', url, {
    headers: xmlHeaders(depth),
    body: `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>${props}</d:prop></d:propfind>`
  });
  if (!r.ok) throw new Problem(502, 'apple-error', `iCloud answered with an error (${r.status}).`);
  return { xml: await r.text(), u };
};

const unescapeXml = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`));
  return m ? m[1].trim() : '';
};
const hrefIn = (xml, name) => unescapeXml(tag(tag(xml, name), 'href'));
// People type names with straight quotes; iPhones save curly ones.
const plainName = (s) => s.normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();

let found = null; // remembered while this copy of the helper stays running

async function findCalendar(env) {
  const key = SETTINGS.map((k) => env[k]).join('\n');
  if (found && found.key === key && found.until > Date.now()) return found.url;

  const a = await propfind(env, APPLE, '0', '<d:current-user-principal/>');
  const principal = hrefIn(a.xml, 'current-user-principal');
  if (!principal) throw new Problem(502, 'apple-error', 'iCloud did not return a calendar account.');
  const b = await propfind(env, new URL(principal, a.u), '0', '<c:calendar-home-set/>');
  const home = hrefIn(b.xml, 'calendar-home-set');
  if (!home) throw new Problem(502, 'apple-error', 'This Apple Account has no iCloud calendars.');
  const c = await propfind(env, new URL(home, b.u), '1', '<d:displayname/><d:resourcetype/><c:supported-calendar-component-set/>');

  const list = c.xml.split(/<(?:[\w-]+:)?response(?:\s[^>]*)?>/).slice(1)
    .filter((x) => /<(?:[\w-]+:)?calendar(?:\s[^>]*)?\/?>/.test(tag(x, 'resourcetype')))
    // Reminders lists look like calendars but only hold VTODO.
    .filter((x) => { const s = tag(x, 'supported-calendar-component-set'); return !s || /VEVENT/i.test(s); })
    .map((x) => ({ name: plainName(unescapeXml(tag(x, 'displayname'))), href: unescapeXml(tag(x, 'href')) }));
  const want = plainName(env.CALENDAR_NAME);
  const hits = list.filter((x) => x.name === want);
  if (!hits.length) throw new Problem(502, 'calendar', `There is no iCloud calendar named "${want}". The names it can see are: ${list.map((x) => x.name).filter(Boolean).join(', ') || 'none'}.`);
  if (hits.length > 1) throw new Problem(502, 'calendar', `There are ${hits.length} calendars named "${want}". Rename one so the helper knows which to use.`);
  const url = new URL(hits[0].href, c.u);
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  found = { key, url, until: Date.now() + 600_000 };
  return url;
}

/* ---------- Events ---------- */

async function listEvents(env, cal, q) {
  const from = q.get('from') || '', to = q.get('to') || '';
  if (!/^\d{8}$/.test(from) || !/^\d{8}$/.test(to) || from >= to) throw new Problem(400, 'bad', 'Bad dates.');
  const { r } = await dav(env, 'REPORT', cal, {
    headers: xmlHeaders('1'),
    body: `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${from}T000000Z" end="${to}T000000Z"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`
  });
  if (r.status === 404) found = null;
  if (!r.ok) throw new Problem(502, 'apple-error', `iCloud answered with an error (${r.status}).`);
  return r.body; // the phone does the reading, which keeps the helper within the free plan
}

// Turns what the phone sent into an address, and refuses anything outside the chosen calendar.
function eventUrl(cal, href) {
  let u;
  try { u = new URL(href, cal); } catch { throw new Problem(400, 'bad', 'Bad event address.'); }
  const file = u.pathname.slice(cal.pathname.length);
  if (!u.pathname.startsWith(cal.pathname) || !file || /\/|%2f|%5c/i.test(file) || !file.endsWith('.ics')) {
    throw new Problem(400, 'other-calendar', 'That event is not in the connected calendar.');
  }
  return new URL(u.pathname, cal);
}

function checkWrite(r) {
  if (r.ok) return;
  if (r.status === 412) throw new Problem(412, 'changed', 'That event was just changed in Apple Calendar.');
  if (r.status === 404 || r.status === 410) throw new Problem(404, 'gone', 'That event is no longer in Apple Calendar.');
  if (r.status === 403) throw new Problem(403, 'read-only', 'Apple does not allow changes to this calendar.');
  throw new Problem(422, 'refused', `iCloud did not accept the change (${r.status}).`);
}

async function putEvent(req, env, cal, q) {
  const uid = q.get('new');
  const match = req.headers.get('If-Match');
  if (uid ? !/^[\w-]{8,80}$/.test(uid) : !match) throw new Problem(400, 'bad', 'Bad request.');
  const target = eventUrl(cal, uid ? `${uid}.ics` : q.get('href') || '');
  const body = await req.text();
  if (body.length > MAX_BODY || !/^BEGIN:VCALENDAR\r?\n/.test(body) || !/\nBEGIN:VEVENT\r?\n/.test(body)) throw new Problem(400, 'bad', 'That is not a calendar event.');
  const { r } = await dav(env, 'PUT', target, {
    body, headers: { 'Content-Type': 'text/calendar; charset=utf-8', ...(uid ? { 'If-None-Match': '*' } : { 'If-Match': match }) }
  });
  checkWrite(r);
  return { href: target.pathname };
}

async function deleteEvent(req, env, cal, q) {
  const match = req.headers.get('If-Match');
  if (!match) throw new Problem(400, 'bad', 'Bad request.');
  const { r } = await dav(env, 'DELETE', eventUrl(cal, q.get('href') || ''), { headers: { 'If-Match': match } });
  checkWrite(r);
  return {};
}
