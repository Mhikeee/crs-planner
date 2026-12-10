// The only upstream route is CRS's public schedule lookup. Never forward incoming headers.
const CRS = 'https://crs.upd.edu.ph/schedule/';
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
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let size = 0, html = '';
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 3_000_000) { await reader.cancel(); throw new Error('CRS listing too large'); }
      html += decoder.decode(value, {stream: true});
    }
    html += decoder.decode();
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
    if (url.pathname === '/public-crs') {
      const reply = await listings(url);
      reply.headers.set('Access-Control-Allow-Origin', PAGE_ORIGIN);
      return reply;
    }
    return response('Not found', 'text/plain', 404);
  },
};

