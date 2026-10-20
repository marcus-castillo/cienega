// "How it works": architecture diagram, the guardrail code, a live playground, and the privacy payload.
import { verifyClaimGrounding, normalizeForMatch, MIN_CITATION_LENGTH } from "./guardrail.js";
import { T, getLang } from "./i18n.js";
import { $, esc, fmt } from "./util.js";
import { AsciiWaves } from "./ascii-waves.js";

let S = null;
let chapter = 0;

/** Show one chapter at a time; the band's stage chips jump to the chapter that explains them. */
function openChapter(i, { scroll = false } = {}) {
  chapter = Math.max(0, Math.min(3, i));
  document.querySelectorAll(".how-page").forEach((p) => {
    const on = +p.dataset.page === chapter;
    p.hidden = !on;
    if (on) { p.classList.remove("enter"); void p.offsetWidth; p.classList.add("enter"); }
  });
  document.querySelectorAll(".how-nav button").forEach((b) => b.setAttribute("aria-current", String(+b.dataset.ch === chapter)));
  footer();
  if (scroll) $("how-book").scrollIntoView({ behavior: "smooth", block: "start" });
}

function footer() {
  const names = ["ch1", "ch2", "ch3", "ch4"];
  $("how-prev").hidden = chapter === 0;
  $("how-prev").textContent = chapter ? `← ${T(names[chapter - 1])}` : "";
  $("how-next").hidden = chapter === 3;
  $("how-next").innerHTML = chapter < 3 ? `<span class="muted">${esc(T("howNextCh"))}</span> ${esc(T(names[chapter + 1]))} →` : "";
}

export function initHow(state) {
  S = state;
  $("p-claim").value = "One well near the base had PFAS at 120 times the EPA advisory.";
  $("p-cite").value = "Another monitoring well contained about 30 times the EPA health advisory level of 70 parts per trillion";
  $("p-run").addEventListener("click", run);
  // A result only shows after a check is run, and clears as soon as either field changes.
  ["p-claim", "p-cite"].forEach((id) => $(id).addEventListener("input", () => ($("p-out").innerHTML = "")));
  $("p-ex1").addEventListener("click", () => { $("p-claim").value = "One well near the base had PFAS at 120 times the EPA advisory."; $("p-cite").value = "Another monitoring well contained about 30 times the EPA health advisory level of 70 parts per trillion"; run(); });
  $("p-ex2").addEventListener("click", () => { $("p-claim").value = "South Tucson tap water is unsafe to drink."; $("p-cite").value = "Tap water in South Tucson is currently unsafe to drink."; run(); });
  $("p-ex3").addEventListener("click", () => { $("p-claim").value = "In 1981, EPA and the City of Tucson found unsafe levels of TCE in several city wells."; $("p-cite").value = "EPA began groundwater sampling with the City of Tucson in 1981, finding unsafe levels of trichloroethylene (TCE) in several municipal water wells."; run(); });
  $("code").innerHTML = CODE;
  // Waves rise from the lower right of the band, like data flowing in.
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  new AsciiWaves($("how-waves"), {
    color: "#dfe7e8", hasCursorInteraction: false, elementSize: 11, speed: 0.7, waveTwist: 0.18,
    mask: (x, y) => (innerWidth < 760 ? 0.03 + 0.4 * smooth(0.5, 1, x) * smooth(0.55, 1, y) : 0.04 + 0.92 * smooth(0.3, 0.95, x) * smooth(0.15, 0.95, y)),
  });
  document.querySelectorAll(".how-nav button").forEach((b) => b.addEventListener("click", () => openChapter(+b.dataset.ch)));
  document.querySelectorAll(".how-flow button").forEach((b) => b.addEventListener("click", () => openChapter(+b.dataset.ch, { scroll: true })));
  $("how-prev").addEventListener("click", () => openChapter(chapter - 1));
  $("how-next").addEventListener("click", () => openChapter(chapter + 1));
  renderHow(state);
  footer();
}

function run() {
  const claim = { id: "p", en: $("p-claim").value, es: "", citationSource: $("p-cite").value };
  const r = verifyClaimGrounding([claim], S.D.chunks);
  if (r.claims.length) {
    const c = r.claims[0]._chunk, src = S.D.sources[c.documentId];
    $("p-out").innerHTML = `<div class="verdict ok"><span class="v-mark">✓</span><div><strong>${T("okFound")}</strong> <a href="${esc(src.url)}${c.page ? `#page=${c.page}` : ""}" target="_blank" rel="noopener">${esc(src.title)}</a>${c.page ? `, ${T("page")} ${c.page}` : ""}.</div></div>`;
  } else {
    const x = r.rejected[0];
    const why = x.reason === "number"
      ? (getLang() === "es" ? `La afirmación dice ${x.detail.join(", ")}, pero la evidencia citada no contiene ese número.` : `The claim says ${x.detail.join(", ")}, but the cited evidence doesn't contain that number.`)
      : x.reason === "short" ? T("tooShort") : T("notInSource");
    $("p-out").innerHTML = `<div class="verdict bad"><span class="v-mark">✕</span><div><strong>${T("badRemoved")}</strong> ${esc(why)}</div></div>`;
  }
}

export function renderHow(state) {
  S = state;
  if (!S?.D) return;
  const es = getLang() === "es";
  const c = S.D.counts;
  const box = (x, y, w, t1, t2, dark, dashed) => `<g>
    <rect x="${x}" y="${y}" width="${w}" height="62" fill="${dark ? "#000" : "#fff"}" stroke="#000" stroke-width="1.2" ${dashed ? 'stroke-dasharray="5 3"' : ""}/>
    <text x="${x + 14}" y="${y + 27}" font-size="15" font-weight="500" fill="${dark ? "#fff" : "#000"}">${esc(t1)}</text>
    <text x="${x + 14}" y="${y + 47}" font-size="12.5" fill="${dark ? "#d0d0d0" : "#555"}" font-family="IBM Plex Mono, monospace">${esc(t2)}</text></g>`;
  // Each arrow carries a slow moving dash, so the diagram reads as a flow.
  const arrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-width="1.2" marker-end="url(#ah)"/><line class="flow" x1="${x1}" y1="${y1}" x2="${x2 - (x2 > x1 ? 6 : 0)}" y2="${y2 - (y2 > y1 ? 6 : 0)}"/>`;
  $("arch").innerHTML = `<svg viewBox="0 0 1000 320" role="img" aria-label="Architecture diagram" font-family="IBM Plex Sans, sans-serif">
    <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#000"/></marker></defs>
    ${box(0, 10, 220, es ? "Informes y datos públicos" : "Public reports & datasets", `EPA · ADEQ · USGS · ADWR`)}
    ${box(260, 10, 220, es ? "Leer, dividir, indexar" : "Read, chunk, index", `${fmt(c.documentChunks)} passages`)}
    ${box(520, 10, 220, es ? "Base de datos buscable" : "Searchable database", "Supabase + pgvector")}
    ${box(780, 10, 220, es ? "Búsqueda de documentos" : "Document search", "match_document_chunks()")}
    ${box(0, 128, 220, es ? "Dirección del residente" : "Resident's address", es ? "se queda en el equipo" : "stays on the device", false, true)}
    ${box(260, 128, 220, es ? "Cuadro de privacidad de 1 km" : "1 km privacy square", es ? "→ solo IDs de sitios" : "→ public site IDs only", false, true)}
    ${box(520, 128, 220, es ? "Borrador bilingüe" : "Bilingual draft", es ? "cada dato + cita exacta" : "each claim + exact quote")}
    ${box(780, 128, 220, es ? "Filtro de verificación" : "Verification guardrail", "verifyClaimGrounding()", true)}
    ${box(520, 248, 480, es ? "Resumen verificado · Dígalo" : "Verified summary · Say Something", es ? "solo datos respaldados palabra por palabra" : "only claims backed word for word by the record")}
    ${arrow(220, 41, 258, 41)}${arrow(480, 41, 518, 41)}${arrow(740, 41, 778, 41)}${arrow(890, 72, 890, 126)}
    ${arrow(220, 159, 258, 159)}${arrow(480, 159, 518, 159)}${arrow(740, 159, 778, 159)}${arrow(890, 190, 890, 246)}
  </svg>
  <ol class="arch-list">${[
    [es ? "Informes y datos públicos" : "Public reports & datasets", "EPA · ADEQ · USGS · ADWR"],
    [es ? "Leer, dividir, indexar" : "Read, chunk, index", `${fmt(c.documentChunks)} passages`],
    [es ? "Su dirección → cuadro de 1 km" : "Your address → 1 km square", es ? "se queda en el equipo" : "stays on the device", "local"],
    [es ? "Búsqueda de documentos" : "Document search", "match_document_chunks()"],
    [es ? "Borrador bilingüe" : "Bilingual draft", es ? "cada dato + cita exacta" : "each claim + exact quote"],
    [es ? "Filtro de verificación" : "Verification guardrail", "verifyClaimGrounding()", "dark"],
    [es ? "Resumen verificado · Dígalo" : "Verified summary · Say Something", es ? "solo datos respaldados" : "only claims backed by the record"],
  ].map(([t, m, k]) => `<li class="${k || ""}"><strong>${esc(t)}</strong><span>${esc(m)}</span></li>`).join("")}</ol>`;
  $("how-stats").innerHTML = [[c.documentChunks, "statPassages"], [Object.keys(S.D.sources).length, "statDocs"], [c.total, "statRecordsShort"]].map(([n, k]) => `<div><dt>${fmt(n)}</dt><dd>${T(k)}</dd></div>`).join("");
  footer();
  const local = { typed: S.matched || "—", privacyCell: S.cell?.id, cellCenter: S.cell?.center, nearbySites: S.nearby.map((n) => n.site.id), waterProvider: S.provider?.pwsid || null };
  $("pay-local").textContent = JSON.stringify(local, null, 2);
  $("pay-sent").textContent = "POST /api/summary\n" + JSON.stringify({ siteIds: S.nearby.map((n) => n.site.id).sort(), lang: getLang() }, null, 2);
}

const CODE = `<span class="c">// Fact Verification Guardrail: Suppresses any unverified AI output</span>
<span class="k">export async function</span> verifyClaimGrounding(
  claims: GeneratedClaim[],
  contextChunks: DocumentChunk[]
): Promise&lt;VerificationResult&gt; {
  <span class="k">const</span> rejected: RejectedClaim[] = [];

  <span class="k">const</span> verifiedClaims = claims.filter((claim) =&gt; {
    <span class="c">// Cross-references generated claim with raw government document source</span>
    <span class="k">if</span> (!citationIsInSource(claim, contextChunks)) {
      rejected.push({ claim, reason: "Citation not found word-for-word" });
      <span class="k">return false</span>;
    }
    <span class="k">if</span> (!numbersAreSupported(claim)) {
      rejected.push({ claim, reason: "Number not in cited evidence" });
      <span class="k">return false</span>;
    }
    <span class="k">return true</span>;
  });

  <span class="k">return</span> { claims: verifiedClaims, grounded: verifiedClaims.length === claims.length, rejected };
}

<span class="c">// A quote must be 20+ characters: "".includes("") is true,</span>
<span class="c">// so an empty citation would otherwise match every document.</span>
<span class="k">function</span> citationIsInSource(claim, chunks) {
  <span class="k">const</span> quote = normalizeForMatch(claim.citationSource);
  <span class="k">if</span> (quote.length &lt; MIN_CITATION_LENGTH) <span class="k">return false</span>;
  <span class="k">return</span> chunks.some((c) =&gt; normalizeForMatch(c.text).includes(quote));
}`;
