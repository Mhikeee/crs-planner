(() => {
  const WISH = /^(?:My )?Desired Classes(?:\s*\(\s*(\d{1,2})\s*(?:\/|of)\s*20\s*\))?$/i;
  const EMPTY = /^(?:No preenlisted classes|No desired classes(?: found)?|No classes to display|You have no desired classes)[.!]?$/i;
  const TERM = /^Pre[ -]?enlistment\s+for\s+(.+)$/i;
  const SEARCH = /^Search for a class$/i, RESULTS = /^Search results$/i;
  const BOUNDARY = /^(?:(?:My )?(?:Desired|Enlisted|Waitlisted) Classes(?:\s*\([^)]*\))?|Advised Courses|Adviser Remarks|Schedule|Search for a class)$/i;
  const CODE = /^\d{3,9}$/, ADD = /^Add to my desired classes$/i, SHOW = /^Show classes$/i;
  const ACTIVE = new Set(['ready','searching','expanding','verifying']);
  const token = crypto.randomUUID();
  const timeout = 12_000;
  const clean = value => String(value).trim().replace(/\s+/g, ' ');
  const text = el => clean(el.innerText ?? el.textContent ?? '');
  const key = value => clean(value).toLowerCase();
  const canonicalTerm = value => key(value).replace(/[–—−]/g,'-')
    .replace(/\bacademic year\b|\ba\.\s*y\.?/g,'ay').replace(/(?<=\d)\s*-\s*(?=\d)/g,'-').replace(/^the /,'');
  const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible';
  const all = (selector, root=document) => [...root.querySelectorAll(selector)].filter(visible);
  const before = (a,b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const pane = () => document.getElementById('crs-planner-assistant');
  const markers = pattern => {
    const matched = all('h1,h2,h3,h4,h5,h6,p,legend,div,span,strong,b,td').filter(
      el => !pane()?.contains(el) && pattern.test(text(el)));
    return matched.filter(el => !matched.some(child => child !== el && el.contains(child)));
  };
  const termSeen = plan => {
    const names = markers(TERM).map(el => canonicalTerm(text(el).match(TERM)[1]));
    if (names.some(name => name !== canonicalTerm(plan.term))) throw new Error('This CRS tab is showing a different term.');
    return names.length > 0;
  };
  const checkpoint = () => {
    if (all('input[type=password],iframe[title*="captcha" i],iframe[title*="security challenge" i]').length ||
        markers(/^(?:Verify you are human|Checking your browser|Security challenge)$/i).length) {
      throw new Error('Finish signing in or complete the CRS prompt yourself before starting a new run.');
    }
  };
  function bound(url, base, plan) {
    const u = new URL(url, location.href), b = new URL(base);
    if (u.origin !== b.origin || u.username || u.password) return false;
    if (u.pathname !== b.pathname && !u.pathname.startsWith(b.pathname + '/')) return false;
    for (const [name,val] of u.searchParams) {
      if (/^(?:term|term_id|term_code|semester|semester_id|txt_term)$/i.test(name) && /^\d{6}$/.test(val) && val !== plan.termCode) return false;
    }
    return true;
  }
  function moduleBase() {
    const match = location.pathname.match(/^.*?\/(?:preenlistment|preenlist)(?=\/|$)/i);
    return match ? location.origin + match[0] : null;
  }
  const tablesAfter = (marker, boundary) => all('table').filter(table =>
    before(marker,table) &&
    !boundary.some(end => !table.contains(end) && before(marker,end) && before(end,table)));
  const rowsOf = table => all('tr',table).filter(row => row.closest('table') === table);
  const cellsOf = row => [...row.children].filter(cell => cell.matches('td,th'));
  function wish() {
    const headings = markers(WISH);
    if (headings.length !== 1) return null;
    const marker = headings[0], tables = tablesAfter(marker, markers(BOUNDARY));
    const table = tables[0];
    if (!table) return null;
    const rows = rowsOf(table), indexes = [];
    for (const row of rows) {
      if (!cellsOf(row).some(cell => cell.tagName === 'TH')) continue;
      cellsOf(row).forEach((cell,i) => { if (/^class\s*code$/i.test(text(cell))) indexes.push(i); });
    }
    if (indexes.length !== 1) return null;
    const codes = [];
    let empty = false;
    for (const row of rows) {
      const cells = cellsOf(row);
      if (!cells.length || cells.some(cell => cell.tagName === 'TH')) continue;
      if (EMPTY.test(text(row))) { empty = true; continue; }
      const code = cells[indexes[0]] && text(cells[indexes[0]]);
      if (!code || !CODE.test(code) || codes.includes(code)) return null;
      codes.push(code);
    }
    const count = text(marker).match(WISH)[1];
    if (codes.length > 20 || (!codes.length && !empty) || (codes.length && empty) ||
        (count !== undefined && +count !== codes.length)) return null;
    return codes;
  }
  const same = (a,b) => a?.length === b.length && b.every(code => a.includes(code));
  const controls = (root, pattern) => all('a[href],button,input[type=submit],input[type=button]',root)
    .filter(el => pattern.test(text(el) || clean(el.value || '')) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
  function action(el, run, plan, requiredForm=false) {
    const form = el.form, href = el.getAttribute('href');
    const target = el.getAttribute('target') || el.getAttribute('formtarget') || form?.target || '';
    if (el.hasAttribute('download') || !['','_self'].includes(target.toLowerCase())) throw new Error('CRS showed an unexpected action target.');
    if (requiredForm && (!form || !['submit','button'].includes(el.type))) throw new Error('CRS search is not a recognized form action.');
    const dest = href != null ? (/^\s*javascript\s*:/i.test(href) && !/^javascript:\s*void\s*\(\s*0\s*\)\s*;?$/i.test(href) ? '' : el.href)
      : form && (el.type === 'submit' || requiredForm) ? (el.hasAttribute('formaction') ? el.formAction : form.action) : null;
    if (dest === '' || (dest && !/^javascript:\s*void\s*\(\s*0\s*\)\s*;?$/i.test(dest) && !bound(dest,run.base,plan))) {
      throw new Error('The CRS control did not point to the verified Preenlistment module.');
    }
  }
  function searchBox() {
    const headings = markers(SEARCH);
    if (headings.length !== 1) return null;
    const heading = headings[0];
    const boundaries = [...markers(BOUNDARY), ...markers(RESULTS)]
      .filter(el => el !== heading && before(heading,el));
    const inside = el => before(heading,el) &&
      !boundaries.some(end => before(end,el)) && !pane()?.contains(el);
    // The page has a separate sidebar module search. A mode-switch link can
    // also live inside the real class form; it is not a Search button.
    const buttons = controls(document, /^Search$/i).filter(el =>
      el.matches('button,input[type=submit],input[type=button]') && inside(el));
    const button = buttons.length === 1 ? buttons[0] : null;
    if (!button?.form) return null;
    const input = all('input:not([type]),input[type=text],input[type=search]')
      .filter(el => el.form === button.form && inside(el));
    if (input.length !== 1 || input[0].readOnly || input[0].disabled || button.form.querySelector('input[type=password]')) return null;
    return {button,input:input[0]};
  }
  function results() {
    const list = markers(RESULTS);
    if (!list.length) return null;
    if (list.length !== 1) throw new Error('CRS did not show one Search results section.');
    const tables = tablesAfter(list[0],markers(BOUNDARY));
    const rows = tables.flatMap(rowsOf);
    return {rows, stamp: rows.map(row => text(row)).join('\n')};
  }
  const wait = (phase, run, extra={}) => ({...run, ...extra, phase, deadline:Date.now()+timeout});
  const runtime = async message => {
    const result = await chrome.runtime.sendMessage(message);
    if (result?.error) throw new Error(result.error);
    return result;
  };
  const advance = (state,run) => runtime({type:'advance',revision:state.revision,run});
  const finish = (state, message, phase='stopped') => advance(state,{...state.run,phase,message});
  const getPlan = () => runtime({type:'state'});
  const active = run => ACTIVE.has(run?.phase);

  async function tick(state) {
    const {run,plan} = state;
    const item = plan.queue[run.index];
    if (Date.now() > run.expires) return finish(state,'The run expired. Review the CRS list before starting again.');
    if (Date.now() > run.deadline) {
      const msg = run.phase === 'verifying'
        ? `Check ${item.code} directly in CRS. Its addition was not confirmed and was not retried.`
        : `CRS did not return a usable result for ${item?.code || 'the next class'}. No further classes were added.`;
      return finish(state,msg);
    }
    checkpoint();
    if (!bound(location.href,run.base,plan)) throw new Error('CRS left the verified Preenlistment route.');
    const term = termSeen(plan);
    const current = wish();
    if (run.phase === 'verifying') {
      // Seeing an old document, redirect, or message without a wishlist is not evidence of an add.
      if (!current) return;
      if (same(current,[...run.codes,item.code])) {
        const next = wait('ready',run,{codes:current,added:[...run.added,item.code],index:run.index+1, message:`Confirmed ${item.code} in CRS.`});
        return advance(state,next);
      }
      if (!same(current,run.codes)) throw new Error('CRS showed an unexpected change to the desired list. Review it directly.');
      return;
    }
    if (run.phase === 'ready') {
      if (!item) return finish(state,'Finished. Review your desired classes and save the rankings yourself in CRS.','done');
      if (run.codes.includes(item.code)) return advance(state,wait('ready',run,{index:run.index+1}));
      const box = searchBox();
      if (!current || !box) return;
      if (!term && location.href.split('#')[0] !== run.home) throw new Error('The CRS term could not be verified again.');
      if (!same(current,run.codes)) throw new Error('The CRS wishlist changed before the next search.');
      action(box.button,run,plan,true);
      const previous = results()?.stamp ?? null;
      const next = wait('searching',run,{doc:token,previous,message:`Finding ${item.label} (${item.code})…`});
      if (!await advance(state,next)) return;
      box.input.value = item.course;
      box.input.dispatchEvent(new Event('input',{bubbles:true}));
      box.button.click();
      return;
    }
    const found = results();
    if (!found || (run.doc === token && found.stamp === run.previous)) return;
    if ((current && !same(current,run.codes)) || (!current && markers(WISH).length)) {
      throw new Error('The CRS wishlist changed or could not be checked on the results page.');
    }
    const matches = found.rows.filter(row => cellsOf(row)[0]?.tagName === 'TD' && text(cellsOf(row)[0]) === item.code);
    if (!matches.length && run.phase === 'searching') {
      const choices = found.rows.filter(row => cellsOf(row)[0]?.tagName === 'TD' &&
        key(text(cellsOf(row)[0])) === key(item.course));
      if (choices.length !== 1) throw new Error('CRS did not show exactly one matching subject row.');
      const links = controls(choices[0], SHOW).filter(el => el.closest('tr') === choices[0]);
      if (links.length !== 1) throw new Error('CRS did not show a unique Show classes control.');
      action(links[0],run,plan);
      if (await advance(state,wait('expanding',run,{doc:token,previous:found.stamp}))) links[0].click();
      return;
    }
    if (matches.length !== 1 || cellsOf(matches[0]).length < 2) throw new Error(`Class ${item.code} did not match one exact result row.`);
    const label = key(text(cellsOf(matches[0])[1]));
    if (label !== key(item.label) && !label.startsWith(key(item.label)+' ')) throw new Error(`Class ${item.code} has a different section label in CRS.`);
    const adds = controls(matches[0], ADD).filter(el => el.closest('tr') === matches[0]);
    if (adds.length !== 1) throw new Error(`CRS did not show one enabled Add control for ${item.code}.`);
    action(adds[0],run,plan);
    if (await advance(state,wait('verifying',run,{message:`Checking whether CRS recorded ${item.code}…`}))) adds[0].click();
  }

  function show(state) {
    if (!pane()) {
      const root = document.createElement('section');
      root.id = 'crs-planner-assistant'; root.setAttribute('aria-label','CRS Planner Assistant');
      const title = document.createElement('h2'); title.textContent = 'CRS Planner Assistant';
      const help = document.createElement('p');
      help.textContent = 'Review the ranked wishes. Auto-add records desired classes one by one; it does not grant enrollment or save rankings.';
      const list = document.createElement('ol');
      for (const row of state.plan.queue) {
        const item = document.createElement('li'); item.textContent = `${row.label} (${row.code})`; list.append(item);
      }
      const status = document.createElement('p'); status.id = 'crs-pa-status'; status.setAttribute('role','status');
      const summary = document.createElement('p'); summary.id = 'crs-pa-summary';
      const start = document.createElement('button'); start.type = 'button'; start.id = 'crs-pa-start'; start.textContent = 'Auto-add ranked wishes';
      const stop = document.createElement('button'); stop.type = 'button'; stop.id = 'crs-pa-stop'; stop.textContent = 'Stop after current action';
      start.onclick = async event => {
        if (!event.isTrusted) return;
        try {
          checkpoint();
          const data = await getPlan(), base = moduleBase();
          if (!data || !base || !termSeen(data.plan) || !bound(location.href,base,data.plan)) {
            throw new Error('Open the Preenlistment page for the selected term first.');
          }
          if (!searchBox()) throw new Error('The selected term is open, but CRS did not show an identifiable class Search form. Use regular subject search and try again.');
          const codes = wish();
          if (!codes) throw new Error('CRS did not show a readable desired class list. Nothing was added.');
          const already = data.plan.queue.map(row=>row.code).filter(code=>codes.includes(code));
          if (data.plan.queue.length-already.length > 20-codes.length) throw new Error('The ranked wishlist would exceed the CRS limit of 20. Nothing was added.');
          if (!confirm(`Add the ranked wishes shown for ${data.plan.term}? Existing wishes stay unchanged. Save Rankings stays manual.`)) return;
          await runtime({type:'begin',revision:data.revision,run:wait('ready',{base,home:location.href.split('#')[0],codes,already,
            index:0,added:[],expires:Date.now()+5*60_000,message:'Starting the ranked wishlist…'})});
        } catch (err) { status.textContent=err.message; }
      };
      stop.onclick = async event => {
        if (!event.isTrusted) return;
        try {
          let data = await getPlan();
          for (let i=0;i<3 && active(data?.run);i++) {
            const inflight = data.run.phase === 'verifying' ? data.plan.queue[data.run.index].code : null;
            const msg = inflight ? `Stopped. Check ${inflight} directly in CRS; it was not retried.` : 'Stopped before the next addition.';
            if (await finish(data,msg)) return;
            data = await getPlan();
          }
        } catch (err) { status.textContent=err.message; }
      };
      root.append(title,help,list,start,stop,status,summary);
      document.body.prepend(root);
    }
    const {run,plan} = state;
    const canStart = !run && Boolean(moduleBase()) && markers(TERM).length > 0;
    document.querySelector('#crs-pa-start').disabled = !canStart;
    document.querySelector('#crs-pa-stop').disabled = !active(run);
    const message = run?.message || `Verify that CRS is open to Preenlistment for ${plan.term}.`;
    const live = document.querySelector('#crs-pa-status');
    if (run || !live.textContent) if (live.textContent !== message) live.textContent = message;
    const summary = run && `Added: ${run.added.join(', ') || 'none'}. Already present: ${run.already.join(', ') || 'none'}. Not confirmed: ${plan.queue.map(row=>row.code).filter(code=>![...run.added,...run.already].includes(code)).join(', ') || 'none'}.`;
    const output = document.querySelector('#crs-pa-summary');
    if (output.textContent !== (summary || '')) output.textContent = summary || '';
  }

  let busy = false;
  async function loop() {
    if (busy) return;
    busy = true;
    let state;
    try {
      state = await getPlan();
      if (!state) return;
      if (active(state.run)) await tick(state);
      if (moduleBase() && !all('input[type=password]').length) show(await getPlan() || state);
    } catch (err) {
      if (active(state?.run)) {
        const item = state.plan.queue[state.run.index];
        const suffix = state.run.phase === 'verifying' && item ? ` Check ${item.code} directly; it was not retried.` : '';
        await finish(state,err.message + suffix).catch(()=>{});
      }
    } finally { busy = false; }
  }
  loop();
  setInterval(loop,300);
})();
