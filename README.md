# Skalpelis (darbinis pavadinimas)

> **Įspėjimas.** Šiame žaidime yra klaidų. Medicininio turinio gydytojai dar nepatikrino. Juo nepasitikėk ir nesivadovauk gydydamas žmogų. Nelaimės atveju skambink 112.

## Trys versijos

| Versija | Nuoroda | Kas tai |
| --- | --- | --- |
| Vaikams („Pagalbininkai“, 7–12 m.) | `?mode=vaikams` | Pirmoji pagalba ir **ko nedaryti**: piešti personažai, be tikroviško kraujo, dideli mygtukai planšetei, 🔊 įgarsinimas, galima dviese. Nekelia 3D ir organų modelių. Kelias į kitas versijas – tik per suaugusiojo klausimą. |
| Suaugusiems („Pirmas šalia“) | `?mode=suaugusiems` | Ta pati „Stop“ mechanika be užuominų, bėgantis laikas, praeiviai su žalingais patarimais, 112 garsiakalbiu gyvybei pavojingais atvejais. |
| Chirurgams | `?mode=chirurgams` | 3D operacija: vienas iš 1240 dūrių – pilvo, krūtinės arba šlaunies žaizda (`?case=thigh`) – arba sprogimo skeveldros pilve (300 atvejų, `?case=blast`), arba epidurinė hematoma po kritimo (200 variantų, `?case=head`), sužalojimus lemia anatomija (kepenys, blužnis, skrandis, žarnos, inkstai, kasa, diafragma, aorta, tuščioji vena, širdis, plaučiai, didžiosios krūtinės kraujagyslės arba tik siena); dvikova, rankos pratimas (siūlė, įvertis 0–10), **meistro lygis** (`?mode=chirurgams&master=1` arba mygtukas „Meistro lygis“), 26 savaičių programa. |

### 1000 durtinių žaizdų (tik peilis)

`scripts/build-stab-points.ts` sugeneruoja 1000 dūrių: įdūrio taškas ant odos (640 – priekinė pilvo siena, 360 – krūtinė tarp 2 ir 7 šonkaulio), kryptis (į nugarą, pasvirusi iki 35°) ir įsmigimo gylis (8–18 cm). Kiekvienas dūris kertamas su tikrais organų modeliais (BodyParts3D, HuBMAP blužnis) – taip gaunama, kurie organai pažeisti ir kokiame gylyje (`src/cases/stab-points.json`). Plaučiai BodyParts3D „part-of“ rinkinyje yra tik bronchų ir kraujagyslių medis, todėl plaučio tūris – to medžio iškiliasis apvalkalas, išplėstas 22 mm (supaprastinimas). Partijos sėkla parenka dūrį, o anatomija – atvejį:

| Klasė | Dūrių | Žaidimas |
| --- | --- | --- |
| Kepenys (+ kiti peilio kanalo organai) | 102 | Pringle, peilio ištraukimas, kepenų siūlės, visos kanalo žaizdos |
| Blužnis | 24 | Blužnies šalinimas (raiščiai, trumposios kraujagyslės, vartai) |
| Kiti pilvo organai | 266 | Rasti ir susiūti visas kanalo žaizdas, išplauti esant taršai |
| Aorta / tuščioji vena | 37 | Kontrolė spaustuku prieš ištraukiant peilį ir siuvant |
| Tik pilvo siena | 168 | Stabilus pacientas: operacija be organų sužalojimų |
| Širdis / didžiosios krūtinės kraujagyslės | 87 | Krūtinkaulio perpjovimas, skėtiklis, perikardas, širdies žaizda užspaudžiama pirštu ir susiuvama, kraujagyslei – šoninis spaustukas |
| Plautis / vidinė krūties arterija | 204 | Pleuros drenas sužalotoje pusėje, dreno kiekis: iškart > 1500 ml – atverti krūtinę, kitaip stebėti |
| Tik krūtinės siena | 112 | Drenas ir stebėjimas |

Dūriai be organų sužalojimo (280 iš 1000) parenkami ne dažniau kaip 1 iš 10 partijų. **Dūris per abi ertmes** (123): kiekvienas pažeistas organas lieka žaidime. Pilvo atvejuose plaučio sužalojimas gydomas pleuros drenu; krūtinės (širdies) atvejuose pilvo organai pasiekiami mygtuku „Pratęsti pjūvį į pilvą“ ir susiuvami. Praleista diafragmos žaizda – kritinė klaida (−30; ji gali neužgyti, ilgainiui pro ją į krūtinę patenka pilvo organai – Ahmad ir kt., BMJ 2007, PMC1790778), kiti praleisti organai – mirtis po operacijos. Kurią ertmę atverti pirmiau – `needs_review`.

Krūtinės scena (`public/models/chest.glb`: širdis, plaučiai, šonkauliai, krūtinės aorta, plautinis kamienas, viršutinė tuščioji vena, vidinė krūties arterija): krūtinkaulio pjūklas (S), dvi krūtinkaulio pusės ir skėtiklis, perikardas, drenų vietos abiejose pusėse (5 tarpšonkaulis), mygtukai „Dreno kiekis“, „Atverti krūtinę“ / „Stebėti“. Viskas pasiekiama pele (`scripts/e2e-stab.ts` prieš kiekvieną veiksmą tikrina, kad pelė pataiko į taikinį).

**Širdis (T35):** forma iš BodyParts3D (`scripts/build-heart.ts`). Rinkinyje miokardo sienelės nėra, todėl paviršius statomas iš skilvelių ertmių, prieširdžių su auselėmis ir vainikinių kraujagyslių: sienelių storiai parinkti pagal tai, kiek modelyje vainikinės nutolusios nuo ertmių (mediana: kairysis skilvelis 8,5 mm, dešinysis 3 mm). Gelsvi epikardo riebalai – vainikinėje ir tarpskilvelinėse vagose aplink kamienus, juose matomos modelio vainikinės arterijos ir venos. Medžiaga matinė ir drėgna (clearcoat 0,22, šiurkštus; sheen – šviesos sklaida). Širdies žaizda – tamsi skylė peilio kanale su pulsuojančia srove, kol neužspausta pirštu; susiuvus – siūlės. Testas `tests/heart.test.ts`: riebalų ir miokardo spalvos, vainikinės atskirai, tūris < 92 % iškilojo apvalkalo (vagos). Nuotraukos `docs/screens/t35-*.png` (prieš: `t35-pries-zaizda.png`).

Peilis paliekamas žaizdoje iki operacinės ir įstatomas tiksliai įdūrio vietoje, žaizdos rodomos peilio kanale. Testas `tests/stab.test.ts` sužaidžia visus 1000 dūrių: atidus chirurgas be klaidų kiekvieną kartą gauna ≥ 95 taškus; kiekvienas pažeistas organas yra žaidime; 300 atsitiktinių krūtinės partijų meistro lygyje neišlaiko nė viena; širdis + pilvas neištyrus pilvo – neišlaikyta. Dvikovoje – kepenų dūriai (tas pats abiem žaidėjams). Kiti sužalojimo mechanizmai: nuo 6 atvejo (naudotojo sprendimas) – ir sprogimo skeveldros (žr. žemiau).

### Kritimas nuo pastolių: epidurinė hematoma (medicinos skirtuko 4 atvejis)

Galvos scena: `public/models/head.glb` (BodyParts3D: galvos oda, 6 kaukolės kaulai, didžiųjų pusrutulių žievė; `scripts/build-organs.ts … head`), galva pasukta nuo sužalotos pusės, apklotas su anga virš smilkinio. Kietasis dangalas, vidurinė smegenų dangalų arterija ir hematoma – procedūriniai (BodyParts3D jų nėra). 200 variantų pagal sėklą: pusė, pradinis hematomos tūris 35–60 ml, augimo greitis 3–6 ml/min; ~50 ml – tos pusės vyzdys išsiplečia, ~85 ml – smegenų užstrigimas, po 3 min. – mirtis (žaidimo parametrai, `needs_review`).

Eiga (Vanderbilt Global Surgical Atlas: Lateral Craniotomy ir Burrhole Craniotomy): nedelsti (be pakartotinės KT) → saugos patikra → galvos padėtis (žiedas, pasukta, galūgalis pakeltas, kaklas saugomas) → plaukai, laukas → „klaustuko“ pjūvis iki kaulo → odos ir smilkinio raumens lopas → 3–4 trepanacijos skylės (sustoti ties vidine plokštele) → skylių sujungimas (apatinės – paskutinės) ir kaulo lopas → hematomos išsiurbimas → arterijos koaguliacija → kietojo dangalo pakabinimas → kaulo lopo grąžinimas → skaičiavimas → odos uždarymas. Lemiama klaida – delsimas, kai vyzdžiai nevienodi (pakartotinė KT: +10 min., kritinė klaida); neužkrešuota arterija – hematoma susikaupia vėl (mirtis).

Testas `tests/head.test.ts`: atidus chirurgas laimi visus 200 (100, be užstrigimo); pakartotinė KT – kritinė klaida; nesigydant – užstrigimas ir mirtis; 300 atsitiktinių nelaimi; meistro lygyje atidus išlaiko. Naršyklėje `scripts/e2e-stab.ts … head` – 100, visos galvos struktūros parenkamos pele. Nuotraukos `docs/screens/galva-*.png`.

### Sprogimas: skeveldros pilve (medicinos skirtuko 6 atvejis)

`scripts/build-blast-cases.ts` sugeneruoja 300 atvejų: 3–7 skeveldros iš vienos pusės, įėjimo taškai išsibarstę pilvo priekyje, įsiskverbimas 2–11 cm (žaidimo parametras); kiekviena skeveldra kertama su organų modeliais, paliekami tik atvejai, kai pradurta žarna ar skrandis (vidutiniškai 2 pažeisti organai; storoji žarna 191, plonoji 183, skrandis 61, kepenys 52). Lauko ligoninė (palapinė), pacientas atvyksta šąlantis (34,6 °C) ir kraujuojantis, pilve žarnų turinys – žalos kontrolė indikuota nuo pradžių.

Eiga (Vanderbilt Trauma Laparotomy 2025; PMC7141982; `needs_review`): saugos patikra, kraujas, šildymas → platus laukas → vidurinis pjūvis → pilvaplėvė, išsiurbti → tamponuoti 4 kvadrantus ir dubenį → kraujo perpylimas → skėtiklis → rasti visas skeveldrų žaizdas → kraujavimas (parenchiminiai organai – servetėlės, didelė kraujagyslė – spaustukas ir siūlė) → tarša (kiekviena skylė uždaroma, be jungčių) → visos žarnos apžiūra → plovimas → žalos kontrolė → skaičiavimas (pilve paliekamos servetėlės įrašomos) → laikinas uždarymas neigiamo slėgio tvarsčiu, antra operacija vėliau. Lemiama klaida – ilgas galutinis taisymas nestabiliam pacientui: mirtinoji triada, mirtis.

Testas `tests/blast.test.ts`: atidus chirurgas laimi visus 300 (mažiausiai 98,2); galutinis taisymas – mirtis ir kritinė klaida; 300 atsitiktinių nelaimi (geriausia 41); meistro lygis (priėmimas, 3 klausimai „kodėl“) – atidus išlaiko. Naršyklėje `scripts/e2e-stab.ts … blast` – 100. Nuotraukos `docs/screens/sprogimas-*.png`.

### Šlaunies dūriai (T34)

`scripts/build-thigh-points.ts` prideda 240 šlaunies dūrių (indeksai 1000–1239), apskaičiuotų per `public/models/thigh.glb` (BodyParts3D): bendroji šlaunies arterija (virš giliosios šlaunies arterijos atsišakojimo), paviršinė šlaunies arterija, gilioji šlaunies arterija ir šlaunies vena; šlaunikaulis peilį sustabdo. Šlaunies venos rinkinyje nėra – ji modeliuojama išilgai arterijos (šlaunies trikampyje medialiai, žemiau – už jos). Iš 240: 131 su kraujagyslių sužalojimu (arterija 82, vien vena 49), 109 – tik raumuo.

Atvejis: įvykio vietoje uždėtas turniketas (40–300 min. pagal sėklą), peilis ištrauktas. Eiga (šaltiniai – JTS CPG ID46 „Vascular Injury“ 2025 ir Feliciano 2017, PMC5877918; skaičiai – žaidimo parametrai, `needs_review`): turniketo laikas → saugos patikra → abi kojos ir pilvas paruošti → pjūvis kirkšnyje ne per hematomą → proksimalinė kontrolė → žaizdos atvėrimas ir distalinė kontrolė → turniketo atlaisvinimas → krešulių šalinimas Fogarty kateteriu → laikinas šuntas (šąlančiam ar rūgštėjančiam pacientui) arba pakaitalas iš sveikos kojos didžiosios poodinės venos → vena po arterijos → pulsas ir Doplerio signalas pėdoje → fasciotomija, jei išemija ≥ 3 val. (JTS: ischeminė riba ~3 val.; Feliciano: 4–6 val.) → skaičiavimas → uždarymas. Turniketą atlaisvinus be proksimalinės kontrolės – staigus kraujavimas (~700 ml arterijai) ir kritinė klaida.

Testas `tests/thigh.test.ts`: atidus chirurgas laimi visus 240 šlaunies dūrių (visi 100 taškų, riba ≥ 90); su laikinu šuntu vietoj pakaitalo – taip pat ≥ 90; 300 atsitiktinių partijų nelaimi nė viena (geriausia 20,4); per anksti atlaisvinus turniketą netenkama ≥ 400 ml daugiau, rezultatas ≥ 10 taškų mažesnis (pvz., 100 → 78,6); praleista fasciotomija po ilgos išemijos ir neatkurta arterijos kraujotaka – kritinės klaidos. Naršyklėje (`scripts/e2e-stab.ts … thigh`) sužaidžiamos 3 šlaunies partijos (arterija, arterija + vena, tik raumuo) vien pele: visos 100 taškų, kiekviena šlaunies struktūra parenkama ten, kur rodo žymė. Nuotraukos `docs/screens/t34-*.png`.

**Šlaunies forma pagal kūno sudėjimą:** šlaunies oda plečiama ar siaurinama apie kiekvienos kojos ašį pagal KMI (±18 %), moterims – platesni klubai; aukščių tinklelis, zonos ir apkloto anga perskaičiuojami (nuotraukos `docs/screens/t37-slaunis-liesas.png`, `t37-slaunis-nutukes.png`).

**Šlaunis meistro lygyje:** priėmimo skyriuje – apžiūra (turniketas, laikas, pėdos pulsas), ultragarsas ir sprendimas; kompiuterinė tomografija vietoj operacinės – kritinė klaida ir +45 min. išemijos, stebėjimas – koja prarasta. Patarimų nėra, netikslūs judesiai baudžiami, po operacijos – 4 klausimai „kodėl“ (turniketas, abi kojos, šuntas, fasciotomija; JTS CPG ID46, Feliciano 2017). Testai: atidus chirurgas išlaiko 60 dūrių, 300 atsitiktinių neišlaiko nė viena; naršyklėje (`MASTER=1 npx tsx scripts/e2e-stab.ts … thigh`) 3 partijos išlaikytos (100).

### Pacientai ir operacinės (T25.4–T25.5)

Kiekviena partija – dūris (1000) ir pacientas pagal sėklą (`src/game/patient.ts`):
- lytis, amžius (18–85), ūgis ir masė, riebalų sluoksnis;
- 6 odos tonai;
- seni randai (vidurinė laparotomija, apendektomija, cholecistektomija, cezario pjūvis, išvarža) ir sąaugos;
- organų dydis ±15 %;
- anatominiai variantai (kairiosios kepenų skilties ilgis, papildoma blužnis, iš viršutinės pasaito arterijos išeinanti dešinioji kepenų arterija – `needs_review`, dviejų šaltinių nėra);
- kraujo grupė ir krešėjimas.

Žaidimo eigai įtaka švelni:
- masė keičia kraujo tūrį ir pradinį netekimą proporcingai (pradžios būklė ta pati);
- krešėjimas keičia kraujavimą 0,9–1,15 karto;
- riebalai ilgina pjūvį, sąaugos – pilvaplėvės atvėrimą;
- taškų ribos tam pačiam pacientui pritaikomos (laiko ir netekimo ribos), kad sunkesnis pacientas nebaustų chirurgo.

Vaizde matyti odos tonas, randai (iki pjūvio) ir širdies dydis. Lytis, kūno sudėjimas ir kitų organų dydis kol kas tik aprašyme (3D kūnas vienas). Derinių skaičius: vien lytis × amžius × odos tonas × kairioji skiltis × 1000 dūrių = 2,4 mln. Testas: 10 000 sėklų duoda ≥ 9 900 skirtingų derinių, ir kiekvieną atidus chirurgas laimi (gyvas, uždaryta, ≥ 90 taškų). Visi 1000 dūrių vis dar ≥ 95.

**T36:** randai matomi iš žaidimo kameros: platesnė, labiau iškilusi juostelė, šviesioje odoje tamsesnė rausva (hiperpigmentuotas randas), tamsioje – šviesesnė; matuojama `scripts/body-check.ts` (šviesumo skirtumas tarp rando ir odos šalia, 4 kūnai: 0,065–0,186, riba 0,05). Moters liemuo siauresnis, klubai platesni (klubų ir juosmens santykis 1,375, riba 1,15; vyro – 1,165); nutukusiai moteriai – apatinė pilvo raukšlė virš gaktos. Pilvo laukas baigiasi virš gaktos (z −0,045), lyties organų sritis visada po apklotu: `scripts/body-edges.ts` 6 kameros padėtyse tikrina ir 867 tos srities odos viršūnes – nematyti nė vienos. Nuotraukos `docs/screens/t36-*.png`.

Operacinės (`src/scene/room.ts`, parenkama pagal sėklą prieš šeiderių kompiliavimą, `?operacine=` – testams): nauja (šviesios sienos, LED lempos), sena (žalios plytelės), lauko ligoninės palapinė (brezentas, kabanti lempa, šiltesnė ir silpnesnė šviesa), rajono ligoninė (melsvos plytelės). Aplink stalą – komanda (anesteziologas, instrumentuojanti slaugytoja, asistentas), paprastos formos. Nuotraukos `docs/screens/t25-4-*.png`, `t25-5-pacientas-*.png`.

## Testai

| Komanda | Ką tikrina |
| --- | --- |
| `npm test` | 207 testai (logika ir serverio tvirtumas): ATLS klasės, partijos eiga, taškai, eilės tvarka, trukmės, instrumentai, 1000 dūrių |
| `npx tsx scripts/e2e.ts` | Visa partija naršyklėje, ekrano nuotraukos `shots/` |
| `npx tsx scripts/e2e-mouse.ts http://localhost:8080/ shots 7` | Visa partija **tik pele ir klaviatūra** (sėkla 7 – kepenų variantas, 1 – tulžies pūslės, 2 – dvylikapirštės) |
| `npx tsx scripts/pick-test.ts` | Kiekviena struktūra pasiekiama pele |
| `npm run test:duel` | Dvikova per tinklą: 150 ms vėlinimas, 2 % prarastų žinučių, atsijungimas ir grįžimas |
| `npm run test:duel-browser` | Dvikova dviejuose naršyklės languose |
| `npx tsx scripts/e2e-hand.ts` | Rankos pratimas (siūlė) naršyklėje: lygus judesys > 9, drebantis < 6 |
| `npx tsx scripts/e2e-master.ts [url] [sėkla]` | Meistro lygis naršyklėje: be patarimų ir kraujavimo skaičiaus, sprendimas priėmimo skyriuje, komplikacijos, klausimai „kodėl“ |
| `npx tsx scripts/e2e-stab.ts` | Po vieną dūrį iš kiekvienos klasės naršyklėje (kepenys, blužnis, kiti organai, kraujagyslė, pilvo siena, širdis, plautis, krūtinės siena, širdis + pilvas, pilvas + plautis), pelės pasiekiamumas, nuotraukos `shots/stab-*.png`; klasės – 3 argumentas, pvz. `heart,lung` |
| `npx tsx scripts/shot-chest.ts [url] [sėkla]` | Krūtinės vaizdo nuotraukos `shots/t24-*.png`: prieš pjūvį, perpjautas krūtinkaulis, skėtiklis, atvertas perikardas, be peilio |
| `npx tsx scripts/e2e-program.ts` | Programos blokai naršyklėje: „Krizės“ 5 iš 5 ir „Anatomija be užrašų“ (20 spustelėjimų 3D scenoje) |
| `npx tsx scripts/e2e-firstaid.ts` | Visos vaikų ir suaugusiųjų situacijos naršyklėje (vaikams – planšetė ir lietimas), vaikų versija be 3D |
| `npx tsx scripts/perf.ts` | Greitis trims kokybės lygiams ir 10 partijų iš eilės |
| `npx tsx scripts/startup.ts` | Paleidimas be strigimo (T26): laikas iki valdomo kadro, ilgiausias kadras per 60 s, šeiderių programų skaičius neauga |
| `npx tsx scripts/visual-check.ts [url]` | Vaizdo sargas (T28): fiksuota sėkla ir kamera, pilvas ir krūtinė visais kokybės lygiais. Operacinio lauko (ir dubens) ryškumas, kontrastas, sotumas, baltų pikselių dalis, piešimo komandos, trikampiai, šeiderių programos lyginami su `tests/visual-baseline.json`. Krenta, jei sotumas ar kontrastas sumažėja > 10 % arba baltų pikselių daugėja > 2 p. p. `--update` – nauja bazinė linija |
| `npx tsx scripts/t25-shots.ts [url] <žyma>` | T25 nuotraukos `docs/screens/t25-*.png` ir kadro biudžetas (piešimo komandos, trikampiai, tekstūrų atmintis) |

Testų pagreitinimas: `?speed=8` (naršyklėje, tik operacijos metu) ir `SPEED=8` (serveriui). Žaidžiant neįjungiama.

## Kas dar laikina arba neveikia

- FPS tikroje vaizdo plokštėje nepamatuotas (kūrimo mašinoje nėra GPU).
- Minkštų audinių deformacija (T3) ir laisvas pjovimas neįgyvendinti: pjūvis tik paruošta linija.
- T27: peilis (ašmenys su galąstu kraštu, antdėklas su kniedėmis, rankena), marlės ritinėliai su pleistru, susiraukšlėjusios servetėlės su audinio raštu ir rentgeno juostele, Balfour ir krūtinkaulio skėtikliai – savi procedūriniai modeliai (`src/scene/props.ts`), vienas medžiagų rinkinys (`src/scene/materials.ts`: šlifuotas plienas su įbrėžimais, marlė, rankena). Kiti instrumentai, rankos ir operacinė – vis dar paprastos formos (žr. ASSETS.md). Pilvo sienos raumuo – tik žaizdos krašte.
- Meistro lygis (T20): komplikacijų vaizdas paprastas (geltona tulžies dėmė prie kepenų žaizdos, pulsuojantis kraujo taškas ties pjautuviniu raiščiu). Žurnale vis dar matyti veiksmų rezultatai su struktūrų pavadinimais. Pringle riba traumai ir kiti skaičiai – `needs_review`.
- Rankos įvertis: taškai perskaičiuojami vienodais tarpais (drebėjimas ir jėga – kas 40 ms), per retas įrašas (> 60 ms) neįskaitomas; siūlo traukimas vertinamas vidutiniu greičiu. Lygaus ir drebančio judesio balas greitame ir lėtame kompiuteryje skiriasi ≤ 0,5, vidutinio drebėjimo – iki 1,0.
- 26 savaičių programa (T21): visi 6 blokai turi pratimus. „Anatomija be užrašų“ – 20 spustelėjimų 3D scenoje (atvertas pilvas, be pavadinimų), po 5 s kiekvienam; anatominių variantų vaizde dar nėra. „Krizės“ – 5 pacientai, galutinis sutvarkymas ar žalos kontrolė (ribos – žaidimo parametrai). Siūlės bloke vertinamas rankos įvertis, ne „50 siūlių be plyšimo“.
- T22: blužnies meistro atvejis veikia (meistro lygyje atvejis parenkamas atsitiktinai: kepenys arba blužnis; testams `&case=spleen`). Raiščiai ir trumposios kraujagyslės – paprastos formos; blužnis iškeliama į žaizdą tik atpalaidavus raiščius. Kiti meistro atvejai (kepenų vena, tulžies latakas, dvylikapirštė ir kasa, tuščioji vena, šlaunies arterija, epidurinė hematoma) dar nepradėti; krūtinė – T23.
- T23–T24 krūtinė: širdis neplaka (animacijos nėra), perikardas – paprasta forma, plaučiai – iškilieji apvalkalai. Pjūvis ir krūtinkaulis – nuo jungo duobės iki krūtinkaulio ataugos (pagal šonkaulių modelį), krūtinkaulio skėtiklis – paprastos formos. Apklotas guli ant odos (atlaso odoje nėra pečių, todėl galvos pusėje – antras apklotas). 1366×768 ekrane monitorius be EKG kreivės, dviem eilėmis.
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

### Grafika (T25) – kadro biudžetas ir kas naršyklėje neįmanoma

Kokybės lygiai:
- žema – be vaizdo apdorojimo, be šešėlių;
- vidutinė – HDR taikinys, savas gylio AO pusine raiška, SMAA, PCF šešėliai;
- aukšta – AO pilna raiška, švelnus švytėjimas tik ant ryškiausių atspindžių, minkšti šešėliai 2048.

Visur yra šviesos sklaida po audiniu, drėgnumas, krešantis kraujas, kvėpavimas ir širdies plakimas. Matuojama `npx tsx scripts/t25-shots.ts` (SwiftShader, 1366×768; ribos `src/perf/budget-limits.json`, nuotraukos `docs/screens/t25-6-*.png`):

| Vaizdas, kokybė | Piešimo komandos | Trikampiai | Tekstūros (MB) | Atvaizdavimo taikiniai (MB) | FPS (SwiftShader, be GPU) |
| --- | --- | --- | --- | --- | --- |
| pilvas, žema | 83–99 | 117–126 tūkst. | 3,7 | 0 | 6,4 |
| pilvas, aukšta | 153–159 | 211–218 tūkst. | 41 | 67 | 1,9 |
| krūtinė, žema | 35–39 | 60–64 tūkst. | 3,7 | 0 | 4,6 |
| krūtinė, aukšta | 89–95 | 119–133 tūkst. | 41 | 67 | 1,5 |

Skaičiai svyruoja priklausomai nuo partijos akimirkos (servetėlės, spaustukas, rankos). Tikras FPS vaizdo plokštėje (tikslas: aukšta 60 vidutinėje plokštėje, vidutinė 60 integruotoje, žema 30 senoje) **nepamatuotas**, nes šioje mašinoje plokštės nėra.

**Ko naršyklėje (WebGL2, three.js) iki GTA lygio padaryti neįmanoma arba nepadaryta:**
- spindulių sekimo (ray tracing) apšvietimas, atspindžiai ir šešėliai – WebGL2 neturi aparatinio spindulių sekimo;
- tikra po audiniu sklindanti šviesa (ekrano erdvės SSS keliais praėjimais) – naudojamas pigus „wrap lighting“;
- nuskenuoti didelės raiškos modeliai ir 4K tekstūros – atsisiuntimo dydis ir atmintis (dabar visi modeliai ~2,2 MB ir HDR aplinka 1,3 MB);
- tikras audinių pjovimas ir minkštųjų kūnų fizika kino kokybe – tik paruošta pjūvio linija ir paprastas kepenų įlinkis;
- judesio fiksavimu animuota komanda, plaukai, audinių (chalatų) simuliacija – komanda yra nejudantys siluetai;
- DLSS ar FSR raiškos didinimas – naršyklėje nėra; yra tik automatinis raiškos mažinimas;
- tikri instrumentų modeliai iš CC0 ar CC BY šaltinių nerasti (Poly Haven neturi chirurginių instrumentų) – visi instrumentai savi procedūriniai.

### Paleidimas be strigimo (T26)

Anksčiau šeideriai buvo kompiliuojami tada, kai daiktas pirmą kartą pasirodydavo (pjūvis, kraujas, instrumentas, krūtinės ar blužnies modelis). Tai strigdavo žaidimo metu. Dabar visi modeliai įkeliami iš karto, o visų medžiagų šeideriai sukompiliuojami už įkėlimo lango su eigos juosta (`renderer.compileAsync`, `KHR_parallel_shader_compile`, kai yra). Kompiliuojama prieš tą patį taikinį, į kurį piešiama (vaizdo apdorojimo HDR taikinį). Po to nupiešiamas vienas kadras su viskuo matomu (šešėlių gylio ir apdorojimo šeideriai). Iš stiklo medžiagų pašalintas `transmission`: jis papildomai perpiešdavo sceną ir žemoje kokybėje pridėdavo 12 programų žaidimo metu. Šeiderių programų skaičius rodomas ekrano statistikoje.

Matuojama `npx tsx scripts/startup.ts` (ribos `src/perf/startup-limits.json`): 640×360, SwiftShader (be vaizdo plokštės), 60 s tikro žaidimo po įkėlimo lango (pjūvis, kraujavimas, visi instrumentai), kepenų (pilvas) ir širdies (krūtinė) atvejai.

| Kokybė, atvejis | Ilgiausias kadras prieš | Ilgiausias kadras po | Kadro mediana po | Šeiderių programos po įkėlimo → po 60 s | Iki valdomo kadro po |
| --- | --- | --- | --- | --- | --- |
| žema, pilvas | 633 ms | 117 ms | 67 ms | 24 → 24 | 17,9 s |
| žema, krūtinė | 333 ms | 100 ms | 50 ms | 24 → 24 | 18,5 s |
| vidutinė, pilvas | 767 ms | 267 ms | 183 ms | 32 → 32 | 22,2 s |
| vidutinė, krūtinė | 483 ms | 350 ms | 167 ms | 32 → 32 | 20,2 s |
| aukšta, pilvas | **19 983 ms** | 400 ms | 233 ms | 40 → 40 | 20,8 s |
| aukšta, krūtinė | 433 ms | 350 ms | 200 ms | 40 → 40 | 20,6 s |

SwiftShader kompiliuoja ir piešia procesoriumi, todėl įkėlimo langas čia trunka apie 20 s. Prieš tai valdomas kadras buvo po 1,5–3 s, bet strigimas ateidavo žaidimo metu. Tikroje vaizdo plokštėje kompiliavimas trunka kelis kartus trumpiau. Tikslas „po įkėlimo lango nė vieno kadro > 100 ms“ tikroje plokštėje **nepamatuotas** (čia nėra plokštės). SwiftShader teste riba yra ilgiausias kadras ≤ 250 / 600 / 700 ms ir ne daugiau 3 × medianos, o šeiderių programų neturi padaugėti. Visur po pakeitimo ilgiausias kadras ≤ 2,1 × medianos.

### Vaizdo sargas (T28)

Bazinė linija sukurta po T27 (`tests/visual-baseline.json`). Dviejų paleidimų skirtumas: sotumas ir kontrastas ≤ 0,2 %, baltų pikselių ≤ 0,02 p. p., ribos 10 % ir 2 p. p. Patikra su dirbtinai sugadintu vaizdu (`EXTRA='env=4'`, stiprus aplinkos atspindys) krenta abiejuose vaizduose: baltų pikselių pilve 0,4 → 5,5 %, krūtinėje 0,3 → 16,3 %, sotumas −40 %. Dubens migla (T27) pagal tą patį matą: baltų pikselių dubens srityje aukštoje kokybėje 2,78 → 0,06 %, žemoje 3,03 → 0,04 %.

### Įkėlimo langas (T29)

Kol kompiliuojami šeideriai, įkėlimo lange rodomas pirmos partijos atvejis: peilio vieta ir gyvybiniai rodikliai iš tos pačios partijos, kurią paleis mygtukas. Taip pat rodomas valdymo patarimas ir mygtukai „Pradėti“ bei „Kiti režimai ir nustatymai“. Abu mygtukai tampa aktyvūs tik baigus kompiliuoti. Juostos plotis visada lygus rodomam procentui (be animacijos). `scripts/startup.ts` tikrina, kad juosta nuo procento skiriasi ne daugiau kaip 2 % ir kad įkėlimo lange rodytas atvejis yra žaidžiama partija.

Antras įkėlimas toje pačioje naršyklėje (`RELOAD=1 npx tsx scripts/startup.ts`), SwiftShader: žema kokybė – pilvas 24,3 → 26,5 s, krūtinė 22,1 → 25,0 s; aukšta – pilvas 22,9 → 24,1 s, krūtinė 22,1 → 23,4 s. SwiftShader po perkrovimo šeiderius kompiliuoja iš naujo, todėl antras kartas nėra greitesnis. Tikros vaizdo plokštės tvarkyklės paprastai saugo sukompiliuotus šeiderius talpykloje. Tai čia **nepamatuota** (nėra plokštės).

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
