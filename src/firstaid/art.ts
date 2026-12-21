/**
 * Situacijų iliustracijos SVG (be failų). Vaikams – piešti personažai, ryškios spalvos, jokio tikroviško kraujo.
 * Suaugusiems – tamsesnė, tikroviškesnė stilistika. state: 'ok' | 'worse' | 'better'.
 */
export type ArtState = 'ok' | 'worse' | 'better';

function face(cx: number, cy: number, r: number, state: ArtState, kids: boolean, eyesClosed = false): string {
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

function frame(inner: string, kids: boolean, bg: string): string {
  return `<svg viewBox="0 0 400 260" xmlns="http://www.w3.org/2000/svg" class="fa-art ${kids ? 'kids' : 'adults'}" role="img">
<rect width="400" height="260" rx="${kids ? 24 : 8}" fill="${bg}"/>${inner}</svg>`;
}

export function art(key: string, state: ArtState, kids: boolean): string {
  const shirt = kids ? '#4fa3ff' : '#4a5560';
  const body = (x: number, y: number) => `<rect x="${x - 40}" y="${y}" width="80" height="90" rx="30" fill="${shirt}"/>`;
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
