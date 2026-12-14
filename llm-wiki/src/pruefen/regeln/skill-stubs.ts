// Regel: Die Stubs der Engine-Skills im Brain sind vorhanden und aktuell (Skill-Katalog, ADR 0007).
import type { Regel } from "../regel.ts";
import { stubBefunde } from "../../skills.ts";

export const skillStubs: Regel = {
  name: "skill-stubs",
  pruefe({ wurzel }) {
    return stubBefunde(wurzel).map((b) => ({ regel: "skill-stubs", ...b }));
  },
};
