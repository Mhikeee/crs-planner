const form=document.getElementById('planner'), statusBox=document.getElementById('status'), term=document.getElementById('term'), run=document.getElementById('run'), results=document.getElementById('results');
function element(tag,text,cls) { const node=document.createElement(tag); if(text!==undefined)node.textContent=text; if(cls)node.className=cls; return node; }
function external(label,url,cls) { const a=element('a',label,cls); a.href=url; a.target='_blank'; a.rel='noopener noreferrer'; return a; }
let termsHTML, planWorker;

async function publicTerms() {
  const reply = await fetch(CRS_FEED, {credentials: 'omit'});
  if (!reply.ok) throw new Error('CRS terms unavailable');
  termsHTML = await reply.text();
  const selector = termsHTML.match(/<select\b[^>]*\bid="txt_term"[^>]*>[\s\S]*?<\/select>/i)?.[0];
  if (!selector) throw new Error('CRS terms unavailable');
  const doc = new DOMParser().parseFromString(selector, 'text/html');
  const terms = {}, options = doc.querySelectorAll('select option');
  let current;
  for (const option of options) {
    if (!/^\d{6}$/.test(option.value)) continue;
    terms[option.value] = option.textContent.trim();
    if (option.defaultSelected) current = option.value;
  }
  if (!current) throw new Error('CRS terms unavailable');
  return {terms, current};
}

function browserPlan(input) {
  return new Promise((resolve, reject) => {
    planWorker ||= new Worker('./plan-worker.js');
    const worker = planWorker;
    function finish(reset) {
      clearTimeout(deadline);
      worker.onmessage = worker.onerror = null;
      if (reset) { worker.terminate(); planWorker = null; }
    }
    const deadline = setTimeout(() => {
      finish(true);
      reject(new Error('Public listings took too long. Try again, or use fewer subjects.'));
    }, 80_000);
    worker.onmessage = ({data}) => {
      finish(!!data.reset);
      if (data.error) reject(new Error(data.error)); else resolve(data.result);
    };
    worker.onerror = () => {
      finish(true);
      reject(new Error('The browser planner could not start. Refresh the page to retry.'));
    };
    worker.postMessage({input, termsHTML});
  });
}

function request(url, options) {
  if (url === '/terms') return publicTerms();
  if (url === '/plan') return browserPlan(JSON.parse(options.body));
  throw new Error('Unknown planner operation');
}

function desktopExport(data) {
  const group = element('section');
  if (location.origin === 'https://mhikeee.github.io' && location.pathname.startsWith('/crs-planner/')) {
    const controls = element('div', undefined, 'controls');
    const open = element('button', 'Open CRS Assistant', 'secondary');
    const status = element('p', '', 'muted');
    status.setAttribute('role', 'status');
    open.type = 'button';
    open.addEventListener('click', () => {
      const id = crypto.randomUUID();
      const onStage = event => {
        if (event.source !== window || event.origin !== location.origin ||
            event.data?.channel !== 'crs-planner-extension' || event.data.type !== 'staged' || event.data.id !== id) return;
        clearTimeout(timer);
        window.removeEventListener('message', onStage);
        open.disabled = false;
        status.textContent = event.data.ok ? 'Wishlist sent. Sign in directly in the CRS tab, open Preenlistment, and approve auto-add there.'
          : event.data.error || 'Reload this planner tab and try again.';
      };
      const timer = setTimeout(() => {
        window.removeEventListener('message', onStage);
        open.disabled = false;
        status.textContent = 'Install the Chrome extension once, then reload this planner tab and try again.';
      }, 4000);
      open.disabled = true;
      status.textContent = 'Sending your ranked wishlist to the Chrome extension…';
      window.addEventListener('message', onStage);
      window.postMessage({channel:'crs-planner-extension',type:'stage',id,wishlist:{
        version:1, term:data.term, term_code:data.term_code,
        queue:data.queue.map(({code,course,label})=>({code,course,label})),
      }},location.origin);
    });
    controls.append(open, external('Install for Chrome on Windows or Mac',
      'https://github.com/Mhikeee/crs-planner/releases/tag/chrome-v1.0.1'));
    group.append(controls,status);
  }
  const panel = element('details');
  panel.append(element('summary', 'Use the Windows Playwright helper'),
    element('p', 'Export your ranked wishlist, then open Import wishlist in the Windows app. Sign in directly to CRS in the separate Edge window, approve auto-add there, and save rankings in CRS yourself.', 'muted'));
  const controls = element('div', undefined, 'controls');
  const download = element('button', 'Export ranked wishlist', 'secondary');
  download.type = 'button';
  download.addEventListener('click', () => {
    const payload = {version: 1, term_code: data.term_code, queue: data.queue.map(
      ({code, course, label}) => ({code, course, label}))};
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'}));
    const link = element('a');
    link.href = url;
    link.download = 'crs-ranked-wishlist.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  controls.append(download, external('Get the Windows helper', 'https://github.com/Mhikeee/crs-planner/releases/latest'));
  panel.append(controls);
  group.append(panel);
  return group;
}

function table(rows, ranked=false) {
  const wrapper=element('div',undefined,'table'), tab=element('table'), header=element('thead'), col=element('tr');
  for(const name of [...(ranked ? ['Rank'] : []),'Class','Meetings','Seat estimate','Instructor / RUPP overall']) { const th=element('th',name); th.scope='col'; col.append(th); }
  header.append(col); tab.append(header);
  const body=element('tbody');
  rows.forEach((s,i)=>{
    const tr=element('tr'), label=element('td');
    if(ranked)tr.append(element('td',String(i+1)));
    label.append(element('strong',s.label),element('br'),element('code',s.code));
    if(s.notes) { const d=element('details'); d.append(element('summary','CRS remarks'),element('small',s.notes)); label.append(d); }
    const instructors=s.instructors.length ? s.instructors.join('; ') : 'Not published';
    const ratings=s.ratings.map(([name,score,n])=>`${name}: ${score.toFixed(2)}/5 (${n} reviews)`).join(' · ');
    const teacher=element('td',instructors); teacher.append(element('br'),element('small',ratings||'No matched rating'));
    const seats=element('td',s.free===null?'General: unknown':`General: ${s.free}`);
    if(s.reserved > 0) seats.append(element('br'),element('span',`Reserved for ${s.reserved_for.join(', ')}: ${s.reserved}`,'seat-chip'));
    else if(s.reserved_for.length) seats.append(element('br'),element('small',`Matches ${s.reserved_for.join(', ')}; no confirmed reserved seats`));
    tr.append(label,element('td',s.timetable),seats,teacher); body.append(tr);
  });
  tab.append(body); wrapper.append(tab); return wrapper;
}
function draw(data) {
  const plans=element('section',undefined,'panel'); plans.append(element('h2','Schedule combinations'),element('p',`${data.term} · Generated at ${new Date(data.planned_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'})} PHT`,'muted'));
  plans.id='combinations';
  const profile=[data.program,data.department].filter(Boolean).join(' / ');
  plans.append(element('p',profile?`Checking reserved seats for ${profile}. Seat estimates are not confirmed eligibility.`:'No degree or department selected. Reserved-only sections are not recommended.','muted'));
  plans.append(element('p','Backup schedules use different class codes. If a course has no other section that fits, it is left out of the backup.','muted'));
  if(data.limited)plans.append(element('p','Search limit reached. These are the best combinations found, not proven optimal.','notice'));
  if(!data.schedules.length)plans.append(element('p','No schedule could be built. Check the course statuses below.','notice'));
  else if(data.schedules.length < 3)plans.append(element('p',`Only ${data.schedules.length} distinct ${data.schedules.length===1?'schedule fits':'schedules fit'} the available sections and remaining wishlist space. No class codes were reused.`,'notice'));
  data.schedules.forEach((rows,i)=>{
    const s=element('article',undefined,'schedule'); const covered=new Set(rows.map(r=>r.course));
    const requiredMissing=data.required.filter(c=>!covered.has(c));
    const omitted=data.optional.filter(c=>!covered.has(c));
    s.append(element('h3',`Schedule ${i+1} — ${requiredMissing.length ? 'partial' : 'all required courses'}`));
    if(requiredMissing.length)s.append(element('p',`Required courses not included: ${requiredMissing.join(', ')}.`,'notice'));
    if(omitted.length)s.append(element('p',`Optional courses not included: ${omitted.join(', ')}.`,'muted'));
    s.append(table(rows)); plans.append(s);
  });
  const queue=element('section',undefined,'panel');
  queue.id='wish-list';
  queue.append(element('h2','Ranked CRS wish list'),element('p',`${data.queue.length} new + ${data.existing.length} existing = ${data.queue.length+data.existing.length} / 20 classes.`),element('p','Choices from different schedules can conflict. CRS uses rank to resolve conflicts and excess units; higher rank does not increase your batch draw priority.','muted'));
  if(data.queue.length)queue.append(table(data.queue,true));
  const controls=element('div',undefined,'controls'), fallback=element('textarea');
  fallback.hidden=true; fallback.readOnly=true; fallback.setAttribute('aria-label','Ranked class codes');
  if(data.queue.length) {
    const copy=element('button','Copy ranked class codes','secondary'); copy.type='button';
    copy.addEventListener('click',async()=>{
      const text=data.queue.map(s=>s.code).join('\n');
      try { await navigator.clipboard.writeText(text); statusBox.textContent='Ranked codes copied. Add and rank them yourself in CRS.'; }
      catch (_) { fallback.hidden=false; fallback.style.display='block'; fallback.value=text; fallback.focus(); fallback.select(); }
    }); controls.append(copy);
  }
  controls.append(external('Open CRS to review','https://crs.upd.edu.ph/','button'));
  queue.append(controls,fallback);
  if(data.queue.length)queue.append(desktopExport(data));
  const reports=element('section',undefined,'panel'); reports.id='course-status'; reports.append(element('h2','Course status'));
  for(const r of data.reports) {
    const item=element('article',undefined,'subject'); item.append(element('h3',r.course),element('p',r.status,r.status.startsWith('Included')?'ok':undefined));
    item.append(element('p',`${r.count} listed · ${r.unknown} without verified times · ${r.matched} matched to RUPP · ${r.ratings}`,'muted'));
    if(r.in_plans.length && r.in_plans.length < 3) {
      const why=r.distinct_usable === 1 ? 'Only one usable section; no independent backup for this course.' : 'Not included in every backup under the time and wishlist limits.';
      item.append(element('p',`Schedule ${r.in_plans.join(', ')} only. ${why}`,'notice'));
    }
    if(r.locked || r.reserved) item.append(element('p',`${r.reserved} with matching reserved seats · ${r.locked} restricted to other groups`,'muted'));
    const links=element('p',undefined,'links'); links.append(external('CRS listings',r.crs),external('RUPP subject',r.rupp)); item.append(links);
    if(r.review.length) {
      const d=element('details'); d.append(element('summary','Sections that need review'),table(r.review));
      if(r.more_review)d.append(element('p',`${r.more_review} more review rows; see CRS listings.`)); item.append(d);
    }
    reports.append(item);
  }
  const line=element('div',undefined,'results-head');
  const heading=element('h2','Your plan');
  const nav=element('nav'); nav.setAttribute('aria-label','Plan sections');
  const items=[['#combinations','Combinations'],['#wish-list','Wish list'],['#course-status','Course status']];
  const calendar=data.schedules.length ? weeklyCalendar(data) : null;
  if(calendar) { calendar.id='weekly-timetable'; items.unshift(['#weekly-timetable','Timetable']); }
  for(const [href,label] of items) { const link=element('a',label); link.href=href; nav.append(link); }
  line.append(heading,nav);
  results.replaceChildren(line,...(calendar ? [calendar] : []),plans,queue,reports);
  results.hidden=false;
  document.getElementById('results-link').hidden=false;
}
const customBlocks=initTimeControls();
const preview=document.getElementById('preview-grid');
function updatePreview() {
  const days=[['M','M'],['T','T'],['W','W'],['Th','Th'],['F','F'],['S','S'],['Su','Su']];
  const periods=[[360,480,'6 AM'],[480,720,'8 AM'],[720,1080,'12 PM'],[1080,1320,'6 PM']];
  const selected=new Set(new FormData(form).getAll('avoid'));
  preview.replaceChildren(element('span'));
  for(const [,label] of days)preview.append(element('span',label,'preview-day'));
  for(const [start,end,label] of periods) {
    preview.append(element('span',label,'preview-time'));
    for(const [day] of days) {
      const full=(start===360&&selected.has('early'))||(start===1080&&selected.has('late'))||(day==='S'&&selected.has('sat'))||(day==='Su'&&selected.has('sun'));
      const partial=customBlocks.some(b=>b.day===day&&b.start<end&&b.end>start);
      preview.append(element('span',undefined,`preview-slot${full||partial?' preview-blocked':''}`));
    }
  }
}
updatePreview();
form.addEventListener('change',updatePreview);
form.addEventListener('click',e=>{if(e.target.closest('#block-add, #time-blocks button'))queueMicrotask(updatePreview);});
request('/terms').then(({terms,current})=>{
  term.replaceChildren(); for(const [code,label] of Object.entries(terms))term.add(new Option(label,code,false,code===current));
  run.disabled=false;
}).catch(()=>{ statusBox.textContent='The live CRS feed is temporarily unavailable. Refresh to retry or open CRS to check listings directly.'; });
form.addEventListener('submit',async e=>{
  e.preventDefault(); results.replaceChildren(); results.hidden=true; document.getElementById('results-link').hidden=true; run.disabled=true; results.setAttribute('aria-busy','true');
  statusBox.textContent='Checking live CRS sections and RUPP ratings. The first run can take a moment.';
  try {
    const fields=new FormData(form); const input=Object.fromEntries(fields);
    input.ratings=form.elements.ratings.checked; input.avoid=fields.getAll('avoid'); input.blocks=customBlocks;
    const data=await request('/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    draw(data); statusBox.textContent=`Built ${data.schedules.length} ${data.schedules.length===1?'schedule':'schedules'}. Review the wish list before using CRS.`;
    results.focus();
  } catch(err) { statusBox.textContent=err.message; }
  finally { run.disabled=false; results.setAttribute('aria-busy','false'); }
});
