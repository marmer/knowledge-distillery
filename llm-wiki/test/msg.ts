// Testhilfe: baut eine kleine, synthetische Outlook-Nachricht (msg) ohne Fremdbibliothek:
// ein OLE-Verbund (cfb.ts) mit den Eigenschaftsströmen Betreff (0037), Absender (0C1A)
// und Text (1000), jeweils als UTF-16 (Kennung „001F“) – wie beim echten Format.
import { verbund } from "./cfb.ts";

export function msg(nachricht: { betreff: string; absender: string; text: string }): Buffer {
  const utf16 = (text: string) => Buffer.from(text, "utf16le");
  return verbund([
    { name: "__substg1.0_0037001F", strom: utf16(nachricht.betreff) },
    { name: "__substg1.0_0C1A001F", strom: utf16(nachricht.absender) },
    { name: "__substg1.0_1000001F", strom: utf16(nachricht.text) },
  ]);
}
