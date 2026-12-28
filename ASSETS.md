# Išoriniai ir laikini failai

Kiekvienas išorinis failas įrašomas čia: šaltinis, licencija, pakeitimai. Laikini (pačių sukurti paprasti) modeliai taip pat įrašomi, kad būtų aišku, ką reikia pakeisti.

## Išoriniai failai

| Failas | Šaltinis | Licencija | Pakeitimai |
| --- | --- | --- | --- |
| `public/models/abdomen.glb` | [BodyParts3D 4.0, part-of rinkinys](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/) (`partof_BP3D_4.0_obj_99.zip`, atsisiųsta 2026-12-21) | CC BY 4.0 ([licencijos puslapio kopija](licenses/BodyParts3D-license.html)) | Paimti 13 grupių (žr. lentelę žemiau); viršūnės sujungtos; tinklelis supaprastintas meshoptimizer iki 53 570 trikampių; mm → m; koordinatės pasuktos gulinčiam pacientui. Skriptas: `scripts/build-organs.ts` |
| `public/models/thigh.glb` | [BodyParts3D 4.0, part-of rinkinys](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/) (tas pats archyvas) | CC BY 4.0 ([licencijos puslapio kopija](licenses/BodyParts3D-license.html)) | Šlaunų oda (FJ2810, z 430–860 mm, \|x\| < 190 mm), šlaunikauliai (FMA24474, FMA24475), šlaunies arterijos (FMA70249, FMA70250), T34: giliosios šlaunies arterijos (FMA20796, FMA20797); supaprastinta iki 15 599 trikampių. Skriptas: `scripts/build-organs.ts … thigh` |
| `public/models/head.glb` (4 atvejis) | BodyParts3D 4.0 (tas pats archyvas): galvos oda (FJ2810, z > 1470 mm arba z > 1430 mm ir \|x\| < 70 mm), kaktikaulis FJ3200, pakaušio kaulas FJ3309, smilkinkauliai FJ3386 ir FJ3281, momenkauliai FJ3380 ir FJ3274, pusrutulių žievė FJ1744–FJ1834 | CC BY 4.0 | Supaprastinta iki 30 500 trikampių; mm → m. Skriptas: `scripts/build-organs.ts … head` |
| `public/models/chest.glb` – mazgai `heart`, `coronaries`, `cardiacVeins` (T35) | BodyParts3D 4.0 (tas pats archyvas): skilvelių ertmės (FJ2422, FJ2423), prieširdžių ertmės ir sienelės su auselėmis (FJ2424, FJ2425, FJ2438, FJ2439), vainikinės arterijos ir širdies venos (FJ2631–FJ2737) | CC BY 4.0 | Miokardo sienelės rinkinyje nėra: paviršius – atstumų laukas (KS ertmė + 9,5 mm, DS + 4,5 mm, prieširdžiai + 2,5 mm, vainikinių kamienai + 2,2 mm riebalų mova, šakos + 1 mm), ertmės užpildytos, „surface nets“, supaprastinta iki 7000 trikampių; riebalai – viršūnių spalvos prie kamienų. Skriptas: `scripts/build-heart.ts` |

| `public/env/hospital_room_1k.hdr` | [Poly Haven: Hospital Room](https://polyhaven.com/a/hospital_room) (autorius Oliksiy Yakovlyev), 1k HDR, atsisiųsta 2026-12-28 | CC0 (Poly Haven: visi ištekliai CC0) | Nepakeistas. Naudojamas tik aplinkos atspindžiams ir švelniam užpildymui (vidutinė ir aukšta kokybė), žemoje – paprasta kambario aplinka |

| `public/models/spleen.glb` | [HuBMAP CCF 3D Reference Organ: Spleen, Male v1.2](https://doi.org/10.48539/HBM662.GMWC.569) (Kristen Browne; Heidi Schlehlein, 2022), originalas `assets-src/VH_M_Spleen.glb` | CC BY 4.0 (HuBMAP 3D Reference Object Library: „All CCF 3D reference objects are released under CC BY 4.0“) | Koordinatės perskaičiuotos į žaidimo sceną (kairysis viršutinis kvadrantas), sumažinta 0,85 karto, 5 paviršiai sujungti į „blužnį“ ir „vartus“. Skriptas: `scripts/build-spleen.ts` |

Privalomas įrašas: **„BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International“**. Jis rodomas žaidimo pradžios ekrane ir įrašytas GLB faile (`asset.copyright`).

Senesniuose BodyParts3D OBJ failų komentaruose gali būti nurodyta kita licencija (CC BY-SA 2.1 Japan). Dabartinis licencijos puslapis (kopija `licenses/`) nurodo CC BY 4.0. Jei žaidimas bus parduodamas, licencijas prieš tai turi peržiūrėti teisininkas.

| Grupė žaidime | BodyParts3D failai (FJ) | FMA sąvoka |
| --- | --- | --- |
| liver | 2816, 2818–2824 | FMA7197 liver (be vartų venos ir arterijos šakų) |
| gallbladder | 2817 | FMA7202 |
| stomach | 2564 | FMA7148 |
| duodenum | 2573 | FMA7206 |
| kidney | 3147 | FMA7204 right kidney |
| bowel | 2574–2615 (be 2599) | FMA7200 small intestine |
| colon | 2566–2572, 2599 | FMA7201 large intestine |
| diaphragm | 3131 | FMA13295 |
| aorta | 1932 | FMA3789 abdominal aorta |
| ivc | 3441, 3659 | FMA10951 |
| portal | 1853, 3111–3113 | FMA50735 hepatic portal vein |
| hepaticArtery | 3114–3117 | FMA14771 common hepatic artery |
| pancreas | 1895, 1896, 2629, 2630 | FMA7198 |
| skin | 2810 (tik liemuo: z 700–1470 mm, |x| < 185 mm) | FMA7163 skin |

## Laikini (savo) modeliai ir tekstūros

| Kas | Kur | Ką reikia padaryti |
| --- | --- | --- |
| Žaizdos kraštai (oda, poodis, fascija, pilvaplėvė), pilvaplėvės ir fascijos elipsės | `src/scene/wound.ts` | Procedūrinė geometrija; pilvo sienos raumenų (tiesiojo raumens) dar nėra. Kapsulė lieka tik kaip atsarginis kūnas, jei modelis neįsikelia |
| Peilis, rankos, skėtiklis, spaustukas, servetėlės, siūlai, segiklio kabės, balionas, tvarstis | `src/scene/OperatingScene.ts` | Modeliuoti Blender skriptais pagal bendras formas, be logotipų |
| Operacinė: stalas, lempos, anestezijos aparatas, monitorius, stovai | `src/scene/room.ts` | Modeliuoti Blender skriptais |
| Šlaunies vena (vamzdelis išilgai arterijos – BodyParts3D rinkinyje jos nėra), turniketas, laikinas šuntas, venos pakaitalas, žaizdos guoliai (T34) | `src/scene/OperatingScene.ts`, `scripts/build-thigh-points.ts` | Venos vieta pagal vadovėlinį išdėstymą (šlaunies trikampyje medialiai nuo arterijos, žemiau – už jos); pakeisti tikru modeliu, jei bus rastas CC BY ar CC0 |
| Kietasis smegenų dangalas, vidurinė smegenų dangalų arterija, epidurinė hematoma, galvos apklotas, trepanacijos skylės ir plokštelės (4 atvejis) | `src/scene/OperatingScene.ts` | BodyParts3D „part-of“ rinkinyje jų nėra: dangalas – sferos kepurėlė virš smegenų, arterija – vamzdelis per dangalą, hematoma – lęšis; pakeisti tikrais modeliais, jei bus rasti CC BY ar CC0 |
| Pjautuvinis raištis, kepenų ir dvylikapirštės raištis (spaudimo zona) | `src/scene/OperatingScene.ts` | Paprastos formos; tikras raištis BodyParts3D nerastas part-of rinkinyje |
| Audinių tekstūros (spalva, normalės) | `src/scene/textures.ts` | Procedūrinės (triukšmas), sukuriamos paleidžiant; pakeisti tikromis KTX2 tekstūromis |
| Blužnis | – | BodyParts3D part-of rinkinyje FMA7196 neturi failų; kol kas nerodoma |
| Aplinkos žemėlapis | three.js `RoomEnvironment` (MIT) | Galima palikti |
