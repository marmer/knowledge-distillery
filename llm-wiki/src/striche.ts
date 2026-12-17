// Gemeinsame Zeichenhilfen für Schlüssel und Ordner (Registry, Quellenregister).

/** Striche am Anfang und Ende abschneiden (wie /^-+|-+$/g), ohne Regex: das Endmuster wäre bei langen Strich-Folgen quadratisch. */
export function ohneRandStriche(text: string): string {
  let anfang = 0;
  let ende = text.length;
  while (anfang < ende && text[anfang] === "-") anfang++;
  while (ende > anfang && text[ende - 1] === "-") ende--;
  return text.slice(anfang, ende);
}
