# Szinonimafa

Írj be egy magyar szót, és a szinonimái csomópontokként bomlanak ki belőle -
rájuk kattintva pedig tovább bontható *az ő* rokon értelmű szavuk is. Mivel a
valódi szótári kapcsolatok (nem csak a felfedezés sorrendje) mind
megjelennek, a végeredmény hamar inkább háló, mint tiszta fa.

Statikus, kizárólag böngészőben futó oldal - nincs backend, nincs build
lépés a futtatáshoz, ingyenesen hosztolható GitHub Pages-en.

## Funkciók

- **Szó kibontása** - kattints (vagy Space/Enter) egy csomóponton, hogy
  megjelenjenek a szinonimái. A "beállítások" panelen állítható, hány új szó
  jelenjen meg egyszerre.
- **Legrövidebb út két szó között** - a fejléc ↔ gombjával nyitható panelen
  add meg mindkét szót; szélességi kereséssel megkeresi és kiemeli
  (zöld) a legrövidebb összekötő láncot.
- **Egész háló megmutatása** - a beállítások panelen az "Mutasd az egész
  hálót" gomb felfedi a jelenlegi szóból elérhető ÖSSZES szót és valódi
  kapcsolatot (teljesítmény-védelemből legfeljebb 600 szóig).
- **Szemantikus zoom** - messziről nézve a sűrű háló csak pontokként
  jelenik meg; közelebb zoomolva fokozatosan előbukkannak a feliratok. A
  pontok és a betűméret zoomolás közben nagyjából állandó marad (nem nőnek/
  törpülnek a nagyítással), csak az, hogy látszik-e a felirat.
- **Pontméret a szinonimák száma szerint** (kapcsolható) - minél több
  szinonimája van egy szónak a teljes szótárban, annál nagyobb a pontja
  (gyökvonás-skálával, hogy a kör TERÜLETE legyen arányos, ne a sugara).
- **Zsákutcák elrejtése** (kapcsolható) - eltünteti azokat a szavakat,
  amiknek a jelenleg látható hálóban legfeljebb 1 kapcsolatuk van, egészen
  addig a pontig, ahol már legalább 2 kapcsolata van valaminek (egy egész
  "sehova sem vezető" láncot kitakarít, nem csak a legvégét). A gyökér és
  egy kiemelt legrövidebb út csúcsai sosem tűnnek el.
- Kis/nagybetű- és ékezet-független keresés, előremenő javaslatok gépelés
  közben.

## Kipróbálás helyben

Mivel az oldal `fetch`-csel tölti be a `synonyms.json`-t, ezt böngésző csak
`http://`-ról engedélyezi, `file://`-ról nem. Kell hozzá egy egyszerű helyi
szerver a mappában:

```bash
python3 -m http.server 8000
# majd nyisd meg: http://localhost:8000
```

(Vagy: VS Code "Live Server" kiegészítője, `npx serve`, bármi hasonló.)

## Kitevés GitHub Pages-re

1. Hozz létre egy új (publikus) GitHub repót, és told fel ennek a mappának
   az összes fájlját.
2. A repóban: **Settings → Pages → Build and deployment → Source: Deploy
   from a branch**, branch: `main`, mappa: `/ (root)`.
3. Pár perc múlva elérhető lesz itt: `https://<felhasználónév>.github.io/<repó-név>/`

## Hogyan épül fel

- **`lexicon.js`** - tiszta, DOM-mentes logika: szó-normalizálás (kis/
  nagybetű és ékezet-független keresés), egy IRÁNYÍTATLAN szomszédsági gráf
  felépítése a nyers (egyirányú) szótárból, szélességi keresés a
  legrövidebb úthoz, a fokozatos "felfedezés" (mely szavak/élek látszanak
  jelenleg), és a "zsákutcák" (legfeljebb 1 kapcsolatú szavak) iteratív
  kiszűrése.
- **`app.js`** - betölti a `synonyms.json`-t, kezeli a keresőt/javaslatokat/
  panelt/beállításokat, és D3.js erő-szimulációval (`d3.forceSimulation`)
  kirajzolja a hálót. A zoom-kezelő minden zoom-eseménynél ellen-skálázza a
  csomópontokat (ezért állandó a méretük), és a zoom szinttől függően
  állítja a feliratok áttetszőségét (szemantikus zoom). A "teljes" és a
  "zsákutka-szűrt" csúcs-/élhalmaz külön van tartva, hogy a szűrő
  bármikor ki-/bekapcsolható legyen anélkül, hogy elveszne a felfedezett
  adat.
- **`synonyms.json`** - 19 252 magyar szócikk szinonimáival (lásd
  [LICENSE-DATA.md](LICENSE-DATA.md) az eredetéről és a licencéről).

## Tesztek

A tiszta logikának (`lexicon.js`) van egy kis, függőségmentes teszt-
csomagja - többek közt a legrövidebb út, a ciklusmentes felfedezés és a
zsákutca-kiszűrés helyességére:

```bash
npm test
# vagy: node tests/lexicon.test.mjs
```

## Az adat újragenerálása

Ha frissebb vagy bővebb tezauruszt találsz, a `build/` mappában lévő
szkripttel újra legyártható a `synonyms.json`:

```bash
cd build
python3 convert.py
```

Alapból a mellette lévő `th_hu_HU_v2.dat`-ot dolgozza fel, és felülírja az
egy szinttel feljebbi `synonyms.json`-t. Lásd a szkript elején lévő
megjegyzést egyéni be-/kimeneti útvonalhoz.

## Ismert korlátok

- A szótár főleg alapszavakat (szótöveket) tartalmaz - ragozott alakokra
  ("nagyobbnak", "házakban") nem mindig lesz találat, és a legrövidebb út
  keresés két mezője is csak címszavakat fogad el.
- Az "egész háló" nézet 600 szónál megáll (teljesítmény miatt) - egy jól
  összekötött szóból (pl. "nagy", "jó") a valódi komponens ennél is nagyobb
  lehet.
- ~19 ezer címszó van benne - ez bőven elég böngészgetésre, de nem minden
  magyar szóra lesz találat.

## Felhasznált eszközök (mind ingyenesek)

- [D3.js](https://d3js.org/) 7.9.0 (CDN: cdnjs) - erő-szimuláció és rajzolás
- [Google Fonts](https://fonts.google.com/): Fraunces, IBM Plex Sans, IBM Plex Mono
- A szótár adata: lásd [LICENSE-DATA.md](LICENSE-DATA.md)
- GitHub Pages - ingyenes statikus hosting
