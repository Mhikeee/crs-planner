// Read-only public CRS and RUPP lookups. Never forward incoming headers.
const CRS = 'https://crs.upd.edu.ph/schedule/';
const RUPP = 'https://rupp-backend-vblj.onrender.com/api/rate/subject';
const PAGE_ORIGIN = 'https://mhikeee.github.io';
const COURSE = /^[\p{L}\p{N}_][\p{L}\p{N}_ .&'/()\-]{0,79}$/u;
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; worker-src 'self'; connect-src 'self' https://cdn.jsdelivr.net; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

function response(body, type, status = 200, cache = 'no-store') {
  return new Response(body, {status, headers: {...HEADERS, 'Content-Type': type, 'Cache-Control': cache}});
}

async function readText(upstream, limit) {
  const reader = upstream.body.getReader(), decoder = new TextDecoder();
  let size = 0, text = '';
  while (true) {
    const {value, done} = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new Error('Public response too large'); }
    text += decoder.decode(value, {stream: true});
  }
}

async function ratings(url) {
  const subject = url.searchParams.get('course');
  if ([...url.searchParams.keys()].length !== 1 || !COURSE.test(subject || '') || !/[0-9]/.test(subject)) {
    return response('Invalid public rating lookup', 'text/plain', 400);
  }
  const abort = new AbortController(), timeout = setTimeout(() => abort.abort(), 9500);
  try {
    // This is the same read-only search used by RUPP's public By Subject page.
    const upstream = await fetch(RUPP, {
      method: 'POST', redirect: 'manual', signal: abort.signal,
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({subject}),
    });
    if (!upstream.ok || !upstream.body || !/^application\/json\b/i.test(upstream.headers.get('content-type') || '')) {
      throw new Error('Invalid rating response');
    }
    const data = JSON.parse(await readText(upstream, 500_000));
    if (!Array.isArray(data)) throw new Error('Unrecognized rating response');
    const rows = [];
    for (const entry of data) {
      const score = entry?.rateAve?.overallAverage, count = entry?.ratings;
      const first = entry?.firstName, last = entry?.lastName;
      if (typeof first !== 'string' || typeof last !== 'string' ||
          !first.trim() || !last.trim() || first.length + last.length > 160 ||
          typeof score !== 'number' || !Number.isFinite(score) || score < 1 || score > 5 ||
          !Number.isSafeInteger(count) || count < 1) continue;
      rows.push([`${last.trim()}, ${first.trim()}`, score, count]);
    }
    if (data.length && !rows.length) throw new Error('Missing aggregate rating fields');
    return response(JSON.stringify(rows), 'application/json; charset=utf-8', 200, 'public, max-age=300');
  } catch {
    return response('Public RUPP ratings are temporarily unavailable', 'text/plain', 502);
  } finally {
    clearTimeout(timeout);
  }
}

async function listings(url) {
  const term = url.searchParams.get('term');
  const course = url.searchParams.get('course');
  const keys = [...url.searchParams.keys()];
  const suffix = keys.length === 0 ? '' :
    (keys.length === 2 && /^\d{6}$/.test(term || '') && COURSE.test(course || '') && /[0-9]/.test(course))
      ? term + '/' + encodeURIComponent(course) : null;
  if (suffix === null) return response('Invalid public schedule lookup', 'text/plain', 400);
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 8000);
  let problem = 'network';
  try {
    const upstream = await fetch(CRS + suffix, {
      redirect: 'manual', signal: abort.signal,
      headers: {'User-Agent': 'UPD-Schedule-Planner/1.0 (public schedule lookup)'},
    });
    problem = 'upstream-' + upstream.status;
    if (!upstream.ok || !upstream.body || !/^text\/html/i.test(upstream.headers.get('content-type') || '')) {
      throw new Error('Invalid public schedule response');
    }
    problem = 'response';
    const html = await readText(upstream, 3_000_000);
    if (!html.includes('id="txt_term"')) throw new Error('Missing term selector');
    return response(html, 'text/plain; charset=utf-8', 200, 'public, max-age=120');
  } catch {
    const failure = response('Public CRS listings are temporarily unavailable', 'text/plain', 502);
    failure.headers.set('X-CRS-Feed-Status', problem);
    return failure;
  } finally {
    clearTimeout(timeout);
  }
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return response('Not found', 'text/plain', 404);
    if (url.pathname === '/public-crs' || url.pathname === '/public-rupp') {
      const reply = await (url.pathname === '/public-crs' ? listings(url) : ratings(url));
      reply.headers.set('Access-Control-Allow-Origin', PAGE_ORIGIN);
      return reply;
    }
    return response('Not found', 'text/plain', 404);
  },
};

