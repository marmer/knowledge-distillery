// Adapter für Markdown, Text und PlantUML (puml wie Markdown behandelt): Stellen sind
// Abschnitte, nummeriert nach Überschriften (1, 1.1, 1.2, 2 …). Text vor der ersten
// Überschrift ist Abschnitt 0. Miro-SVG-Exporte (HTML-Kommentar + <svg> mit data-miro-id,
// Inhalte in data-content-Attributen und <textArea>-Elementen) werden vorher in Klartext
// umgewandelt, damit die Belegprüfung sie lesen kann (miro-svg.ts); v2.
import { toString } from "mdast-util-to-string";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import type { Adapter } from "../adapter.ts";
import { stellenmarke } from "../adapter.ts";
import { miroSvgZuText } from "./miro-svg.ts";

export const markdown: Adapter = {
  name: "markdown",
  version: 2,
  endungen: [".md", ".markdown", ".txt", ".puml"],
  auszug(inhalt) {
    const text = inhalt.toString("utf8");
    return gliedere(miroSvgZuText(text) ?? text, false);
  },
};

const NUMMER = /^(\d+(?:\.\d+)*)\.?\s+(\S.*)$/;

/**
 * Gliedert Markdown in Abschnitte. Mit `nummerAusText` (Word) trägt die Stelle die Nummer aus dem
 * Überschriftentext („5.2 Betrieb“ → Abschnitt 5.2 – Betrieb), sofern die Nummern eindeutig sind und
 * mindestens eine Überschrift nummeriert ist. Unnummerierte Überschriften tragen dann die Nummer des
 * nächsthöheren nummerierten Abschnitts plus Zählung (`Abschnitt 3 / 2`, darunter `3 / 2.1`); vor der
 * ersten Nummer gilt der Vorspann `0` als Hauptnummer (`Abschnitt 0 / 1`). Sonst zählt der Adapter wie bei Markdown.
 * `art` ist die Stellenart in der Marke (EPUB: `Kapitel`).
 */
export function gliedere(text: string, nummerAusText: boolean, art = "Abschnitt"): string {
  const baum = unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter, ["yaml"]).parse(text);

  // Überschriften der obersten Ebene (nicht in Code, Listen oder Zitaten)
  const ueberschriften = baum.children.flatMap((knoten) =>
    knoten.type === "heading" && knoten.position
      ? [{ tiefe: knoten.depth, titel: toString(knoten), beginn: knoten.position.start.offset ?? 0 }]
      : [],
  );

  const nummern = ueberschriften.map((u) => NUMMER.exec(u.titel));
  const eigene =
    nummerAusText &&
    ueberschriften.length > 0 &&
    nummern.some((n) => n !== null) &&
    new Set(nummern.flatMap((n) => (n ? [n[1]] : []))).size === nummern.filter((n) => n !== null).length;

  const teile: string[] = [];
  const ersteBeginn = ueberschriften[0]?.beginn ?? text.length;
  const vorspann = text.slice(0, ersteBeginn);
  if (vorspann.trim() !== "" || ueberschriften.length === 0) {
    teile.push(`${stellenmarke(art, "0")}\n\n${vorspann.trim()}\n`);
  }

  // Zähler je Ebene, relativ zur flachsten vorkommenden Überschrift
  const flachste = Math.min(...ueberschriften.map((u) => u.tiefe));
  const zaehler: number[] = [];
  // Mit Textnummern: Stapel der nummerierten Überschriften (Nummer, Tiefe) und Zähler je Hauptnummer
  const anker: { nummer: string; tiefe: number }[] = [];
  const zaehlerJeAnker = new Map<string, number[]>();
  ueberschriften.forEach((u, i) => {
    const ende = ueberschriften[i + 1]?.beginn ?? text.length;
    const abschnitt = text.slice(u.beginn, ende).trim();
    const ebene = u.tiefe - flachste;
    if (eigene) {
      const eigeneNummer = nummern[i];
      let oben = anker.at(-1);
      while (oben && oben.tiefe >= u.tiefe) {
        anker.pop();
        oben = anker.at(-1);
      }
      if (eigeneNummer) {
        anker.push({ nummer: eigeneNummer[1], tiefe: u.tiefe });
      } else {
        const haupt = anker.at(-1);
        const nummer = haupt?.nummer ?? "0";
        const z = zaehlerJeAnker.get(nummer) ?? [];
        zaehlerJeAnker.set(nummer, z);
        const unterEbene = haupt ? u.tiefe - haupt.tiefe - 1 : ebene;
        z.length = unterEbene + 1;
        for (let e = 0; e < unterEbene; e++) z[e] ??= 0;
        z[unterEbene] = (z[unterEbene] ?? 0) + 1;
        const kennung = `${nummer} / ${z.join(".")}`;
        teile.push(`${stellenmarke(art, kennung, u.titel)}\n\n${abschnitt}\n`);
        return;
      }
      teile.push(`${stellenmarke(art, eigeneNummer[1], eigeneNummer[2])}\n\n${abschnitt}\n`);
      return;
    }
    zaehler.length = ebene + 1;
    for (let e = 0; e < ebene; e++) zaehler[e] ??= 0;
    zaehler[ebene] = (zaehler[ebene] ?? 0) + 1;
    teile.push(`${stellenmarke(art, zaehler.join("."), u.titel)}\n\n${abschnitt}\n`);
  });

  return teile.join("\n");
}
