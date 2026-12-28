/** Instrumentai ir taikiniai (anatominės struktūros). Pavadinimai LT, EN ir lotyniškai. */

export type ToolId =
  | 'hands' | 'scalpel' | 'scissors' | 'forceps' | 'kelly' | 'vascular' | 'cautery'
  | 'suction' | 'sponges' | 'retractor' | 'needle' | 'stapler' | 'balloon'
  // Krūtinė: krūtinkaulio pjūklas ir pleuros drenas
  | 'saw' | 'tube'
  // Šlaunis (T34): laikinas kraujagyslės šuntas
  | 'shunt'
  // 4 atvejis (epidurinė hematoma): rankinis grąžtas, kraniotomas, periostinis keltuvas
  | 'drill' | 'craniotome' | 'elevator';

export type TargetId =
  | 'skin' | 'knife' | 'peritoneum' | 'abdomen' | 'quad_RUQ' | 'quad_LUQ' | 'quad_RLQ' | 'quad_LLQ' | 'pelvis'
  | 'liver' | 'falciform' | 'hepatoduodenal' | 'gallbladder' | 'stomach' | 'duodenum' | 'bowel'
  | 'diaphragm' | 'kidney' | 'fascia' | 'pancreas' | 'aorta' | 'ivc' | 'kidneyL' | 'bileduct'
  // Blužnies atvejis (T22)
  | 'spleen' | 'splenichilum' | 'splenorenal' | 'splenocolic' | 'splenophrenic' | 'shortgastric'
  // Krūtinė (durtinė krūtinės žaizda)
  | 'chest' | 'sternum' | 'pericardium' | 'heart' | 'lungR' | 'lungL' | 'aortaT' | 'pulmTrunk' | 'svc' | 'ita' | 'drainR' | 'drainL'
  // Šlaunis (T34)
  | 'thighskin' | 'thighwound' | 'tourniquet' | 'femProx' | 'femDist' | 'femart' | 'femvein' | 'saphenous' | 'foot' | 'calf'
  // 4 atvejis
  | 'scalp' | 'scalpflap' | 'skull' | 'boneflap' | 'hematoma' | 'mma' | 'dura';

export interface ToolInfo {
  id: ToolId;
  key: string;
  lt: string;
  en: string;
  purpose: string;
  /** Kam skirtas: kur naudojimas nelaikomas klaida. */
  allowed: TargetId[];
  /** Pasekmė naudojant netinkamai. */
  misuse: string;
  /** Kaip laikomas (griebimo taškas). */
  grip: string;
  /** Ar asistentas gali jį laikyti ir ką tada daro. */
  assist?: string;
}

export const TOOLS: ToolInfo[] = [
  { id: 'hands', key: 'Q', lt: 'Rankos', en: 'Hands', purpose: 'Kepenų suspaudimas, peilio ištraukimas', allowed: ['liver', 'knife', 'abdomen', 'spleen', 'heart', 'lungR', 'lungL', 'chest', 'tourniquet', 'foot', 'thighwound'], misuse: 'Per stiprus spaudimas plėšia kapsulę; peilio traukimas prieš atveriant pilvą: staigus kraujavimas (−15)', grip: 'Delnai abipus kepenų', assist: 'Asistentas spaudžia kepenis, kol jūs siuvate' },
  { id: 'scalpel', key: '1', lt: 'Skalpelis nr. 10', en: 'Scalpel #10', purpose: 'Odos pjūvis', allowed: ['skin', 'thighskin', 'thighwound', 'saphenous', 'calf', 'scalp'], misuse: 'Ant organų ar pilvaplėvės: pažeidžiama žarna ar organas (nuo −3 iki −10)', grip: 'Kaip pieštukas, smilius ant nugarėlės' },
  { id: 'scissors', key: '2', lt: 'Žirklės Metzenbaum', en: 'Metzenbaum scissors', purpose: 'Pilvaplėvės atvėrimas, raiščio perkirpimas', allowed: ['peritoneum', 'falciform', 'splenorenal', 'splenocolic', 'splenophrenic', 'pericardium'], misuse: 'Ant organų: sužalojimas; nesuspaustas raištis kraujuoja (−3)', grip: 'Nykštys ir bevardis piršte žieduose' },
  { id: 'forceps', key: '3', lt: 'Pincetas DeBakey', en: 'DeBakey forceps', purpose: 'Audinių laikymas, organų apžiūra, servetėlių išėmimas', allowed: ['bileduct', 'kidneyL', 'pancreas', 'aorta', 'ivc', 'hepatoduodenal', 'falciform', 'gallbladder', 'stomach', 'duodenum', 'bowel', 'diaphragm', 'kidney', 'quad_RUQ', 'quad_LUQ', 'quad_RLQ', 'quad_LLQ', 'pelvis', 'liver', 'skin', 'peritoneum', 'fascia', 'spleen', 'splenichilum', 'splenorenal', 'splenocolic', 'splenophrenic', 'shortgastric', 'heart', 'lungR', 'lungL', 'pericardium', 'sternum', 'aortaT', 'pulmTrunk', 'svc', 'ita', 'femart', 'femvein', 'thighwound', 'dura', 'hematoma'], misuse: 'Saugus; nereikalingi judesiai mažina technikos taškus', grip: 'Kaip pieštukas' },
  { id: 'kelly', key: '4', lt: 'Kelly spaustukas', en: 'Kelly clamp', purpose: 'Raiščių ir smulkių kraujagyslių suspaudimas', allowed: ['falciform', 'shortgastric', 'splenocolic', 'splenophrenic'], misuse: 'Ant organų: audinio sutraiškymas (nuo −3 iki −10)', grip: 'Žieduose, užsifiksuoja krumpliais' },
  { id: 'vascular', key: '5', lt: 'Kraujagyslinis spaustukas', en: 'Vascular clamp', purpose: 'Pringle manevras: kepenų ir dvylikapirštės raiščio užspaudimas', allowed: ['hepatoduodenal', 'splenichilum', 'aortaT', 'pulmTrunk', 'svc', 'femProx', 'femDist'], misuse: 'Ne ant kraujagyslių raiščio: netinkamas instrumentas (−1)', grip: 'Žieduose, švelnūs dantukai' },
  { id: 'cautery', key: '6', lt: 'Koaguliatorius', en: 'Electrocautery', purpose: 'Paviršinio kraujavimo stabdymas', allowed: ['liver', 'skin', 'fascia', 'peritoneum', 'quad_LUQ', 'sternum', 'chest', 'thighwound', 'scalp', 'scalpflap', 'mma', 'dura'], misuse: 'Ant žarnos ar organų: terminis nudegimas (nuo −3 iki −10)', grip: 'Kaip pieštukas, mygtukas po smiliumi' },
  { id: 'suction', key: '7', lt: 'Siurbtukas', en: 'Suction', purpose: 'Kraujo išsiurbimas, matomumas', allowed: ['abdomen', 'liver', 'pelvis', 'quad_RUQ', 'quad_LUQ', 'quad_RLQ', 'quad_LLQ', 'spleen', 'chest', 'thighwound', 'hematoma', 'dura'], misuse: 'Saugus; per ilgas siurbimas tuščioje vietoje – nereikalingi judesiai', grip: 'Kaip pieštukas', assist: 'Asistentas nuolat siurbia, laukas lieka švarus' },
  { id: 'sponges', key: '8', lt: 'Pilvo servetėlės', en: 'Laparotomy sponges', purpose: 'Tamponavimas', allowed: ['quad_RUQ', 'quad_LUQ', 'quad_RLQ', 'quad_LLQ', 'pelvis', 'liver', 'spleen', 'chest'], misuse: 'Neskaičiuotos servetėlės gali likti pilve (−15)', grip: 'Rankomis' },
  { id: 'retractor', key: '9', lt: 'Balfour skėtiklis', en: 'Balfour retractor', purpose: 'Žaizdos išskėtimas', allowed: ['abdomen', 'chest', 'sternum'], misuse: 'Įstatytas neperkirpus raiščio: plyšta kepenų kapsulė (−5)', grip: 'Rėmas ant žaizdos kraštų' },
  { id: 'needle', key: '0', lt: 'Adatkotis su siūlu', en: 'Needle holder', purpose: 'Siuvimas ir perrišimas', allowed: ['liver', 'falciform', 'fascia', 'gallbladder', 'duodenum', 'shortgastric', 'splenichilum', 'heart', 'lungR', 'lungL', 'sternum', 'ita', 'aortaT', 'pulmTrunk', 'svc', 'femart', 'femvein', 'dura', 'boneflap', 'scalp'], misuse: 'Siuvant aklai kraujo pilname lauke: pažeidžiami latakai (−5)', grip: 'Žieduose, adata suimta trečdalyje nuo galo' },
  { id: 'stapler', key: 'E', lt: 'Odos segiklis', en: 'Skin stapler', purpose: 'Odos uždarymas', allowed: ['skin', 'lungR', 'lungL', 'thighskin', 'scalp'], misuse: 'Ne ant odos: netinkamas instrumentas; prieš fascijos susiuvimą neleidžiama', grip: 'Visa ranka, gaidukas smiliumi' },
  { id: 'balloon', key: 'R', lt: 'Balioninis kateteris', en: 'Balloon catheter', purpose: 'Kraujavimo stabdymas žaizdos kanale', allowed: ['liver', 'femart'], misuse: 'Ne žaizdos kanale: netinkamas instrumentas (−1)', grip: 'Kateteris pirštais, pūtimas švirkštu' },
  { id: 'saw', key: 'S', lt: 'Krūtinkaulio pjūklas', en: 'Sternal saw', purpose: 'Krūtinkaulio perpjovimas išilgai (krūtinės atvėrimas)', allowed: ['sternum'], misuse: 'Ne ant krūtinkaulio: sunkus audinių sužalojimas (nuo −5 iki −10)', grip: 'Abiem rankomis, pjūklas kreipiamas vidurio linija' },
  { id: 'shunt', key: 'U', lt: 'Laikinas kraujagyslės šuntas', en: 'Temporary vascular shunt', purpose: 'Kraujotakos atkūrimas į koją, kol galutinė rekonstrukcija atidedama', allowed: ['femart'], misuse: 'Ne arterijoje: netinkamas instrumentas (−1)', grip: 'Plastikinis vamzdelis, galai įkišami į arterijos galus ir pritvirtinami raiščiais' },
  { id: 'drill', key: 'G', lt: 'Rankinis kaukolės grąžtas (Hudson)', en: 'Hudson brace and perforator', purpose: 'Trepanacijos skylės kaukolėje', allowed: ['skull'], misuse: 'Ne ant kaukolės: sunkus audinių sužalojimas (nuo −5 iki −10)', grip: 'Abiem rankomis, statmenai kaului; sustoti pasiekus vidinę kaulo plokštelę' },
  { id: 'craniotome', key: 'K', lt: 'Kraniotomas (gręžtuvas su pėdele)', en: 'Craniotome', purpose: 'Trepanacijos skylių sujungimas ir kaulo lopo pakėlimas', allowed: ['boneflap'], misuse: 'Ne ant kaukolės: sunkus audinių sužalojimas (nuo −5 iki −10)', grip: 'Visa ranka, pėdelė po kaulu, nuolat drėkinant' },
  { id: 'elevator', key: 'L', lt: 'Periostinis keltuvas', en: 'Periosteal elevator', purpose: 'Odos ir smilkinio raumens lopo pakėlimas, kietojo dangalo atskyrimas nuo kaulo', allowed: ['scalpflap', 'dura'], misuse: 'Saugus; nereikalingi judesiai mažina technikos taškus', grip: 'Kaip pieštukas, aštriu kraštu prie kaulo' },
  { id: 'tube', key: 'T', lt: 'Pleuros drenas', en: 'Chest tube', purpose: 'Kraujo ir oro išleidimas iš pleuros ertmės', allowed: ['drainR', 'drainL'], misuse: 'Ne pleuros dreno vietoje: netinkamas instrumentas (−1); ne toje pusėje – kraujas lieka krūtinėje', grip: 'Vamzdelis suimtas spaustuku, kišamas pirštu paruoštu kanalu' },
];

export const TOOL_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.id, t])) as Record<ToolId, ToolInfo>;

export interface TargetInfo {
  id: TargetId;
  lt: string;
  en: string;
  la: string;
  /** Ar struktūra matoma tik atvėrus pilvaplėvę. */
  inside: boolean;
  /** Sužalojimo bauda, jei netinkamas instrumentas ją pažeidžia (nuo 3 iki 10 pagal svarbą). */
  damage: number;
}

export const TARGETS: TargetInfo[] = [
  { id: 'skin', lt: 'Oda (vidurio linija)', en: 'Skin (midline)', la: 'Cutis, linea mediana', inside: false, damage: 0 },
  { id: 'knife', lt: 'Peilis', en: 'Knife', la: '–', inside: false, damage: 0 },
  { id: 'peritoneum', lt: 'Pilvaplėvė', en: 'Peritoneum', la: 'Peritoneum', inside: false, damage: 0 },
  { id: 'fascia', lt: 'Baltoji linija (fascija)', en: 'Linea alba (fascia)', la: 'Linea alba', inside: false, damage: 0 },
  { id: 'abdomen', lt: 'Pilvo ertmė', en: 'Abdominal cavity', la: 'Cavitas abdominis', inside: true, damage: 0 },
  { id: 'quad_RUQ', lt: 'Dešinysis viršutinis kvadrantas', en: 'Right upper quadrant', la: 'Regio hypochondriaca dextra', inside: true, damage: 0 },
  { id: 'quad_LUQ', lt: 'Kairysis viršutinis kvadrantas', en: 'Left upper quadrant', la: 'Regio hypochondriaca sinistra', inside: true, damage: 0 },
  { id: 'quad_RLQ', lt: 'Dešinysis apatinis kvadrantas', en: 'Right lower quadrant', la: 'Regio inguinalis dextra', inside: true, damage: 0 },
  { id: 'quad_LLQ', lt: 'Kairysis apatinis kvadrantas', en: 'Left lower quadrant', la: 'Regio inguinalis sinistra', inside: true, damage: 0 },
  { id: 'pelvis', lt: 'Dubuo', en: 'Pelvis', la: 'Pelvis', inside: true, damage: 0 },
  { id: 'liver', lt: 'Kepenys', en: 'Liver', la: 'Hepar', inside: true, damage: 5 },
  { id: 'falciform', lt: 'Pjautuvinis raištis', en: 'Falciform ligament', la: 'Ligamentum falciforme', inside: true, damage: 3 },
  { id: 'hepatoduodenal', lt: 'Kepenų ir dvylikapirštės raištis', en: 'Hepatoduodenal ligament', la: 'Ligamentum hepatoduodenale', inside: true, damage: 10 },
  { id: 'gallbladder', lt: 'Tulžies pūslė', en: 'Gallbladder', la: 'Vesica biliaris', inside: true, damage: 5 },
  { id: 'stomach', lt: 'Skrandis', en: 'Stomach', la: 'Gaster', inside: true, damage: 5 },
  { id: 'duodenum', lt: 'Dvylikapirštė žarna', en: 'Duodenum', la: 'Duodenum', inside: true, damage: 7 },
  { id: 'bowel', lt: 'Plonoji ir storoji žarna', en: 'Small and large bowel', la: 'Intestinum tenue et crassum', inside: true, damage: 5 },
  { id: 'diaphragm', lt: 'Diafragma', en: 'Diaphragm', la: 'Diaphragma', inside: true, damage: 5 },
  { id: 'kidney', lt: 'Dešinysis inkstas', en: 'Right kidney', la: 'Ren dexter', inside: true, damage: 7 },
  { id: 'pancreas', lt: 'Kasa', en: 'Pancreas', la: 'Pancreas', inside: true, damage: 8 },
  { id: 'aorta', lt: 'Pilvinė aorta', en: 'Abdominal aorta', la: 'Aorta abdominalis', inside: true, damage: 10 },
  { id: 'ivc', lt: 'Apatinė tuščioji vena', en: 'Inferior vena cava', la: 'Vena cava inferior', inside: true, damage: 10 },
  { id: 'kidneyL', lt: 'Kairysis inkstas', en: 'Left kidney', la: 'Ren sinister', inside: true, damage: 7 },
  { id: 'bileduct', lt: 'Tulžies latakai', en: 'Bile ducts', la: 'Ductus hepaticus communis et ductus cysticus', inside: true, damage: 8 },
  { id: 'spleen', lt: 'Blužnis', en: 'Spleen', la: 'Splen (lien)', inside: true, damage: 6 },
  { id: 'splenichilum', lt: 'Blužnies vartai', en: 'Splenic hilum', la: 'Hilum splenicum', inside: true, damage: 10 },
  { id: 'splenorenal', lt: 'Blužnies ir inksto raištis', en: 'Splenorenal ligament', la: 'Ligamentum splenorenale', inside: true, damage: 3 },
  { id: 'splenocolic', lt: 'Blužnies ir gaubtinės žarnos raištis', en: 'Splenocolic ligament', la: 'Ligamentum splenocolicum', inside: true, damage: 3 },
  { id: 'splenophrenic', lt: 'Blužnies ir diafragmos raištis', en: 'Phrenicosplenic ligament', la: 'Ligamentum phrenicosplenicum', inside: true, damage: 3 },
  { id: 'shortgastric', lt: 'Trumposios skrandžio kraujagyslės', en: 'Short gastric vessels', la: 'Vasa gastrica brevia', inside: true, damage: 5 },
  { id: 'chest', lt: 'Krūtinės ertmė', en: 'Thoracic cavity', la: 'Cavitas thoracis', inside: true, damage: 0 },
  { id: 'sternum', lt: 'Krūtinkaulis', en: 'Sternum', la: 'Sternum', inside: false, damage: 3 },
  { id: 'pericardium', lt: 'Širdiplėvė', en: 'Pericardium', la: 'Pericardium', inside: true, damage: 3 },
  { id: 'heart', lt: 'Širdis', en: 'Heart', la: 'Cor', inside: true, damage: 10 },
  { id: 'lungR', lt: 'Dešinysis plautis', en: 'Right lung', la: 'Pulmo dexter', inside: true, damage: 6 },
  { id: 'lungL', lt: 'Kairysis plautis', en: 'Left lung', la: 'Pulmo sinister', inside: true, damage: 6 },
  { id: 'aortaT', lt: 'Krūtininė aorta', en: 'Thoracic aorta', la: 'Aorta thoracica', inside: true, damage: 10 },
  { id: 'pulmTrunk', lt: 'Plautinis kamienas', en: 'Pulmonary trunk', la: 'Truncus pulmonalis', inside: true, damage: 10 },
  { id: 'svc', lt: 'Viršutinė tuščioji vena', en: 'Superior vena cava', la: 'Vena cava superior', inside: true, damage: 10 },
  { id: 'ita', lt: 'Vidinė krūtinės arterija', en: 'Internal thoracic artery', la: 'Arteria thoracica interna', inside: true, damage: 5 },
  { id: 'drainR', lt: 'Dešinė pleuros dreno vieta (5 tarpšonkaulis)', en: 'Right chest drain site', la: 'Spatium intercostale V dextrum', inside: false, damage: 0 },
  { id: 'drainL', lt: 'Kairė pleuros dreno vieta (5 tarpšonkaulis)', en: 'Left chest drain site', la: 'Spatium intercostale V sinistrum', inside: false, damage: 0 },
  // Šlaunis (T34): kraujagyslės – BodyParts3D modelis; šlaunies vena – modeliuota išilgai arterijos
  { id: 'thighskin', lt: 'Kirkšnies oda (išilginis pjūvis virš šlaunies arterijos)', en: 'Groin skin (longitudinal incision over the femoral artery)', la: 'Cutis regionis inguinalis', inside: false, damage: 0 },
  { id: 'thighwound', lt: 'Šlaunies žaizda', en: 'Thigh wound', la: 'Vulnus femoris', inside: false, damage: 0 },
  { id: 'tourniquet', lt: 'Turniketas', en: 'Tourniquet', la: '–', inside: false, damage: 0 },
  { id: 'femProx', lt: 'Bendroji šlaunies arterija ties kirkšnies raiščiu (proksimalinė kontrolė)', en: 'Common femoral artery at the inguinal ligament (proximal control)', la: 'Arteria femoralis communis', inside: true, damage: 10 },
  { id: 'femDist', lt: 'Šlaunies kraujagyslės žemiau žaizdos (distalinė kontrolė)', en: 'Femoral vessels distal to the wound (distal control)', la: 'Arteria et vena femoralis', inside: true, damage: 10 },
  { id: 'femart', lt: 'Pažeista šlaunies arterija', en: 'Injured femoral artery', la: 'Arteria femoralis', inside: true, damage: 10 },
  { id: 'femvein', lt: 'Šlaunies vena', en: 'Femoral vein', la: 'Vena femoralis', inside: true, damage: 8 },
  { id: 'saphenous', lt: 'Didžioji poodinė vena (sveika koja)', en: 'Great saphenous vein (uninjured leg)', la: 'Vena saphena magna', inside: false, damage: 0 },
  { id: 'foot', lt: 'Pėda (pulsas, Doplerio signalas)', en: 'Foot (pulses, Doppler signal)', la: 'Arteria dorsalis pedis', inside: false, damage: 0 },
  { id: 'calf', lt: 'Blauzda (fasciotomija)', en: 'Lower leg (fasciotomy)', la: 'Crus', inside: false, damage: 0 },
  // 4 atvejis (epidurinė hematoma): kaukolė ir smegenys – BodyParts3D; kietasis dangalas, arterija ir hematoma – procedūriniai
  { id: 'scalp', lt: 'Galvos oda („klaustuko“ pjūvio linija)', en: 'Scalp (question-mark incision)', la: 'Cutis capitis', inside: false, damage: 0 },
  { id: 'scalpflap', lt: 'Odos ir smilkinio raumens lopas', en: 'Scalp and temporalis flap', la: 'Lobus cutaneomuscularis', inside: false, damage: 0 },
  { id: 'skull', lt: 'Kaukolė (trepanacijos skylių vietos)', en: 'Skull (burr hole sites)', la: 'Cranium', inside: true, damage: 5 },
  { id: 'boneflap', lt: 'Kaulo lopas', en: 'Bone flap', la: 'Lobus osseus', inside: true, damage: 5 },
  { id: 'hematoma', lt: 'Epidurinė hematoma', en: 'Epidural hematoma', la: 'Haematoma epidurale', inside: true, damage: 0 },
  { id: 'mma', lt: 'Vidurinė smegenų dangalų arterija', en: 'Middle meningeal artery', la: 'Arteria meningea media', inside: true, damage: 8 },
  { id: 'dura', lt: 'Kietasis smegenų dangalas', en: 'Dura mater', la: 'Dura mater', inside: true, damage: 8 },
];

export const TARGET_BY_ID = Object.fromEntries(TARGETS.map((t) => [t.id, t])) as Record<TargetId, TargetInfo>;

export const QUADRANTS: TargetId[] = ['quad_RUQ', 'quad_LUQ', 'quad_RLQ', 'quad_LLQ', 'pelvis'];
export const INSPECT: TargetId[] = ['bileduct', 'gallbladder', 'stomach', 'duodenum', 'bowel', 'diaphragm', 'kidney'];
