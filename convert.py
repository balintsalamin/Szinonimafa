#!/usr/bin/env python3
"""
convert.py - MyThes (.dat) tezaurusz -> synonyms.json

A "Nyílt magyar szinonimaszótár" (Németh László, 2009, GNU GPL v2) LibreOffice/
OpenOffice tezaurusz-formátumú (MyThes) állományát alakítja át egy egyszerű
{ "szó": ["szinonima1", "szinonima2", ...] } JSON szótárrá, amit az app.js
tölt be a böngészőben.

Használat (a build/ mappából):
    python3 convert.py
Ez beolvassa a th_hu_HU_v2.dat-ot, és felülírja a ../synonyms.json-t.

Saját forrásfájllal:
    python3 convert.py masik_tezaurusz.dat ../synonyms.json

Miért kell ez a lépés?
A MyThes formátum két, névnap- és Unicode-szimbólum-listákkal kevert
"jelentéscsoportot" is tartalmaz (lásd a "(névnap)" és "(U+XXXX)" címkéket
a .dat fájlban) - ezeket a szkript kiszűri, mert nem valódi szinonimák.
"""

import json
import re
import sys
from pathlib import Path

SKIP_TAG = re.compile(r"^\(névnap\)$|^\(U\+[0-9A-Fa-f]+\)$")

# Magyar ábécésorrend (egyszerűsítve: a többjegyű betűket - cs, gy, ly, ny,
# sz, ty, zs - alkotóelemeikként rendezzük, nem külön egységként; ez a
# szótár böngészéséhez épp elég pontos). Ékezetes magánhangzók a megfelelő
# alap-magánhangzó mellé kerülnek, nem a lista végére, ahogy nyers Unicode
# kódpont szerinti rendezésnél történne.
_HU_ALPHABET = "aábcdeéfghiíjklmnoóöőpqrstuúüűvwxyz"
_HU_RANK = {ch: i for i, ch in enumerate(_HU_ALPHABET)}


def hu_sort_key(word: str):
    return tuple(_HU_RANK.get(ch, 1000 + ord(ch)) for ch in word.lower())


def parse_mythes(path: Path) -> tuple[dict[str, list[str]], dict[str, int]]:
    lines = path.read_text(encoding="utf-8").split("\n")
    result: dict[str, set[str]] = {}
    i = 1  # a 0. sor a "UTF-8" kódolás-jelölő
    n = len(lines)
    headwords = 0
    sense_lines_total = 0
    sense_lines_skipped = 0

    while i < n:
        header = lines[i]
        if not header or "|" not in header:
            i += 1
            continue
        word, count_str = header.rsplit("|", 1)
        if not count_str.isdigit():
            i += 1
            continue
        count = int(count_str)
        headwords += 1
        i += 1

        syns: set[str] = set()
        for _ in range(count):
            if i >= n:
                break
            parts = lines[i].split("|")
            i += 1
            sense_lines_total += 1
            if SKIP_TAG.match(parts[0]):
                sense_lines_skipped += 1
                continue
            for s in parts[1:]:
                s = s.strip()
                if s and s.lower() != word.lower():
                    syns.add(s)

        if syns:
            result.setdefault(word, set()).update(syns)

    data = {w: sorted(s, key=hu_sort_key) for w, s in result.items()}
    stats = {
        "headwords": headwords,
        "sense_lines_total": sense_lines_total,
        "sense_lines_skipped": sense_lines_skipped,
        "words_with_synonyms": len(data),
    }
    return data, stats


def main() -> None:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "th_hu_HU_v2.dat"
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent.parent / "synonyms.json"

    if not src.exists():
        sys.exit(f"Nem található a forrásfájl: {src}")

    data, stats = parse_mythes(src)
    dst.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(json.dumps(stats, ensure_ascii=False, indent=2))
    print(f"Kiírva: {dst} ({dst.stat().st_size:,} bájt)")


if __name__ == "__main__":
    main()
