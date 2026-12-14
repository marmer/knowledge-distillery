// Aktualisiert changelog-daten.json einer Brain-Wurzel aus den gemergten Merge Requests des Engine-Repos.
// Läuft auf dem Rechner (braucht `glab`, nicht im Container, nie in Tests):
//   node dev/changelog-holen.ts [<brain-wurzel>]      Standard: beispiele/leitstand-sued
// Danach: BRAIN_WURZEL=<wurzel> ./brain aufbereiten, dann pruefen.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ausMergeRequests } from "../llm-wiki/src/wiki/changelog.ts";

const wurzel = process.argv[2] ?? "beispiele/leitstand-sued";
const seiten: unknown[] = [];
for (let seite = 1; ; seite++) {
  const antwort = JSON.parse(
    execFileSync("glab", ["api", `projects/:id/merge_requests?state=merged&per_page=100&page=${seite}`], {
      encoding: "utf8",
    }),
  ) as unknown[];
  seiten.push(...antwort);
  if (antwort.length < 100) break;
}
const daten = ausMergeRequests(seiten as Parameters<typeof ausMergeRequests>[0]);
writeFileSync(join(wurzel, "changelog-daten.json"), `${JSON.stringify(daten, null, 2)}\n`);
console.log(`${daten.eintraege.length} Einträge nach ${join(wurzel, "changelog-daten.json")}`);
