/** Instrumentai ir taikiniai (anatominės struktūros). Pavadinimai LT, EN ir lotyniškai. */

export type ToolId =
  | 'hands' | 'scalpel' | 'scissors' | 'forceps' | 'kelly' | 'vascular' | 'cautery'
  | 'suction' | 'sponges' | 'retractor' | 'needle' | 'stapler' | 'balloon';

export type TargetId =
  | 'skin' | 'knife' | 'peritoneum' | 'abdomen' | 'quad_RUQ' | 'quad_LUQ' | 'quad_RLQ' | 'quad_LLQ' | 'pelvis'
  | 'liver' | 'falciform' | 'hepatoduodenal' | 'gallbladder' | 'stomach' | 'duodenum' | 'bowel'
  | 'diaphragm' | 'kidney' | 'fascia' | 'pancreas' | 'aorta' | 'ivc';

export interface ToolInfo {
  id: ToolId;
  key: string;
  lt: string;
  en: string;
  purpose: string;
  /** Kam skirtas: kur naudojimas nelaikomas klaida. */
  allowed: TargetId[];
}

export const TOOLS: ToolInfo[] = [
  { id: 'hands', key: 'Q', lt: 'Rankos', en: 'Hands', purpose: 'Kepenų suspaudimas, peilio ištraukimas', allowed: ['liver', 'knife', 'abdomen'] },
  { id: 'scalpel', key: '1', lt: 'Skalpelis nr. 10', en: 'Scalpel #10', purpose: 'Odos pjūvis', allowed: ['skin'] },
  { id: 'scissors', key: '2', lt: 'Žirklės Metzenbaum', en: 'Metzenbaum scissors', purpose: 'Pilvaplėvės atvėrimas, raiščio perkirpimas', allowed: ['peritoneum', 'falciform'] },
  { id: 'forceps', key: '3', lt: 'Pincetas DeBakey', en: 'DeBakey forceps', purpose: 'Audinių laikymas, organų apžiūra, servetėlių išėmimas', allowed: ['pancreas', 'aorta', 'ivc', 'hepatoduodenal', 'falciform', 'gallbladder', 'stomach', 'duodenum', 'bowel', 'diaphragm', 'kidney', 'quad_RUQ', 'quad_LUQ', 'quad_RLQ', 'quad_LLQ', 'pelvis', 'liver', 'skin', 'peritoneum', 'fascia'] },
  { id: 'kelly', key: '4', lt: 'Kelly spaustukas', en: 'Kelly clamp', purpose: 'Raiščių ir smulkių kraujagyslių suspaudimas', allowed: ['falciform'] },
  { id: 'vascular', key: '5', lt: 'Kraujagyslinis spaustukas', en: 'Vascular clamp', purpose: 'Pringle manevras: kepenų ir dvylikapirštės raiščio užspaudimas', allowed: ['hepatoduodenal'] },
  { id: 'cautery', key: '6', lt: 'Koaguliatorius', en: 'Electrocautery', purpose: 'Paviršinio kraujavimo stabdymas', allowed: ['liver', 'skin', 'fascia', 'peritoneum'] },
  { id: 'suction', key: '7', lt: 'Siurbtukas', en: 'Suction', purpose: 'Kraujo išsiurbimas, matomumas', allowed: ['abdomen', 'liver', 'pelvis', 'quad_RUQ', 'quad_LUQ', 'quad_RLQ', 'quad_LLQ'] },
  { id: 'sponges', key: '8', lt: 'Pilvo servetėlės', en: 'Laparotomy sponges', purpose: 'Tamponavimas', allowed: ['quad_RUQ', 'quad_LUQ', 'quad_RLQ', 'quad_LLQ', 'pelvis', 'liver'] },
  { id: 'retractor', key: '9', lt: 'Balfour skėtiklis', en: 'Balfour retractor', purpose: 'Žaizdos išskėtimas', allowed: ['abdomen'] },
  { id: 'needle', key: '0', lt: 'Adatkotis su siūlu', en: 'Needle holder', purpose: 'Siuvimas ir perrišimas', allowed: ['liver', 'falciform', 'fascia', 'gallbladder', 'duodenum'] },
  { id: 'stapler', key: 'E', lt: 'Odos segiklis', en: 'Skin stapler', purpose: 'Odos uždarymas', allowed: ['skin'] },
  { id: 'balloon', key: 'R', lt: 'Balioninis kateteris', en: 'Balloon catheter', purpose: 'Kraujavimo stabdymas žaizdos kanale', allowed: ['liver'] },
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
];

export const TARGET_BY_ID = Object.fromEntries(TARGETS.map((t) => [t.id, t])) as Record<TargetId, TargetInfo>;

export const QUADRANTS: TargetId[] = ['quad_RUQ', 'quad_LUQ', 'quad_RLQ', 'quad_LLQ', 'pelvis'];
export const INSPECT: TargetId[] = ['gallbladder', 'stomach', 'duodenum', 'bowel', 'diaphragm', 'kidney'];
