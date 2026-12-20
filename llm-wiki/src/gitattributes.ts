// .gitattributes eines neuen Brains: raw/** läuft über Git LFS (ADR 0003, Spec #195, Ticket #199),
// damit künftige Fassungs-Kopien (Ablage „kopie“) das Repo nicht aufblähen — sie landen als
// LFS-Pointer im Git, die Bytes im LFS-Store. Der Inhalt steht in der Vorlage
// (llm-wiki/vorlage/.gitattributes) und wird von anlegen (Layout) geschrieben; bestehende
// Brains werden nicht nachträglich umgestellt.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const VORLAGE_GITATTRIBUTES = fileURLToPath(new URL("../vorlage/.gitattributes", import.meta.url));

/** Der Dateiinhalt der .gitattributes, wie ihn die Vorlage festlegt. */
export const GITATTRIBUTES = readFileSync(VORLAGE_GITATTRIBUTES, "utf8");
