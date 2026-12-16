// Regel: Eine Kennung im Quellenregister darf nicht wie ein Pfad oder Dateiname aussehen
// (Endung wie „-docx“, Pfadanfang wie „users-“ oder „home-“); sonst gelangt Vertrauliches ins Repo (#320).
import { QUELLENREGISTER } from "../../wurzel.ts";
import { ladeRegister } from "../../quellen/register.ts";
import type { Befund, Regel } from "../regel.ts";

const ENDUNGEN = new Set([
  "md",
  "txt",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "xlsm",
  "csv",
  "ppt",
  "pptx",
  "pdf",
  "odt",
  "ods",
  "odp",
  "rtf",
  "png",
  "jpg",
  "jpeg",
  "jfif",
  "heic",
  "gif",
  "puml",
  "zip",
  "msg",
  "eml",
]);
const PFADANFAENGE = new Set(["users", "home", "mnt", "volumes"]);

/** Warum sieht die Kennung wie ein Pfad oder Dateiname aus? undefined, wenn sie neutral wirkt. */
function verdacht(id: string): string | undefined {
  const teile = id.split("-");
  const ende = teile.at(-1) ?? "";
  if (teile.length > 1 && ENDUNGEN.has(ende)) return `endet auf „${ende}“ wie eine Dateiendung`;
  const anfang = teile[0] ?? "";
  const laufwerk = anfang.length === 1 && PFADANFAENGE.has(teile[1] ?? "");
  if (PFADANFAENGE.has(anfang) || laufwerk) {
    const kern = laufwerk ? `${anfang}-${teile[1]}` : anfang;
    return `beginnt wie ein Pfad („${kern}-…“)`;
  }
  return undefined;
}

export const kennungPfad: Regel = {
  name: "kennung-pfad",
  pruefe({ wurzel }) {
    const befunde: Befund[] = [];
    for (const quelle of ladeRegister(wurzel).quellen) {
      const grund = verdacht(quelle.id);
      if (grund === undefined) continue;
      befunde.push({
        regel: "kennung-pfad",
        datei: QUELLENREGISTER,
        meldung: `Kennung „${quelle.id}“ sieht wie ein Pfad oder Dateiname aus (${grund}). Neutrale Kennung wählen (./brain fassungen --extern <auswahl> --kennung <kennung>); Pfade und Dateinamen gehören nie in einen Commit.`,
      });
    }
    return befunde;
  },
};
