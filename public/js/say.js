// "Say Something": a short guided flow that builds a formal public comment citing the agency's own
// records. One question per step (site → concern & facts → requests → your words → review), with the
// finished letter shown only at the end.
import { T, L, getLang } from "./i18n.js";
import { $, esc } from "./util.js";
import { AsciiWaves } from "./ascii-waves.js";
import { TechText } from "./techtext.js";

const MILE = 1609.34;
const CONCERNS = {
  "private-well": ["the safety of private wells in my area", "la seguridad de los pozos privados en mi área", "Private wells", "Pozos privados"],
  health: ["possible health effects on my family and neighbors", "los posibles efectos en la salud de mi familia y vecinos", "Health", "Salud"],
  notification: ["how residents are notified about contamination and cleanup decisions", "cómo se notifica a los residentes sobre la contaminación y las decisiones de limpieza", "Being kept informed", "Estar informados"],
  "cleanup-speed": ["the pace of the cleanup", "el ritmo de la limpieza", "Cleanup speed", "Ritmo de la limpieza"],
  pfas: ["PFAS (\"forever chemicals\") in our groundwater", "los PFAS (\"químicos eternos\") en nuestra agua subterránea", "PFAS", "PFAS"],
  "language-access": ["access to information in Spanish", "el acceso a información en español", "Spanish access", "Información en español"],
};
const REQUESTS = {
  testing: ["Offer free testing of private wells within and near the site boundary.", "Ofrecer análisis gratuitos de pozos privados dentro y cerca del límite del sitio.", "Free well testing", "Análisis gratuito de pozos"],
  "spanish-materials": ["Publish all fact sheets, notices, and the final decision in Spanish as well as English.", "Publicar todas las hojas informativas, avisos y la decisión final en español además de inglés.", "Everything in Spanish too", "Todo también en español"],
  "public-meeting": ["Hold an in-person public meeting in the affected neighborhood, with Spanish interpretation.", "Realizar una reunión pública en persona en el vecindario afectado, con interpretación al español.", "A neighborhood meeting", "Una reunión en el vecindario"],
  "faster-cleanup": ["Explain the cleanup timeline and what would be needed to complete it sooner.", "Explicar el calendario de limpieza y lo que se necesitaría para terminarla antes.", "A clear timeline", "Un calendario claro"],
  "data-release": ["Publish all groundwater sampling results for this site in a downloadable format.", "Publicar todos los resultados de muestreo de agua subterránea de este sitio en un formato descargable.", "Open sampling data", "Datos de muestreo abiertos"],
  "written-response": ["Respond to this comment in writing in the responsiveness summary.", "Responder a este comentario por escrito en el resumen de respuestas.", "A written answer", "Una respuesta por escrito"],
};

const COPY = {
  en: {
    lede: "Turn a worry about your groundwater into a formal comment that ADEQ has to answer. It takes about three minutes.",
    how: ["Pick a cleanup site", "Choose what matters and what you want done", "Copy your comment and send it"],
    start: "Start your comment",
    why: "Under Arizona rule R18-16-410, ADEQ's final decision on a cleanup plan must respond to every comment received on the proposed plan.",
    steps: ["Site", "Concern", "Requests", "Your words", "Review"],
    titles: ["Which site is this about?", "What worries you most?", "What do you want ADEQ to do?", "In your own words", "Your comment is ready"],
    subs: [
      "Sites near the address you looked up come first.",
      "Pick one. Then choose the facts from the agency's own records that your comment will cite.",
      "Choose one or more. Specific requests are easier to answer, and harder to ignore.",
      "A sentence or two is plenty. Use cross streets, not your house number: comments become public record.",
      "Read it over, copy it, and send it to ADEQ.",
    ],
    facts: "Facts to cite", factsSub: "Straight from ADEQ and EPA records",
    near: "Near you", more: (n) => `Show all sites (${n})`, fewer: "Show fewer", moreFacts: (n) => `Show all ${n} facts`, fewerFacts: "Show fewer facts",
    loc: "Where", locPh: "near S 6th Ave & 36th St", rel: "Your connection to the area", relPh: "I have lived in South Tucson for 12 years…",
    txt: "What you want them to know", txtPh: "Many neighbors don't know if their wells were ever tested…", name: "Name", optional: "optional",
    next: "Continue", review: "Review comment", back: "Back", startOver: "Start over",
    need: { evidence: "Pick at least one fact to cite.", requests: "Choose at least one request.", loc: "Add cross streets or a neighborhood.", house: "Use cross streets instead of a house number." },
    ready: "Ready to send", copied: "Copied ✓",
    stepOf: (i, n) => `Step ${i} of ${n}`, sendTo: "Send it to", windows: "Recent comment periods in Tucson", toggle: ["English", "Español"],
  },
  es: {
    lede: "Convierta una preocupación sobre su agua subterránea en un comentario formal que ADEQ debe responder. Toma unos tres minutos.",
    how: ["Elija un sitio de limpieza", "Elija lo que le importa y lo que pide", "Copie su comentario y envíelo"],
    start: "Empezar su comentario",
    why: "Según la regla R18-16-410 de Arizona, la decisión final de ADEQ sobre un plan de limpieza debe responder a cada comentario recibido sobre el plan propuesto.",
    steps: ["Sitio", "Preocupación", "Peticiones", "Sus palabras", "Revisar"],
    titles: ["¿Sobre qué sitio es?", "¿Qué le preocupa más?", "¿Qué quiere que haga ADEQ?", "En sus propias palabras", "Su comentario está listo"],
    subs: [
      "Primero aparecen los sitios cerca de la dirección que buscó.",
      "Elija una. Luego elija los datos de los propios registros de la agencia que citará su comentario.",
      "Elija una o más. Las peticiones específicas son más fáciles de responder y más difíciles de ignorar.",
      "Una o dos oraciones bastan. Use calles cercanas, no su número de casa: los comentarios son registro público.",
      "Léalo, cópielo y envíelo a ADEQ.",
    ],
    facts: "Datos para citar", factsSub: "Directo de los registros de ADEQ y la EPA",
    near: "Cerca de usted", more: (n) => `Ver todos los sitios (${n})`, fewer: "Ver menos", moreFacts: (n) => `Ver los ${n} datos`, fewerFacts: "Ver menos datos",
    loc: "Dónde", locPh: "cerca de S 6th Ave y 36th St", rel: "Su conexión con el área", relPh: "He vivido en South Tucson por 12 años…",
    txt: "Lo que quiere que sepan", txtPh: "Muchos vecinos no saben si sus pozos fueron analizados…", name: "Nombre", optional: "opcional",
    next: "Continuar", review: "Revisar comentario", back: "Atrás", startOver: "Empezar de nuevo",
    need: { evidence: "Elija al menos un dato para citar.", requests: "Elija al menos una petición.", loc: "Agregue calles cercanas o un vecindario.", house: "Use calles cercanas en lugar de un número de casa." },
    ready: "Listo para enviar", copied: "Copiado ✓",
    stepOf: (i, n) => `Paso ${i} de ${n}`, sendTo: "Envíelo a", windows: "Periodos de comentarios recientes en Tucson", toggle: ["English", "Español"],
  },
};

const C = { site: null, picked: false, concern: "private-well", evidence: new Set(), requests: new Set(["testing", "written-response"]), loc: "", rel: "", txt: "", name: "", lang: null, step: 0, far: 0, allSites: false, allFacts: false };
let S = null;
const check = '<svg class="ck" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const pillText = (id, t) => { const el = $(id)?.querySelector(".text"); if (el) el.textContent = t; };

export function initSay(state) {
  S = state;
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  new AsciiWaves($("say-waves"), {
    color: "#dfe7e8", hasCursorInteraction: false, elementSize: 13, speed: 0.9,
    mask: (x, y) => (innerWidth < 760 ? 0.03 + 0.3 * smooth(0.55, 1, x) * (1 - smooth(0.12, 0.4, y)) : 0.06 + 0.9 * smooth(0.42, 0.85, x)),
  });
  $("say-start").addEventListener("click", () => { $("wiz").scrollIntoView({ behavior: "smooth", block: "start" }); });
  $("wiz-back").addEventListener("click", () => go(C.step - 1));
  $("wiz-next").addEventListener("click", () => { if (!problem(C.step)) go(C.step + 1); });
  $("wiz-steps").addEventListener("click", (e) => { const b = e.target.closest("button[data-step]"); if (b && !b.disabled) go(+b.dataset.step); });
  renderSay(state);
}

/** The first thing stopping a step from being complete, or null. */
function problem(step) {
  const N = COPY[getLang()].need;
  if (step === 1 && !C.evidence.size) return N.evidence;
  if (step === 2 && !C.requests.size) return N.requests;
  if (step === 3) { if (!C.loc.trim()) return N.loc; if (/\b\d{3,6}\s+[NSEW]\b/i.test(C.loc)) return N.house; }
  return null;
}

function go(step) {
  step = Math.max(0, Math.min(4, step));
  for (let i = 0; i < step; i++) if (problem(i)) { step = i; break; } // can't skip past an unfinished step
  const changed = step !== C.step;
  C.step = step; C.far = Math.max(C.far, step);
  renderPane(changed);
  const top = $("wiz").getBoundingClientRect().top;
  if (changed && (top < 0 || top > innerHeight * 0.6)) $("wiz").scrollIntoView({ behavior: "smooth", block: "start" });
}

function sites() {
  const near = S.nearby.filter((n) => n.site.facts.length);
  const ids = new Set(near.map((n) => n.site.id));
  return [...near.map((n) => ({ site: n.site, d: n.d })), ...S.D.sites.filter((s) => s.facts.length && !ids.has(s.id)).map((site) => ({ site, d: null }))];
}

/** Health and action facts first; five at a time (plus any already chosen) so the list stays short. */
function factsShown(site) {
  const rank = { health: 0, action: 1 };
  const order = [...site.facts].sort((a, b) => (rank[a.kind] ?? 2) - (rank[b.kind] ?? 2));
  return C.allFacts ? order : order.filter((f, i) => i < 5 || C.evidence.has(f.id));
}

function pickSite(id) {
  const site = S.D.sites.find((s) => s.id === id);
  if (C.site === id && C.evidence.size) return;
  C.site = id; C.allFacts = false;
  C.evidence = new Set(site.facts.filter((f) => f.kind === "health" || f.kind === "action").slice(0, 2).map((f) => f.id));
  if (!C.evidence.size && site.facts[0]) C.evidence.add(site.facts[0].id);
}

export function renderSay(state) {
  S = state;
  if (!S?.D || !$("wiz-pane")) return;
  const lang = getLang(), K = COPY[lang];
  if (!C.lang) C.lang = lang;
  const list = sites();
  if (!C.site || !list.some((x) => x.site.id === C.site) || !C.picked) pickSite(list[0].site.id);
  $("say-lede").textContent = K.lede;
  $("say-how").innerHTML = K.how.map((h, i) => `<li><span class="n">${i + 1}</span>${esc(h)}</li>`).join("");
  $("say-why").textContent = K.why;
  pillText("say-start", K.start);
  renderPane(false);
}

function renderSteps() {
  const K = COPY[getLang()];
  $("wiz-steps").innerHTML = K.steps.map((label, i) => {
    const state = i === C.step ? "now" : i < C.step || i <= C.far ? "done" : "todo";
    const reachable = i <= C.far || i === C.step + 1;
    return `<li class="${state}"><button type="button" data-step="${i}" ${reachable ? "" : "disabled"} ${i === C.step ? 'aria-current="step"' : ""}>
      <span class="dot">${state === "done" && i < C.step ? check : i + 1}</span><span class="lbl">${esc(label)}</span></button></li>`;
  }).join("");
  $("wiz-steps").style.setProperty("--progress", `${(C.step / 4) * 100}%`);
}

function renderPane(animate) {
  const lang = getLang(), K = COPY[lang], li = lang === "en" ? 0 : 1, pane = $("wiz-pane");
  renderSteps();
  let body = "";
  if (C.step === 0) {
    const list = sites(), shown = C.allSites ? list : list.slice(0, Math.max(4, list.filter((x) => x.d != null).length));
    body = `<div class="opt-grid" role="radiogroup">${shown.map(({ site, d }) => `
      <button type="button" class="opt site-opt" role="radio" aria-checked="${site.id === C.site}" data-site="${site.id}">
        <span class="opt-top"><span class="opt-name">${esc(L(site.name))}</span>${check}</span>
        <span class="opt-meta">${esc(site.program)}</span>
        <span class="opt-tags">${d != null ? `<span class="tag near">${K.near} · ${lang === "es" ? `${(d / 1000).toFixed(1)} km` : `${(d / MILE).toFixed(1)} mi`}</span>` : ""}${site.contaminants.slice(0, 3).map((c) => `<span class="tag">${esc(c)}</span>`).join("")}</span>
      </button>`).join("")}</div>
      ${list.length > shown.length || C.allSites ? `<button type="button" class="link-btn" id="more-sites">${C.allSites ? K.fewer : K.more(list.length)}</button>` : ""}`;
  } else if (C.step === 1) {
    const site = S.D.sites.find((s) => s.id === C.site);
    body = `<div class="pills" role="radiogroup">${Object.entries(CONCERNS).map(([k, v]) => `<button type="button" class="pill" role="radio" aria-checked="${k === C.concern}" data-concern="${k}">${esc(v[2 + li])}</button>`).join("")}</div>
      <div class="sub-h"><span>${K.facts}</span><span class="muted">${K.factsSub} · ${esc(L(site.name))}</span></div>
      <div class="opt-list">${factsShown(site).map((f) => `
        <button type="button" class="opt fact-opt" aria-pressed="${C.evidence.has(f.id)}" data-ev="${f.id}">
          <span class="box">${check}</span><span><span class="opt-text">${esc(f[lang])}</span><span class="opt-meta">${esc(S.D.sources[f.sourceId]?.title || "")}</span></span>
        </button>`).join("")}</div>
      ${site.facts.length > 5 ? `<button type="button" class="link-btn" id="more-facts">${C.allFacts ? K.fewerFacts : K.moreFacts(site.facts.length)}</button>` : ""}`;
  } else if (C.step === 2) {
    body = `<div class="opt-grid two">${Object.entries(REQUESTS).map(([k, v]) => `
      <button type="button" class="opt req-opt" aria-pressed="${C.requests.has(k)}" data-req="${k}">
        <span class="opt-top"><span class="opt-name">${esc(v[2 + li])}</span>${check}</span><span class="opt-meta">${esc(v[li])}</span>
      </button>`).join("")}</div>`;
  } else if (C.step === 3) {
    const f = (id, label, ph, val, area, opt) => `<label class="ff"><span class="ff-l">${label}${opt ? ` <span class="muted">(${K.optional})</span>` : ""}</span>
      ${area ? `<textarea id="${id}" rows="3" placeholder="${esc(ph)}">${esc(val)}</textarea>` : `<input id="${id}" type="text" placeholder="${esc(ph)}" value="${esc(val)}">`}</label>`;
    body = `<div class="ff-grid">${f("w-loc", K.loc, K.locPh, C.loc)}${f("w-name", K.name, "", C.name, false, true)}${f("w-rel", K.rel, K.relPh, C.rel, true, true)}${f("w-txt", K.txt, K.txtPh, C.txt, true, true)}</div>`;
  } else {
    body = `<div class="review">
      <div class="paper-col letter-panel" id="letter-panel">
        <div class="lp-waves" id="lp-waves" aria-hidden="true"></div>
        <div class="lp-top"><span class="lp-k"><i></i>${esc(K.ready)}</span>
          <div class="seg dark" role="group">${K.toggle.map((t, i) => `<button type="button" data-l="${i ? "es" : "en"}" aria-pressed="${C.lang === (i ? "es" : "en")}">${t}</button>`).join("")}</div></div>
        <pre class="paper" id="letter" tabindex="0" aria-live="off"></pre>
        <div class="copy-row"><button type="button" class="hd-cta" id="copy">${pillArrows()}</button><span class="small" id="copied" aria-live="polite"></span></div>
      </div>
      <aside class="send-col">
        <div class="send-card"><p class="eyebrow">${K.sendTo}</p><p class="mono small selectable">ADEQ, Waste Programs Division<br>400 W. Congress St., Suite 433<br>Tucson, AZ 85701</p><p class="small muted">${T("whereBody")}</p></div>
        <details class="send-card"><summary>${K.windows}</summary><ul class="plain" id="windows"></ul><p class="small muted">${T("windowsNote")} <a href="https://azdeq.gov/WQARF-Registry" target="_blank" rel="noopener">azdeq.gov/WQARF-Registry</a></p></details>
      </aside></div>`;
  }
  pane.innerHTML = `<p class="wiz-count">${K.stepOf(C.step + 1, 5)}</p><h2 class="wiz-title">${esc(K.titles[C.step])}</h2><p class="wiz-sub">${esc(K.subs[C.step])}</p>${body}`;
  if (animate) { pane.classList.remove("enter"); void pane.offsetWidth; pane.classList.add("enter"); }
  bindPane();
  if (C.step === 4) {
    // The classic touches on the finished comment: tech-text title, ASCII waves, and the letter decoding in.
    new TechText(pane.querySelector(".wiz-title"), { auto: false, clickKick: false, autoKick: 0 });
    const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    C.waves = new AsciiWaves($("lp-waves"), { color: "#dfe7e8", hasCursorInteraction: false, elementSize: 11, speed: 0.8,
      mask: (x, y) => 0.04 + 0.6 * smooth(0.45, 1, x) * (1 - smooth(0.25, 1, y)) });
    renderLetter();
  }
  updateNav();
}

const pillArrows = () => { const a = '<svg viewBox="0 0 24 24" class="%" aria-hidden="true"><path d="M16.1716 10.9999L10.8076 5.63589L12.2218 4.22168L20 11.9999L12.2218 19.778L10.8076 18.3638L16.1716 12.9999H4V10.9999H16.1716Z"></path></svg>'; return a.replace("%", "arr-2") + `<span class="text">${esc(T("copy"))}</span><span class="circle" aria-hidden="true"></span>` + a.replace("%", "arr-1"); };

function bindPane() {
  const pane = $("wiz-pane");
  pane.querySelectorAll("[data-site]").forEach((b) => b.addEventListener("click", () => { C.picked = true; pickSite(b.dataset.site); pane.querySelectorAll("[data-site]").forEach((x) => x.setAttribute("aria-checked", x === b)); updateNav(); }));
  $("more-sites")?.addEventListener("click", () => { C.allSites = !C.allSites; renderPane(false); });
  $("more-facts")?.addEventListener("click", () => { C.allFacts = !C.allFacts; renderPane(false); });
  pane.querySelectorAll("[data-concern]").forEach((b) => b.addEventListener("click", () => { C.concern = b.dataset.concern; pane.querySelectorAll("[data-concern]").forEach((x) => x.setAttribute("aria-checked", x === b)); }));
  pane.querySelectorAll("[data-ev]").forEach((b) => b.addEventListener("click", () => { const on = !C.evidence.has(b.dataset.ev); on ? C.evidence.add(b.dataset.ev) : C.evidence.delete(b.dataset.ev); b.setAttribute("aria-pressed", on); updateNav(); }));
  pane.querySelectorAll("[data-req]").forEach((b) => b.addEventListener("click", () => { const on = !C.requests.has(b.dataset.req); on ? C.requests.add(b.dataset.req) : C.requests.delete(b.dataset.req); b.setAttribute("aria-pressed", on); updateNav(); }));
  [["w-loc", "loc"], ["w-rel", "rel"], ["w-txt", "txt"], ["w-name", "name"]].forEach(([id, k]) => $(id)?.addEventListener("input", (e) => { C[k] = e.target.value; updateNav(); }));
  pane.querySelectorAll(".seg [data-l]").forEach((b) => b.addEventListener("click", () => { C.lang = b.dataset.l; pane.querySelectorAll(".seg [data-l]").forEach((x) => x.setAttribute("aria-pressed", x === b)); renderLetter(); }));
  $("copy")?.addEventListener("click", () => {
    const text = C.letterText || $("letter").textContent;
    finishDecode();
    const done = (msg) => {
      $("copied").textContent = msg;
      pillText("copy", COPY[getLang()].copied);
      // A burst in the waves and a flash on the panel, then back to calm.
      const panel = $("letter-panel");
      panel?.classList.remove("flash"); void panel?.offsetWidth; panel?.classList.add("flash");
      if (C.waves) { Object.assign(C.waves.o, { speed: 3.2, intensity: 1.25 }); clearTimeout(C.calm); C.calm = setTimeout(() => C.waves && Object.assign(C.waves.o, { speed: 0.8, intensity: 1 }), 1400); }
      clearTimeout(C.reset); C.reset = setTimeout(() => pillText("copy", T("copy")), 2600);
    };
    const select = () => { const r = document.createRange(); r.selectNodeContents($("letter")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); done(T("copiedSel")); };
    try { navigator.clipboard.writeText(text).then(() => done(T("copiedOk")), select); } catch (e) { select(); }
  });
  if ($("windows")) {
    const civic = S.D.sites.flatMap((s) => s.facts.filter((f) => f.kind === "civic" && f.quote.startsWith("Dates")).map((f) => ({ s, f })));
    $("windows").innerHTML = civic.map(({ s, f }) => `<li><span>${esc(L(s.name))}</span><span class="mono small">${esc(f.quote.replace("Dates: ", ""))} · ${T("closed")}</span></li>`).join("");
  }
}

function updateNav() {
  const K = COPY[getLang()], p = problem(C.step);
  $("wiz-back").textContent = `← ${K.back}`;
  $("wiz-back").hidden = C.step === 0;
  $("wiz-next").hidden = C.step === 4;
  $("wiz-next").disabled = !!p;
  pillText("wiz-next", C.step === 3 ? K.review : K.next);
  $("wiz-hint").textContent = p || "";
  // A step becomes reachable from the progress bar once everything before it is complete.
  $("wiz-steps").querySelectorAll("button[data-step]").forEach((b) => { const i = +b.dataset.step; let ok = i <= C.far || i === C.step + 1; for (let j = 0; j < i && ok; j++) if (problem(j)) ok = false; b.disabled = !ok && i !== C.step; });
}

function renderLetter() {
  if (!S?.D || !$("letter")) return;
  const l = C.lang, i = l === "en" ? 0 : 1;
  const site = S.D.sites.find((s) => s.id === C.site);
  const ev = site.facts.filter((f) => C.evidence.has(f.id));
  const loc = C.loc.trim(), rel = C.rel.trim(), txt = C.txt.trim(), name = C.name.trim();
  const date = new Date().toLocaleDateString(l === "en" ? "en-US" : "es-MX", { year: "numeric", month: "long", day: "numeric" });
  const evidence = ev.map((f, n) => `  ${n + 1}. ${f[l]}\n     ${l === "en" ? "Source" : "Fuente"}: "${f.quote}"\n     (${S.D.sources[f.sourceId]?.title || f.sourceId})`).join("\n");
  const reqs = [...C.requests].map((r, n) => `  ${n + 1}. ${REQUESTS[r][i]}`).join("\n");
  const signer = name || (l === "en" ? "[Your name]" : "[Su nombre]");
  const own = txt ? `\n\n${txt}` : "";
  C.letterText = l === "en"
    ? `${date}\n\nTo: Arizona Department of Environmental Quality, Waste Programs Division\nRe: Public comment on the proposed remedial action plan for ${site.name.en}\n\nI am submitting this formal public comment regarding ${CONCERNS[C.concern][0]} at the ${site.name.en} site.${rel ? ` ${rel}` : ""} My concern relates to the area ${loc}.${own}\n\nEvidence from the agency's own records:\n${evidence}\n\nSpecific requests:\n${reqs}\n\nUnder A.A.C. R18-16-410, the Record of Decision must include a comprehensive responsiveness summary regarding all comments received on the proposed remedial action plan. I ask that this comment and ADEQ's response be included in that summary.\n\nRespectfully,\n${signer}`
    : `${date}\n\nPara: Departamento de Calidad Ambiental de Arizona (ADEQ), División de Programas de Residuos\nAsunto: Comentario público sobre el plan de acción de remediación propuesto para ${site.name.es}\n\nPresento este comentario público formal sobre ${CONCERNS[C.concern][1]} en el sitio ${site.name.es}.${rel ? ` ${rel}` : ""} Mi preocupación se refiere al área ${loc}.${own}\n\nEvidencia de los propios registros de la agencia:\n${evidence}\n\nPeticiones específicas:\n${reqs}\n\nSegún A.A.C. R18-16-410, el Registro de Decisión debe incluir un resumen completo de respuestas a todos los comentarios recibidos sobre el plan de acción de remediación propuesto. Solicito que este comentario y la respuesta de ADEQ se incluyan en ese resumen.\n\nAtentamente,\n${signer}`;
  decode($("letter"), C.letterText);
}

/* The letter "decodes" in: a front of ASCII glyphs runs ahead of the final text. */
const GLYPHS = " .:-+*=%@#";
let decodeRaf = 0, decodeEl = null, decodeText = "";
function finishDecode() { cancelAnimationFrame(decodeRaf); decodeRaf = 0; if (decodeEl) decodeEl.textContent = decodeText; }
function decode(el, text) {
  finishDecode();
  decodeEl = el; decodeText = text;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = text; return; }
  const n = text.length, front = 28, ms = Math.min(1600, 500 + n * 0.9), t0 = performance.now();
  const step = (now) => {
    const u = Math.min(1, (now - t0) / ms), shown = Math.floor(u * (n + front));
    let out = text.slice(0, Math.max(0, shown - front));
    for (let i = Math.max(0, shown - front); i < Math.min(n, shown); i++) { const ch = text[i]; out += ch === "\n" || ch === " " ? ch : GLYPHS[1 + ((i * 7 + (now / 40) | 0) % (GLYPHS.length - 1))]; }
    el.textContent = out;
    if (u < 1) decodeRaf = requestAnimationFrame(step); else { decodeRaf = 0; el.textContent = text; }
  };
  decodeRaf = requestAnimationFrame(step);
}
