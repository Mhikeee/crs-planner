const DAYS_OF_WEEK = [['M','Monday'],['T','Tuesday'],['W','Wednesday'],['Th','Thursday'],['F','Friday'],['S','Saturday'],['Su','Sunday']];

function clockLabel(minutes) {
  if (minutes === 1440) return 'Midnight (end of day)';
  const h = Math.floor(minutes / 60);
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function initTimeControls() {
  const day = document.getElementById('block-day');
  const start = document.getElementById('block-start');
  const end = document.getElementById('block-end');
  const list = document.getElementById('time-blocks');
  const note = document.getElementById('block-status');
  const add = document.getElementById('block-add');
  const blocks = [];
  for (const [key, label] of DAYS_OF_WEEK) day.add(new Option(label, key));
  for (let minute = 0; minute <= 1440; minute += 15) {
    if (minute !== 1440) start.add(new Option(clockLabel(minute), String(minute)));
    if (minute !== 0) end.add(new Option(clockLabel(minute), String(minute)));
  }
  start.value = '720'; end.value = '780';
  function paint() {
    list.replaceChildren();
    blocks.forEach((block, i) => {
      const label = `${DAYS_OF_WEEK.find(([key]) => key === block.day)[1]} ${clockLabel(block.start)}–${clockLabel(block.end)}`;
      const item = element('li', label, 'time-chip');
      const remove = element('button', '×');
      remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${label}`);
      remove.addEventListener('click', () => {
        blocks.splice(i, 1);
        paint(); note.textContent = 'Blocked time removed.';
        (list.querySelector('button') || document.querySelector('.custom-time summary')).focus();
      });
      item.append(remove); list.append(item);
    });
  }
  add.addEventListener('click', () => {
    const block = {day: day.value, start: Number(start.value), end: Number(end.value)};
    if (block.start >= block.end) { note.textContent = 'Choose an end time after the start time.'; end.focus(); return; }
    if (blocks.length >= 28) { note.textContent = 'You can add up to 28 blocks.'; return; }
    if (blocks.some(b => b.day === block.day && b.start === block.start && b.end === block.end)) {
      note.textContent = 'That time is already blocked.'; return;
    }
    blocks.push(block); paint(); note.textContent = 'Blocked time added.';
  });
  return blocks;
}

// Put simultaneous meetings side by side. Reuse lanes after a meeting ends.
function dayLanes(events) {
  const clusters = [];
  let cluster = {end: -1, lanes: [], events: []};
  for (const event of [...events].sort((a,b) => a.start - b.start || b.end - a.end || a.row.code.localeCompare(b.row.code))) {
    if (cluster.events.length && event.start >= cluster.end) {
      clusters.push(cluster); cluster = {end: -1, lanes: [], events: []};
    }
    let lane = cluster.lanes.findIndex(end => end <= event.start);
    if (lane < 0) lane = cluster.lanes.length;
    cluster.lanes[lane] = event.end;
    cluster.end = Math.max(cluster.end, event.end);
    cluster.events.push({...event, lane});
  }
  if (cluster.events.length) clusters.push(cluster);
  return clusters.flatMap(c => c.events.map(event => ({...event, lanes: c.lanes.length})));
}

function weeklyCalendar(data) {
  const panel = element('section', undefined, 'panel weekly-panel');
  panel.append(element('h2', 'Weekly timetable'));
  const picker = element('div', undefined, 'calendar-controls');
  picker.setAttribute('role', 'group'); picker.setAttribute('aria-label', 'Timetable view');
  const legend = element('div', undefined, 'calendar-legend');
  const explain = element('p', undefined, 'muted calendar-explain');
  const scroller = element('div', undefined, 'calendar-scroll');
  scroller.setAttribute('role', 'region'); scroller.setAttribute('aria-label', 'Weekly timetable calendar'); scroller.tabIndex = 0;
  const details = element('p', 'Select a class block for details.', 'calendar-details');
  details.setAttribute('role', 'status');
  const membership = new Map();
  data.schedules.forEach((rows, i) => rows.forEach(row => {
    if (!membership.has(row.code)) membership.set(row.code, []);
    membership.get(row.code).push(i + 1);
  }));
  const queue = new Map(data.queue.map((row, i) => [row.code, i + 1]));
  const existing = new Set(data.existing);
  const combined = [...new Map([...data.schedules.flat(), ...data.queue].map(row => [row.code,row])).values()];
  const allMeetings = combined.flatMap(row => row.meetings);
  const first = Math.min(360, ...allMeetings.map(m => Math.floor(m.start / 60) * 60));
  const last = Math.max(1200, ...allMeetings.map(m => Math.ceil(m.end / 60) * 60));
  const hourPixels = 49;
  const trackHeight = (last - first) / 60 * hourPixels;
  const position = time => (time - first) / 60 * hourPixels;
  const buttons = [];

  function paint(view) {
    buttons.forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === view)));
    const all = view === data.schedules.length;
    details.textContent = 'Select a class block for details.';
    explain.textContent = all ? 'All displayed plans and ranked wishes. Overlapping options are shown side by side; wishlist-only backups are amber.' :
      'One section per course in this plan. Shaded time is blocked by your preferences.';
    legend.replaceChildren();
    if (all) {
      data.schedules.forEach((_, i) => legend.append(element('span', `Schedule ${i+1}`, `legend-pill cal-plan-${i+1}`)));
      legend.append(element('span', 'Wishlist-only backup', 'legend-pill cal-backup'));
    } else {
      legend.append(element('span', `Schedule ${view+1}`, `legend-pill cal-plan-${view+1}`));
    }
    if (data.busy.length) legend.append(element('span', 'Blocked time', 'legend-pill cal-blocked'));
    const rows = all ? combined : data.schedules[view];
    const track = element('div', undefined, 'calendar-grid');
    const axis = element('div', undefined, 'calendar-column');
    axis.append(element('div', 'Time', 'calendar-day-label'));
    const times = element('div', undefined, 'calendar-axis');
    times.style.height = `${trackHeight}px`;
    for (let time = first; time < last; time += 60) {
      const tick = element('span', clockLabel(time).replace(':00', ''), 'calendar-tick');
      tick.style.top = `${position(time)}px`; times.append(tick);
    }
    axis.append(times); track.append(axis);
    const widths = [];
    for (const [key,label] of DAYS_OF_WEEK) {
      const column = element('div', undefined, 'calendar-column');
      const head = element('div', label, 'calendar-day-label');
      const day = element('div', undefined, 'calendar-track');
      day.style.height = `${trackHeight}px`;
      day.style.setProperty('--cal-hour', `${hourPixels}px`);
      for (const blocked of data.busy.filter(m => m.day === key && m.start < last && m.end > first)) {
        const busy = element('div', undefined, 'calendar-busy');
        const y = position(Math.max(first, blocked.start));
        busy.style.top = `${y}px`; busy.style.height = `${position(Math.min(last, blocked.end))-y}px`;
        busy.setAttribute('aria-hidden','true'); day.append(busy);
      }
      const events = dayLanes(rows.flatMap(row => row.meetings.filter(m => m.day === key).map(m => ({...m,row}))));
      widths.push(Math.max(88, Math.min(4, Math.max(1, ...events.map(event => event.lanes))) * 65));
      for (const {row,start,end,lane,lanes} of events) {
        const belongs = membership.get(row.code) || [];
        const color = all ? (belongs.length ? `cal-plan-${belongs[0]}` : 'cal-backup') : `cal-plan-${view+1}`;
        const time = `${clockLabel(start)}–${clockLabel(end)}`;
        const part = belongs.length ? `Schedule${belongs.length > 1 ? 's' : ''} ${belongs.join(', ')}` : 'Wishlist-only backup';
        const place = existing.has(row.code) ? 'Already in your CRS wishes' : `Wishlist #${queue.get(row.code)}`;
        const reserved = row.reserved > 0 ? ` · ${row.reserved} reserved for ${row.reserved_for.join(', ')}` : '';
        const desc = `${row.label} (${row.code}) · ${label} ${time} · ${part} · ${place}${reserved}`;
        const block = element('button', undefined, `calendar-event ${color}`);
        block.type = 'button'; block.title = desc; block.setAttribute('aria-label', desc); block.dataset.code = row.code;
        block.style.top = `${position(start)}px`; block.style.height = `${position(end)-position(start)}px`;
        block.style.left = `calc(${lane * 100 / lanes}% + 2px)`;
        block.style.width = `calc(${100 / lanes}% - 4px)`;
        block.append(element('strong',row.course),element('span',clockLabel(start),'event-time'));
        if (belongs.length && all) block.append(element('span', `Plan ${belongs.join('/')}`, 'event-tag'));
        else if (all) block.append(element('span', `Wish ${queue.get(row.code)}`, 'event-tag'));
        block.addEventListener('click', () => { details.textContent = desc; });
        day.append(block);
      }
      column.append(head,day); track.append(column);
    }
    track.style.gridTemplateColumns = `55px ${widths.map(width => `minmax(${width}px,1fr)`).join(' ')}`;
    scroller.replaceChildren(track); scroller.scrollLeft = 0;
  }

  [...data.schedules.map((_,i) => `Schedule ${i+1}`), 'Combined / Wishlist'].forEach((name,i) => {
    const button = element('button', name, 'calendar-view'); button.type = 'button';
    button.addEventListener('click', () => paint(i)); buttons.push(button); picker.append(button);
  });
  panel.append(picker,explain,legend,element('p','Swipe sideways to see the whole week.','calendar-swipe muted'),scroller,details);
  paint(0);
  return panel;
}
