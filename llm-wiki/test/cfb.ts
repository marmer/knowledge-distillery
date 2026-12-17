// Testhilfe: baut eine kleine, synthetische OLE-Verbunddatei (Compound File Binary) ohne
// Fremdbibliothek: ein Baum aus Ordnern (Speichern) und Dateien (Strömen), 512-Byte-Sektoren.
// Ströme bis 4096 Bytes liegen wie beim echten Format im Mini-Strom (64-Byte-Minisektoren),
// größere in eigenen Sektoren. Genutzt von doc.ts und msg.ts.
export type VerbundEintrag = {
  /** Name des Eintrags; ein Strom hat `strom`, ein Speicher hat `kinder` */
  name: string;
  strom?: Buffer;
  kinder?: VerbundEintrag[];
};

const SEKTOR = 512;
const MINISEKTOR = 64;
const ENDE = -2; // ENDOFCHAIN
const KEIN = -1; // NOSTREAM
const FAT = -3; // Sektor gehört zur FAT
const DIFAT = -4; // Sektor gehört zur DIFAT-Kette
/** FAT-Sektornummern, die im Kopf (109 Plätze) keinen Platz finden: je DIFAT-Sektor 127 plus Verweis. */
const KOPF_FAT = 109;
const DIFAT_JE_SEKTOR = SEKTOR / 4 - 1;

type Eintrag = {
  name: string;
  typ: 1 | 2 | 5; // Speicher, Strom, Wurzel
  strom: Buffer;
  kind: number;
  rechts: number;
  start: number;
  size: number;
};

/** Baut die Verbunddatei mit den Einträgen unter der Wurzel „Root Entry“. */
export function verbund(kinder: VerbundEintrag[]): Buffer {
  const eintraege: Eintrag[] = [
    { name: "Root Entry", typ: 5, strom: Buffer.alloc(0), kind: KEIN, rechts: KEIN, start: ENDE, size: 0 },
  ];
  const fuege = (e: VerbundEintrag): number => {
    const index = eintraege.length;
    const strom = e.strom ?? Buffer.alloc(0);
    eintraege.push({
      name: e.name,
      typ: e.strom ? 2 : 1,
      strom,
      kind: KEIN,
      rechts: KEIN,
      start: ENDE,
      size: strom.length,
    });
    let vorher: number | null = null;
    for (const k of e.kinder ?? []) {
      const ki = fuege(k);
      if (vorher === null) eintraege[index].kind = ki;
      else eintraege[vorher].rechts = ki;
      vorher = ki;
    }
    return index;
  };
  let vorher: number | null = null;
  for (const k of kinder) {
    const ki = fuege(k);
    if (vorher === null) eintraege[0].kind = ki;
    else eintraege[vorher].rechts = ki;
    vorher = ki;
  }

  // Kleine Ströme wandern in den Mini-Strom, große in eigene Sektoren; dann zählt man die Sektoren.
  const ministrom: Buffer[] = [];
  const minifat: number[] = [];
  for (const e of eintraege) {
    if (e.typ !== 2 || e.size === 0 || e.size >= 0x1000) continue;
    e.start = minifat.length;
    const stuecke = Math.ceil(e.strom.length / MINISEKTOR);
    for (let i = 0; i < stuecke; i++) minifat.push(i < stuecke - 1 ? minifat.length + 1 : ENDE);
    ministrom.push(e.strom, Buffer.alloc(stuecke * MINISEKTOR - e.strom.length));
  }
  const strom = Buffer.concat(ministrom);
  const dir = Math.ceil(eintraege.length / 4);
  const minifatSektoren = minifat.length > 0 ? Math.ceil((minifat.length * 4) / SEKTOR) : 0;
  const ministromSektoren = Math.ceil(strom.length / SEKTOR);
  const grosse = eintraege.filter((e) => e.typ === 2 && e.size >= 0x1000);
  const rest =
    dir + minifatSektoren + ministromSektoren + grosse.reduce((s, e) => s + Math.ceil(e.strom.length / SEKTOR), 0);
  // Ab 110 FAT-Sektoren reicht der Kopf nicht mehr: die übrigen Nummern wandern in DIFAT-Sektoren (nach den FAT-Sektoren).
  const difatSektoren = (fatSektoren: number) =>
    fatSektoren > KOPF_FAT ? Math.ceil((fatSektoren - KOPF_FAT) / DIFAT_JE_SEKTOR) : 0;
  let fatSektoren = 1;
  while (fatSektoren * 128 < fatSektoren + difatSektoren(fatSektoren) + rest) fatSektoren++;
  const difat = difatSektoren(fatSektoren);
  const vorn = fatSektoren + difat; // erster Sektor nach FAT und DIFAT
  const gesamt = vorn + rest;

  // Startsektoren der großen Ströme (nach Mini-FAT und Mini-Strom)
  let zeiger = vorn + dir + minifatSektoren + ministromSektoren;
  for (const e of grosse) {
    e.start = zeiger;
    zeiger += Math.ceil(e.strom.length / SEKTOR);
  }

  // FAT: Kette je Bereich, alles Übrige frei
  const fat: number[] = new Array(fatSektoren * 128).fill(KEIN);
  for (let i = 0; i < fatSektoren; i++) fat[i] = FAT;
  for (let i = 0; i < difat; i++) fat[fatSektoren + i] = DIFAT;
  kette(fat, vorn, dir);
  kette(fat, vorn + dir, minifatSektoren);
  kette(fat, vorn + dir + minifatSektoren, ministromSektoren);
  for (const e of grosse) kette(fat, e.start, Math.ceil(e.strom.length / SEKTOR));

  const datei = Buffer.alloc(SEKTOR + gesamt * SEKTOR, 0);
  // Die Wurzel trägt den Mini-Strom
  eintraege[0].start = ministromSektoren > 0 ? vorn + dir + minifatSektoren : ENDE;
  eintraege[0].size = strom.length;
  // Kopf (siehe [MS-CFB])
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(datei, 0);
  datei.writeUInt16LE(0x003e, 24);
  datei.writeUInt16LE(0x0003, 26);
  datei.writeUInt16LE(0xfffe, 28);
  datei.writeUInt16LE(9, 30); // 512-Byte-Sektoren
  datei.writeUInt16LE(6, 32); // 64-Byte-Minisektoren
  datei.writeUInt32LE(fatSektoren, 44);
  datei.writeUInt32LE(vorn, 48); // erster Verzeichnissektor
  datei.writeUInt32LE(0x1000, 56); // Mini-Strom ab 4096 Bytes
  datei.writeInt32LE(minifat.length > 0 ? vorn + dir : ENDE, 60);
  datei.writeUInt32LE(minifatSektoren, 64);
  datei.writeInt32LE(difat > 0 ? fatSektoren : ENDE, 68);
  datei.writeUInt32LE(difat, 72);
  for (let i = 0; i < Math.min(fatSektoren, KOPF_FAT); i++) datei.writeUInt32LE(i, 76 + i * 4);
  for (let i = fatSektoren; i < KOPF_FAT; i++) datei.writeInt32LE(KEIN, 76 + i * 4);
  // FAT, Verzeichnis, Mini-FAT, Mini-Strom, große Ströme
  for (const [i, wert] of fat.entries()) datei.writeUInt32LE(wert >>> 0, SEKTOR + i * 4);
  for (let j = 0; j < difat; j++) {
    const basis = SEKTOR + (fatSektoren + j) * SEKTOR;
    for (let i = 0; i < DIFAT_JE_SEKTOR; i++) {
      const nr = KOPF_FAT + j * DIFAT_JE_SEKTOR + i;
      datei.writeInt32LE(nr < fatSektoren ? nr : KEIN, basis + i * 4);
    }
    datei.writeInt32LE(j + 1 < difat ? fatSektoren + j + 1 : ENDE, basis + SEKTOR - 4);
  }
  eintraege.forEach((e, i) => {
    puffer(e).copy(datei, SEKTOR + (vorn + Math.floor(i / 4)) * SEKTOR + (i % 4) * 128);
  });
  for (const [i, wert] of minifat.entries()) {
    datei.writeUInt32LE(wert >>> 0, SEKTOR + (vorn + dir) * SEKTOR + i * 4);
  }
  strom.copy(datei, SEKTOR + (vorn + dir + minifatSektoren) * SEKTOR);
  for (const e of grosse) e.strom.copy(datei, SEKTOR + e.start * SEKTOR);
  return datei;
}

/** Trägt in der FAT die Kette von `start` über `anzahl` Sektoren ein (letzte zeigt auf ENDE). */
function kette(fat: number[], start: number, anzahl: number): void {
  for (let i = 0; i < anzahl; i++) fat[start + i] = i < anzahl - 1 ? start + i + 1 : ENDE;
}

/** Verzeichniseintrag als 128-Byte-Puffer (siehe [MS-CFB], 2.6.1). */
function puffer(e: Eintrag): Buffer {
  const p = Buffer.alloc(128, 0);
  Buffer.from(`${e.name}\0`, "utf16le").copy(p, 0);
  p.writeUInt16LE((e.name.length + 1) * 2, 64);
  p.writeUInt8(e.typ, 66);
  p.writeUInt8(1, 67); // schwarz
  p.writeInt32LE(KEIN, 68); // links
  p.writeInt32LE(e.rechts, 72);
  p.writeInt32LE(e.kind, 76);
  p.writeInt32LE(e.start, 116);
  p.writeUInt32LE(e.size, 120);
  return p;
}
