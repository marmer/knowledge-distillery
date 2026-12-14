// Leser für OLE-Verbunddateien (Compound File Binary, [MS-CFB]): liest einzelne Ströme unter der
// Wurzel, nur das Nötige. Der msg-Adapter braucht sie, wenn msgreader den Nachrichtentext nicht
// als Zeichenkette liefert (manche Exporteure legen den Text zusätzlich als Binärstrom ab, der
// den eigentlichen Unicode-Strom überdeckt). Ströme bis zur Mini-Strom-Grenze (4096 Bytes)
// liegen im Mini-Strom, größere in eigenen Sektoren. Nie werfen: Unlesbares gibt nichts her.

const ENDE = -2; // ENDOFCHAIN

type Eintrag = {
  name: string;
  typ: number;
  links: number;
  rechts: number;
  kind: number;
  start: number;
  groesse: number;
};

/** Liest den Strom mit dem Namen unter der Wurzel, oder undefined, wenn es ihn nicht gibt. */
export function liesStrom(inhalt: Buffer, name: string): Buffer | undefined {
  try {
    if (!kopfErkannt(inhalt)) return undefined;
    const sektor = 1 << inhalt.readUInt16LE(30);
    const minisektor = 1 << inhalt.readUInt16LE(32);
    const minigrenze = inhalt.readUInt32LE(56);
    const fat = liesFat(inhalt, sektor);
    const folgeVon = (start: number, kette: number[]): number[] => {
      const folge: number[] = [];
      const gesehen = new Set<number>();
      for (let nr = start; nr >= 0 && nr !== ENDE && !gesehen.has(nr); nr = kette[nr]) {
        gesehen.add(nr);
        folge.push(nr);
      }
      return folge;
    };
    const leseSektoren = (start: number, groesse: number, kette: number[], schritt: number): Buffer => {
      if (start < 0 || groesse > inhalt.length) return Buffer.alloc(0);
      const strom = Buffer.alloc(groesse);
      let ab = 0;
      for (const nr of folgeVon(start, kette)) {
        if (ab >= groesse) break;
        const basis = (nr + 1) * schritt;
        inhalt.copy(strom, ab, basis, basis + Math.min(schritt, groesse - ab));
        ab += schritt;
      }
      return strom;
    };

    // Verzeichnis: Einträge je Verzeichnissektor; unter der Wurzel zählt nur, was über die
    // Verwandtschaftszeiger (Kind, Geschwister) von ihr aus erreichbar ist.
    const alle: Eintrag[] = [];
    for (const nr of folgeVon(inhalt.readInt32LE(48), fat)) {
      const basis = (nr + 1) * sektor;
      for (let i = 0; i < sektor / 128; i++) alle.push(eintrag(inhalt, basis + i * 128));
    }
    const wurzel = alle[0];
    if (wurzel?.typ !== 5) return undefined;
    const sichtbar: Eintrag[] = [];
    const gesehen = new Set<number>();
    const sammle = (index: number): void => {
      if (index < 0 || gesehen.has(index)) return;
      gesehen.add(index);
      const e = alle[index];
      if (!e || e.name === "") return;
      sichtbar.push(e);
      sammle(e.kind);
      sammle(e.links);
      sammle(e.rechts);
    };
    sammle(wurzel.kind);

    const eintragDesStroms = sichtbar.find((e) => e.name === name);
    if (!eintragDesStroms) return undefined;
    if (eintragDesStroms.groesse >= minigrenze) {
      return leseSektoren(eintragDesStroms.start, eintragDesStroms.groesse, fat, sektor);
    }
    // Kleiner Strom: liegt im Mini-Strom der Wurzel, verlinkt über die Mini-FAT
    const minifat: number[] = [];
    for (const nr of folgeVon(inhalt.readInt32LE(60), fat)) {
      const basis = (nr + 1) * sektor;
      for (let i = 0; i < sektor / 4; i++) minifat.push(inhalt.readInt32LE(basis + i * 4));
    }
    const ministrom = leseSektoren(wurzel.start, wurzel.groesse, fat, sektor);
    const strom = Buffer.alloc(eintragDesStroms.groesse);
    let ab = 0;
    for (const nr of folgeVon(eintragDesStroms.start, minifat)) {
      if (ab >= strom.length) break;
      ministrom.copy(strom, ab, nr * minisektor, nr * minisektor + Math.min(minisektor, strom.length - ab));
      ab += minisektor;
    }
    return strom;
  } catch {
    return undefined;
  }
}

/** Prüft die Erkennungszeichen im Kopf (siehe [MS-CFB], 2.2). */
function kopfErkannt(inhalt: Buffer): boolean {
  const kennung = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  return inhalt.length >= 512 && kennung.compare(inhalt, 0, 8) === 0;
}

/** Verzeichniseintrag als 128 Bytes (siehe [MS-CFB], 2.6.1). */
function eintrag(inhalt: Buffer, ab: number): Eintrag {
  const laenge = inhalt.readUInt16LE(ab + 64);
  return {
    name: laenge <= 2 ? "" : inhalt.toString("utf16le", ab, ab + laenge - 2),
    typ: inhalt.readUInt8(ab + 66),
    links: inhalt.readInt32LE(ab + 68),
    rechts: inhalt.readInt32LE(ab + 72),
    kind: inhalt.readInt32LE(ab + 76),
    start: inhalt.readInt32LE(ab + 116),
    groesse: inhalt.readUInt32LE(ab + 120),
  };
}

/** Die File Allocation Table über die DIFAT (109 Einträge im Kopf, Kette weiterer Sektoren). */
function liesFat(inhalt: Buffer, sektor: number): number[] {
  const difat: number[] = [];
  for (let i = 0; i < 109; i++) {
    const nr = inhalt.readInt32LE(76 + i * 4);
    if (nr >= 0) difat.push(nr);
  }
  for (let nr = inhalt.readInt32LE(68); nr >= 0 && nr !== ENDE; ) {
    const basis = (nr + 1) * sektor;
    for (let i = 0; i < sektor / 4 - 1; i++) {
      const fatSektor = inhalt.readInt32LE(basis + i * 4);
      if (fatSektor >= 0) difat.push(fatSektor);
    }
    nr = inhalt.readInt32LE(basis + sektor - 4);
  }
  const fat: number[] = [];
  for (const nr of difat) {
    const basis = (nr + 1) * sektor;
    for (let i = 0; i < sektor / 4; i++) fat.push(inhalt.readInt32LE(basis + i * 4));
  }
  return fat;
}
