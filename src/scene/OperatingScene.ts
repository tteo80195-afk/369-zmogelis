import * as THREE from 'three';
import type { Snapshot } from '../game/engine';
import { hitPoint, type StabPoint } from '../game/stab';
import type { TargetId } from '../game/data';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { tissue, TISSUE, setWetness } from './textures';
import { freshnessStep, soakLevel, wetTarget } from './blood';
import { breath, heartbeat } from './motion';
import { SKIN_TONES, type Patient } from '../game/patient';
import { buildRoom, ROOM_STYLE, type RoomVariant } from './room';
import { buildInstrument, setGloveBlood } from './instruments';
import { STEEL } from './materials';
import { buildBalfour, buildGauzeFix, buildKnife, buildSternal, spongeGeometry, spongeMaterial } from './props';
import { mergeStatic } from './merge';
import { SoftDeformer } from './deform';
import { addWoundCut, setWound, WoundEdges, type WoundShape } from './wound';
import type { ToolId } from '../game/data';
import { TOOLS } from '../game/data';

/**
 * Operacinė iš paprastų formų (laikini modeliai, žr. ASSETS.md).
 * Pacientas guli aukštielninkas: galva −z, kojos +z. Kamera iš kojų pusės, todėl
 * paciento dešinė (kepenys) yra ekrano kairėje.
 */
export class OperatingScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly targets: THREE.Object3D[] = [];
  private readonly byId = new Map<TargetId, THREE.Object3D[]>();
  private readonly highlighted = new Set<THREE.Mesh>();
  private readonly ray = new THREE.Raycaster();

  // Būsenai priklausomi objektai
  private readonly skinClosed: THREE.Mesh;
  private readonly woundEdges: THREE.Group;
  private readonly wound: WoundEdges;
  private torso!: THREE.Mesh;
  private tableTop!: THREE.Mesh;
  private heightGrid: Float32Array | null = null;
  /** 1 – tinklelio taške yra oda (0 – už kūno ribų). */
  private skinMask: Uint8Array | null = null;
  private drapeUnder: THREE.Mesh | null = null;
  private woundShapeKey = '';
  private readonly peritoneum: THREE.Mesh;
  private readonly cavity: THREE.Group;
  private readonly bloodPool: THREE.Mesh;
  private readonly bloodMat: THREE.MeshStandardMaterial;
  private readonly knife: THREE.Group;
  private readonly knifeFix: THREE.Object3D;
  private readonly packs = new Map<TargetId, THREE.Mesh>();
  private readonly liverPacks: THREE.Group;
  private readonly retractor: THREE.Group;
  private readonly pringleClamp: THREE.Object3D;
  private readonly hands: THREE.Group;
  private readonly balloon: THREE.Mesh;
  private readonly sutures: THREE.Group;
  private readonly falciformMesh: THREE.Mesh;
  private readonly secondaryMark: THREE.Mesh;
  private readonly fascia: THREE.Mesh;
  private readonly staples: THREE.Group;
  private readonly npwt: THREE.Mesh;
  private readonly bleedSpot: THREE.Mesh;
  private gentle = false;
  private readonly incisionBand: THREE.Mesh;
  private readonly cutLine: THREE.Mesh;
  private woundOpen = 0;
  private woundOn = false;
  private fasciaShut = false;
  // Kraujo dalelės (iš anksto sukurtos, ne žaidimo cikle)
  private readonly drops: THREE.InstancedMesh;
  private readonly dropPos = new Float32Array(240 * 3);
  private readonly dropVel = new Float32Array(240 * 3);
  private readonly dropLife = new Float32Array(240);
  private dropNext = 0;
  private emitAcc = 0;
  private poolMl = 0;
  private lastSuctionSeen = -1;
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpC = new THREE.Color();
  private incisionExtent = 1;
  private torsoMat!: THREE.MeshPhysicalMaterial;
  private readonly windowPlanes = [
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), -0.14),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -0.14),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), -0.47),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.03),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.0),
  ];
  private t = 0;
  private lastSnap: Snapshot | null = null;
  private camGoal = CAM_WIDE;
  private held: THREE.Group | null = null;
  private heldId: ToolId | null = null;
  private heldRot = 0;
  private dip = 0;
  private readonly heldPos = new THREE.Vector3(0.2, 1.15, -0.1);
  private readonly heldGoal = new THREE.Vector3(0.2, 1.15, -0.1);
  private assistantModel: THREE.Group | null = null;
  private assistantId: ToolId | null = null;
  private readonly instrumentCache = new Map<ToolId, THREE.Group>();
  private readonly heldCache = new Map<ToolId, THREE.Group>();
  private readonly assistCache = new Map<ToolId, THREE.Group>();
  private readonly camLook = CAM_WIDE.look.clone();

  constructor(aspect: number) {
    const s = this.scene;
    s.background = new THREE.Color(0x0a1014);
    s.fog = new THREE.Fog(0x0a1014, 4, 9);
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.05, 30);
    this.camera.position.copy(CAM_WIDE.pos);
    this.camera.lookAt(CAM_WIDE.look);

    // Šviesa: operacinė lempa ir tamsesnis kambarys
    s.add(new THREE.HemisphereLight(0x9fb8c8, 0x1a1410, 0.35));
    const lamp = new THREE.SpotLight(0xfff6e8, 11, 5, Math.PI / 7, 0.6, 1.2);
    lamp.position.set(0.15, 2.7, 0.25);
    lamp.target.position.set(0, 1, -0.1);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.bias = -0.0005;
    s.add(lamp, lamp.target);
    const fill = new THREE.DirectionalLight(0xbcd4ff, 0.4);
    fill.position.set(-2, 3, 2);
    s.add(fill);
    this.lamp = lamp;
    this.fill = fill;

    // Operacinė: grindys, sienos, įranga
    const steel = STEEL; // T27: bendras šlifuoto plieno rinkinys
    this.room = mergeStatic(buildRoom(steel));
    s.add(this.room);
    const tableTop = (this.tableTop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 2.1), new THREE.MeshStandardMaterial({ color: 0x23323a, roughness: 0.7 })));
    tableTop.position.set(0, 0.84, -0.2);
    tableTop.receiveShadow = true;
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.8, 16), steel);
    column.position.set(0, 0.42, -0.2);
    s.add(tableTop, column);

    // Apklotai (žali)
    const drapeMat = new THREE.MeshStandardMaterial({ color: 0x1f5248, roughness: 0.95 });
    // Apklotas: vienas lakštas su anga operaciniam laukui, pakeltas virš odos ir nusileidžiantis link stalo kraštų
    const drape = new THREE.Mesh(drapeGeometry(0.135, -0.43, -0.01), new THREE.MeshStandardMaterial({ color: 0x1f5248, roughness: 0.95, side: THREE.DoubleSide }));
    drape.receiveShadow = true;
    drape.castShadow = true;
    this.drape = drape;
    s.add(drape);


    // Kūnas
    // Pilvo langas: atvėrus pilvą kūno paviršius šioje dėžėje nepiešiamas (clipIntersection).
    const skinMat = tissue(TISSUE.skin).clone();
    skinMat.side = THREE.DoubleSide;
    addWoundCut(skinMat);
    // T33: oda piešiama tik operacinio lauko dėžėje (anga + paraštė, visa kita po apklotu) – nukirsti kūno kraštai
    // (šonai ties stalu, klubai, kaklas) niekada nesimato
    {
      const prev = skinMat.onBeforeCompile;
      skinMat.onBeforeCompile = (sh, r) => {
        prev.call(skinMat, sh, r);
        sh.uniforms.uSkinBox = OperatingScene.skinBox;
        sh.fragmentShader = sh.fragmentShader
          .replace('uniform vec4 uWound;', 'uniform vec4 uWound;\nuniform vec4 uSkinBox;')
          .replace('void main() {', 'void main() {\n  if (uSkinBox.w > 0.5 && (abs(vWoundPos.x) > uSkinBox.x || vWoundPos.z < uSkinBox.y || vWoundPos.z > uSkinBox.z)) discard;');
      };
      skinMat.customProgramCacheKey = () => 'wound-cut-skinbox';
    }
    this.torsoMat = skinMat;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.75, 8, 24), skinMat);
    torso.customDepthMaterial = this.woundDepthMat();
    this.torso = torso;
    torso.rotation.x = Math.PI / 2;
    torso.scale.set(1.05, 1, 0.62);
    torso.position.set(0, 0.97, -0.2);
    torso.castShadow = true;
    torso.receiveShadow = true;
    s.add(torso);

    // Odos vidurio linija (pjūvio vieta)
    this.skinClosed = new THREE.Mesh(
      new THREE.BoxGeometry(0.004, 0.002, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x4a2a6a, roughness: 0.8 }),
    );
    this.skinClosed.position.set(0, 1.078, -0.22);
    this.addTarget(this.skinClosed, 'skin');
    // Platesnė nematoma juosta aplink pjūvio liniją, kad skalpelį būtų lengva vesti
    this.incisionBand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.01, 0.48), new THREE.MeshBasicMaterial({ visible: false }));
    this.incisionBand.position.set(0, 1.075, -0.22);
    this.addTarget(this.incisionBand, 'skin');
    this.cutLine = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.003, 1), new THREE.MeshStandardMaterial({ color: 0x8a0a0a, roughness: 0.2 }));
    this.cutLine.position.set(0, 1.08, -0.22);
    this.cutLine.visible = false;
    s.add(this.cutLine);

    // Atverta žaizda: kraštai ir ertmė
    this.wound = new WoundEdges((x, z) => this.heightAt(x, z));
    this.woundEdges = this.wound.group;
    s.add(this.woundEdges);

    // Pilvaplėvė ir fascija: elipsės po oda (dydis pagal žaizdą)
    const disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
    this.peritoneum = new THREE.Mesh(disc, tissue(TISSUE.peritoneum));
    this.peritoneum.position.set(0, 1.04, -0.22);
    this.addTarget(this.peritoneum, 'peritoneum');

    this.fascia = new THREE.Mesh(disc, new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.4 }));
    this.fascia.position.set(0, 1.045, -0.22);
    this.addTarget(this.fascia, 'fascia');

    this.cavity = new THREE.Group();
    s.add(this.cavity);
    const cavityBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.29, 0.2, 0.52),
      (() => { const m = tissue(TISSUE.cavity).clone(); m.side = THREE.BackSide; return m; })(),
    );
    cavityBox.position.set(0, 0.96, -0.22);
    this.cavity.add(cavityBox);
    const cavityHit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.01, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    cavityHit.position.set(0, 0.955, -0.22);
    this.cavity.add(cavityHit);
    this.addTarget(cavityHit, 'abdomen', false);


    // Diafragma
    const diaphragm = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 12, 0, Math.PI * 2, 0, Math.PI / 3), tissue(TISSUE.diaphragm));
    diaphragm.scale.set(0.9, 0.35, 0.4);
    diaphragm.rotation.x = -Math.PI / 2.2;
    diaphragm.position.set(0, 1.0, -0.47);
    this.cavityTarget(diaphragm, 'diaphragm');

    // Kepenys (paciento dešinė = ekrano kairė)
    const liver = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 20), tissue(TISSUE.liver));
    liver.scale.set(1.25, 0.42, 0.9);
    liver.position.set(-0.06, 1.02, -0.32);
    this.cavityTarget(liver, 'liver');

    this.falciformMesh = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.03, 0.1), tissue(TISSUE.ligament));
    this.falciformMesh.position.set(0.01, 1.05, -0.34);
    this.cavityTarget(this.falciformMesh, 'falciform');

    const gall = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 12), tissue(TISSUE.gallbladder));
    gall.scale.set(1, 0.7, 1.6);
    gall.position.set(-0.03, 1.005, -0.28);
    this.cavityTarget(gall, 'gallbladder');

    const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 12), tissue(TISSUE.ligament));
    hd.rotation.z = Math.PI / 2.4;
    hd.position.set(0.0, 1.0, -0.27);
    this.cavityTarget(hd, 'hepatoduodenal');

    const stomach = new THREE.Mesh(new THREE.SphereGeometry(0.07, 24, 16), tissue(TISSUE.stomach));
    stomach.scale.set(1.1, 0.5, 0.9);
    stomach.position.set(0.08, 1.005, -0.33);
    this.cavityTarget(stomach, 'stomach');

    const duo = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 10, 24, Math.PI * 1.3), tissue(TISSUE.bowel));
    duo.rotation.x = -Math.PI / 2;
    duo.position.set(0.03, 0.99, -0.22);
    this.cavityTarget(duo, 'duodenum');

    const kidney = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), tissue(TISSUE.kidney));
    kidney.scale.set(0.8, 0.6, 1.4);
    kidney.position.set(-0.1, 0.975, -0.2);
    this.cavityTarget(kidney, 'kidney');

    const bowel = new THREE.Group();
    const bowelMat = tissue(TISSUE.bowel);
    for (let i = 0; i < 7; i++) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.013, 10, 20), bowelMat);
      loop.rotation.x = -Math.PI / 2 + (i % 2) * 0.4;
      loop.position.set(((i % 3) - 1) * 0.07, 0.99, -0.14 + Math.floor(i / 3) * 0.07);
      bowel.add(loop);
    }
    this.cavityTarget(bowel, 'bowel');

    // Kvadrantų zonos (servetėlėms)
    const quadPos: [TargetId, number, number][] = [
      ['quad_RUQ', -0.1, -0.3], ['quad_LUQ', 0.1, -0.3], ['quad_RLQ', -0.1, -0.08], ['quad_LLQ', 0.1, -0.08], ['pelvis', 0, 0.0],
    ];
    // Pilvo servetėlė (T27): susiraukšlėjęs audinys su rentgeno juostele, kiekviena – sava medžiagos kopija (prisigeria atskirai)
    for (const [id, x, z] of quadPos) {
      const zone = new THREE.Mesh(
        new THREE.CircleGeometry(0.035, 20),
        // T27: nematoma paspaudimo zona (žydri pusskaidriai diskai dengė organus pienine plėvele)
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      zone.rotation.x = -Math.PI / 2;
      zone.position.set(x, 1.055, z);
      this.cavityTarget(zone, id);
      const pack = new THREE.Mesh(spongeGeometry(Math.round((x + 1) * 10 + z * 7)), spongeMaterial());
      pack.position.set(x, 1.04, z);
      pack.rotation.y = x * 4 + z * 3;
      pack.visible = false;
      this.cavity.add(pack);
      this.packs.set(id, pack);
    }

    this.liverPacks = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(spongeGeometry(11 + i), spongeMaterial());
      p.position.set(-0.1 + i * 0.04, 1.06, -0.35);
      p.rotation.y = i * 0.3;
      this.liverPacks.add(p);
    }
    this.cavity.add(this.liverPacks);

    // Kraujas
    this.bloodMat = new THREE.MeshPhysicalMaterial({ color: 0x3a0000, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85 });
    this.bloodPool = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.002, 0.5), this.bloodMat);
    this.bloodPool.position.set(0, 0.94, -0.22);
    this.cavity.add(this.bloodPool);
    this.bleedSpot = new THREE.Mesh(new THREE.SphereGeometry(0.007, 12, 8), new THREE.MeshStandardMaterial({ color: 0xa00000, emissive: 0x400000, roughness: 0.1 }));
    this.bleedSpot.position.set(-0.09, 1.045, -0.36);
    this.cavity.add(this.bleedSpot);

    // Kraujo lašai
    this.drops = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.0035, 6, 4),
      new THREE.MeshPhysicalMaterial({ roughness: 0.05, clearcoat: 1 }),
      240,
    );
    this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.drops.frustumCulled = false;
    for (let i = 0; i < 240; i++) {
      this.drops.setMatrixAt(i, this.tmpM.makeScale(0, 0, 0));
      this.drops.setColorAt(i, this.tmpC.set(0x6a0000));
    }
    this.cavity.add(this.drops);

    // Peilis dešinėje pašonėje
    // Peilis (T27): ašmenys su galąstu kraštu, antdėklas su kniedėmis, rankena (props.ts)
    this.knife = buildKnife();
    this.knife.position.set(-0.12, 1.07, -0.36);
    this.knife.rotation.z = 0.55;
    this.addTarget(this.knife, 'knife');
    // Peilio tvirtinimas: marlės ritinėliai abipus peilio ir pleistras (ne „spurga“)
    this.knifeFix = buildGauzeFix();
    this.knifeFix.rotation.x = -Math.PI / 2;
    this.knifeFix.position.set(-0.12, 1.075, -0.36);
    s.add(this.knifeFix);

    // Balfour skėtiklis (T27): rėmas, vielinės šoninės mentės, lenkta vidurinė mentė, sparnuotos veržlės (props.ts)
    this.retractor = new THREE.Group();
    this.retractor.add(buildBalfour(OperatingScene.LINE_Z0, OperatingScene.LINE_Z1, 0.13, 1.115));
    s.add(this.retractor);

    // Kraujagyslinis spaustukas ant kepenų ir dvylikapirštės raiščio: žnyplės ant raiščio, žiedai į kojų pusę
    this.pringleClamp = buildInstrument('vascular');
    this.pringleClamp.rotation.set(-Math.PI / 2 + 0.35, 0, Math.PI + 0.5);
    this.pringleClamp.position.set(0.0, 1.015, -0.27);
    this.cavity.add(this.pringleClamp);

    this.hands = new THREE.Group();
    for (const sx of [-1, 1]) {
      const h = buildInstrument('hands');
      h.scale.setScalar(1.15);
      h.rotation.set(-1.25, 0, sx * 1.2);
      h.position.set(-0.05 + sx * 0.085, 1.07, -0.36);
      this.hands.add(h);
    }
    s.add(this.hands);

    this.balloon = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), new THREE.MeshStandardMaterial({ color: 0xeedd66, roughness: 0.3 }));
    this.balloon.position.set(-0.09, 1.045, -0.36);
    this.cavity.add(this.balloon);

    this.sutures = new THREE.Group();
    const sutMat = new THREE.MeshStandardMaterial({ color: 0x3050c0 });
    for (let i = 0; i < 4; i++) {
      const st = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0015, 6, 12), sutMat);
      st.position.set(-0.105 + i * 0.012, 1.048, -0.36);
      st.rotation.y = Math.PI / 2;
      this.sutures.add(st);
    }
    this.cavity.add(this.sutures);

    this.secondaryMark = new THREE.Mesh(new THREE.SphereGeometry(0.01, 10, 8), new THREE.MeshStandardMaterial({ color: 0x5a3a10, emissive: 0x201000 }));
    this.cavity.add(this.secondaryMark);

    this.staples = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.004), steel);
      st.position.set(0, 1.082, -0.44 + i * 0.048);
      this.staples.add(st);
    }
    s.add(this.staples);

    this.npwt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.55), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.9 }));
    this.npwt.position.set(0, 1.08, -0.22);
    s.add(this.npwt);

    // Instrumentų stalas
    const mayo = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.35), steel);
    mayo.position.set(0.7, 1.05, 0.25);
    s.add(mayo);

    this.applySnapshot(null);
  }

  private woundDepthMat(): THREE.MeshDepthMaterial {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    addWoundCut(m);
    return m;
  }

  /** Odos paviršiaus aukštis (y) taške x, z. */
  /** Odos aukštis arba NaN, jei taške odos nėra (apklotui). */
  skinOrNaN(x: number, z: number): number {
    const m = this.skinMask;
    if (!m) return this.heightAt(x, z);
    const i = Math.round((x - HG_X0) / HG_DX), j = Math.round((z - HG_Z0) / HG_DZ);
    if (i < 0 || j < 0 || i >= HG_NX || j >= HG_NZ || !m[j * HG_NX + i]) return NaN;
    return this.heightAt(x, z);
  }

  heightAt(x: number, z: number): number {
    return this.sampleGrid(this.heightGrid, x, z);
  }

  private sampleGrid(g: Float32Array | null, x: number, z: number): number {
    if (!g) return 0.97 + 0.105 * Math.sqrt(Math.max(0, 1 - (x / 0.18) ** 2));
    const fx = Math.max(0, Math.min(HG_NX - 1.001, (x - HG_X0) / HG_DX));
    const fz = Math.max(0, Math.min(HG_NZ - 1.001, (z - HG_Z0) / HG_DZ));
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const v = (a: number, b: number) => g[b * HG_NX + a]!;
    return (v(i, j) * (1 - tx) + v(i + 1, j) * tx) * (1 - tz) + (v(i, j + 1) * (1 - tx) + v(i + 1, j + 1) * tx) * tz;
  }

  /** Atlaso oda pakeičia kapsulę: aukščių tinklelis, stalo aukštis, žymių vietos. */
  private skinMesh: THREE.Mesh | null = null;
  private useSkin(mesh: THREE.Mesh): void {
    this.skinMesh = mesh;
    mesh.customDepthMaterial = this.woundDepthMat();
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.torso.visible = false;
    mesh.updateMatrixWorld(true);
    const grid = new Float32Array(HG_NX * HG_NZ);
    const mask = new Uint8Array(HG_NX * HG_NZ);
    const rc = new THREE.Raycaster();
    for (let j = 0; j < HG_NZ; j++) {
      for (let i = 0; i < HG_NX; i++) {
        const x = HG_X0 + i * HG_DX, z = HG_Z0 + j * HG_DZ;
        rc.set(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
        const h = rc.intersectObject(mesh, false)[0];
        grid[j * HG_NX + i] = h ? h.point.y : 1.0;
        mask[j * HG_NX + i] = h ? 1 : 0;
      }
    }
    this.heightGrid = grid;
    this.skinMask = mask;
    // T32: originalai kūno formai keisti (be naujų spindulių – analitiškai)
    this.gridOrig = grid.slice();
    this.maskOrig = mask.slice();
    this.skinOrig = (mesh.geometry.getAttribute('position').array as Float32Array).slice();
    const box = new THREE.Box3().setFromObject(mesh);
    this.tableTop.position.y = box.min.y - 0.03;
    // T33: apklotas guli ant kūno (nuo kaklo iki kojų), užuolaida ties kaklu, rankos ant lentų
    this.drape.geometry.dispose();
    this.drape.geometry = this.buildDrape();
    this.buildAnesthesiaCorner();
    // Pjūvio linija, juosta ir vedamas pjūvis seka odos paviršių visu ilgiu
    this.fitIncisionToSkin();
    const ym = this.heightAt(0, -0.22);
    this.staples.position.y = ym - 1.082 + 0.003;
    this.npwt.position.y = ym + 0.008;
    const yk = this.heightAt(-0.095, -0.33);
    this.knife.position.set(-0.095, yk + 0.003, -0.33);
    this.knifeFix.position.set(-0.095, yk + 0.006, -0.33);
    this.woundShapeKey = '';
  }

  // ---------- T32: kūno forma pagal masę, ūgį ir lytį ----------
  private gridOrig: Float32Array | null = null;
  private maskOrig: Uint8Array | null = null;
  private skinOrig: Float32Array | null = null;
  private bodyB = 0;
  private bodyFem = false;
  private bodyKey = '';
  private static gauss(v: number, c: number, w: number): number { return Math.exp(-(((v - c) / w) ** 2)); }
  /** Pločio daugiklis tame kūno lygyje (z). */
  private bodySx(z: number): number {
    let sx = 1 + 0.2 * this.bodyB;
    // T36: moters liemuo siauresnis ties juosmeniu, klubai platesni (klubų ir juosmens santykis ≥ 1,15)
    if (this.bodyFem) sx *= 1 - 0.07 * OperatingScene.gauss(z, -0.18, 0.08) + 0.1 * OperatingScene.gauss(z, 0.03, 0.08);
    return sx;
  }
  /** Naujas odos taško aukštis iš originalaus taško (x0, y0, z): pilvas išsipučia, moterims – krūtys. */
  private bodyY(x0: number, y0: number, z: number): number {
    const front = Math.max(0, y0 - 0.9);
    let y = y0 + front * 0.32 * this.bodyB * OperatingScene.gauss(z, -0.18, 0.17) * Math.max(0, 1 - (x0 / 0.2) ** 2);
    // T36: nutukusiai moteriai – apatinė pilvo raukšlė (pilvo „prijuostė“ virš gaktos): išsipūtimas ir įlinkis po juo
    if (this.bodyFem && this.bodyB > 0.3 && front > 0) {
      const A = 0.016 * Math.min(1, (this.bodyB - 0.3) / 0.6) * Math.max(0, 1 - (x0 / 0.17) ** 2) ** 2;
      const zc = -0.07;
      y += A * OperatingScene.gauss(z, zc - 0.04, 0.04) - A * 0.7 * OperatingScene.gauss(z, zc + 0.008, 0.02);
    }
    if (this.bodyFem) {
      const amp = 0.026 * (1 + 0.5 * Math.max(0, this.bodyB));
      const up = Math.max(0, Math.min(1, (y0 - 0.95) / 0.08));
      for (const s of [-1, 1]) y += amp * up * Math.exp(-(((x0 - s * 0.085) / 0.05) ** 2) - (((z + 0.53) / 0.045) ** 2));
    }
    return y;
  }
  /** Kūno forma pagal pacientą: plotis ir pilvas pagal KMI, moterims – krūtys, siauresnis liemuo, platesni klubai. */
  setBody(p: Patient): void {
    const bmi = p.massKg / (p.heightCm / 100) ** 2;
    const b = Math.max(-0.55, Math.min(1, (bmi - 24) / 11));
    const fem = p.sex === 'moteris';
    const key = `${b.toFixed(3)}|${fem}`;
    if (key === this.bodyKey || !this.skinMesh || !this.skinOrig || !this.gridOrig || !this.maskOrig) return;
    this.bodyKey = key;
    this.bodyB = b;
    this.bodyFem = fem;
    // Odos tinklelis
    const pos = this.skinMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const o = this.skinOrig, a = pos.array as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const x0 = o[i * 3]!, y0 = o[i * 3 + 1]!, z = o[i * 3 + 2]!;
      const lift = y0 > 0.9 ? 1 : Math.max(0, (y0 - 0.86) / 0.04); // ties stalu forma nesikeičia
      a[i * 3] = x0 * (1 + (this.bodySx(z) - 1) * lift);
      a[i * 3 + 1] = this.bodyY(x0, y0, z);
      a[i * 3 + 2] = z;
    }
    pos.needsUpdate = true;
    this.skinMesh.geometry.computeVertexNormals();
    this.skinMesh.geometry.computeBoundingSphere();
    this.skinMesh.geometry.computeBoundingBox();
    // Aukščių tinklelis ir odos kaukė – iš originalų
    const grid = new Float32Array(HG_NX * HG_NZ), mask = new Uint8Array(HG_NX * HG_NZ);
    for (let j = 0; j < HG_NZ; j++) for (let i = 0; i < HG_NX; i++) {
      const x = HG_X0 + i * HG_DX, z = HG_Z0 + j * HG_DZ;
      const x0 = x / this.bodySx(z);
      const h0 = this.sampleGrid(this.gridOrig, x0, z);
      const ii = Math.round((x0 - HG_X0) / HG_DX), m0 = ii >= 0 && ii < HG_NX ? this.maskOrig[j * HG_NX + ii]! : 0;
      grid[j * HG_NX + i] = m0 ? this.bodyY(x0, h0, z) : h0;
      mask[j * HG_NX + i] = m0;
    }
    this.heightGrid = grid;
    this.skinMask = mask;
    // Viskas, kas guli ant odos
    this.drape.geometry.dispose();
    this.drape.geometry = this.buildDrape();
    if (this.cutFitted) this.fitIncisionToSkin();
    this.woundShapeKey = '';
    const ym = this.heightAt(0, -0.22);
    this.staples.position.y = ym - 1.082 + 0.003;
    this.npwt.position.y = ym + 0.008;
    const st = this.stab;
    if (st) { this.stab = null; this.setStab(st); }
    const ds = this.chestParts.get('drainSites');
    if (ds) for (const c of ds.children) if (!(c as THREE.Mesh).geometry || (c as THREE.Mesh).geometry.type !== 'CylinderGeometry') c.position.y = this.heightAt(c.position.x, c.position.z) + 0.002;
    this.wound.fatMm = p.fatMm;
    // T37: šlaunis pagal kūno sudėjimą (jei jau įkelta): tinklelis, zonos ir apklotas iš naujo
    if (this.thighSkinGeo) {
      this.applyThighBody();
      if (this.stab?.region === 'thigh') { const ts = this.stab; this.stab = null; this.setStab(ts); }
    }
  }

  // ---------- T33: apklotai ant kūno, anesteziologo užuolaida, rankos ir kojos ----------
  /** Kojų (po apklotu) aukštis virš stalo: dvi kojos, siaurėjančios link pėdų, pėdos pakelia apklotą. */
  private legsY(x: number, z: number, tableY: number): number {
    if (z < 0.02 || z > 0.84) return -1;
    let best = -1;
    const t = Math.min(1, (z - 0.02) / 0.7);
    const r = 0.085 - 0.04 * t; // šlaunis → blauzda
    const sx = this.bodyKey ? this.bodySx(0.05) : 1;
    for (const s of [-1, 1]) {
      const xc = s * (0.1 * sx - 0.03 * t);
      const dx = x - xc;
      if (Math.abs(dx) < r) best = Math.max(best, tableY + r + Math.sqrt(r * r - dx * dx) * 0.85);
      // Pėdos: pirštai į viršų (z ≈ 0.76–0.82)
      if (z > 0.74 && Math.abs(dx) < 0.045) best = Math.max(best, tableY + 0.06 + 0.11 * Math.exp(-(((z - 0.78) / 0.03) ** 2)));
    }
    return best;
  }
  /** Rankos ant rankų lentų (statmenai stalui, ties pečiais). */
  private armY(x: number, z: number, tableY: number): number {
    if (z < -0.62 || z > -0.5 || Math.abs(x) < 0.3 || Math.abs(x) > 0.78) return -1;
    const dz = (z + 0.56) / 0.045;
    return Math.abs(dz) < 1 ? tableY + 0.015 + 0.04 * Math.sqrt(1 - dz * dz) : tableY + 0.015;
  }
  /**
   * Apklotas: vienas lakštas, gulintis ant kūno ir kojų, su raukšlėmis, nukarantis per stalo kraštus (šonuose ir kojūgalyje),
   * su anga operaciniam laukui (tik ten, kur yra oda) ir anesteziologo užuolaida ties kaklu (ta pati geometrija).
   */
  /** Odos matomumo dėžė (x pusplotis, z nuo, z iki, įjungta). */
  static readonly skinBox = { value: new THREE.Vector4(0, 0, 0, 0) };
  private buildDrape(): THREE.BufferGeometry {
    const chest = this.region === 'chest';
    // T34: šlaunies lauke liemens oda visa po apklotu (anga – virš šlaunies)
    const thigh = this.region === 'thigh' && !!this.thighGrid;
    const headR = this.region === 'head';
    const TH = this.thighHole;
    // Pilvo laukas baigiasi virš gaktos (žemiau – lyties organai, visada po apklotu; odos dėžė – tik 4 mm už angos)
    const HX = chest ? 0.17 : 0.135, HZ0 = chest ? -0.63 : -0.43, HZ1 = chest ? -0.405 : -0.045;
    OperatingScene.skinBox.value.set(thigh || headR ? 0 : HX + 0.035, HZ0 - 0.035, HZ1 + (chest ? 0.03 : 0.004), 1);
    const thighEdge = (x: number, z: number) => Math.hypot(Math.max(0, TH.x0 - x, x - TH.x1), Math.max(0, TH.z0 - z, z - TH.z1));
    const tableY = this.tableTop.position.y + 0.03;
    const TX = 0.31, TZ1 = 0.85; // stalo kraštai
    const st = 0.02, X0 = -0.8, X1 = 0.8, Z0 = headR ? -0.7 : -0.66, Z1 = 1.05;
    const NX = Math.round((X1 - X0) / st) + 1, NZ = Math.round((Z1 - Z0) / st) + 1;
    const H = new Float32Array(NX * NZ);
    const hx = (z: number) => (z < HZ0 + 0.045 ? HX - (HZ0 + 0.045 - z) * 2.4 : HX);
    const hole = thigh
      ? (x: number, z: number) => x > TH.x0 && x < TH.x1 && z > TH.z0 && z < TH.z1 && !Number.isNaN(this.thighOrNaN(x, z))
      : headR ? () => false : (x: number, z: number) => Math.abs(x) < hx(z) && z > HZ0 && z < HZ1 && !Number.isNaN(this.skinOrNaN(x, z));
    // 1) Aukščių laukas: oda, kojos, rankos, stalas; už stalo – nukarimas
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = X0 + i * st, z = Z0 + j * st;
      const sk = this.skinOrNaN(x, z);
      let y = tableY + 0.004;
      if (!Number.isNaN(sk)) {
        // Lakštas storesnis už tinklelio paklaidą (oda nepralenda); prie angos krašto nusileidžia iki odos
        const dX = Math.max(0, Math.abs(x) - hx(Math.max(HZ0, Math.min(HZ1, z)))), dZ = Math.max(0, HZ0 - z, z - HZ1);
        const dEdge = thigh ? 1 : Math.hypot(dX, dZ);
        y = Math.max(y, sk + 0.002 + 0.013 * Math.min(1, dEdge / 0.025));
      }
      const tk = thigh ? this.thighOrNaN(x, z) : NaN;
      if (!Number.isNaN(tk)) y = Math.max(y, tk + 0.002 + 0.013 * Math.min(1, thighEdge(x, z) / 0.025));
      // Kojos (analitinės) – už šlaunies modelio ir toliau nuo angos (prie angos apklotas guli ant modelio odos)
      if (Number.isNaN(tk) || thighEdge(x, z) > 0.05) y = Math.max(y, this.legsY(x, z, tableY) + 0.006);
      y = Math.max(y, this.armY(x, z, tableY) + 0.006);
      const outX = Math.abs(x) - TX, outZ = z - TZ1;
      const onArm = this.armY(x, z, tableY) > 0;
      if (!onArm && (outX > 0 || outZ > 0)) {
        const d = Math.max(outX, outZ);
        y = tableY + 0.004 - Math.min(0.5, d * 18); // staigus nukarimas per kraštą
      }
      H[j * NX + i] = y;
    }
    // 2) Minkštumas: lakštas neprigula prie kiekvienos odos raukšlės (išlyginimas), angos kraštas – ant odos
    for (let pass = 0; pass < 2; pass++) {
      const C = H.slice();
      for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const y0 = C[j * NX + i]!;
        if (y0 < tableY - 0.01) continue;
        const avg = (C[j * NX + i - 1]! + C[j * NX + i + 1]! + C[(j - 1) * NX + i]! + C[(j + 1) * NX + i]! + 4 * y0) / 8;
        H[j * NX + i] = Math.max(y0 - 0.001, avg); // išlyginta, bet beveik ne žemiau paviršiaus
      }
    }
    // 3) Geometrija su raukšlėmis
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      let x = X0 + i * st, z = Z0 + j * st;
      let y = H[j * NX + i]!;
      const hang = y < tableY - 0.01;
      // Raukšlės: viršuje smulkios, nukarusiame krašte – stambios klostės
      const n = Math.sin(x * 37 + z * 11) * Math.cos(z * 29 - x * 7);
      if (hang) {
        const depth = (tableY - y) / 0.5;
        if (Math.abs(x) > TX) x += Math.sign(x) * (0.006 + 0.012 * Math.sin(z * 31) * depth);
        if (z > TZ1) z += 0.006 + 0.012 * Math.sin(x * 33) * depth;
      } else if (!hole(x, z)) y += 0.0025 * n;
      pos.push(x, y, z);
      uv.push(i / (NX - 1), j / (NZ - 1));
    }
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
      const cx = X0 + (i + 0.5) * st, cz = Z0 + (j + 0.5) * st;
      if (hole(cx, cz)) continue;
      // Nukaręs kraštas baigiasi ~0,45 m virš grindų (tolimesnis lakštas nereikalingas)
      if (H[a]! < 0.4 && H[b]! < 0.4 && H[c]! < 0.4 && H[d]! < 0.4) continue;
      idx.push(a, c, b, b, c, d);
    }
    const sheet = new THREE.BufferGeometry();
    sheet.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sheet.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    sheet.setIndex(idx);
    sheet.computeVertexNormals();
    // 4) Anesteziologo užuolaida ties kaklu: vertikalus lakštas su klostėmis
    const scr = new THREE.PlaneGeometry(0.95, 0.62, 38, 12);
    const sp = scr.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i), yy = sp.getY(i);
      sp.setXYZ(i, x, tableY + 0.31 + yy, Z0 - 0.005 + 0.012 * Math.sin(x * 26) * (0.4 + (0.31 - yy) * 1.2) - Math.max(0, 0.31 - yy - 0.5) * 0.15);
    }
    scr.computeVertexNormals();
    // Galvos operacijoje anesteziologo užuolaidos nėra (anesteziologas – šone)
    const g = headR ? sheet : mergeGeometries([sheet, scr], false) ?? sheet;
    g.computeBoundingSphere();
    return g;
  }
  private anesthesia: THREE.Group | null = null;
  private headMat: THREE.MeshStandardMaterial | null = null;
  /** Užuolaidos lankas, galva su intubacijos vamzdeliu ir kvėpavimo žarna į aparatą, rankų lentos. */
  private buildAnesthesiaCorner(): void {
    if (this.anesthesia) return;
    const tableY = this.tableTop.position.y + 0.03;
    const g = new THREE.Group();
    g.name = 'anesthesia';
    const arch = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.42, tableY - 0.05, -0.665), new THREE.Vector3(-0.4, tableY + 0.6, -0.665),
      new THREE.Vector3(0, tableY + 0.64, -0.665), new THREE.Vector3(0.4, tableY + 0.6, -0.665), new THREE.Vector3(0.42, tableY - 0.05, -0.665)]), 32, 0.008, 8), STEEL);
    // Galva – atskira paprasta odos medžiaga (odos medžiaga už lauko dėžės nepiešiama); spalva – pagal pacientą
    this.headMat = new THREE.MeshStandardMaterial({ color: 0xc98f74, roughness: 0.6 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 14), this.headMat);
    head.scale.set(0.9, 0.85, 1.1);
    head.position.set(0, tableY + 0.09, -0.83);
    const capM = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7fa6c8, roughness: 0.9 }));
    capM.rotation.x = -Math.PI / 2 - 0.3;
    capM.position.set(0, tableY + 0.09, -0.86);
    const plastic = new THREE.MeshStandardMaterial({ color: 0xe8eef0, roughness: 0.3, transparent: true, opacity: 0.9 });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, tableY + 0.13, -0.76), new THREE.Vector3(0, tableY + 0.2, -0.79), new THREE.Vector3(-0.05, tableY + 0.24, -0.86)]), 16, 0.006, 8), plastic);
    const hoseMat = new THREE.MeshStandardMaterial({ color: 0x3a6ab0, roughness: 0.5 });
    const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.05, tableY + 0.24, -0.86), new THREE.Vector3(-0.25, tableY + 0.3, -1.0), new THREE.Vector3(-0.55, tableY + 0.15, -1.3), new THREE.Vector3(-0.72, 1.05, -1.4)]), 40, 0.012, 8), hoseMat);
    g.add(arch, head, capM, tube, hose);
    // Rankų lentos (minkštos, tamsios) – rankos ant jų po apklotu
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x23323a, roughness: 0.7 });
    for (const sx of [-1, 1]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.03, 0.14), boardMat);
      board.position.set(sx * 0.55, tableY - 0.003, -0.56);
      g.add(board);
    }
    // Po vieną tinklelį medžiagai; šešėlius meta tik lankas ir lentos (galva, vamzdeliai – už užuolaidos)
    const merged = mergeStatic(g);
    merged.name = 'anesthesia';
    merged.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.receiveShadow = true;
      m.castShadow = m.material === STEEL || (m.material as THREE.MeshStandardMaterial).color?.getHex() === 0x23323a;
    });
    this.scene.add(merged);
    this.anesthesia = merged;
    if (this.drapeUnder) this.drapeUnder.visible = false;
  }

  /** Testams: kamera į nurodytą padėtį (ir lieka ten, kol atnaujinama būsena). */
  debugCamera(pos: [number, number, number], look: [number, number, number]): void {
    this.camGoal = { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look) };
    this.camera.position.copy(this.camGoal.pos);
    this.camLook.copy(this.camGoal.look);
    this.camera.lookAt(this.camLook);
    this.camera.updateMatrixWorld(true);
    this.debugCam = true;
  }
  private debugCam = false;
  /** Testams: odos tinklelio atviri kraštai (briaunos, priklausančios vienam trikampiui) – taškai. */
  skinBoundary(maxPts = 500): number[][] {
    if (!this.skinMesh) return [];
    const g = this.skinMesh.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const idx = g.index;
    const key = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    const edges = new Map<string, [number, number, number]>();
    const T = idx ? idx.count / 3 : pos.count / 3;
    const vi = (t: number, k: number) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
    for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
      const a = vi(t, k), b = vi(t, (k + 1) % 3);
      const ka = key(a), kb = key(b);
      const e = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const cur = edges.get(e);
      if (cur) cur[2]++; else edges.set(e, [a, b, 1]);
    }
    const pts: number[][] = [];
    for (const [a, b, n] of edges.values()) if (n === 1) pts.push([(pos.getX(a) + pos.getX(b)) / 2, (pos.getY(a) + pos.getY(b)) / 2, (pos.getZ(a) + pos.getZ(b)) / 2]);
    const step = Math.max(1, Math.floor(pts.length / maxPts));
    return pts.filter((_, i) => i % step === 0);
  }

  /** Testams (T36): liemens plotis (m) kūno lygyje z – priekinė kūno dalis (y > 0,9). */
  bodyWidth(z: number): number {
    if (!this.skinMesh) return 0;
    const a = this.skinMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    let m = 0;
    for (let i = 0; i < a.count; i++) if (Math.abs(a.getZ(i) - z) < 0.006 && a.getY(i) > 0.9) m = Math.max(m, Math.abs(a.getX(i)));
    return 2 * m;
  }
  /** Testams (T36): randų juostelių vidurio taškai (pasaulio koordinatės). */
  scarPoints(): [number, number, number][] {
    const out: [number, number, number][] = [];
    for (const c of this.scars.children) {
      const m = c as THREE.Mesh;
      if (m.material !== this.scarMat) continue;
      const a = m.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 1; i < a.count; i += 3) out.push([a.getX(i), a.getY(i), a.getZ(i)]);
    }
    return out;
  }

  /** Testams: liemens plotis ekrane (ekrano pločio dalimis) kūno lygyje z. */
  torsoWidthPx(z: number): number {
    if (!this.skinMesh) return 0;
    const a = this.skinMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    let lo: THREE.Vector3 | null = null, hi: THREE.Vector3 | null = null;
    for (let i = 0; i < a.count; i++) {
      if (Math.abs(a.getZ(i) - z) > 0.012 || a.getY(i) < 0.88) continue;
      const v = new THREE.Vector3().fromBufferAttribute(a, i);
      if (!lo || v.x < lo.x) lo = v;
      if (!hi || v.x > hi.x) hi = v;
    }
    if (!lo || !hi) return 0;
    const pl = lo.clone().project(this.camera), ph = hi.clone().project(this.camera);
    return Math.abs(ph.x - pl.x) / 2; // ekrano pločio dalis
  }

  /** Testams: fiksuota širdies susitraukimo fazė (0 – diastolė, 1 – sistolė), null – pagal pulsą. */
  forceBeat: number | null = null;

  // T25.5: paciento išvaizda – odos spalva, seni randai, širdies dydis
  private patientKey = '';
  private heartScale = 1;
  private readonly scars = new THREE.Group();
  private scarMat: THREE.MeshStandardMaterial | null = null;
  /**
   * Randas (T32): šiek tiek iškilusi juostelė (apvalus skerspjūvis – 3 viršūnės per plotį) ir siūlių taškeliai abipus.
   * Taškai (x, z) – originalaus kūno koordinatės; pritaikomas kūno plotis.
   */
  private scarGeo(pts: [number, number][], width: number, stitches: boolean): { strip: THREE.BufferGeometry; dots: THREE.BufferGeometry | null } {
    const pos: number[] = [], idx: number[] = [], dpos: number[] = [], didx: number[] = [];
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x * this.bodySx(z), 0, z)));
    const len = curve.getLength();
    const N = Math.max(4, Math.round(len / 0.004));
    for (let i = 0; i <= N; i++) {
      const p = curve.getPoint(i / N), t = curve.getTangent(i / N);
      const nx = -t.z, nz = t.x;
      const taper = Math.min(1, Math.min(i, N - i) / 2 + 0.35);
      for (const [k, lift] of [[-1, 0.0006], [0, 0.0019], [1, 0.0006]] as const) {
        const x = p.x + nx * width * taper * k, z = p.z + nz * width * taper * k;
        pos.push(x, this.skinY(x, z) + lift, z);
      }
      if (i < N) for (let k = 0; k < 2; k++) { const a = i * 3 + k; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
      // Siūlių taškeliai kas ~8 mm abipus
      if (stitches && i % 2 === 1 && i < N) for (const k of [-1, 1]) {
        const cx = p.x + nx * width * 2.2 * k, cz = p.z + nz * width * 2.2 * k, r = 0.0012, base = dpos.length / 3;
        const y = this.skinY(cx, cz) + 0.0007;
        dpos.push(cx - r, y, cz - r, cx + r, y, cz - r, cx + r, y, cz + r, cx - r, y, cz + r);
        didx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
    }
    const strip = new THREE.BufferGeometry();
    strip.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    strip.setIndex(idx);
    strip.computeVertexNormals();
    let dots: THREE.BufferGeometry | null = null;
    if (dpos.length) {
      dots = new THREE.BufferGeometry();
      dots.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3));
      dots.setIndex(didx);
      dots.computeVertexNormals();
    }
    return { strip, dots };
  }
  private dotMat: THREE.MeshStandardMaterial | null = null;
  /** Tikslus odos paviršius (spindulys į odos tinklelį) – randams; aukščių tinklelis per retas (1 cm). */
  private skinY(x: number, z: number): number {
    if (!this.skinMesh) return this.heightAt(x, z);
    this.ray.set(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
    const h = this.ray.intersectObject(this.skinMesh, false)[0];
    return h ? h.point.y : this.heightAt(x, z);
  }
  /** Bamba (z) – vidurio linijos aukščio duobutė tarp krūtinkaulio ir gaktos (originalioje odoje). */
  private umbilicusZ(): number {
    let best = -0.12, bestH = Infinity;
    // Tik viršutinėje pilvo dalyje: žemiau (ties gaktos sritimi) yra gilesnė įduba, kuri nėra bamba
    for (let z = -0.28; z <= -0.1; z += 0.005) {
      const h = this.sampleGrid(this.gridOrig ?? this.heightGrid, 0, z) - (this.sampleGrid(this.gridOrig ?? this.heightGrid, 0, z - 0.02) + this.sampleGrid(this.gridOrig ?? this.heightGrid, 0, z + 0.02)) / 2;
      if (h < bestH) { bestH = h; best = z; }
    }
    return best;
  }

  /** Testams (?oda=0–5): fiksuotas odos tonas, kad vaizdo sargas lygintų tą patį. */
  forceSkin: number | null = null;
  setPatient(p0: Patient): void {
    const p = this.forceSkin === null ? p0 : { ...p0, skin: this.forceSkin };
    this.setBody(p);
    const key = `${p.skin}|${p.scars.join('+')}|${p.organScale.heart}|${p.massKg}|${p.heightCm}|${p.sex}`;
    if (key === this.patientKey) return;
    this.patientKey = key;
    // Odos tonas: tekstūros spalva padauginama santykiu su baziniu odos tonu (tiesinėje erdvėje)
    const base = new THREE.Color(TISSUE.skin.color), tone = new THREE.Color(SKIN_TONES[p.skin] ?? TISSUE.skin.color);
    this.torsoMat.color.setRGB(tone.r / base.r, tone.g / base.g, tone.b / base.b);
    this.headMat?.color.copy(tone);
    // Randai (paciento dešinė – −x): vidurinė laparotomija, apendektomija (McBurney), cholecistektomija (Kocher),
    // cezario pjūvis (Pfannenstiel), kirkšnies išvarža
    if (!this.scarMat) {
      // Juostelės trikampių kryptis – žemyn, todėl medžiaga dvipusė (kitaip randas neatsiranda)
      this.scarMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, side: THREE.DoubleSide });
      this.scars.name = 'scars';
      this.scene.add(this.scars);
    }
    // T36: randas turi matytis iš operacinio atstumo: šviesioje odoje – tamsesnis rausvas (hiperpigmentuotas),
    // tamsioje – šviesesnis (hipopigmentuotas); siūlių taškeliai – tamsesni
    const lum = 0.2126 * tone.r + 0.7152 * tone.g + 0.0722 * tone.b;
    if (lum > 0.25) this.scarMat.color.copy(tone).multiplyScalar(0.42).lerp(new THREE.Color(0x7a3038), 0.45);
    else this.scarMat.color.copy(tone).lerp(new THREE.Color(0xf2d2c4), 0.7);
    this.scarMat.roughness = 0.3; // randinis audinys lygesnis ir blizgesnis už odą
    if (!this.dotMat) this.dotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide });
    this.dotMat.color.copy(this.scarMat.color).multiplyScalar(lum > 0.25 ? 0.7 : 1.1);
    for (const c of [...this.scars.children]) { this.scars.remove(c); (c as THREE.Mesh).geometry.dispose(); }
    // Vieta pagal operaciją (paciento dešinė – −x), atstumai nuo bambos
    const u = this.umbilicusZ();
    const lap = p.heightCm % 2 === 0; // cholecistektomija: laparoskopinė arba atvira (Kocher)
    const S: Record<string, { pts: [number, number][]; w: number; st: boolean }[]> = {
      // Vidurinė laparotomija: virš ir po bamba, bambą apeina iš kairės
      'vidurinė laparotomija': [{ pts: [[0.002, u - 0.14], [0.002, u - 0.05], [0.012, u], [0.002, u + 0.05], [0.002, u + 0.12]], w: 0.0085, st: true }],
      // Apendektomija: McBurney taške (2/3 nuo bambos link dešiniojo klubakaulio dyglio), įstriža
      apendektomija: [{ pts: [[-0.1, u + 0.03], [-0.082, u + 0.052], [-0.064, u + 0.074]], w: 0.007, st: true }],
      // Kocher: lygiagrečiai dešiniajam šonkaulių lankui, ~2 pirštai žemiau
      cholecistektomija: lap
        ? ([[0, u - 0.004], [-0.004, u - 0.17], [-0.07, u - 0.12], [-0.11, u - 0.09]] as [number, number][]).map(([x, z]) => ({ pts: [[x - 0.005, z], [x, z + 0.001], [x + 0.005, z]] as [number, number][], w: 0.006, st: false }))
        : [{ pts: [[-0.015, u - 0.22], [-0.06, u - 0.2], [-0.105, u - 0.165], [-0.135, u - 0.12]], w: 0.0075, st: true }],
      // Cezario pjūvis (Pfannenstiel): skersas, ~2 cm virš gaktos
      'cezario pjūvis': [{ pts: [[-0.065, u + 0.135], [0, u + 0.145], [0.065, u + 0.135]], w: 0.007, st: false }],
      // Kirkšnies išvarža (dešinė): įstrižai virš kirkšnies raiščio
      išvarža: [{ pts: [[-0.125, u + 0.1], [-0.1, u + 0.125], [-0.075, u + 0.145]], w: 0.007, st: true }],
    };
    for (const sc of p.scars) for (const part of S[sc] ?? []) {
      const g = this.scarGeo(part.pts, part.w, part.st);
      this.scars.add(new THREE.Mesh(g.strip, this.scarMat));
      if (g.dots) this.scars.add(new THREE.Mesh(g.dots, this.dotMat));
    }
    this.heartScale = p.organScale.heart;
  }

  // T25.4: operacinės variantas (pasirenkamas prieš išankstinį šeiderių kompiliavimą)
  private room!: THREE.Object3D;
  private lamp!: THREE.SpotLight;
  private fill!: THREE.DirectionalLight;
  private monitorCanvas: HTMLCanvasElement | null = null;
  roomVariant: RoomVariant = 'sena';
  setRoom(v: RoomVariant): void {
    if (v === this.roomVariant) return;
    this.roomVariant = v;
    const st = ROOM_STYLE[v];
    this.scene.remove(this.room);
    this.room.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.room = mergeStatic(buildRoom(STEEL, v));
    this.scene.add(this.room);
    this.lamp.color.setHex(st.lampColor);
    this.lamp.intensity = st.lampIntensity;
    this.fill.intensity = st.fill;
    (this.drape.material as THREE.MeshStandardMaterial).color.setHex(st.drape);
    (this.scene.background as THREE.Color).setHex(st.bg);
    (this.scene.fog as THREE.Fog).color.setHex(st.bg);
    if (this.monitorCanvas) this.setMonitorCanvas(this.monitorCanvas);
  }

  /** Anestezijos aparato ekrane rodoma ta pati gyva EKG drobė. */
  private monitorTex: THREE.CanvasTexture | null = null;
  setMonitorCanvas(c: HTMLCanvasElement): void {
    this.monitorCanvas = c;
    const scr = this.scene.getObjectByName('monitorScreen') as THREE.Mesh | undefined;
    if (!scr) return;
    this.monitorTex = new THREE.CanvasTexture(c);
    this.monitorTex.colorSpace = THREE.SRGBColorSpace;
    (scr.material as THREE.MeshBasicMaterial).map = this.monitorTex;
    (scr.material as THREE.MeshBasicMaterial).needsUpdate = true;
  }
  /** Kas kelis kadrus atnaujinama ekrano tekstūra (tik plačiame vaizde, kai ekranas matomas). */
  private monitorTick = 0;

  private static readonly CUT_SEG = 64;
  private static readonly CUT_RAD = 6;

  /** Linija ir juosta pagal odos aukštį (x = 0, z nuo LINE_Z0 iki LINE_Z1). */
  private fitIncisionToSkin(): void {
    const Z0 = this.lz0, Z1 = this.lz1;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 32; i++) {
      const z = Z0 + ((Z1 - Z0) * i) / 32;
      pts.push(new THREE.Vector3(0, this.heightAt(0, z) + 0.0015, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    for (const o of [this.skinClosed, this.cutLine]) {
      o.geometry.dispose();
      o.geometry = new THREE.TubeGeometry(curve, OperatingScene.CUT_SEG, o === this.cutLine ? 0.0025 : 0.0016, OperatingScene.CUT_RAD, false);
      o.position.set(0, 0, 0);
      o.scale.set(1, 1, 1);
    }
    // Nematoma juosta: 7 cm pločio, seka odą
    const band = new THREE.PlaneGeometry(0.07, Z1 - Z0, 6, 40);
    band.rotateX(-Math.PI / 2);
    band.translate(0, 0, (Z0 + Z1) / 2);
    const bp = band.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) bp.setY(i, this.heightAt(bp.getX(i), bp.getZ(i)) + 0.003);
    band.computeBoundingSphere();
    this.incisionBand.geometry.dispose();
    this.incisionBand.geometry = band;
    this.incisionBand.position.set(0, 0, 0);
    this.cutFitted = true;
  }
  private cutFitted = false;

  /**
   * T26: iš anksto sukompiliuoja visų scenos medžiagų šeiderius (ir vėliau atsirandančių: krūtinės, blužnies,
   * visų instrumentų, kraujo), kad žaidžiant nebūtų strigimo. Laikinai parodo viską, kompiliuoja dalimis
   * (KHR_parallel_shader_compile, kai yra) prieš tą patį taikinį, į kurį piešiama (apdorojimo HDR taikinys).
   * Grąžina funkciją, kuri atkuria matomumą (prieš tai kviečiantysis turi nupiešti vieną kadrą – šešėlių
   * gylio ir apdorojimo šeideriams).
   */
  async prewarm(renderer: THREE.WebGLRenderer, target: THREE.RenderTarget | null, onProgress: (f: number) => void): Promise<() => void> {
    // Visi instrumentai (ir rankoje, ir pas asistentą – tos pačios medžiagos)
    const warm = new THREE.Group();
    warm.name = 'prewarm';
    for (const t of TOOLS) warm.add(this.instrument(t.id).clone());
    for (let i = 0; i < 6; i++) this.highlight([]); // žiedai sukuriami iš anksto
    this.scene.add(warm);
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    const prev = renderer.getRenderTarget();
    const parts = [...this.scene.children];
    const restore = () => {
      for (const o of hidden) o.visible = false;
      this.scene.remove(warm);
    };
    try {
      for (let i = 0; i < parts.length; i++) {
        renderer.setRenderTarget(target as THREE.WebGLRenderTarget | null);
        await renderer.compileAsync(parts[i]!, this.camera, this.scene);
        onProgress((i + 1) / parts.length);
      }
    } catch (e) {
      restore(); // nepavykus – nieko nepaliekame matomo
      throw e;
    } finally {
      renderer.setRenderTarget(prev);
    }
    return () => {
      for (const o of hidden) o.visible = false;
      this.scene.remove(warm);
    };
  }

  /** Kokybės lygis: šešėliai ir aplinkos atspindžiai. */
  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.scene.traverse((o) => {
      const l = o as THREE.SpotLight;
      if (l.isSpotLight) {
        l.castShadow = q !== 'low';
        const size = q === 'high' ? 2048 : 1024;
        // Minkšti šešėliai: PCF su didesniu spinduliu aukštoje kokybėje
        l.shadow.radius = q === 'high' ? 6 : 2.5;
        l.shadow.blurSamples = q === 'high' ? 16 : 8;
        if (l.shadow.mapSize.x !== size) {
          l.shadow.mapSize.set(size, size);
          l.shadow.map?.dispose();
          l.shadow.map = null;
        }
      }
    });
    if (!this.hdrReady) this.scene.environmentIntensity = q === 'low' ? 0.25 : 0.35;
  }

  /** Nerūdijančio plieno atspindžiai iš paruošto aplinkos žemėlapio. */
  initEnvironment(renderer: THREE.WebGLRenderer, quality: 'low' | 'medium' | 'high' = 'medium'): Promise<void> {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();
    if (quality === 'low' || new URLSearchParams(location.search).get('hdr') === '0') return Promise.resolve();
    // HDR operacinės aplinka (Poly Haven „Hospital Room“, CC0); kol neįsikėlė – paprasta kambario aplinka
    return new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}env/hospital_room_1k.hdr`).then((hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const g = new THREE.PMREMGenerator(renderer);
      const t = g.fromEquirectangular(hdr).texture;
      g.dispose();
      hdr.dispose();
      this.scene.environment?.dispose();
      this.scene.environment = t;
      this.scene.environmentIntensity = Number(new URLSearchParams(location.search).get('env')) || OperatingScene.HDR_INTENSITY;
      this.hdrReady = true;
    }).catch((e) => console.warn('HDR aplinka neįsikėlė, lieka paprasta', e));
  }
  /** HDR aplinkos stiprumas (operacinės lempa – pagrindinė šviesa, aplinka – tik atspindžiai ir švelnus užpildymas). */
  static HDR_INTENSITY = 0.22;
  hdrReady = false;

  /**
   * Įkelia BodyParts3D organų modelius. Paprastos formos lieka kaip nematomos spaudimo zonos
   * (kad paslėptus organus būtų galima pasirinkti) ir kaip atsarginis variantas, jei modelis neįsikelia.
   */
  async loadOrgans(url: string): Promise<number> {
    const gltf = await new GLTFLoader().loadAsync(url);
    const MAP: Record<string, { id: TargetId; mat: keyof typeof TISSUE }> = {
      liver: { id: 'liver', mat: 'liver' },
      gallbladder: { id: 'gallbladder', mat: 'gallbladder' },
      stomach: { id: 'stomach', mat: 'stomach' },
      duodenum: { id: 'duodenum', mat: 'bowel' },
      kidney: { id: 'kidney', mat: 'kidney' },
      bowel: { id: 'bowel', mat: 'bowel' },
      colon: { id: 'bowel', mat: 'colon' },
      diaphragm: { id: 'diaphragm', mat: 'diaphragm' },
      portal: { id: 'hepatoduodenal', mat: 'vein' },
      hepaticArtery: { id: 'hepatoduodenal', mat: 'artery' },
      pancreas: { id: 'pancreas', mat: 'pancreas' },
      aorta: { id: 'aorta', mat: 'artery' },
      ivc: { id: 'ivc', mat: 'vein' },
      kidneyL: { id: 'kidneyL', mat: 'kidney' },
      bileDuct: { id: 'bileduct', mat: 'gallbladder' },
    };
    const proxy = new THREE.MeshBasicMaterial({ visible: false });
    const replaced = new Set<TargetId>();
    let tris = 0;
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) meshes.push(m);
    });
    const lod1 = new Map<string, THREE.Mesh>();
    for (const m of meshes) {
      const n = m.name || m.parent?.name || '';
      if (n.includes('__lod1')) lod1.set(n.replace(/__lod1.*$/, ''), m);
    }
    for (const m of meshes) {
      const name = (m.name || m.parent?.name || '').replace(/_\d+$/, '');
      if (name.includes('__lod1')) continue;
      if (name === 'skin') {
        const g = m.geometry;
        g.computeVertexNormals();
        addTriplanarUv(g, 9);
        tris += (g.index?.count ?? 0) / 3;
        this.useSkin(new THREE.Mesh(g, this.torsoMat));
        continue;
      }
      const info = MAP[name] ?? MAP[m.parent?.name ?? ''];
      if (!info) continue;
      const mat = tissue(TISSUE[info.mat]).clone();
      const prep = (geo: THREE.BufferGeometry) => {
        geo.computeVertexNormals();
        addTriplanarUv(geo, 9);
        return geo;
      };
      const geo = prep(m.geometry);
      tris += (geo.index?.count ?? 0) / 3;
      // LOD atstumas skaičiuojamas nuo organo centro
      geo.computeBoundingBox();
      const center = geo.boundingBox!.getCenter(new THREE.Vector3());
      geo.translate(-center.x, -center.y, -center.z);
      // LOD: arti – pilnas tinklelis, toliau (plati kamera) – ~25 % trikampių
      const lod = new THREE.LOD();
      lod.name = name;
      const hi = new THREE.Mesh(geo, mat);
      hi.castShadow = hi.receiveShadow = true;
      if (name === 'liver') this.liverSoft = new SoftDeformer(hi);
      lod.addLevel(hi, 0);
      const low = lod1.get(name);
      lod.position.copy(center);
      if (low) {
        const lg = prep(low.geometry);
        lg.translate(-center.x, -center.y, -center.z);
        const lo = new THREE.Mesh(lg, mat);
        lo.castShadow = lo.receiveShadow = true;
        lod.addLevel(lo, 1.35);
      }
      this.cavityTarget(lod, info.id);
      replaced.add(info.id);
      this.living.push({ o: lod, base: lod.position.clone(), kind: name });
    }
    // Senos paprastos formos paslepiamos ir nebeparenkamos (jas pakeičia modeliai ir paspaudimo zonos)
    for (const id of replaced) {
      for (const o of this.byId.get(id) ?? []) {
        if (o.name) continue;
        o.visible = false;
        const i = this.targets.indexOf(o);
        if (i >= 0) this.targets.splice(i, 1);
      }
      this.byId.set(id, (this.byId.get(id) ?? []).filter((o) => o.name));
    }
    void proxy;
    this.placeMarkers();
    return tris;
  }

  /** Žymių vietos (pasaulio koordinatės) kiekvienai struktūrai. */
  private readonly markers = new Map<TargetId, THREE.Vector3>();
  private readonly zones: THREE.Mesh[] = [];
  /** Kepenų minkštumas: įdubos paspaudus ir suspaudimas rankomis. */
  private liverSoft: SoftDeformer | null = null;
  /** Organai, kurie juda kvėpuojant (kepenys, skrandis…) ir banguoja (žarnos). */
  private readonly living: { o: THREE.Object3D; base: THREE.Vector3; kind: string }[] = [];
  private readonly rings: THREE.Mesh[] = [];

  /**
   * Kiekvienai struktūrai randa iš artimos kameros matomą tašką; jei struktūra visai uždengta,
   * imamas taškas virš jos. Ten dedama nematoma paspaudimo zona. Skaičiuojama vieną kartą įkėlus.
   */
  placeMarkers(): void {
    this.scene.updateMatrixWorld(true); // T26: kol rodomas įkėlimo langas, scena nepiešiama – matricos neatnaujintos
    const ids: TargetId[] = ['liver', 'gallbladder', 'stomach', 'duodenum', 'bowel', 'kidney', 'diaphragm', 'hepatoduodenal', 'bileduct', 'pancreas', 'kidneyL', 'aorta', 'ivc'];
    const fixed: [TargetId, number, number][] = [
      ['quad_RUQ', -0.095, -0.27], ['quad_LUQ', 0.095, -0.29], ['quad_RLQ', -0.08, -0.14], ['quad_LLQ', 0.08, -0.14], ['pelvis', 0, -0.09], ['abdomen', 0.06, -0.2],
    ];
    const cam = this.camera.clone();
    cam.position.copy(CAM_CLOSE.pos);
    cam.lookAt(CAM_CLOSE.look);
    cam.updateMatrixWorld(true);
    const solid = (o: THREE.Object3D) => {
      const m = o as THREE.Mesh;
      return m.isMesh && (m.material as THREE.Material).visible !== false && !(m as THREE.InstancedMesh).isInstancedMesh && o !== this.bloodPool;
    };
    const idOf = (o: THREE.Object3D | null): TargetId | null => {
      while (o && o.userData.target === undefined) o = o.parent;
      return o ? (o.userData.target as TargetId) : null;
    };
    const firstHit = (p: THREE.Vector3) => {
      this.ray.set(cam.position, p.clone().sub(cam.position).normalize());
      return this.ray.intersectObject(this.cavity, true).find((h) => solid(h.object) && h.object.parent !== this.liverPacks);
    };
    for (const id of ids) {
      const objs = (this.byId.get(id) ?? []).filter((o) => o.name);
      if (!objs.length) continue;
      const box = new THREE.Box3();
      for (const o of objs) box.expandByObject(o);
      const c = box.getCenter(new THREE.Vector3());
      let best: THREE.Vector3 | null = null;
      let bestD = Infinity;
      for (let i = 0; i <= 8; i++) {
        for (let j = 0; j <= 8; j++) {
          const p = new THREE.Vector3(box.min.x + ((box.max.x - box.min.x) * i) / 8, box.max.y, box.min.z + ((box.max.z - box.min.z) * j) / 8);
          if (!insideWound(p.x, p.z)) continue;
          const h = firstHit(p);
          if (h && idOf(h.object) === id) {
            const d = Math.hypot(h.point.x - c.x, h.point.z - c.z);
            if (d < bestD) { bestD = d; best = h.point.clone(); }
          }
        }
      }
      if (!best) {
        // Uždengta: taškas virš centro (ant uždengiančio audinio)
        let cx = c.x, cz = Math.max(OperatingScene.LINE_Z0 + 0.04, Math.min(OperatingScene.LINE_Z1 - 0.04, c.z));
        for (let k = 0; k < 20 && !insideWound(cx, cz); k++) cx *= 0.85;
        const cc = new THREE.Vector3(cx, c.y, cz);
        const h = firstHit(cc);
        best = h ? h.point.clone() : cc;
        // Paslėpta struktūra: blanki žymė, kad žaidėjas žinotų, kur ją apžiūrėti
        const dot = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.009, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthTest: false, side: THREE.DoubleSide }));
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(best.x, best.y + 0.003, best.z);
        dot.renderOrder = 9;
        this.cavity.add(dot);
      }
      this.addZone(id, best);
    }
    for (const [id, x, z] of fixed) {
      const h = firstHit(new THREE.Vector3(x, 1.0, z));
      this.addZone(id, h ? h.point.clone() : new THREE.Vector3(x, 1.04, z));
    }
    // Kepenų žaizda: peilio kanalo vieta ant tikro kepenų paviršiaus
    const liverObjs = (this.byId.get('liver') ?? []).filter((o) => o.name);
    if (liverObjs.length) {
      const rc = new THREE.Raycaster(new THREE.Vector3(-0.06, 2, -0.33), new THREE.Vector3(0, -1, 0));
      const h = rc.intersectObjects(liverObjs, true)[0];
      if (h) {
        this.placeLiverWound(h.point, h.face?.normal ?? new THREE.Vector3(0, 1, 0));
        this.addFilm(h.point.x + 0.01, h.point.z + 0.015, 0.07, true, 3);
        this.addFilm(h.point.x - 0.025, h.point.z - 0.02, 0.05, true, 7);
      }
    }
    this.addFilm(-0.09, -0.24, 0.06, false, 11);
    this.addFilm(0.0, -0.1, 0.07, false, 13);
    this.addFilm(0.07, -0.16, 0.05, false, 17);
    const hdm = this.markers.get('hepatoduodenal');
    if (hdm) this.pringleClamp.position.set(hdm.x, hdm.y + 0.004, hdm.z);
    // Servetėlių vietos pagal kvadrantų žymes
    for (const [id, pack] of this.packs) {
      const m = this.markers.get(id);
      if (m) pack.position.set(m.x, m.y + 0.004, m.z);
    }
  }

  private liverWound: THREE.Mesh | null = null;
  /** Kraujo plėvelės ant audinių (lopai), [mesh, ar prie žaizdos]. */
  private readonly films: [THREE.Mesh, boolean][] = [];

  private bloodFilmTexture(seed: number): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    let r = seed;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 14; i++) {
      const x = 64 + (rnd() - 0.5) * 70, y = 64 + (rnd() - 0.5) * 70, rad = 12 + rnd() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(120,8,8,0.95)');
      gr.addColorStop(0.7, 'rgba(90,4,4,0.6)');
      gr.addColorStop(1, 'rgba(70,0,0,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** Lopas ant paviršiaus po tašku (x, z), jei ten yra organas. */
  private addFilm(x: number, z: number, size: number, nearWound: boolean, seed: number): void {
    const rc = new THREE.Raycaster(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
    const organs = this.targets.filter((t) => t.name && t.parent === this.cavity);
    const h = rc.intersectObjects(organs, true)[0];
    if (!h) return;
    const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshPhysicalMaterial({
        map: this.bloodFilmTexture(seed), transparent: true, depthWrite: false, roughness: 0.05, clearcoat: 1,
        polygonOffset: true, polygonOffsetFactor: -4, opacity: 0.6,
      }),
    );
    m.position.copy(h.point).addScaledVector(n, 0.0015);
    m.lookAt(h.point.clone().add(n));
    m.rotateZ(seed);
    m.renderOrder = 3;
    this.cavity.add(m);
    this.films.push([m, nearWound]);
  }

  /** Visi su kepenų žaizda susiję objektai perkeliami į tikrą žaizdos vietą. */
  private placeLiverWound(p: THREE.Vector3, n: THREE.Vector3): void {
    this.bleedSpot.position.set(p.x, p.y + 0.003, p.z);
    this.balloon.position.set(p.x, p.y + 0.004, p.z);
    this.sutures.children.forEach((st, i) => st.position.set(p.x - 0.018 + i * 0.012, p.y + 0.002, p.z));
    this.liverPacks.children.forEach((pk, i) => pk.position.set(p.x - 0.04 + i * 0.04, p.y + 0.01, p.z - 0.01));
    this.hands.children.forEach((h, i) => {
      h.position.set(p.x + (i === 0 ? -0.035 : 0.05), p.y + 0.022, p.z - 0.03);
      h.rotation.set(-1.45, 0, i === 0 ? 0.5 : -0.5);
      h.scale.setScalar(0.95);
    });
    // Tamsus žaizdos kanalas (matomas ištraukus peilį)
    const slit = new THREE.Mesh(
      new THREE.CircleGeometry(1, 24),
      new THREE.MeshPhysicalMaterial({ color: 0x2a0303, roughness: 0.15, clearcoat: 1, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    slit.scale.set(0.006, 0.022, 1);
    slit.position.copy(p).addScaledVector(n, 0.001);
    slit.lookAt(p.clone().add(n));
    slit.visible = false;
    this.cavity.add(slit);
    this.liverWound = slit;
    // Peilio ašmenys nukreipti į žaizdą
    const from = this.knife.position.clone();
    const dir = p.clone().add(new THREE.Vector3(0, -0.06, 0)).sub(from).normalize();
    this.knife.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  }

  /** Blužnies atvejo žymės (atskirai, kad bendros struktūros – inkstas, kasa – kituose atvejuose liktų savo vietoje). */
  private readonly spleenMarkers = new Map<TargetId, THREE.Vector3>();
  private marker(id: TargetId): THREE.Vector3 | undefined {
    return (this.caseId === 'spleen' ? this.spleenMarkers.get(id) : undefined) ?? this.markers.get(id) ?? this.spleenMarkers.get(id);
  }

  private addZone(id: TargetId, p: THREE.Vector3, parent?: THREE.Object3D, store?: Map<TargetId, THREE.Vector3>): void {
    (store ?? this.markers).set(id, p);
    const zone = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    zone.position.copy(p);
    zone.position.y += 0.004;
    if (parent) {
      parent.add(zone);
      this.addTarget(zone, id, false);
    } else this.cavityTarget(zone, id);
    this.zones.push(zone);
  }

  /** Žymės vieta ekrane (NDC), jei žinoma. */
  markerNdc(id: TargetId): { x: number; y: number } | null {
    if (id === 'knife') {
      const v = this.knife.localToWorld(new THREE.Vector3(0, 0.08, 0)).project(this.camera);
      return { x: v.x, y: v.y };
    }
    if (id === 'skin' && this.fasciaShut) {
      const zc = (this.lz0 + this.lz1) / 2;
      const v = new THREE.Vector3(0, this.heightAt(0, zc) + 0.003, zc).project(this.camera);
      return { x: v.x, y: v.y };
    }
    const m = this.marker(id);
    if (!m) return null;
    const v = m.clone();
    v.y += 0.004;
    v.project(this.camera);
    return { x: v.x, y: v.y };
  }

  setGentle(g: boolean): void {
    this.gentle = g;
    this.bloodMat.color.set(g ? 0x2a1a1a : 0x3a0000);
  }

  private addTarget(o: THREE.Object3D, id: TargetId, add = true): void {
    o.userData.target = id;
    if (add) this.scene.add(o);
    this.targets.push(o);
    const list = this.byId.get(id) ?? [];
    list.push(o);
    this.byId.set(id, list);
    o.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
  }

  private cavityTarget(o: THREE.Object3D, id: TargetId): void {
    this.cavity.add(o);
    this.addTarget(o, id, false);
  }

  private instrument(id: ToolId): THREE.Group {
    let g = this.instrumentCache.get(id);
    if (!g) {
      g = buildInstrument(id);
      this.instrumentCache.set(id, g);
    }
    return g;
  }

  /** Rankoje laikomas instrumentas (seka pelę). */
  setHeld(id: ToolId): void {
    if (this.heldId === id) return;
    if (this.held) this.scene.remove(this.held);
    this.heldId = id;
    this.held = this.heldCache.get(id) ?? this.instrument(id).clone();
    this.heldCache.set(id, this.held);
    this.held.scale.setScalar(id === 'retractor' ? 0.8 : 0.9);
    this.scene.add(this.held);
  }

  rotateHeld(delta: number): void {
    this.heldRot += delta;
  }

  /** Trumpas „panaudojimo“ judesys; paspaudus kepenis jų paviršius įlinksta. */
  useAnim(ndc?: THREE.Vector2): void {
    this.dip = 1;
    if (!ndc || !this.liverSoft || !this.cavity.visible) return;
    this.ray.setFromCamera(ndc, this.camera);
    const liver = (this.byId.get('liver') ?? []).filter((o) => o.name);
    const h = this.ray.intersectObjects(liver, true)[0];
    if (h) this.liverSoft.press(h.point);
  }

  /** Asistento laikomas instrumentas rodomas šalia žaizdos. */
  setAssistant(id: ToolId | null): void {
    if (this.assistantId === id) return;
    if (this.assistantModel) this.scene.remove(this.assistantModel);
    this.assistantModel = null;
    this.assistantId = id;
    if (!id) return;
    const m = this.assistCache.get(id) ?? this.instrument(id).clone();
    this.assistCache.set(id, m);
    m.scale.setScalar(1.25);
    if (id === 'suction') {
      m.position.set(0.09, 1.04, -0.18);
      m.rotation.set(0.5, 0, 0.6);
    } else if (id === 'hands') {
      m.position.set(-0.06, 1.06, -0.36);
      m.rotation.set(-1.2, 0, 0);
    } else {
      m.position.set(0, 1.1, -0.02);
    }
    this.assistantModel = m;
    this.scene.add(m);
  }

  /** Pelės padėtis: instrumentas „paliečia“ paviršių po žymekliu. */
  aim(ndc: THREE.Vector2): void {
    this.ray.setFromCamera(ndc, this.camera);
    // Tik struktūros ir oda (ne visa operacinė): pigiau kiekvienam kadrui
    const cands = [...this.targets.filter((t) => isVisible(t)), this.skinMesh ?? this.torso];
    const hits = this.ray.intersectObjects(cands, true);
    const hit = hits.find((h) => isVisible(h.object) && (h.object as THREE.Mesh).material && ((h.object as THREE.Mesh).material as THREE.Material).visible !== false);
    if (hit) this.heldGoal.copy(hit.point);
    else this.heldGoal.copy(this.ray.ray.at(1.0, new THREE.Vector3()));
  }

  /** Pjūvio linijos galai (z), linija eina nuo krūtinkaulio ataugos link gaktos. */
  static readonly LINE_Z0 = -0.39;
  static readonly LINE_Z1 = -0.06;
  /** Dabartinės srities pjūvio linija (pilvas – vidurio linija, krūtinė – krūtinkaulis). */
  lz0 = OperatingScene.LINE_Z0;
  lz1 = OperatingScene.LINE_Z1;

  /** Kur pjūvio juostoje yra žymeklis (z), arba null. */
  incisionZ(ndc: THREE.Vector2): number | null {
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.intersectObject(this.incisionBand, false)[0];
    if (!hit || !this.incisionBand.visible) return null;
    return Math.max(this.lz0, Math.min(this.lz1, hit.point.z));
  }

  /** Rodo vedamo pjūvio dalį tarp z0 ir z1. */
  showCut(z0: number | null, z1 = 0): void {
    if (z0 === null) {
      this.cutLine.visible = false;
      return;
    }
    const a = Math.min(z0, z1), b = Math.max(z0, z1);
    this.cutLine.visible = true;
    if (this.cutFitted) {
      // Vamzdelis per visą liniją, rodoma tik nupjauta dalis (drawRange)
      const L = this.lz1 - this.lz0;
      const s0 = Math.floor(((a - this.lz0) / L) * OperatingScene.CUT_SEG);
      const s1 = Math.max(s0 + 1, Math.ceil(((b - this.lz0) / L) * OperatingScene.CUT_SEG));
      const per = OperatingScene.CUT_RAD * 6;
      this.cutLine.geometry.setDrawRange(s0 * per, (s1 - s0) * per);
    } else {
      this.cutLine.scale.z = Math.max(0.002, b - a);
      this.cutLine.position.z = (a + b) / 2;
    }
  }

  // T25.2: kraujo krešėjimas, audinių drėgnumas, kraujas ant servetėlių ir pirštinių
  private freshness = 1;
  private wet = 1;
  private wetSet = -1;
  private gloveBlood = 0;
  private readonly packShown = new Map<THREE.Mesh, number>();
  private static readonly FRESH = new THREE.Color(0x6a0000);
  private static readonly CLOT = new THREE.Color(0x200303);
  private updateClotAndWet(dt: number, s: Snapshot | null, bleed: number, level: number, near: number): void {
    const open = !!s?.flags.peritoneumOpen;
    // Šviežias kraujas (kraujavimas, išsiurbus lieka šviežias sluoksnis) – ryškus ir blizgus; stovintis krešėja per ~3 min.
    this.freshness = freshnessStep(this.freshness, bleed, this.poolMl, dt);
    if (!this.gentle) {
      const c = 1 - this.freshness;
      this.bloodMat.color.copy(OperatingScene.FRESH).lerp(OperatingScene.CLOT, c);
      const bm = this.bloodMat as THREE.MeshPhysicalMaterial;
      bm.roughness = 0.04 + 0.3 * c;
      bm.clearcoat = 1 - 0.55 * c;
      for (const [m] of this.films) (m.material as THREE.MeshPhysicalMaterial).color.setScalar(1 - 0.45 * c);
    }
    // Drėgnumas: ką tik atverta ir kraujuojant – šlapia; laikui bėgant ir prikimšus servetėlių – sausėja
    const packed = (s?.flags.packed.length ?? 0) + (s?.flags.liverPacked ? 2 : 0);
    const age = s ? Math.max(0, s.opTime) : 0;
    const target = wetTarget(open, age, level, near, packed);
    this.wet += (target - this.wet) * (1 - Math.exp(-dt * 0.5));
    if (Math.abs(this.wet - this.wetSet) > 0.01) {
      this.wetSet = this.wet;
      setWetness(this.wet);
    }
    // Servetėlės: įdėta servetėlė per ~25 s prisigeria kraujo
    const soak = (m: THREE.Mesh) => {
      if (!m.visible) { this.packShown.delete(m); return; }
      const now = s ? s.opTime : this.t; // žaidimo laikas (testuose pagreitintas)
      if (!this.packShown.has(m)) this.packShown.set(m, now);
      const k = soakLevel(now - this.packShown.get(m)!) * (this.gentle ? 0.4 : 1);
      // Prisigėrusi servetėlė – tamsiai raudona (tekstūros dėmės lieka matomos)
      (m.material as THREE.MeshStandardMaterial).color.setRGB(1 - 0.3 * k, 1 - 0.72 * k, 1 - 0.72 * k);
    };
    for (const m of this.packs.values()) soak(m);
    for (const m of this.liverPacks.children) soak(m as THREE.Mesh);
    // Pirštinės: atvėrus – keli lašai, kiekviena minutė su rankomis žaizdoje – daugiau kraujo
    if (open) this.gloveBlood = Math.max(this.gloveBlood, 0.25);
    if (this.hands.visible) this.gloveBlood = Math.min(1, this.gloveBlood + dt / 40);
    if (s?.phase === 'prep') this.gloveBlood = 0;
    setGloveBlood(this.gentle ? this.gloveBlood * 0.4 : this.gloveBlood);
  }

  /**
   * Kraujas: lašai iš žaizdos (arterinis šviesesnis ir pulsuoja pagal pulsą, veninis tamsesnis ir teka tolygiai),
   * kraujo lygis ertmėje kyla nuo kraujavimo ir krenta išsiurbus.
   */
  private updateBlood(dt: number, s: Snapshot | null, bleed: number): void {
    // Šlaunis: kraujas matomas atvėrus kirkšnį ar žaizdą (turniketą atlaisvinus)
    const open = this.region === 'thigh' ? !!(s?.flags.incision || (s as Snapshot & { thigh?: { explored: boolean } } | null)?.thigh?.explored) : !!s?.flags.peritoneumOpen;
    const knifeOut = !!s?.flags.knifeOut;
    const hr = s?.vitals.hr ?? 80;
    const arterial = !!s?.arterial;
    // Tas pats sistolės ritmas kaip plakančios širdies (staigus pliūpsnis, ilgesnė pauzė)
    const beat = heartbeat(this.t, hr);
    // Lygis ertmėje
    if (s && s.suctionAt !== this.lastSuctionSeen) {
      if (this.lastSuctionSeen >= 0 || s.suctionAt > 0) this.poolMl = Math.min(this.poolMl, 40);
      this.lastSuctionSeen = s.suctionAt;
    }
    if (s?.flags.assistant === 'suction') this.poolMl = Math.max(0, this.poolMl - 400 * dt);
    if (open && s?.phase === 'op') this.poolMl = Math.min(1500, this.poolMl + (bleed / 60) * dt * 3);
    if (open && !s?.flags.suctioned) this.poolMl = Math.max(this.poolMl, 1200);
    const level = Math.min(1, this.poolMl / 1200);
    const near = Math.min(1, bleed / 150);
    for (const [m, nearWound] of this.films) {
      const o = (0.3 + 0.5 * level + (nearWound && knifeOut ? 0.4 * near : 0)) * (this.gentle ? 0.5 : 1);
      (m.material as THREE.MeshPhysicalMaterial).opacity = Math.min(0.95, o);
    }
    this.updateClotAndWet(dt, s, bleed, level, near);
    this.bloodPool.scale.y = 1 + level * 30;
    this.bloodPool.position.y = 0.94 + level * 0.06;
    this.bloodMat.opacity = this.gentle ? 0.45 : 0.6 + level * 0.3;
    // T35: širdies žaizda – pulsuojanti srovė iš skylės, kol neužspausta pirštu
    const hw = this.chestParts.get('heartWound');
    const heartSpurt = (this.region === 'chest' && arterial && !!hw && isVisible(hw)) || (this.region === 'head' && arterial);
    if (heartSpurt && this.region === 'chest') hw!.getWorldPosition(this.bleedSpot.position);
    const flowing = heartSpurt || (open && knifeOut);
    // Taškas žaizdoje
    this.bleedSpot.visible = flowing && (bleed > 15 || heartSpurt);
    this.bleedSpot.scale.set(1.6, 0.5, 1.2).multiplyScalar(Math.min(1.8, 0.7 + bleed / 400) * (1 + (arterial ? 0.35 * beat : 0)));
    if (this.falciBleed?.visible) this.falciBleed.scale.set(1.6, 0.5, 1.2).multiplyScalar(1 + 0.4 * beat);
    (this.bleedSpot.material as THREE.MeshStandardMaterial).color.setHex(arterial ? 0xb81010 : 0x5a0606);
    // Lašai
    const rate = flowing ? Math.min(160, bleed * (this.gentle ? 0.15 : 0.45)) * (arterial ? 0.3 + 1.4 * beat : 1) : 0;
    this.emitAcc += rate * dt;
    const origin = this.bleedSpot.position;
    while (this.emitAcc >= 1) {
      this.emitAcc -= 1;
      const i = this.dropNext;
      this.dropNext = (this.dropNext + 1) % 240;
      const spd = arterial ? 0.25 + 0.2 * beat : 0.04;
      this.dropPos.set([origin.x, origin.y + 0.005, origin.z], i * 3);
      this.dropVel.set([(Math.random() - 0.3) * spd * 0.6, spd * (0.6 + Math.random() * 0.6), (Math.random() - 0.5) * spd * 0.6], i * 3);
      this.dropLife[i] = 1;
      this.drops.setColorAt(i, this.tmpC.set(arterial ? 0xc01818 : 0x4a0404));
    }
    let any = false;
    for (let i = 0; i < 240; i++) {
      if (this.dropLife[i]! <= 0) continue;
      any = true;
      this.dropLife[i]! -= dt * 1.2;
      this.dropVel[i * 3 + 1]! -= 9.8 * dt * 0.35;
      this.dropPos[i * 3]! += this.dropVel[i * 3]! * dt;
      this.dropPos[i * 3 + 1]! += this.dropVel[i * 3 + 1]! * dt;
      this.dropPos[i * 3 + 2]! += this.dropVel[i * 3 + 2]! * dt;
      const floor = this.bloodPool.position.y;
      if (this.dropPos[i * 3 + 1]! < floor) this.dropLife[i] = 0;
      const sc = this.dropLife[i]! > 0 ? 0.6 + this.dropLife[i]! * 0.6 : 0;
      this.tmpM.makeScale(sc, sc * 1.4, sc).setPosition(this.dropPos[i * 3]!, this.dropPos[i * 3 + 1]!, this.dropPos[i * 3 + 2]!);
      this.drops.setMatrixAt(i, this.tmpM);
    }
    if (any || rate > 0) {
      this.drops.instanceMatrix.needsUpdate = true;
      if (this.drops.instanceColor) this.drops.instanceColor.needsUpdate = true;
    }
  }

  /** Taikinio centro vieta ekrane (testams): NDC koordinatės. */
  ndcOf(id: TargetId): { x: number; y: number } | null {
    const objs = (this.byId.get(id) ?? []).filter((o) => isVisible(o));
    const o = objs[objs.length - 1];
    if (!o) return null;
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    c.project(this.camera);
    return { x: c.x, y: c.y };
  }

  /** Grąžina taikinį po pelės žymekliu (NDC koordinatės). */
  pick(ndc: THREE.Vector2): TargetId | null {
    this.ray.setFromCamera(ndc, this.camera);
    // Parinkimo tvarka: peilis, oda (segikliui), fascija (siuvimui), zonos, visa kita
    // Peilis parenkamas tik už rankenos (ašmenys neturi uždengti po jais esančių struktūrų)
    // Pleuros dreno vietos – pirmiausia (peilis gali būti įsmigęs šalia)
    {
      const dz = this.zones.filter((q) => (q.userData.target === 'drainR' || q.userData.target === 'drainL') && isVisible(q.parent ?? q));
      const d = this.ray.intersectObjects(dz, false)[0];
      if (d) return d.object.userData.target as TargetId;
    }
    if (this.knife.visible && this.ray.intersectObjects(this.knife.children.slice(0, 2), false).length) return 'knife';
    if (this.fasciaShut && this.ray.intersectObject(this.incisionBand, false).length) return 'skin';
    if (this.fascia.visible && !this.fasciaShut && this.ray.intersectObject(this.fascia, false).length) return 'fascia';
    // Pirmenybė paspaudimo zonoms (iš anksto parinktos matomos kiekvienos struktūros vietos)
    {
      // Zonos tik matomoje srityje (pilvo ertmė arba atverta krūtinė, dreno vietos)
      const z = this.ray.intersectObjects(this.zones.filter((q) => isVisible(q.parent ?? q)), false)[0];
      if (z) return z.object.userData.target as TargetId;
    }
    const hits = this.ray.intersectObjects(this.targets.filter((t) => isVisible(t)), true);
    for (const h of hits) {
      if (h.object === this.knife.children[2]) continue;
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.target === undefined) o = o.parent;
      if (o) return o.userData.target as TargetId;
    }
    return null;
  }

  highlight(ids: string[]): void {
    while (this.rings.length < 6) {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.016, 24), new THREE.MeshBasicMaterial({ color: 0xffd040, transparent: true, depthTest: false, side: THREE.DoubleSide }));
      r.rotation.x = -Math.PI / 2;
      r.renderOrder = 10;
      r.visible = false;
      this.scene.add(r);
      this.rings.push(r);
    }
    this.rings.forEach((r) => (r.visible = false));
    ids.slice(0, 6).forEach((id, i) => {
      let m = this.marker(id as TargetId);
      if (!m && id === 'skin') m = new THREE.Vector3(0, 1.08, -0.22);
      if (!m && id === 'knife') m = this.knife.position.clone();
      if (!m && (id === 'falciform' || id === 'fascia' || id === 'peritoneum')) {
        const o = this.byId.get(id as TargetId)?.[0];
        if (o) m = o.getWorldPosition(new THREE.Vector3());
      }
      if (m) {
        this.rings[i]!.position.set(m.x, m.y + 0.006, m.z);
        this.rings[i]!.visible = true;
      }
    });
    for (const m of this.highlighted) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.emissive) mat.emissive.setHex(m.userData.baseEmissive ?? 0);
    }
    this.highlighted.clear();
    for (const id of ids) {
      for (const o of this.byId.get(id as TargetId) ?? []) {
        o.traverse((c) => {
          const m = c as THREE.Mesh;
          const mat = m.material as THREE.MeshStandardMaterial | undefined;
          if (m.isMesh && mat?.emissive) {
            if (m.userData.baseEmissive === undefined) m.userData.baseEmissive = mat.emissive.getHex();
            this.highlighted.add(m);
          }
        });
      }
    }
  }

  // ---------- Durtinė žaizda (1000 dūrių) ----------
  private stab: StabPoint | null = null;
  /** Ar peilis pasiekė kepenis (rodoma kepenų žaizda). */
  private liverHit = true;
  private readonly injuryMarks: THREE.Mesh[] = [];

  private injuryMark(i: number): THREE.Mesh {
    while (this.injuryMarks.length <= i) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshPhysicalMaterial({ color: 0x5a0808, emissive: 0x200000, roughness: 0.15, clearcoat: 1 }));
      m.scale.set(1.5, 0.45, 1.1);
      m.visible = false;
      this.cavity.add(m);
      this.injuryMarks.push(m);
    }
    return this.injuryMarks[i]!;
  }

  /** Peilis įstatomas į įdūrio vietą pagal dūrio kryptį; pažeisto organo žaizdos – peilio kanale. */
  setStab(st: StabPoint | null): void {
    if (st === this.stab || (st && this.stab && st.i === this.stab.i)) return;
    this.stab = st;
    if (!st) return;
    if (st.region === 'thigh') {
      this.setThighStab(st);
      return;
    }
    if (st.region === 'head') {
      this.setHeadStab(st);
      return;
    }
    const e = new THREE.Vector3(...st.e);
    // T32: įdūrio taškas ant pakeistos kūno formos odos (plotis ir pilvo išsipūtimas)
    if (this.bodyKey) { const y0 = e.y; e.x *= this.bodySx(e.z); e.y = this.bodyY(e.x / this.bodySx(e.z), y0, e.z); }
    const d = new THREE.Vector3(...st.d).normalize();
    // Ašmenys 12,5 cm: jei dūris seklesnis, peilis kyšo ir matosi dalis ašmenų (gilesnis – įsmeigtas iki antdėklo)
    const out = Math.max(0, 0.125 - st.len / 1000);
    this.knife.position.copy(e).addScaledVector(d, -out);
    this.knife.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d);
    this.knifeFix.position.copy(e).addScaledVector(d, -0.004);
    // Marlės ritinėliai guli ant odos: orientacija pagal odos normalę įdūrio vietoje
    const hx = (this.heightAt(e.x + 0.01, e.z) - this.heightAt(e.x - 0.01, e.z)) / 0.02;
    const hz = (this.heightAt(e.x, e.z + 0.01) - this.heightAt(e.x, e.z - 0.01)) / 0.02;
    const nSkin = new THREE.Vector3(-hx, 1, -hz).normalize();
    this.knifeFix.position.set(e.x, this.heightAt(e.x, e.z), e.z);
    this.knifeFix.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nSkin);
    // Ritinėliai – skersai kūno, peilis tarp jų
    this.knifeFix.rotateZ(Math.atan2(d.x, d.z) + Math.PI / 2);
    // 6 atvejis: skeveldrų įėjimo žaizdos ant odos (mažos tamsios, nelygios)
    this.placeFragMarks(st);
    const lh = hitPoint(st, 'liver');
    this.liverHit = !!lh;
    if (lh && this.liverWound) {
      const p = new THREE.Vector3(...lh);
      this.liverWound.position.copy(p).addScaledVector(d, -0.002);
      this.liverWound.lookAt(p.clone().sub(d));
      this.bleedSpot.position.set(p.x, p.y + 0.003, p.z);
      this.balloon.position.set(p.x, p.y + 0.004, p.z);
      this.sutures.children.forEach((sm, i) => sm.position.set(p.x - 0.018 + i * 0.012, p.y + 0.002, p.z));
    } else {
      // Pagrindinis kraujavimas – pirmame pažeistame organe (arba pilvo sienoje)
      const first = st.hits[0];
      const hp = first ? hitPoint(st, first[0]) : null;
      if (hp) this.bleedSpot.position.set(hp[0], hp[1] + 0.003, hp[2]);
    }
  }

  private fragMarks: THREE.Group | null = null;
  private placeFragMarks(st: StabPoint): void {
    if (!this.fragMarks) {
      this.fragMarks = new THREE.Group();
      this.fragMarks.name = 'fragMarks';
      this.scene.add(this.fragMarks);
    }
    const g = this.fragMarks;
    for (const c of [...g.children]) { g.remove(c); (c as THREE.Mesh).geometry.dispose(); }
    if (!st.blast) return;
    const mat = new THREE.MeshPhysicalMaterial({ color: 0x3a0606, roughness: 0.3, clearcoat: 0.6 });
    st.blast.forEach((f, k) => {
      const geo = new THREE.SphereGeometry(0.0035 + (k % 3) * 0.0012, 8, 6);
      const m = new THREE.Mesh(geo, mat);
      let x = f.e[0];
      if (this.bodyKey) x *= this.bodySx(f.e[2]);
      m.position.set(x, this.skinY(x, f.e[2]) + 0.0004, f.e[2]);
      m.scale.set(1.3, 0.35, 0.9 + (k % 2) * 0.5);
      m.rotation.y = k * 1.7;
      g.add(m);
    });
  }

  // ---------- Krūtinė (durtinė krūtinės žaizda) ----------
  private region: 'abdomen' | 'chest' | 'thigh' | 'head' = 'abdomen';
  private drape!: THREE.Mesh;
  private chestRig: THREE.Group | null = null;
  private chestParts = new Map<string, THREE.Object3D>();
  private sternumHalves: THREE.Mesh[] = [];
  private drainTubes: Record<'R' | 'L', THREE.Mesh> | null = null;
  private chestLoading = false;
  // Krūtinkaulis: nuo jungo duobės (1 šonkaulio viršus, z ≈ −0,61) iki krūtinkaulio ataugos (pilvo pjūvio pradžia)
  private static readonly CHEST_Z0 = -0.6;
  private static readonly CHEST_Z1 = -0.425;

  /** Sritis: pilvas (vidurio laparotomija) arba krūtinė (krūtinkaulio perpjovimas). */
  setRegion(r: 'abdomen' | 'chest' | 'thigh' | 'head'): void {
    if (r === this.region) return;
    this.region = r;
    const chest = r === 'chest';
    this.lz0 = chest ? OperatingScene.CHEST_Z0 : OperatingScene.LINE_Z0;
    this.lz1 = chest ? OperatingScene.CHEST_Z1 : OperatingScene.LINE_Z1;
    this.drape.geometry.dispose();
    this.drape.geometry = this.skinMesh ? this.buildDrape() : chest ? drapeGeometry(0.17, -0.63, -0.405, (x, z) => this.skinOrNaN(x, z)) : drapeGeometry(0.135, -0.43, -0.01);
    // Po pečiais ir kaklu – antras apklotas (pro tarpą tarp odos ir apkloto nesimato stalo)
    if (!this.drapeUnder) {
      this.drapeUnder = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.2).rotateX(-Math.PI / 2), this.drape.material as THREE.Material);
      this.drapeUnder.position.set(0, 0.93, -0.72);
      this.scene.add(this.drapeUnder);
    }
    this.drapeUnder.visible = chest && !this.anesthesia;
    this.retractor.visible = false;
    if (this.sternRetractor) this.sternRetractor.visible = false;
    // Su lauku susiję daiktai perkeliami į naujos srities centrą
    const dz = (this.lz0 + this.lz1) / 2 - (OperatingScene.LINE_Z0 + OperatingScene.LINE_Z1) / 2;
    this.retractor.position.z = chest ? 0 : dz;
    this.staples.position.z = dz;
    this.npwt.position.z = -0.22 + dz;
    if (this.cutFitted) this.fitIncisionToSkin();
    this.woundShapeKey = '';
    if (this.chestRig) this.chestRig.visible = false;
  }

  /** Krūtinkaulio pusė: 9 mm pločio, 12 mm storio juosta, einanti odos lenkimu (žemiau odos 4 mm). */
  private sternumGeometry(z0: number, z1: number): THREE.BufferGeometry {
    const N = 16, W = 0.009, T = 0.012;
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const z = z0 + ((z1 - z0) * i) / N;
      const y = this.heightAt(0, z) - 0.004;
      for (const [x, yy] of [[-W, y], [W, y], [W, y - T], [-W, y - T]] as const) pos.push(x, yy, z);
    }
    for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
      const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = a + 4, d = b + 4;
      idx.push(a, c, b, b, c, d);
    }
    const last = N * 4;
    idx.push(0, 1, 2, 0, 2, 3, last, last + 2, last + 1, last, last + 3, last + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /** Krūtinkaulio skėtiklis (Finochietto tipo): dvi mentės už krūtinkaulio kraštų ir dantytas skersinis žaizdos apačioje. */
  private sternRetractor: THREE.Group | null = null;
  private buildSternRetractor(): THREE.Group {
    const steel = STEEL;
    const g = new THREE.Group();
    const zc = (OperatingScene.CHEST_Z0 + OperatingScene.CHEST_Z1) / 2, len = 0.09;
    const y = this.heightAt(0, zc);
    const zBar = OperatingScene.CHEST_Z0 - 0.004;
    const yBar = this.heightAt(0, zBar) + 0.012;
    // T27: lenktos mentės, rankos, dantytas skersinis (props.ts)
    g.add(buildSternal(zc, y, zBar, yBar));
    void steel; void len;
    g.visible = false;
    this.scene.add(g);
    return g;
  }

  /** Įkelia krūtinės organus (BodyParts3D, CC BY 4.0) ir sukuria krūtinkaulį, širdiplėvę, dreno vietas. */
  async loadChest(url: string): Promise<void> {
    if (this.chestRig || this.chestLoading) return;
    this.chestLoading = true;
    const gltf = await new GLTFLoader().loadAsync(url);
    const rig = new THREE.Group();
    rig.name = 'chestRig';
    const MAT: Record<string, { id: TargetId | null; color: number; rough: number; opacity?: number; cut?: boolean }> = {
      heart: { id: 'heart', color: 0x8a2420, rough: 0.3 },
      lungR: { id: 'lungR', color: 0xc76f6c, rough: 0.6 },
      lungL: { id: 'lungL', color: 0xc76f6c, rough: 0.6 },
      ribs: { id: null, color: 0xe6dcc6, rough: 0.6, cut: true },
      aortaT: { id: 'aortaT', color: 0xd88a80, rough: 0.35 },
      // T31: didžiųjų kraujagyslių sienelė blyškiai rausva (ne violetinis gumulas), tuščioji vena – melsva
      pulmTrunk: { id: 'pulmTrunk', color: 0xc9a29a, rough: 0.4 },
      svc: { id: 'svc', color: 0x6a5a86, rough: 0.35 },
      ita: { id: 'ita', color: 0xd88a80, rough: 0.35 },
    };
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m.name || m.parent?.name || '').includes('__lod1')) meshes.push(m);
    });
    for (const m of meshes) {
      const name = (m.name || m.parent?.name || '').replace(/_\d+$/, '');
      const info = MAT[name];
      if (!info) continue;
      // Plaučiai – iškilasis apvalkalas be bendrų viršūnių: sujungus viršūnes normalės glotnios (be briaunų)
      let geo = m.geometry;
      if (name === 'lungR' || name === 'lungL' || name === 'heart') {
        geo.deleteAttribute('normal'); // kitaip skirtingos normalės neleistų sujungti viršūnių
        geo.deleteAttribute('uv');
        geo = mergeVertices(geo, 1e-4);
      }
      geo.computeVertexNormals();
      m.geometry = geo;
      // T35: širdis – BodyParts3D forma (scripts/build-heart.ts) su riebalais vagose (viršūnių spalvos);
      // matinė ir drėgna: mažas, išsklaidytas clearcoat, švelnus sheen kaip šviesos sklaida audinyje
      const mat = name === 'heart'
        ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, clearcoat: 0.22, clearcoatRoughness: 0.35, sheen: 0.6, sheenColor: new THREE.Color(0xc05040), sheenRoughness: 0.55 })
        : new THREE.MeshPhysicalMaterial({ color: info.color, roughness: info.rough, clearcoat: 0.6, transparent: info.opacity !== undefined, opacity: info.opacity ?? 1 });
      if (info.cut) addWoundCut(mat);
      const mesh = new THREE.Mesh(m.geometry, mat);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      rig.add(mesh);
      if (info.id) this.addTarget(mesh, info.id, false);
      this.chestParts.set(name, mesh);
      // T25.3: širdis ir plaučiai juda apie savo centrą (geometrija sucentruojama, padėtis – centre)
      if (name === 'heart' || name === 'lungR' || name === 'lungL') {
        mesh.geometry.computeBoundingBox();
        const c = mesh.geometry.boundingBox!.getCenter(new THREE.Vector3());
        mesh.geometry.translate(-c.x, -c.y, -c.z);
        mesh.position.copy(c);
      }
    }
    // Širdiplėvė: permatomas maišelis aplink širdį
    const heart = this.chestParts.get('heart');
    if (heart) {
      const hb = new THREE.Box3().setFromObject(heart);
      const c = hb.getCenter(new THREE.Vector3()), sz = hb.getSize(new THREE.Vector3());
      const sac = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), new THREE.MeshPhysicalMaterial({ color: 0xe8d4b0, roughness: 0.3, transparent: true, opacity: 0.55, clearcoat: 1 }));
      sac.scale.set(sz.x * 1.12, sz.y * 1.12, sz.z * 1.12);
      sac.position.copy(c);
      sac.name = 'pericardium';
      sac.userData.base = sac.scale.clone();
      // T31: atverta širdiplėvė – plonas maišelis, prakirptas iš priekio (anga į viršų), kraštai atlenkti į šonus
      const open = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 28, 18, Math.PI * 0.62, Math.PI * 1.76, 0, Math.PI),
        new THREE.MeshPhysicalMaterial({ color: 0xeadbc4, roughness: 0.35, transparent: true, opacity: 0.4, clearcoat: 1, side: THREE.DoubleSide }),
      );
      open.rotation.x = -Math.PI / 2; // anga – į viršų (į kamerą)
      open.scale.set(sz.x * 1.25, sz.z * 1.18, sz.y * 1.02);
      open.position.copy(c).add(new THREE.Vector3(0, -sz.y * 0.12, 0));
      open.visible = false;
      rig.add(open);
      this.chestParts.set('pericardiumOpen', open);
      // T35: vainikinės arterijos ir širdies venos – BodyParts3D modeliai (riebalų vagose), plaka kartu su širdimi
      for (const m of meshes) {
        const nm = (m.name || m.parent?.name || '').replace(/_\d+$/, '');
        if (nm !== 'coronaries' && nm !== 'cardiacVeins') continue;
        const g = m.geometry.clone();
        g.deleteAttribute('normal');
        const gm = mergeVertices(g, 1e-5);
        gm.computeVertexNormals();
        gm.translate(-heart.position.x, -heart.position.y, -heart.position.z);
        const v = new THREE.Mesh(gm, nm === 'coronaries' ? tissue(TISSUE.artery) : tissue(TISSUE.vein));
        v.name = nm;
        heart.add(v);
      }
      // Širdies žaizda: tamsi skylė su paburkusiu kraštu (peilio kanalo vietoje), siūlės – susiuvus
      const holeG = new THREE.Group();
      holeG.name = 'heartWound';
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.0042, 20), new THREE.MeshStandardMaterial({ color: 0x1a0202, roughness: 0.25 }));
      hole.scale.set(1, 0.45, 1);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0046, 0.0012, 6, 24), new THREE.MeshPhysicalMaterial({ color: 0x5a0a08, roughness: 0.3, clearcoat: 0.5 }));
      rim.scale.set(1, 0.5, 1);
      holeG.add(hole, rim);
      const stitches = new THREE.Group();
      stitches.name = 'heartStitches';
      for (let i = -1; i <= 1; i++) {
        const st = new THREE.Mesh(new THREE.TorusGeometry(0.0022, 0.0004, 4, 10, Math.PI), new THREE.MeshStandardMaterial({ color: 0x20304a, roughness: 0.4 }));
        st.position.x = i * 0.003;
        stitches.add(st);
      }
      holeG.visible = stitches.visible = false;
      heart.add(holeG, stitches);
      this.chestParts.set('heartWound', holeG);
      this.chestParts.set('heartStitches', stitches);
      rig.add(sac);
      this.addTarget(sac, 'pericardium', false);
      this.chestParts.set('pericardium', sac);
    }
    // Krūtinkaulis: dvi pusės, perpjovus išskėčiamos
    for (const sx of [-1, 1]) {
      const z0 = OperatingScene.CHEST_Z0 + 0.005, z1 = OperatingScene.CHEST_Z1;
      const half = new THREE.Mesh(this.sternumGeometry(z0, z1), new THREE.MeshPhysicalMaterial({ color: 0xd9c9a8, roughness: 0.55 }));
      half.userData.sx = sx;
      rig.add(half);
      this.addTarget(half, 'sternum', false);
      this.sternumHalves.push(half);
    }
    // Ertmė (siurbimui, skėtikliui)
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.01, 0.22), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, 0.99, (OperatingScene.CHEST_Z0 + OperatingScene.CHEST_Z1) / 2);
    rig.add(hit);
    this.addTarget(hit, 'chest', false);
    this.scene.add(rig);
    this.chestRig = rig;
    this.sternRetractor = this.buildSternRetractor();
    // Paspaudimo zonos: matomos vietos atvertoje krūtinėje (tik atvėrus) ir krūtinkaulis (įpjovus odą)
    const openZones = new THREE.Group();
    openZones.name = 'chestOpenZones';
    rig.add(openZones);
    this.chestParts.set('openZones', openZones);
    rig.updateMatrixWorld(true); // širdiplėvės padėtis ir mastelis turi būti pritaikyti prieš spindulį
    const zoneAt = (id: TargetId, x: number, z: number) => {
      const objs = (this.byId.get(id) ?? []).filter((o) => o.name);
      this.ray.set(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
      const h = objs.length ? this.ray.intersectObjects(objs, true)[0] : undefined;
      this.addZone(id, h ? h.point.clone() : new THREE.Vector3(x, 0.99, z), openZones);
    };
    const sternZones = new THREE.Group();
    rig.add(sternZones);
    this.chestParts.set('sternZones', sternZones);
    const sz = (OperatingScene.CHEST_Z0 + OperatingScene.CHEST_Z1) / 2;
    this.addZone('sternum', new THREE.Vector3(0, this.heightAt(0, sz) - 0.006, sz), sternZones);
    const hc = heart ? new THREE.Box3().setFromObject(heart).getCenter(new THREE.Vector3()) : new THREE.Vector3(0.02, 0.97, -0.48);
    zoneAt('heart', hc.x - 0.005, hc.z);
    zoneAt('pericardium', hc.x - 0.02, hc.z - 0.02);
    zoneAt('lungR', -0.05, -0.56);
    zoneAt('lungL', 0.05, -0.6);
    zoneAt('aortaT', 0.01, -0.58);
    zoneAt('pulmTrunk', 0.02, -0.56);
    zoneAt('svc', -0.02, -0.6);
    zoneAt('ita', -0.03, -0.62);
    // Krūtinės ertmė (skėtikliui, koaguliatoriui, siurbtukui): apatinis dešinysis žaizdos kampas, toliau nuo širdies
    {
      this.ray.set(new THREE.Vector3(-0.045, 2, -0.455), new THREE.Vector3(0, -1, 0));
      const objs = ['lungR', 'heart', 'ribs'].map((n) => this.chestParts.get(n)).filter((o): o is THREE.Object3D => !!o);
      const h = this.ray.intersectObjects(objs, true)[0];
      this.addZone('chest', h ? h.point.clone() : new THREE.Vector3(-0.045, 0.99, -0.455), openZones);
    }
    // Pleuros dreno vietos: 5 tarpšonkaulis, šonuose (matomos ir neatvėrus krūtinės)
    const drainParent = new THREE.Group();
    this.scene.add(drainParent);
    this.drainTubes = {} as Record<'R' | 'L', THREE.Mesh>;
    for (const [side, x] of [['R', -0.145], ['L', 0.145]] as ['R' | 'L', number][]) {
      const z = -0.5;
      const y = this.heightAt(x, z);
      const mark = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.011, 20), new THREE.MeshBasicMaterial({ color: 0x4a2a6a, side: THREE.DoubleSide }));
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(x, y + 0.002, z);
      drainParent.add(mark);
      this.addZone(side === 'R' ? 'drainR' : 'drainL', new THREE.Vector3(x, y, z), drainParent);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.5, 10), new THREE.MeshPhysicalMaterial({ color: 0xdfe8ee, transparent: true, opacity: 0.8, roughness: 0.1 }));
      tube.position.set(x + Math.sign(x) * 0.2, y - 0.04, z);
      tube.rotation.z = Math.PI / 2 - Math.sign(x) * 0.25;
      tube.visible = false;
      drainParent.add(tube);
      this.drainTubes[side] = tube;
    }
    drainParent.name = 'drainSites';
    this.chestParts.set('drainSites', drainParent);
    rig.visible = false;
    drainParent.visible = this.region === 'chest';
  }

  private heartWoundKey = '-';
  private heartWoundOn = false;
  /** Širdies žaizdos vieta: dūrio spindulio ir širdies paviršiaus susikirtimas (ramybės būsenoje), širdies koordinatėse. */
  private placeHeartWound(): void {
    const key = this.stab ? `${this.stab.i}` : '';
    if (key === this.heartWoundKey) return;
    const heart = this.chestParts.get('heart') as THREE.Mesh | undefined;
    const hw = this.chestParts.get('heartWound'), hs = this.chestParts.get('heartStitches');
    if (!heart || !hw || !hs) return;
    this.heartWoundKey = key;
    this.heartWoundOn = false;
    if (!this.stab || !this.stab.hits.some((h) => h[0] === 'heart')) return;
    const savedS = heart.scale.clone(), savedR = heart.rotation.clone(), savedP = heart.position.clone();
    if (heart.userData.base) heart.position.copy(heart.userData.base as THREE.Vector3);
    heart.scale.setScalar(this.heartScale);
    heart.rotation.set(0, 0, 0);
    heart.updateMatrixWorld(true);
    const o = new THREE.Vector3(...this.stab.e), d = new THREE.Vector3(...this.stab.d).normalize();
    this.ray.set(o, d);
    const h = this.ray.intersectObject(heart, false)[0];
    if (h) {
      const lp = heart.worldToLocal(h.point.clone());
      const n = (h.face?.normal ?? new THREE.Vector3(0, 1, 0)).clone().normalize();
      for (const g of [hw, hs]) {
        g.position.copy(lp).addScaledVector(n, 0.0006);
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      }
      this.heartWoundOn = true;
    }
    heart.scale.copy(savedS); heart.rotation.copy(savedR); heart.position.copy(savedP);
    heart.updateMatrixWorld(true);
  }

  private showChest(s: Snapshot | null): void {
    const chest = this.region === 'chest';
    const drainSites = this.chestParts.get('drainSites');
    const lungHit = !!this.stab?.hits.some((h) => ['lungR', 'lungL', 'ita'].includes(h[0]));
    if (drainSites) drainSites.visible = (chest || lungHit) && !!s;
    const dr = s?.flags.drains;
    if (this.drainTubes && !chest) {
      this.drainTubes.R.visible = !!dr?.R;
      this.drainTubes.L.visible = !!dr?.L;
    }
    if (!chest) {
      if (this.chestRig) this.chestRig.visible = false;
      return;
    }
    const f = s?.flags;
    const C = (s as (Snapshot & { master?: { chest?: { drains: { R: boolean; L: boolean }; pericardOpen: boolean; finger: boolean } } }) | null)?.master?.chest;
    const open = !!f?.peritoneumOpen;
    // Krūtinėje pilvo ertmė, pilvaplėvė ir fascija nerodomos
    this.cavity.visible = false;
    this.peritoneum.visible = false;
    this.fascia.visible = false;
    this.pringleClamp.visible = false;
    this.liverPacks.visible = false;
    this.balloon.visible = false;
    this.sutures.visible = false;
    if (this.liverWound) this.liverWound.visible = false;
    if (!this.chestRig) return;
    const closed = !!(f?.fasciaClosed);
    this.chestRig.visible = !!f?.incision;
    const oz = this.chestParts.get('openZones');
    if (oz) oz.visible = open && !closed;
    const stz = this.chestParts.get('sternZones');
    if (stz) stz.visible = !!f?.incision && !f?.skinClosed && (!open || !!f?.retractor);
    for (const n of ['heart', 'lungR', 'lungL', 'aortaT', 'pulmTrunk', 'svc', 'ita', 'ribs']) {
      const o = this.chestParts.get(n);
      if (o) o.visible = open && !closed;
    }
    const sac = this.chestParts.get('pericardium');
    if (sac) sac.visible = open && !closed && !C?.pericardOpen;
    // T35: širdies žaizda peilio kanale (skylė, susiuvus – siūlės)
    const hw = this.chestParts.get('heartWound'), hs = this.chestParts.get('heartStitches');
    if (hw && hs) {
      this.placeHeartWound();
      const injured = !!s?.variant.secondaries?.includes('heart') && this.heartWoundOn;
      const repaired = !!f?.secRepaired.includes('heart');
      hw.visible = injured && open && !closed && !!C?.pericardOpen && !repaired;
      hs.visible = injured && open && !closed && repaired;
    }
    const sacOpen = this.chestParts.get('pericardiumOpen');
    if (sacOpen) sacOpen.visible = open && !closed && !!C?.pericardOpen;
    // Krūtinkaulis: perpjovus ir įstačius skėtiklį – pusės išskečiamos
    for (const h of this.sternumHalves) {
      h.visible = !!f?.incision && !(f?.skinClosed);
      const spread = open && f?.retractor ? 0.045 : open ? 0.004 : 0;
      h.position.x = (h.userData.sx as number) * (0.009 + spread);
    }
    this.retractor.visible = false;
    if (this.sternRetractor) this.sternRetractor.visible = open && !!f?.retractor && !closed;
    if (this.drainTubes) {
      this.drainTubes.R.visible = !!C?.drains.R;
      this.drainTubes.L.visible = !!C?.drains.L;
    }
    this.hands.visible = !!C?.finger && open;
    const hz = this.markers.get('heart');
    if (hz && C?.finger) this.hands.children.forEach((h, i) => h.position.set(hz.x + (i === 0 ? -0.03 : 0.04), hz.y + 0.03, hz.z));
  }

  // ---------- T34: šlaunis (durtinė šlaunies žaizda) ----------
  private thighRig: THREE.Group | null = null;
  private thighLoad: Promise<void> | null = null;
  private thighSkinMat: THREE.MeshPhysicalMaterial | null = null;
  private thighParts = new Map<string, THREE.Object3D>();
  /** Šlaunų odos viršaus aukščių tinklelis (1 cm), NaN – odos nėra. */
  private thighGrid: Float32Array | null = null;
  private artLine: Record<'R' | 'L', { z: number; x: number; y: number }[]> = { R: [], L: [] };
  private profTop: Record<'R' | 'L', number> = { R: -0.04, L: -0.04 };
  /** Apkloto anga šlaunies lauke (x nuo, x iki, z nuo, z iki). */
  private thighHole = { x0: -0.15, x1: -0.02, z0: -0.115, z1: 0.12 };
  private thighLeg: 'R' | 'L' = 'R';
  private thighInj = new THREE.Vector3();
  private camThigh = { pos: new THREE.Vector3(-0.1, 1.5, 0.5), look: new THREE.Vector3(-0.08, 1.0, 0.0) };
  /** Odos matomumo dėžė (x nuo, x iki, z nuo, z iki) ir pjūviai (x, z centras, pusilgis, puspločis; w ≤ 0 – nėra). */
  static readonly thighBox = { value: new THREE.Vector4(0, 0, 0, 0) };
  static readonly thighCutA = { value: new THREE.Vector4(0, 0, 0, 0) };
  static readonly thighCutB = { value: new THREE.Vector4(0, 0, 0, 0) };
  static readonly thighCutY = { value: new THREE.Vector2(9, 9) };
  private static readonly TG = { x0: -0.2, nx: 41, z0: -0.13, nz: 49, d: 0.01 };

  /** Šlaunų odos aukštis (viršutinis paviršius) arba NaN. */
  thighOrNaN(x: number, z: number): number {
    const g = this.thighGrid, T = OperatingScene.TG;
    if (!g) return NaN;
    const fx = (x - T.x0) / T.d, fz = (z - T.z0) / T.d;
    const i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= T.nx - 1 || j >= T.nz - 1) return NaN;
    const a = g[j * T.nx + i]!, b = g[j * T.nx + i + 1]!, c = g[(j + 1) * T.nx + i]!, d = g[(j + 1) * T.nx + i + 1]!;
    const u = fx - i, v = fz - j;
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  private artAt(leg: 'R' | 'L', z: number): { x: number; y: number; z: number } {
    const l = this.artLine[leg];
    let best = l[0] ?? { x: leg === 'R' ? -0.05 : 0.05, y: 0.98, z };
    for (const c of l) if (Math.abs(c.z - z) < Math.abs(best.z - z)) best = c;
    return best;
  }
  /** Šlaunies vena – tas pats išdėstymas kaip scripts/build-thigh-points.ts (medialiai, žemiau – už arterijos). */
  private veinAt(leg: 'R' | 'L', z: number): { x: number; y: number; z: number } {
    const c = this.artAt(leg, z);
    const below = c.z - this.profTop[leg];
    const medial = leg === 'R' ? 1 : -1;
    const m = Math.max(0.004, 0.012 - Math.max(0, below) * 0.03);
    const back = Math.min(0.012, 0.003 + Math.max(0, below) * 0.05);
    return { x: c.x + medial * m, y: c.y - back, z: c.z };
  }

  /** Įkelia šlaunis (BodyParts3D, CC BY 4.0, žr. ASSETS.md) ir sukuria turniketą, spaustukus, šuntą, zonas. */
  loadThigh(url: string): Promise<void> {
    this.thighLoad ??= this.buildThigh(url).catch((e) => { console.warn('Šlaunies modelis neįkeltas', e); });
    return this.thighLoad;
  }

  private async buildThigh(url: string): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(url);
    const rig = new THREE.Group();
    rig.name = 'thighRig';
    // Modelio trikampių kryptis nevienoda – kraujagyslės dvipusės
    const artMat = tissue(TISSUE.artery).clone();
    artMat.side = THREE.DoubleSide;
    // Kraujagyslės – tik lauko dėžėje (už jos jos po apklotu; kitaip arterija kyšotų pro apklotą žemiau angos)
    const boxClip = (m: THREE.MeshPhysicalMaterial, key: string) => {
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uThighBox = OperatingScene.thighBox;
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vThW;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\nvThW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vThW;\nuniform vec4 uThighBox;\nvoid main() {\n  if (vThW.x < uThighBox.x || vThW.x > uThighBox.y || vThW.z < uThighBox.z || vThW.z > uThighBox.w) discard;');
      };
      m.customProgramCacheKey = () => key;
    };
    boxClip(artMat, 'thigh-art');
    const mats = { art: artMat };
    let skin: THREE.Mesh | null = null;
    gltf.scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !o.name.includes('lod1')) meshes.push(o as THREE.Mesh); });
    for (const m of meshes) {
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
      const name = m.name.replace(/_\d+$/, '');
      // Jei normalės nukreiptos į vidų (aukščiausio taško normalė žemyn) – apverčiama trikampių kryptis ir normalės
      {
        if (!geo.getAttribute('normal')) geo.computeVertexNormals();
        const p = geo.getAttribute('position') as THREE.BufferAttribute, nr = geo.getAttribute('normal') as THREE.BufferAttribute;
        let top = 0;
        for (let i = 1; i < p.count; i++) if (p.getY(i) > p.getY(top)) top = i;
        if (nr.getY(top) < 0) {
          const ix = geo.getIndex();
          if (ix) for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, a); }
          for (let i = 0; i < nr.count; i++) nr.setXYZ(i, -nr.getX(i), -nr.getY(i), -nr.getZ(i));
        }
      }
      if (name.startsWith('femur')) continue; // kaulas giliai raumenyse – nematomas
      if (name === 'skinThigh') {
        const mat = tissue(TISSUE.skin).clone();
        mat.side = THREE.DoubleSide;
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.uThighBox = OperatingScene.thighBox;
          sh.uniforms.uCutA = OperatingScene.thighCutA;
          sh.uniforms.uCutB = OperatingScene.thighCutB;
          sh.uniforms.uCutY = OperatingScene.thighCutY;
          sh.vertexShader = sh.vertexShader
            .replace('void main() {', 'varying vec3 vThW;\nvarying float vThNy;\nvoid main() {')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvThW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvThNy = normalize(mat3(modelMatrix) * objectNormal).y;');
          sh.fragmentShader = sh.fragmentShader
            .replace('void main() {', `varying vec3 vThW;\nvarying float vThNy;\nuniform vec4 uThighBox;\nuniform vec4 uCutA;\nuniform vec4 uCutB;
uniform vec2 uCutY;
float thCut(vec4 c) { if (c.w <= 0.0) return 0.0; vec2 q = vec2((vThW.x - c.x) / c.w, (vThW.z - c.y) / c.z); return dot(q, q) < 1.0 ? 1.0 : 0.0; }
void main() {
  if (vThW.x < uThighBox.x || vThW.x > uThighBox.y || vThW.z < uThighBox.z || vThW.z > uThighBox.w) discard;
  // Pjūvyje pašalinama visa oda virš žaizdos guolio dugno (odos modelis – storas apvalkalas)
  if ((thCut(uCutA) > 0.5 && vThW.y > uCutY.x) || (thCut(uCutB) > 0.5 && vThW.y > uCutY.y)) discard;`)
            ;
        };
        mat.customProgramCacheKey = () => 'thigh-skin';
        this.thighSkinMat = mat;
        skin = new THREE.Mesh(geo, mat);
        skin.name = 'thighSkin';
        skin.receiveShadow = true;
        rig.add(skin);
        continue;
      }
      const leg: 'R' | 'L' = name.endsWith('R') ? 'R' : 'L';
      const v = new THREE.Mesh(geo, mats.art);
      v.name = name;
      rig.add(v);
      if (name.startsWith('femArt')) {
        // Arterijos ašis: viršūnių vidurkis kiekviename 5 mm ruože
        const p = geo.getAttribute('position') as THREE.BufferAttribute;
        const bins = new Map<number, [number, number, number]>();
        for (let i = 0; i < p.count; i++) {
          const b = Math.round(p.getZ(i) / 0.005);
          const c = bins.get(b) ?? [0, 0, 0];
          c[0] += p.getX(i); c[1] += p.getY(i); c[2]++;
          bins.set(b, c);
        }
        this.artLine[leg] = [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([b, c]) => ({ z: b * 0.005, x: c[0] / c[2], y: c[1] / c[2] }));
      }
      if (name.startsWith('prof')) {
        geo.computeBoundingBox();
        this.profTop[leg] = geo.boundingBox!.min.z;
      }
    }
    if (!skin) return;
    // T37: originalios odos viršūnės ir kiekvienos kojos ašis (1 cm ruožai) – šlaunies formai pagal kūno sudėjimą
    {
      const sp0 = (skin as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute;
      this.thighSkinOrig = Float32Array.from(sp0.array as Float32Array);
      const acc = new Map<string, [number, number, number]>();
      for (let i = 0; i < sp0.count; i++) {
        const x = sp0.getX(i);
        if (Math.abs(x) < 0.01) continue;
        const k = `${x < 0 ? 'R' : 'L'}${Math.round(sp0.getZ(i) / 0.01)}`;
        const c = acc.get(k) ?? [0, 0, 0];
        c[0] += x; c[1] += sp0.getY(i); c[2]++;
        acc.set(k, c);
      }
      this.thighAxis = new Map([...acc].map(([k, c]) => [k, [c[0] / c[2], c[1] / c[2]] as [number, number]]));
    }
    this.thighSkinGeo = (skin as THREE.Mesh).geometry;
    this.applyThighBody();
    // Šlaunies venos (abiem kojoms): vamzdelis išilgai modeliuotos ašies
    const veinMat = tissue(TISSUE.vein).clone();
    veinMat.side = THREE.DoubleSide;
    boxClip(veinMat, 'thigh-vein');
    // Žaizdos guolis po kiekvienu pjūviu: raumens įduba iki kraujagyslių (vidinė pusė matoma)
    const bedMat = tissue(TISSUE.diaphragm).clone();
    bedMat.side = THREE.BackSide;
    for (const n of ['bedGroin', 'bedWound']) {
      const bed = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), bedMat);
      bed.name = n;
      bed.visible = false;
      rig.add(bed);
      this.thighParts.set(n, bed);
    }
    for (const leg of ['R', 'L'] as const) {
      const l = this.artLine[leg].filter((c) => c.z > -0.11 && c.z < 0.33);
      if (l.length < 4) continue;
      const pts = l.filter((_, i) => i % 2 === 0).map((c) => { const v = this.veinAt(leg, c.z); return new THREE.Vector3(v.x, v.y, v.z); });
      const vein = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0055, 8), veinMat);
      vein.name = `femVein${leg}`;
      rig.add(vein);
    }
    // Turniketas: juosta aplink šlaunį, suktukas ir raudona laiko žyma
    const tq = new THREE.Group();
    tq.name = 'tourniquet';
    const band = new THREE.Mesh(new THREE.TorusGeometry(1, 0.16, 8, 40), new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.8 }));
    band.name = 'tqBand';
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.09, 8), new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.5 }));
    rod.rotation.z = Math.PI / 2;
    rod.name = 'tqRod';
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.002, 0.022), new THREE.MeshStandardMaterial({ color: 0xb01818, roughness: 0.6 }));
    tag.name = 'tqTag';
    tq.add(band, rod, tag);
    rig.add(tq);
    this.thighParts.set('tq', tq);
    this.addTarget(band, 'tourniquet', false);
    // Kraujagysliniai spaustukai, šuntas, pakaitalas, žaizdos žymės
    for (const n of ['clampProx', 'clampDist']) {
      const c = buildInstrument('vascular');
      c.name = n;
      c.visible = false;
      rig.add(c);
      this.thighParts.set(n, c);
    }
    const shunt = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.05, 10), new THREE.MeshPhysicalMaterial({ color: 0xe6f0f2, roughness: 0.1, transparent: true, opacity: 0.75 }));
    shunt.name = 'shunt';
    const graft = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.05, 10), new THREE.MeshStandardMaterial({ color: 0x8c5a6e, roughness: 0.35 }));
    graft.name = 'graft';
    const markMat = new THREE.MeshPhysicalMaterial({ color: 0x5a0808, emissive: 0x200000, roughness: 0.15, clearcoat: 1 });
    const artWound = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), markMat);
    artWound.scale.set(1.2, 0.6, 1.6);
    artWound.name = 'artWound';
    const veinWound = artWound.clone();
    veinWound.name = 'veinWound';
    const entry = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), markMat);
    entry.scale.set(0.5, 0.35, 2.2);
    entry.name = 'entry';
    const closedLine = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.002, 0.075), new THREE.MeshStandardMaterial({ color: 0x6a3a3a, roughness: 0.6 }));
    closedLine.name = 'closedLine';
    for (const o of [shunt, graft, artWound, veinWound, entry, closedLine]) { o.visible = false; rig.add(o); this.thighParts.set(o.name, o); }
    // Zonų grupės: oda (visada), kirkšnies pjūvis (atvėrus), žaizda (atvėrus žaizdą), turniketas (kol užveržtas)
    for (const n of ['zSkin', 'zGroin', 'zWound', 'zTq']) { const g = new THREE.Group(); g.name = n; rig.add(g); this.thighParts.set(n, g); }
    rig.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = o.name !== 'thighSkin'; o.receiveShadow = true; } });
    rig.visible = false;
    this.scene.add(rig);
    this.thighRig = rig;
    if (this.stab?.region === 'thigh') { const st = this.stab; this.stab = null; this.setStab(st); }
    if (this.region === 'thigh') { this.drape.geometry.dispose(); this.drape.geometry = this.buildDrape(); }
  }

  private thighSkinOrig: Float32Array | null = null;
  private thighSkinGeo: THREE.BufferGeometry | null = null;
  private thighAxis = new Map<string, [number, number]>();
  private thighBodyKey = '';
  /** Šlaunies forma pagal KMI (storesnė ar plonesnė apie kojos ašį), moterims – platesni klubai; tada aukščių tinklelis. */
  private applyThighBody(): void {
    const g = this.thighSkinGeo, o = this.thighSkinOrig;
    if (!g || !o) return;
    const key = `${this.bodyB.toFixed(3)}|${this.bodyFem}`;
    if (key !== this.thighBodyKey) {
      this.thighBodyKey = key;
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const a = pos.array as Float32Array;
      for (let i = 0; i < pos.count; i++) {
        const x = o[i * 3]!, y = o[i * 3 + 1]!, z = o[i * 3 + 2]!;
        const ax = this.thighAxis.get(`${x < 0 ? 'R' : 'L'}${Math.round(z / 0.01)}`);
        let k = 1 + 0.18 * this.bodyB;
        if (this.bodyFem) k *= 1 + 0.06 * OperatingScene.gauss(z, 0.02, 0.07);
        if (!ax || Math.abs(x) < 0.01) { a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z; continue; }
        // Apatinė pusė (ties stalu) nejuda: šlaunis plinta į šonus ir į viršų
        const up = y > ax[1] ? 1 : Math.max(0, 1 - (ax[1] - y) / 0.04);
        a[i * 3] = ax[0] + (x - ax[0]) * k;
        a[i * 3 + 1] = ax[1] + (y - ax[1]) * (1 + (k - 1) * up);
        a[i * 3 + 2] = z;
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
      g.computeBoundingSphere();
      g.computeBoundingBox();
    }
    this.computeThighGrid();
  }

  private computeThighGrid(): void {
    // Aukščių tinklelis: kiekvieno trikampio projekcija į tinklelį, imamas aukščiausias taškas
    const T = OperatingScene.TG;
    const grid = new Float32Array(T.nx * T.nz).fill(NaN);
    const sg = this.thighSkinGeo!;
    const sp = sg.getAttribute('position') as THREE.BufferAttribute;
    const ix = sg.getIndex();
    const nTri = (ix ? ix.count : sp.count) / 3;
    const vtx = (k: number) => (ix ? ix.getX(k) : k);
    for (let t = 0; t < nTri; t++) {
      const a = vtx(t * 3), b = vtx(t * 3 + 1), c = vtx(t * 3 + 2);
      const ax = sp.getX(a), az = sp.getZ(a), bx = sp.getX(b), bz = sp.getZ(b), cx = sp.getX(c), cz = sp.getZ(c);
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-12) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - T.x0) / T.d)), i1 = Math.min(T.nx - 1, Math.floor((Math.max(ax, bx, cx) - T.x0) / T.d));
      const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - T.z0) / T.d)), j1 = Math.min(T.nz - 1, Math.floor((Math.max(az, bz, cz) - T.z0) / T.d));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = T.x0 + i * T.d, z = T.z0 + j * T.d;
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        const y = l1 * sp.getY(a) + l2 * sp.getY(b) + l3 * sp.getY(c);
        const k = j * T.nx + i;
        if (!(grid[k]! >= y)) grid[k] = y;
      }
    }
    this.thighGrid = grid;
  }

  /** Šlaunies dūris: kojos pusė, anga apklote, turniketas, zonos ir kamera. */
  private setThighStab(st: StabPoint): void {
    if (!this.thighRig) return;
    const leg: 'R' | 'L' = st.leg ?? (st.e[0] < 0 ? 'R' : 'L');
    this.thighLeg = leg;
    const sx = leg === 'R' ? -1 : 1;
    const e = new THREE.Vector3(...st.e);
    const hp = hitPoint(st, 'femart') ?? hitPoint(st, 'femvein');
    const injZ = Math.min(0.3, Math.max(-0.08, hp ? hp[2] : e.z));
    const a0 = this.artAt(leg, injZ);
    this.thighInj.set(hp ? hp[0] : a0.x, hp ? hp[1] : a0.y, injZ);
    const aG = this.artAt(leg, -0.075);
    const xs = [e.x, aG.x, a0.x];
    // Anga – ne arčiau kaip 3 cm nuo vidurio linijos (tarpkojis) ir ne toliau modelio odos galo
    this.thighHole = { x0: Math.min(...xs) - 0.045, x1: Math.max(...xs) + 0.045, z0: -0.105, z1: Math.min(0.3, Math.max(e.z, injZ) + 0.07) };
    if (leg === 'L') this.thighHole.x0 = Math.max(0.03, this.thighHole.x0);
    else this.thighHole.x1 = Math.min(-0.03, this.thighHole.x1);
    const H = this.thighHole;
    OperatingScene.thighBox.value.set(H.x0 - 0.015, H.x1 + 0.015, H.z0 - 0.015, H.z1 + 0.015);
    const ySkin = (x: number, z: number) => { const y = this.thighOrNaN(x, z); return Number.isNaN(y) ? 1.0 : y; };
    // Turniketas: virš žaizdos (proksimaliau), apjuosia šlaunį
    const tqZ = Math.max(-0.005, e.z - 0.07);
    const sk = (this.thighRig.getObjectByName('thighSkin') as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute;
    let mx = 0, my = 0, n = 0, rx = 0, ry0 = 9, ry1 = -9;
    for (let i = 0; i < sk.count; i++) {
      if (Math.abs(sk.getZ(i) - tqZ) > 0.008 || Math.sign(sk.getX(i)) !== sx || Math.abs(sk.getX(i)) < 0.015) continue;
      mx += sk.getX(i); my += sk.getY(i); n++;
    }
    if (n) { mx /= n; my /= n; } else { mx = sx * 0.09; my = 0.97; }
    for (let i = 0; i < sk.count; i++) {
      if (Math.abs(sk.getZ(i) - tqZ) > 0.008 || Math.sign(sk.getX(i)) !== sx || Math.abs(sk.getX(i)) < 0.015) continue;
      rx = Math.max(rx, Math.abs(sk.getX(i) - mx)); ry0 = Math.min(ry0, sk.getY(i)); ry1 = Math.max(ry1, sk.getY(i));
    }
    const ry = n ? (ry1 - ry0) / 2 : 0.07;
    const cy = n ? (ry1 + ry0) / 2 : my;
    const tq = this.thighParts.get('tq')!;
    const band = tq.getObjectByName('tqBand')!;
    band.scale.set((rx || 0.075) + 0.004, ry + 0.004, 0.075);
    band.position.set(mx, cy, tqZ);
    tq.getObjectByName('tqRod')!.position.set(mx + sx * (rx || 0.075) * 0.75, cy + ry * 0.7 + 0.01, tqZ);
    tq.getObjectByName('tqTag')!.position.set(mx + sx * (rx || 0.075) * 0.5, cy + ry * 0.9 + 0.006, tqZ + 0.02);
    // Spaustukai: virš ir žemiau sužalojimo; šuntas ir pakaitalas – arterijos ruože ties sužalojimu
    const place = (o: THREE.Object3D, p: { x: number; y: number; z: number }) => {
      o.position.set(p.x, p.y + 0.004, p.z);
      o.rotation.set(0, 0, sx * 0.7);
    };
    const pProx = this.artAt(leg, -0.075);
    const pDist = this.artAt(leg, Math.min(0.32, injZ + 0.045));
    place(this.thighParts.get('clampProx')!, pProx);
    place(this.thighParts.get('clampDist')!, pDist);
    const seg = (o: THREE.Object3D) => {
      const p0 = this.artAt(leg, injZ - 0.022), p1 = this.artAt(leg, injZ + 0.022);
      const a = new THREE.Vector3(p0.x, p0.y, p0.z), b = new THREE.Vector3(p1.x, p1.y, p1.z);
      o.position.copy(a).add(b).multiplyScalar(0.5);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    };
    seg(this.thighParts.get('shunt')!);
    seg(this.thighParts.get('graft')!);
    const vInj = this.veinAt(leg, injZ);
    this.thighParts.get('artWound')!.position.set(this.thighInj.x, a0.y + 0.004, injZ);
    this.thighParts.get('veinWound')!.position.set(vInj.x, vInj.y + 0.004, injZ);
    this.thighParts.get('entry')!.position.set(e.x, ySkin(e.x, e.z) + 0.001, e.z);
    this.thighParts.get('closedLine')!.position.set(aG.x, ySkin(aG.x, -0.07) + 0.002, -0.07);
    // Zonos
    for (const n2 of ['zSkin', 'zGroin', 'zWound', 'zTq']) {
      const g = this.thighParts.get(n2)!;
      for (const c of [...g.children]) {
        g.remove(c);
        const i = this.zones.indexOf(c as THREE.Mesh);
        if (i >= 0) this.zones.splice(i, 1);
        const t = this.targets.indexOf(c);
        if (t >= 0) this.targets.splice(t, 1);
      }
    }
    const zSkin = this.thighParts.get('zSkin')!, zGroin = this.thighParts.get('zGroin')!, zWound = this.thighParts.get('zWound')!, zTq = this.thighParts.get('zTq')!;
    this.addZone('thighskin', new THREE.Vector3(aG.x, ySkin(aG.x, -0.085), -0.085), zSkin);
    // Žaizdos zona – žaizdos krašte toliau nuo kraujagyslių; turniketo – šoninėje šlaunies pusėje (suktukas)
    const away = Math.sign(e.x - a0.x) || sx;
    const wx = e.x + away * (this.cutWoundHalfW(e.x, a0.x) + 0.008);
    this.addZone('thighwound', new THREE.Vector3(wx, ySkin(wx, e.z + 0.01), e.z + 0.01), zSkin);
    const tqx = mx + sx * (rx || 0.075) * 0.75, tqy = cy + ry * 0.7;
    this.addZone('tourniquet', new THREE.Vector3(tqx, tqy, tqZ), zTq);
    this.addZone('femProx', new THREE.Vector3(pProx.x, pProx.y + 0.004, pProx.z), zGroin);
    this.addZone('femDist', new THREE.Vector3(pDist.x, pDist.y + 0.004, pDist.z), zWound);
    this.addZone('femart', new THREE.Vector3(this.thighInj.x, a0.y + 0.004, injZ), zWound);
    this.addZone('femvein', new THREE.Vector3(vInj.x + (leg === 'R' ? 0.004 : -0.004), vInj.y + 0.004, injZ + 0.012), zWound);
    // Sveikos kojos didžioji poodinė vena: kirkšnies vidinėje pusėje, ant apkloto (žyma)
    const ox = -sx * 0.07, oz = 0.03;
    const oy = (Number.isNaN(this.thighOrNaN(ox, oz)) ? 1.03 : this.thighOrNaN(ox, oz)) + 0.017;
    this.addZone('saphenous', new THREE.Vector3(ox, oy, oz), zSkin);
    if (!this.thighParts.get('saphMark')) {
      const mark = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.011, 20), new THREE.MeshBasicMaterial({ color: 0x4a2a6a, side: THREE.DoubleSide }));
      mark.rotation.x = -Math.PI / 2;
      mark.name = 'saphMark';
      this.thighRig.add(mark);
      this.thighParts.set('saphMark', mark);
    }
    this.thighParts.get('saphMark')!.position.set(ox, oy + 0.002, oz);
    // Pjūviai: kirkšnyje virš arterijos ir žaizdos praplėtimas išilgai kraujagyslių
    this.cutGroin.set(this.artAt(leg, -0.06).x, -0.06, 0.034, 0.013);
    this.cutWound.set(e.x * 0.5 + a0.x * 0.5, e.z * 0.5 + injZ * 0.5, Math.max(0.035, Math.abs(e.z - injZ) / 2 + 0.025), this.cutWoundHalfW(e.x, a0.x));
    // Žaizdos guoliai: dubuo nuo odos iki 1 cm žemiau kraujagyslių
    const bed = (n: string, c: THREE.Vector4) => {
      const o = this.thighParts.get(n)!;
      const top = ySkin(c.x, c.y);
      const a = this.artAt(leg, c.y), v = this.veinAt(leg, c.y);
      const depth = Math.max(0.015, top - Math.min(a.y, v.y) + 0.011);
      o.position.set(c.x, top - 0.001, c.y);
      o.scale.set(c.w + 0.002, depth, c.z + 0.002);
      return top - depth;
    };
    OperatingScene.thighCutY.value.set(bed('bedGroin', this.cutGroin), bed('bedWound', this.cutWound));
    const xc = (H.x0 + H.x1) / 2, zc = (H.z0 + H.z1) / 2;
    // Kamera beveik iš viršaus (chirurgas stovi sužeistos kojos pusėje), visas laukas nuo kirkšnies iki žaizdos
    this.camThigh = { pos: new THREE.Vector3(xc + sx * 0.1, 1.66, zc + 0.24), look: new THREE.Vector3(xc, 0.99, zc + 0.01) };
    this.bleedSpot.position.copy(this.thighInj).add(new THREE.Vector3(0, 0.006, 0));
    if (this.region === 'thigh') { this.drape.geometry.dispose(); this.drape.geometry = this.buildDrape(); }
  }
  private cutWoundHalfW(ex: number, ax: number): number {
    return Math.max(0.016, Math.abs(ex - ax) / 2 + 0.012);
  }
  private cutGroin = new THREE.Vector4();
  private cutWound = new THREE.Vector4();

  private showThigh(s: Snapshot | null): void {
    const on = this.region === 'thigh';
    if (this.thighRig) this.thighRig.visible = on;
    // Liemens oda šlaunies ar galvos lauke nepiešiama (odos dėžė), bet šešėlių gylyje ji liktų ir užtemdytų lauką
    const limb = on || this.region === 'head';
    if (this.skinMesh) this.skinMesh.castShadow = !limb;
    if (this.torso) this.torso.castShadow = !limb;
    if (!on) {
      OperatingScene.thighBox.value.set(0, 0, 0, 0);
      return;
    }
    // Liemens daiktai šlaunies atvejyje nerodomi
    this.hideTorso();
    if (!this.thighRig || !this.stab) return;
    const T = (s as (Snapshot & { thigh?: { tq: boolean; prox: boolean; dist: boolean; explored: boolean; shunt: boolean; graft: boolean; veinRepaired: boolean; artery: string | null; vein: boolean } }) | null)?.thigh;
    const f = s?.flags;
    const closed = !!f?.skinClosed;
    const H = this.thighHole;
    OperatingScene.thighBox.value.set(H.x0 - 0.015, H.x1 + 0.015, H.z0 - 0.015, H.z1 + 0.015);
    OperatingScene.thighCutA.value.copy(this.cutGroin).setW(f?.incision && !closed ? this.cutGroin.w : 0);
    OperatingScene.thighCutB.value.copy(this.cutWound).setW(T?.explored && !closed ? this.cutWound.w : 0);
    if (this.thighSkinMat) this.thighSkinMat.color.copy(this.torsoMat.color);
    const restored = !!T && (!T.artery || T.shunt || T.graft);
    const allDone = restored && (!T?.vein || T.veinRepaired);
    const P = this.thighParts;
    P.get('tq')!.visible = T ? T.tq : true;
    P.get('zTq')!.visible = T ? T.tq : true;
    P.get('clampProx')!.visible = !!T?.prox && !allDone && !closed;
    P.get('clampDist')!.visible = !!T?.dist && !allDone && !closed;
    P.get('shunt')!.visible = !!T?.shunt && !closed;
    P.get('graft')!.visible = !!T?.graft && !closed;
    P.get('artWound')!.visible = !!T?.explored && !!T.artery && !restored && !closed;
    P.get('veinWound')!.visible = !!T?.explored && !!T.vein && !T.veinRepaired && !closed;
    P.get('entry')!.visible = !T?.explored;
    P.get('closedLine')!.visible = closed;
    P.get('zGroin')!.visible = !!f?.incision && !closed;
    P.get('bedGroin')!.visible = !!f?.incision && !closed;
    P.get('bedWound')!.visible = !!T?.explored && !closed;
    P.get('zWound')!.visible = !!T?.explored && !closed;
    P.get('zSkin')!.visible = true;
    for (const n of ['femArtR', 'femArtL', 'profR', 'profL', 'femVeinR', 'femVeinL']) {
      const o = this.thighRig.getObjectByName(n);
      if (o) o.visible = n.endsWith(this.thighLeg) && !closed;
    }
  }

  // ---------- 4 atvejis: galva (epidurinė hematoma) ----------
  private headRig: THREE.Group | null = null;
  private headInner: THREE.Group | null = null;
  private headLoad: Promise<void> | null = null;
  private headParts = new Map<string, THREE.Object3D>();
  private headSide: 'R' | 'L' | null = null;
  private camHead = { pos: new THREE.Vector3(0, 1.4, -0.5), look: new THREE.Vector3(0, 1.0, -0.8) };
  /** Pjūviai galvoje (modelio koordinatės): odos lopas ir kaulo lopas – centras ir spindulys; w ≤ 0 – nėra. */
  static readonly headCutSkin = { value: new THREE.Vector4(0, 0, 0, 0) };
  static readonly headCutBone = { value: new THREE.Vector4(0, 0, 0, 0) };
  static readonly headDrapeHole = { value: new THREE.Vector4(0, 0, 0, 0) };
  private headC = new THREE.Vector3();
  private headN = new THREE.Vector3();

  loadHead(url: string): Promise<void> {
    this.headLoad ??= this.buildHead(url).catch((e) => { console.warn('Galvos modelis neįkeltas', e); });
    return this.headLoad;
  }

  /** Atstumo iki centro karpymas modelio koordinatėse (galva pasukama grupe). */
  private headCutMat(base: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial, cut: { value: THREE.Vector4 }, key: string, offset = 0): void {
    base.onBeforeCompile = (sh) => {
      sh.uniforms.uCut = cut;
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vHo;\nvoid main() {')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvHo = position;${offset ? `\ntransformed += normalize(objectNormal) * ${offset.toFixed(4)};` : ''}`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vHo;\nuniform vec4 uCut;\nvoid main() {\n  if (uCut.w > 0.0 && distance(vHo, uCut.xyz) < uCut.w) discard;');
    };
    base.customProgramCacheKey = () => key;
  }

  private async buildHead(url: string): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(url);
    gltf.scene.updateMatrixWorld(true);
    const inner = new THREE.Group();
    const skinMat = tissue(TISSUE.skin).clone();
    skinMat.side = THREE.DoubleSide;
    this.headCutMat(skinMat, OperatingScene.headCutSkin, 'head-skin');
    this.headParts.set('skinMat', skinMat as unknown as THREE.Object3D);
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xe6dac0, roughness: 0.55, side: THREE.DoubleSide });
    this.headCutMat(boneMat, OperatingScene.headCutBone, 'head-bone');
    const brainMat = new THREE.MeshStandardMaterial({ color: 0xd2a29a, roughness: 0.45 });
    const drapeMat = new THREE.MeshStandardMaterial({ color: (this.drape.material as THREE.MeshStandardMaterial).color.getHex(), roughness: 0.95, side: THREE.DoubleSide });
    this.headCutMat(drapeMat, OperatingScene.headDrapeHole, 'head-drape', 0.007);
    this.headParts.set('drapeMat', drapeMat as unknown as THREE.Object3D);
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !o.name.includes('lod1')) meshes.push(o as THREE.Mesh); });
    for (const m of meshes) {
      const name = m.name.replace(/_\d+$/, '');
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
      geo.deleteAttribute('normal');
      const g2 = mergeVertices(geo, 1e-5);
      g2.computeVertexNormals();
      const mat = name === 'skinHead' ? skinMat : name.startsWith('brain') ? brainMat : boneMat;
      const mesh = new THREE.Mesh(g2, mat);
      mesh.name = name;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      inner.add(mesh);
      this.headParts.set(name, mesh);
      if (name === 'skinHead') {
        // Galvos apklotas – ta pati oda, pastumta 7 mm į išorę, su anga virš operacinio lauko
        const dr = new THREE.Mesh(g2, drapeMat);
        dr.name = 'headDrape';
        dr.receiveShadow = true;
        inner.add(dr);
        this.headParts.set('headDrape', dr);
      }
    }
    const skin = this.headParts.get('skinHead') as THREE.Mesh | undefined;
    if (!skin) return;
    skin.geometry.computeBoundingBox();
    const bb = skin.geometry.boundingBox!;
    // Pasukimo ašis – išilgai kūno per galvos centrą (ties kaklu)
    const pivot = new THREE.Vector3(0, (bb.min.y + bb.max.y) / 2, bb.max.z - 0.03);
    inner.position.copy(pivot).multiplyScalar(-1);
    const rig = new THREE.Group();
    rig.name = 'headRig';
    rig.position.copy(pivot);
    rig.add(inner);
    // Procedūriniai objektai (kuriami setHeadStab, kai žinoma pusė)
    for (const n of ['zScalp', 'zFlap', 'zSkull', 'zBurr', 'zHem', 'zMma', 'zDura', 'zBoneBack']) { const g = new THREE.Group(); g.name = n; this.scene.add(g); this.headParts.set(n, g); }
    rig.visible = false;
    this.scene.add(rig);
    this.headRig = rig;
    this.headInner = inner;
    if (this.stab?.region === 'head') { const st = this.stab; this.stab = null; this.setStab(st); }
  }

  /** Galvos pusė: pasukimas, lopo vieta, procedūriniai objektai, zonos, kamera. */
  private setHeadStab(st: StabPoint): void {
    if (!this.headRig || !this.headInner || !st.head) return;
    const side = st.head.side;
    this.headSide = side;
    const sx = side === 'R' ? -1 : 1;
    const inner = this.headInner;
    // Modelio koordinatėse (be pasukimo): lopo centras – šoniausias odos taškas smilkinio lygyje
    this.headRig.rotation.set(0, 0, 0);
    this.headRig.updateMatrixWorld(true);
    const skin = this.headParts.get('skinHead') as THREE.Mesh;
    const sp = skin.geometry.getAttribute('position') as THREE.BufferAttribute;
    let best = -1, bx = 0;
    for (let i = 0; i < sp.count; i++) {
      const z = sp.getZ(i), x = sp.getX(i);
      if (z < -0.815 || z > -0.775 || Math.sign(x) !== sx) continue;
      if (Math.abs(x) > bx) { bx = Math.abs(x); best = i; }
    }
    const C = best >= 0 ? new THREE.Vector3().fromBufferAttribute(sp, best) : new THREE.Vector3(sx * 0.075, 1.0, -0.795);
    const bones = ['frontal', 'occipital', 'temporalR', 'temporalL', 'parietalR', 'parietalL'].map((n) => this.headParts.get(n)).filter((o): o is THREE.Mesh => !!o);
    const brains = ['brainR', 'brainL'].map((n) => this.headParts.get(n)).filter((o): o is THREE.Mesh => !!o);
    const box = new THREE.Box3();
    for (const b of bones) box.expandByObject(b);
    const center = box.getCenter(new THREE.Vector3());
    // Objektų koordinatės = vidinės grupės (modelio) koordinatės: spindulius leidžiame modelio erdvėje
    const toModel = (v: THREE.Vector3) => inner.worldToLocal(v.clone());
    const n = C.clone().sub(center).normalize();
    this.headC.copy(C);
    this.headN.copy(n);
    const castM = (objs: THREE.Object3D[], from: THREE.Vector3, dir: THREE.Vector3): THREE.Vector3 | null => {
      this.ray.set(inner.localToWorld(from.clone()), dir.clone().transformDirection(inner.matrixWorld));
      const h = this.ray.intersectObjects(objs, false)[0];
      return h ? toModel(h.point) : null;
    };
    const Cb = castM(bones, C.clone().addScaledVector(n, 0.03), n.clone().negate()) ?? C.clone().addScaledVector(n, -0.008);
    const Cdura = Cb.clone().addScaledVector(n, -0.008);
    const Cbrain = castM(brains, C.clone().addScaledVector(n, 0.03), n.clone().negate()) ?? Cdura.clone().addScaledVector(n, -0.004);
    // Liestinės plokštumos bazė: v – link kaklo (+z projekcija), u – statmena
    const v = new THREE.Vector3(0, 0, 1).projectOnPlane(n).normalize();
    const u = new THREE.Vector3().crossVectors(n, v).normalize();
    const RS = 0.058, RB = 0.036;
    OperatingScene.headCutSkin.value.set(C.x, C.y, C.z, 0);
    OperatingScene.headCutBone.value.set(Cb.x, Cb.y, Cb.z, 0);
    this.headParts.set('cutSkinR', new THREE.Object3D().translateX(RS));
    this.headParts.set('cutBoneR', new THREE.Object3D().translateX(RB));
    OperatingScene.headDrapeHole.value.set(C.x, C.y, C.z, 0.085);
    // Senus procedūrinius objektus pašaliname
    for (const k of ['incLine', 'flapDisc', 'burrs', 'hem', 'dura', 'mmaTube', 'tacks', 'plates', 'staplesH']) {
      const o = this.headParts.get(k);
      if (o) { inner.remove(o); this.headParts.delete(k); }
    }
    const onSkin = (p: THREE.Vector3) => castM([skin], p.clone().addScaledVector(n, 0.04), n.clone().negate()) ?? p;
    const onBone = (p: THREE.Vector3) => castM(bones, p.clone().addScaledVector(n, 0.04), n.clone().negate()) ?? p;
    // „Klaustuko“ linija: lankas aplink lopą, atviras link kaklo (ausies) pusės
    const curve: THREE.Vector3[] = [];
    for (let k = 0; k <= 40; k++) {
      const a = -Math.PI * 0.35 + (k / 40) * Math.PI * 1.7;
      curve.push(onSkin(C.clone().addScaledVector(u, Math.sin(a) * RS).addScaledVector(v, -Math.cos(a) * RS)).addScaledVector(n, 0.0008));
    }
    const cc = new THREE.CatmullRomCurve3(curve);
    const incLine = new THREE.Mesh(new THREE.TubeGeometry(cc, 60, 0.0012, 5), new THREE.MeshBasicMaterial({ color: 0x5a2a8a }));
    incLine.name = 'incLine';
    const staples = new THREE.Group();
    staples.name = 'staplesH';
    for (let k = 1; k < 40; k += 3) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0012, 0.0012), STEEL);
      s.position.copy(curve[k]!);
      s.lookAt(curve[k]!.clone().add(n));
      staples.add(s);
    }
    // Atlenktas lopas: odos diskas, pakabintas ties apatiniu kraštu (link ausies)
    const flap = new THREE.Mesh(new THREE.CircleGeometry(RS * 0.9, 24), new THREE.MeshStandardMaterial({ color: 0x8a4a3a, roughness: 0.6, side: THREE.DoubleSide }));
    flap.name = 'flapDisc';
    const hinge = C.clone().addScaledVector(v, RS * 1.05);
    flap.position.copy(hinge).addScaledVector(v, RS * 0.55).addScaledVector(n, 0.012);
    flap.lookAt(flap.position.clone().add(n.clone().multiplyScalar(0.3).add(v)));
    // Trepanacijos skylės ir plokštelės lopo krašte
    const burrs = new THREE.Group(); burrs.name = 'burrs';
    const plates = new THREE.Group(); plates.name = 'plates';
    const burrPts: THREE.Vector3[] = [];
    for (const a of [0.25, 0.75, 1.25, 1.75].map((x) => x * Math.PI)) {
      const p = onBone(Cb.clone().addScaledVector(u, Math.cos(a) * RB).addScaledVector(v, Math.sin(a) * RB));
      burrPts.push(p);
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 16), new THREE.MeshBasicMaterial({ color: 0x2a0c08 }));
      h.position.copy(p).addScaledVector(n, 0.0006);
      h.lookAt(h.position.clone().add(n));
      burrs.add(h);
      const pl = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.009, 0.0008), new THREE.MeshStandardMaterial({ color: 0x9aa2a8, metalness: 0.8, roughness: 0.4 }));
      pl.position.copy(p).addScaledVector(n, 0.0008);
      pl.lookAt(pl.position.clone().add(n));
      plates.add(pl);
    }
    // Kietasis dangalas: sferos kepurėlė virš smegenų, hematoma – lęšis tarp kaulo ir dangalo
    const Rd = Cdura.distanceTo(center);
    const capA = Math.min(0.9, (RB + 0.008) / Rd);
    const dura = new THREE.Mesh(new THREE.SphereGeometry(Rd, 32, 12, 0, Math.PI * 2, 0, capA), new THREE.MeshStandardMaterial({ color: 0xc9cfd4, roughness: 0.4, side: THREE.DoubleSide }));
    dura.name = 'dura';
    dura.position.copy(center);
    dura.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    const hem = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshPhysicalMaterial({ color: 0x3a0406, roughness: 0.25, clearcoat: 0.8 }));
    hem.name = 'hem';
    hem.scale.set(RB * 0.95, 0.008, RB * 0.85);
    hem.position.copy(Cdura).addScaledVector(n, 0.002);
    hem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    // Vidurinė smegenų dangalų arterija: nuo apatinio krašto aukštyn per dangalą
    const mPts: THREE.Vector3[] = [];
    for (let k = -4; k <= 4; k++) {
      const off = u.clone().multiplyScalar(k * RB * 0.22).addScaledVector(v, RB * 0.5 - Math.abs(k) * 0.002 - k * 0.003);
      const dir = Cdura.clone().add(off).sub(center).normalize();
      mPts.push(center.clone().addScaledVector(dir, Rd + 0.0012));
    }
    const mma = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mPts), 40, 0.0013, 6), tissue(TISSUE.artery));
    mma.name = 'mmaTube';
    const mmaBleed = mPts[5]!.clone();
    // Dangalo pakabinimo siūlai krašte
    const tacks = new THREE.Group(); tacks.name = 'tacks';
    for (const p of burrPts) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.003, 0.0005, 4, 10, Math.PI), new THREE.MeshStandardMaterial({ color: 0x20304a, roughness: 0.4 }));
      const q = p.clone().lerp(Cdura, 0.18).addScaledVector(n, -0.004);
      t.position.copy(q);
      t.lookAt(q.clone().add(n));
      tacks.add(t);
    }
    for (const o of [incLine, staples, flap, burrs, plates, dura, hem, mma, tacks]) { o.visible = false; inner.add(o); this.headParts.set(o.name, o); }
    // Pasukimas: galva pasukta nuo sužalotos pusės (lopas į viršų)
    this.headRig.rotation.set(0, 0, side === 'R' ? -1.05 : 1.05);
    this.headRig.updateMatrixWorld(true);
    const W = (p: THREE.Vector3) => inner.localToWorld(p.clone());
    // Zonos (pasaulio koordinatės)
    for (const k of ['zScalp', 'zFlap', 'zSkull', 'zBurr', 'zHem', 'zMma', 'zDura', 'zBoneBack']) {
      const g = this.headParts.get(k)!;
      for (const c of [...g.children]) {
        g.remove(c);
        const i = this.zones.indexOf(c as THREE.Mesh); if (i >= 0) this.zones.splice(i, 1);
        const t = this.targets.indexOf(c); if (t >= 0) this.targets.splice(t, 1);
      }
    }
    const P = this.headParts;
    this.addZone('scalp', W(curve[8]!), P.get('zScalp')!);
    this.addZone('scalpflap', W(C), P.get('zFlap')!);
    this.addZone('skull', W(Cb), P.get('zSkull')!);
    this.addZone('boneflap', W(burrPts[0]!), P.get('zBurr')!);
    this.addZone('hematoma', W(Cdura.clone().addScaledVector(n, 0.004)), P.get('zHem')!);
    this.addZone('mma', W(mmaBleed), P.get('zMma')!);
    this.addZone('dura', W(Cbrain.clone().lerp(burrPts[2]!, 0.55)), P.get('zDura')!);
    this.headParts.set('mmaBleed', new THREE.Object3D().translateX(0));
    (this.headParts.get('mmaBleed') as THREE.Object3D).position.copy(W(mmaBleed));
    // Kaulo lopo grąžinimas – toje pačioje vietoje (zonos niekada nematomos kartu; žymė viena)
    this.addZone('boneflap', W(burrPts[0]!), P.get('zBoneBack')!);
    const Cw = W(C), nw = W(C.clone().add(n)).sub(Cw).normalize();
    this.camHead = { pos: Cw.clone().addScaledVector(nw, 0.5).add(new THREE.Vector3(0, 0.04, 0.24)), look: Cw.clone().addScaledVector(nw, -0.02).add(new THREE.Vector3(0, 0, -0.02)) };
    if (this.region === 'head') { this.drape.geometry.dispose(); this.drape.geometry = this.buildDrape(); }
  }

  private showHead(s: Snapshot | null): void {
    const on = this.region === 'head';
    if (this.headRig) this.headRig.visible = on;
    for (const k of ['zScalp', 'zFlap', 'zSkull', 'zBurr', 'zHem', 'zMma', 'zDura', 'zBoneBack']) { const g = this.headParts.get(k); if (g) g.visible = false; }
    if (this.anesthesia) this.anesthesia.visible = !on;
    if (!on) return;
    this.hideTorso();
    if (!this.headRig) return;
    const H = (s as (Snapshot & { head?: { incised: boolean; flapUp: boolean; burrs: boolean; boneOff: boolean; evacuated: boolean; mmaCoag: boolean; tacked: boolean; boneBack: boolean; volumeMl: number } }) | null)?.head;
    const closed = !!s?.flags.skinClosed;
    const P = this.headParts;
    const vis = (k: string, b: boolean) => { const o = P.get(k); if (o) o.visible = b; };
    const flapOpen = !!H?.flapUp && !closed;
    const boneOpen = !!H?.boneOff && !H.boneBack;
    OperatingScene.headCutSkin.value.w = flapOpen ? 0.058 : 0;
    OperatingScene.headCutBone.value.w = boneOpen ? 0.036 : 0;
    vis('incLine', !H?.incised);
    vis('staplesH', closed);
    vis('flapDisc', flapOpen);
    vis('burrs', !!H?.burrs && !H.boneOff && flapOpen);
    vis('plates', !!H?.boneBack && flapOpen);
    vis('dura', boneOpen);
    vis('hem', boneOpen && !H?.evacuated);
    vis('mmaTube', boneOpen && !!H?.evacuated);
    vis('tacks', boneOpen && !!H?.tacked);
    vis('zScalp', !H?.incised || (!!H?.boneBack && !closed));
    vis('zFlap', !!H?.incised && !H.flapUp);
    vis('zSkull', flapOpen && !H?.burrs);
    vis('zBurr', flapOpen && !!H?.burrs && !H.boneOff);
    vis('zHem', boneOpen && !H?.evacuated);
    vis('zMma', boneOpen && !!H?.evacuated && !H.mmaCoag);
    vis('zDura', boneOpen && !!H?.evacuated);
    vis('zBoneBack', boneOpen && !!H?.evacuated);
    const hm = P.get('hem');
    if (hm && H) hm.scale.y = Math.max(0.004, Math.min(0.016, H.volumeMl / 5000));
    const mb = P.get('mmaBleed');
    if (mb && boneOpen && H?.evacuated && !H.mmaCoag) this.bleedSpot.position.copy(mb.position);
    const sm = P.get('skinMat') as unknown as THREE.MeshPhysicalMaterial | undefined;
    if (sm) sm.color.copy(this.torsoMat.color);
    const dm = P.get('drapeMat') as unknown as THREE.MeshStandardMaterial | undefined;
    if (dm) dm.color.copy((this.drape.material as THREE.MeshStandardMaterial).color);
  }

  /** Liemens daiktai nerodomi (šlaunies ir galvos atvejai). */
  private hideTorso(): void {
    for (const o of [this.woundEdges, this.incisionBand, this.skinClosed, this.peritoneum, this.cavity, this.fascia, this.retractor, this.pringleClamp, this.hands, this.liverPacks, this.balloon, this.sutures, this.staples, this.npwt, this.knife, this.knifeFix, this.scars, this.secondaryMark, this.cutLine]) o.visible = false;
    if (this.liverWound) this.liverWound.visible = false;
    for (const m of this.injuryMarks) m.visible = false;
    for (const [, m] of this.packs) m.visible = false;
    if (this.chestRig) this.chestRig.visible = false;
    const ds = this.chestParts.get('drainSites');
    if (ds) ds.visible = false;
    if (this.fragMarks) this.fragMarks.visible = false;
    this.woundOn = false;
    if (this.skinMesh) this.skinMesh.castShadow = false;
    if (this.torso) this.torso.castShadow = false;
  }

  // ---------- Blužnies atvejis (T22) ----------
  private caseId: 'liver' | 'spleen' = 'liver';
  private spleenRig: THREE.Group | null = null;
  private spleenBody: THREE.Group | null = null;
  private spleenParts = new Map<string, THREE.Object3D>();
  private hilumClamp: THREE.Group | null = null;
  private spleenBase = new THREE.Vector3();

  /** Kepenų arba blužnies atvejis: kas rodoma ir kur žiūri kamera. */
  setCase(id: 'liver' | 'spleen'): void {
    this.caseId = id;
    if (this.spleenRig) this.spleenRig.visible = id === 'spleen';
  }

  /** Įkelia blužnį (HuBMAP, CC BY 4.0) ir sukuria raiščius, trumpąsias kraujagysles ir paspaudimo zonas. */
  async loadSpleen(url: string): Promise<void> {
    if (this.spleenRig) return;
    const gltf = await new GLTFLoader().loadAsync(url);
    const rig = new THREE.Group();
    rig.name = 'spleenRig';
    const body = new THREE.Group();
    const box = new THREE.Box3();
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const hil = (m.name || m.parent?.name || '').includes('hilum');
      m.geometry.computeVertexNormals();
      addTriplanarUv(m.geometry, 9);
      const mesh = new THREE.Mesh(m.geometry, tissue(hil ? TISSUE.vein : TISSUE.spleen).clone());
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = hil ? 'splenichilum' : 'spleen';
      box.expandByObject(mesh);
      body.add(mesh);
    });
    rig.add(body);
    this.cavity.add(rig);
    this.spleenRig = rig;
    this.spleenBody = body;
    for (const m of body.children) this.addTarget(m, m.name as TargetId, false);
    const c = box.getCenter(new THREE.Vector3());
    this.spleenBase.copy(body.position);
    // Raiščiai ir kraujagyslės – paprastos formos (žr. ASSETS.md)
    const band = (id: TargetId, from: THREE.Vector3, to: THREE.Vector3, r: number, mat: THREE.Material) => {
      const d = to.clone().sub(from);
      const g = new THREE.CylinderGeometry(r, r * 1.3, d.length(), 10, 1);
      const m = new THREE.Mesh(g, mat);
      m.position.copy(from).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      m.name = id;
      return m;
    };
    const lig = tissue(TISSUE.ligament).clone();
    const ves = tissue(TISSUE.vein).clone();
    const parts: [TargetId, THREE.Object3D][] = [
      ['splenorenal', band('splenorenal', new THREE.Vector3(c.x - 0.02, c.y - 0.015, c.z + 0.03), new THREE.Vector3(0.07, 0.94, -0.31), 0.006, lig)],
      ['splenocolic', band('splenocolic', new THREE.Vector3(c.x - 0.005, c.y, c.z + 0.05), new THREE.Vector3(0.085, 0.985, -0.27), 0.006, lig)],
      ['splenophrenic', band('splenophrenic', new THREE.Vector3(c.x + 0.005, c.y + 0.01, c.z - 0.045), new THREE.Vector3(0.11, 1.0, -0.41), 0.006, lig)],
    ];
    const sg = new THREE.Group();
    sg.name = 'shortgastric';
    for (let i = 0; i < 3; i++) sg.add(band('shortgastric', new THREE.Vector3(c.x - 0.03, c.y + 0.02, c.z - 0.03 + i * 0.012), new THREE.Vector3(0.06, 1.02, -0.385 + i * 0.012), 0.0022, ves));
    parts.push(['shortgastric', sg]);
    for (const [id, o] of parts) {
      rig.add(o);
      this.addTarget(o, id, false);
      this.spleenParts.set(id, o);
    }
    this.hilumClamp = buildInstrument('vascular');
    this.hilumClamp.rotation.set(-Math.PI / 2 + 0.3, 0, Math.PI - 0.9);
    this.hilumClamp.visible = false;
    rig.add(this.hilumClamp);
    // Paspaudimo zonos: matomos vietos žaizdoje (blužnis giliai po šonkaulių lanku)
    this.scene.updateMatrixWorld(true);
    const zones = new THREE.Group();
    zones.name = 'spleenZones';
    rig.add(zones);
    const zoneAt = (id: TargetId, x: number, z: number) => {
      this.ray.set(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
      const h = this.ray.intersectObject(this.cavity, true).find((q) => (q.object as THREE.Mesh).isMesh && q.object.visible);
      this.addZone(id, h ? h.point.clone() : new THREE.Vector3(x, 1.0, z), zones, this.spleenMarkers);
    };
    zoneAt('spleen', 0.07, -0.335);
    zoneAt('splenichilum', 0.05, -0.322);
    zoneAt('splenorenal', 0.075, -0.305);
    zoneAt('splenocolic', 0.07, -0.275);
    zoneAt('splenophrenic', 0.06, -0.355);
    zoneAt('shortgastric', 0.04, -0.345);
    zoneAt('kidneyL', 0.06, -0.29);
    zoneAt('pancreas', 0.03, -0.31);
    rig.visible = this.caseId === 'spleen';
  }

  private showSpleen(s: Snapshot | null): void {
    if (!this.spleenRig) return;
    if (this.caseId !== 'spleen') {
      // Kitas atvejis, bet peilis pasiekė blužnį: blužnis matoma savo vietoje
      const hit = !!this.stab?.hits.some((h) => h[0] === 'spleen');
      this.spleenRig.visible = hit && !!s?.flags.peritoneumOpen;
      return;
    }
    const sp = (s as (Snapshot & { master?: { spleen?: Record<string, boolean> } }) | null)?.master?.spleen ?? {};
    const open = !!s?.flags.peritoneumOpen;
    this.spleenRig.visible = open;
    this.spleenBody!.visible = !sp.removed;
    // Atpalaidavus raiščius blužnis patraukiama į žaizdą
    const mob = sp.srDivided && sp.spDivided && !sp.removed;
    // Atvėrus pilvą matomas blužnies kraštas; atpalaidavus raiščius ji iškeliama į žaizdą
    this.spleenBody!.position.copy(this.spleenBase).add(mob ? new THREE.Vector3(-0.05, 0.075, 0.065) : new THREE.Vector3(-0.01, 0.025, 0.01));
    this.spleenParts.get('splenorenal')!.visible = !sp.srDivided;
    this.spleenParts.get('splenocolic')!.visible = !sp.scDivided;
    this.spleenParts.get('splenophrenic')!.visible = !sp.spDivided;
    this.spleenParts.get('shortgastric')!.visible = !sp.removed;
    const hz = this.marker('splenichilum');
    if (this.hilumClamp && hz) {
      this.hilumClamp.visible = !!sp.hilumClamped;
      this.hilumClamp.position.set(hz.x, hz.y + 0.01, hz.z);
    }
    // Kepenų atvejo objektai nerodomi (peilis – pagal dūrį)
    if (this.liverWound) this.liverWound.visible = false;
    this.pringleClamp.visible = false;
    this.sutures.visible = false;
    this.balloon.visible = false;
    this.liverPacks.visible = false;
    // Rankos laiko blužnį
    this.hands.visible = !!sp.compressed && this.cavity.visible;
    const sz = this.marker('spleen');
    if (sz) {
      this.hands.children.forEach((h, i) => h.position.set(sz.x + (i === 0 ? -0.03 : 0.04), sz.y + 0.025, sz.z + 0.01));
      // Kraujavimo vieta: blužnies vartai, pašalinus – guolis
      this.bleedSpot.position.set(sz.x - 0.01, sz.y + 0.004, sz.z + 0.005);
    }
  }

  /** Meistro lygio komplikacijų vaizdas: tulžis prie kepenų žaizdos, kraujas iš raiščio. */
  private bileFilm: THREE.Mesh | null = null;
  private falciBleed: THREE.Mesh | null = null;
  private showComplications(s: Snapshot | null): void {
    const M = (s as (Snapshot & { master?: { bileVisible: boolean; newBleedAt: string | null } }) | null)?.master;
    if (!this.bileFilm) {
      const g = new THREE.CircleGeometry(0.03, 20);
      this.bileFilm = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({
        color: 0x9a9a20, transparent: true, opacity: 0.75, roughness: 0.05, clearcoat: 1, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -6,
      }));
      this.bileFilm.rotation.x = -Math.PI / 2;
      this.bileFilm.renderOrder = 4;
      this.cavity.add(this.bileFilm);
      // Kraujuojanti vieta: ryškus arterinis taškas ir kraujo lopas aplink
      this.falciBleed = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshPhysicalMaterial({ color: 0xb81010, emissive: 0x300000, roughness: 0.1, clearcoat: 1 }));
      this.falciBleed.scale.set(1.6, 0.5, 1.2);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.07), new THREE.MeshPhysicalMaterial({
        map: this.bloodFilmTexture(7), transparent: true, depthWrite: false, roughness: 0.05, clearcoat: 1, opacity: 0.9,
        polygonOffset: true, polygonOffsetFactor: -6,
      }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.y = -0.002;
      this.falciBleed.add(pool);
      this.cavity.add(this.falciBleed);
    }
    const bs = this.bleedSpot.position;
    this.bileFilm.position.set(bs.x + 0.025, bs.y + 0.002, bs.z + 0.02);
    this.bileFilm.visible = !!M?.bileVisible;
    // Pjautuvinis raištis – priekinis kepenų paviršius ties vidurio linija (žymės neturi, imama nuo kepenų žymės)
    const lm = this.markers.get('liver');
    if (lm && this.falciBleed) this.falciBleed.position.set(0.012, lm.y + 0.004, lm.z + 0.05);
    this.falciBleed!.visible = !!M?.newBleedAt;
  }

  applySnapshot(s: Snapshot | null): void {
    this.lastSnap = s;
    if (s?.patient) this.setPatient(s.patient);
    // Seni randai matomi iki pjūvio (vėliau dalis jų patektų į žaizdą)
    this.scars.visible = !s?.flags.incision;
    this.showComplications(s);
    const f = s?.flags;
    const incised = !!f?.incision;
    const open = !!f?.peritoneumOpen;
    const closedDef = !!(f?.fasciaClosed && f?.skinClosed);
    const fasciaShut = !!f?.fasciaClosed && !closedDef;
    this.skinClosed.visible = !incised || closedDef || fasciaShut;
    (this.skinClosed.material as THREE.MeshStandardMaterial).color.setHex(closedDef ? 0x8a5a4a : 0x4a2a6a);
    if (!this.debugCam) this.camGoal = s && s.phase !== 'prep' ? (this.region === 'chest' ? CAM_CLOSE_CHEST : this.region === 'thigh' ? this.camThigh : this.region === 'head' ? this.camHead : this.caseId === 'spleen' ? CAM_CLOSE_SPLEEN : CAM_CLOSE) : CAM_WIDE;
    this.woundEdges.visible = incised && !closedDef && !f?.tempClosed;
    this.incisionBand.visible = !incised || (!!f?.fasciaClosed && !closedDef);
    if (!incised) {
      this.woundOpen = 0;
    } else {
      this.cutLine.visible = false;
    }
    this.incisionExtent = s ? Math.max(0.3, s.incisionExtent || 1) : 1;
    this.woundOn = incised && !closedDef && !f?.tempClosed;
    this.peritoneum.visible = incised && !open;
    this.cavity.visible = open && !closedDef && !f?.tempClosed && !fasciaShut;
    // Fascija atsiranda tik išėmus servetėles iš kvadrantų, kad jų neuždengtų
    this.fascia.visible = !!(f?.decision === 'definitive' && open && !closedDef && (fasciaShut || f.packed.length === 0));
    (this.fascia.material as THREE.MeshStandardMaterial).color.setHex(fasciaShut ? 0xe8e0cc : 0xf0ead8);
    this.fasciaShut = fasciaShut;
    this.knife.visible = !f?.knifeOut;
    if (this.liverWound) this.liverWound.visible = this.liverHit && !!f?.knifeOut && !f.sutured;
    this.knifeFix.visible = !!f?.knifeFixed && !f?.knifeOut;
    for (const [id, m] of this.packs) m.visible = !!f?.packed.includes(id);
    this.liverPacks.visible = !!f?.liverPacked;
    this.retractor.visible = this.region !== 'chest' && !!f?.retractor && !closedDef && !f?.tempClosed;
    this.pringleClamp.visible = !!f?.pringle;
    this.hands.visible = !!f?.handCompression && this.cavity.visible;
    this.liverSoft?.setCompression(!!f?.handCompression && !!f?.peritoneumOpen && !f.sutured);
    this.balloon.visible = !!f?.balloon;
    this.sutures.visible = !!f?.sutured;
    this.staples.visible = closedDef;
    this.npwt.visible = !!f?.tempClosed;
    const sec = s?.variant.secondary;
    if (this.stab) {
      // Durtinė žaizda: kiekvienas rastas, bet dar nesusiūtas organas – žaizda peilio kanale
      this.secondaryMark.visible = false;
      const secs = (s?.variant.secondaries ?? []) as TargetId[];
      secs.forEach((t, i) => {
        const m = this.injuryMark(i);
        const hp = hitPoint(this.stab!, t);
        m.visible = !!hp && !!f?.secFound.includes(t) && !f.secRepaired.includes(t) && this.cavity.visible;
        if (hp) m.position.set(hp[0], hp[1], hp[2]);
      });
      for (let i = secs.length; i < this.injuryMarks.length; i++) this.injuryMarks[i]!.visible = false;
    } else {
      this.secondaryMark.visible = !!(sec && f?.secondaryFound && !f.secondaryRepaired);
      if (sec === 'gallbladder') this.secondaryMark.position.set(-0.03, 1.025, -0.28);
      else this.secondaryMark.position.set(0.05, 1.005, -0.22);
    }
    // 6 atvejis: tamponuotos kepenys (žalos kontrolė) – servetėlės ant kepenų; skeveldrų žaizdos – tik pilvo lauke
    const B6 = (s as (Snapshot & { blast?: { packedOrgans: string[] } }) | null)?.blast;
    if (B6?.packedOrgans.includes('liver')) this.liverPacks.visible = this.cavity.visible;
    if (this.fragMarks) this.fragMarks.visible = !!this.stab?.blast && this.region === 'abdomen';
    // Blužnies atvejo vaizdas taikomas pabaigoje (perrašo kepenų objektus)
    this.showSpleen(s);
    this.showChest(s);
    this.showThigh(s);
    this.showHead(s);
  }

  update(dt: number): void {
    this.t += dt;
    const kc = 1 - Math.exp(-dt * 2.5);
    this.camera.position.lerp(this.camGoal.pos, kc);
    this.camLook.lerp(this.camGoal.look, kc);
    this.camera.lookAt(this.camLook);
    // Žaizda atsiveria palaipsniui; mažas pjūvis – trumpesnė ir siauresnė elipsė
    if (this.woundOn) this.woundOpen = Math.min(1, this.woundOpen + dt * 0.7);
    const e = 1 - Math.pow(1 - this.woundOpen, 3);
    const len = (this.lz1 - this.lz0) * this.incisionExtent;
    const shape: WoundShape = {
      zc: this.lz0 + len / 2,
      halfLen: len / 2 + 0.005,
      halfWidth: (0.012 + (this.region === 'chest' ? (this.lastSnap?.flags.retractor ? 0.075 : 0.03) : 0.118) * e) * (0.55 + 0.45 * this.incisionExtent),
      on: this.woundOn,
    };
    const key = `${shape.on}|${shape.halfWidth.toFixed(4)}|${shape.halfLen.toFixed(4)}`;
    if (key !== this.woundShapeKey) {
      this.woundShapeKey = key;
      setWound(shape);
      if (shape.on) this.wound.update(shape);
      const ym = this.heightAt(0, shape.zc);
      this.peritoneum.scale.set(shape.halfWidth + 0.004, 1, shape.halfLen);
      this.peritoneum.position.set(0, ym - 0.03, shape.zc);
      this.fascia.position.set(0, ym - 0.024, shape.zc);
    }
    // Fascija: siaura juostelė prieš susiuvimą, visa elipsė susiuvus
    this.fascia.scale.set(this.fasciaShut ? shape.halfWidth + 0.004 : 0.03, 1, shape.halfLen * 0.9);
    // Kvėpavimas: aparatas pučia ~14 k./min.; diafragma stumia kepenis ir skrandį link kojų
    if (this.cavity.visible && this.lastSnap && !this.lastSnap.vitals.dead) {
      const rr = this.lastSnap.phase === 'op' ? 14 : this.lastSnap.vitals.rr;
      const br = breath(this.t, rr) * 2 - 1;
      const beat = heartbeat(this.t, this.lastSnap.vitals.hr);
      for (const l of this.living) {
        if (l.kind === 'liver' || l.kind === 'gallbladder' || l.kind === 'stomach' || l.kind === 'diaphragm') {
          l.o.position.set(l.base.x, l.base.y + br * 0.0012, l.base.z + br * 0.004);
        } else if (l.kind === 'bowel' || l.kind === 'colon') {
          const w = Math.sin(this.t * 0.7 + (l.kind === 'colon' ? 1.3 : 0));
          l.o.position.set(l.base.x + w * 0.0008, l.base.y + br * 0.0008, l.base.z + w * 0.0012);
          l.o.scale.set(1 + w * 0.004, 1 - w * 0.003, 1);
        } else if (l.kind === 'aorta') {
          l.o.scale.setScalar(1 + Math.max(0, beat) * 0.02);
        }
      }
    }
    // T25.3: krūtinėje plaučiai pučiasi pagal ventiliatorių, širdis plaka pagal pulsą
    if (this.chestRig?.visible && this.lastSnap && !this.lastSnap.vitals.dead) {
      const v = this.lastSnap.vitals;
      const f = breath(this.t, this.lastSnap.phase === 'op' ? 14 : v.rr);
      for (const n of ['lungR', 'lungL']) this.chestParts.get(n)?.scale.set(1 + 0.035 * f, 1 + 0.06 * f, 1 + 0.03 * f);
      const C = (this.lastSnap as Snapshot & { master?: { chest?: { finger: boolean } } }).master?.chest;
      const p = heartbeat(this.t, v.hr) * (C?.finger ? 0.5 : 1);
      const hm = this.chestParts.get('heart');
      if (hm) {
        // T31: skilveliai susitraukia (~12 %), pasisuka apie ilgąją ašį, viršūnė pakyla
        if (!hm.userData.base) hm.userData.base = hm.position.clone();
        const pp = this.forceBeat ?? p;
        // T35: tamsesnė matinė širdis – susitraukimas 18 % (skilvelio skersmuo sistolėje sutrumpėja ~30 %), sukimasis didesnis
        hm.scale.set(1 - 0.18 * pp, 1 - 0.11 * pp, 1 - 0.15 * pp).multiplyScalar(this.heartScale);
        hm.rotation.set(0, 0.2 * pp, 0.07 * pp);
        hm.position.copy(hm.userData.base as THREE.Vector3).add(new THREE.Vector3(-0.002 * pp, 0.003 * pp, -0.004 * pp));
      }
      const sac = this.chestParts.get('pericardium');
      if (sac?.visible && sac.userData.base) sac.scale.copy(sac.userData.base as THREE.Vector3).multiplyScalar(1 - 0.02 * p);
    }
    this.liverSoft?.update(dt);
    if (this.monitorTex && this.camGoal === CAM_WIDE && ++this.monitorTick % 4 === 0) this.monitorTex.needsUpdate = true;
    if (this.held) {
      this.heldPos.lerp(this.heldGoal, 1 - Math.exp(-dt * 18));
      this.dip = Math.max(0, this.dip - dt * 4);
      const lift = 0.004 + Math.sin(this.dip * Math.PI) * -0.003 + (1 - this.dip) * 0.0;
      this.held.position.copy(this.heldPos);
      this.held.position.y += lift;
      // Instrumentas pakreiptas į žiūrovą, sukamas ratuku
      this.held.rotation.set(-0.9, this.heldRot + 0.5, 0.45);
    }
    const s = this.lastSnap;
    const bleed = s?.vitals.bleedMlMin ?? 0;
    const suctionAgo = s ? s.time : 0;
    void suctionAgo;
    this.updateBlood(dt, s, bleed);
    // Paryškinimas
    const k = 0.5 + 0.5 * Math.sin(this.t * 6);
    for (const r of this.rings) if (r.visible) r.scale.setScalar(1 + 0.4 * k);
    for (const m of this.highlighted) {
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.emissive.setRGB(0.1 + 0.5 * k, 0.4 * k, 0.05);
    }
  }
}

/** UV koordinatės pagal vyraujančią normalės ašį (tekstūra be modelio išklotinės). */
function addTriplanarUv(geo: THREE.BufferGeometry, scale: number): void {
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * scale;
    uv[i * 2 + 1] = v * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Odos aukščių tinklelis (m)
const HG_X0 = -0.2, HG_DX = 0.01, HG_NX = 41;
const HG_Z0 = -0.78, HG_DZ = 0.01, HG_NZ = 89;

/** Ar taškas matomas pro visiškai atvertą žaizdą (su atsarga). */
function insideWound(x: number, z: number): boolean {
  const zc = (OperatingScene.LINE_Z0 + OperatingScene.LINE_Z1) / 2;
  const hl = (OperatingScene.LINE_Z1 - OperatingScene.LINE_Z0) / 2;
  const u = (z - zc) / hl;
  if (Math.abs(u) > 0.9) return false;
  return Math.abs(x) < 0.13 * Math.sqrt(1 - u * u) - 0.015;
}

const CAM_WIDE = { pos: new THREE.Vector3(0.42, 1.72, 0.62), look: new THREE.Vector3(0, 1.0, -0.25) };
const CAM_CLOSE = { pos: new THREE.Vector3(0, 1.62, 0.42), look: new THREE.Vector3(0, 1.0, -0.24) };
/** Blužnies atvejis: žiūrima į kairįjį viršutinį kvadrantą. */
const CAM_CLOSE_SPLEEN = { pos: new THREE.Vector3(0.03, 1.6, 0.36), look: new THREE.Vector3(0.04, 1.0, -0.28) };
/** Krūtinė: žiūrima į krūtinkaulį ir abi dreno vietas. */
const CAM_CLOSE_CHEST = { pos: new THREE.Vector3(0.015, 1.42, -0.36), look: new THREE.Vector3(0.015, 0.98, -0.5) };

function isVisible(o: THREE.Object3D): boolean {
  let c: THREE.Object3D | null = o;
  while (c) {
    if (!c.visible) return false;
    c = c.parent;
  }
  return true;
}

/** Apklotas su stačiakampe anga (x ±hx, z nuo z0 iki z1); prie angos nusileidžia po oda. */
function drapeGeometry(HX: number, HZ0: number, HZ1: number, skinRaw?: (x: number, z: number) => number): THREE.BufferGeometry {
  // Kur odos nėra (už pečių), apklotas guli ant stalo ir anga ten nedaroma
  const skinH = skinRaw ? (x: number, z: number) => { const h = skinRaw(x, z); return Number.isNaN(h) ? 0.82 : h; } : undefined;
  const hasSkin = (x: number, z: number) => !skinRaw || !Number.isNaN(skinRaw(x, z));
  const sheetGeo = new THREE.PlaneGeometry(1.5, 2.2, 75, 110);
  sheetGeo.rotateX(-Math.PI / 2);
  sheetGeo.translate(0, 0, -0.15);
  const sp = sheetGeo.getAttribute('position') as THREE.BufferAttribute;
  // Krūtinės lauke anga siaurėja link kaklo (pečių linija), kad neliktų tarpo virš pečių
  const hx = (z: number) => (skinH && z < HZ0 + 0.045 ? HX - (HZ0 + 0.045 - z) * 2.4 : HX);
  const inHole = (x: number, z: number) => Math.abs(x) < hx(z) && z > HZ0 && z < HZ1 && hasSkin(x, z);
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), z = sp.getZ(i);
    const dx = Math.max(0, Math.abs(x) - hx(Math.max(HZ0, Math.min(HZ1, z)))), dz = Math.max(0, HZ0 - z, z - HZ1);
    const d = Math.hypot(dx, dz);
    // Kojų pusėje (arčiau kameros) apklotas žemesnis, kad neuždengtų žaizdos apačios
    const top = z > HZ1 ? 1.07 : 1.135;
    // Apklotas guli tiesiai ant odos (už kūno ribų – ant stalo)
    const base = skinH ? Math.max(0.82, skinH(x, z) + 0.002) : 1.0;
    let y = d < 0.025 ? base + (d / 0.025) * (top - base) : top - Math.min(0.27, (d - 0.025) ** 2 * 1.6 + (d - 0.025) * 0.15);
    // Apklotas guli ant kūno: oda niekur nepralenda pro jį (krūtinės lauke – pilvas ir kaklas po apklotu)
    // Galvos pusėje (krūtinės lauke) apklotas lygus – ant anestezijos lanko, be raukšlių
    if (skinH && z <= HZ0 + 0.06) {
      // guli ant kaklo ir pečių (po juo nesimato stalo), toliau pakyla iki anestezijos lanko
      const low = Math.max(0.82, skinH(x, z) + 0.012);
      const t = Math.min(1, Math.max(0, (d - 0.06) / 0.12));
      y = low + t * t * (3 - 2 * t) * Math.max(0, 1.1 - low);
    }
    if (skinH && d >= 0.012 && Math.abs(x) < 0.22 && z > HZ0) y = Math.max(y, Math.max(0.985, skinH(x, z)) + 0.012 + Math.min(0.02, d * 0.3));
    sp.setY(i, y);
  }
  const idx = sheetGeo.getIndex()!;
  const keep: number[] = [];
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
    const cx = (sp.getX(a) + sp.getX(b) + sp.getX(c)) / 3, cz = (sp.getZ(a) + sp.getZ(b) + sp.getZ(c)) / 3;
    if (!inHole(cx, cz)) keep.push(a, b, c);
  }
  sheetGeo.setIndex(keep);
  sheetGeo.computeVertexNormals();
  return sheetGeo;
}
