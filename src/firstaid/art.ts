/**
 * Situacijų iliustracijos SVG (be failų). Vaikams – piešti personažai, ryškios spalvos, jokio tikroviško kraujo.
 * Suaugusiems – tamsesnė, tikroviškesnė stilistika. state: 'ok' | 'worse' | 'better'.
 */
import { adultScene } from './adultArt';

export type ArtState = 'ok' | 'worse' | 'better' | 'harm';

function face(cx: number, cy: number, r: number, state0: ArtState, kids: boolean, eyesClosed = false): string {
  const state: ArtState = state0 === 'harm' ? 'worse' : state0;
  if (!kids) return adultFace(cx, cy, r, state, eyesClosed);
  const skin = kids ? '#ffd3b0' : '#d9a88a';
  const mouth =
    state === 'better'
      ? `<path d="M${cx - r * 0.35} ${cy + r * 0.3} Q${cx} ${cy + r * 0.6} ${cx + r * 0.35} ${cy + r * 0.3}" stroke="#5a2a1a" stroke-width="${r * 0.08}" fill="none" stroke-linecap="round"/>`
      : state === 'worse'
        ? `<path d="M${cx - r * 0.35} ${cy + r * 0.5} Q${cx} ${cy + r * 0.2} ${cx + r * 0.35} ${cy + r * 0.5}" stroke="#5a2a1a" stroke-width="${r * 0.08}" fill="none" stroke-linecap="round"/>`
        : `<path d="M${cx - r * 0.3} ${cy + r * 0.4} L${cx + r * 0.3} ${cy + r * 0.4}" stroke="#5a2a1a" stroke-width="${r * 0.08}" stroke-linecap="round"/>`;
  const eye = (x: number) =>
    eyesClosed || state === 'worse'
      ? `<path d="M${x - r * 0.14} ${cy - r * 0.1} L${x + r * 0.14} ${cy - r * 0.1}" stroke="#2a1a1a" stroke-width="${r * 0.07}" stroke-linecap="round"/>`
      : `<circle cx="${x}" cy="${cy - r * 0.1}" r="${r * 0.09}" fill="#2a1a1a"/>`;
  const sweat = state === 'worse' && !kids ? `<path d="M${cx + r * 0.7} ${cy - r * 0.3} q${r * 0.08} ${r * 0.2} 0 ${r * 0.25} q-${r * 0.08} -${r * 0.05} 0 -${r * 0.25}" fill="#9ad0ff"/>` : '';
  const blush = kids ? `<circle cx="${cx - r * 0.5}" cy="${cy + r * 0.15}" r="${r * 0.12}" fill="#ff9aa2" opacity=".6"/><circle cx="${cx + r * 0.5}" cy="${cy + r * 0.15}" r="${r * 0.12}" fill="#ff9aa2" opacity=".6"/>` : '';
  const hair = kids ? `<path d="M${cx - r} ${cy - r * 0.1} Q${cx - r * 0.9} ${cy - r * 1.2} ${cx} ${cy - r * 1.05} Q${cx + r * 0.9} ${cy - r * 1.2} ${cx + r} ${cy - r * 0.1} Q${cx + r * 0.5} ${cy - r * 0.6} ${cx} ${cy - r * 0.55} Q${cx - r * 0.5} ${cy - r * 0.6} ${cx - r} ${cy - r * 0.1}Z" fill="#7a4a2a"/>` : `<path d="M${cx - r} ${cy - r * 0.2} Q${cx} ${cy - r * 1.25} ${cx + r} ${cy - r * 0.2} Q${cx} ${cy - r * 0.75} ${cx - r} ${cy - r * 0.2}Z" fill="#3a2a20"/>`;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${skin}"/>${hair}${eye(cx - r * 0.35)}${eye(cx + r * 0.35)}${blush}${mouth}${sweat}`;
}

/** Suaugusiems: ovali galva, kaklas, ausys, antakiai, šešėlis – be „šypsenėlės“ stiliaus. */
function adultFace(cx: number, cy: number, r: number, state: ArtState, eyesClosed: boolean): string {
  const pale = state === 'worse';
  const skin = pale ? '#c9a491' : '#c98f6f';
  const shade = pale ? '#a88270' : '#a8714f';
  const ry = r * 1.18;
  const eye = (x: number) => eyesClosed || state === 'worse'
    ? `<path d="M${x - r * 0.16} ${cy - r * 0.05} q${r * 0.16} ${r * 0.08} ${r * 0.32} 0" stroke="#2a1a14" stroke-width="${r * 0.05}" fill="none"/>`
    : `<ellipse cx="${x}" cy="${cy - r * 0.06}" rx="${r * 0.11}" ry="${r * 0.06}" fill="#f2ebe4"/><circle cx="${x}" cy="${cy - r * 0.06}" r="${r * 0.05}" fill="#2a1a14"/>`;
  const mouth = state === 'worse'
    ? `<path d="M${cx - r * 0.22} ${cy + r * 0.5} q${r * 0.22} -${r * 0.1} ${r * 0.44} 0" stroke="#6a3a2a" stroke-width="${r * 0.05}" fill="none"/>`
    : `<path d="M${cx - r * 0.2} ${cy + r * 0.46} h${r * 0.4}" stroke="#6a3a2a" stroke-width="${r * 0.05}"/>`;
  const sweat = state === 'worse' ? `<path d="M${cx + r * 0.62} ${cy - r * 0.35} q${r * 0.07} ${r * 0.18} 0 ${r * 0.22} q-${r * 0.07} -${r * 0.04} 0 -${r * 0.22}" fill="#bfe3ff" opacity=".9"/>` : '';
  return `<rect x="${cx - r * 0.32}" y="${cy + ry * 0.7}" width="${r * 0.64}" height="${r * 0.55}" fill="${shade}"/>
<ellipse cx="${cx - r * 0.93}" cy="${cy}" rx="${r * 0.13}" ry="${r * 0.22}" fill="${shade}"/><ellipse cx="${cx + r * 0.93}" cy="${cy}" rx="${r * 0.13}" ry="${r * 0.22}" fill="${shade}"/>
<ellipse cx="${cx}" cy="${cy}" rx="${r * 0.9}" ry="${ry}" fill="${skin}"/>
<ellipse cx="${cx + r * 0.35}" cy="${cy + r * 0.1}" rx="${r * 0.45}" ry="${ry * 0.9}" fill="${shade}" opacity=".35"/>
<path d="M${cx - r * 0.92} ${cy - r * 0.2} Q${cx - r * 0.95} ${cy - ry * 1.15} ${cx} ${cy - ry * 1.05} Q${cx + r * 0.95} ${cy - ry * 1.15} ${cx + r * 0.92} ${cy - r * 0.2} Q${cx + r * 0.7} ${cy - ry * 0.75} ${cx} ${cy - ry * 0.78} Q${cx - r * 0.7} ${cy - ry * 0.75} ${cx - r * 0.92} ${cy - r * 0.2}Z" fill="#2e241e"/>
<path d="M${cx - r * 0.5} ${cy - r * 0.28} h${r * 0.3} M${cx + r * 0.2} ${cy - r * 0.28} h${r * 0.3}" stroke="#2e241e" stroke-width="${r * 0.07}" stroke-linecap="round"/>
${eye(cx - r * 0.35)}${eye(cx + r * 0.35)}
<path d="M${cx} ${cy - r * 0.02} l-${r * 0.1} ${r * 0.3} h${r * 0.14}" stroke="${shade}" stroke-width="${r * 0.05}" fill="none"/>${mouth}${sweat}`;
}

function frame(inner: string, kids: boolean, bg: string): string {
  const floor = kids ? '' : '<defs><radialGradient id="vig" cx="50%" cy="45%" r="70%"><stop offset="60%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".55"/></radialGradient></defs>';
  return `<svg viewBox="0 0 400 260" xmlns="http://www.w3.org/2000/svg" class="fa-art ${kids ? 'kids' : 'adults'}" role="img">
${floor}<rect width="400" height="260" rx="${kids ? 24 : 8}" fill="${bg}"/>${inner}${kids ? '' : '<rect width="400" height="260" rx="8" fill="url(#vig)" pointer-events="none"/>'}</svg>`;
}

/**
 * Pasekmė paveiksle (pasirinkus žalingą veiksmą): ką būtent pablogino veiksmas.
 * Vaikams be tikroviško kraujo – tik ryškesnės spalvos ir ženklai.
 */
function harmLayer(key: string, id: string, kids: boolean): string {
  const pulse = '<animate attributeName="opacity" values="1;.35;1" dur="1.1s" repeatCount="indefinite"/>';
  const ring = (cx: number, cy: number, rr: number) => `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" stroke="#ff3b3b" stroke-width="4">${pulse}</circle>`;
  switch (key) {
    case 'burn':
      // Ranka labiau parausta, pūslės, karštis lieka
      return `<ellipse cx="290" cy="140" rx="30" ry="16" fill="#e8331c" transform="rotate(-20 290 140)" opacity=".9">${pulse}</ellipse>
<circle cx="284" cy="136" r="4" fill="#fff3d6"/><circle cx="296" cy="142" r="3" fill="#fff3d6"/>
<path d="M276 118 q6 -8 0 -16 M292 114 q6 -8 0 -16 M308 120 q6 -8 0 -16" stroke="#ff6a3a" stroke-width="3" fill="none">${pulse}</path>`;
    case 'nose':
      // Galva atlošta / gulima: kraujas teka į gerklę (rodyklė žemyn kaklu)
      return id === 'blow'
        ? `<path d="M200 118 q4 8 0 14 q-4 -6 0 -14" fill="#e0405a"/><path d="M190 122 q-8 10 -4 22 M210 122 q8 10 4 22" stroke="#e0405a" stroke-width="4" fill="none">${pulse}</path>`
        : `<path d="M200 112 C206 130 204 150 200 172" stroke="#c0182e" stroke-width="7" fill="none" stroke-linecap="round" stroke-dasharray="10 6">${pulse}</path>
<path d="M192 164 l8 12 l8 -12" fill="#c0182e"/><text x="222" y="170" font-size="15" font-weight="700" fill="#c0182e">į gerklę</text>`;
    case 'leg':
      return `<ellipse cx="250" cy="236" rx="95" ry="15" fill="#6a0505" opacity=".95"/><path d="M256 204 q14 -26 30 -30 M246 202 q4 -24 14 -36" stroke="#a00a0a" stroke-width="5" fill="none" stroke-linecap="round">${pulse}</path>`;
    case 'cpr':
      return `<rect x="120" y="160" width="190" height="45" rx="20" fill="#5a5a6a" opacity=".6"/><text x="150" y="130" fill="#ff8a8a" font-size="16" font-weight="700">Kraujas į smegenis nebeteka</text>${ring(210, 182, 30)}`;
    case 'choke':
      // Lūpos melsta, kąsnis giliau
      return `<path d="M186 104 q14 6 28 0" stroke="#4a6ad8" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="200" cy="128" r="7" fill="#f6c36a" stroke="#c08a2a"/>${ring(200, 120, 26)}`;
    case 'glass':
      return `<path d="M262 198 l8 -22 l6 24 Z" fill="#bfe8ff" stroke="#6ab" stroke-width="1.5"/>${kids ? '' : '<path d="M268 205 q-4 12 4 20" stroke="#8a0a0a" stroke-width="5" fill="none"/>'}${ring(268, 200, 22)}`;
    case 'seizure':
      return id === 'drink' || id === 'spoon'
        ? `<rect x="104" y="150" width="22" height="10" rx="3" fill="#9aa"/><text x="70" y="120" font-size="16" font-weight="700" fill="#ff5a5a">Užspringsta</text>${ring(115, 160, 28)}`
        : `<path d="M150 150 l-20 -20 M200 150 l0 -26 M250 150 l20 -20" stroke="#ff5a5a" stroke-width="5" stroke-linecap="round">${pulse}</path>${ring(200, 165, 60)}`;
    case 'drown':
      return `<path d="M0 120 q25 -10 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0" stroke="#bfe8ff" stroke-width="5" fill="none"/>${ring(250, 150, 40)}${id === 'jump' || id === 'wade' ? '<circle cx="140" cy="150" r="18" fill="#ffd3b0"/><path d="M125 160 l-12 -20 M155 160 l12 -20" stroke="#ffd3b0" stroke-width="6"/>' : ''}`;
    case 'electric':
      return `<path d="M300 40 l-20 40 h18 l-22 44" stroke="#ffd400" stroke-width="7" fill="none" stroke-linejoin="round">${pulse}</path>${ring(200, 120, 70)}`;
    case 'allergy':
      return `<ellipse cx="190" cy="98" rx="20" ry="9" fill="#b04a4a"/><g fill="#e05a5a"><circle cx="170" cy="135" r="6"/><circle cx="205" cy="150" r="7"/><circle cx="182" cy="172" r="6"/><circle cx="215" cy="128" r="5"/></g>${ring(190, 100, 30)}`;
    case 'chest':
      return `<ellipse cx="185" cy="150" rx="11" ry="16" fill="#7a0808"/><path d="M200 135 q20 -10 34 6 M200 160 q18 6 30 -2" stroke="#ff8a8a" stroke-width="3" fill="none">${pulse}</path>${ring(185, 150, 30)}`;
    default:
      return ring(200, 110, 60);
  }
}

/** Suaugusiųjų pasekmės sluoksnis prie situacijos požymio vietos (anchor). */
function adultHarm(key: string, id: string, [ax, ay]: [number, number]): string {
  const pulse = '<animate attributeName="opacity" values="1;.35;1" dur="1.1s" repeatCount="indefinite"/>';
  const ring = (rr: number) => `<circle cx="${ax}" cy="${ay}" r="${rr}" fill="none" stroke="#ff3b3b" stroke-width="4">${pulse}</circle>`;
  switch (key) {
    case 'leg':
      return `<ellipse cx="${ax + 6}" cy="${ay + 44}" rx="95" ry="14" fill="#6a0505" opacity=".95"/><path d="M${ax} ${ay - 6} q10 -26 26 -32 M${ax - 8} ${ay - 6} q2 -22 12 -34" stroke="#a00a0a" stroke-width="5" fill="none" stroke-linecap="round">${pulse}</path>${ring(26)}`;
    case 'glass':
      return id === 'pull'
        ? `<rect x="${ax + 40}" y="${ay + 40}" width="34" height="8" rx="2" fill="#222" transform="rotate(20 ${ax + 40} ${ay + 40})"/><ellipse cx="${ax}" cy="${ay + 4}" rx="20" ry="11" fill="#8a0a0a">${pulse}</ellipse><path d="M${ax} ${ay + 12} q-4 20 2 40" stroke="#8a0a0a" stroke-width="6" fill="none"/>`
        : `<path d="M${ax} ${ay + 10} q-4 18 2 34" stroke="#8a0a0a" stroke-width="5" fill="none"/>${ring(26)}`;
    case 'chest':
      return `<ellipse cx="${ax}" cy="${ay}" rx="10" ry="15" fill="#7a0808"/><path d="M${ax + 14} ${ay - 12} q20 -10 34 6 M${ax + 14} ${ay + 10} q18 6 30 -2" stroke="#ff8a8a" stroke-width="3" fill="none">${pulse}</path>${ring(30)}`;
    case 'cpr':
      return `<text x="110" y="120" fill="#ff8a8a" font-size="16" font-weight="700">Kraujas į smegenis nebeteka</text>${ring(30)}`;
    case 'choke':
      return `<circle cx="${ax}" cy="${ay + 26}" r="6" fill="#f6c36a" stroke="#c08a2a"/>${ring(30)}`;
    case 'seizure':
      return id === 'drink' || id === 'spoon'
        ? `<text x="${ax - 30}" y="${ay - 28}" font-size="16" font-weight="700" fill="#ff5a5a">Užspringsta</text>${ring(26)}`
        : `<path d="M${ax + 60} ${ay - 30} l-14 -14 M${ax + 110} ${ay - 34} l0 -20 M${ax + 160} ${ay - 30} l14 -14" stroke="#ff5a5a" stroke-width="5" stroke-linecap="round">${pulse}</path>${ring(30)}`;
    default:
      return ring(34);
  }
}

export function art(key: string, state: ArtState, kids: boolean, harmId = ''): string {
  if (!kids) {
    const a = adultScene(key, state === 'harm' ? 'worse' : state);
    if (a) return state === 'harm' ? a.svg.replace('</g></svg>', `</g><g class="harm">${adultHarm(key, harmId, a.anchor)}</g></svg>`) : a.svg;
  }
  if (state === 'harm') {
    const base = artInner(key, 'worse', kids);
    return base.replace('</svg>', `<g class="harm">${harmLayer(key, harmId, kids)}</g></svg>`);
  }
  return artInner(key, state, kids);
}

function artInner(key: string, state: ArtState, kids: boolean): string {
  const shirt = kids ? '#4fa3ff' : '#4a5560';
  const body = (x: number, y: number) => kids
    ? `<rect x="${x - 40}" y="${y}" width="80" height="90" rx="30" fill="${shirt}"/>`
    : `<path d="M${x - 46} ${y + 92} L${x - 46} ${y + 22} Q${x - 44} ${y + 4} ${x - 22} ${y} L${x + 22} ${y} Q${x + 44} ${y + 4} ${x + 46} ${y + 22} L${x + 46} ${y + 92} Z" fill="${shirt}"/>
<path d="M${x - 46} ${y + 24} L${x - 54} ${y + 80}" stroke="#3a444d" stroke-width="16" stroke-linecap="round"/><path d="M${x + 46} ${y + 24} L${x + 54} ${y + 80}" stroke="#3a444d" stroke-width="16" stroke-linecap="round"/>
<path d="M${x} ${y + 2} v88" stroke="#3a444d" stroke-width="1.5" opacity=".6"/>`;
  switch (key) {
    case 'burn': {
      const red = state === 'better' ? '#ffb39a' : state === 'worse' ? '#ff5a3a' : '#ff8a6a';
      const water = state === 'better' ? `<path d="M300 40 v120" stroke="#8fd3ff" stroke-width="14" stroke-linecap="round" opacity=".85"/><rect x="285" y="25" width="40" height="18" rx="6" fill="#aab4bc"/>` : `<rect x="285" y="25" width="40" height="18" rx="6" fill="#aab4bc"/>`;
      return frame(`${water}<rect x="40" y="190" width="120" height="40" rx="10" fill="#c9a27a"/><rect x="60" y="150" width="70" height="45" rx="8" fill="#9aa3ab"/><path d="M70 140 q5 -15 0 -25 M95 140 q5 -15 0 -25" stroke="#bbb" stroke-width="4" fill="none"/>
${body(210, 130)}${face(210, 95, 38, state, kids)}
<rect x="240" y="145" width="70" height="22" rx="11" fill="#ffd3b0" transform="rotate(-20 240 156)"/><ellipse cx="292" cy="140" rx="16" ry="9" fill="${red}" transform="rotate(-20 292 140)"/>`, kids, kids ? '#fff2cc' : '#1f262b');
    }
    case 'nose': {
      const drops = state === 'better' ? '' : `<path d="M200 118 q4 8 0 14 q-4 -6 0 -14" fill="#e0405a"/><path d="M207 130 q4 8 0 14 q-4 -6 0 -14" fill="#e0405a"/>${state === 'worse' ? '<path d="M196 138 q4 8 0 14 q-4 -6 0 -14" fill="#e0405a"/>' : ''}`;
      const tilt = state === 'worse' ? 'rotate(-18 200 140)' : state === 'better' ? 'rotate(12 200 140)' : '';
      return frame(`<g transform="${tilt}">${body(200, 140)}${face(200, 100, 40, state, kids)}${drops}</g>${state === 'better' ? '<text x="300" y="80" font-size="34">🤏</text>' : ''}`, kids, kids ? '#e6f7ff' : '#1f262b');
    }
    case 'seizure': {
      const shake = state === 'better' ? '' : `<path d="M110 120 l10 -10 l10 10 l10 -10 M270 120 l10 -10 l10 10 l10 -10" stroke="#ff8a00" stroke-width="4" fill="none"/>`;
      const lying = state === 'better'
        ? `<rect x="130" y="150" width="140" height="50" rx="25" fill="${shirt}"/>${face(110, 170, 30, 'ok', kids, true)}`
        : `<rect x="140" y="140" width="150" height="50" rx="25" fill="${shirt}"/>${face(115, 160, 30, state, kids, true)}`;
      const objs = state === 'better' ? '<rect x="330" y="200" width="40" height="30" rx="6" fill="#a0785a"/>' : '<rect x="210" y="200" width="40" height="30" rx="6" fill="#a0785a"/><rect x="60" y="205" width="30" height="25" rx="5" fill="#7a8a9a"/>';
      return frame(`<rect x="0" y="210" width="400" height="50" fill="${kids ? '#c8f0c0' : '#2a3036'}"/>${objs}${lying}${shake}${state === 'better' ? '<ellipse cx="110" cy="198" rx="40" ry="10" fill="#ffd27a"/>' : ''}`, kids, kids ? '#f3ecff' : '#1f262b');
    }
    case 'leg': {
      const stain = state === 'better' ? '#5a1010' : state === 'worse' ? '#8a0a0a' : '#7a0c0c';
      const pool = state === 'worse' ? '<ellipse cx="250" cy="235" rx="70" ry="12" fill="#5a0606" opacity=".9"/>' : state === 'ok' ? '<ellipse cx="250" cy="235" rx="40" ry="8" fill="#5a0606" opacity=".8"/>' : '';
      const tq = state === 'better' ? '<rect x="196" y="150" width="14" height="40" rx="3" fill="#2a2a2a" transform="rotate(-10 203 170)"/><text x="185" y="140" fill="#ffd27a" font-size="13">14:32</text>' : '';
      return frame(`<rect x="0" y="200" width="400" height="60" fill="#3a3f44"/>${pool}
<rect x="80" y="90" width="80" height="110" rx="20" fill="#4a5560"/>${face(120, 60, 32, state, false)}
<path d="M150 185 L300 205 L300 225 L150 210 Z" fill="#2f3a4a"/><ellipse cx="250" cy="212" rx="26" ry="14" fill="${stain}"/>${tq}
<rect x="300" y="200" width="30" height="28" rx="6" fill="#222"/>`, false, '#161b1f');
    }
    case 'cpr': {
      const chest = state === 'better' ? '<circle cx="210" cy="175" r="10" fill="#3fcf7a" opacity=".8"/>' : '';
      const aed = state === 'better' ? '<rect x="320" y="180" width="50" height="40" rx="6" fill="#2a8a3a"/><text x="332" y="206" fill="#fff" font-size="14" font-weight="700">AED</text>' : '';
      return frame(`<rect x="0" y="200" width="400" height="60" fill="#3a3f44"/>
<rect x="120" y="160" width="190" height="45" rx="20" fill="#6a4a5a"/>${face(95, 178, 28, state === 'better' ? 'ok' : 'worse', false, true)}${chest}${aed}
${state !== 'better' ? '<text x="140" y="140" fill="#9fb8c4" font-size="14" font-style="italic">…žiopt…</text>' : ''}`, false, '#161b1f');
    }
    case 'sugar': {
      return frame(`<rect x="0" y="200" width="400" height="60" fill="#3a3f44"/><rect x="250" y="120" width="110" height="80" rx="6" fill="#5a4a3a"/>
${body(170, 120)}${face(170, 85, 36, state, false)}
${state === 'better' ? '<rect x="240" y="100" width="30" height="20" rx="4" fill="#fff"/><text x="244" y="114" font-size="10" fill="#333">gliuk.</text>' : ''}`, false, '#161b1f');
    }
    case 'glass': {
      const glint = state === 'better' ? '' : '<path d="M262 198 l8 -16 l6 18 Z" fill="#bfe8ff" stroke="#6ab" stroke-width="1.5"/>';
      return frame(`<rect x="0" y="215" width="400" height="45" fill="${kids ? '#c8f0c0' : '#2a3036'}"/>${body(150, 110)}${face(150, 75, 34, state, kids)}
<rect x="170" y="190" width="110" height="24" rx="12" fill="${kids ? '#ffd3b0' : '#d9a88a'}"/>${glint}<path d="M320 220 l10 -8 l8 10 l-12 4 Z" fill="#9ad" opacity=".7"/>`, kids, kids ? '#e8fff0' : '#1f262b');
    }
    case 'choke': {
      return frame(`<rect x="60" y="185" width="280" height="14" rx="6" fill="#c9a27a"/>${body(200, 120)}${face(200, 82, 38, state, kids)}
${state === 'better' ? '' : '<path d="M185 125 q15 -8 30 0" stroke="#ffd3b0" stroke-width="12" stroke-linecap="round" fill="none"/>'}<circle cx="90" cy="178" r="10" fill="#f6c36a"/>`, kids, kids ? '#fff0f6' : '#1f262b');
    }
    case 'drown': {
      const y = state === 'worse' ? 150 : state === 'better' ? 120 : 135;
      return frame(`<rect x="0" y="130" width="400" height="130" fill="#4aa8e0"/><path d="M0 140 q25 -10 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0" stroke="#bfe8ff" stroke-width="4" fill="none"/>
<rect x="0" y="200" width="90" height="60" fill="#c9a27a"/>${face(250, y, 26, state, kids)}<path d="M215 ${y + 10} l-15 -25 M285 ${y + 10} l15 -25" stroke="#ffd3b0" stroke-width="8" stroke-linecap="round"/>
${state === 'better' ? `<circle cx="250" cy="${y + 30}" r="22" fill="none" stroke="#ff5a3a" stroke-width="10"/>` : ''}`, kids, kids ? '#dff4ff' : '#1f262b');
    }
    case 'chest': {
      return frame(`<rect x="0" y="200" width="400" height="60" fill="#3a3f44"/><rect x="110" y="110" width="110" height="100" rx="24" fill="#5a4a40"/>${face(165, 80, 32, state, false)}
<ellipse cx="185" cy="150" rx="7" ry="11" fill="#5a0606"/>${state !== 'better' ? '<path d="M200 140 q14 -6 24 4" stroke="#9fb8c4" stroke-width="2" fill="none" stroke-dasharray="3 3"/>' : ''}`, false, '#161b1f');
    }
    case 'stroke': {
      return frame(`<rect x="0" y="200" width="400" height="60" fill="#3a3f44"/>${body(200, 120)}<circle cx="200" cy="80" r="38" fill="#d9a88a"/>
<circle cx="186" cy="74" r="4" fill="#2a1a1a"/><circle cx="214" cy="${state === 'better' ? 74 : 78}" r="4" fill="#2a1a1a"/>
<path d="M184 98 Q200 ${state === 'better' ? 106 : 100} 216 ${state === 'better' ? 98 : 108}" stroke="#5a2a1a" stroke-width="3" fill="none"/>
<path d="M162 70 Q200 30 238 70 Q200 50 162 70Z" fill="#8a8a8a"/>`, false, '#161b1f');
    }
    case 'allergy': {
      const sw = state === 'worse' ? 1.25 : state === 'better' ? 1 : 1.12;
      return frame(`<rect x="0" y="200" width="400" height="60" fill="#3a3f44"/>${body(190, 120)}${face(190, 82, 36, state, false)}
<ellipse cx="190" cy="${98}" rx="${14 * sw}" ry="${6 * sw}" fill="#c06a6a"/>${state !== 'better' ? '<g fill="#e07a7a" opacity=".8"><circle cx="175" cy="140" r="4"/><circle cx="200" cy="155" r="5"/><circle cx="185" cy="170" r="4"/></g>' : ''}
<rect x="270" y="150" width="60" height="16" rx="8" fill="#f2b632"/><rect x="320" y="153" width="16" height="10" rx="3" fill="#2a6ad8"/>`, false, '#161b1f');
    }
    case 'poison': {
      return frame(`<rect x="0" y="215" width="400" height="45" fill="#c8f0c0"/>${body(150, 120)}${face(150, 85, 34, state, kids)}
<rect x="250" y="150" width="34" height="62" rx="8" fill="#7ac0ff"/><rect x="258" y="138" width="18" height="14" rx="3" fill="#e2455a"/><text x="256" y="190" font-size="20">⚠</text>`, kids, kids ? '#fffbe6' : '#1f262b');
    }
    case 'graze': case 'cut': case 'head': case 'electric': {
      const mark = key === 'graze' ? '<ellipse cx="235" cy="195" rx="14" ry="8" fill="#ff9a7a"/>' : key === 'cut' ? (state === 'better' ? '<rect x="250" y="150" width="30" height="18" rx="6" fill="#fff"/>' : '<path d="M255 158 l20 6" stroke="#e0405a" stroke-width="5" stroke-linecap="round"/>') : key === 'head' ? '<circle cx="225" cy="60" r="9" fill="#ff9a7a"/><text x="250" y="60" font-size="22">⚽</text>' : '<path d="M300 230 l20 -30 l-10 0 l20 -30" stroke="#ffcc00" stroke-width="5" fill="none"/><path d="M260 232 q40 -10 80 0" stroke="#333" stroke-width="5" fill="none"/>';
      return frame(`<rect x="0" y="215" width="400" height="45" fill="${kids ? '#c8f0c0' : '#2a3036'}"/>${body(200, 115)}${face(200, 80, 36, state, kids)}
<rect x="235" y="140" width="50" height="18" rx="9" fill="${kids ? '#ffd3b0' : '#d9a88a'}"/><rect x="185" y="200" width="60" height="16" rx="8" fill="${kids ? '#ffd3b0' : '#d9a88a'}"/>${mark}`, kids, kids ? '#fffbe6' : '#1f262b');
    }
    case 'heat': case 'finger': case 'chest2': {
      const extra = key === 'heat' ? '<circle cx="340" cy="45" r="26" fill="#ffcc33"/>' : key === 'finger' ? '<rect x="280" y="150" width="70" height="40" rx="6" fill="#7a8a9a"/><path d="M290 150 l50 -30" stroke="#ccc" stroke-width="6"/>' : '<path d="M180 135 q10 -10 20 0 q10 -10 20 0 q0 15 -20 25 q-20 -10 -20 -25" fill="#c0392b" opacity=".7"/>';
      return frame(`<rect x="0" y="200" width="400" height="60" fill="#3a3f44"/>${extra}${body(200, 115)}${face(200, 80, 36, state, false)}`, false, '#161b1f');
    }
    default:
      return frame(`${face(200, 120, 50, state, kids)}`, kids, kids ? '#fff2cc' : '#1f262b');
  }
}
