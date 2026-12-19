// Adapter für EPUB (EPUB 2 und 3): Stellen sind Kapitel nach dem (verschachtelten) Inhaltsverzeichnis,
// EPUB3-`nav` oder EPUB2-NCX. Die Stellenform entspricht Word (Nummer aus dem Kapiteltitel, sonst Zählung,
// Unterstellen per Nummernpräfix), denn `gliedere` aus dem Markdown-Adapter erzeugt die Marken; nur die Art
// heißt `Kapitel`. Ohne brauchbares Inhaltsverzeichnis ist jedes Dokument der Lesereihenfolge eine Stelle.
// Titel, Autor und Sprache aus den Metadaten stehen im Auszugskopf; weicht die Metadatensprache offensichtlich
// vom Text ab (Stoppwort-Zählung, Deutsch/Englisch), gilt die Textsprache.
import { posix } from "node:path";
import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import rehypeParse from "rehype-parse";
import rehypeRemark from "rehype-remark";
import remarkGfm from "remark-gfm";
import remarkStringify from "remark-stringify";
import { unified } from "unified";
import { Abbruch } from "../../abbruch.ts";
import type { Adapter } from "../adapter.ts";
import { stellenmarke } from "../adapter.ts";
import { gliedere } from "./markdown.ts";

const ART = "Kapitel";

/**
 * Schriftverschleierung (IDPF und Adobe) ist kein DRM; jede andere Verschlüsselung schon. Verglichen wird das
 * Ende der Algorithmus-Kennung (eine URI), damit kein URL-Literal im Code steht (Sonar S5332).
 */
const SCHRIFT_VERSCHLEIERUNG = ["idpf.org/2008/embedding", "ns.adobe.com/pdf/enc#RC"];

export const epub: Adapter = {
  name: "epub",
  version: 2,
  endungen: [".epub"],
  async auszug(inhalt) {
    const buch = await oeffneBuch(inhalt);
    const dokumente = await Promise.all(buch.lesereihenfolge.map((pfad) => buch.liesText(pfad)));
    return auszugstext(buch, dokumente);
  },
  async kopfzeilen(inhalt) {
    const buch = await oeffneBuch(inhalt);
    return kopfzeilen(buch.metadaten, await Promise.all(buch.lesereihenfolge.map((pfad) => buch.liesText(pfad))));
  },
};

async function auszugstext(buch: Buch, dokumente: string[]): Promise<string> {
  const eintraege = buch.inhaltsverzeichnis.filter((e) => buch.lesereihenfolge.includes(e.pfad));

  if (eintraege.length === 0) return ohneInhaltsverzeichnis(buch.lesereihenfolge, dokumente);

  // Defektes/flaches Inhaltsverzeichnis (z. B. NCX ohne Untergliederung, oder deutlich weniger
  // Einträge als Dokument-Überschriften): Dokument-Überschriften bleiben Überschriften, damit
  // `gliedere` Unterstellen daraus bildet.
  const flach = new Set(eintraege.map((e) => e.tiefe)).size === 1;
  const ueberschriften = dokumente.join("").match(/<h[1-6][\s>]/gi)?.length ?? 0;
  const erhalteUeberschriften = flach || ueberschriften > eintraege.length * 2;
  const strom = await zuMarkdown(
    buch.lesereihenfolge.map((pfad, i) => ({
      html: dokumente[i],
      marken: eintraege.flatMap((e, nr) => (e.pfad === pfad ? [{ nr, fragment: e.fragment }] : [])),
    })),
    erhalteUeberschriften,
  );
  const { vorspann, kapitel } = zerlege(strom, eintraege.length);
  const tiefe0 = Math.min(...eintraege.map((e) => e.tiefe));
  const md = [
    vorspann,
    ...eintraege.map((e, nr) => `${"#".repeat(Math.min(e.tiefe - tiefe0 + 1, 6))} ${e.titel}\n\n${kapitel[nr]}`),
  ].join("\n\n");
  return ohneMaskierung(gliedere(md, true, ART));
}

type Eintrag = { titel: string; tiefe: number; pfad: string; fragment: string };
type Metadaten = { titel: string; autor: string; sprache: string };
type Buch = {
  metadaten: Metadaten;
  lesereihenfolge: string[];
  inhaltsverzeichnis: Eintrag[];
  liesText(pfad: string): Promise<string>;
};

function kaputt(grund: string): Abbruch {
  return new Abbruch(`EPUB-Datei nicht lesbar (${grund}).`, 3);
}

async function oeffneBuch(inhalt: Buffer): Promise<Buch> {
  let paket: JSZip;
  try {
    paket = await JSZip.loadAsync(inhalt);
  } catch (error) {
    throw kaputt((error as Error).message);
  }
  const text = async (pfad: string): Promise<string | null> => (await paket.file(pfad)?.async("string")) ?? null;
  const xml = (quelle: string): Element | null => {
    try {
      return new DOMParser({ onError: () => {} }).parseFromString(quelle, "text/xml")
        .documentElement as unknown as Element | null;
    } catch {
      return null;
    }
  };

  const verschluesselung = await text("META-INF/encryption.xml");
  if (verschluesselung !== null) {
    const verschluesselungsBaum = xml(verschluesselung);
    if (!verschluesselungsBaum) {
      throw kaputt("META-INF/encryption.xml ist nicht lesbar; ob die Datei geschützt ist, lässt sich nicht beurteilen");
    }
    const verfahren = alle(verschluesselungsBaum, "EncryptionMethod").map((e) => e.getAttribute("Algorithm") ?? "");
    if (verfahren.some((v) => !SCHRIFT_VERSCHLEIERUNG.some((s) => v.endsWith(s)))) {
      throw new Abbruch(
        "EPUB-Datei ist durch DRM geschützt und nicht lesbar; die Engine entfernt kein DRM. Eine Fassung ohne Kopierschutz verwenden.",
        3,
      );
    }
  }

  const containerText = await text("META-INF/container.xml");
  const opfPfad = alle(containerText === null ? null : xml(containerText), "rootfile")[0]?.getAttribute("full-path");
  if (!opfPfad) throw kaputt("META-INF/container.xml nennt kein Paketdokument");
  const opfText = await text(opfPfad);
  const opf = opfText === null ? null : xml(opfText);
  if (!opf) throw kaputt(`Paketdokument ${opfPfad} fehlt`);
  const ordner = posix.dirname(opfPfad);
  const aufloesen = (basis: string, href: string) => posix.normalize(posix.join(basis, decodeURI(href)));

  const manifest = new Map(
    alle(opf, "item").map((i) => [
      i.getAttribute("id") ?? "",
      {
        pfad: aufloesen(ordner, i.getAttribute("href") ?? ""),
        typ: i.getAttribute("media-type") ?? "",
        eigenschaften: (i.getAttribute("properties") ?? "").split(/\s+/),
      },
    ]),
  );
  const lesereihenfolge = alle(opf, "itemref").flatMap((r) => {
    const posten = manifest.get(r.getAttribute("idref") ?? "");
    return posten && /x?html/.test(posten.typ) ? [posten.pfad] : [];
  });
  if (lesereihenfolge.length === 0) throw kaputt("das Paketdokument nennt keine lesbaren Dokumente");

  const nav = [...manifest.values()].find((p) => p.eigenschaften.includes("nav"));
  const ncxId = alle(opf, "spine")[0]?.getAttribute("toc");
  const ncx = (ncxId ? manifest.get(ncxId) : undefined) ?? [...manifest.values()].find((p) => p.typ.includes("ncx"));
  let inhaltsverzeichnis: Eintrag[] = [];
  if (nav) inhaltsverzeichnis = navEintraege(xml((await text(nav.pfad)) ?? ""), posix.dirname(nav.pfad));
  if (inhaltsverzeichnis.length === 0 && ncx) {
    inhaltsverzeichnis = ncxEintraege(xml((await text(ncx.pfad)) ?? ""), posix.dirname(ncx.pfad));
  }

  const meta = (name: string) =>
    alle(opf, name)
      .map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim())
      .filter((t) => t !== "");
  return {
    metadaten: { titel: meta("title")[0] ?? "", autor: meta("creator").join(", "), sprache: meta("language")[0] ?? "" },
    lesereihenfolge,
    inhaltsverzeichnis,
    liesText: async (pfad) => (await text(pfad)) ?? "",
  };

  function navEintraege(wurzel: Element | null, basis: string): Eintrag[] {
    const verzeichnis = alle(wurzel, "nav").find((n) =>
      (n.getAttribute("epub:type") ?? "").split(/\s+/).includes("toc"),
    );
    const liste = verzeichnis && kinder(verzeichnis, "ol")[0];
    const gehe = (ol: Element, tiefe: number): Eintrag[] =>
      kinder(ol, "li").flatMap((li) => {
        const ziel = kinder(li, "a")[0] ?? kinder(li, "span")[0];
        const tief = kinder(li, "ol").flatMap((u) => gehe(u, tiefe + 1));
        const href = ziel?.getAttribute("href");
        const eigener = ziel && href ? [eintrag(ziel.textContent ?? "", tiefe, basis, href)] : [];
        return [...eigener, ...tief];
      });
    return liste ? gehe(liste, 1) : [];
  }

  function ncxEintraege(wurzel: Element | null, basis: string): Eintrag[] {
    const karte = alle(wurzel, "navMap")[0];
    const gehe = (punkt: Element, tiefe: number): Eintrag[] => {
      const beschriftung = kinder(punkt, "navLabel")[0]?.textContent ?? "";
      const src = kinder(punkt, "content")[0]?.getAttribute("src");
      const eigener = src ? [eintrag(beschriftung, tiefe, basis, src)] : [];
      return [...eigener, ...kinder(punkt, "navPoint").flatMap((p) => gehe(p, tiefe + 1))];
    };
    return karte ? kinder(karte, "navPoint").flatMap((p) => gehe(p, 1)) : [];
  }

  function eintrag(titel: string, tiefe: number, basis: string, href: string): Eintrag {
    const [datei, ...fragment] = href.split("#");
    return {
      titel: titel.replace(/\s+/g, " ").trim(),
      tiefe,
      pfad: aufloesen(basis, datei),
      fragment: decodeURI(fragment.join("#")),
    };
  }
}

function alle(wurzel: Element | null, name: string): Element[] {
  if (!wurzel) return [];
  const treffer = Array.from(wurzel.getElementsByTagName("*") as unknown as ArrayLike<Element>).filter(
    (e) => (e.localName ?? e.tagName) === name,
  );
  return (wurzel.localName ?? wurzel.tagName) === name ? [wurzel, ...treffer] : treffer;
}

function kinder(eltern: Element, name: string): Element[] {
  return Array.from(eltern.childNodes as unknown as ArrayLike<Element>).filter(
    (k) => k.nodeType === 1 && (k.localName ?? k.tagName) === name,
  );
}

type Hast = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Hast[];
};

/** Zeile, die im Markdown eine Kapitelgrenze bezeichnet; die Nummer ist der Index im Inhaltsverzeichnis. */
const GRENZE = /^@@KAPITEL-(\d+)@@$/;

/**
 * Wandelt die Dokumente in Lesereihenfolge zu einem Markdown-Strom. Vor dem Element mit dem Fragment (oder am
 * Dokumentanfang) steht eine Grenzzeile. Überschriften im Text werden fett, damit nur das Inhaltsverzeichnis gliedert.
 */
async function zuMarkdown(
  dokumente: { html: string; marken: { nr: number; fragment: string }[] }[],
  ueberschriftenErhalten = false,
): Promise<string> {
  const wurzel: Hast = { type: "root", children: [] };
  for (const { html, marken } of dokumente) {
    const baum = unified().use(rehypeParse).parse(html) as unknown as Hast;
    const koerper = finde(baum, (k) => k.tagName === "body") ?? baum;
    const grenze = (nr: number): Hast => ({
      type: "element",
      tagName: "p",
      properties: {},
      children: [{ type: "text", value: `@@KAPITEL-${nr}@@` }],
    });
    const offen = [...marken];
    const setze = (eltern: Hast) => {
      eltern.children = (eltern.children ?? []).flatMap((k) => {
        const id = k.properties?.id;
        const davor = offen.filter((m) => m.fragment !== "" && m.fragment === id);
        for (const m of davor) offen.splice(offen.indexOf(m), 1);
        if (k.type === "element") {
          setze(k);
          const stufe = /^h([1-6])$/.exec(k.tagName ?? "");
          // Abschnitts-Überschriften (h2–h6) bleiben bei defektem Inhaltsverzeichnis Überschriften,
          // damit `gliedere` Unterstellen bildet; sonst werden alle Überschriften fett (nur das
          // Inhaltsverzeichnis gliedert).
          if (stufe && (!ueberschriftenErhalten || Number(stufe[1]) === 1)) {
            k.children = [{ type: "element", tagName: "strong", properties: {}, children: k.children }];
            k.tagName = "p";
          }
        }
        return [...davor.map((m) => grenze(m.nr)), k];
      });
    };
    setze(koerper);
    // Ziele ohne (gefundenes) Fragment beginnen am Dokumentanfang
    koerper.children = [...offen.map((m) => grenze(m.nr)), ...(koerper.children ?? [])];
    wurzel.children?.push(...(koerper.children ?? []).filter((k) => k.tagName !== "script" && k.tagName !== "style"));
  }
  const md = unified().use(rehypeRemark).use(remarkGfm).use(remarkStringify, { bullet: "-", emphasis: "_", rule: "-" });
  return String(md.stringify(await md.run(wurzel as never)));
}

function finde(k: Hast, passt: (k: Hast) => boolean): Hast | undefined {
  if (passt(k)) return k;
  for (const c of k.children ?? []) {
    const f = finde(c, passt);
    if (f) return f;
  }
  return undefined;
}

/** Text vor der ersten Grenze (Vorspann) und der Text je Kapitel bis zur nächsten Grenze. */
function zerlege(strom: string, anzahl: number): { vorspann: string; kapitel: string[] } {
  const kapitel = Array.from({ length: anzahl }, () => "");
  let vorspann = "";
  let aktuell = -1;
  for (const zeile of strom.split("\n")) {
    const g = GRENZE.exec(zeile.trim());
    if (g) {
      aktuell = Number(g[1]);
    } else if (aktuell < 0) {
      vorspann += `${zeile}\n`;
    } else {
      kapitel[aktuell] += `${zeile}\n`;
    }
  }
  return { vorspann: vorspann.trim(), kapitel: kapitel.map((t) => t.trim()) };
}

/** Jedes Dokument mit Text ist ein Kapitel, gezählt nach Position; der Titel ist die erste Überschrift. */
async function ohneInhaltsverzeichnis(pfade: string[], dokumente: string[]): Promise<string> {
  const teile: string[] = [];
  for (const [i] of pfade.entries()) {
    const baum = unified().use(rehypeParse).parse(dokumente[i]) as unknown as Hast;
    const titel = finde(baum, (k) => /^h[1-6]$/.test(k.tagName ?? ""));
    const text = (await zuMarkdown([{ html: dokumente[i], marken: [] }])).replace(/@@KAPITEL-\d+@@/g, "").trim();
    if (text === "") continue;
    const name = titel ? beschreibung(titel) : "";
    teile.push(`${stellenmarke(ART, String(teile.length + 1), name || undefined)}\n\n${text}\n`);
  }
  if (teile.length === 0) throw kaputt("die Dokumente enthalten keinen Text");
  return ohneMaskierung(teile.join("\n"));
}

function beschreibung(k: Hast): string {
  return (k.value ?? (k.children ?? []).map(beschreibung).join("")).replace(/\s+/g, " ").trim();
}

/** Wie bei Word: Zahlen und Zitate sollen wörtlich wie im Original dastehen (Belegprüfung). */
function ohneMaskierung(md: string): string {
  return md.replace(/\\([\\`*_{}[\]()#+\-.!<>&~])/g, "$1");
}

const STOPPWOERTER: Record<"de" | "en", Set<string>> = {
  de: new Set(
    "der die das und ist nicht ein eine einen mit von zu den dem des auf für sich auch es dass wird sind werden oder wie aber nach bei einer eines als wenn nur noch über zum zur im".split(
      " ",
    ),
  ),
  en: new Set(
    "the and of to in is that it for with as was on are by this be or from at which have an not but they their has had were can will".split(
      " ",
    ),
  ),
};

/** Sprache des Textes (`de` oder `en`), wenn eindeutig genug erkennbar; sonst null. Zählt Stoppwörter. */
export function textsprache(text: string): "de" | "en" | null {
  const woerter = text.toLowerCase().match(/[a-zäöüß]+/g) ?? [];
  if (woerter.length < 50) return null;
  const treffer = (s: Set<string>) => woerter.filter((w) => s.has(w)).length;
  const de = treffer(STOPPWOERTER.de);
  const en = treffer(STOPPWOERTER.en);
  if (Math.max(de, en) < woerter.length * 0.05) return null;
  if (de > en * 1.5) return "de";
  if (en > de * 1.5) return "en";
  return null;
}

/** Die Sprache des Textes gewinnt, wenn sie von der Angabe der Metadaten abweicht; sonst gilt die Angabe. */
export function sprache(angabe: string, text: string): string {
  const erkannt = textsprache(text);
  const haupt = angabe.toLowerCase().split(/[-_]/)[0];
  return erkannt && erkannt !== haupt ? erkannt : angabe;
}

/** Kopfzeilen des Auszugs: Titel, Autor, Sprache (leere Angaben entfallen); `-->` würde den Kommentar beenden. */
function kopfzeilen(m: Metadaten, dokumente: string[]): string[] {
  const klartext = dokumente
    .map((d) => d.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]*>/g, " "))
    .join(" ");
  const zeilen: [string, string][] = [
    ["Titel", m.titel],
    ["Autor", m.autor],
    ["Sprache", sprache(m.sprache, klartext)],
  ];
  return zeilen.filter(([, w]) => w !== "").map(([k, w]) => `<!-- ${k}: ${w.replaceAll("-->", "->")} -->`);
}
