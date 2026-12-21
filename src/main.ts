import * as THREE from 'three';
import { GAME_NAME, VERSION } from './config';
import { HudStats } from './perf/HudStats';

const app = document.getElementById('app')!;
document.title = GAME_NAME;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0f12);
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.05, 50);
camera.position.set(0, 1.2, 2.2);
camera.lookAt(0, 0.9, 0);

scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x202020, 0.6));
const lamp = new THREE.SpotLight(0xffffff, 40, 6, Math.PI / 6, 0.5, 1.5);
lamp.position.set(0, 2.6, 0.3);
lamp.target.position.set(0, 0.9, 0);
scene.add(lamp, lamp.target);

const table = new THREE.Mesh(
  new THREE.BoxGeometry(0.7, 0.08, 2),
  new THREE.MeshStandardMaterial({ color: 0x2b4a5a, roughness: 0.6 }),
);
table.position.y = 0.85;
scene.add(table);

const stats = new HudStats(document.body);
(window as unknown as { __perf: HudStats }).__perf = stats;

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop(() => {
  renderer.render(scene, camera);
  stats.tick(renderer, `${GAME_NAME} ${VERSION}`);
});
