// Zugriffsschutz des Portal-Dienstes (ADR 0009): ändernde Aufrufe müssen von der eigenen Seite kommen. Geprüft werden
// Host und Origin gegen den Portalport und ein beim Start zufällig erzeugtes Token, das nur in der ausgelieferten Seite
// steht. Lesende Aufrufe sind frei. Ein eigenes kleines Modul: reine Prüfung auf Anfrage-Köpfen, ohne Socket.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { lokaleAdressen } from "./lokal.ts";

export const TOKEN_KOPF = "portal-token";

export type Kopfzeilen = Record<string, string | undefined>;
export type Abweisung = { status: number; grund: string };

export interface Zugriffsschutz {
  /** Das Token dieses Portal-Starts, für die Seite. */
  readonly token: string;
  /** Host der Anfrage gehört zum Portal (gegen DNS-Rebinding); null = in Ordnung. */
  pruefeHost(kopf: Kopfzeilen): Abweisung | null;
  /** Host, Origin und Token eines ändernden Aufrufs; null = in Ordnung. */
  pruefeAendernd(kopf: Kopfzeilen): Abweisung | null;
}

export function erzeugeZugriffsschutz(
  portalPort: number,
  token: string = randomBytes(24).toString("hex"),
): Zugriffsschutz {
  const { hosts, origins } = lokaleAdressen(portalPort);
  const erwartet = Buffer.from(token);

  const pruefeHost = (kopf: Kopfzeilen): Abweisung | null =>
    kopf.host !== undefined && hosts.has(kopf.host.toLowerCase())
      ? null
      : { status: 403, grund: "Falscher Host: das Portal antwortet nur auf localhost." };

  return {
    token,
    pruefeHost,
    pruefeAendernd(kopf) {
      const host = pruefeHost(kopf);
      if (host) return host;
      if (kopf.origin !== undefined && !origins.has(kopf.origin.toLowerCase())) {
        return { status: 403, grund: "Fremder Origin: Aufruf nicht von der Seite des Portals." };
      }
      const gegeben = Buffer.from(kopf[TOKEN_KOPF] ?? "");
      if (gegeben.length !== erwartet.length || !timingSafeEqual(gegeben, erwartet)) {
        return { status: 401, grund: "Token fehlt oder ist falsch." };
      }
      return null;
    },
  };
}
