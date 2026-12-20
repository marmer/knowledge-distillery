// Kandidat: eine zu prüfende Quelldatei, aus raw/ oder aus einer externen Quelle.
import { type ExterneDatei } from "./extern.ts";
import { type Fassung } from "./register.ts";
import { absolut } from "../wurzel.ts";

export type Kandidat = {
  /** Ort der Quelle im Register (raw/…-Pfad oder extern:…) */
  pfad: string;
  /** Basis der Kennung einer neuen Quelle */
  idBasis: string;
  /** Datei, die gelesen wird (bei externen Quellen der echte Pfad) */
  quelldatei: string;
  /** Nur bei externen Quellen: echter Pfad (steht nie im Register) */
  herkunft?: string;
  /** Steht die quelldatei für eine registrierte Fassung, werden ihre Bytes über den Lese-Seam gelesen (Spec #195) */
  fassung?: Fassung;
};

export function kandidatAusRaw(wurzel: string, pfad: string): Kandidat {
  return { pfad, idBasis: pfad, quelldatei: absolut(wurzel, pfad) };
}

export function kandidatAusExtern(datei: ExterneDatei): Kandidat {
  return { pfad: datei.pfad, idBasis: datei.name, quelldatei: datei.original, herkunft: datei.original };
}
