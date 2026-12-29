"use strict";

const $ = id => document.getElementById(id);
const query = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const nf = new Intl.NumberFormat("ar-SA", { maximumFractionDigits: 2, numberingSystem:"arab" });
const tz = "Asia/Riyadh";
const dateOpts = { timeZone:tz, calendar:"gregory" };
const ymd = new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"});
const dayName = new Intl.DateTimeFormat("ar-SA",{...dateOpts,weekday:"short"});
const dateFull = new Intl.DateTimeFormat("ar-SA",{...dateOpts,weekday:"long",day:"numeric",month:"long"});
const monthName = new Intl.DateTimeFormat("ar-SA",{...dateOpts,month:"long",year:"numeric"});
const timeLocal = new Intl.DateTimeFormat("en-GB",{timeZone:tz,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const timeFmt = new Intl.DateTimeFormat("ar-SA",{timeZone:"UTC",hour:"numeric",minute:"2-digit",hour12:true});
const bookingDays = 28;
const dayMilliseconds = 86400000;
const weekdays = [["س","السبت"],["ح","الأحد"],["ن","الاثنين"],["ث","الثلاثاء"],["ر","الأربعاء"],["خ","الخميس"],["ج","الجمعة"]];
const now = new Date();
const midnight = new Date(ymd.format(now) + "T00:00:00+03:00");
const [hours, mins] = timeLocal.format(now).split(":").map(Number);
const currentMinute = hours * 60 + mins;
const money = cents => `<bdi>${nf.format(cents / 100)} ر.س</bdi>`;
const durationText = minutes => minutes < 60 ? nf.format(minutes) + " د" : nf.format(Math.floor(minutes / 60)) + " س" + (minutes % 60 ? " و" + nf.format(minutes % 60) + " د" : "");
const dateAt = n => new Date(midnight.getTime() + n * dayMilliseconds);
const timeAt = minute => timeFmt.format(new Date(Date.UTC(2026,0,1,0,minute)));
const twoDigits = n => String(n).padStart(2,"0");
const calendarIcon = '<svg class="day-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><rect x="4" y="6" width="16" height="14" rx="3"/><path d="M8 4v4m8-4v4M4 10h16"/></svg>';
const safe = value => String(value).replace(/[&<>"']/g,c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const similar = text => text.normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[إأآٱ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").replace(/ظفائر/g,"ضفائر").toLowerCase();
const motion = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let nextGuest = 1;
function newGuest() { return { id:nextGuest++, name:"", phone:"", specialist:"", items:[] }; }
const first = newGuest();
const state = {
  mode:"salon", branch:"west", people:[first], active:first.id, group:"parallel",
  day:null, week:0, period:"evening", time:null, category:"all", term:"", maxServices:8,
  maxTimes:9, code:"", offerIndex:0,
};
const sheet = $("sheet");
let activeSheet = "";
let sheetOpener = null;
let contextUndo = null;
let pendingConflict = null;
let toastTimer;
let confirmation = null;
let pickerDay = 0;
let pickerMonth = 0;
let editedPersonId = null;
let returnToReview = false;

const branch = () => branches.find(b => b.id === state.branch);
const home = () => state.mode === "home";
const guest = () => state.people.find(p => p.id === state.active);
const personById = id => state.people.find(p => p.id === Number(id));
const displayName = p => p.name || (p.id === 1 ? "أنا" : "الشخص " + nf.format(state.people.indexOf(p) + 1));
const barberName = p => branch().staff[Number(p.specialist)-1] ?? "أي حلاق متاح";
const itemCount = () => state.people.reduce((n,p) => n + p.items.length,0);
const guestDuration = p => p.items.reduce((n,item) => n + item.minutes,0);
const formatDate = () => state.day === null || state.time === null ? "" : dateFull.format(dateAt(state.day)) + " · " + timeAt(state.time);

function brandLabel(text) {
  if (!Object.hasOwn(brandLabels,text)) return safe(text);
  return `<span class="brand-ink ${brandLabels[text]}"><span class="brand-ink-text">${safe(text)}</span><span aria-hidden="true" class="brand-ink-image"></span></span>`;
}
function btn(action,value,label,cls,pressed,ariaLabel) {
  return `<button type="button" data-action="${action}" data-value="${safe(value)}" class="${cls}"${pressed == null ? "" : ` aria-pressed="${pressed}"`}${ariaLabel ? ` aria-label="${safe(ariaLabel)}"` : ""}>${Object.hasOwn(brandLabels,label) ? brandLabel(label) : label}</button>`;
}
function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  toastTimer = setTimeout(() => { $("toast").textContent = ""; },3500);
}
function alertBox(id,message,button) {
  const box = $(id);
  box.hidden = !message;
  box.innerHTML = message ? safe(message) + (button || "") : "";
}
function expireContextUndo() {
  if (!contextUndo) return;
  contextUndo = null;
  query('[data-action="undo-context"]')?.remove();
}
function animate(el,klass="enter") {
  if (!motion || !el) return;
  el.classList.remove(klass);
  requestAnimationFrame(() => el.classList.add(klass));
}
function totals() {
  const subtotal = state.people.reduce((n,p) => n + p.items.reduce((m,item) => m + item.cents,0),0);
  return {total:subtotal};
}
function prices() {
  return `<div class="price-line price-total"><span>الإجمالي المبدئي</span>${money(totals().total)}</div>`;
}
function offerEntry(offer) {
  return { id:offer.id, name:offer.name, label:"باقة", cents:offer.cents,
    minutes:offer.includes.reduce((n,id) => n + servicesById.get(id).minutes,0), includes:offer.includes };
}
function serviceEntry(service, option) {
  return { id:service.id, name:service.name, label:option.label, code:option.code, cents:option.cents,
    minutes:option.minutes, includes:service.id === "s9" ? ["s7","s6"] : [service.id] };
}
function conflictsFor(person,entry) {
  return person.items.filter(old => old.id === entry.id || old.includes.some(id => entry.includes.includes(id)));
}
function addEntry(entry,replace=false) {
  const person = guest();
  const clashes = conflictsFor(person,entry);
  if (clashes.length && !replace) {
    pendingConflict = entry;
    openConflict(clashes,entry);
    return false;
  }
  person.items = person.items.filter(item => !clashes.includes(item)).concat(entry);
  pendingConflict = null;
  afterCartChange();
  toast(person.id === 1 && !person.name ? "أُضيفت إلى حجزك." : "أُضيفت لـ " + displayName(person) + ".");
  return true;
}
function removeEntry(person,id) {
  person.items = person.items.filter(item => item.id !== id);
  afterCartChange();
}
function afterCartChange() {
  expireContextUndo();
  const before = state.time;
  refreshTime();
  renderGuests();
  renderOffers();
  renderCatalog();
  renderSchedule();
  renderSummary();
  animate($("mobile-total"),"pop");
  animate($("price"),"pop");
  if (activeSheet === "review") renderReview();
  if (before !== null && state.time === null) {
    alertBox("catalog-note","تغيّرت مدة حجزك. اختَر وقتًا جديدًا.");
  }
}
function currentContextEntries(previous) {
  let dropped = 0;
  let changedPrice = false;
  for (const p of state.people) {
    p.specialist = previous.branch === state.branch ? p.specialist : "";
    p.items = p.items.flatMap(entry => {
      if (offersById.has(entry.id)) {
        if (!home()) return [entry];
        dropped++;
        return [];
      }
      const original = servicesById.get(entry.id);
      const variants = serviceOptions(original,state.mode,state.branch);
      const match = variants.find(x => x.code === entry.code) ?? variants.find(x => x.label === entry.label)
        ?? (variants.length === 1 ? variants[0] : null);
      if (!match) { dropped++; return []; }
      if (match.cents !== entry.cents) changedPrice = true;
      return [serviceEntry(original,match)];
    });
  }
  return {dropped,changedPrice};
}
function switchContext(field,value) {
  if (state[field] === value) return;
  const previous = { branch:state.branch, mode:state.mode, people:structuredClone(state.people), time:state.time, active:state.active };
  state[field] = value;
  const {dropped,changedPrice} = currentContextEntries(previous);
  state.category = "all";
  state.maxServices = 8;
  state.offerIndex = 0;
  alertBox("catalog-note","");
  refreshTime();
  let note = "";
  if (dropped) note = `أُزيل ${nf.format(dropped)} من الاختيارات غير المتاحة بعد التغيير.`;
  if (changedPrice) note += (note ? " " : "") + "تحدّث سعر بعض الخدمات.";
  if (previous.time !== null && state.time === null) note += (note ? " " : "") + "اختَر وقتًا جديدًا.";
  contextUndo = note ? previous : null;
  alertBox("context-note",note,note ? btn("undo-context","","تراجع","") : "");
  renderAll();
}

function renderVisit() {
  $("visit-options").innerHTML = `<div class="visit-grid">
    <div><span class="field-label">مكان الزيارة</span><div class="segments" role="group" aria-label="مكان الزيارة">
    ${btn("mode","salon","في الصالون","",!home())}${btn("mode","home","في البيت","",home())}</div></div>
    <label><span class="field-label">${home() ? "الفرع المفضّل" : "الفرع"}</span><select id="branch" aria-label="الفرع">
    ${branches.map(b => `<option value="${b.id}" ${b.id === state.branch ? "selected" : ""}>${b.name}</option>`).join("")}</select></label></div>`;
  $("address").hidden = !home();
  if (home()) showHomeMap();
}
function offerStatus() {
  if (home()) return;
  const rail = $("offer-rail");
  const cards = all(".offer",rail);
  const firstLeft = cards[0]?.offsetLeft ?? 0;
  const limit = Math.max(rail.scrollWidth - rail.clientWidth,0);
  const current = Math.min(Math.abs(rail.scrollLeft),limit);
  const distances = cards.map(card => Math.min(Math.abs(firstLeft - card.offsetLeft),limit));
  const reachable = distances.filter((d,i) => i === 0 || d - distances[i-1] > 4);
  const index = reachable.reduce((nearest,d,i) => Math.abs(current-d) <= Math.abs(current-reachable[nearest]) ? i : nearest,0);
  state.offerIndex = index;
  const prev = query('[data-action="offer-prev"]');
  const next = query('[data-action="offer-next"]');
  if (prev) prev.disabled = current < 4;
  if (next) next.disabled = current >= limit - 4;
  const indicators = $("offer-indicators");
  const count = reachable.length > 1 ? reachable.length : 0;
  if (indicators.children.length !== count) {
    indicators.innerHTML = reachable.slice(0,count).map((_,i) =>
      `<button type="button" data-action="offer-index" data-value="${i}" aria-label="العرض ${nf.format(i+1)}"></button>`
    ).join("");
  }
  for (const [i,dot] of [...indicators.children].entries()) {
    const current = String(index === i);
    if (dot.getAttribute("aria-current") !== current) dot.setAttribute("aria-current",current);
  }
}
function steerOffer(index) {
  const rail = $("offer-rail");
  const cards = all(".offer",rail);
  if (!cards.length) return;
  const i = Math.max(0,Math.min(cards.length-1,index));
  rail.scrollTo({left:cards[i].offsetLeft - cards[0].offsetLeft,behavior:motion ? "smooth" : "instant"});
}
function renderOffers() {
  const rail = $("offer-rail");
  const offset = rail.scrollLeft;
  const person = guest();
  const picker = $("offers-for");
  picker.hidden = state.people.length === 1 || home();
  picker.innerHTML = picker.hidden ? "" : `<label>أضف الباقة لـ <select id="offer-guest" aria-label="الشخص الذي تضيف له الباقة">${state.people.map(p =>
    `<option value="${p.id}" ${p.id===state.active ? "selected" : ""}>${safe(displayName(p))}</option>`
  ).join("")}</select></label>`;
  if (home()) {
    $("offer-controls").innerHTML = "";
    $("offer-indicators").innerHTML = "";
    rail.classList.add("no-offers");
    rail.innerHTML = '<p class="promo-empty">عروض المتجر مخصّصة لزيارة الصالون. الخدمات المنزلية ظاهرة بالأسفل.</p>';
    return;
  }
  rail.classList.remove("no-offers");
  $("offer-controls").innerHTML = `${btn("offer-prev","","›","",null,"العرض السابق")}${btn("offer-next","","‹","",null,"العرض التالي")}`;
  rail.innerHTML = offers.map(o => {
    const selected = person.items.some(entry => entry.id === o.id);
    return `<article class="offer offer-${o.art}" aria-label="${safe(o.name)}">
      <div class="art" aria-hidden="true"></div>
      <span class="offer-savings">وفّر ${money(o.original-o.cents)}</span>
      <h3 class="offer-title">${brandLabel(o.name)}</h3>
      <p class="offer-description">${o.descriptor}</p>
      <p class="offer-validity">الصلاحية · ${nf.format(o.days)} ${o.days===3 ? "أيام" : "يومًا"}</p>
      <div class="offer-bottom"><div class="offer-price"><strong>${money(o.cents)}</strong><del>${money(o.original)}</del></div>
      ${btn("toggle-offer",o.id,selected ? "✓ أضيفت" : "أضف الباقة","primary",selected,(selected ? "أزل " : "أضف ") + o.name)}</div>
    </article>`;
  }).join("");
  rail.scrollLeft = offset;
  requestAnimationFrame(offerStatus);
}
function renderGuests() {
  const host = $("people");
  host.innerHTML = `<div class="people-head"><strong>الأشخاص</strong>
    ${state.people.length < 4 ? btn("add-guest","","+ أضف شخص","guest-tab add-person") : ""}</div>
    <div class="people-list" role="group" aria-label="الأشخاص في الحجز">
    ${state.people.map(person => {
      const name = displayName(person);
      const active = person.id === state.active;
      return `<div class="person-card ${active ? "person-active" : ""}" role="group" aria-label="${safe(name)}">
        <div class="person-line">
          ${btn("guest",person.id,`<span class="person-name">${safe(name)}</span><small>${nf.format(person.items.length)} اختيار</small>`,"person-services",active,"اختيار الخدمات لـ " + name)}
          ${btn("edit-guest",person.id,person.id === 1 ? "بياناتي" : "الاسم","person-details",null,"تعديل بيانات " + name)}
        </div>
        ${btn("choose-barber",person.id,`<span class="barber-field"><span>الحلاق</span><strong>${safe(barberName(person))}</strong></span><span class="barber-chevron" aria-hidden="true"></span>`,"person-barber",null,"اختيار حلاق لـ " + name + "، " + barberName(person))}
      </div>`;
    }).join("")}</div>`;
  renderQuickServices();
}
function renderQuickServices() {
  const person = guest();
  const choices = [["s0","حلاقة شعر"],home() ? ["s6","حلاقة ذقن"] : ["s3","تحديد الذقن"]];
  $("quick-services").innerHTML = `
    <div class="quick-head">
      <strong>${state.people.length > 1 ? "اختيار سريع لـ " + safe(displayName(person)) : "اختيار سريع"}</strong>
      ${btn("all-services","","كل الخدمات","quick-link")}
    </div>
    <div class="quick-grid">${choices.map(([id,name]) => {
      const service = servicesById.get(id);
      const option = serviceOptions(service,state.mode,state.branch)[0];
      if (!option) return "";
      const selected = person.items.some(item => item.id === id);
      const label = `<span><strong>${brandLabel(name)}</strong><small>${money(option.cents)} <span aria-hidden="true">·</span> ${durationText(option.minutes)}</small></span><span class="quick-mark" aria-hidden="true">${selected ? "✓" : "+"}</span>`;
      return btn("quick-service",id,label,"quick-choice",selected,(selected ? "أزل " : "أضف ") + service.name);
    }).join("")}</div>`;
}
function catalogAvailable() {
  return services.map(service => [service,serviceOptions(service,state.mode,state.branch)]).filter(([,opts]) => opts.length);
}
function renderCatalog() {
  const p = guest();
  const available = catalogAvailable();
  const filterRail = $("filters");
  const left = filterRail.scrollLeft;
  $("catalog-for").textContent = home() ? `${nf.format(available.length)} خدمة منزلية · ${branch().name}` : `${nf.format(available.length)} خدمة في ${branch().name}`;
  filterRail.innerHTML = [{id:"all",label:"الكل"},...categories].map(c => {
    const n = c.id === "all" ? available.length : available.filter(([service]) => service.category === c.id).length;
    return n ? btn("category",c.id,`${c.label} <small>${nf.format(n)}</small>`,"filter",c.id === state.category) : "";
  }).join("");
  filterRail.scrollLeft = left;
  const term = similar(state.term.trim());
  const matches = available.filter(([service]) => (state.category === "all" || service.category === state.category) &&
    (!term || similar(service.name + " " + categories.find(c => c.id === service.category).full).includes(term)));
  $("result-count").hidden = state.category === "all" && !term;
  $("result-count").textContent = `${nf.format(matches.length)} خدمة`;
  $("catalog").innerHTML = matches.slice(0,state.maxServices).map(([service,options]) => {
    const selected = p.items.find(item => item.id === service.id);
    const price = Math.min(...options.map(o => o.cents));
    const prefix = options.length > 1 ? "من " : "";
    const action = selected ? "select-chosen" : "select-service";
    const label = selected ? "✓ أضيفت" : options.length > 1 ? "اختر" : "+ أضف";
    return `<article class="service ${selected ? "chosen" : ""}">
    <div><h3>${brandLabel(service.name)}</h3><p class="meta">${durationText(selected?.minutes ?? service.minutes)}${selected?.label ? " · " + safe(selected.label) : ""}</p></div>
    <div class="service-bottom"><span class="service-price">${selected ? money(selected.cents) : prefix + money(price)}</span>
    ${btn(action,service.id,label,"secondary",Boolean(selected),(selected ? "إدارة " : "اختيار ") + service.name)}</div></article>`;
  }).join("") || '<p class="empty">ما حصلنا خدمة مطابقة. جرّب اسمًا أقصر أو اعرض كل الأقسام.</p>';
  $("catalog-more").innerHTML = matches.length > state.maxServices
    ? `<div class="show-more">${btn("more-services","","اعرض خدمات أكثر","secondary")}</div>` : "";
}
function plan() {
  const participants = state.people.filter(p => p.items.length);
  const separate = state.group === "sequential";
  const ends = Array(branch().staff.length).fill(0);
  const occupied = new Set();
  let next = 0;
  for (const p of participants) {
    const min = guestDuration(p);
    const chosen = Number(p.specialist) - 1;
    if (separate) {
      next += min;
    } else if (chosen >= 0) {
      if (occupied.has(chosen)) return {minutes:0,conflict:true};
      occupied.add(chosen);
      ends[chosen] = min;
    }
  }
  if (separate) return {minutes:next,conflict:false};
  for (const p of participants.filter(p => !p.specialist)) {
    const lane = ends.indexOf(0);
    if (lane < 0) return {minutes:0,conflict:true};
    ends[lane] = guestDuration(p);
  }
  return {minutes:Math.max(...ends),conflict:false};
}
function times(day=state.day,period=state.period) {
  const {minutes,conflict} = plan();
  if (conflict || !minutes || day === null) return [];
  const min = home() ? 9 * 60 : 0;
  const max = home() ? 22 * 60 : 24 * 60;
  const offset = day + (state.branch === "main" ? 1 : 0) + state.people.reduce((n,p) => n + Number(p.specialist),0);
  return Array.from({length:48},(_,i) => i*30).filter((t,i) =>
    (period === "morning" ? t < 720 : t >= 720) && t >= min && t + minutes <= max &&
    (day !== 0 || t > currentMinute + 15) && (i + offset) % 5 !== 0
  );
}
function suggestFirstDate() {
  if (state.day !== null || !plan().minutes) return;
  for (let day = state.week * 7; day < bookingDays; day++) {
    const period = ["morning","evening"].find(part => times(day,part).length);
    if (period) {
      state.day = day;
      state.week = Math.floor(day / 7);
      state.period = period;
      return;
    }
  }
}
function refreshTime() {
  if (state.time !== null && !times().includes(state.time)) state.time = null;
}
function timeTicket(minute) {
  const hour = Math.floor(minute / 60);
  const digits = twoDigits(hour % 12 || 12) + ":" + twoDigits(minute % 60);
  return btn("time",minute,
    `<span class="ticket-face" dir="ltr"><span aria-hidden="true">${hour < 12 ? "ص" : "م"}</span><bdi>${digits}</bdi></span>`,
    "time",state.time===minute,timeAt(minute));
}
function renderSchedule() {
  const {minutes,conflict} = plan();
  $("duration").textContent = conflict ? "خلّ المواعيد بالتتابع أو اختر حلاقًا مختلفًا لكل شخص." :
    minutes ? "مدة الزيارة " + durationText(minutes) : "";
  $("duration").hidden = !conflict && !minutes;
  $("group-timing").innerHTML = state.people.length > 1 ?
    `<div class="segments" role="group" aria-label="طريقة حجز الأشخاص">${btn("group","parallel","مع بعض","",state.group==="parallel")}${btn("group","sequential","وراء بعض","",state.group==="sequential")}</div>` : "";
  const start = state.week*7;
  const d = state.day !== null && Math.floor(state.day/7) === state.week ? state.day : start;
  $("month").textContent = monthName.format(dateAt(d));
  query('[data-action="open-calendar"]').setAttribute("aria-label","افتح تقويم " + monthName.format(dateAt(d)));
  query('[data-action="previous-week"]').disabled = state.week===0;
  query('[data-action="next-week"]').disabled = state.week===Math.floor((bookingDays-1)/7);
  const rail = $("days");
  const before = rail.scrollLeft;
  rail.innerHTML = Array.from({length:7},(_,i) => {
    const day = start + i;
    const date = dateAt(day);
    return btn("day",day,`${calendarIcon}<span>${day === 0 ? "اليوم" : dayName.format(date)}</span><strong>${nf.format(Number(ymd.format(date).slice(-2)))}</strong>`,"day",state.day===day,dateFull.format(date));
  }).join("");
  rail.scrollLeft = before;
  $("periods").innerHTML = btn("period","morning","صباح","",state.period==="morning") + btn("period","evening","مساء","",state.period==="evening");
  const options = times();
  $("slots").innerHTML = options.slice(0,state.maxTimes).map(timeTicket).join("") ||
    `<p class="empty">${conflict ? "الحلاق نفسه ما يقدر يستقبل شخصين في الوقت نفسه." : !minutes ? "أضف خدمة عشان نحسب الأوقات المناسبة." : state.day === null ? "اختَر يومًا لعرض أوقاته." : "ما فيه وقت مناسب في هالفترة. جرّب فترة أو يوم ثاني."}</p>`;
  $("time-more").innerHTML = options.length > state.maxTimes ? `<div class="show-more">${btn("more-times","","أوقات أكثر","secondary")}</div>` : "";
}
function chooseDay(day) {
  expireContextUndo();
  if (day !== state.day) state.time = null;
  const week = Math.floor(day/7);
  if (week !== state.week) $("days").scrollLeft = 0;
  state.week = week;
  state.day = day;
  state.maxTimes = 9;
  if (!times().length) {
    const other = state.period === "morning" ? "evening" : "morning";
    if (times(day,other).length) state.period = other;
  }
  renderSchedule();
  renderSummary();
  animate($("slots"));
}
function monthOf(day) {
  const [year,month] = ymd.format(dateAt(day)).split("-").map(Number);
  return year * 12 + month - 1;
}
function showCalendarPicker() {
  pickerDay = state.day ?? state.week * 7;
  const dayInView = Math.floor(pickerDay/7) === state.week ? pickerDay : state.week * 7;
  pickerMonth = monthOf(dayInView);
  renderCalendarPicker();
  query('.month-date[aria-pressed="true"]',sheet)?.focus({preventScroll:true});
}
function renderCalendarPicker() {
  const year = Math.floor(pickerMonth/12);
  const month = pickerMonth % 12;
  const first = Date.UTC(year,month,1);
  const today = Date.parse(ymd.format(midnight) + "T00:00:00Z");
  const offset = (first-today)/dayMilliseconds;
  const blanks = (new Date(first).getUTCDay()+1)%7;
  const total = new Date(Date.UTC(year,month+1,0)).getUTCDate();
  const previous = pickerMonth <= monthOf(0);
  const next = pickerMonth >= monthOf(bookingDays-1);
  const activeInMonth = monthOf(pickerDay) === pickerMonth;
  const dates = Array.from({length:total},(_,i) => {
    const day = offset+i;
    const number = nf.format(i+1);
    const dateLabel = dateFull.format(dateAt(day));
    if (day < 0 || day >= bookingDays) {
      return `<button type="button" class="month-date" disabled aria-label="${safe(dateLabel)}">${number}</button>`;
    }
    return btn("calendar-select",day,number,day===0 ? "month-date month-today" : "month-date",day===pickerDay,dateLabel);
  }).join("");
  const monthLabel = monthName.format(dateAt(offset));
  openSheet("calendar","التقويم","",`
    <div class="month-picker-head">
      <h3 id="picker-month" tabindex="-1" aria-live="polite">${monthLabel}</h3>
      <div class="month-navigation">
        <button type="button" data-action="calendar-shift" data-value="-1" aria-label="الشهر السابق" ${previous ? "disabled" : ""}>‹</button>
        <button type="button" data-action="calendar-shift" data-value="1" aria-label="الشهر التالي" ${next ? "disabled" : ""}>›</button>
      </div>
    </div>
    <div class="month-weekdays">${weekdays.map(([short,name])=>`<span aria-label="${name}">${short}</span>`).join("")}</div>
    <div class="month-grid" role="group" aria-labelledby="picker-month">
      ${'<span aria-hidden="true"></span>'.repeat(blanks)}${dates}
    </div>`,
    `<button type="button" class="primary month-apply" data-action="calendar-apply" ${activeInMonth ? "" : "disabled"}>${brandLabel("اختر اليوم")}</button>
    ${btn("close-sheet","","إغلاق","month-close")}`);
}
function missingDetails() {
  return state.people.find(p => !p.items.length);
}
function advanceTarget() {
  if (home() && (!$("area").value.trim() || !$("house").value.trim() || !homePoint)) return ["visit","أكمل عنوان الزيارة"];
  if (missingDetails()) return ["items",itemCount() ? "أضف خدمات الأشخاص" : "اختَر خدماتك"];
  if (state.time === null) return ["schedule","اختَر اليوم والوقت"];
  if (confirmation?.key === bookingKey()) return ["confirmation","عرض الطلب"];
  return ["review","راجع الحجز"];
}
function bookingKey() {
  const address = home() ? [$("area").value.trim(),$("house").value.trim(),homePoint] : [];
  return JSON.stringify([state.mode,state.branch,state.day,state.time,state.group,state.people,state.code,address]);
}
function renderSummary() {
  $("summary-location").textContent = (home() ? "زيارة في البيت" : branch().name) + " · " + (state.people.length===1 ? "شخص واحد" : nf.format(state.people.length) + " أشخاص");
  $("summary-items").innerHTML = state.people.flatMap(p => p.items.map(item =>
    `<div class="summary-entry"><div><strong>${safe(item.name)}</strong>${state.people.length > 1 || item.label ? `<small>${safe(state.people.length > 1 ? displayName(p) : "")}${state.people.length > 1 && item.label ? " · " : ""}${safe(item.label)}</small>` : ""}</div>
    <div>${money(item.cents)}${btn("remove-item",`${p.id}:${item.id}`,"×","",null,"إزالة " + item.name)}</div></div>`
  )).join("") || '<p class="empty">أضف خدمة أو باقة عشان تظهر تفاصيل حجزك.</p>';
  $("summary-time").textContent = formatDate() || "الموعد لسه ما تحدد.";
  $("price").innerHTML = prices();
  $("mobile-total").innerHTML = money(totals().total);
  for (const button of all(".main-action")) button.innerHTML = brandLabel(advanceTarget()[1]);
}
function renderAll() {
  renderVisit();
  renderGuests();
  renderOffers();
  renderCatalog();
  renderSchedule();
  renderSummary();
}
function into(id) {
  const section = $(id);
  const near = Math.abs(section.getBoundingClientRect().top) < window.innerHeight;
  const heading = $(section.getAttribute("aria-labelledby"));
  heading.tabIndex = -1;
  heading.focus({preventScroll:true});
  section.scrollIntoView({block:"start",behavior:motion && near ? "smooth" : "instant"});
}
function openSheet(kind,title,subtitle,body,footer="") {
  if (!sheet.open) sheetOpener = document.activeElement;
  const changedView = kind !== activeSheet;
  activeSheet = kind;
  sheet.dataset.view = kind;
  $("sheet-title").innerHTML = brandLabel(title);
  $("sheet-subtitle").textContent = subtitle;
  $("sheet-content").innerHTML = body;
  $("sheet-footer").innerHTML = footer;
  if (!sheet.open) sheet.showModal();
  if (changedView) sheet.scrollTop = 0;
}
function pickService(service,chosen) {
  const options = serviceOptions(service,state.mode,state.branch);
  if (!options.length) return;
  if (options.length===1 && !chosen) return addEntry(serviceEntry(service,options[0]));
  const person = guest();
  const current = person.items.find(item => item.id===service.id);
  openSheet("service",service.name,"الخدمة لـ " + displayName(person),options.map(opt =>
    btn("service-option",service.id + ":" + opt.code,`<span>${safe(opt.label || (home() ? "في البيت" : "في الصالون"))}<small>${durationText(opt.minutes)}</small></span>${money(opt.cents)}`,"sheet-choice",current?.code===opt.code)
  ).join(""),current ? btn("remove-item",`${person.id}:${service.id}`,"إزالة الخدمة","primary") : "");
}
function openConflict(clashes,entry) {
  openSheet("conflict","فيه خدمة مكررة","تحتوي الإضافة على خدمة موجودة في حجز هذا الشخص.",
    `<div class="review-block"><h3>اختيارك الحالي</h3><p>${clashes.map(x => safe(x.name)).join("، ")}</p></div>
    <div class="review-block"><h3>الاختيار الجديد</h3><p>${safe(entry.name)} · ${money(entry.cents)}</p></div>`,
    btn("confirm-replace","","استبدل الاختيار","primary"));
}
function editGuest(p) {
  if (!p) return;
  editedPersonId = p.id;
  returnToReview = activeSheet === "review";
  const owner = p.id === 1;
  openSheet("guest",owner ? "بياناتي" : "اسم الشخص",owner ? "" : displayName(p),
    `<form id="guest-form" class="person-form" method="dialog">
      <label for="guest-name">الاسم <small>اختياري</small></label>
      <input id="guest-name" name="name" maxlength="60" value="${safe(p.name)}" placeholder="الاسم" autocomplete="${owner ? "section-owner name" : "off"}">
      ${owner ? `<label for="guest-phone">رقم الجوال <small>اختياري</small></label>
      <input id="guest-phone" type="tel" name="tel" inputmode="tel" dir="ltr" maxlength="25" value="${safe(p.phone)}" placeholder="05XXXXXXXX" autocomplete="section-owner tel" aria-describedby="phone-help">
      <p id="phone-help">استخدم رقم حسابك في SpaSuit للولاء عند الحجز الفعلي.</p>
      <p id="phone-error" class="person-error" role="alert" hidden></p>
      <a class="person-account" href="https://spasuit.app/o/nahtandmore/auth/login" target="_blank" rel="noopener">تسجيل الدخول إلى SpaSuit</a>` : ""}
      <button class="primary" type="submit">حفظ البيانات</button>
    </form>`,!owner ? btn("remove-guest-prompt","","إزالة هذا الشخص","secondary") : "");
}
function openBarberPicker(p) {
  if (!p) return;
  editedPersonId = p.id;
  returnToReview = activeSheet === "review";
  openSheet("barber","اختر الحلاق",displayName(p) + " · " + branch().name,
    `<div class="barber-list" role="group" aria-label="الحلاقون">
      ${["أي حلاق متاح",...branch().staff].map((name,i) => {
        const value = i ? String(i) : "";
        return btn("assign-barber",value,`<span>${safe(name)}</span><span class="barber-choice-mark" aria-hidden="true"></span>`,"barber-choice",p.specialist===value);
      }).join("")}
    </div>`);
}
function normalizePhone(raw) {
  const arabic = "٠١٢٣٤٥٦٧٨٩";
  const persian = "۰۱۲۳۴۵۶۷۸۹";
  const phone = raw.replace(/[٠-٩۰-۹]/g,digit => String(arabic.includes(digit) ? arabic.indexOf(digit) : persian.indexOf(digit)))
    .replace(/[\s().-]/g,"").replace(/^00/,"+");
  if (/^0?5\d{8}$/.test(phone)) return "+966" + phone.replace(/^0/,"");
  if (/^\+?9665\d{8}$/.test(phone)) return phone.startsWith("+") ? phone : "+" + phone;
  return /^\+(?!966)[1-9]\d{6,14}$/.test(phone) ? phone : "";
}
function applyPersonChange(p,action) {
  const previousTime = state.time;
  expireContextUndo();
  refreshTime();
  renderGuests();
  renderOffers();
  renderSchedule();
  renderSummary();
  if (returnToReview) renderReview();
  else {
    sheet.close();
    query(`[data-action="${action}"][data-value="${p.id}"]`)?.focus({preventScroll:true});
  }
  if (previousTime !== null && state.time === null) {
    toast("تغيّر التوفّر. اختَر موعدًا جديدًا.");
  }
}
function renderReview(couponMessage="") {
  const val = query("#coupon-input")?.value ?? state.code;
  const { total } = totals();
  const hasDate = Boolean(formatDate());
  const [target,actionLabel] = advanceTarget();
  const address = [ $("area").value.trim(),$("house").value.trim() ? "مبنى " + $("house").value.trim() : "" ].filter(Boolean).map(safe).join("، ");
  openSheet("review","مراجعة الحجز","",`
    <div class="review-block"><div class="split"><h3>${home() ? "زيارة في البيت" : "زيارة في الصالون"}</h3>${btn("review-edit","visit","تعديل","")}</div>
    <p>${branch().name}${home() && address ? " · " + address : ""}</p>
    ${home() && homePoint ? `<a class="review-pin" href="${safe(googlePin(homePoint))}" target="_blank" rel="noopener">عرض موقع البيت</a>` : ""}</div>
    <div class="review-block"><div class="split"><h3>الموعد المفضّل</h3>${btn("review-edit","schedule","تعديل","")}</div>
    <p>${hasDate ? formatDate() : "ما اخترت الوقت بعد"}${hasDate && state.people.length > 1 ? " · " + (state.group === "parallel" ? "في نفس الوقت" : "بالتتابع") : ""}</p></div>
    <div class="review-block"><div class="split"><h3>بيانات صاحب الحجز</h3>${btn("edit-guest",1,"تعديل","")}</div>
      <p>${state.people[0].name ? safe(state.people[0].name) : "الاسم اختياري"}${state.people[0].phone ? ` · <bdi dir="ltr">•••${safe(state.people[0].phone.slice(-4))}</bdi>` : ""}</p></div>
    ${state.people.map(p => `<div class="review-block"><div class="split"><h3>${safe(displayName(p))}</h3>${btn("review-guest",p.id,"تعديل الخدمات","")}</div>
      <div class="split"><p>الحلاق · ${safe(barberName(p))}${p.items.length ? " · " + durationText(guestDuration(p)) : ""}</p>
      ${btn("choose-barber",p.id,"تغيير الحلاق","",null,"تغيير حلاق " + displayName(p))}</div>
      ${p.items.length ? `<ul class="review-items">${p.items.map(i => `<li><span>${safe(i.name)}${i.label ? " · " + safe(i.label) : ""}</span>${money(i.cents)}</li>`).join("")}</ul>` : "<p>ما أضفت خدمات لهذا الشخص.</p>"}
    </div>`).join("")}
    <form class="coupon" id="coupon-form"><label for="coupon-input">كود الخصم</label>
      <div class="coupon-controls"><input id="coupon-input" dir="ltr" maxlength="25" placeholder="اختياري" value="${safe(val)}" autocomplete="off"><button class="secondary" type="submit">حفظ</button></div>
      ${couponMessage ? `<p class="coupon-note" role="status">${safe(couponMessage)}</p>` : ""}
    </form>`,
    `<div class="review-footer"><div><small>الإجمالي المبدئي</small><strong>${money(total)}</strong></div>
    ${target === "review" ? btn("confirm-booking","","متابعة الطلب","primary") : btn("advance","",actionLabel,"primary")}</div>`);
}
function renderConfirmation() {
  const {reference,date,location,reviewUrl,nextUrl,requestText} = confirmation;
  const contactHelp = requestText ? "موقع البيت ضمن تفاصيل الطلب." : "كمّل الحجز في SpaSuit لتأكيد موعدك.";
  openSheet("confirmation","تم تجهيز طلبك","",`
    <div class="confirmation-reference">
      ${requestText ? `<span>مرجع الطلب</span><strong><bdi dir="ltr">${reference}</bdi></strong>` : ""}
      <p class="confirmation-details">${safe(date)}<br>${safe(location)}</p>
    </div>
    <p class="confirmation-contact">${contactHelp}</p>
    <a class="confirmation-rating" href="${safe(reviewUrl)}" target="_blank" rel="noopener">
      <span aria-hidden="true">☆</span> قيّمنا على Google Maps
    </a>`,
    `<div class="confirmation-actions">
      ${requestText ? btn("copy-request","","نسخ تفاصيل الطلب","primary") : `<a class="primary" href="${safe(nextUrl)}" target="_blank" rel="noopener">متابعة الحجز في SpaSuit</a>`}
      ${btn("close-sheet","","إغلاق","secondary")}
    </div>`);
  $("sheet-title").tabIndex = -1;
  $("sheet-title").focus({preventScroll:true});
}
function homeRequest(reference,date) {
  const owner = state.people[0];
  return [
    "طلب زيارة منزلية · نحته وأكثر",
    "مرجع الطلب: " + reference,
    "الفرع: " + branch().name,
    "الموعد المفضّل بتوقيت الرياض: " + date,
    "الحي: " + $("area").value.trim(),
    "رقم البيت: " + $("house").value.trim(),
    "موقع البيت: " + googlePin(homePoint),
    owner.phone && "جوال التواصل: " + owner.phone,
    state.people.length > 1 && "ترتيب الزيارة: " + (state.group === "parallel" ? "في نفس الوقت" : "بالتتابع"),
    ...state.people.map(p => displayName(p) + " · " + barberName(p) + "\n" + p.items.map(i => i.name + (i.label ? " · " + i.label : "")).join("، ")),
    state.code && "كود الخصم: " + state.code,
    "الإجمالي المبدئي: " + (totals().total / 100).toFixed(2) + " ر.س"
  ].filter(Boolean).join("\n");
}
function confirmBooking() {
  if (activeSheet !== "review") return;
  refreshTime();
  const target = advanceTarget()[0];
  if (target !== "review") return jump(target);
  const random = crypto.getRandomValues(new Uint32Array(1))[0];
  const reference = "NH-" + random.toString(36).toUpperCase().padStart(7,"0");
  const date = formatDate();
  const requestText = home() ? homeRequest(reference,date) : "";
  confirmation = {
    reference,
    key: bookingKey(),
    date,
    location: home() ? "زيارة في البيت · " + branch().name : branch().name,
    reviewUrl: "https://search.google.com/local/writereview?placeid=" + encodeURIComponent(branch().googlePlaceId),
    requestText,
    nextUrl: "https://spasuit.app/o/nahtandmore/book" + (state.branch === "main" ? "?branch=br-2" : ""),
  };
  renderSummary();
  renderConfirmation();
}
function jump(target) {
  if (target === "review") return renderReview();
  if (target === "confirmation") return renderConfirmation();
  if (sheet.open) sheet.close();
  if (target === "items") {
    const missing = missingDetails();
    if (missing) state.active = missing.id;
    renderGuests();
    renderOffers();
    renderCatalog();
  }
  if (target === "schedule") {
    suggestFirstDate();
    renderSchedule();
  }
  into(target);
  if (target === "visit" && home()) {
    const missing = !$("area").value.trim() ? "area" : !$("house").value.trim() ? "house" : !homePoint ? "locate-home" : "";
    if (missing) $(missing).focus({preventScroll:true});
  }
}
function dispatch(button) {
  const {action,value} = button.dataset;
  switch(action) {
    case "advance": jump(advanceTarget()[0]); return;
    case "open-review": if (advanceTarget()[0] === "confirmation") renderConfirmation(); else renderReview(); return;
    case "confirm-booking": confirmBooking(); return;
    case "locate-home": locateHome(); return;
    case "set-map-center": {
      const center = homeMap?.getCenter().wrap();
      if (center) setHomePoint(center.lat,center.lng);
      return;
    }
    case "set-coordinates": setCoordinateInput(); return;
    case "copy-request":
      if (navigator.clipboard && confirmation?.requestText) {
        navigator.clipboard.writeText(confirmation.requestText)
          .then(() => toast("تم نسخ تفاصيل الطلب."))
          .catch(() => toast("تعذّر نسخ تفاصيل الطلب."));
      }
      return;
    case "open-calendar": showCalendarPicker(); return;
    case "calendar-shift": {
      pickerMonth += Number(value);
      renderCalendarPicker();
      const button = query(`[data-action="calendar-shift"][data-value="${value}"]:enabled`,sheet);
      (button ?? $("picker-month")).focus({preventScroll:true});
      return;
    }
    case "calendar-select": {
      pickerDay = Number(value);
      for (const date of all('[data-action="calendar-select"]',sheet)) {
        date.setAttribute("aria-pressed",String(Number(date.dataset.value)===pickerDay));
      }
      query('[data-action="calendar-apply"]',sheet).disabled = false;
      return;
    }
    case "calendar-apply":
      if (monthOf(pickerDay) !== pickerMonth) return;
      sheet.close();
      chooseDay(pickerDay);
      query('.day[aria-pressed="true"]')?.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
      return;
    case "all-services": into("items"); return;
    case "quick-service":
      if (guest().items.some(item => item.id===value)) removeEntry(guest(),value);
      else pickService(servicesById.get(value),false);
      return;
    case "close-sheet": sheet.close(); return;
    case "review-edit": sheet.close(); into(value); return;
    case "review-guest": sheet.close(); state.active=Number(value); renderGuests(); renderOffers(); renderCatalog(); into("items"); return;
    case "mode":
      switchContext("mode",value);
      if (home()) locateHomeAutomatically();
      return;
    case "undo-context":
      if (!contextUndo) return;
      Object.assign(state,contextUndo,{category:"all",maxServices:8,offerIndex:0});
      contextUndo=null; alertBox("context-note",""); renderAll(); return;
    case "offer-prev": steerOffer(state.offerIndex-1); return;
    case "offer-next": steerOffer(state.offerIndex+1); return;
    case "offer-index": steerOffer(Number(value)); return;
    case "toggle-offer":
      if (guest().items.some(i => i.id===value)) removeEntry(guest(),value);
      else addEntry(offerEntry(offersById.get(value)));
      return;
    case "guest":
      state.active=Number(value); renderGuests(); renderOffers(); renderCatalog(); animate($("catalog")); return;
    case "add-guest": {
      expireContextUndo();
      const p=newGuest();
      state.people.push(p); state.active=p.id; renderGuests(); renderOffers(); renderCatalog(); renderSchedule(); renderSummary();
      query('[data-action="guest"][data-value="'+p.id+'"]')?.scrollIntoView({inline:"nearest",block:"nearest"});
      return;
    }
    case "edit-guest": editGuest(personById(value)); return;
    case "choose-barber": openBarberPicker(personById(value)); return;
    case "assign-barber": {
      const p = personById(editedPersonId);
      if (!p || (value && !branch().staff[Number(value)-1])) return;
      p.specialist=value;
      applyPersonChange(p,"choose-barber"); return;
    }
    case "remove-guest-prompt": {
      const p = personById(editedPersonId);
      if (!p || p.id === 1) return;
      openSheet("remove-guest","إزالة " + displayName(p),"تُزال الخدمات المختارة لهذا الشخص من حجزك.",
        "",btn("confirm-remove-guest","","إزالة الشخص","primary"));
      return;
    }
    case "confirm-remove-guest": {
      const p = personById(editedPersonId);
      if (!p || p.id === 1) return;
      state.people = state.people.filter(person => person.id!==p.id);
      if (state.active === p.id) state.active=state.people[0].id;
      sheet.close(); afterCartChange(); return;
    }
    case "category":
      state.category=value; state.maxServices=8; alertBox("catalog-note",""); renderCatalog(); animate($("catalog")); return;
    case "more-services": state.maxServices+=8; renderCatalog(); return;
    case "select-service": pickService(servicesById.get(value),false); return;
    case "select-chosen": pickService(servicesById.get(value),true); return;
    case "service-option": {
      const [id,code]=value.split(":");
      const service=servicesById.get(id);
      const opt=serviceOptions(service,state.mode,state.branch).find(o => o.code===code);
      if (!opt) return;
      const current=guest().items.find(i => i.id===id);
      if (current?.code===code) { sheet.close(); return; }
      if (addEntry(serviceEntry(service,opt),Boolean(current))) sheet.close();
      return;
    }
    case "confirm-replace": {
      const next=pendingConflict;
      if (next && addEntry(next,true)) sheet.close();
      return;
    }
    case "remove-item": {
      const [personId,id]=value.split(":");
      if (activeSheet!=="review" && sheet.open) sheet.close();
      const p=state.people.find(p => p.id===Number(personId));
      if (p) removeEntry(p,id);
      return;
    }
    case "group": expireContextUndo(); state.group=value; refreshTime(); renderSchedule(); renderSummary(); return;
    case "previous-week": state.week--; $("days").scrollLeft=0; renderSchedule(); animate($("days")); return;
    case "next-week": state.week++; $("days").scrollLeft=0; renderSchedule(); animate($("days")); return;
    case "day": chooseDay(Number(value)); return;
    case "period":
      expireContextUndo();
      if (value!==state.period) state.time=null;
      state.period=value; state.maxTimes=9; renderSchedule(); renderSummary(); animate($("slots")); return;
    case "more-times": state.maxTimes+=9; renderSchedule(); return;
    case "time": expireContextUndo(); state.time=Number(value); renderSchedule(); renderSummary(); animate($("summary-time"),"pop"); return;
  }
}
document.addEventListener("click", event => {
  const button=event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  const key=button.dataset.action;
  const selectors = button.dataset.value;
  const keyboard=event.detail===0;
  dispatch(button);
  if (keyboard && !button.isConnected && !sheet.open) {
    const next=all('button[data-action="'+key+'"]').find(b => b.dataset.value===selectors);
    if (!next?.disabled) next?.focus({preventScroll:true});
  }
});
document.addEventListener("change", event => {
  if (event.target.id==="branch") switchContext("branch",event.target.value);
  if (event.target.id==="offer-guest") {
    state.active=Number(event.target.value);
    renderGuests(); renderOffers(); renderCatalog();
    $("offer-guest")?.focus({preventScroll:true});
  }
});
document.addEventListener("input",event => {
  if (event.target.id==="search") {
    state.term=event.target.value;
    state.maxServices=8;
    state.category="all";
    renderCatalog();
  }
  if (["area","house"].includes(event.target.id)) renderSummary();
});
document.addEventListener("submit",event => {
  if (event.target.id==="guest-form") {
    event.preventDefault();
    const p = personById(editedPersonId);
    if (!p) return;
    const enteredPhone = $("guest-phone")?.value.trim() ?? "";
    const phone = normalizePhone(enteredPhone);
    if (enteredPhone && !phone) {
      $("phone-error").textContent = "أدخل رقم جوال صحيحًا، أو اتركه فارغًا.";
      $("phone-error").hidden = false;
      $("guest-phone").setAttribute("aria-invalid","true");
      $("guest-phone").focus();
      return;
    }
    p.name = $("guest-name").value.trim();
    p.phone = phone;
    applyPersonChange(p,"edit-guest");
  }
  if (event.target.id==="coupon-form") {
    event.preventDefault();
    const code=$("coupon-input").value.trim().toUpperCase();
    state.code=code;
    renderSummary();
    renderReview(code ? "حُفظ الكود للتحقق عند إكمال الطلب." : "أُزيل الكود.");
  }
});
sheet.addEventListener("close",() => {
  activeSheet="";
  pendingConflict=null;
  if (sheetOpener?.isConnected) sheetOpener.focus({preventScroll:true});
});
$("offer-rail").addEventListener("scroll",offerStatus,{passive:true});
new ResizeObserver(offerStatus).observe($("offer-rail"));
renderAll();
