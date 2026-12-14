/** Erwarteter Abbruch mit klarer Meldung (kein Stacktrace) und Exit-Code. */
export class Abbruch extends Error {
  readonly code: number;

  constructor(message: string, code = 2) {
    super(message);
    this.code = code;
  }
}
