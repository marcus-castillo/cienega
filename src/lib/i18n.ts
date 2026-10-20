import type { Lang } from "./types";

const STRINGS = {
  tagline: { en: "Translating water data into civic action", es: "Convirtiendo datos del agua en acción cívica" },
  searchLabel: { en: "Enter a Tucson address, cross streets, or place", es: "Escriba una dirección, cruce de calles o lugar en Tucson" },
  searchPlaceholder: { en: "e.g. 1601 S 6th Ave  ·  Valencia & Nogales Hwy", es: "ej. 1601 S 6th Ave  ·  Valencia y Nogales Hwy" },
  search: { en: "Check my water", es: "Revisar mi agua" },
  useLocation: { en: "Use my location", es: "Usar mi ubicación" },
  notFound: { en: "We couldn't place that address. Try cross streets like \"Ajo & 6th Ave\".", es: "No pudimos ubicar esa dirección. Pruebe con calles como \"Ajo y 6th Ave\"." },
  privacy: {
    en: "Your exact location never leaves this device. We round it to a ~1 km square and only send public site IDs to our server.",
    es: "Su ubicación exacta nunca sale de este dispositivo. La redondeamos a un cuadro de ~1 km y solo enviamos identificadores públicos de sitios a nuestro servidor.",
  },
  nearby: { en: "Contamination sites near you", es: "Sitios de contaminación cerca de usted" },
  noneNearby: { en: "No known groundwater contamination sites within 2 miles of this area in our database.", es: "No hay sitios conocidos de contaminación de agua subterránea a menos de 3 km de esta área en nuestra base de datos." },
  summary: { en: "Plain-language health summary", es: "Resumen de salud en lenguaje sencillo" },
  verified: { en: "Verified against source", es: "Verificado con la fuente" },
  removed: { en: "statements removed by the verification guardrail", es: "afirmaciones eliminadas por el filtro de verificación" },
  sources: { en: "Sources", es: "Fuentes" },
  levels: { en: "Reported chemical levels", es: "Niveles químicos reportados" },
  limits: { en: "Health benchmarks", es: "Límites de salud" },
  sayTitle: { en: "Say Something", es: "Dígalo" },
  sayIntro: {
    en: "Turn your concern into a formal public comment that cites the agency's own records. Comments on a proposed cleanup plan must be answered in ADEQ's responsiveness summary.",
    es: "Convierta su preocupación en un comentario público formal que cite los propios registros de la agencia. Los comentarios sobre un plan de limpieza propuesto deben ser respondidos en el resumen de respuestas de ADEQ.",
  },
  tapWater: {
    en: "Most Tucson homes get city water. Tucson Water shut down contaminated city wells and treats water before delivery. These sites matter most if you use a private well, garden with well water, or want a say in the cleanup.",
    es: "La mayoría de los hogares de Tucson reciben agua de la ciudad. Tucson Water cerró los pozos contaminados y trata el agua antes de entregarla. Estos sitios importan más si usa un pozo privado, riega con agua de pozo o quiere opinar sobre la limpieza.",
  },
} as const;

export type StringKey = keyof typeof STRINGS;
export const t = (key: StringKey, lang: Lang) => STRINGS[key][lang];
