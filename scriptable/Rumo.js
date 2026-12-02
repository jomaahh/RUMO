// Widget do Rumo para o app Scriptable (grátis na App Store).
// Mostra o progresso de hoje e as próximas tarefas. Toque no widget pra abrir o app.
// Na primeira vez, rode este script dentro do Scriptable: ele pede o token do GitHub e guarda no Keychain do iPhone.

const OWNER = "jomaahh", REPO = "rumo-dados", FILE = "data.json";
const APP_URL = "https://jomaahh.github.io/rumo/";
const KEY = "rumo_github_token";

async function pedirToken() {
  const a = new Alert();
  a.title = "Token do GitHub";
  a.message = "Cole o mesmo token que você usou no app Rumo.";
  a.addSecureTextField("github_pat_…");
  a.addAction("Salvar"); a.addCancelAction("Cancelar");
  if (await a.present() === -1) return null;
  const t = a.textFieldValue(0).trim();
  if (t) Keychain.set(KEY, t);
  return t;
}

let token = Keychain.contains(KEY) ? Keychain.get(KEY) : null;
if (!token && config.runsInApp) token = await pedirToken();

function hojeBRT() { const d = new Date(Date.now() - 3 * 3600e3); return d.toISOString().slice(0, 10); }
function agoraHHMM() { const d = new Date(Date.now() - 3 * 3600e3); return d.toISOString().slice(11, 16); }

async function carregar() {
  const fm = FileManager.local(), cache = fm.joinPath(fm.documentsDirectory(), "rumo-cache.json");
  try {
    const r = new Request(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${FILE}`);
    r.headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw" };
    const txt = await r.loadString();
    const j = JSON.parse(txt);
    if (!j.tasks) throw new Error(txt.slice(0, 80));
    fm.writeString(cache, txt);
    return j;
  } catch (e) {
    if (fm.fileExists(cache)) return JSON.parse(fm.readString(cache));
    throw e;
  }
}

const C = { bg: new Color("#050505"), card: new Color("#18181a"), txt: new Color("#f2f2f3"), mut: new Color("#9a9aa0"), dim: new Color("#66666b"), hi: Color.white() };

function anel(p) {
  const s = 120, dc = new DrawContext(); dc.size = new Size(s, s); dc.opaque = false; dc.respectScreenScale = true;
  const r = 50, c = s / 2, w = 12;
  const arco = (frac, cor) => {
    const path = new Path(), n = Math.max(2, Math.round(80 * frac));
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + 2 * Math.PI * frac * i / n; const pt = new Point(c + r * Math.cos(a), c + r * Math.sin(a)); i ? path.addLine(pt) : path.move(pt); }
    dc.addPath(path); dc.setStrokeColor(cor); dc.setLineWidth(w); dc.strokePath();
  };
  arco(1, new Color("#222224")); if (p > 0) arco(Math.min(p, 0.999), new Color("#e6e6e9"));
  dc.setFont(Font.semiboldMonospacedSystemFont(26)); dc.setTextColor(C.hi); dc.setTextAlignedCenter();
  dc.drawTextInRect(Math.round(p * 100) + "%", new Rect(0, c - 17, s, 34));
  return dc.getImage();
}

const w = new ListWidget();
w.backgroundColor = C.bg; w.url = APP_URL; w.setPadding(14, 14, 14, 14);
w.refreshAfterDate = new Date(Date.now() + 15 * 60e3);

if (!token) {
  const t = w.addText("Abra o Scriptable e rode o script Rumo pra colar o token."); t.textColor = C.mut; t.font = Font.systemFont(12);
} else {
  try {
    const data = await carregar();
    const hoje = hojeBRT(), agora = agoraHHMM();
    const l = data.tasks.filter(t => t.date === hoje).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
    const feitas = l.filter(t => t.done).length, p = l.length ? feitas / l.length : 0;
    const pend = l.filter(t => !t.done);
    const fam = config.widgetFamily || "medium";

    if (fam === "accessoryCircular") {
      w.addImage(anel(p)).centerAlignImage();
    } else if (fam === "accessoryRectangular" || fam === "accessoryInline") {
      const prox = pend.find(t => t.time && t.time >= agora) || pend[0];
      const t1 = w.addText(`Rumo ${feitas}/${l.length}`); t1.font = Font.boldSystemFont(13);
      if (prox) { const t2 = w.addText((prox.time ? prox.time + " " : "") + prox.title); t2.font = Font.systemFont(12); t2.lineLimit = 2; }
    } else {
      const top = w.addStack(); top.centerAlignContent();
      const col = top.addStack(); col.layoutVertically();
      const h = col.addText("Rumo"); h.font = Font.boldSystemFont(16); h.textColor = C.hi;
      const s = col.addText(`${feitas}/${l.length} feitas hoje`); s.font = Font.systemFont(11); s.textColor = C.mut;
      top.addSpacer();
      const img = top.addImage(anel(p)); img.imageSize = new Size(fam === "small" ? 44 : 52, fam === "small" ? 44 : 52);
      w.addSpacer(8);
      const max = fam === "small" ? 2 : fam === "large" ? 9 : 3;
      if (!pend.length) { const t = w.addText(l.length ? "Tudo feito hoje. Respeito." : "Nada marcado pra hoje."); t.font = Font.systemFont(12); t.textColor = C.mut; }
      pend.slice(0, max).forEach(t => {
        const r = w.addStack(); r.centerAlignContent(); r.spacing = 6;
        if (t.time) { const tm = r.addText(t.time); tm.font = Font.mediumMonospacedSystemFont(11); tm.textColor = t.time < agora ? C.dim : C.mut; }
        const tt = r.addText(t.title); tt.font = Font.mediumSystemFont(12); tt.textColor = C.txt; tt.lineLimit = 1;
        w.addSpacer(3);
      });
      if (pend.length > max) { const m = w.addText(`+${pend.length - max} pendente(s)`); m.font = Font.systemFont(10); m.textColor = C.dim; }
      w.addSpacer();
    }
  } catch (e) {
    const t = w.addText("Não consegui ler o Rumo agora."); t.textColor = C.mut; t.font = Font.systemFont(12);
  }
}

if (config.runsInWidget) Script.setWidget(w);
else await w.presentMedium();
Script.complete();
