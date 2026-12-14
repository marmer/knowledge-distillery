import type { Regel } from "../regel.ts";
import { arc42Kapitel } from "./arc42-kapitel.ts";
import { belegFehlt } from "./beleg-fehlt.ts";
import { excelZeilenGueltig } from "./excel-zeilen.ts";
import { fassungCommittet } from "./fassung-committet.ts";
import { frontmatter } from "./frontmatter.ts";
import { fussnoten } from "./fussnoten.ts";
import { indexAktuell } from "./index-aktuell.ts";
import { indexGrenzeGueltig } from "./index-grenze.ts";
import { kennungPfad } from "./kennung-pfad.ts";
import { changelogAktuell } from "./changelog-aktuell.ts";
import { logAktuell } from "./log-aktuell.ts";
import { markenKennung } from "./marken-kennung.ts";
import { pruefkorbAktuell } from "./pruefkorb-aktuell.ts";
import { quellenPfade } from "./quellen-pfade.ts";
import { skillStubs } from "./skill-stubs.ts";
import { stellen } from "./stellen.ts";
import { abloesungForm } from "./abloesung-form.ts";
import { staleAfterForm } from "./stale-after-form.ts";
import { verifiedForm } from "./verified-form.ts";
import { verifiedVeraltet } from "./verified-veraltet.ts";
import { verweise } from "./verweise.ts";
import { woertlich } from "./woertlich.ts";
import { zeitstempelZukunft } from "./zeitstempel-zukunft.ts";
import { zielStandVermerk } from "./ziel-stand-vermerk.ts";

/** Alle Regeln in der Reihenfolge, in der ihre Befunde erscheinen. */
export const REGELN: Regel[] = [
  frontmatter,
  verweise,
  quellenPfade,
  fassungCommittet,
  kennungPfad,
  markenKennung,
  fussnoten,
  stellen,
  woertlich,
  belegFehlt,
  verifiedForm,
  staleAfterForm,
  abloesungForm,
  verifiedVeraltet,
  zeitstempelZukunft,
  zielStandVermerk,
  indexGrenzeGueltig,
  excelZeilenGueltig,
  arc42Kapitel,
  indexAktuell,
  pruefkorbAktuell,
  logAktuell,
  changelogAktuell,
  skillStubs,
];
