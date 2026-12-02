// ==========================================================
// 2-state.js - the saved data (st) and shortcuts for reading it
//
// All the numbers and names you type are kept in ONE object called st ("state").
// This file loads st from the browser when the page opens, repairs data saved by
// older versions of the page, and offers short helper functions so the other files
// don't have to repeat the same lookups.
//
// Uses: START, N, OPEN, CLOSE, empty() from 1-settings.js
// Provides: st, save(), $(), day(), okShift(), measure(), measureName(), hourly(), openVals(), sum(), dayTips(), weekTips()
// ==========================================================

// What st looks like:
// {
//   mode:     "day"  = each day's tips are split among that day's staff ("Pool per day")
//             "week" = all tips for the week are split in one go ("One pool for the week")
//   measure:  which hourly numbers decide how busy an hour was:
//             "spg"   = sales per game, as reported by the POS for each hour - the main option
//             "sales" = sales per hour
//             "tips"  = tips per hour
//   weekPool: the week's tip amount typed in (used for "One pool for the week" with SPG or sales)
//   split:    true/false - the "Share each hour among the people working it" checkbox
//   cur:      which day tab is selected, 0 = Mon ... 6 = Sun
//   days: 7 entries, Mon..Sun, each:
//     { pool:  that day's tip amount typed in (used for "Pool per day" with SPG or sales)
//       open:  first hour the place is open, e.g. 10 = 10:00
//       close: the hour it closes, e.g. 25 = 01:00 next day (see the hour grid in 1-settings.js)
//       sales: 24 numbers, sales per hour, one per slot of the hour grid
//       spg:   24 numbers, sales per game per hour, same layout
//       tips:  24 numbers, tips per hour, same layout
//       staff: [ { name, s = start time, e = end time }, ... ]  e.g. {name:"Ann", s:10.5, e:18}
//              Times are hours with a fraction for the minutes: 10.5 = 10:30, 18.75 = 18:45,
//              24.25 = 00:15 after midnight (see tm() / fromTm() in 1-settings.js)
//     }
//   evClosed: true when the Events section is folded away
//   events: [ { name, date, day = which day it was held (0 = Mon ... 6 = Sun, or null if not
//               chosen), s / e = its time range (From / To, as hours like shift times, or null),
//               pool = the event's tips, open = false when its card is folded,
//               staff: [ {name, auto = true if added because their shift overlaps the event} ] } ]
// }
// st is stored in the browser's localStorage (under the name 'tipsplit-week-v2'), so
// everything is still there after closing and reopening the page on the same device and
// browser. Nothing is sent anywhere.
let st;
// Read the saved week. JSON.parse turns the saved text back into an object. If the
// saved text is damaged, or the browser blocks storage, we just start with nothing.
try{st=JSON.parse(localStorage.getItem('tipsplit-week-v2'))}catch(e){st=null}
// Nothing saved yet, or the saved data doesn't look like a week (it must have 7 days):
// start with a blank week.
if(!st||!Array.isArray(st.days)||st.days.length!==7)st=empty();

// ---- Repairs for data saved by older versions of the page ----
// Saves from before SPG existed (no SPG lists and no games lists) switch to SPG, the new
// main option. Any measure that isn't one of the three known ones also becomes SPG.
if(!Array.isArray(st.days[0].spg)&&!Array.isArray(st.days[0].games)||!['spg','sales','tips'].includes(st.measure))st.measure='spg';
// For a short time SPG was worked out on the page from hourly sales and games. Those saves
// get their SPG numbers worked out once (sales ÷ games, 0 where there were no games), and
// the games lists are then removed; SPG is now typed in directly.
st.days.forEach(d=>{if(Array.isArray(d.games)){if(!Array.isArray(d.spg)&&Array.isArray(d.sales))d.spg=d.sales.map((s,i)=>d.games[i]>0?Math.round(s/d.games[i]*100)/100:0);delete d.games}});
// Before each day had its own opening hours, every day ran 10:00-01:00 and the hourly
// lists had 15 numbers, the first one being 10:00. Those days get the default hours,
// and their 15 numbers are moved into the right slots of the new 24-slot grid
// (10:00 is slot 10-START = 4, so the old first number goes into slot 4, and so on).
// Afterwards, any hourly list that is missing or the wrong length (e.g. no SPG list in
// saves from before SPG) is replaced with zeros, so the rest of the code can always count
// on 24 numbers.
st.days.forEach(d=>{
  if(d.open===undefined){d.open=OPEN;d.close=CLOSE;
    ['sales','tips'].forEach(k=>{const a=Array.isArray(d[k])?d[k]:[];d[k]=Array(N).fill(0);a.slice(0,15).forEach((v,i)=>d[k][10-START+i]=+v||0)})}
  ['spg','sales','tips'].forEach(k=>{if(!Array.isArray(d[k])||d[k].length!==N)d[k]=Array(N).fill(0)})});
// Data saved before events existed: start with no events.
if(!Array.isArray(st.events))st.events=[];
// Events used to have start/end times; they don't any more, so remove them.
st.events.forEach(ev=>{delete ev.start;delete ev.end});
// Events saved before they had a Day: take the day from their date (if they have one).
st.events.forEach(ev=>{if(!(ev.day>=0&&ev.day<=6))ev.day=dayOfDate(ev.date)});
// Events saved before they had a time range: no From / To yet.
st.events.forEach(ev=>{if(typeof ev.s!=="number")ev.s=null;if(typeof ev.e!=="number")ev.e=null});

// save: write st back to the browser. Called by update() after every change, so nothing
// typed is lost. Wrapped in try/catch because some browsers (private windows, blocked
// site data) refuse storage; the page still works then, it just won't remember.
const save=()=>{try{localStorage.setItem('tipsplit-week-v2',JSON.stringify(st))}catch(e){}};

// ---- Shortcuts ----
// $('x'): find the element on the page with id="x" (see index.html for the ids).
const $=id=>document.getElementById(id);
// day(): the day currently selected with the tabs.
const day=()=>st.days[st.cur];
// okShift(p): true if a shift makes sense, i.e. the end time is after the start time.
// Shifts that fail this get no hours, no points and a warning on screen.
const okShift=p=>p.e>p.s;
// measure(): "spg", "sales" or "tips" - what the hourly numbers mean. It is also the name
// of the matching list inside each day (d.spg, d.sales or d.tips), which hourly() uses.
const measure=()=>['sales','tips'].includes(st.measure)?st.measure:'spg';
// measureName(): the measure in words, for warnings, e.g. "no hourly sales per game entered"
const measureName=()=>({spg:'sales per game',sales:'sales',tips:'tips'})[measure()];
// hourly(d): the full 24-slot list for the current measure, e.g. d.spg.
// Changing a number in this list changes the saved data.
const hourly=d=>d[measure()];
// openVals(d): only the numbers inside that day's opening hours, as a new, shorter list.
// Position 0 is the first open hour. Example: open=10, close=25 -> 15 numbers,
// position 0 = 10:00-11:00 ... position 14 = 00:00-01:00.
const openVals=d=>hourly(d).slice(d.open-START,d.close-START);

// ---- How much money there is to split ----
// sum(list): add up a list of numbers. Anything that isn't a number counts as 0.
const sum=a=>a.reduce((x,y)=>x+(+y||0),0);
// dayTips(d): the tips to split for one day.
//   - Measuring by tips: the total of that day's hourly tips during opening hours
//     (the tip box on screen is then filled in automatically and can't be typed in).
//   - Measuring by SPG or sales: the amount typed into that day's tip box.
const dayTips=d=>measure()==='tips'?sum(d.tips.slice(d.open-START,d.close-START)):(parseFloat(d.pool)||0);
// weekTips(): the tips to split for "One pool for the week".
//   - Measuring by tips: all seven days' hourly tips added together.
//   - Measuring by SPG or sales: the amount typed into the week tip box.
const weekTips=()=>measure()==='tips'?sum(st.days.map(dayTips)):(parseFloat(st.weekPool)||0);
