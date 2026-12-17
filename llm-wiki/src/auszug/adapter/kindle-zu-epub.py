"""Wandelt eine MOBI- oder AZW3-Datei in ein EPUB (ADR 0012). Aufruf: kindle-zu-epub.py <eingabe> <ziel.epub>.

Nutzt das Paket `mobi` (KindleUnpack, GPL-3, nur im Werkzeug-Image). Es entpackt nur unverschlüsselte Bücher;
DRM wird nicht entfernt. Exit-Code 2: DRM-geschützt, 3: nicht lesbar. Meldung auf stderr (eine Zeile).
"""

import os
import re
import shutil
import sys
import zipfile

import mobi

CONTAINER = (
    '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
    '<rootfiles><rootfile full-path="{opf}" media-type="application/oebps-package+xml"/></rootfiles></container>'
)


# MOBI-6-Text kennzeichnet Sprungmarken als `<a id="filepos1" />`; HTML-Parser lesen das als offenes Element,
# das den ganzen Rest umschließt. Als leeres Paar bleibt die Marke ein Anker für das Inhaltsverzeichnis.
LEERE_ANKER = re.compile(rb"<a\b([^>]*?)\s*/>")


def schreibe_epub(ordner: str, ziel: str) -> None:
    """Packt den entpackten MOBI-Ordner (mobi7: book.html, content.opf, toc.ncx) als EPUB."""
    with zipfile.ZipFile(ziel, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        z.writestr("META-INF/container.xml", CONTAINER.format(opf="content.opf"))
        for name in sorted(os.listdir(ordner)):
            pfad = os.path.join(ordner, name)
            if not os.path.isfile(pfad):
                continue
            if name.endswith(".html"):
                with open(pfad, "rb") as f:
                    z.writestr(name, LEERE_ANKER.sub(rb"<a\1></a>", f.read()))
            else:
                z.write(pfad, name)


def main(eingabe: str, ziel: str) -> int:
    try:
        wurzel, ergebnis = mobi.extract(eingabe)
    except Exception as fehler:  # KindleUnpack meldet Fehler als beliebige Ausnahmen
        text = str(fehler) or type(fehler).__name__
        if "encrypted" in text.lower():
            print("Datei ist verschlüsselt (DRM)", file=sys.stderr)
            return 2
        print(text.splitlines()[0], file=sys.stderr)
        return 3
    if ergebnis.endswith(".epub"):
        shutil.copyfile(ergebnis, ziel)
    elif ergebnis.endswith(".html"):
        schreibe_epub(os.path.dirname(ergebnis), ziel)
    else:
        print("Print-Replica-Buch (PDF) wird nicht unterstützt", file=sys.stderr)
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
