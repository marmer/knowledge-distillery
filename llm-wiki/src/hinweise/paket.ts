// Hinweise zu Format-Paketen (#139): Eine Variante ohne ingestierte Hauptdatei und ein Paket, dessen beste
// Datei nicht ingestiert ist. Genannt werden nur Eintragsnamen, nie Pfade.
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { ladeEintraege } from "../quellen/extern.ts";
import { bildePakete } from "../quellen/pakete.ts";
import { externerOrt, ladeRegister } from "../quellen/register.ts";

export const varianteOhneHauptdatei: Hinweissuche = {
  name: "variante-ohne-hauptdatei",
  finde({ wurzel }) {
    const eintraege = ladeEintraege(wurzel);
    const erfasst = new Set(ladeRegister(wurzel).quellen.map((q) => q.pfad));
    return eintraege
      .filter((e) => e.variante !== undefined && !erfasst.has(externerOrt(e.variante)))
      .map(
        (e): Hinweis => ({
          regel: "variante-ohne-hauptdatei",
          datei: externerOrt(e.name),
          meldung: `Variante „${e.name}“ gehört zu „${e.variante}“, dessen Hauptdatei noch nicht ingestiert ist. Erst die beste Datei des Pakets ingestieren (./brain fassungen --extern --offen).`,
        }),
      );
  },
};

export const paketBesteNichtIngestiert: Hinweissuche = {
  name: "paket-beste-nicht-ingestiert",
  finde({ wurzel }) {
    const erfasst = new Set(ladeRegister(wurzel).quellen.map((q) => q.pfad));
    return bildePakete(ladeEintraege(wurzel))
      .filter((p) => p.beste !== p.haupt && !erfasst.has(externerOrt(p.beste)))
      .map(
        (p): Hinweis => ({
          regel: "paket-beste-nicht-ingestiert",
          datei: externerOrt(p.beste),
          meldung: `Im Paket „${p.haupt}“ ist „${p.beste}“ die beste Datei, aber nicht ingestiert. Sie ist die Quelle des Pakets; die übrigen Dateien sind Varianten.`,
        }),
      );
  },
};
