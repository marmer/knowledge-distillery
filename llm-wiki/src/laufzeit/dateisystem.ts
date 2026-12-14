// Dateisystem-Adapter des Dateiwächters: meldet Änderungen unter einem Ordner (rekursiv). Fehlt der Ordner oder
// lässt sich nicht beobachten, bleibt die Beobachtung still (der Hinweis ist nur ein Hinweis).
import { watch } from "node:fs";
import { join } from "node:path";
import type { Dateiwaechter } from "./supervisor.ts";

export const dateisystemWaechter: Dateiwaechter = {
  beobachte(ordner, bei) {
    try {
      const w = watch(ordner, { recursive: true }, (_art, name) => bei(name ? join(ordner, name.toString()) : ordner));
      w.on("error", () => w.close());
      return () => w.close();
    } catch {
      return () => {};
    }
  },
};
