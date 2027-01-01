// Terms & disclaimer page (English / Spanish). Plain text only; no data is collected by this page.
import { getLang } from "./i18n.js";
import { $ } from "./util.js";

const ISSUES = "https://github.com/marcus-castillo/cienega/issues";
const UPDATED = { en: "Last updated January 1, 2027", es: "Última actualización: 1 de enero de 2027" };

const EN = `
<h1 class="page-title">Terms &amp; disclaimer</h1>
<p class="updated">${UPDATED.en}</p>
<p>Cienega is a free, open-source project built by a student. By using this site you agree to the terms below.</p>

<h2>1. Not affiliated with any agency</h2>
<p>Cienega is independent. It is not run, sponsored or endorsed by the EPA, the Arizona Department of Environmental Quality (ADEQ), the Arizona Department of Water Resources, the U.S. Geological Survey, Pima County, Tucson Water or any other government agency or utility. Agency names appear only to identify where information comes from.</p>

<h2>2. Information only, not advice</h2>
<p>Cienega explains public records in plain language. It is not medical, legal, real-estate or financial advice, and it does not tell you whether your water is safe to drink.</p>
<div class="callout"><strong>About your tap water:</strong> groundwater samples shown here are usually untreated water taken from wells, not the water that comes out of your tap. For your tap water, check your water provider's annual water quality report (Consumer Confidence Report) or contact the provider directly. For official cleanup information, contact ADEQ or the EPA.</div>

<h2>3. Accuracy and limits</h2>
<ul>
  <li>The information comes from public government records and was current when it was downloaded. It may be incomplete or out of date, and errors can exist in the original records or in how Cienega processed them.</li>
  <li>Locations are approximate. To protect your privacy, your address is reduced to a roughly 1 km area, so results describe the area, not your specific property.</li>
  <li>A site, facility or company appearing on Cienega means it appears in public records. It is not an accusation of wrongdoing and does not mean anyone has been harmed.</li>
  <li>Every statement links to its original source. Please check that source before relying on anything here.</li>
</ul>

<h2>4. No warranty</h2>
<p>Cienega is provided "as is" and "as available," without warranties of any kind. To the fullest extent allowed by law, the people who made Cienega are not responsible for any loss or damage that results from using it or relying on it.</p>

<h2>5. Privacy</h2>
<ul>
  <li>No accounts, no ads and no tracking.</li>
  <li>Address search runs in your browser. Your address and location are not sent to Cienega's server.</li>
  <li>Comments you write in Say Something stay in your browser until you copy them. Cienega does not send or store them.</li>
  <li>Your language choice is saved in your browser so the site remembers it.</li>
  <li>Fonts are loaded from Google Fonts, and the site is hosted by Vercel. Like any website, those services receive basic request information such as your IP address.</li>
</ul>

<h2>6. Corrections</h2>
<p>If you find an error, please <a href="${ISSUES}" target="_blank" rel="noopener">report it on GitHub</a> with a link to the source. Reported errors are reviewed and corrected.</p>

<h2>7. Open source and credits</h2>
<p>Cienega's code is released under the MIT license. Data sources are listed on the <a href="#sources">Sources</a> page, and third-party code and design credits are listed in the project's <a href="https://github.com/marcus-castillo/cienega#readme" target="_blank" rel="noopener">README</a>.</p>
`;

const ES = `
<h1 class="page-title">Términos y aviso legal</h1>
<p class="updated">${UPDATED.es}</p>
<p>Cienega es un proyecto gratuito y de código abierto creado por un estudiante. Al usar este sitio, usted acepta los siguientes términos.</p>

<h2>1. Sin afiliación con ninguna agencia</h2>
<p>Cienega es independiente. No es operado, patrocinado ni respaldado por la EPA, el Departamento de Calidad Ambiental de Arizona (ADEQ), el Departamento de Recursos Hídricos de Arizona, el Servicio Geológico de EE. UU., el Condado de Pima, Tucson Water ni ninguna otra agencia de gobierno o empresa de servicios. Los nombres de las agencias aparecen solo para indicar de dónde viene la información.</p>

<h2>2. Solo información, no asesoría</h2>
<p>Cienega explica registros públicos en lenguaje sencillo. No es asesoría médica, legal, inmobiliaria ni financiera, y no le dice si su agua es segura para beber.</p>
<div class="callout"><strong>Sobre el agua de su llave:</strong> las muestras de agua subterránea que aparecen aquí suelen ser agua sin tratar tomada de pozos, no el agua que sale de su llave. Para el agua de su llave, consulte el informe anual de calidad del agua de su proveedor (Informe de Confianza del Consumidor) o comuníquese directamente con el proveedor. Para información oficial sobre limpiezas, comuníquese con ADEQ o la EPA.</div>

<h2>3. Precisión y límites</h2>
<ul>
  <li>La información proviene de registros públicos del gobierno y estaba vigente cuando se descargó. Puede estar incompleta o desactualizada, y puede haber errores en los registros originales o en la forma en que Cienega los procesó.</li>
  <li>Las ubicaciones son aproximadas. Para proteger su privacidad, su dirección se reduce a un área de aproximadamente 1 km, así que los resultados describen el área, no su propiedad en particular.</li>
  <li>Que un sitio, instalación o empresa aparezca en Cienega significa que aparece en registros públicos. No es una acusación de ninguna falta ni significa que alguien haya sufrido daños.</li>
  <li>Cada afirmación enlaza a su fuente original. Por favor revise esa fuente antes de confiar en algo de este sitio.</li>
</ul>

<h2>4. Sin garantía</h2>
<p>Cienega se ofrece "tal cual" y "según disponibilidad", sin garantías de ningún tipo. En la máxima medida permitida por la ley, las personas que crearon Cienega no son responsables de ninguna pérdida o daño que resulte de usarlo o de confiar en él.</p>

<h2>5. Privacidad</h2>
<ul>
  <li>Sin cuentas, sin anuncios y sin rastreo.</li>
  <li>La búsqueda de direcciones funciona en su navegador. Su dirección y ubicación no se envían al servidor de Cienega.</li>
  <li>Los comentarios que escribe en Dígalo se quedan en su navegador hasta que los copie. Cienega no los envía ni los guarda.</li>
  <li>Su preferencia de idioma se guarda en su navegador para que el sitio la recuerde.</li>
  <li>Las fuentes tipográficas se cargan desde Google Fonts y el sitio está alojado en Vercel. Como cualquier sitio web, esos servicios reciben información básica de la solicitud, como su dirección IP.</li>
</ul>

<h2>6. Correcciones</h2>
<p>Si encuentra un error, por favor <a href="${ISSUES}" target="_blank" rel="noopener">repórtelo en GitHub</a> con un enlace a la fuente. Los errores reportados se revisan y se corrigen.</p>

<h2>7. Código abierto y créditos</h2>
<p>El código de Cienega se publica bajo la licencia MIT. Las fuentes de datos aparecen en la página de <a href="#sources">Fuentes</a>, y los créditos de código y diseño de terceros aparecen en el <a href="https://github.com/marcus-castillo/cienega#readme" target="_blank" rel="noopener">README</a> del proyecto.</p>
`;

export function renderTerms() {
  const el = $("terms");
  if (el) el.innerHTML = getLang() === "es" ? ES : EN;
}
