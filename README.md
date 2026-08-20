# Szinonimafa

Írj be egy magyar szót, és a szinonimái ágakként bomlanak ki belőle - rájuk
kattintva pedig tovább bontható *az ő* szinonimáik is, egy sosem véget nem érő
(illetve pontosabban: egyszer minden szót csak egyszer felhasználó) fává.

Statikus, kizárólag böngészőben futó oldal - nincs backend, nincs build
lépés a futtatáshoz, ingyenesen hosztolható GitHub Pages-en.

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

## Hogyan épül fel a fa

- **`lexicon.js`** - tiszta, DOM-mentes logika: szó-normalizálás (kis/nagybetű
  és ékezet-független keresés), valamint a fa felépítése/bővítése
  ciklusvédelemmel (egy szó csak egyszer szerepelhet a fában - ha kétszer is
  szinonimája lenne valaminek, csak az első helyen jelenik meg, hogy a fa
  átlátható maradjon).
- **`app.js`** - betölti a `synonyms.json`-t, kezeli a keresőt/javaslatokat/
  beállításokat, és D3.js-szel (radiális fa-elrendezés, `d3.tree()`) kirajzolja
  az eredményt. Kattintásra/Space-Enterre egy csomópont kibontja a saját
  szinonimáit; ha többől lett levágva a beállított limit miatt, egy kis
  "+N" jelvény jelenik meg, amire rákattintva a maradék is betölthető.
- **`synonyms.json`** - 19 252 magyar szócikk szinonimáival (lásd
  [LICENSE-DATA.md](LICENSE-DATA.md) az eredetéről és a licencéről).

## Tesztek

A tiszta logikának (`lexicon.js`) van egy kis, függőségmentes teszt-
csomagja:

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
  ("nagyobbnak", "házakban") nem mindig lesz találat.
- Egy szó csak egyszer jelenik meg a fában, még akkor is, ha több ágon át is
  elérhető lenne - ez szándékos egyszerűsítés, hogy a fa átlátható maradjon.
- ~19 ezer címszó van benne - ez bőven elég böngészgetésre, de nem minden
  magyar szóra lesz találat.

## Felhasznált eszközök (mind ingyenesek)

- [D3.js](https://d3js.org/) 7.9.0 (CDN: cdnjs) - a fa kirajzolása
- [Google Fonts](https://fonts.google.com/): Fraunces, IBM Plex Sans, IBM Plex Mono
- A szótár adata: lásd [LICENSE-DATA.md](LICENSE-DATA.md)
- GitHub Pages - ingyenes statikus hosting
