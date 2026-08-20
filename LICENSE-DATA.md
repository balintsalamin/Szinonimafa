# A szótár adatforrása és licence

A `synonyms.json` a **Nyílt magyar szinonimaszótár** (*Open Source Hungarian
Thesaurus*), version 1.0 (2009-02-03) alapján készült, feldolgozva.

- **Szerző / copyright:** © 2009 Németh László
- **Licenc:** GNU General Public License, 2. verzió (GPL-2.0) - a teljes
  licencszöveg: [`build/README_th_hu_HU_v2.txt`](build/README_th_hu_HU_v2.txt)
- **Eredeti formátum:** MyThes (LibreOffice/OpenOffice tezaurusz-kiterjesztés),
  `th_hu_HU_v2.dat` / `.idx`
- **Ebben a repóban a nyers forrásfájl is megtalálható:**
  [`build/th_hu_HU_v2.dat`](build/th_hu_HU_v2.dat)
- **Honnan lett letöltve:** a
  [wachin/libreoffice-dictionaries-collection](https://github.com/wachin/libreoffice-dictionaries-collection)
  GitHub-repóból (`dicts/dict-hu/`), ami a LibreOffice hivatalos szótár-
  kiterjesztéseit gyűjti egy helyre.

## Mit csinál a `build/convert.py`

A `.dat` fájl formátuma két, nem szinonima jellegű adatkategóriát is
tartalmaz (névnapok szerinti névlisták, illetve Unicode szimbólumok leírásai
- ezek is a tezaurusz-kiterjesztés részei voltak, más funkcióhoz). A
konvertáló szkript ezeket kiszűri, a maradékot pedig egy egyszerű
`{ "szó": ["szinonima1", "szinonima2", ...] } ` JSON-ná alakítja. Részletek a
szkript elején lévő megjegyzésben.

## Miért fontos ez neked, ha ezt a repót továbbfejleszted

A GPL-2.0 copyleft licenc: ha a `synonyms.json`-t (vagy a belőle levezetett
adatot) továbbadod vagy publikálod, tartsd meg ezt a fájlt és a
`build/README_th_hu_HU_v2.txt`-et is a repóban, hogy a forrás és a licenc
mindig visszakövethető maradjon. Ez a követelmény csak magára az **adatra**
vonatkozik - a saját írt kódodra (HTML/CSS/JS a repó gyökerében) te választasz
licencet.
