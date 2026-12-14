// Adapter für Outlook-Nachrichten (msg): msgreader liest Betreff, Absender und Text; alles
// gehört zu einer Stelle (`Nachricht 1`). Anhänge liest der Adapter nicht; der Text der
// Nachricht selbst wird wörtlich übernommen, damit Belege sich wörtlich prüfen lassen.
// Manche Exporteure legen den Text zusätzlich als Binärstrom ab, der in msgreader den
// Unicode-Strom überdeckt; dann liest der Adapter den Unicode-Strom selbst (cfb.ts).
import pkg from "msgreader";
import { Abbruch } from "../../abbruch.ts";
import { liesStrom } from "./cfb.ts";
import type { Adapter } from "../adapter.ts";
import { stellenmarke } from "../adapter.ts";

const MsgReader = pkg.default;
const UNICODE_BODY = "__substg1.0_1000001F";

/** Ein Wert, der kein Text ist, wird als Text gedeutet: Bytes als UTF-16 (so legt das
 * msg-Format Text ab), Aufzählungen zeilenweise, sonst nichts erfinden. */
function flachtext(wert: unknown): string {
  if (typeof wert === "string") return wert;
  if (wert instanceof Uint8Array) return Buffer.from(wert).toString("utf16le");
  if (Array.isArray(wert)) return wert.map((eintrag) => flachtext(eintrag)).join("\n");
  if (wert instanceof Object) {
    const werte = Object.values(wert);
    if (werte.length > 0 && werte.every((v): v is number => typeof v === "number" && v >= 0 && v <= 255)) {
      return Buffer.from(werte).toString("utf16le");
    }
  }
  return "";
}

export const msg: Adapter = {
  name: "msg",
  version: 1,
  endungen: [".msg"],
  auszug(inhalt) {
    let daten: ReturnType<InstanceType<typeof MsgReader>["getFileData"]>;
    try {
      daten = new MsgReader(inhalt).getFileData();
    } catch (fehler) {
      throw new Abbruch(`Outlook-Nachricht nicht lesbar (${(fehler as Error).message}).`, 3);
    }
    if (daten.error) throw new Abbruch(`Outlook-Nachricht nicht lesbar (${daten.error}).`, 3);
    const text =
      typeof daten.body === "string"
        ? daten.body
        : (liesStrom(inhalt, UNICODE_BODY)?.toString("utf16le") ?? flachtext(daten.body));
    const kopf = [
      stellenmarke("Nachricht", "1"),
      "",
      `Betreff: ${daten.subject?.trim() ?? ""}`,
      `Von: ${daten.senderName?.trim() ?? ""}`,
      "",
    ];
    return [...kopf, text.trim(), ""].join("\n");
  },
};
