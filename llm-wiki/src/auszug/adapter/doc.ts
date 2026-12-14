// Adapter für altes Word (doc, Word 97–2003): word-extractor liest den Text ohne verlässliche
// Überschriftenstruktur; darum ist der ganze Text eine Stelle (`Abschnitt 1`), anders als bei docx.
import WordExtractor from "word-extractor";
import { Abbruch } from "../../abbruch.ts";
import type { Adapter } from "../adapter.ts";
import { stellenmarke } from "../adapter.ts";

export const doc: Adapter = {
  name: "doc",
  version: 1,
  endungen: [".doc"],
  async auszug(inhalt) {
    let text: string;
    try {
      text = (await new WordExtractor().extract(inhalt)).getBody();
    } catch (fehler) {
      throw new Abbruch(`Word-Datei (doc) nicht lesbar (${(fehler as Error).message}).`, 3);
    }
    return `${stellenmarke("Abschnitt", "1")}\n\n${text.trim()}\n`;
  },
};
