import { WARNING } from './warning';

/**
 * Įėjimas: trys versijos. ?mode=vaikams | suaugusiems | chirurgams.
 * Chirurgų versija (Three.js, organų modeliai) įkeliama tik ją pasirinkus; vaikų versija jų neįkelia.
 */
type Mode = 'vaikams' | 'suaugusiems' | 'chirurgams';
const params = new URLSearchParams(location.search);
const SURGEON_PARAMS = ['room', 'seed', 'speed', 'q', 'autores'];

function modeFromUrl(): Mode | null {
  const m = params.get('mode');
  if (m === 'vaikams' || m === 'suaugusiems' || m === 'chirurgams') return m;
  if (SURGEON_PARAMS.some((p) => params.has(p))) return 'chirurgams';
  return null;
}

async function start(mode: Mode) {
  document.getElementById('picker')?.remove();
  const u = new URL(location.href);
  if (u.searchParams.get('mode') !== mode) {
    u.searchParams.set('mode', mode);
    history.replaceState(null, '', u.toString());
  }
  document.body.dataset.mode = mode;
  if (mode === 'chirurgams') await import('./surgeon');
  else {
    const fa = await import('./firstaid/app');
    fa.startFirstAid(mode);
  }
}

function picker() {
  const el = document.createElement('div');
  el.id = 'picker';
  el.innerHTML = `
  <div class="pick-wrap">
    <h1>Skalpelis</h1>
    <p class="pick-sub">Pasirinkite versiją</p>
    <div class="pick-cards">
      <a class="pick-card kids" href="?mode=vaikams" data-mode="vaikams">
        <span class="pick-emoji">🧒</span><b>Vaikams</b><span>„Pagalbininkai“ · 7–12 metų · pirmoji pagalba, ko nedaryti</span>
      </a>
      <a class="pick-card adults" href="?mode=suaugusiems" data-mode="suaugusiems">
        <span class="pick-emoji">🩹</span><b>Suaugusiems</b><span>„Pirmas šalia“ · pirmoji pagalba prieš atvykstant greitajai</span>
      </a>
      <a class="pick-card surgeons" href="?mode=chirurgams" data-mode="chirurgams">
        <span class="pick-emoji">🩺</span><b>Chirurgams</b><span>3D operacija „Peilis kepenyse“, dvikova</span>
      </a>
    </div>
    <p class="pick-warn"><b>Įspėjimas.</b> ${WARNING}</p>
  </div>`;
  document.body.appendChild(el);
  el.querySelectorAll<HTMLAnchorElement>('a[data-mode]').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      void start(a.dataset.mode as Mode);
    }),
  );
}

const m = modeFromUrl();
if (m) void start(m);
else picker();
