/* Rumo do João — app instalável (PWA).
   Os dados ficam no repositório privado jomaahh/rumo-dados, arquivo data.json.
   O celular lê e grava usando um token do GitHub guardado só neste aparelho. */

const CFG = {
  owner: "jomaahh",
  repo: "Rumo-dados",
  file: "data.json",
  branch: "main",
  calendar: "cal.ics"
};
const API = `https://api.github.com/repos/${CFG.owner}/${CFG.repo}/contents/`;
const AREAS = { estudo: "Estudo", academia: "Academia", unipass: "Unipass", pessoal: "Pessoal", sono: "Sono" };
const AVISOS = { "": "Sem aviso", "0": "Na hora", "15": "15 min antes", "30": "30 min antes", "60": "1 h antes", "120": "2 h antes" };
const ICON = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-10"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="13" height="13"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>'
};

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
function el(t, c, txt) { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; }
function ymd(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function parse(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); }
const today = () => ymd(new Date());
function fmtDay(s, opt) { return parse(s).toLocaleDateString("pt-BR", opt || { weekday: "long", day: "numeric", month: "long" }); }
function toast(m) { document.querySelectorAll(".toast").forEach(t => t.remove()); const t = el("div", "toast", m); document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
const store = {
  get(k, d) { try { const v = localStorage.getItem("rumo:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("rumo:" + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem("rumo:" + k); } catch (e) {} }
};
function b64encode(str) {
  const bytes = new TextEncoder().encode(str); let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b) { const bin = atob(b.replace(/\s/g, "")); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); }
function bytesToB64(bytes) { let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); }
function urlB64ToUint8(s) { const p = "=".repeat((4 - s.length % 4) % 4); const b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); }

/* ---------- GitHub ---------- */
let token = store.get("token", "");
async function gh(path, opts = {}) {
  const r = await fetch(API + path + (opts.method ? "" : (path.includes("?") ? "&" : "?") + "ref=" + CFG.branch + "&_=" + Date.now()), {
    method: opts.method || "GET",
    cache: "no-store",
    headers: Object.assign({ Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, opts.headers || {}),
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  return r;
}
async function fetchRemote() {
  const r = await gh(CFG.file);
  if (r.status === 401) throw Object.assign(new Error("token"), { code: 401 });
  if (r.status === 404) throw Object.assign(new Error("404"), { code: 404 });
  if (r.status === 403) throw Object.assign(new Error("403"), { code: 403 });
  if (!r.ok) throw new Error("http " + r.status);
  const j = await r.json();
  return { data: normalize(JSON.parse(b64decode(j.content))), sha: j.sha };
}
async function putRemote(data, sha, msg) {
  data.atualizado = new Date().toISOString();
  const r = await gh(CFG.file, { method: "PUT", body: { message: msg, content: b64encode(JSON.stringify(data, null, 2) + "\n"), sha, branch: CFG.branch } });
  if (r.status === 409 || r.status === 422) return null; // alguém mudou antes: tenta de novo
  if (!r.ok) throw new Error("http " + r.status);
  const j = await r.json();
  return j.content.sha;
}
function normalize(d) {
  d = d || {};
  d.tasks = Array.isArray(d.tasks) ? d.tasks : [];
  d.days = d.days && typeof d.days === "object" ? d.days : {};
  d.push = Array.isArray(d.push) ? d.push : [];
  d.settings = d.settings || {};
  return d;
}

/* ---------- estado + fila de mudanças (funciona sem internet) ---------- */
let remote = store.get("cache", null);       // último data.json baixado
let sha = store.get("sha", null);
let queue = store.get("queue", []);          // mudanças feitas aqui que ainda não subiram
let view = null;                             // remote + fila aplicada
let tab = store.get("tab", "hoje"), areaFilter = "todas", syncing = false, flushTimer = null;

function applyOp(d, op) {
  const t = op.id ? d.tasks.find(x => x.id === op.id) : null;
  switch (op.t) {
    case "add": if (!d.tasks.some(x => x.id === op.task.id)) d.tasks.push(op.task); break;
    case "set": if (t) Object.assign(t, op.fields); break;
    case "del": d.tasks = d.tasks.filter(x => x.id !== op.id); break;
    case "push": d.push = d.push.filter(p => p.endpoint !== op.sub.endpoint); d.push.push(op.sub); break;
    case "cfg": d.settings = Object.assign({}, d.settings, op.fields); break;
    case "unpush": d.push = d.push.filter(p => p.endpoint !== op.endpoint); break;
  }
  return d;
}
function rebuild() { view = normalize(JSON.parse(JSON.stringify(remote || {}))); queue.forEach(op => applyOp(view, op)); }
function commit(op, label) {
  op.label = label; queue.push(op); store.set("queue", queue);
  rebuild(); render(); scheduleFlush();
}
function scheduleFlush() { clearTimeout(flushTimer); flushTimer = setTimeout(flush, 700); }
function setSync(s) { const i = $("#sync"); if (i) i.className = "sync " + s; }

async function flush() {
  if (syncing || !queue.length) return;
  if (!navigator.onLine) { setSync("off"); return; }
  syncing = true; setSync("busy");
  try {
    for (let tries = 0; tries < 4; tries++) {
      const got = await fetchRemote();
      const sending = queue.slice();
      const next = sending.reduce(applyOp, JSON.parse(JSON.stringify(got.data)));
      const msg = "app: " + (sending.length === 1 ? sending[0].label : sending.length + " mudanças");
      const newSha = await putRemote(next, got.sha, msg);
      if (newSha) {
        remote = next; sha = newSha;
        queue = queue.slice(sending.length);
        store.set("cache", remote); store.set("sha", sha); store.set("queue", queue);
        rebuild(); render(); setSync("ok");
        break;
      }
    }
  } catch (e) {
    setSync("off");
    if (e.code === 401) { toast("O token do GitHub parou de valer. Cole um novo em Ajustes."); }
  } finally { syncing = false; if (queue.length) setTimeout(flush, 15000); }
}
async function refresh() {
  if (syncing || !token) return;
  if (queue.length) return flush();
  setSync("busy");
  try {
    const got = await fetchRemote();
    remote = got.data; sha = got.sha; store.set("cache", remote); store.set("sha", sha);
    rebuild(); render(); setSync("ok");
  } catch (e) {
    setSync("off");
    if (!remote) showState(e.code === 401 ? "Token inválido. Abra os Ajustes e cole um novo." : e.code === 404 ? "Não achei o data.json no repositório rumo-dados." : "Sem conexão. Tente de novo quando tiver internet.");
  }
}

/* ---------- regras do dia ---------- */
const tasks = () => (view ? view.tasks : []);
const days = () => (view ? view.days : {});
function forDay(s) { return tasks().filter(t => t.date === s).sort((a, b) => (a.time || "99").localeCompare(b.time || "99")); }
function pct(s) { const l = forDay(s); if (!l.length) return null; return Math.round(100 * l.filter(t => t.done).length / l.length); }
function streak() { let n = 0, d = today(); if (!(pct(d) >= 50)) d = addDays(d, -1); while (pct(d) !== null && pct(d) >= 50) { n++; d = addDays(d, -1); } return n; }

function header() {
  const t = today(), p = pct(t) ?? 0, h = new Date().getHours();
  $("#today-label").textContent = fmtDay(t);
  $("#greet").textContent = (h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite") + ", João";
  $("#ring-fg").style.strokeDashoffset = 213.6 * (1 - p / 100);
  $("#ring-txt").textContent = p + "%";
  $("#s-done").textContent = forDay(t).filter(x => x.done).length + "/" + forDay(t).length;
  $("#s-streak").textContent = streak() + "d";
  const v = []; for (let i = 0; i < 7; i++) { const q = pct(addDays(t, -i)); if (q !== null) v.push(q); }
  $("#s-avg").textContent = v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) + "%" : "–";
}

/* ---------- fotos de prova (vão pra pasta fotos/ do rumo-dados) ---------- */
const photoCache = {};
async function photoURL(path) {
  if (photoCache[path]) return photoCache[path];
  const r = await fetch(API + path + "?ref=" + CFG.branch, { headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw" } });
  if (!r.ok) throw new Error("foto");
  return (photoCache[path] = URL.createObjectURL(await r.blob()));
}
function setPhoto(img, path) { photoURL(path).then(u => { img.src = u; }).catch(() => { img.alt = "Foto indisponível"; }); }
async function shrink(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  let src = bmp;
  if (!src) { src = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
  const w = src.width, h = src.height, k = Math.min(1, 1280 / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  const blob = await new Promise(ok => c.toBlob(ok, "image/jpeg", 0.8));
  return new Uint8Array(await blob.arrayBuffer());
}
function pickPhoto(t) {
  const i = document.createElement("input"); i.type = "file"; i.accept = "image/*";
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return;
    if (!navigator.onLine) { toast("Precisa de internet pra enviar foto"); return; }
    toast("Enviando foto…");
    try {
      const bytes = await shrink(f);
      const path = "fotos/" + t.date + "-" + uid() + ".jpg";
      const r = await gh(path, { method: "PUT", body: { message: "app: foto de " + t.title, content: bytesToB64(bytes), branch: CFG.branch } });
      if (!r.ok) throw new Error("up");
      commit({ t: "set", id: t.id, fields: { photo: path, done: true, doneAt: t.doneAt || new Date().toISOString() } }, "foto em " + t.title);
      toast("Prova salva");
    } catch (e) { toast("Não consegui enviar a foto"); }
  };
  i.click();
}

/* ---------- telas ---------- */
function taskRow(t, opts = {}) {
  const r = el("div", "task" + (t.done ? " done" : ""));
  const c = el("button", "check"); c.innerHTML = ICON.check; c.setAttribute("aria-label", t.done ? "Desmarcar" : "Marcar como feita");
  c.onclick = () => toggle(t); r.appendChild(c);
  const b = el("div", "tbody"); b.appendChild(el("div", "tt", t.title));
  const m = el("div", "meta");
  if (opts.showDate) m.appendChild(el("span", "mono", fmtDay(t.date, { day: "2-digit", month: "2-digit" })));
  if (t.time) m.appendChild(el("span", "mono", t.time + (t.end ? "–" + t.end : "")));
  if (t.area) m.appendChild(el("span", "pill", AREAS[t.area] || t.area));
  if (t.aviso != null && t.aviso !== "" && t.time && !t.done) { const a = el("span", ""); a.innerHTML = ICON.bell; a.title = AVISOS[String(t.aviso)] || ""; m.appendChild(a); }
  if (t.note) m.appendChild(el("span", "", t.note.length > 40 ? t.note.slice(0, 40) + "…" : t.note));
  b.appendChild(m); b.onclick = () => openEdit(t); r.appendChild(b);
  if (t.photo) { const i = el("img", "thumb"); i.alt = "Prova"; setPhoto(i, t.photo); i.onclick = () => openEdit(t); r.appendChild(i); }
  else { const p = el("button", "icon-btn"); p.innerHTML = ICON.cam; p.setAttribute("aria-label", "Enviar foto de prova"); p.onclick = () => pickPhoto(t); r.appendChild(p); }
  const e = el("button", "icon-btn"); e.innerHTML = ICON.dots; e.setAttribute("aria-label", "Editar"); e.onclick = () => openEdit(t); r.appendChild(e);
  return r;
}
function toggle(t) {
  const done = !t.done;
  if (navigator.vibrate) navigator.vibrate(10);
  commit({ t: "set", id: t.id, fields: { done, doneAt: done ? new Date().toISOString() : null } }, (done ? "feito: " : "desfeito: ") + t.title);
}

function render() {
  if (!view || $("#app").hidden) return;
  header();
  document.querySelectorAll("nav.tabs button").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === tab));
  const v = $("#view"); v.replaceChildren();
  ({ hoje: viewHoje, feitas: viewFeitas, evolucao: viewEvo, semana: viewSemana })[tab](v);
}
function showState(m) { $("#view").replaceChildren(el("div", "state", m)); }

function viewHoje(v) {
  const t = today(), l = forDay(t);
  const pend = l.filter(x => !x.done), done = l.filter(x => x.done);
  const dy = days()[t];
  if (dy && dy.plan) { const n = el("div", "note-card"); n.appendChild(el("div", "by", "Plano do dia")); n.appendChild(el("p", "", dy.plan)); v.appendChild(n); }
  v.appendChild(el("h2", "", "Pra fazer hoje"));
  const L = el("div", "list");
  if (!l.length) L.appendChild(el("div", "empty", "Nada marcado pra hoje ainda. Adiciona aqui embaixo, ou me conta no check-in das 22h."));
  else if (!pend.length) L.appendChild(el("div", "empty", "Tudo feito hoje. Respeito."));
  pend.forEach(x => L.appendChild(taskRow(x))); v.appendChild(L);
  v.appendChild(addForm(t));
  if (done.length) { v.appendChild(el("h2", "", "Feito hoje")); const D = el("div", "list"); done.forEach(x => D.appendChild(taskRow(x))); v.appendChild(D); }
  if (dy && dy.reflection) { v.appendChild(el("h2", "", "Recado do Claude")); const n = el("div", "note-card"); n.appendChild(el("div", "by", "Check-in das 22h" + (dy.score != null ? " · nota " + dy.score + "/10" : ""))); n.appendChild(el("p", "", dy.reflection)); v.appendChild(n); }
}
function addForm(date) {
  const f = el("form", "add");
  const i = el("input"); i.placeholder = "Adicionar tarefa…"; i.maxLength = 120; i.setAttribute("aria-label", "Nova tarefa"); i.enterKeyHint = "done";
  const s = el("select"); s.setAttribute("aria-label", "Área"); Object.entries(AREAS).forEach(([k, n]) => { const o = el("option", "", n); o.value = k; s.appendChild(o); }); s.value = "pessoal";
  const b = el("button", "btn", "+"); b.type = "submit"; b.setAttribute("aria-label", "Adicionar");
  f.append(i, s, b);
  f.onsubmit = e => {
    e.preventDefault(); const title = i.value.trim(); if (!title) return; i.value = ""; i.blur();
    commit({ t: "add", task: { id: "j-" + uid(), title, date, time: "", end: "", area: s.value, done: false, doneAt: null, note: "", by: "joao", aviso: null, photo: null } }, "nova: " + title);
  };
  return f;
}
function viewFeitas(v) {
  const seg = el("div", "seg");
  ["todas", ...Object.keys(AREAS)].forEach(k => { const b = el("button", "", k === "todas" ? "Todas" : AREAS[k]); b.setAttribute("aria-pressed", areaFilter === k); b.onclick = () => { areaFilter = k; render(); }; seg.appendChild(b); });
  v.appendChild(seg);
  const d = tasks().filter(t => t.done && (areaFilter === "todas" || t.area === areaFilter)).sort((a, b) => (b.date + (b.doneAt || "")).localeCompare(a.date + (a.doneAt || "")));
  if (!d.length) { v.appendChild(el("div", "empty", "Ainda não tem nada feito aqui. Cada coisa que você marcar aparece nessa lista.")); return; }
  let cur = "", L;
  d.forEach(t => { if (t.date !== cur) { cur = t.date; const h = el("div", "day-head"); h.appendChild(el("b", "", fmtDay(cur, { weekday: "long", day: "numeric", month: "short" }))); h.appendChild(el("span", "mono", d.filter(x => x.date === cur).length + " feitas")); v.appendChild(h); L = el("div", "list"); v.appendChild(L); } L.appendChild(taskRow(t)); });
}
function viewEvo(v) {
  const t = today(), N = 14, pts = [];
  for (let i = N - 1; i >= 0; i--) { const d = addDays(t, -i); pts.push({ d, p: pct(d) }); }
  v.appendChild(el("h2", "", "Últimos 14 dias"));
  const c = el("div", "chart"); const W = 520, H = 180, pad = 24, bw = (W - pad) / N;
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", `0 0 ${W} ${H + 28}`); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Percentual de tarefas feitas por dia");
  const mk = (tag, at) => { const n = document.createElementNS(ns, tag); Object.entries(at).forEach(([k, x]) => n.setAttribute(k, x)); return n; };
  [0, 50, 100].forEach(g => { const y = H - (g / 100) * H + 4; svg.appendChild(mk("line", { x1: pad, x2: W, y1: y, y2: y, stroke: "#262628" })); const tx = mk("text", { x: 0, y: y + 4, fill: "#66666b", "font-size": 11 }); tx.textContent = g; svg.appendChild(tx); });
  pts.forEach((o, i) => {
    const x = pad + i * bw + bw * .18, w = bw * .64;
    if (o.p !== null) { const h = Math.max(3, (o.p / 100) * H); const r = mk("rect", { x, y: H - h + 4, width: w, height: h, rx: 4, fill: o.d === t ? "#ffffff" : "#a6a7ad" }); const ti = document.createElementNS(ns, "title"); ti.textContent = fmtDay(o.d, { day: "2-digit", month: "2-digit" }) + ": " + o.p + "%"; r.appendChild(ti); svg.appendChild(r); }
    else svg.appendChild(mk("rect", { x, y: H + 1, width: w, height: 3, rx: 1.5, fill: "#262628" }));
    if (i % 2 === N % 2 || o.d === t) { const tx = mk("text", { x: x + w / 2, y: H + 22, "text-anchor": "middle", fill: "#9a9aa0", "font-size": 11 }); tx.textContent = parse(o.d).getDate(); svg.appendChild(tx); }
  });
  c.appendChild(svg); v.appendChild(c);
  v.appendChild(el("h2", "", "Por área (14 dias)"));
  const B = el("div", "chart bars"), from = addDays(t, -13);
  Object.entries(AREAS).forEach(([k, n]) => { const l = tasks().filter(x => x.area === k && x.date >= from && x.date <= t); if (!l.length) return; const p = Math.round(100 * l.filter(x => x.done).length / l.length); const r = el("div", "bar-row"); r.appendChild(el("span", "", n)); const tr = el("div", "bar-track"), fi = el("div", "bar-fill"); fi.style.width = p + "%"; tr.appendChild(fi); r.appendChild(tr); r.appendChild(el("span", "mono", p + "%")); B.appendChild(r); });
  if (!B.children.length) B.appendChild(el("div", "empty", "Os gráficos aparecem conforme você marca as tarefas."));
  v.appendChild(B);
  const notes = Object.entries(days()).filter(([d, x]) => x.reflection).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 7);
  if (notes.length) { v.appendChild(el("h2", "", "Check-ins da noite")); const L = el("div", "list"); notes.forEach(([d, x]) => { const n = el("div", "note-card"); n.appendChild(el("div", "by", fmtDay(d, { weekday: "short", day: "numeric", month: "short" }) + (x.score != null ? " · nota " + x.score + "/10" : ""))); n.appendChild(el("p", "", x.reflection)); L.appendChild(n); }); v.appendChild(L); }
}
function viewSemana(v) {
  const t = today();
  for (let i = 0; i < 7; i++) {
    const d = addDays(t, i), l = forDay(d);
    const h = el("div", "day-head"); h.appendChild(el("b", "", i === 0 ? "Hoje" : i === 1 ? "Amanhã" : fmtDay(d, { weekday: "long", day: "numeric" }))); h.appendChild(el("span", "mono", l.length ? l.filter(x => x.done).length + "/" + l.length : "livre")); v.appendChild(h);
    const L = el("div", "list"); if (!l.length) L.appendChild(el("div", "empty", "Nada planejado.")); l.forEach(x => L.appendChild(taskRow(x))); v.appendChild(L);
  }
  const late = tasks().filter(x => !x.done && x.date < t).sort((a, b) => b.date.localeCompare(a.date));
  if (late.length) { v.appendChild(el("h2", "", "Ficou pra trás")); const L = el("div", "list"); late.slice(0, 15).forEach(x => L.appendChild(taskRow(x, { showDate: true }))); v.appendChild(L); }
}

function sheet(title) {
  const bg = el("div", "sheet-bg"), s = el("div", "sheet"); bg.appendChild(s);
  bg.onclick = e => { if (e.target === bg) bg.remove(); };
  s.appendChild(el("h3", "", title)); document.body.appendChild(bg);
  return { bg, s, close: () => bg.remove() };
}
function openEdit(t) {
  const { s, close } = sheet("Editar");
  const f = (lab, node, parent = s) => { const w = el("div"); w.appendChild(el("label", "", lab)); w.appendChild(node); parent.appendChild(w); return node; };
  const ti = f("Tarefa", el("input", "field")); ti.value = t.title || ""; ti.maxLength = 120;
  const da = f("Dia", el("input", "field")); da.type = "date"; da.value = t.date || today();
  const two = el("div", "two"); s.appendChild(two);
  const tm = f("Começa", el("input", "field"), two); tm.type = "time"; tm.value = t.time || "";
  const en = f("Termina", el("input", "field"), two); en.type = "time"; en.value = t.end || "";
  const two2 = el("div", "two"); s.appendChild(two2);
  const ar = f("Área", el("select", "field"), two2); Object.entries(AREAS).forEach(([k, n]) => { const o = el("option", "", n); o.value = k; ar.appendChild(o); }); ar.value = t.area || "pessoal";
  const av = f("Aviso no iPhone", el("select", "field"), two2); Object.entries(AVISOS).forEach(([k, n]) => { const o = el("option", "", n); o.value = k; av.appendChild(o); }); av.value = t.aviso == null ? "" : String(t.aviso);
  const no = f("Anotação", el("textarea", "field")); no.value = t.note || ""; no.maxLength = 1000;
  if (t.photo) { s.appendChild(el("label", "", "Prova")); const im = el("img", "proof"); im.alt = "Foto de prova"; setPhoto(im, t.photo); s.appendChild(im); }
  const row = el("div", "row");
  const save = el("button", "btn", "Salvar");
  save.onclick = () => {
    const title = ti.value.trim(); if (!title) { ti.focus(); return; }
    commit({ t: "set", id: t.id, fields: { title, date: da.value || t.date, time: tm.value, end: en.value, area: ar.value, aviso: av.value === "" ? null : Number(av.value), note: no.value.trim() } }, "editou: " + title);
    close(); toast("Salvo");
  };
  const tg = el("button", "btn ghost", t.done ? "Não feita" : "Feita"); tg.onclick = () => { toggle(t); close(); };
  row.append(save, tg); s.appendChild(row);
  const row2 = el("div", "row");
  const ph = el("button", "btn ghost", t.photo ? "Trocar foto" : "Foto de prova"); ph.onclick = () => { close(); pickPhoto(t); }; row2.appendChild(ph);
  const del = el("button", "btn danger", "Apagar"); let armed = false;
  del.onclick = () => { if (!armed) { armed = true; del.textContent = "Toque de novo"; return; } commit({ t: "del", id: t.id }, "apagou: " + t.title); close(); toast("Apagada"); };
  row2.appendChild(del); s.appendChild(row2);
}

/* ---------- avisos (web push) ---------- */
const isStandalone = () => window.navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
async function currentSub() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.ready; return reg.pushManager.getSubscription();
}
async function enablePush() {
  if (!isStandalone()) { toast("Primeiro instale: Compartilhar → Adicionar à Tela de Início"); return false; }
  if (!("PushManager" in window)) { toast("Este iPhone precisa do iOS 16.4 ou mais novo"); return false; }
  const vapid = view && view.settings && view.settings.vapid;
  if (!vapid) { setupKeys(); return false; }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { toast("Avisos bloqueados. Libere em Ajustes do iPhone → Notificações → Rumo"); return false; }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(vapid) });
  const j = sub.toJSON();
  commit({ t: "push", sub: { endpoint: j.endpoint, keys: j.keys, device: /iPhone/.test(navigator.userAgent) ? "iPhone" : "outro", criado: new Date().toISOString() } }, "ativou avisos");
  return true;
}
async function disablePush() {
  const sub = await currentSub(); if (!sub) return;
  commit({ t: "unpush", endpoint: sub.endpoint }, "desativou avisos");
  await sub.unsubscribe().catch(() => {});
}

/* Configuração única dos avisos: cria as chaves aqui no aparelho.
   A pública vai pro data.json; a privada o João cola como segredo no GitHub (ninguém mais vê). */
function b64url(bytes) { return bytesToB64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
async function setupKeys() {
  const { s, close } = sheet("Configurar avisos (só uma vez)");
  s.appendChild(el("p", "help", "Vou criar as chaves dos avisos aqui no seu iPhone. A chave pública eu salvo sozinho. A privada você copia e cola no GitHub, assim só o seu repositório consegue te mandar aviso."));
  const go = el("button", "btn", "Criar chaves"); go.style.width = "100%"; go.style.marginTop = "14px"; s.appendChild(go);
  go.onclick = async () => {
    go.disabled = true;
    try {
      const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      const pubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
      const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
      commit({ t: "cfg", fields: { vapid: b64url(pubRaw) } }, "chave pública dos avisos");
      go.remove();
      const steps = el("ol", "help");
      ["Toque em Copiar aqui embaixo.", "Toque em \"Abrir GitHub\". Em Name escreva VAPID_PRIVATE_KEY. Em Secret cole o que copiou. Toque em Add secret.", "Volte pro Rumo, abra Ajustes e toque em Ligar nos avisos."].forEach(t => steps.appendChild(el("li", "", t)));
      steps.style.paddingLeft = "20px"; steps.style.margin = "12px 0"; s.appendChild(steps);
      const key = el("input", "field mono"); key.readOnly = true; key.value = jwk.d; s.appendChild(key);
      const row = el("div", "row");
      const cp = el("button", "btn", "Copiar");
      cp.onclick = async () => { try { await navigator.clipboard.writeText(jwk.d); toast("Copiado"); } catch (e) { key.select(); toast("Segure no campo e copie"); } };
      const gh = el("a", "btn ghost", "Abrir GitHub"); gh.href = `https://github.com/${CFG.owner}/${CFG.repo}/settings/secrets/actions/new`; gh.target = "_blank"; gh.rel = "noopener";
      row.append(cp, gh); s.appendChild(row);
      const ok = el("button", "btn ghost", "Já colei"); ok.style.width = "100%"; ok.style.marginTop = "8px"; ok.onclick = close; s.appendChild(ok);
    } catch (e) { toast("Não consegui criar as chaves"); go.disabled = false; }
  };
}

function openSettings() {
  const { s, close } = sheet("Ajustes");
  const box = el("div");
  const opt = (title, sub, ctrl) => { const o = el("div", "opt"); const l = el("div"); l.appendChild(el("b", "", title)); l.appendChild(el("span", "", sub)); o.append(l, ctrl); box.appendChild(o); return o; };
  const pb = el("button", "btn ghost", "…"); pb.disabled = true;
  opt("Avisos no iPhone", "Lembrete antes das aulas e o check-in das 22h.", pb);
  currentSub().then(sub => {
    const on = !!(sub && view && view.push.some(p => p.endpoint === sub.endpoint));
    pb.textContent = on ? "Desligar" : "Ligar"; pb.disabled = false;
    pb.onclick = async () => { pb.disabled = true; try { if (on) await disablePush(); else if (await enablePush()) toast("Avisos ligados"); } catch (e) { toast("Não consegui ligar os avisos"); } close(); };
  }).catch(() => { pb.textContent = "Indisponível"; });
  const cal = el("a", "btn ghost", "Assinar"); cal.href = new URL(CFG.calendar, location.href).href.replace(/^https?:/, "webcal:");
  opt("Calendário do iPhone", "Aulas e compromissos aparecem no app Calendário.", cal);
  const up = el("button", "btn ghost", "Agora"); up.onclick = () => { close(); refresh(); toast("Atualizando…"); };
  opt("Sincronizar", queue.length ? queue.length + " mudança(s) esperando internet" : "Tudo salvo no GitHub", up);
  const tk = el("button", "btn danger", "Trocar"); tk.onclick = () => { close(); showSetup(true); };
  opt("Token do GitHub", "Guardado só neste aparelho.", tk);
  s.appendChild(box);
}

/* ---------- primeira vez: colar o token ---------- */
function showSetup(again) {
  $("#app").hidden = true; const S = $("#setup"); S.hidden = false; S.replaceChildren();
  const img = el("img"); img.src = "icon-192.png"; img.alt = ""; S.appendChild(img);
  S.appendChild(el("h1", "", again ? "Trocar token" : "Bem-vindo ao Rumo"));
  if (!isStandalone() && !again) {
    S.appendChild(el("p", "", "Antes de tudo, instale o app no iPhone: toque em Compartilhar (o quadrado com a seta) e depois em \"Adicionar à Tela de Início\". Depois abra o Rumo pelo ícone novo e continue de lá."));
  }
  S.appendChild(el("p", "", "Cole aqui o token do GitHub que você criou. Ele fica guardado só neste aparelho e deixa o app ler e salvar suas tarefas no repositório privado Rumo-dados."));
  const inp = el("input", "field"); inp.type = "password"; inp.placeholder = "github_pat_…"; inp.autocomplete = "off"; inp.autocapitalize = "off"; inp.spellcheck = false; S.appendChild(inp);
  const go = el("button", "btn", "Entrar"); S.appendChild(go);
  const msg = el("p", ""); msg.style.marginTop = "12px"; S.appendChild(msg);
  go.onclick = async () => {
    const v = inp.value.trim(); if (!v) { inp.focus(); return; }
    go.disabled = true; msg.textContent = "Testando…"; token = v;
    try {
      const got = await fetchRemote();
      store.set("token", v); remote = got.data; sha = got.sha; store.set("cache", remote); store.set("sha", sha);
      start();
    } catch (e) {
      msg.textContent = e.code === 401 ? "Esse token não funcionou. Confira se copiou inteiro." : e.code === 404 ? "O token entrou, mas não enxerga o repositório Rumo-dados. Na criação do token, em Repository access, escolha Only select repositories → Rumo-dados." : e.code === 403 ? "O token enxerga o Rumo-dados, mas falta a permissão Contents: Read and write." : "Não consegui conectar. Tem internet?";
      go.disabled = false;
    }
  };
}

function start() {
  $("#setup").hidden = true; $("#app").hidden = false;
  rebuild(); if (remote) render(); else showState("Carregando…");
  refresh();
}

document.querySelectorAll("nav.tabs button").forEach(b => b.onclick = () => { tab = b.dataset.tab; store.set("tab", tab); render(); window.scrollTo(0, 0); });
$("#gear").onclick = openSettings;
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
window.addEventListener("online", () => flush());
setInterval(() => { if (!document.hidden) { header(); refresh(); } }, 60000);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
if (!["hoje", "feitas", "evolucao", "semana"].includes(tab)) tab = "hoje";
if (token) start(); else showSetup(false);
