const CRS = 'https://crs.upd.edu.ph/';
const KEY = 'crsAssistant';
const PLANNER = new URL('https://mhikeee.github.io/crs-planner/');
const active = new Set(['ready','searching','expanding','verifying']);
let serial = Promise.resolve();

function official(url) {
  const u = new URL(url);
  return u.protocol === 'https:' && !u.port && !u.username && !u.password &&
    ['crs.upd.edu.ph','www.crs.upd.edu.ph'].includes(u.hostname);
}
function clean(value) { return value.trim().replace(/\s+/g, ' '); }
function plan(input) {
  if (!input || input.version !== 1 || typeof input.term !== 'string' ||
      !/^(?:First Semester|Second Semester|Midyear Term)\s+\d{4}(?:-\d{4})?(?:\s.*)?$/i.test(input.term.replace(/ AY /i,' ')) ||
      input.term.length > 100 || typeof input.term_code !== 'string' || !/^\d{6}$/.test(input.term_code) ||
      !Array.isArray(input.queue) || input.queue.length < 1 || input.queue.length > 20) {
    throw new Error('Build a fresh ranked wishlist on the planner.');
  }
  const seen = new Set();
  const queue = input.queue.map(row => {
    if (!row || typeof row.code !== 'string' || !/^\d{3,9}$/.test(row.code) || seen.has(row.code) ||
        typeof row.course !== 'string' || typeof row.label !== 'string' || row.label.length > 160 ||
        !/^[\p{L}\p{N}_][\p{L}\p{N}_ .&'/()\-]{0,79}$/u.test(clean(row.course)) || !/\d/.test(row.course) ||
        !clean(row.label).toLowerCase().startsWith(clean(row.course).toLowerCase() + ' ')) {
      throw new Error('The ranked wishlist contains an invalid or duplicate section.');
    }
    seen.add(row.code);
    return {code:row.code, course:clean(row.course), label:clean(row.label)};
  });
  return {term:clean(input.term), termCode:input.term_code, queue};
}

async function read() { return (await chrome.storage.session.get(KEY))[KEY] || null; }
async function put(state) { await chrome.storage.session.set({[KEY]:state}); return state; }

async function dispatch(msg, sender) {
  if (!msg || sender.id !== chrome.runtime.id) return null;
  const url = new URL(sender.url);
  let state = await read();
  if (msg.type === 'stage') {
    if (sender.frameId !== 0 || url.origin !== PLANNER.origin || ![PLANNER.pathname, PLANNER.pathname + 'index.html'].includes(url.pathname)) return null;
    if (state && active.has(state.run?.phase) && Date.now() < state.run.expires) throw new Error('Stop the current CRS run before staging another wishlist.');
    const staged = plan(msg.wishlist);
    const tab = await chrome.tabs.create({url:CRS, active:true});
    await put({plan:staged, tabId:tab.id, revision:0, updated:Date.now(), run:null});
    return {ok:true};
  }
  if (url.href === chrome.runtime.getURL('popup.html')) {
    if (!state) return {hasPlan:false};
    if (msg.type === 'focus') {
      const tab = await chrome.tabs.get(state.tabId);
      await chrome.windows.update(tab.windowId,{focused:true});
      await chrome.tabs.update(tab.id,{active:true});
    }
    if (msg.type === 'popup' || msg.type === 'focus') return {hasPlan:true, term: state.plan.term, count:state.plan.queue.length};
    return null;
  }
  if (!state || !official(url.href) || sender.tab?.id !== state.tabId || sender.frameId !== 0) return null;
  if (msg.type === 'state') return state;
  if (msg.revision !== state.revision) return null;
  if (msg.type === 'begin') {
    if (state.run || Date.now() - state.updated > 3_600_000) throw new Error('Open the assistant again from a fresh planner wishlist.');
    state.run = msg.run;
  } else if (msg.type === 'advance' && active.has(state.run?.phase)) {
    state.run = msg.run;
  } else return null;
  state.revision += 1;
  return put(state);
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  const next = serial.then(() => dispatch(msg, sender));
  serial = next.catch(() => {});
  next.then(value => respond(value), err => respond({error:err.message}));
  return true;
});
chrome.tabs.onRemoved.addListener(id => {
  serial = serial.then(async () => {
    const state = await read();
    if (state?.tabId === id) await chrome.storage.session.remove(KEY);
  }).catch(() => {});
});
