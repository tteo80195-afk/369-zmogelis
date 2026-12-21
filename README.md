# Skalpelis (darbinis pavadinimas)

3D operacijų žaidimas naršyklėje chirurgams ir kitiems gydytojams. Mokomasis žaidimas, ne sertifikuotas mokymas: medicininį turinį dar turi patvirtinti praktikuojantis chirurgas.

## Paleidimas viena komanda

Reikia Node.js 20 ar naujesnio.

```bash
npm install && npm start
```

Atsidarykite http://localhost:8080. `npm start` surenka klientą ir paleidžia serverį (statiniai failai ir dvikovos WebSocket tame pačiame prievade).

Kitos komandos:

| Komanda | Ką daro |
| --- | --- |
| `npm run dev` | Vite kūrimo serveris su karštu perkrovimu (http://localhost:5173), dvikovai kartu paleisti `npm run serve` |
| `npm test` | Vitest logikos testai |
| `npm run build` | TypeScript patikra (strict) ir surinkimas į `dist/` |
| `node scripts/shot.mjs <url> <failas.png>` | Ekrano nuotrauka ir kadrų matavimas be naršyklės lango |

## Greitis (T10)

Matuojama `npx tsx scripts/perf.ts` (serveris turi veikti). Su tikra vaizdo plokšte: `npx tsx scripts/perf.ts http://localhost:8080/ --gpu`.

Matavimas 2026-12-21, 1920×1080, atvertas pilvas, automatinis raiškos mažinimas išjungtas. **Šioje mašinoje nėra vaizdo plokštės**: piešia programinis SwiftShader, todėl FPS skaičiai nerodo tikro greičio RTX 3050 ar integruotoje plokštėje. Kiti rodikliai nuo plokštės nepriklauso.

| Rodiklis | Žema | Vidutinė | Aukšta | Biudžetas |
| --- | --- | --- | --- | --- |
| FPS (SwiftShader, be GPU) | 3,3 | 1,6 | 1,6 | 60 (RTX 3050), 30 (integruota, žema) |
| Piešimo komandos kadre | 56 | 82 | 82 | iki 250 |
| Trikampiai kadre | 29 236 | 57 344 | 57 344 | iki 1,5 mln. |
| Šešėliai | nėra | PCF 1024 | PCF minkšti 2048 | – |
| Pikselių santykis | 0,75 | 1 | iki 2 | – |
| Tekstūros | 31 (128²) | 33 (256²) | 33 (512²) | iki 700 MB |
| Pirmas įkėlimas (`dist/`) | 1,64 MB | 1,64 MB | 1,64 MB | iki 40 MB |

10 partijų iš eilės (vidutinė kokybė): 10 iš 10 baigtos, klaidų konsolėje 0, JS atminties pokytis po 1-os ir 10-os partijos +2,7 % (biudžetas iki 5 %).

Privalomi dalykai: automatinis raiškos mažinimas (`src/perf/Quality.ts`, iki 50 %, kai FPS < 50), trys kokybės lygiai (pradžios ekrane arba `?q=low|medium|high`), LOD organams (arti pilnas tinklelis, toliau ~25 % trikampių), modeliai ir instrumentai kuriami tik vieną kartą (talpykla), ne žaidimo cikle.

## Struktūra

| Vieta | Kas |
| --- | --- |
| `src/config.ts` | Pavadinimas ir versija (pavadinimas keičiamas tik čia) |
| `src/perf/` | Kadrų matuoklis ekrane: FPS, 1 % lėčiausių, piešimo komandos, trikampiai, atmintis |
| `server/` | Node.js serveris: statiniai failai ir dvikovos kambariai (serveris skaičiuoja taškus) |
| `src/sim/physiology.ts` | Fiziologija be vaizdo, 20 žingsnių per sekundę (Web Worker arba serveryje) |
| `src/game/engine.ts` | Partijos logika: žingsniai, instrumentai, kraujavimas, taškai, patarimai |
| `src/cases/liver-knife.json` | Atvejis „Peilis kepenyse“ su šaltiniais |
| `src/scene/` | Three.js scena: operacinė, organai (BodyParts3D), instrumentai |
| `scripts/` | e2e, dvikovos tinklo testas, greičio matavimas, organų konvertavimas |
| `tests/` | Vitest testai |

## Licencijos ir modeliai

Visi išoriniai failai ir laikini modeliai surašyti [ASSETS.md](ASSETS.md).
