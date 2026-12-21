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

## Struktūra

| Vieta | Kas |
| --- | --- |
| `src/config.ts` | Pavadinimas ir versija (pavadinimas keičiamas tik čia) |
| `src/perf/` | Kadrų matuoklis ekrane: FPS, 1 % lėčiausių, piešimo komandos, trikampiai, atmintis |
| `server/` | Node.js serveris: statiniai failai ir dvikovos kambariai |
| `tests/` | Vitest testai |

## Licencijos ir modeliai

Visi išoriniai failai ir laikini modeliai surašyti [ASSETS.md](ASSETS.md).
