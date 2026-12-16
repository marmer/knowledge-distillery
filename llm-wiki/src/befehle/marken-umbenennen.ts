// ./brain marken-umbenennen <kennung> <seite>: gibt der Marke mit dieser Kennung auf der Seite eine neue,
// freie Kennung (nach einem Merge, bei dem zwei Sessions dieselbe vergeben haben) und ersetzt die alte
// Kennung überall auf dieser Seite, auch in Verweisen im Text. Danach ./brain aufbereiten ausführen.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Abbruch } from "../abbruch.ts";
import { ARTEN, type Art, PRUEFZEICHEN, markenDerSeite, naechsteKennung } from "../wiki/pruefkorb.ts";
import { ladeSeite } from "../wiki/seiten.ts";
import { CONTENT, absolut } from "../wurzel.ts";

export function markenUmbenennen(wurzel: string, argumente: string[]): number {
  const [kennung, datei] = argumente;
  const aufruf = "Aufruf: ./brain marken-umbenennen <kennung, z. B. W-3> <seite, z. B. content/komponenten/a.md>";
  if (argumente.length !== 2 || !/^[WU]-\d+$/.test(kennung)) throw new Abbruch(aufruf);
  if (!datei.startsWith(`${CONTENT}/`) || !datei.endsWith(".md") || !existsSync(absolut(wurzel, datei))) {
    throw new Abbruch(`Seite nicht gefunden: ${datei}\n${aufruf}`);
  }
  if (!markenDerSeite(ladeSeite(wurzel, datei)).some((m) => m.kennung === kennung)) {
    throw new Abbruch(`Auf ${datei} steht keine Marke ${kennung}.`);
  }
  const art = (Object.keys(ARTEN) as Art[]).find((a) => PRUEFZEICHEN[a] === kennung[0]) as Art;
  const neu = naechsteKennung(wurzel, art);
  const alt = new RegExp(String.raw`(?<![\w-])${kennung}(?![\w-])`, "g");
  const pfad = absolut(wurzel, datei);
  writeFileSync(pfad, readFileSync(pfad, "utf8").replace(alt, neu));
  console.log(JSON.stringify({ alt: kennung, neu, seite: datei }));
  return 0;
}
