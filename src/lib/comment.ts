import type { Lang, Site, SiteFact } from "./types";

/**
 * "Say Something" civic module.
 *
 * Turns a resident's concern into a structured public comment that names the
 * specific site, cites the agency's own documents, describes the location in
 * general terms (neighborhood / cross streets — never a home address), and ends
 * with a concrete request. Under Arizona's WQARF rules (A.A.C. R18-16-410), the
 * Record of Decision must include "a comprehensive responsiveness summary regarding
 * all comments received on the proposed remedial action plan."
 */

export type ConcernType = "private-well" | "health" | "notification" | "cleanup-speed" | "language-access" | "other";
export type RequestType = "testing" | "spanish-materials" | "public-meeting" | "faster-cleanup" | "written-response";

export interface CommentInput {
  site: Site;
  concern: ConcernType;
  requests: RequestType[];
  evidence: SiteFact[];
  locationDescription: string; // e.g. "near S 6th Ave & 36th St"
  relationship: string; // e.g. "I have lived in South Tucson for 12 years"
  personalStatement: string;
  name?: string;
  lang: Lang;
  documentTitle?: string; // e.g. "Proposed Remedial Action Plan"
}

const CONCERN: Record<ConcernType, { en: string; es: string }> = {
  "private-well": { en: "the safety of private wells in my area", es: "la seguridad de los pozos privados en mi área" },
  health: { en: "possible health effects on my family and neighbors", es: "los posibles efectos en la salud de mi familia y vecinos" },
  notification: { en: "how residents are notified about contamination and cleanup decisions", es: "cómo se notifica a los residentes sobre la contaminación y las decisiones de limpieza" },
  "cleanup-speed": { en: "the pace of the cleanup", es: "el ritmo de la limpieza" },
  "language-access": { en: "access to information in Spanish", es: "el acceso a información en español" },
  other: { en: "the proposed plan for this site", es: "el plan propuesto para este sitio" },
};

const REQUEST: Record<RequestType, { en: string; es: string }> = {
  testing: { en: "Offer free testing of private wells within and near the site boundary.", es: "Ofrecer análisis gratuitos de pozos privados dentro y cerca del límite del sitio." },
  "spanish-materials": { en: "Publish all fact sheets, notices, and the final decision in Spanish as well as English.", es: "Publicar todas las hojas informativas, avisos y la decisión final en español además de inglés." },
  "public-meeting": { en: "Hold an in-person public meeting in the affected neighborhood, with Spanish interpretation.", es: "Realizar una reunión pública en persona en el vecindario afectado, con interpretación al español." },
  "faster-cleanup": { en: "Explain the cleanup timeline and what would be needed to complete it sooner.", es: "Explicar el calendario de limpieza y lo que se necesitaría para terminarla antes." },
  "written-response": { en: "Respond to this comment in writing in the responsiveness summary.", es: "Responder a este comentario por escrito en el resumen de respuestas." },
};

export function validateComment(input: CommentInput): string[] {
  const problems: string[] = [];
  const t = (en: string, es: string) => (input.lang === "en" ? en : es);
  if (input.evidence.length === 0) problems.push(t("Cite at least one fact from the agency's documents.", "Cite al menos un dato de los documentos de la agencia."));
  if (input.requests.length === 0) problems.push(t("Choose at least one specific request.", "Elija al menos una petición específica."));
  if (!input.locationDescription.trim()) problems.push(t("Describe the general location (cross streets or neighborhood).", "Describa la ubicación general (calles o vecindario)."));
  if (/\b\d{3,6}\s+[NSEW]\b/i.test(input.locationDescription)) {
    problems.push(t("Use cross streets instead of your house number — public comments become public record.", "Use calles cercanas en lugar de su número de casa — los comentarios públicos son registro público."));
  }
  return problems;
}

export function buildFormalComment(input: CommentInput, today = new Date()): string {
  const L = input.lang;
  const date = today.toLocaleDateString(L === "en" ? "en-US" : "es-MX", { year: "numeric", month: "long", day: "numeric" });
  const doc = input.documentTitle ?? (L === "en" ? "the proposed remedial action plan" : "el plan de acción de remediación propuesto");
  const evidence = input.evidence
    .map((f, i) => `  ${i + 1}. ${L === "en" ? f.en : f.es}\n     ${L === "en" ? "Source" : "Fuente"}: "${f.quote}"`)
    .join("\n");
  const requests = input.requests.map((r, i) => `  ${i + 1}. ${REQUEST[r][L]}`).join("\n");
  const signer = input.name?.trim() || (L === "en" ? "[Your name]" : "[Su nombre]");

  if (L === "en") {
    return `${date}

To: Arizona Department of Environmental Quality, Waste Programs Division
Re: Public comment on ${doc} — ${input.site.name.en}

I am submitting this formal public comment regarding ${CONCERN[input.concern].en} at the ${input.site.name.en} site. ${input.relationship.trim()} My concern relates to the area ${input.locationDescription.trim()}.

${input.personalStatement.trim()}

Evidence from the agency's own records:
${evidence}

Specific requests:
${requests}

Under A.A.C. R18-16-410, the Record of Decision must include a comprehensive responsiveness summary regarding all comments received on the proposed remedial action plan. I ask that this comment and ADEQ's response be included in that summary.

Respectfully,
${signer}
`;
  }
  return `${date}

Para: Departamento de Calidad Ambiental de Arizona (ADEQ), División de Programas de Residuos
Asunto: Comentario público sobre ${doc} — ${input.site.name.es}

Presento este comentario público formal sobre ${CONCERN[input.concern].es} en el sitio ${input.site.name.es}. ${input.relationship.trim()} Mi preocupación se refiere al área ${input.locationDescription.trim()}.

${input.personalStatement.trim()}

Evidencia de los propios registros de la agencia:
${evidence}

Peticiones específicas:
${requests}

Según A.A.C. R18-16-410, el Registro de Decisión debe incluir un resumen completo de respuestas a todos los comentarios recibidos sobre el plan de acción de remediación propuesto. Solicito que este comentario y la respuesta de ADEQ se incluyan en ese resumen.

Atentamente,
${signer}
`;
}

export const CONCERN_LABELS = CONCERN;
export const REQUEST_LABELS = REQUEST;
