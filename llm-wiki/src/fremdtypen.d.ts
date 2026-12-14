// Typen für zwei kleine Fremdpakete ohne eigene TypeScript-Deklaration. Beide lesen Binärformate
// im Speicher (kein Netz, kein Unterprozess, kein natives Modul); der Adapter doc bzw. msg nutzt sie.

// word-extractor: module.exports ist die Klasse selbst.
declare module "word-extractor" {
  export default class WordExtractor {
    extract(quelle: Buffer | string): Promise<{
      getBody(): string;
      getFootnotes(): string;
      getHeaders(): string;
      getFooters(): string;
    }>;
  }
}

// msgreader: module.exports ist { default: MsgReader } (Babel-Stil).
declare module "msgreader" {
  type Nachricht = {
    subject?: string;
    senderName?: string;
    senderEmail?: string;
    /** Text als Zeichenkette, oder als Bytes, wenn der Strom binär abgelegt ist */
    body?: string | Uint8Array;
    headers?: string;
    recipients?: { name?: string; email?: string }[];
    attachments?: { fileName?: string; extension?: string }[];
    error?: string;
  };
  class MsgReader {
    constructor(daten: Buffer);
    getFileData(): Nachricht;
  }
  export default { default: MsgReader };
}
