import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { QualityLevel } from '../perf/Quality';

/**
 * Vaizdo apdorojimas pagal kokybę (T25.1):
 *  - low: be apdorojimo (tiesiai į ekraną, spalvų atvaizdavimas – renderer);
 *  - medium: HDR taikinys, šešėliai tarp organų (AO) pusine raiška, SMAA;
 *  - high: AO pilna raiška, švelnus švytėjimas ant šlapių paviršių, SMAA.
 * AO – savas, tik iš gylio (normalės atkuriamos iš gylio), su gyliui jautriu suliejimu.
 */

const AO_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const VIEWPOS = /* glsl */ `
uniform sampler2D tDepth;
uniform mat4 projInv;
vec3 viewPos(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 v = projInv * c;
  return v.xyz / v.w;
}`;

const AO_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec2 texel;
uniform float radius;
uniform float intensity;
uniform float projScale;
uniform int samples;
${VIEWPOS}
vec3 normalAt(vec2 uv, vec3 p) {
  // Iš dviejų kaimynų pasirenkamas artimesnis (kraštuose nesusilieja skirtingi paviršiai)
  vec3 r = viewPos(uv + vec2(texel.x, 0.0)), l = viewPos(uv - vec2(texel.x, 0.0));
  vec3 t = viewPos(uv + vec2(0.0, texel.y)), b = viewPos(uv - vec2(0.0, texel.y));
  vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l;
  vec3 dy = abs(t.z - p.z) < abs(p.z - b.z) ? t - p : p - b;
  return normalize(cross(dx, dy));
}
// 4×4 Bayer plytelė: sukimo kampas kartojasi kas 4 pikselius, o 4×4 suliejimas jį visiškai panaikina (be tinklelio rašto)
float bayer4(vec2 px) {
  vec2 p = mod(floor(px), 4.0);
  int i = int(p.x) + int(p.y) * 4;
  float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (m[i] + 0.5) / 16.0;
}
void main() {
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.9999) { gl_FragColor = vec4(1.0); return; }
  vec3 p = viewPos(vUv);
  vec3 n = normalAt(vUv, p);
  float rs = radius * projScale / max(0.05, -p.z); // spindulys ekrano dalimis
  float ang = bayer4(gl_FragCoord.xy) * 6.2831853;
  float occ = 0.0;
  for (int i = 0; i < 16; i++) {
    if (i >= samples) break;
    float f = (float(i) + 0.5) / float(samples);
    float a = ang + float(i) * 2.399963;
    vec2 off = vec2(cos(a), sin(a)) * rs * sqrt(f);
    vec3 q = viewPos(vUv + off);
    vec3 v = q - p;
    float dist = length(v);
    float w = 1.0 - smoothstep(radius, radius * 2.5, dist);
    occ += max(0.0, dot(n, v) / (dist + 1e-4) - 0.08) * w;
  }
  float ao = clamp(1.0 - intensity * occ / float(samples), 0.0, 1.0);
  gl_FragColor = vec4(ao, ao, ao, 1.0);
}`;

const COMPOSITE_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tAO;
uniform vec2 aoTexel;
${VIEWPOS}
void main() {
  vec4 col = texture2D(tColor, vUv);
  float z0 = viewPos(vUv).z;
  float sum = 0.0, wsum = 0.0;
  // 4×4 (lygiai viena triukšmo plytelė) – raštas susividurkina
  for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) {
    vec2 uv = vUv + (vec2(float(x), float(y)) + 0.5) * aoTexel;
    float dz = abs(viewPos(uv).z - z0);
    float w = 1.0 / (1.0 + dz * 400.0);
    sum += texture2D(tAO, uv).r * w;
    wsum += w;
  }
  float ao = sum / wsum;
  gl_FragColor = vec4(col.rgb * ao, col.a);
}`;

const P = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);

class DepthAOPass extends Pass {
  private readonly aoRT: THREE.WebGLRenderTarget;
  private readonly aoMat: THREE.ShaderMaterial;
  private readonly compMat: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();
  private w = 1;
  private h = 1;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly scale: number, samples: number) {
    super();
    this.aoRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false });
    const common = { tDepth: { value: null as THREE.Texture | null }, projInv: { value: new THREE.Matrix4() } };
    this.aoMat = new THREE.ShaderMaterial({
      vertexShader: AO_VERT,
      fragmentShader: AO_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: { ...common, texel: { value: new THREE.Vector2() }, radius: { value: Number(P.get('aor')) || 0.025 }, intensity: { value: Number(P.get('ao')) || 2.0 }, projScale: { value: 1 }, samples: { value: samples } },
    });
    this.compMat = new THREE.ShaderMaterial({
      vertexShader: AO_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: { ...THREE.UniformsUtils.clone(common), tColor: { value: null }, tAO: { value: this.aoRT.texture }, aoTexel: { value: new THREE.Vector2() } },
    });
  }

  get target(): THREE.WebGLRenderTarget { return this.aoRT; }

  override setSize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const aw = Math.max(1, Math.round(w * this.scale)), ah = Math.max(1, Math.round(h * this.scale));
    this.aoRT.setSize(aw, ah);
    this.aoMat.uniforms.texel!.value.set(1 / w, 1 / h);
    this.compMat.uniforms.aoTexel!.value.set(1 / aw, 1 / ah);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const depth = readBuffer.depthTexture;
    if (!depth) return;
    const inv = this.camera.projectionMatrixInverse;
    // Spindulio perskaičiavimas į ekrano dalis: proj[1][1] / 2 (aukščio kryptimi)
    this.aoMat.uniforms.projScale!.value = this.camera.projectionMatrix.elements[5]! * 0.5;
    this.aoMat.uniforms.tDepth!.value = depth;
    this.aoMat.uniforms.projInv!.value.copy(inv);
    this.compMat.uniforms.tDepth!.value = depth;
    this.compMat.uniforms.projInv!.value.copy(inv);
    this.compMat.uniforms.tColor!.value = readBuffer.texture;
    renderer.setRenderTarget(this.aoRT);
    this.quad.material = this.aoMat;
    this.quad.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.material = this.compMat;
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.aoRT.dispose();
    this.aoMat.dispose();
    this.compMat.dispose();
    this.quad.dispose();
  }
}

export class PostFX {
  private composer: EffectComposer | null = null;
  private ao: DepthAOPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private smaa: SMAAPass | null = null;
  readonly enabled: boolean;

  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, readonly quality: QualityLevel) {
    this.enabled = quality !== 'low' && new URLSearchParams(location.search).get('post') !== '0';
    if (!this.enabled) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
    rt.depthTexture = new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType);
    const c = (this.composer = new EffectComposer(renderer, rt));
    c.addPass(new RenderPass(scene, camera));
    this.ao = new DepthAOPass(camera, quality === 'high' ? 1 : 0.5, quality === 'high' ? 12 : 8);
    c.addPass(this.ao);
    if (quality === 'high') {
      // Tik šviesiausi atspindžiai (šlapi audiniai, plienas) – virš 1 HDR vertės
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), Number(P.get('bs')) || 0.08, Number(P.get('br')) || 0, Number(P.get('bt')) || 8);
      c.addPass(this.bloom);
    }
    this.smaa = new SMAAPass();
    c.addPass(this.smaa);
    c.addPass(new OutputPass());
  }

  setSize(w: number, h: number): void {
    if (!this.composer) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(scene, camera);
  }

  /** Taikinys, į kurį piešiama scena (šeiderių išankstiniam kompiliavimui), arba null – tiesiai į ekraną. */
  warmTarget(): THREE.WebGLRenderTarget | null {
    return this.composer ? this.composer.renderTarget1 : null;
  }

  /** Apdorojimo taikiniai (atminties įverčiui). */
  targets(): THREE.RenderTarget[] {
    if (!this.composer) return [];
    const t: THREE.RenderTarget[] = [this.composer.renderTarget1, this.composer.renderTarget2];
    if (this.ao) t.push(this.ao.target);
    const b = this.bloom as unknown as { renderTargetsHorizontal?: THREE.RenderTarget[]; renderTargetsVertical?: THREE.RenderTarget[]; renderTargetBright?: THREE.RenderTarget } | null;
    if (b) t.push(...(b.renderTargetsHorizontal ?? []), ...(b.renderTargetsVertical ?? []), ...(b.renderTargetBright ? [b.renderTargetBright] : []));
    return t;
  }
}
