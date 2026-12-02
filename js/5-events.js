// ==========================================================
// 5-events.js - the Events section: one card per event (party, catering...)
//
// Event tips are kept apart from the day-by-day tips: they don't use busy levels.
// Each event's tips are split EQUALLY between the people on it. They show up in their
// own "Events" column in the week table, and in the report of the day the event was held.
//
// An event can have a time range (From / To). Once it has a Day and a time range, the
// people whose shifts that day overlap it are added automatically (see syncPeople).
//
// The section can be folded away (the "Events" heading is a button), and so can each
// event card (click its summary line). What's open or folded is remembered.
//
// Like 4-screen.js, buildEvents() rebuilds the cards only when the layout changes
// (an event or person added/removed). Typing just saves to st and calls update(),
// which refreshes each card's summary, result table and warnings through showEvents().
//
// Uses: DAYS, START, N, esc, key, tm, fromTm, dayOfDate (1), st, $(), okShift() (2),
//       eventSplit(), money() (3), buildNames() (4), CLOCK_ICON, openPicker() (4b), update() (6)
// Provides: newEvent(), syncPeople(), buildEvents(), showEvents()
// ==========================================================

// newEvent: a blank event (no name, date, day, time or tips, nobody on it yet), shown unfolded
const newEvent=()=>({name:'',date:'',day:null,s:null,e:null,pool:0,staff:[],open:true});

// evTime(ev): the event's time range as text, e.g. "18:00–21:00" ('' if it has none)
const evTime=ev=>ev.s!=null&&ev.e!=null?`${tm(ev.s)}–${tm(ev.e)}`:'';

// syncPeople(ev): add the people who work during the event to it.
// Needs a Day and a time range (From before To); otherwise nothing changes.
// "Working during the event" = their shift that day overlaps the event's time by at least
// a minute. People added this way are marked auto:true (shown as "from shifts"):
//   - anyone working then who isn't on the event yet is added
//   - auto-added people who no longer work then (the time or day changed) are taken off
//   - people added by hand are never removed, and nobody is added twice
// Returns true if the list of people changed.
function syncPeople(ev){
  if(ev.day===null||ev.s==null||ev.e==null||ev.e<=ev.s)return false;
  // working[k] = the name (as typed on the shift) of everyone whose shift overlaps the event
  const working={};
  st.days[ev.day].staff.forEach(p=>{const k=key(p.name||'');
    if(k&&okShift(p)&&Math.min(p.e,ev.e)-Math.max(p.s,ev.s)>1/120&&!working[k])working[k]=p.name.trim()});
  const before=ev.staff.length;let changed=false;
  ev.staff=ev.staff.filter(p=>!p.auto||working[key(p.name||'')]);
  if(ev.staff.length!==before)changed=true;
  const have=new Set(ev.staff.map(p=>key(p.name||'')));
  Object.entries(working).forEach(([k,name])=>{if(!have.has(k)){ev.staff.push({name,auto:true});changed=true}});
  return changed;
}

// evTbox(i, k, h, label): an event's From / To box (typed time, or the clock button)
const evTbox=(i,k,h,label)=>`<label>${label}<span class="tcell"><input class="time" data-ev-t="${k}" aria-label="Event ${label.toLowerCase()} time" value="${h==null?'':tm(h)}" placeholder="18:00" autocomplete="off" spellcheck="false"><button type="button" class="tpick" aria-label="Pick event ${label.toLowerCase()} time on a clock" title="Pick on a clock">${CLOCK_ICON}</button></span></label>`;

// buildEvents: draw every event card and attach what its boxes and buttons do.
// Each card is a fold-out (<details>): its summary line (filled by showEvents) shows the
// name, day, time, tips and number of people. Inside: name, date, day, From, To and tips
// boxes; the people ("from shifts" marks the ones added automatically); "Add person",
// "Add people working then" and "Remove event" buttons; a warning line; and a result
// table (filled by showEvents).
// data-ev = the event's position in st.events; data-f = which event field a box changes;
// data-ev-t = an event time box ("s" From / "e" To); data-j = a person's position on the event.
function buildEvents(){
  $('events').innerHTML=st.events.map((ev,i)=>`<details class="event" data-ev="${i}"${ev.open!==false?' open':''}>
    <summary><span class="evsum" id="evSum${i}"></span></summary>
    <div class="evgrid">
      <label class="evname">Event name<input data-f="name" value="${esc(ev.name)}" placeholder="e.g. Birthday party" autocomplete="off"></label>
      <label>Date<input type="date" data-f="date" value="${esc(ev.date)}"></label>
      <label>Day<select data-f="day"><option value="">—</option>${DAYS.map((x,k)=>`<option value="${k}"${ev.day===k?' selected':''}>${x}</option>`).join('')}</select></label>
      ${evTbox(i,'s',ev.s,'From')}
      ${evTbox(i,'e',ev.e,'To')}
      <label>Tips<input type="number" inputmode="decimal" min="0" step="0.01" data-f="pool" value="${esc(ev.pool)}"></label>
    </div>
    <p class="err" id="evTErr${i}" hidden></p>
    <h4>Split between</h4>
    ${ev.staff.map((p,j)=>`<div class="evp"><input aria-label="Name" list="names" data-j="${j}" value="${esc(p.name)}" placeholder="Name" autocomplete="off">${p.auto?'<span class="auto" title="Added because their shift overlaps the event">from shifts</span>':'<span></span>'}<button class="x" aria-label="Remove ${esc(p.name||'person')}" data-rmp="${j}">✕</button></div>`).join('')||'<p class="hint">Nobody added to this event yet. Set a Day and From / To to add the people working then, or add them by hand.</p>'}
    <div class="row"><button data-addp>Add person</button><button data-sync title="Add everyone whose shift that day overlaps the event's time">Add people working then</button><button data-rmev>Remove event</button></div>
    <p class="err" id="evErr${i}" hidden></p>
    <div class="tablewrap"><table>
      <thead><tr><th>Name</th><th>Share</th><th>Tips</th></tr></thead><tbody id="evRes${i}"></tbody>
    </table></div>
  </details>`).join('')||'<p class="hint">No events this week.</p>';
  $('events').querySelectorAll('.event').forEach(card=>{
    const i=+card.dataset.ev,ev=st.events[i];
    // Folding / unfolding a card is remembered
    card.addEventListener('toggle',()=>{ev.open=card.open;save()});
    // Event details (name, date, day, tips): save what's typed and recalculate.
    // Day = which day's report the event's tips are added to (0 = Mon ... 6 = Sun, or none).
    // Picking a date sets the Day to that date's weekday (it can still be changed after).
    // A new Day also re-checks who was working (the card is redrawn if that changed who's on it).
    card.querySelectorAll('[data-f]').forEach(el=>el.addEventListener('input',()=>{const f=el.dataset.f,dayBefore=ev.day;
      if(f==='day')ev.day=el.value===''?null:+el.value;else ev[f]=el.value;
      if(f==='date'){const g=dayOfDate(el.value);if(g!==null){ev.day=g;card.querySelector('[data-f="day"]').value=String(g)}}
      if(ev.day!==dayBefore&&syncPeople(ev)){buildEvents();update();return}
      update()}));
    // From / To boxes: read when you press Enter or leave the box, or set with the clock
    card.querySelectorAll('[data-ev-t]').forEach(el=>{
      el.addEventListener('change',()=>commitEvTime(i,el));
      el.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();commitEvTime(i,el)}});
      el.addEventListener('focus',()=>el.select())});
    card.querySelectorAll('.tpick').forEach(b=>b.addEventListener('click',()=>{const el=b.previousElementSibling;
      openPicker(el,{day:ev.day===null?null:st.days[ev.day],title:(el.dataset.evT==='s'?'From':'To')+' – '+(ev.name.trim()||'event'),commit:x=>commitEvTime(i,x)})}));
    // People on the event: save names as typed (editing an auto-added name makes it a hand-added
    // one, so it won't be taken off automatically); refresh name suggestions when leaving the box
    card.querySelectorAll('[data-j]').forEach(el=>{
      el.addEventListener('input',()=>{const p=ev.staff[+el.dataset.j];p.name=el.value;if(p.auto){p.auto=false;const tag=el.nextElementSibling;if(tag)tag.textContent=''}update()});
      el.addEventListener('blur',buildNames)});
    // ✕ next to a person: remove them from this event
    card.querySelectorAll('[data-rmp]').forEach(b=>b.addEventListener('click',()=>{ev.staff.splice(+b.dataset.rmp,1);buildEvents();update()}));
    // "Add person": add an empty name row and put the cursor in it
    card.querySelector('[data-addp]').addEventListener('click',()=>{ev.staff.push({name:''});buildEvents();update();
      const ins=$('events').querySelectorAll(`[data-ev="${i}"] [data-j]`);ins[ins.length-1].focus()});
    // "Add people working then": re-check the shifts (e.g. after shifts were changed), or say what's missing
    card.querySelector('[data-sync]').addEventListener('click',()=>{const t=$('evTErr'+i);
      if(ev.day===null||ev.s==null||ev.e==null){t.hidden=false;t.textContent='Choose a Day and fill in From and To first.';return}
      syncPeople(ev);buildEvents();update()});
    // "Remove event": asks first if anything was filled in (a name, people or tips)
    card.querySelector('[data-rmev]').addEventListener('click',()=>{
      if((ev.name||ev.staff.length||parseFloat(ev.pool))&&!confirm('Remove the event "'+(ev.name||'unnamed')+'"?'))return;
      st.events.splice(i,1);buildEvents();update()});
  });
  buildNames();
}

// commitEvTime(i, el): save what's in event i's From or To box.
//   - empty box: the time is cleared
//   - text that isn't a time: red outline and a message; the saved time stays as it was
//   - otherwise it's saved as hours, like shift times (times before 06:00 are after midnight;
//     a To time at or before From is taken as the next morning when that fits), the box is
//     tidied to HH:MM, and the people working then are added (see syncPeople)
function commitEvTime(i,el){const ev=st.events[i],k=el.dataset.evT,t=$('evTErr'+i),v=el.value.trim();
  if(v===''){ev[k]=null;el.classList.remove('bad');t.hidden=true;update();return}
  let h=fromTm(v);
  if(isNaN(h)){el.classList.add('bad');t.hidden=false;t.textContent=`Couldn't read "${el.value}" as a time. Type it like 18:00, 1800 or 6pm, or use the clock button.`;return}
  el.classList.remove('bad');t.hidden=true;
  if(k==='e'&&ev.s!=null&&h<=ev.s&&h+24<=START+N)h+=24;
  ev[k]=h;el.value=tm(h);
  if(syncPeople(ev)){buildEvents();update();return}
  update()}

// showEvents: fill in each event card's summary line, result table (name, share %, tips) and
// warning line, and the section's summary. Called from update() after every change.
// evs = the eventSplit() results from compute(), one list per event.
// Warnings: someone listed twice (counted once), a row with no name (gets nothing),
// tips entered with nobody to split them between (that money isn't paid out), tips
// with no Day chosen (they then only show in the week total, not in a day report), or a
// To time that isn't after From.
function showEvents(evs){
  let total=0;
  st.events.forEach((ev,i)=>{const tb=$('evRes'+i),err=$('evErr'+i);if(!tb)return;
    const list=evs[i],msgs=[],cents=Math.round(Math.max(0,parseFloat(ev.pool)||0)*100);total+=cents;
    // Summary line, e.g. "Birthday · Mon 18:00–21:00 · $90.00 · 3 people"
    $('evSum'+i).textContent=[ev.name.trim()||'Unnamed event',[ev.day===null?'':DAYS[ev.day],evTime(ev)].filter(Boolean).join(' '),
      '$'+money(cents),list.length+(list.length===1?' person':' people')].filter(Boolean).join(' · ');
    tb.innerHTML=list.map(x=>`<tr><td>${esc(x.name)}</td><td>${(100/list.length).toFixed(1)}%</td><td class="amt">${money(x.cents)}</td></tr>`).join('')
      ||'<tr><td colspan="3" style="color:var(--muted)">Add people to split this event\'s tips.</td></tr>';
    // ks = the matching keys of all names; dup = names that appear more than once
    const ks=ev.staff.map(p=>key(p.name||'')).filter(Boolean),dup=[...new Set(ks.filter((k,n)=>ks.indexOf(k)!==n))];
    if(dup.length)msgs.push('Listed twice: '+dup.join(', ')+'. They are counted once.');
    if(ev.staff.some(p=>!key(p.name||'')))msgs.push('Someone has no name, so they get no share.');
    if(cents>0&&!list.length)msgs.push('Tips entered but nobody to split them between.');
    if(cents>0&&ev.day===null)msgs.push('No day chosen, so these tips are only in the week total, not in a day report.');
    if(ev.s!=null&&ev.e!=null&&ev.e<=ev.s)msgs.push('"To" must be after "From".');
    err.hidden=!msgs.length;err.textContent=msgs.join(' ');
  });
  // Section summary next to the heading, e.g. "3 events · $240.00"
  const n=st.events.length;
  $('evSummary').textContent=n?`${n} event${n===1?'':'s'} · $${money(total)}`:'none yet';
}

// Folding the whole section: the "Events" heading is a button. Remembered in st.evClosed.
function showEvSection(){const closed=!!st.evClosed;$('evBody').hidden=closed;$('evToggle').setAttribute('aria-expanded',!closed)}
$('evToggle').addEventListener('click',()=>{st.evClosed=!st.evClosed;showEvSection();save()});
showEvSection();

// "Add event" button: add a new blank card at the bottom and put the cursor in its name box
$('addEvBtn').addEventListener('click',()=>{st.events.push(newEvent());buildEvents();update();
  const cards=$('events').querySelectorAll('.event');cards[cards.length-1].querySelector('[data-f="name"]').focus()});
