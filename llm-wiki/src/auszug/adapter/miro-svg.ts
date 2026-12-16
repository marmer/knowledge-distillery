// Miro-SVG-Exporte (Miro MCP, canvas_read_as_svg): Eine .md-Fassung, die aus einem
// HTML-Kommentar (Herkunft) und einem <svg> mit data-miro-id besteht. Die Inhalte
// stecken in data-content-Attributen (HTML-maskiert) und <textArea>-Elementen; als
// Markdown gelesen wären das HTML-Blöcke, die die Belegprüfung (woertlich, Klartext
// über mdast) nicht sieht. Diese Hilfsfunktion wandelt den SVG-Block in Klartext um:
// je Element eine Zeile mit Art-Marker in eckigen Klammern, Inhalte dekodiert und
// ohne Tags. Gibt null zurück, wenn der Text kein Miro-SVG-Export ist.
const MARKER = { frame: "[Frame]", sticky: "[Sticky]", textfeld: "[Textfeld]", bild: "[Bild]" };

const ELEMENTE = /<rect\b[^>]*>|<textArea\b[^>]*>[\s\S]*?<\/textArea>|<image\b[^>]*>/g;

export function miroSvgZuText(text: string): string | null {
  if (!text.includes("<svg") || !text.includes("data-miro-id")) return null;
  const zeilen: string[] = [];
  for (const treffer of text.matchAll(ELEMENTE)) {
    const element = treffer[0];
    if (element.startsWith("<rect")) {
      const typ = attribut(element, "data-type");
      const titel = attribut(element, "data-title");
      const inhalt = attribut(element, "data-content");
      if (typ === "frame" && titel !== undefined) zeilen.push(`${MARKER.frame} ${klartext(titel)}`);
      else if (inhalt !== undefined) zeilen.push(`${MARKER.sticky} ${klartext(inhalt)}`);
    } else if (element.startsWith("<textArea")) {
      const inhalt = /<textArea\b[^>]*>([\s\S]*?)<\/textArea>/.exec(element)?.[1] ?? "";
      zeilen.push(`${MARKER.textfeld} ${klartext(inhalt)}`);
    } else {
      zeilen.push(MARKER.bild);
    }
  }
  if (zeilen.length === 0) return null;
  const anfang = text.indexOf("<svg");
  const ende = text.lastIndexOf("</svg>");
  if (anfang < 0 || ende < 0) return null;
  return [text.slice(0, anfang).trimEnd(), zeilen.join("\n\n"), text.slice(ende + "</svg>".length).trimStart()]
    .filter((t) => t !== "")
    .join("\n\n");
}

function attribut(element: string, name: string): string | undefined {
  const treffer = new RegExp(`${name}="([^"]*)"`).exec(element);
  return treffer?.[1];
}

/** HTML-maskierten Inhalt dekodieren, Tags entfernen, erneut dekodieren, Leerraum vereinheitlichen. */
function klartext(html: string): string {
  return normalisiere(dekodiere(stripTags(dekodiere(html))));
}

/** Tags durch Leerzeichen ersetzen (wie /<[^>]*>/g), ohne Regex: ein `<` ohne `>` würde die Suche bei jedem `<` quadratisch wiederholen. */
function stripTags(html: string): string {
  let ergebnis = "";
  let pos = 0;
  let auf = html.indexOf("<");
  while (auf >= 0) {
    const zu = html.indexOf(">", auf + 1);
    if (zu < 0) break;
    ergebnis += `${html.slice(pos, auf)} `;
    pos = zu + 1;
    auf = html.indexOf("<", pos);
  }
  return ergebnis + html.slice(pos);
}

function dekodiere(text: string): string {
  return text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replace(/&(?:apos|#39);/g, "'")
    .replaceAll("&amp;", "&");
}

function normalisiere(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
