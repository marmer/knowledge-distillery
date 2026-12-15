// .gitignore eines neuen Brains: lokaler Zustand (externe Quellen, Engine-Datei) und IDE-Artefakte
// (IntelliJ legt .idea/, *.iml &c. neben das Projekt; sie gehören nicht ins Brain-Repo). Der Inhalt
// steht an dieser Stelle und wird von anlegen (Layout) und der Migration Format 1 → 2 geteilt.

/** Die Standardzeilen der .gitignore, in dieser Reihenfolge; Leerzeilen nur als Trennung. */
export const GITIGNORE_ZEILEN = [
  ".local/",
  ".brain/",
  "",
  "# JetBrains IDE",
  ".idea/",
  "*.iml",
  "*.iws",
  "*.ipr",
  "out/",
];

/** Der Dateiinhalt der .gitignore, mit abschließendem Zeilenumbruch. */
export const GITIGNORE = `${GITIGNORE_ZEILEN.join("\n")}\n`;
