/**
 * Suaugusiųjų versijos paveikslai (SVG): tikroviškesnės proporcijos (galva ≈ 1/7,5 ūgio), šešėliai,
 * aplinka (gatvė, kambarys, stotelė, parkas) ir kiekvienai situacijai būdingas požymis.
 * Pasekmės sluoksnis (harm) piešiamas art.ts pagal ADULT_ANCHOR taškus.
 */
export type AState = 'ok' | 'worse' | 'better';

type Pose = 'stand' | 'sit' | 'lie';
type Arms = 'down' | 'throat' | 'chest' | 'belly' | 'droop' | 'hand' | 'lap';

interface PersonOpts {
  x: number;
  /** Žemės (stovint) arba sėdynės (sėdint) arba gulėjimo linijos y. */
  y: number;
  pose: Pose;
  r?: number;
  shirt?: string;
  pants?: string;
  state: AState;
  arms?: Arms;
  eyesClosed?: boolean;
  /** Veido požymiai: nusvirusi burnos pusė, ištinusios lūpos, prakaitas, paraudimas, pilkuma. */
  face?: { droop?: boolean; swollen?: boolean; sweat?: boolean; flushed?: boolean; grey?: boolean; blueLips?: boolean };
  /** Viena koja ištiesta į šoną (sėdint ant bortelio). */
  legOut?: boolean;
}

const SKIN = '#c9906f';
const SKIN_D = '#a06a4e';
const HAIR = '#2e241e';

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, '0')).join('')}`;
}

/** Vertikalus šviesos gradientas audiniui (id pagal spalvą – tas pats daugelyje SVG). */
function grad(color: string): string {
  return `<linearGradient id="g${color.slice(1)}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${shade(color, 1.18)}"/><stop offset=".55" stop-color="${color}"/><stop offset="1" stop-color="${shade(color, 0.72)}"/></linearGradient>`;
}
const fill = (c: string) => `url(#g${c.slice(1)})`;

function head(cx: number, cy: number, r: number, o: PersonOpts): string {
  const f = o.face ?? {};
  const skin = f.grey ? '#b49a8e' : f.flushed ? '#d98a6a' : o.state === 'worse' ? '#c4a090' : SKIN;
  const closed = o.eyesClosed || (o.state === 'worse' && f.grey);
  const eye = (x: number) => closed
    ? `<path d="M${x - r * 0.17} ${cy - r * 0.05} q${r * 0.17} ${r * 0.09} ${r * 0.34} 0" stroke="#2a1a14" stroke-width="${r * 0.06}" fill="none"/>`
    : `<ellipse cx="${x}" cy="${cy - r * 0.06}" rx="${r * 0.12}" ry="${r * 0.07}" fill="#f2ebe4"/><circle cx="${x}" cy="${cy - r * 0.06}" r="${r * 0.055}" fill="#2a1a14"/>`;
  const lip = f.blueLips ? '#5a6ad8' : f.swollen ? '#c25a5a' : '#8a4a3a';
  const mouth = f.swollen
    ? `<ellipse cx="${cx}" cy="${cy + r * 0.48}" rx="${r * 0.3}" ry="${r * 0.13}" fill="${lip}"/>`
    : f.droop
      ? `<path d="M${cx - r * 0.28} ${cy + r * 0.42} L${cx + r * 0.05} ${cy + r * 0.46} Q${cx + r * 0.2} ${cy + r * 0.5} ${cx + r * 0.3} ${cy + r * 0.62}" stroke="${lip}" stroke-width="${r * 0.08}" fill="none" stroke-linecap="round"/>`
      : o.state === 'worse'
        ? `<path d="M${cx - r * 0.24} ${cy + r * 0.5} q${r * 0.24} -${r * 0.12} ${r * 0.48} 0" stroke="${lip}" stroke-width="${r * 0.07}" fill="none"/>`
        : `<path d="M${cx - r * 0.22} ${cy + r * 0.46} q${r * 0.22} ${o.state === 'better' ? r * 0.1 : r * 0.02} ${r * 0.44} 0" stroke="${lip}" stroke-width="${r * 0.07}" fill="none"/>`;
  const sweat = f.sweat || o.state === 'worse'
    ? `<path d="M${cx + r * 0.7} ${cy - r * 0.3} q${r * 0.08} ${r * 0.2} 0 ${r * 0.25} q-${r * 0.08} -${r * 0.05} 0 -${r * 0.25}" fill="#cfe9ff" opacity=".9"/><path d="M${cx - r * 0.62} ${cy - r * 0.45} q${r * 0.06} ${r * 0.16} 0 ${r * 0.2} q-${r * 0.06} -${r * 0.04} 0 -${r * 0.2}" fill="#cfe9ff" opacity=".8"/>`
    : '';
  const ry = r * 1.18;
  return `<ellipse cx="${cx - r * 0.92}" cy="${cy}" rx="${r * 0.14}" ry="${r * 0.24}" fill="${SKIN_D}"/><ellipse cx="${cx + r * 0.92}" cy="${cy}" rx="${r * 0.14}" ry="${r * 0.24}" fill="${SKIN_D}"/>
<ellipse cx="${cx}" cy="${cy}" rx="${r * 0.9}" ry="${ry}" fill="${skin}"/>
<ellipse cx="${cx + r * 0.38}" cy="${cy + r * 0.12}" rx="${r * 0.46}" ry="${ry * 0.9}" fill="${SKIN_D}" opacity=".3"/>
<path d="M${cx - r * 0.93} ${cy - r * 0.1} Q${cx - r} ${cy - ry * 1.2} ${cx} ${cy - ry * 1.08} Q${cx + r} ${cy - ry * 1.2} ${cx + r * 0.93} ${cy - r * 0.1} Q${cx + r * 0.75} ${cy - ry * 0.72} ${cx + r * 0.1} ${cy - ry * 0.8} Q${cx - r * 0.7} ${cy - ry * 0.75} ${cx - r * 0.93} ${cy - r * 0.1}Z" fill="${HAIR}"/>
<path d="M${cx - r * 0.52} ${cy - r * 0.3} h${r * 0.32} M${cx + r * 0.2} ${cy - r * 0.3} h${r * 0.32}" stroke="${HAIR}" stroke-width="${r * 0.08}" stroke-linecap="round"/>
${eye(cx - r * 0.36)}${eye(cx + r * 0.36)}
<path d="M${cx} ${cy - r * 0.02} l-${r * 0.1} ${r * 0.28} h${r * 0.15}" stroke="${SKIN_D}" stroke-width="${r * 0.06}" fill="none"/>${mouth}${sweat}`;
}

const limb = (x1: number, y1: number, x2: number, y2: number, w: number, c: string) =>
  `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;

/** Žmogus pagal pozą. Grąžina SVG ir svarbius taškus (galvos, krūtinės, pilvo, blauzdos). */
export function person(o: PersonOpts): { svg: string; head: [number, number]; chest: [number, number]; belly: [number, number]; calf: [number, number]; hand: [number, number] } {
  const r = o.r ?? 13;
  const shirt = o.shirt ?? '#4a5866';
  const pants = o.pants ?? '#2f3a4a';
  const x = o.x;
  if (o.pose === 'lie') {
    // Guli ant nugaros: galva kairėje, kojos dešinėje
    const y = o.y;
    const hx = x, hy = y - r * 0.9;
    const t0 = x + r * 1.4, t1 = x + r * 7;
    const svg = `<ellipse cx="${x + r * 7}" cy="${y + r * 0.35}" rx="${r * 8.5}" ry="${r * 0.6}" fill="#000" opacity=".25"/>
<path d="M${t0} ${y - r * 1.9} L${t1} ${y - r * 1.7} L${t1} ${y + r * 0.2} L${t0} ${y + r * 0.2} Q${t0 - r * 0.6} ${y - r * 0.9} ${t0} ${y - r * 1.9}Z" fill="${fill(shirt)}"/>
${limb(t1, y - r * 1.2, x + r * 13, y - r * 1.0, r * 1.15, pants)}${limb(t1, y - r * 0.4, x + r * 13, y - r * 0.2, r * 1.15, shade(pants, 0.85))}
<ellipse cx="${x + r * 13.4}" cy="${y - r * 1.05}" rx="${r * 0.45}" ry="${r * 0.6}" fill="#1c1c1c"/><ellipse cx="${x + r * 13.4}" cy="${y - r * 0.25}" rx="${r * 0.45}" ry="${r * 0.6}" fill="#1c1c1c"/>
${limb(t0 + r * 0.6, y - r * 1.95, t0 + r * 4.5, y - r * 2.05, r * 0.8, shade(shirt, 0.9))}
<rect x="${x + r * 0.7}" y="${y - r * 1.25}" width="${r * 0.9}" height="${r * 0.7}" fill="${SKIN_D}"/>
${head(hx, hy, r, o)}`;
    return { svg, head: [hx, hy], chest: [x + r * 3.2, y - r * 1.1], belly: [x + r * 5.6, y - r * 1.0], calf: [x + r * 11, y - r * 0.6], hand: [t0 + r * 4.5, y - r * 2.05] };
  }
  const sit = o.pose === 'sit';
  const H = 15 * r;
  // Sėdint klubai – ties y (sėdynė), stovint – pėdos ties y
  const hipY = sit ? o.y : o.y - H * 0.47;
  const shY = hipY - r * 4.7;
  const hx = x, hy = shY - r * 2.1;
  const sw = r * 1.75, hw = r * 1.35;
  const torso = `<path d="M${x - sw} ${shY + r * 0.5} Q${x - sw} ${shY} ${x - sw * 0.55} ${shY - r * 0.15} L${x + sw * 0.55} ${shY - r * 0.15} Q${x + sw} ${shY} ${x + sw} ${shY + r * 0.5} L${x + hw} ${hipY} L${x - hw} ${hipY} Z" fill="${fill(shirt)}"/>
<path d="M${x} ${shY - r * 0.1} v${r * 4.6}" stroke="${shade(shirt, 0.7)}" stroke-width="1" opacity=".6"/>`;
  const neck = `<rect x="${x - r * 0.33}" y="${shY - r * 1.2}" width="${r * 0.66}" height="${r * 1.2}" fill="${SKIN_D}"/>`;
  let legs: string;
  let calf: [number, number];
  if (sit) {
    const ground = o.y + r * 4.2;
    const kneeY = o.y + r * 0.4;
    const left = limb(x - r * 0.7, hipY, x - r * 1.0, kneeY, r * 1.2, pants) + limb(x - r * 1.0, kneeY, x - r * 1.1, ground, r * 1.05, pants) + `<ellipse cx="${x - r * 1.3}" cy="${ground}" rx="${r * 0.8}" ry="${r * 0.35}" fill="#1c1c1c"/>`;
    const right = o.legOut
      ? limb(x + r * 0.7, hipY, x + r * 7.5, hipY + r * 0.6, r * 1.2, pants) + `<ellipse cx="${x + r * 8.1}" cy="${hipY + r * 0.4}" rx="${r * 0.45}" ry="${r * 0.75}" fill="#1c1c1c"/>`
      : limb(x + r * 0.7, hipY, x + r * 1.0, kneeY, r * 1.2, pants) + limb(x + r * 1.0, kneeY, x + r * 1.1, ground, r * 1.05, pants) + `<ellipse cx="${x + r * 1.3}" cy="${ground}" rx="${r * 0.8}" ry="${r * 0.35}" fill="#1c1c1c"/>`;
    legs = `<ellipse cx="${x + (o.legOut ? r * 3 : 0)}" cy="${ground + r * 0.3}" rx="${r * (o.legOut ? 6.5 : 3)}" ry="${r * 0.45}" fill="#000" opacity=".25"/>${left}${right}`;
    calf = o.legOut ? [x + r * 5.5, hipY + r * 0.45] : [x + r * 1.05, kneeY + r * 2];
  } else {
    const ground = o.y;
    legs = `<ellipse cx="${x}" cy="${ground + r * 0.2}" rx="${r * 3}" ry="${r * 0.45}" fill="#000" opacity=".25"/>` +
      limb(x - r * 0.65, hipY, x - r * 0.8, ground - r * 0.3, r * 1.2, pants) + limb(x + r * 0.65, hipY, x + r * 0.8, ground - r * 0.3, r * 1.2, shade(pants, 0.88)) +
      `<ellipse cx="${x - r}" cy="${ground}" rx="${r * 0.85}" ry="${r * 0.35}" fill="#1c1c1c"/><ellipse cx="${x + r}" cy="${ground}" rx="${r * 0.85}" ry="${r * 0.35}" fill="#1c1c1c"/>`;
    calf = [x + r * 0.8, ground - r * 3];
  }
  // Rankos: petys → alkūnė → plaštaka
  const sh = (s: number): [number, number] => [x + s * sw * 0.92, shY + r * 0.35];
  const arm = (s: number, elbow: [number, number], handP: [number, number]) => {
    const [sx, sy] = sh(s);
    return limb(sx, sy, elbow[0], elbow[1], r * 0.85, shade(shirt, s < 0 ? 1.05 : 0.85)) + limb(elbow[0], elbow[1], handP[0], handP[1], r * 0.7, shade(shirt, s < 0 ? 1.0 : 0.8)) +
      `<circle cx="${handP[0]}" cy="${handP[1]}" r="${r * 0.42}" fill="${SKIN}"/>`;
  };
  const a = o.arms ?? (sit ? 'lap' : 'down');
  const chest: [number, number] = [x - r * 0.5, shY + r * 1.4];
  const belly: [number, number] = [x + r * 0.2, hipY - r * 1.4];
  let arms: string;
  let hand: [number, number] = [x + sw + r * 0.6, hipY];
  if (a === 'throat') arms = arm(-1, [x - sw - r * 0.2, shY + r * 2.2], [x - r * 0.25, shY - r * 0.7]) + arm(1, [x + sw + r * 0.2, shY + r * 2.2], [x + r * 0.25, shY - r * 0.6]);
  else if (a === 'chest') arms = arm(-1, [x - sw - r * 0.3, shY + r * 2.6], [x - sw - r * 0.1, hipY]) + arm(1, [x + sw + r * 0.1, shY + r * 2.6], [chest[0] + r * 0.2, chest[1]]);
  else if (a === 'belly') arms = arm(-1, [x - sw - r * 0.2, shY + r * 2.6], [belly[0] - r * 0.6, belly[1]]) + arm(1, [x + sw + r * 0.2, shY + r * 2.6], [belly[0] + r * 0.6, belly[1] + r * 0.3]);
  else if (a === 'droop') arms = arm(-1, [x - sw - r * 0.3, shY + r * 2.6], [x - r * 0.6, hipY - r * 0.2]) + arm(1, [x + sw + r * 0.4, shY + r * 2.9], [x + sw + r * 0.6, hipY + r * 1.4]);
  else if (a === 'hand') {
    hand = [x + sw + r * 1.6, shY + r * 2.4];
    arms = arm(-1, [x - sw - r * 0.2, shY + r * 2.6], [x + r * 1.2, shY + r * 2.6]) + arm(1, [x + sw + r * 0.5, shY + r * 2.8], hand);
  } else if (a === 'lap') arms = arm(-1, [x - sw - r * 0.3, shY + r * 2.6], [x - r * 0.5, hipY - r * 0.1]) + arm(1, [x + sw + r * 0.3, shY + r * 2.6], [x + r * 0.5, hipY - r * 0.1]);
  else arms = arm(-1, [x - sw - r * 0.35, shY + r * 2.6], [x - sw - r * 0.3, hipY + r * 0.3]) + arm(1, [x + sw + r * 0.35, shY + r * 2.6], [x + sw + r * 0.3, hipY + r * 0.3]);
  const svg = legs + torso + neck + head(hx, hy, r, o) + arms;
  return { svg, head: [hx, hy], chest, belly, calf, hand };
}

/** Aplinka. */
export function backdrop(kind: 'street' | 'indoor' | 'bus' | 'park' | 'restaurant' | 'workshop'): string {
  const defs = ['#4a5866', '#2f3a4a', '#5a4a40', '#6a4a5a', '#3e5a4a', '#7a5a3a', '#556070'].map(grad).join('');
  const sky = `<defs>${defs}<linearGradient id="bgW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3138"/><stop offset="1" stop-color="#1a1f24"/></linearGradient><linearGradient id="bgSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a5a7a"/><stop offset="1" stop-color="#8aa6b8"/></linearGradient></defs>`;
  switch (kind) {
    case 'street':
      return `${sky}<rect width="400" height="260" fill="url(#bgW)"/><rect x="0" y="40" width="400" height="140" fill="#2c3238"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="${20 + i * 80}" y="60" width="44" height="60" fill="#3a4550" stroke="#1e252a"/>`).join('')}<rect x="0" y="180" width="400" height="14" fill="#6a6e72"/><rect x="0" y="194" width="400" height="66" fill="#3a3e42"/><path d="M0 230 H400" stroke="#c9b24a" stroke-width="3" stroke-dasharray="26 18"/>`;
    case 'bus':
      return `${sky}<rect width="400" height="260" fill="url(#bgW)"/><rect x="220" y="40" width="160" height="150" fill="#2e3a44" opacity=".9"/><rect x="226" y="46" width="148" height="120" fill="#5a7a8a" opacity=".25"/><rect x="216" y="34" width="168" height="10" fill="#22303a"/><rect x="236" y="150" width="120" height="8" fill="#4a3a2a"/><rect x="0" y="190" width="400" height="70" fill="#4a4e52"/>`;
    case 'park':
      return `${sky}<rect width="400" height="260" fill="url(#bgSky)"/><circle cx="345" cy="45" r="24" fill="#ffd24a"/><circle cx="345" cy="45" r="36" fill="#ffd24a" opacity=".25"/><ellipse cx="80" cy="150" rx="60" ry="40" fill="#3e6a3a"/><rect x="74" y="150" width="12" height="40" fill="#5a3a22"/><rect x="0" y="185" width="400" height="75" fill="#5a8a3a"/>`;
    case 'restaurant':
      return `${sky}<rect width="400" height="260" fill="#3a2e28"/><rect x="0" y="0" width="400" height="150" fill="#4a3a30"/>${[0, 1, 2].map((i) => `<rect x="${30 + i * 130}" y="30" width="80" height="60" fill="#e8c87a" opacity=".18"/>`).join('')}<rect x="0" y="190" width="400" height="70" fill="#5a4436"/><rect x="250" y="150" width="130" height="10" fill="#8a6a4a"/><rect x="262" y="160" width="8" height="40" fill="#6a4a30"/><rect x="362" y="160" width="8" height="40" fill="#6a4a30"/><circle cx="300" cy="146" r="7" fill="#eee"/><circle cx="300" cy="144" r="4" fill="#c88a4a"/>`;
    case 'workshop':
      return `${sky}<rect width="400" height="260" fill="#2a2f33"/><rect x="0" y="0" width="400" height="160" fill="#34393e"/><rect x="250" y="140" width="140" height="12" fill="#7a6a52"/><rect x="258" y="152" width="10" height="45" fill="#5a4a38"/><rect x="372" y="152" width="10" height="45" fill="#5a4a38"/><circle cx="320" cy="132" r="14" fill="#9aa4ac"/><circle cx="320" cy="132" r="3" fill="#555"/><rect x="0" y="196" width="400" height="64" fill="#3d4246"/>`;
    default:
      return `${sky}<rect width="400" height="260" fill="#33302e"/><rect x="0" y="0" width="400" height="170" fill="#3e3a36"/><rect x="40" y="40" width="90" height="70" fill="#6a8aa0" opacity=".25" stroke="#2a2622"/><rect x="0" y="190" width="400" height="70" fill="#5a4a3e"/>`;
  }
}

/** Paveikslas: aplinka + žmogus + situacijos požymiai. null – jei situacijai nėra suaugusiųjų paveikslo. */
export function adultScene(key: string, state: AState): { svg: string; anchor: [number, number] } | null {
  const frame = (inner: string) => `<svg viewBox="0 0 400 260" xmlns="http://www.w3.org/2000/svg" class="fa-art adults" role="img"><g clip-path="inset(0 round 8px)">${inner}</g></svg>`;
  const worse = state === 'worse';
  switch (key) {
    case 'leg': {
      const p = person({ x: 90, y: 180, pose: 'sit', r: 16, legOut: true, state, arms: 'lap' });
      const [cx, cy] = p.calf;
      const stain = worse ? '#8a0a0a' : '#6a0c0c';
      const pool = state === 'better' ? '' : `<ellipse cx="${cx + 4}" cy="${cy + 40}" rx="${worse ? 70 : 40}" ry="${worse ? 12 : 7}" fill="#5a0606" opacity=".9"/>`;
      const tq = state === 'better' ? `<rect x="${cx - 30}" y="${cy - 9}" width="12" height="20" rx="2" fill="#1a1a1a"/><text x="${cx - 44}" y="${cy - 16}" fill="#ffd27a" font-size="13">14:32</text>` : '';
      return { svg: frame(backdrop('street') + pool + p.svg + `<ellipse cx="${cx}" cy="${cy}" rx="18" ry="9" fill="${stain}"/>${tq}`), anchor: [cx, cy] };
    }
    case 'glass': {
      const p = person({ x: 170, y: 164, pose: 'sit', r: 17, state, arms: 'belly', shirt: '#556070' });
      const [bx, by] = p.belly;
      const knife = state === 'better'
        ? `<rect x="${bx - 4}" y="${by - 30}" width="8" height="26" rx="2" fill="#222"/><ellipse cx="${bx}" cy="${by - 2}" rx="16" ry="8" fill="#f2f2f2"/>`
        : `<rect x="${bx - 4}" y="${by - 30}" width="8" height="26" rx="2" fill="#222"/><ellipse cx="${bx}" cy="${by}" rx="9" ry="5" fill="#6a0c0c"/>`;
      return { svg: frame(backdrop('street') + p.svg + knife), anchor: [bx, by] };
    }
    case 'chest': {
      const p = person({ x: 170, y: 164, pose: 'sit', r: 17, state, shirt: '#5a4a40' });
      const [cx, cy] = p.chest;
      const cover = state === 'better' ? `<rect x="${cx - 12}" y="${cy - 12}" width="24" height="24" fill="#e8e8e8" opacity=".9"/>` : `<ellipse cx="${cx}" cy="${cy}" rx="6" ry="9" fill="#5a0606"/><path d="M${cx + 10} ${cy - 6} q12 -6 20 4" stroke="#9fb8c4" stroke-width="2" fill="none" stroke-dasharray="3 3"/>`;
      return { svg: frame(backdrop('street') + p.svg + cover), anchor: [cx, cy] };
    }
    case 'cpr': {
      const p = person({ x: 70, y: 205, pose: 'lie', state: state === 'better' ? 'ok' : 'worse', eyesClosed: state !== 'better', face: { grey: state !== 'better' }, shirt: '#6a4a5a' });
      const [cx, cy] = p.chest;
      const aed = state === 'better' ? '<rect x="320" y="200" width="50" height="38" rx="6" fill="#2a8a3a"/><text x="331" y="224" fill="#fff" font-size="14" font-weight="700">AED</text>' : '<text x="90" y="150" fill="#9fb8c4" font-size="14" font-style="italic">…žiopt…</text>';
      return { svg: frame(backdrop('indoor') + p.svg + aed), anchor: [cx, cy] };
    }
    case 'choke': {
      const p = person({ x: 170, y: 242, pose: 'stand', r: 14, state, arms: 'throat', face: { blueLips: worse }, shirt: '#3e5a4a' });
      return { svg: frame(backdrop('restaurant') + p.svg), anchor: p.head };
    }
    case 'chest2': {
      const p = person({ x: 170, y: 164, pose: 'sit', r: 17, state, arms: 'chest', face: { sweat: state !== 'better', grey: worse } });
      return { svg: frame(backdrop('indoor') + `<rect x="110" y="164" width="120" height="12" fill="#6a4a30"/><rect x="116" y="176" width="8" height="60" fill="#5a3a22"/><rect x="216" y="176" width="8" height="60" fill="#5a3a22"/>` + p.svg), anchor: p.chest };
    }
    case 'stroke': {
      const p = person({ x: 170, y: 164, pose: 'sit', r: 17, state, arms: state === 'better' ? 'lap' : 'droop', face: { droop: state !== 'better' } });
      return { svg: frame(backdrop('indoor') + `<rect x="110" y="164" width="120" height="12" fill="#6a4a30"/><rect x="116" y="176" width="8" height="60" fill="#5a3a22"/><rect x="216" y="176" width="8" height="60" fill="#5a3a22"/>` + p.svg), anchor: p.head };
    }
    case 'allergy': {
      const p = person({ x: 170, y: 164, pose: 'sit', r: 17, state, arms: 'lap', face: { swollen: state !== 'better' }, shirt: '#7a5a3a' });
      const [hx, hy] = p.head;
      const hives = state === 'better' ? '' : `<g fill="#e05a5a" opacity=".85"><circle cx="${hx - 12}" cy="${hy + 40}" r="3"/><circle cx="${hx + 8}" cy="${hy + 52}" r="4"/><circle cx="${hx - 4}" cy="${hy + 64}" r="3"/></g>`;
      return { svg: frame(backdrop('park') + p.svg + hives + `<rect x="280" y="205" width="56" height="14" rx="7" fill="#f2b632"/><rect x="326" y="208" width="14" height="8" rx="3" fill="#2a6ad8"/>`), anchor: [hx, hy + 6] };
    }
    case 'sugar': {
      const p = person({ x: 170, y: 164, pose: 'sit', r: 17, state, arms: 'lap', face: { sweat: state !== 'better' }, eyesClosed: worse });
      const g = state === 'better' ? '<rect x="246" y="150" width="26" height="34" rx="4" fill="#e8a020"/><text x="249" y="171" font-size="9" fill="#222">sultys</text>' : '';
      return { svg: frame(backdrop('indoor') + `<rect x="110" y="164" width="120" height="12" fill="#6a4a30"/><rect x="116" y="176" width="8" height="60" fill="#5a3a22"/><rect x="216" y="176" width="8" height="60" fill="#5a3a22"/><rect x="236" y="184" width="120" height="8" fill="#6a4a30"/>` + p.svg + g), anchor: p.head };
    }
    case 'heat': {
      const p = person({ x: 170, y: 164, pose: 'sit', r: 17, state, arms: 'lap', face: { flushed: state !== 'better', sweat: state !== 'better' } });
      const shade = state === 'better' ? '<ellipse cx="170" cy="120" rx="120" ry="90" fill="#123" opacity=".25"/>' : '';
      return { svg: frame(backdrop('park') + shade + p.svg), anchor: p.head };
    }
    case 'finger': {
      const p = person({ x: 160, y: 242, pose: 'stand', r: 14, state, arms: 'hand', shirt: '#556070' });
      const [hx, hy] = p.hand;
      const wound = state === 'better' ? `<circle cx="${hx}" cy="${hy}" r="9" fill="#f2f2f2"/>` : `<circle cx="${hx}" cy="${hy}" r="6" fill="#8a0a0a"/>`;
      return { svg: frame(backdrop('workshop') + p.svg + wound), anchor: [hx, hy] };
    }
    case 'seizure': {
      const p = person({ x: 60, y: 222, pose: 'lie', state, eyesClosed: true, shirt: '#6a4a5a' });
      const shake = state === 'better' ? '' : '<path d="M110 150 l10 -10 l10 10 l10 -10 M250 150 l10 -10 l10 10 l10 -10" stroke="#ff8a00" stroke-width="4" fill="none"/>';
      const objs = state === 'better' ? '' : '<rect x="200" y="214" width="30" height="20" rx="4" fill="#7a5a3a"/>';
      return { svg: frame(backdrop('bus') + objs + p.svg + shake), anchor: p.head };
    }
    default:
      return null;
  }
}
