// Testhilfe: baut kleine, synthetische EPUB-Dateien (EPUB3 mit nav oder EPUB2 mit NCX), nie echte Bücher.
import { zip } from "./docx.ts";

export type Kapitel = { datei: string; html: string };
export type VerzeichnisEintrag = { titel: string; href: string; unter?: VerzeichnisEintrag[] };

export type EpubOptionen = {
  kapitel: Kapitel[];
  /** Verschachteltes Inhaltsverzeichnis; fehlt es, hat das Buch keines. */
  verzeichnis?: VerzeichnisEintrag[];
  /** `nav` (EPUB3, Standard) oder `ncx` (EPUB2) */
  art?: "nav" | "ncx";
  /** Zusätzliche Dateien, z. B. META-INF/encryption.xml */
  /** Metadaten des Paketdokuments (dc:title, dc:creator, dc:language) */
  metadaten?: { titel?: string; autor?: string[]; sprache?: string };
  zusatz?: Record<string, string>;
};

export const xhtml = (inhalt: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title></head><body>${inhalt}</body></html>`;

export function epub({ kapitel, verzeichnis, art = "nav", zusatz = {}, metadaten }: EpubOptionen): Buffer {
  const liste = (eintraege: VerzeichnisEintrag[]): string =>
    `<ol>${eintraege
      .map((e) => `<li><a href="${e.href}">${e.titel}</a>${e.unter ? liste(e.unter) : ""}</li>`)
      .join("")}</ol>`;
  const punkte = (eintraege: VerzeichnisEintrag[], zaehler = { n: 0 }): string =>
    eintraege
      .map(
        (e) =>
          `<navPoint id="p${++zaehler.n}" playOrder="${zaehler.n}"><navLabel><text>${e.titel}</text></navLabel><content src="${e.href}"/>${e.unter ? punkte(e.unter, zaehler) : ""}</navPoint>`,
      )
      .join("");

  const dateien: Record<string, string> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/inhalt.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  };
  const nav = verzeichnis && art === "nav";
  const ncx = verzeichnis && art === "ncx";
  const manifest = [
    ...kapitel.map((k, i) => `<item id="k${i}" href="${k.datei}" media-type="application/xhtml+xml"/>`),
    nav ? '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' : "",
    ncx ? '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>' : "",
  ].join("");
  dateien["OEBPS/inhalt.opf"] =
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0">${meta(metadaten)}<manifest>${manifest}</manifest>` +
    `<spine${ncx ? ' toc="ncx"' : ""}>${kapitel.map((_, i) => `<itemref idref="k${i}"/>`).join("")}</spine></package>`;
  for (const k of kapitel) dateien[`OEBPS/${k.datei}`] = xhtml(k.html);
  if (verzeichnis && nav) {
    dateien["OEBPS/nav.xhtml"] =
      `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc">${liste(verzeichnis)}</nav></body></html>`;
  }
  if (verzeichnis && ncx) {
    dateien["OEBPS/toc.ncx"] =
      `<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>${punkte(verzeichnis)}</navMap></ncx>`;
  }
  return zip({ ...dateien, ...zusatz });
}

function meta(m: EpubOptionen["metadaten"]): string {
  if (!m) return "";
  const teile = [
    m.titel === undefined ? "" : `<dc:title>${m.titel}</dc:title>`,
    ...(m.autor ?? []).map((a) => `<dc:creator>${a}</dc:creator>`),
    m.sprache === undefined ? "" : `<dc:language>${m.sprache}</dc:language>`,
  ];
  return `<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">${teile.join("")}</metadata>`;
}
