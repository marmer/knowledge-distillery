// Testhilfe: baut eine kleine, synthetische PDF-Datei ohne Fremdbibliothek.
// Jede Seite ist eine Liste von Textzeilen (Standardschrift Helvetica, nur ASCII/Latin-1);
// eine leere Liste ergibt eine leere Seite. `seitenMitBild` (Indizes ab 0): Seiten mit einem eingebetteten Bild.
export function pdf(seiten: string[][], seitenMitBild: number[] = []): Buffer {
  const objekte: string[] = [];
  const neu = (inhalt: string) => objekte.push(inhalt); // liefert die Objektnummer
  neu("<< /Type /Catalog /Pages 2 0 R >>");
  neu(""); // Seitenbaum, wird unten gefüllt
  const schrift = neu("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const kinder: number[] = [];
  for (const [nr, zeilen] of seiten.entries()) {
    const text = zeilen
      .map((z, i) => `BT /F1 12 Tf 72 ${720 - i * 20} Td (${z.replace(/[\\()]/g, (c) => "\\" + c)}) Tj ET`)
      .join("\n");
    const strom = seitenMitBild.includes(nr)
      ? `${text}\nq 100 0 0 100 72 400 cm\nBI /W 1 /H 1 /CS /G /BPC 8 ID \xff\nEI\nQ`
      : text;
    const inhalt = neu(`<< /Length ${Buffer.byteLength(strom, "latin1")} >>\nstream\n${strom}\nendstream`);
    kinder.push(
      neu(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${schrift} 0 R >> >> /Contents ${inhalt} 0 R >>`,
      ),
    );
  }
  objekte[1] = `<< /Type /Pages /Kids [${kinder.map((k) => `${k} 0 R`).join(" ")}] /Count ${kinder.length} >>`;

  let text = "%PDF-1.4\n";
  const versatz: number[] = [];
  objekte.forEach((o, i) => {
    versatz.push(Buffer.byteLength(text, "latin1"));
    text += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(text, "latin1");
  text += `xref\n0 ${objekte.length + 1}\n0000000000 65535 f \n`;
  text += versatz.map((v) => `${String(v).padStart(10, "0")} 00000 n \n`).join("");
  text += `trailer\n<< /Size ${objekte.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(text, "latin1");
}
