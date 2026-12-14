// Lokale Hosts und Origins eines Ports (ADR 0009): eine Stelle für Zugriffsschutz, Brain-Proxy und die
// frame-ancestors-Quellen, damit die Liste nie auseinanderläuft. Nur localhost, 127.0.0.1 und [::1].

export type LokaleAdressen = {
  /** Host-Köpfe mit Port, klein geschrieben. */
  hosts: ReadonlySet<string>;
  /** Origins (`http://<host>`). */
  origins: ReadonlySet<string>;
  /** Quellenliste für `frame-ancestors`, durch Leerzeichen getrennt. */
  rahmenQuellen: string;
};

export function lokaleAdressen(port: number): LokaleAdressen {
  const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);
  const origins = new Set([...hosts].map((h) => `http://${h}`));
  return { hosts, origins, rahmenQuellen: [...origins].join(" ") };
}
