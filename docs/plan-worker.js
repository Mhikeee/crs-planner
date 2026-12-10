importScripts('./feed-config.js');
const CDN = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
let runtime;

async function initialize() {
  importScripts(CDN + 'pyodide.js');
  const [python, archive] = await Promise.all([
    loadPyodide({indexURL: CDN}),
    fetch('./planner-python.zip', {credentials: 'omit'}).then(reply => {
      if (!reply.ok) throw new Error('Planner package unavailable');
      return reply.arrayBuffer();
    }),
  ]);
  python.unpackArchive(archive, 'zip');
  python.runPython('import json, web_core');
  return python;
}

async function loadSubjects(wanted, lookup, json = false) {
  const data = Object.create(null);
  let index = 0;
  async function batch() {
    while (index < wanted.length) {
      const course = wanted[index++];
      try {
        const reply = await fetch(lookup(course), {
          credentials: 'omit', signal: AbortSignal.timeout(12_000),
        });
        if (reply.ok) data[course] = await (json ? reply.json() : reply.text());
      } catch {} // Missing inputs are reported per course; don't hide other sections.
    }
  }
  await Promise.all(Array.from({length: Math.min(wanted.length, 4)}, batch));
  return data;
}

self.onmessage = async ({data: {input, termsHTML}}) => {
  let python;
  try {
    python = await (runtime ||= initialize());
  } catch {
    self.postMessage({reset: true, error: 'The browser planner could not load. Check your connection and try again.'});
    return;
  }
  try {
    python.globals.set('_input', JSON.stringify(input));
    const courses = JSON.parse(python.runPython(`
_payload = json.loads(_input)
_wanted = web_core.subjects(_payload.get('required', '') + '\\n' + _payload.get('optional', ''))
if not 1 <= len(_wanted) <= 20:
    raise ValueError('Enter between 1 and 20 distinct subjects.')
json.dumps(_wanted)
`));
    const [listings, ratings] = await Promise.all([
      loadSubjects(courses, course => CRS_FEED + '?' + new URLSearchParams({term: input.term, course})),
      input.ratings ? loadSubjects(courses, course => RUPP_FEED + '?' + new URLSearchParams({course}), true) : {},
    ]);
    python.globals.set('_terms_html', termsHTML);
    python.globals.set('_listing_json', JSON.stringify(listings));
    python.globals.set('_ratings_json', JSON.stringify(ratings));
    let result;
    try {
      result = JSON.parse(python.runPython('json.dumps(web_core.generate(_payload, _terms_html, json.loads(_listing_json), json.loads(_ratings_json)))'));
    } finally {
      python.globals.delete('_listing_json');
      python.globals.delete('_ratings_json');
    }
    self.postMessage({result});
  } catch (e) {
    const msg = String(e.message || e).match(/(?:^|\n)ValueError: ([^\r\n]+)/);
    self.postMessage({error: msg?.[1] || 'The planner could not build your schedules. Try again.'});
  }
};
