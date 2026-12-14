// Aktualisiert changelog-daten.json einer Brain-Wurzel aus den gemergten Pull Requests des Engine-Repos.
// Läuft auf dem Rechner (braucht `gh`, nicht im Container, nie in Tests):
//   node dev/changelog-holen.ts [<brain-wurzel>]      Standard: beispiele/leitstand-sued
// Danach: BRAIN_WURZEL=<wurzel> ./brain aufbereiten, dann pruefen.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ausPullRequests } from "../llm-wiki/src/wiki/changelog.ts";

const wurzel = process.argv[2] ?? "beispiele/leitstand-sued";
const prs = JSON.parse(
  execFileSync("gh", ["pr", "list", "--state", "merged", "--limit", "1000", "--json", "number,title,body,mergedAt"], {
    encoding: "utf8",
  }),
) as Parameters<typeof ausPullRequests>[0];
const daten = ausPullRequests(prs);
writeFileSync(join(wurzel, "changelog-daten.json"), `${JSON.stringify(daten, null, 2)}\n`);
console.log(`${daten.eintraege.length} Einträge nach ${join(wurzel, "changelog-daten.json")}`);
