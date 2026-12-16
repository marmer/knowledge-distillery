// Adapter für Word (docx): mammoth liest die Formatvorlagen (Überschrift 1–6 → h1–h6),
// rehype-remark macht daraus Markdown (Tabellen als GFM). Die Abschnitte nummeriert dann
// der Markdown-Adapter (mit Nummer aus dem Überschriftentext, falls vorhanden), damit Stellenmarken für Word
// und Markdown gleich aussehen.
import mammoth from "mammoth";
import rehypeParse from "rehype-parse";
import rehypeRemark from "rehype-remark";
import remarkGfm from "remark-gfm";
import remarkStringify from "remark-stringify";
import { unified } from "unified";
import { Abbruch } from "../../abbruch.ts";
import type { Adapter } from "../adapter.ts";
import { gliedere } from "./markdown.ts";

export const docx: Adapter = {
  name: "docx",
  version: 1,
  endungen: [".docx"],
  async auszug(inhalt) {
    let html: string;
    try {
      // Bilder tragen keinen Text, der belegt werden könnte; sie würden den Auszug nur aufblähen.
      html = (
        await mammoth.convertToHtml(
          { buffer: inhalt },
          { convertImage: mammoth.images.imgElement(() => Promise.resolve({ src: "" })) },
        )
      ).value;
    } catch (fehler) {
      throw new Abbruch(`Word-Datei nicht lesbar (${(fehler as Error).message}).`, 3);
    }
    const md = String(
      await unified()
        .use(rehypeParse, { fragment: true })
        .use(fetteAbsaetzeAlsUeberschriften)
        .use(rehypeRemark)
        .use(remarkGfm)
        .use(remarkStringify, { bullet: "-", emphasis: "_", rule: "-" })
        .process(html),
    );
    // Erst gliedern (die Maskierung verhindert falsche Überschriften), dann demaskieren.
    return ohneMaskierung(gliedere(md, true));
  },
};

type HastKnoten = { type: string; tagName?: string; value?: string; children?: HastKnoten[] };

/**
 * Viele Word-Dateien gliedern ohne Formatvorlagen, nur mit fetten Absätzen. Hat die Datei
 * keine einzige Überschrift (h1–h6), gilt ein Absatz als Überschrift, wenn er ganz fett ist,
 * höchstens 100 Zeichen hat und nicht mit „.“ endet. Ebene: nummerierte Absätze („1.“, „2.3“)
 * nach Anzahl der Ziffernteile, alle anderen eine Ebene unter der flachsten Nummerierung.
 */
function fetteAbsaetzeAlsUeberschriften() {
  return (baum: HastKnoten) => {
    const knoten = baum.children ?? [];
    if (knoten.some((k) => /^h[1-6]$/.test(k.tagName ?? ""))) return;

    const kandidaten = knoten.flatMap((k) => {
      if (k.tagName !== "p") return [];
      const kinder = (k.children ?? []).filter((c) => !(c.type === "text" && c.value?.trim() === ""));
      if (kinder.length !== 1 || kinder[0].tagName !== "strong") return [];
      const text = toString(kinder[0]).trim();
      if (text === "" || text.length > 100 || text.endsWith(".")) return [];
      const nummer = /^(\d+(?:\.\d+)*)\.?\s/.exec(text);
      return [{ k, kinder: kinder[0].children ?? [], tiefe: nummer ? nummer[1].split(".").length : 0 }];
    });
    const nummeriert = kandidaten.filter((x) => x.tiefe > 0).map((x) => x.tiefe);
    const ohneNummer = nummeriert.length > 0 ? Math.min(...nummeriert) + 1 : 1;
    for (const { k, kinder, tiefe } of kandidaten) {
      k.tagName = `h${Math.min(tiefe || ohneNummer, 6)}`;
      k.children = kinder;
    }
  };
}

function toString(k: HastKnoten): string {
  return k.value ?? (k.children ?? []).map(toString).join("");
}

/**
 * remark-stringify maskiert Zeichen, die in Markdown etwas bedeuten könnten (`3\. März`, `\[`).
 * Ein Auszug wird gelesen, nicht gerendert: Zahlen und Zitate sollen wörtlich wie im Original
 * dastehen, damit Belege sich wörtlich prüfen lassen. `\|` bleibt, sonst zerfallen Tabellen.
 */
function ohneMaskierung(md: string): string {
  return md.replace(/!\[\]\(\)\s*/g, "").replace(/\\([\\`*_{}[\]()#+\-.!<>&~])/g, "$1");
}
