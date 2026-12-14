// Testhilfe: baut eine kleine, synthetische Word-97-Datei (doc) ohne Fremdbibliothek:
// ein OLE-Verbund (cfb.ts) mit dem Strom „WordDocument“ (FIB plus Text als ein 8-Bit-Stück)
// und „0Table“ (Stücktabelle). Jeder Absatz endet wie bei Word mit \r; der Text ist Latin-1.
import { verbund } from "./cfb.ts";

export function doc(absaetze: string[]): Buffer {
  const text = `${absaetze.join("\r")}\r`;
  const fcMin = 0x200; // Platz für den FIB-Kopf
  const wordDocument = Buffer.alloc(fcMin + Buffer.byteLength(text, "latin1"));

  // Stücktabelle (clx) im Tabellen-Strom: Kennung 2, Größe, Charakterpositionen, ein Stück (8-Bit)
  const tabelle = Buffer.alloc(1 + 4 + 8 + 8);
  tabelle.writeUInt8(2, 0);
  tabelle.writeUInt32LE(16, 1);
  tabelle.writeUInt32LE(0, 5);
  tabelle.writeUInt32LE(text.length, 9);
  tabelle.writeUInt32LE(0x40000000 | (fcMin * 2), 15); // 8-Bit-Stück bei fcMin
  tabelle.writeUInt16LE(0, 19); // prm (unbenutzt)

  // FIB: Magic, Tabellen-Strom „0Table“ (Bit 0x0200 = 0), fcMin, ccpText, Ort der Stücktabelle
  wordDocument.writeUInt16LE(0xa5ec, 0);
  wordDocument.writeUInt16LE(0, 0x0a);
  wordDocument.writeUInt32LE(fcMin, 0x18);
  wordDocument.writeUInt32LE(text.length, 0x4c);
  wordDocument.writeUInt32LE(0, 0x1a2);
  wordDocument.writeUInt32LE(tabelle.length, 0x1a6);
  wordDocument.write(text, fcMin, "latin1");

  return verbund([
    { name: "WordDocument", strom: wordDocument },
    { name: "0Table", strom: tabelle },
  ]);
}
