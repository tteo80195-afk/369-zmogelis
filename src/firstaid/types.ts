/** „Ko nedaryti“ situacijų formatas (src/firstaid/situations/*.json). Nauja situacija pridedama be kodo keitimo. */
export type Audience = 'vaikams' | 'suaugusiems';

export interface FaAction {
  id: string;
  /** Ką žmogus galėtų padaryti. */
  text: string;
  harmful: boolean;
  /** Žalingam: kas nutiktų kūne (pasekmė). */
  consequence?: string;
  /** Žalingam: viena sakinio priežastis. */
  reason?: string;
  /** Žalingam: ką daryti vietoj to (teisinga alternatyva). */
  alternative?: string;
  /** Trumpas sakinys kortelei „Šiandien išmokau nedaryti…“. */
  lesson?: string;
  sources: string[];
  needs_review?: boolean;
  /** Šis žalingas pasirinkimas nebesiūlomas, kai atliktas nurodytas žingsnis (pvz., pleistras ant purvinos – po plovimo). */
  until?: string;
}

export type TaskKind = 'tap' | 'hold' | 'rhythm' | 'place' | 'sequence' | 'watch' | 'count';

export interface FaTask {
  id: string;
  kind: TaskKind;
  /** Mygtuko / užduoties tekstas pasirinkimui („Ką darai dabar?“). */
  choice: string;
  /** Instrukcija atliekant. */
  text: string;
  /** hold: kiek žaidimo minučių laikyti (1 s = 1 min). */
  minutes?: number;
  /** rhythm: kiek paspaudimų ir tempas (k./min.). */
  count?: number;
  minRate?: number;
  maxRate?: number;
  /** place: vietos paveiksle, viena teisinga. */
  spots?: { id: string; label: string; ok: boolean; why: string }[];
  /** sequence: žingsniai teisinga tvarka. */
  steps?: string[];
  /** watch: kiek sekundžių trunka įvykis ir riba (pvz., traukuliai > 5 min.). */
  lastsMin?: number;
  limitMin?: number;
  /** Šiame žingsnyje iškart rodomas ir reikalaujamas 112 (pvz., užspringęs nebegali kosėti). */
  call112?: boolean;
  sources: string[];
  needs_review?: boolean;
}

/** Atsitiktinis situacijos variantas (pvz., ar traukuliai pirmą kartą). */
export interface FaVariant {
  id: string;
  intro: string;
  call112: 'immediate' | 'when-worse' | 'none';
  sources: string[];
}

export interface FaSituation {
  id: string;
  audience: Audience;
  /** Numeris dokumento lentelėje. */
  n: number;
  title: string;
  intro: string;
  /** Paveikslėlio scena (src/firstaid/art.ts). */
  art: string;
  /** 112: iškart (gyvybei pavojinga), kai blogėja, arba nerodoma. */
  call112: 'immediate' | 'when-worse' | 'none';
  /** Kada reikia daugiau pagalbos (tekstas). */
  moreHelp: string;
  /** Būklė (0–100) krinta tiek per sekundę; po žalingo veiksmo – smūgis. */
  declinePerS: number;
  harmHit: number;
  /** Suaugusiems: laikas sekundėmis visai situacijai. */
  timeLimitS?: number;
  /** Suaugusiems: praeivių patarimai (žalingų veiksmų id). */
  bystanders?: string[];
  actions: FaAction[];
  /** Teisingi veiksmai eilės tvarka (atliekami ranka). */
  tasks: FaTask[];
  /** Atsitiktiniai variantai: pakeičia įžangą ir 112 taisyklę. */
  variants?: FaVariant[];
  sources: string[];
}

export interface FaSource {
  title: string;
  url: string;
}
