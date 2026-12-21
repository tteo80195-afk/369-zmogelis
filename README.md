# Skalpelis (darbinis pavadinimas)

> **Įspėjimas.** Šiame žaidime yra klaidų. Medicininio turinio gydytojai dar nepatikrino. Juo nepasitikėk ir nesivadovauk gydydamas žmogų. Nelaimės atveju skambink 112.

## Trys versijos

| Versija | Nuoroda | Kas tai |
| --- | --- | --- |
| Vaikams („Pagalbininkai“, 7–12 m.) | `?mode=vaikams` | Pirmoji pagalba ir **ko nedaryti**: piešti personažai, be tikroviško kraujo, dideli mygtukai planšetei, 🔊 įgarsinimas, galima dviese. Nekelia 3D ir organų modelių. Kelias į kitas versijas – tik per suaugusiojo klausimą. |
| Suaugusiems („Pirmas šalia“) | `?mode=suaugusiems` | Ta pati „Stop“ mechanika be užuominų, bėgantis laikas, praeiviai su žalingais patarimais, 112 garsiakalbiu gyvybei pavojingais atvejais. |
| Chirurgams | `?mode=chirurgams` | 3D operacija: durtinė pilvo žaizda – vienas iš 1000 dūrių, sužalojimus lemia anatomija (kepenys, blužnis, skrandis, žarnos, inkstai, kasa, diafragma, aorta, tuščioji vena arba tik pilvo siena); dvikova, rankos pratimas (siūlė, įvertis 0–10), **meistro lygis** (`?mode=chirurgams&master=1` arba mygtukas „Meistro lygis“), 26 savaičių programa. |

### 1000 durtinių žaizdų (tik peilis)

`scripts/build-stab-points.ts` sugeneruoja 1000 dūrių: įdūrio taškas ant odos (priekinė pilvo siena ir apatinė krūtinės dalis), kryptis (į nugarą, pasvirusi iki 35°) ir įsmigimo gylis (8–18 cm). Kiekvienas dūris kertamas su tikrais organų modeliais (BodyParts3D, HuBMAP blužnis) – taip gaunama, kurie organai pažeisti ir kokiame gylyje (`src/cases/stab-points.json`). Partijos sėkla parenka dūrį, o anatomija – atvejį:

| Klasė | Dūrių | Žaidimas |
| --- | --- | --- |
| Kepenys (+ kiti peilio kanalo organai) | 174 | Pringle, peilio ištraukimas, kepenų siūlės, visos kanalo žaizdos |
| Blužnis | 36 | Blužnies šalinimas (raiščiai, trumposios kraujagyslės, vartai) |
| Kiti organai | 396 | Rasti ir susiūti visas kanalo žaizdas, išplauti esant taršai |
| Aorta / tuščioji vena | 47 | Kontrolė spaustuku prieš ištraukiant peilį ir siuvant |
| Tik pilvo siena | 347 | Stabilus pacientas: operacija be organų sužalojimų arba stebėjimas (needs_review) |

Peilis paliekamas žaizdoje iki operacinės ir įstatomas tiksliai įdūrio vietoje, žaizdos rodomos peilio kanale. Testas `tests/stab.test.ts` sužaidžia visus 1000 dūrių: atidus chirurgas kiekvieną kartą išgelbsti pacientą (≥ 75 taškai). Dvikovoje – kepenų dūriai (tas pats abiem žaidėjams). Kiti sužalojimo mechanizmai žaidime nenaudojami.

### Meistro lygis (T20 kepenys, T22 blužnis)

Meistro lygyje atvejis nežinomas: atsitiktinai kepenys arba blužnis. **Blužnis** (T22, `src/cases/spleen-trauma.json`, žingsniai pagal WSES 2017, JOMI 299.9 ir Vanderbilt): priėmime nestabilų – operuoti, stabilų – neoperuoti (KT ir stebėjimas); operacijoje raiščiai (blužnies ir inksto, gaubtinės žarnos, diafragmos) prieš vartus, trumposios skrandžio kraujagyslės suspaudžiamos ir perrišamos po vieną, kasos uodega atskiriama prieš perrišant vartus, guolio hemostazė, drenas tik įtarus kasos pažeidimą. 6 variantai (+ diafragma, skrandis, žarna, kasa, stabilus), 2 nepranešamos komplikacijos iš 3 (nuslydusi vartų ligatūra, kraujuojanti trumpoji kraujagyslė, nutrūkęs perpylimas), 3 klausimai „kodėl“ (tarp jų skiepai po blužnies šalinimo). Blužnies modelis – HuBMAP (CC BY 4.0, žr. ASSETS.md).

#### Kepenys

Nėra patarimų, žingsnių sąrašo, struktūrų pavadinimų ir kraujavimo skaičiaus (vertinama iš vaizdo ir monitoriaus). Diagnozė nežinoma: priėmimo skyriuje apžiūra, ultragarsas ir sprendimas – operuoti, kompiuterinė tomografija ar stebėti (nestabiliam pacientui KT ar stebėjimas – kritinė klaida). 6 atsitiktiniai variantai: tik kepenys, + tulžies pūslė, + dvylikapirštė, **neįprasta kepenų arterija** (po Pringle vis dar pulsuoja), atšalęs pacientas (mirtinoji triada), neįprasta arterija + dvylikapirštė. Pringle turi laikrodį (riba 15 min. – įprastas planinių kepenų operacijų ciklas, PMC1856627, PMC1357061; traumai `needs_review`), atleidžiamas tuo pačiu spaustuku. Kiekvienoje partijoje 2 iš 4 komplikacijų be pranešimo: atsipalaidavęs mazgas, nuslydusi pjautuvinio raiščio ligatūra, tulžies nutekėjimas, nutrūkęs kraujo perpylimas. Po operacijos – 3 klausimai „kodėl“ (−4 už neteisingą pagrindimą). Kritinė klaida (paliktas daiktas, nesustabdytas kraujavimas, sužalota didelė kraujagyslė, nestabilus pacientas į KT) – iškart „Neišlaikyta“. Kiekvienas netikslus judesys (instrumentas ne ten) – −4. Testai: atidus žaidėjas išlaiko visus 6 variantus (≥ 30 sprendimų), 300 atsitiktinių partijų neišlaiko nė viena, žinantis tik tvarką, bet netikslus ir nepastebintis komplikacijų gauna ≤ 60. Visi skaičiai – žaidimo parametrai (`src/game/master.ts`, `MASTER_PARAMS`), ne medicininiai duomenys.

„Ko nedaryti“ situacijos yra JSON failai `src/firstaid/situations/` – nauja situacija pridedama be kodo keitimo. Kiekviena eilutė turi šaltinį (`src/firstaid/sources.json`) arba žymę `needs_review`: vaikams tokios eilutės nerodomos, suaugusiems rodomos su žyme „nepatikrinta“. Pusė taškų – už žalos išvengimą. Suklystos klaidos grįžta kartoti po 1, 3 ir 7 dienų.

## Kaip paleisti (Windows, trys žingsniai)

1. Vieną kartą įdiekite **Node.js** (versija „LTS“) iš [nodejs.org](https://nodejs.org) – spauskite „Next“ iki galo.
2. Šiame puslapyje spauskite žalią mygtuką **Code → Download ZIP**, atsisiųstą failą išarchyvuokite (dešinys pelės klavišas → „Extract All“).
3. Išarchyvuotame aplanke dukart spustelėkite **`paleisti.bat`**. Pirmą kartą diegimas užtrunka kelias minutes, tada naršyklė atsidaro adresu http://localhost:8080.

Dvikovai: pradžios ekrane spauskite „Dvikova: sukurti kambarį“ ir nusiųskite nuorodą varžovui tame pačiame tinkle (vietoje `localhost` įrašykite savo kompiuterio IP adresą).

3D operacijų žaidimas naršyklėje chirurgams ir kitiems gydytojams. Mokomasis žaidimas, ne sertifikuotas mokymas: medicininį turinį dar turi patvirtinti praktikuojantis chirurgas.

## Būsena (2026-12-21, pirma versija)

Trys versijos: vaikams ir suaugusiems – po 12 „Ko nedaryti“ situacijų; chirurgams – atvejis „Peilis kepenyse“ nuo pasiruošimo iki aptarimo (treniruotė, dvikova per nuorodą, meistro lygis), rankos pratimas ir 26 savaičių programa. Visi 15 žingsnių iš medicinos lentelės, fiziologija pagal ATLS klases, taškai ir baudos pagal planą, tikri BodyParts3D organai ir oda. Žr. ekrano nuotraukas `docs/screens/`, greičio matavimą žemiau ir sąrašą „Kas dar laikina arba neveikia“.

| | |
| --- | --- |
| ![Pradžia](docs/screens/1-pradzia.png) | ![Pasiruošimas](docs/screens/2-pasiruosimas.png) |
| ![Kraujavimas](docs/screens/3-kraujavimas.png) | ![Sustabdyta](docs/screens/4-sustabdyta.png) |
| ![Aptarimas](docs/screens/5-aptarimas.png) | |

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

## Kaip žaisti

1. Pradžios ekrane pasirinkite realizmo lygį („Klinikinis“ arba „Švelnus“), grafikos kokybę ir režimą: **Treniruotė** (vienas) arba **Dvikova** (sukuriamas kambarys, nuorodą nusiunčiate varžovui).
2. **Pasiruošimas (60 s):** sudėkite instrumentus ant stalo (arba standartinis rinkinys), įtvirtinkite peilį, atlikite saugos patikrą, užsakykite kraują, suleiskite antibiotiką, įjunkite šildymą, paruoškite lauką. „Pradėti operaciją“ – anksčiau.
3. **Operacija (iki 15 min):** pasirinkite instrumentą kairėje arba klavišu, tada spauskite struktūrą ant paciento. Užvedus pelę rodomas pavadinimas lietuviškai, angliškai ir lotyniškai.
4. Veiksmai trunka (pvz., kepenų siuvimas 25 s, apžiūra 6 s): ekrane rodoma eigos juosta, tuo metu pacientas toliau kraujuoja.
5. **Aptarimas:** taškai pagal dalis, kodėl atimta, laiko juosta, teisinga eiga su šaltiniais, revanšas.

| Valdymas | Veiksmas |
| --- | --- |
| Q, 1–9, 0, E, R | Paimti instrumentą (rankos, skalpelis … balionas) |
| Kairys pelės klavišas | Naudoti instrumentą ant struktūros |
| Skalpelis: laikyti ir vesti | Pjūvis paruošta linija nuo krūtinkaulio ataugos link gaktos (per trumpas pjūvis – bauda) |
| Ratukas | Pasukti instrumentą |
| Dešinys pelės klavišas | Padėti instrumentą |
| Tarpas / X | Paduoti asistentui (siurbtukas, rankos, skėtiklis) / atsiimti |
| H | Patarimas (−2 taškai, trys lygiai: ką, kuo, kur) |

Komandos veiksmai (kraujo perpylimas, sprendimas, skaičiavimas, drenas, laikinas uždarymas) – mygtukai dešinėje. Kol vyksta instrumento veiksmas, sprendimo ir uždarymo mygtukai išjungti.

### Pasekmės (žaidimo parametrai, `src/cases/liver-knife.json`, reikia chirurgo patikros)

| Kas | Pasekmė |
| --- | --- |
| Peilis ištrauktas prieš atveriant pilvą | −15, kraujavimas 400 ml/min |
| Peilis ištrauktas be Pringle | staigiai netenkama ~700 ml, vien rankų spaudimas sumažina tik iki 250 ml/min |
| Peilis ištrauktas su Pringle | staigiai ~100 ml, rankos + Pringle – 80 ml/min |
| Kraujas neperpilamas | narkozėje AKS per 3 min krinta iki 14 mmHg; uždarius esant AKS < 60 pacientas miršta po operacijos |
| AKS < 45 ilgiau nei 60 s | mirtis (hemoraginis šokas) |
| Grynasis netekimas ≥ 55 % kraujo tūrio | mirtis |
| Galutinis sutvarkymas šaltam, rūgštėjančiam pacientui | mirtis po operacijos |

## Testai

| Komanda | Ką tikrina |
| --- | --- |
| `npm test` | 44 testai (logika ir serverio tvirtumas): ATLS klasės, partijos eiga, taškai, eilės tvarka, trukmės, instrumentai |
| `npx tsx scripts/e2e.ts` | Visa partija naršyklėje, ekrano nuotraukos `shots/` |
| `npx tsx scripts/e2e-mouse.ts http://localhost:8080/ shots 7` | Visa partija **tik pele ir klaviatūra** (sėkla 7 – kepenų variantas, 1 – tulžies pūslės, 2 – dvylikapirštės) |
| `npx tsx scripts/pick-test.ts` | Kiekviena struktūra pasiekiama pele |
| `npm run test:duel` | Dvikova per tinklą: 150 ms vėlinimas, 2 % prarastų žinučių, atsijungimas ir grįžimas |
| `npm run test:duel-browser` | Dvikova dviejuose naršyklės languose |
| `npx tsx scripts/e2e-hand.ts` | Rankos pratimas (siūlė) naršyklėje: lygus judesys > 9, drebantis < 6 |
| `npx tsx scripts/e2e-master.ts [url] [sėkla]` | Meistro lygis naršyklėje: be patarimų ir kraujavimo skaičiaus, sprendimas priėmimo skyriuje, komplikacijos, klausimai „kodėl“ |
| `npx tsx scripts/e2e-stab.ts` | Po vieną dūrį iš kiekvienos klasės naršyklėje (kepenys, blužnis, kiti organai, kraujagyslė, pilvo siena) |
| `npx tsx scripts/e2e-program.ts` | Programos blokai naršyklėje: „Krizės“ 5 iš 5 ir „Anatomija be užrašų“ (20 spustelėjimų 3D scenoje) |
| `npx tsx scripts/e2e-firstaid.ts` | Visos vaikų ir suaugusiųjų situacijos naršyklėje (vaikams – planšetė ir lietimas), vaikų versija be 3D |
| `npx tsx scripts/perf.ts` | Greitis trims kokybės lygiams ir 10 partijų iš eilės |

Testų pagreitinimas: `?speed=8` (naršyklėje, tik operacijos metu) ir `SPEED=8` (serveriui). Žaidžiant neįjungiama.

## Kas dar laikina arba neveikia

- FPS tikroje vaizdo plokštėje nepamatuotas (kūrimo mašinoje nėra GPU).
- Minkštų audinių deformacija (T3) ir laisvas pjovimas neįgyvendinti: pjūvis tik paruošta linija.
- Instrumentai, rankos, operacinė – paprastos formos (žr. ASSETS.md). Pilvo sienos raumuo – tik žaizdos krašte.
- Meistro lygis (T20): komplikacijų vaizdas paprastas (geltona tulžies dėmė prie kepenų žaizdos, pulsuojantis kraujo taškas ties pjautuviniu raiščiu). Žurnale vis dar matyti veiksmų rezultatai su struktūrų pavadinimais. Pringle riba traumai ir kiti skaičiai – `needs_review`.
- Rankos įvertis: taškai perskaičiuojami vienodais tarpais (drebėjimas ir jėga – kas 40 ms), per retas įrašas (> 60 ms) neįskaitomas; siūlo traukimas vertinamas vidutiniu greičiu. Lygaus ir drebančio judesio balas greitame ir lėtame kompiuteryje skiriasi ≤ 0,5, vidutinio drebėjimo – iki 1,0.
- 26 savaičių programa (T21): visi 6 blokai turi pratimus. „Anatomija be užrašų“ – 20 spustelėjimų 3D scenoje (atvertas pilvas, be pavadinimų), po 5 s kiekvienam; anatominių variantų vaizde dar nėra. „Krizės“ – 5 pacientai, galutinis sutvarkymas ar žalos kontrolė (ribos – žaidimo parametrai). Siūlės bloke vertinamas rankos įvertis, ne „50 siūlių be plyšimo“.
- T22: blužnies meistro atvejis veikia (meistro lygyje atvejis parenkamas atsitiktinai: kepenys arba blužnis; testams `&case=spleen`). Raiščiai ir trumposios kraujagyslės – paprastos formos; blužnis iškeliama į žaizdą tik atpalaidavus raiščius. Kiti meistro atvejai (kepenų vena, tulžies latakas, dvylikapirštė ir kasa, tuščioji vena, šlaunies arterija, krūtinė, epidurinė hematoma) dar nepradėti.
- Pirmosios pagalbos versijos: paveikslai – paprasti SVG; vaikų versijos garsas – naršyklės balsas (lietuviško balso kokybė priklauso nuo sistemos).
- `paleisti.bat` išbandyta tik logiškai (Windows kompiuterio nebuvo).
- Patarimų paryškinimas rodo žiedą struktūros vietoje; paslėptos struktūros (inkstas, dvylikapirštė, raištis) pažymėtos blankiu žiedu.
- Instrumentų stalas: pasiruošimo metu instrumentai dedami ant stalo; jei jo nėra, slaugytoja atneša per 15 s.
- Kalba tik lietuvių (struktūrų pavadinimai ir anglų bei lotynų).
- Medicininį turinį dar turi patvirtinti chirurgas; žingsniai su `needs_review: true` pažymėti aptarime.

## Greitis (T10)

Matuojama `npx tsx scripts/perf.ts` (serveris turi veikti). Su tikra vaizdo plokšte: `npx tsx scripts/perf.ts http://localhost:8080/ --gpu`.

Matavimas 2026-12-21 2:30 (commit 5cad3b9), 1920×1080, atvertas pilvas, automatinis raiškos mažinimas išjungtas. **Šioje mašinoje nėra vaizdo plokštės**: piešia programinis SwiftShader, todėl FPS skaičiai nerodo tikro greičio RTX 3050 ar integruotoje plokštėje. Kiti rodikliai nuo plokštės nepriklauso.

| Rodiklis | Žema | Vidutinė | Aukšta | Biudžetas |
| --- | --- | --- | --- | --- |
| FPS (SwiftShader, be GPU) | 3,0 | 1,2 | 1,2 | 60 (RTX 3050), 30 (integruota, žema) |
| Piešimo komandos kadre | 58 | 85 | 85 | iki 250 |
| Trikampiai kadre (su šešėlių praėjimu) | 98 337 | 184 114 | 184 114 | iki 1,5 mln. |
| Šešėliai | nėra | PCF 1024 | PCF minkšti 2048 | – |
| Pikselių santykis | 0,75 | 1 | iki 2 | – |
| Tekstūros | 31 (128²) | 33 (256²) | 33 (512²) | iki 700 MB |
| Pirmas įkėlimas (`dist/`) | 1,95 MB | 1,95 MB | 1,95 MB | iki 40 MB |

10 partijų iš eilės (vidutinė kokybė): 10 iš 10 baigtos (97,8–98,7 taško), klaidų konsolėje 0, JS atminties pokytis po 1-os ir 10-os partijos +2,5 % (biudžetas iki 5 %).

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
