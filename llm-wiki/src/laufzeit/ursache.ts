// Ursache eines Absturzes aus dem Log der Oberfläche (Spec #393): Quartz meldet einen Fehler in einer Seite als
// „Failed to process markdown `content/x.md`: Invalid frontmatter: …“. Daraus wird ein Satz für Kuratierende.
// Erkennt nichts, bleibt es bei undefined; dann gilt der allgemeine Grund (Exit-Code, Signal).
// biome-ignore lint/suspicious/noControlCharactersInRegex: Escape-Zeichen der Terminalfarben
const ANSI = /\u001b\[[0-9;]*m/g;
const VERARBEITUNG = /Failed to process (?:markdown|html) `([^`]+)`:\s*(.*)$/;
const FRONT_MATTER = /^Invalid frontmatter:?\s*(.*)$/i;
const FEHLER = /^(?:\w*Error\b.*|error:.*)$/i;

export function ursacheAusLog(zeilen: string[]): string | undefined {
  const sauber = zeilen.map((z) => z.replace(ANSI, "").trim()).filter((z) => z !== "");
  for (let i = sauber.length - 1; i >= 0; i--) {
    const treffer = VERARBEITUNG.exec(sauber[i] as string);
    if (!treffer) continue;
    const datei = treffer[1] as string;
    const rest = (treffer[2] as string).trim();
    const fm = FRONT_MATTER.exec(rest);
    if (fm) return `Front-Matter ungültig in Datei ${datei}${fm[1] ? `: ${fm[1]}` : ""}`;
    return `Verarbeitung fehlgeschlagen in Datei ${datei}${rest ? `: ${rest}` : ""}`;
  }
  for (let i = sauber.length - 1; i >= 0; i--) if (FEHLER.test(sauber[i] as string)) return sauber[i];
  return undefined;
}
