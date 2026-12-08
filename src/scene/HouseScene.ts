import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { APPLIANCES, ApplianceDef } from '../data/appliances';
import { AppState } from '../state/store';
import { MeterLcdCanvas } from './MeterLcdCanvas';
import { soundEngine } from '../audio/soundEngine';

export type CameraPresetKey =
  | 'full'
  | 'ruang_utama'
  | 'kamar_1'
  | 'kamar_2'
  | 'dapur'
  | 'km_cuci'
  | 'meteran';

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

// Koordinat Three.js (glTF Y-up: x = Blender.x, y = Blender.z, z = -Blender.y)
const CAMERA_PRESETS: Record<CameraPresetKey, CameraPreset> = {
  full: {
    pos: new THREE.Vector3(8.5, 9.4, 11.0),
    target: new THREE.Vector3(0.0, 0.75, -0.1),
  },
  ruang_utama: {
    pos: new THREE.Vector3(2.8, 4.4, 4.8),
    target: new THREE.Vector3(0.1, 0.9, -0.4),
  },
  kamar_1: {
    pos: new THREE.Vector3(-0.3, 4.6, 1.4),
    target: new THREE.Vector3(-3.1, 0.9, -2.3),
  },
  kamar_2: {
    pos: new THREE.Vector3(6.6, 4.5, 1.6),
    target: new THREE.Vector3(3.3, 0.9, -2.1),
  },
  dapur: {
    pos: new THREE.Vector3(-0.3, 3.2, 4.5),
    target: new THREE.Vector3(-3.1, 0.9, 0.45),
  },
  km_cuci: {
    pos: new THREE.Vector3(6.2, 3.3, 3.8),
    target: new THREE.Vector3(3.3, 0.85, 0.85),
  },
  meteran: {
    pos: new THREE.Vector3(-2.5, 1.56, 5.05),
    target: new THREE.Vector3(-3.26, 1.47, 3.55),
  },
};

export interface PinScreenPos {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface HouseSceneCallbacks {
  onLoadProgress: (pct: number) => void;
  onReady: (boundCount: number, totalTriangles: number) => void;
  onApplianceClick: (applianceId: string, screenX: number, screenY: number) => void;
  onMeterFocus: () => void;
  onMcbClick: () => void;
  onKeypadPress: (key: string) => void;
  onPinsUpdate: (pins: PinScreenPos[]) => void;
  onContextLost: () => void;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
  kind: 'cold' | 'steam' | 'wind';
}

const MAX_PARTICLES = 280;

export class HouseScene {
  private container: HTMLElement;
  private cb: HouseSceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private clock = new THREE.Clock();
  private rafId = 0;
  private disposed = false;
  private deterministicMode = false;
  private simTime = 0;

  // Baked dual-lightmap shader material
  private houseUniforms = {
    tBakedOn: { value: null as THREE.Texture | null },
    tBakedOff: { value: null as THREE.Texture | null },
    uBlackout: { value: 0.0 },
    uLampUtama: { value: 1.0 },
    uLampKamar1: { value: 1.0 },
    uLampKamar2: { value: 1.0 },
  };
  private targetBlackout = 0.0;
  private currentBlackout = 0.0;
  private flickerUntil = 0;
  private shakeIntensity = 0;

  // Mesh registry
  private meshMap = new Map<string, THREE.Object3D>();
  private clickableTargets: THREE.Object3D[] = [];
  private applianceRoots = new Map<string, THREE.Object3D>();
  private bounceTimers = new Map<string, number>();
  private fridgeDoorOpenUntil = 0;
  private mcbRejectUntil = 0;
  private keyPressTimers = new Map<string, { mesh: THREE.Object3D; baseZ: number; t: number }>();

  // Dynamic canvases & sprites
  public readonly meterLcd: MeterLcdCanvas;
  private tvCanvas: HTMLCanvasElement;
  private tvCtx: CanvasRenderingContext2D;
  private tvTex: THREE.CanvasTexture;
  private tvLastDraw = 0;
  private glowSprites = new Map<string, THREE.Sprite>();
  private glowTexture: THREE.Texture;

  // Lightweight particle system (<= 280 particles total)
  private particles: Particle[] = [];
  private particleGeo: THREE.BufferGeometry;
  private particlePositions: Float32Array;
  private particleColors: Float32Array;
  private particlePoints: THREE.Points;

  // Smooth fly-to camera animation
  private flyAnim: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    t: number;
    duration: number;
  } | null = null;
  private autoOrbit = false;

  // Raycaster & pointer tracking (anti-drag click)
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = new THREE.Vector2();
  private stateSnapshot: AppState | null = null;
  private totalWattSnapshot = 0;
  private impulseAccum = 0;
  private alarmBlinkAccum = 0;

  constructor(container: HTMLElement, callbacks: HouseSceneCallbacks) {
    this.container = container;
    this.cb = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#19212c');

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 80);
    this.camera.position.copy(CAMERA_PRESETS.full.pos);

    // Pengaman Mobile & Anti-Layar Hitam (tanpa shadowMap & tanpa postprocessing)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    // Pencahayaan ringan khusus untuk material PBR non-baked (18 alat & meteran)
    const hemi = new THREE.HemisphereLight('#f2efe8', '#334155', 1.35);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight('#fff5e6', 1.25);
    dir.position.set(8, 12, 9);
    this.scene.add(dir);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(CAMERA_PRESETS.full.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.85;
    this.controls.maxDistance = 22;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.update();

    this.meterLcd = new MeterLcdCanvas();
    this.glowTexture = this.createRadialGlowTexture();

    // TV animated screen canvas
    this.tvCanvas = document.createElement('canvas');
    this.tvCanvas.width = 256;
    this.tvCanvas.height = 128;
    this.tvCtx = this.tvCanvas.getContext('2d')!;
    this.tvTex = new THREE.CanvasTexture(this.tvCanvas);
    this.tvTex.flipY = false;
    this.tvTex.colorSpace = THREE.SRGBColorSpace;

    // Particle pool
    this.particleGeo = new THREE.BufferGeometry();
    this.particlePositions = new Float32Array(MAX_PARTICLES * 3);
    this.particleColors = new Float32Array(MAX_PARTICLES * 3);
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleGeo.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.14,
      map: this.glowTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.particlePoints = new THREE.Points(this.particleGeo, pMat);
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);

    // Events
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);

    this.loadAssets();
    this.animate();
  }

  private createRadialGlowTexture(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  private makeGlowSprite(colorHex: string, scale: number, parent: THREE.Object3D, offset: THREE.Vector3) {
    const mat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(scale, scale, 1);
    sp.position.copy(offset);
    parent.add(sp);
    return sp;
  }

  private loadAssets() {
    const texLoader = new THREE.TextureLoader();
    const gltfLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    // Decoder Draco LOKAL (anti-CDN)
    draco.setDecoderPath('./draco/');
    gltfLoader.setDRACOLoader(draco);

    let onTexLoaded = false;
    let offTexLoaded = false;
    let glbLoaded = false;

    const finishCheck = () => {
      if (onTexLoaded && offTexLoaded && glbLoaded) {
        this.cb.onLoadProgress(100);
        const tris = this.countTriangles();
        this.cb.onReady(this.meshMap.size, tris);
      }
    };

    texLoader.load('./textures/baked_on.webp', (tex) => {
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.houseUniforms.tBakedOn.value = tex;
      onTexLoaded = true;
      finishCheck();
    });

    texLoader.load('./textures/baked_off.webp', (tex) => {
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.houseUniforms.tBakedOff.value = tex;
      offTexLoaded = true;
      finishCheck();
    });

    gltfLoader.load(
      './models/rumah_meteran.glb',
      (gltf) => {
        const root = gltf.scene;
        this.scene.add(root);
        this.setupSceneObjects(root);
        glbLoaded = true;
        finishCheck();
      },
      (xhr) => {
        if (xhr.total > 0) {
          const pct = Math.min(92, Math.round((xhr.loaded / xhr.total) * 90));
          this.cb.onLoadProgress(pct);
        }
      },
      (err) => {
        console.error('[HouseScene] Failed to load GLB:', err);
      }
    );
  }

  private setupSceneObjects(root: THREE.Object3D) {
    root.traverse((obj) => {
      if (obj.name) {
        this.meshMap.set(obj.name, obj);
      }
      if (obj instanceof THREE.Mesh && obj.name === 'HOUSE_ARCHITECTURE') {
        obj.material = this.createDualBakedMaterial();
      }
    });

    // Bind 18 appliances & clickable targets
    for (const def of APPLIANCES) {
      const obj = this.meshMap.get(def.meshName);
      if (obj) {
        obj.userData.applianceId = def.id;
        this.applianceRoots.set(def.id, obj);
        this.clickableTargets.push(obj);
        this.attachGlowForAppliance(def, obj);
      }
    }

    // Bind Meteran, MCB & 12 Keypad keys
    const meterBody = this.meshMap.get('METER_BODY');
    if (meterBody) {
      meterBody.userData.special = 'meter';
      this.clickableTargets.push(meterBody);
    }

    const mcb = this.meshMap.get('MCB_LEVER');
    if (mcb) {
      mcb.userData.special = 'mcb';
      this.clickableTargets.push(mcb);
    }

    const meterLcdMesh = this.meshMap.get('METER_LCD');
    if (meterLcdMesh instanceof THREE.Mesh) {
      meterLcdMesh.material = new THREE.MeshBasicMaterial({
        map: this.meterLcd.texture,
      });
    }

    const tvScreen = this.meshMap.get('APP_TV_SCREEN');
    if (tvScreen instanceof THREE.Mesh) {
      tvScreen.material = new THREE.MeshBasicMaterial({
        map: this.tvTex,
      });
    }

    const keyNames = [
      'KEY_0', 'KEY_1', 'KEY_2', 'KEY_3', 'KEY_4',
      'KEY_5', 'KEY_6', 'KEY_7', 'KEY_8', 'KEY_9',
      'KEY_BACK', 'KEY_ENTER',
    ];
    for (const kn of keyNames) {
      const km = this.meshMap.get(kn);
      if (km) {
        km.userData.keypadKey = kn;
        this.clickableTargets.push(km);
      }
    }

    // Glow sprites untuk LED meteran
    const imp = this.meshMap.get('METER_LED_IMPULSE');
    if (imp) {
      this.glowSprites.set('METER_LED_IMPULSE', this.makeGlowSprite('#ff2a2a', 0.14, imp, new THREE.Vector3(0, 0, 0.02)));
    }
    const alm = this.meshMap.get('METER_LED_ALARM');
    if (alm) {
      this.glowSprites.set('METER_LED_ALARM', this.makeGlowSprite('#ff8c1a', 0.14, alm, new THREE.Vector3(0, 0, 0.02)));
    }

    if (this.stateSnapshot) {
      this.syncState(this.stateSnapshot, this.totalWattSnapshot);
    }
  }

  private attachGlowForAppliance(def: ApplianceDef, root: THREE.Object3D) {
    const glowDefs: Record<string, { color: string; scale: number; offset: [number, number, number] }> = {
      ac_utama: { color: '#38bdf8', scale: 0.9, offset: [0, -0.1, 0.22] },
      ac_kamar1: { color: '#38bdf8', scale: 0.75, offset: [0, -0.1, 0.2] },
      ac_kamar2: { color: '#38bdf8', scale: 0.75, offset: [0, -0.1, 0.2] },
      kulkas: { color: '#38bdf8', scale: 1.05, offset: [0, 1.35, 0.44] },
      tv: { color: '#60a5fa', scale: 1.35, offset: [0.3, 0.05, 0] },
      pc_wfh: { color: '#a855f7', scale: 1.1, offset: [0.1, 0.35, 0] },
      lampu_utama: { color: '#fde68a', scale: 1.8, offset: [0, -0.15, 0] },
      lampu_kamar1: { color: '#fcd34d', scale: 1.25, offset: [0, 0.15, 0] },
      lampu_kamar2: { color: '#fde68a', scale: 1.25, offset: [0, 0.1, 0] },
      setrika: { color: '#fb923c', scale: 0.65, offset: [0, 0.08, 0] },
      magic_com: { color: '#ef4444', scale: 0.55, offset: [0, 0.15, 0.18] },
      dispenser: { color: '#f87171', scale: 0.6, offset: [0, 0.98, 0.22] },
      microwave: { color: '#fbbf24', scale: 0.78, offset: [-0.05, 0.15, 0.24] },
      water_heater: { color: '#fb923c', scale: 0.75, offset: [0, -0.02, 0.24] },
      mesin_cuci: { color: '#38bdf8', scale: 0.85, offset: [0, 0.43, 0.38] },
      pompa_air: { color: '#22c55e', scale: 0.65, offset: [0, 0.38, 0.18] },
      router: { color: '#4ade80', scale: 0.45, offset: [0.1, 0.08, 0] },
    };
    const cfg = glowDefs[def.id];
    if (cfg) {
      const sp = this.makeGlowSprite(cfg.color, cfg.scale, root, new THREE.Vector3(...cfg.offset));
      this.glowSprites.set(def.id, sp);
    }
  }

  private createDualBakedMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: this.houseUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tBakedOn;
        uniform sampler2D tBakedOff;
        uniform float uBlackout;
        uniform float uLampUtama;
        uniform float uLampKamar1;
        uniform float uLampKamar2;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        void main() {
          vec3 colOn = texture2D(tBakedOn, vUv).rgb;
          vec3 colOff = texture2D(tBakedOff, vUv).rgb;

          // Dimming halus per zona ruangan saat lampu kamar/utama dimatikan
          float roomDim = 1.0;
          if (vWorldPos.x < -1.45 && vWorldPos.z < -0.60) {
            // Kamar Tidur 1
            roomDim = mix(0.58, 1.0, uLampKamar1);
          } else if (vWorldPos.x > 1.95 && vWorldPos.z < -0.50) {
            // Kamar Tidur 2 (WFH)
            roomDim = mix(0.58, 1.0, uLampKamar2);
          } else if (vWorldPos.x >= -1.45 && vWorldPos.x <= 1.95) {
            // Ruang Utama & Teras Tengah
            roomDim = mix(0.68, 1.0, uLampUtama);
          }

          vec3 litColor = colOn * roomDim;
          vec3 finalColor = mix(litColor, colOff, clamp(uBlackout, 0.0, 1.0));
          gl_FragColor = vec4(finalColor, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
  }

  public syncState(state: AppState, totalWatt: number) {
    this.stateSnapshot = state;
    this.totalWattSnapshot = totalWatt;
    const isBlackout = state.mcbTripped;
    this.targetBlackout = isBlackout ? 1.0 : 0.0;

    // Update dimming lampu ruangan
    this.houseUniforms.uLampUtama.value = !isBlackout && state.appliances.lampu_utama?.on ? 1.0 : 0.0;
    this.houseUniforms.uLampKamar1.value = !isBlackout && state.appliances.lampu_kamar1?.on ? 1.0 : 0.0;
    this.houseUniforms.uLampKamar2.value = !isBlackout && state.appliances.lampu_kamar2?.on ? 1.0 : 0.0;

    // Update MCB Lever rotation
    const mcb = this.meshMap.get('MCB_LEVER');
    if (mcb && Date.now() > this.mcbRejectUntil) {
      mcb.rotation.x = isBlackout ? THREE.MathUtils.degToRad(-28) : THREE.MathUtils.degToRad(28);
    }

    // Update Meteran LCD
    this.meterLcd.setPowerOff(isBlackout);
    if (!isBlackout) {
      const maxWatt = state.va;
      this.meterLcd.setDefaultDisplay(state.kwhBalance, totalWatt, maxWatt, state.alarmActive);
    }

    // Update seluruh emissive & glow sprites 18 alat
    for (const def of APPLIANCES) {
      const active = !isBlackout && Boolean(state.appliances[def.id]?.on);
      this.applyApplianceVisualState(def.id, active);
    }
  }

  private setMeshEmissive(meshName: string, active: boolean, onIntensity = 2.2) {
    const obj = this.meshMap.get(meshName);
    if (!obj) return;
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material) {
        const mat = child.material as THREE.MeshStandardMaterial;
        if ('emissiveIntensity' in mat) {
          mat.emissiveIntensity = active ? onIntensity : 0.0;
          if (!active && mat.color) {
            mat.needsUpdate = true;
          }
        }
      }
    });
  }

  private applyApplianceVisualState(id: string, active: boolean) {
    const sp = this.glowSprites.get(id);
    if (sp) sp.visible = active;

    switch (id) {
      case 'ac_utama':
        this.setMeshEmissive('APP_AC_UTAMA_DISPLAY', active, 2.8);
        break;
      case 'ac_kamar1':
        this.setMeshEmissive('APP_AC_KAMAR1_DISPLAY', active, 2.8);
        break;
      case 'ac_kamar2':
        this.setMeshEmissive('APP_AC_KAMAR2_DISPLAY', active, 2.8);
        break;
      case 'kulkas':
        this.setMeshEmissive('APP_KULKAS_DISPLAY', active, 3.0);
        this.setMeshEmissive('APP_KULKAS_INNER_LIGHT', active, 3.2);
        break;
      case 'tv': {
        const scr = this.meshMap.get('APP_TV_SCREEN');
        if (scr instanceof THREE.Mesh) {
          (scr.material as THREE.MeshBasicMaterial).color.set(active ? '#ffffff' : '#11161f');
        }
        break;
      }
      case 'pc_wfh':
        this.setMeshEmissive('APP_PC_SCREEN', active, 2.2);
        this.setMeshEmissive('APP_PC_RGB', active, 2.6);
        break;
      case 'router':
        this.setMeshEmissive('APP_ROUTER_LEDS', active, 2.8);
        break;
      case 'lampu_utama':
        this.setMeshEmissive('APP_LAMPU_UTAMA', active, 3.0);
        break;
      case 'lampu_kamar1':
        this.setMeshEmissive('APP_LAMPU_KAMAR1', active, 2.8);
        break;
      case 'lampu_kamar2':
        this.setMeshEmissive('APP_LAMPU_KAMAR2', active, 2.8);
        break;
      case 'setrika':
        this.setMeshEmissive('APP_SETRIKA_GLOW', active, 2.8);
        break;
      case 'magic_com':
        this.setMeshEmissive('APP_MAGIC_COM_LED', active, 2.8);
        break;
      case 'dispenser':
        this.setMeshEmissive('APP_DISPENSER_LED', active, 2.8);
        break;
      case 'microwave':
        this.setMeshEmissive('APP_MICROWAVE_GLASS', active, 2.2);
        break;
      case 'water_heater':
        this.setMeshEmissive('APP_WH_DISPLAY', active, 3.0);
        break;
      case 'mesin_cuci':
        this.setMeshEmissive('APP_MESIN_CUCI_DRUM', active, 1.8);
        break;
      case 'pompa_air':
        this.setMeshEmissive('APP_POMPA_FLOW', active, 2.0);
        this.setMeshEmissive('APP_POMPA_LED', active, 2.8);
        break;
    }
  }

  public triggerBounce(applianceId: string) {
    this.bounceTimers.set(applianceId, 1.0);
    if (applianceId === 'kulkas') {
      this.fridgeDoorOpenUntil = Date.now() + 1150;
    }
  }

  public triggerKeypadAnim(keyName: string) {
    const km = this.meshMap.get(keyName);
    if (!km) return;
    if (!this.keyPressTimers.has(keyName)) {
      this.keyPressTimers.set(keyName, { mesh: km, baseZ: km.position.z, t: 1.0 });
    } else {
      const entry = this.keyPressTimers.get(keyName)!;
      entry.t = 1.0;
    }
  }

  public triggerMcbRejectAnim() {
    this.mcbRejectUntil = Date.now() + 340;
    const mcb = this.meshMap.get('MCB_LEVER');
    if (mcb) {
      mcb.rotation.x = THREE.MathUtils.degToRad(24);
      window.setTimeout(() => {
        if (mcb) mcb.rotation.x = THREE.MathUtils.degToRad(-28);
        soundEngine.playMcbSnap(true);
      }, 170);
    }
  }

  public triggerOverloadFlicker() {
    this.flickerUntil = Date.now() + 580;
  }

  public triggerCameraShake(strength = 0.22) {
    this.shakeIntensity = strength;
  }

  public flyTo(preset: CameraPresetKey, duration = 0.85) {
    const cfg = CAMERA_PRESETS[preset];
    if (!cfg) return;
    this.autoOrbit = false;
    this.flyAnim = {
      startPos: this.camera.position.clone(),
      endPos: cfg.pos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: cfg.target.clone(),
      t: 0,
      duration,
    };
  }

  public setAutoOrbit(enabled: boolean) {
    this.autoOrbit = enabled;
    this.controls.autoRotate = enabled;
    this.controls.autoRotateSpeed = 1.6;
  }

  public snapToPreset(preset: CameraPresetKey) {
    const cfg = CAMERA_PRESETS[preset];
    if (!cfg) return;
    this.flyAnim = null;
    this.camera.position.copy(cfg.pos);
    this.controls.target.copy(cfg.target);
    this.controls.update();
  }

  public getMeshScreenPosition(meshName: string): { x: number; y: number } | null {
    const obj = this.meshMap.get(meshName);
    if (!obj) return null;
    const vec = new THREE.Vector3();
    obj.getWorldPosition(vec);
    vec.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (vec.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-vec.y * 0.5 + 0.5) * rect.height,
    };
  }

  private spawnParticle(origin: THREE.Vector3, kind: 'cold' | 'steam' | 'wind') {
    if (this.particles.length >= MAX_PARTICLES) return;
    const spread = kind === 'cold' ? 0.34 : kind === 'wind' ? 0.16 : 0.08;
    const p: Particle = {
      x: origin.x + (Math.random() - 0.5) * spread,
      y: origin.y + (Math.random() - 0.5) * 0.06,
      z: origin.z + (Math.random() - 0.5) * spread,
      vx: kind === 'wind' ? -0.55 + (Math.random() - 0.5) * 0.2 : (Math.random() - 0.5) * 0.12,
      vy: kind === 'cold' ? -0.55 - Math.random() * 0.25 : kind === 'steam' ? 0.42 + Math.random() * 0.2 : (Math.random() - 0.5) * 0.1,
      vz: kind === 'cold' ? 0.45 + Math.random() * 0.2 : kind === 'wind' ? 0.55 : (Math.random() - 0.5) * 0.12,
      life: 0,
      maxLife: kind === 'cold' ? 1.35 : 1.15,
      r: kind === 'cold' ? 0.35 : 0.92,
      g: kind === 'cold' ? 0.85 : 0.95,
      b: kind === 'cold' ? 1.0 : 0.98,
      kind,
    };
    this.particles.push(p);
  }

  private updateParticles(dt: number, state: AppState | null) {
    const isBlackout = !state || state.mcbTripped;
    const tmpVec = new THREE.Vector3();

    if (!isBlackout && state) {
      // 3 AC pita udara dingin biru es
      const acList = [
        ['ac_utama', 'APP_AC_UTAMA'],
        ['ac_kamar1', 'APP_AC_KAMAR1'],
        ['ac_kamar2', 'APP_AC_KAMAR2'],
      ];
      for (const [id, meshName] of acList) {
        if (state.appliances[id]?.on && Math.random() < 0.45) {
          const m = this.meshMap.get(meshName);
          if (m) {
            m.getWorldPosition(tmpVec);
            tmpVec.y -= 0.14;
            tmpVec.z += 0.18;
            this.spawnParticle(tmpVec, 'cold');
          }
        }
      }

      // Kulkas embun dingin saat pintu terbuka (atau tipis saat ON)
      if (state.appliances.kulkas?.on) {
        const prob = Date.now() < this.fridgeDoorOpenUntil ? 0.85 : 0.12;
        if (Math.random() < prob) {
          const k = this.meshMap.get('APP_KULKAS');
          if (k) {
            k.getWorldPosition(tmpVec);
            tmpVec.y += 1.32;
            tmpVec.x += 0.22;
            tmpVec.z += 0.34;
            this.spawnParticle(tmpVec, 'cold');
          }
        }
      }

      // Magic Com uap putih naik
      if (state.appliances.magic_com?.on && Math.random() < 0.45) {
        const mc = this.meshMap.get('APP_MAGIC_COM_STEAM_ORIGIN') || this.meshMap.get('APP_MAGIC_COM');
        if (mc) {
          mc.getWorldPosition(tmpVec);
          tmpVec.y += 0.04;
          this.spawnParticle(tmpVec, 'steam');
        }
      }

      // Setrika uap panas naik
      if (state.appliances.setrika?.on && Math.random() < 0.35) {
        const ir = this.meshMap.get('APP_SETRIKA');
        if (ir) {
          ir.getWorldPosition(tmpVec);
          tmpVec.y += 0.12;
          this.spawnParticle(tmpVec, 'steam');
        }
      }

      // Water Heater uap hangat area shower
      if (state.appliances.water_heater?.on && Math.random() < 0.4) {
        const wh = this.meshMap.get('APP_WATER_HEATER');
        if (wh) {
          wh.getWorldPosition(tmpVec);
          tmpVec.y -= 0.45;
          tmpVec.z += 0.25;
          this.spawnParticle(tmpVec, 'steam');
        }
      }

      // Kipas garis angin halus
      if (state.appliances.kipas?.on && Math.random() < 0.35) {
        const fn = this.meshMap.get('APP_KIPAS_HEAD');
        if (fn) {
          fn.getWorldPosition(tmpVec);
          this.spawnParticle(tmpVec, 'wind');
        }
      }
    }

    // Update physics & fill buffers
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife || isBlackout) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (i < this.particles.length) {
        const p = this.particles[i];
        const fade = 1.0 - p.life / p.maxLife;
        this.particlePositions[i * 3] = p.x;
        this.particlePositions[i * 3 + 1] = p.y;
        this.particlePositions[i * 3 + 2] = p.z;
        this.particleColors[i * 3] = p.r * fade;
        this.particleColors[i * 3 + 1] = p.g * fade;
        this.particleColors[i * 3 + 2] = p.b * fade;
      } else {
        this.particlePositions[i * 3] = 9999;
        this.particlePositions[i * 3 + 1] = 9999;
        this.particlePositions[i * 3 + 2] = 9999;
      }
    }
    this.particleGeo.attributes.position.needsUpdate = true;
    this.particleGeo.attributes.color.needsUpdate = true;
  }

  private drawTvScreen(now: number) {
    const ctx = this.tvCtx;
    const t = now * 0.002;
    const g = ctx.createLinearGradient(0, 0, 256, 128);
    g.addColorStop(0, `hsl(${(t * 28) % 360}, 75%, 45%)`);
    g.addColorStop(0.5, `hsl(${(t * 28 + 70) % 360}, 70%, 38%)`);
    g.addColorStop(1, `hsl(${(t * 28 + 150) % 360}, 80%, 50%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);

    // Grafis bar ala berita/streaming
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(14, 92, 228, 22);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('LIVE • SIMULASI LISTRIK 3D', 22, 108);
    this.tvTex.needsUpdate = true;
  }

  public setDeterministicMode(enabled: boolean) {
    this.deterministicMode = enabled;
    if (enabled) {
      cancelAnimationFrame(this.rafId);
    }
  }

  public setCameraPoseDirect(pos: [number, number, number], target: [number, number, number], fov = 36) {
    this.flyAnim = null;
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.controls.target.set(target[0], target[1], target[2]);
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.controls.update();
  }

  public renderDeterministicStep(dt: number, elapsedSec: number) {
    this.simTime = elapsedSec;
    this.stepFrame(dt, elapsedSec);
  }

  private animate = () => {
    if (this.disposed || this.deterministicMode) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    this.stepFrame(dt, elapsed);
  };

  private stepFrame(dt: number, elapsed: number) {
    const now = this.deterministicMode ? elapsed * 1000 : Date.now();
    const state = this.stateSnapshot;
    const isBlackout = !state || state.mcbTripped;

    // 1. Blackout smooth blend + thermal overload flicker
    if (now < this.flickerUntil) {
      this.houseUniforms.uBlackout.value = Math.sin(now * 0.065) > 0 ? 0.72 : 0.1;
    } else {
      this.currentBlackout += (this.targetBlackout - this.currentBlackout) * Math.min(1, dt * 10);
      this.houseUniforms.uBlackout.value = this.currentBlackout;
    }

    // 2. Camera fly-to smooth easing
    if (this.flyAnim) {
      this.flyAnim.t += dt / this.flyAnim.duration;
      const k = Math.min(1, this.flyAnim.t);
      const ease = 1 - Math.pow(1 - k, 3);
      this.camera.position.lerpVectors(this.flyAnim.startPos, this.flyAnim.endPos, ease);
      this.controls.target.lerpVectors(this.flyAnim.startTarget, this.flyAnim.endTarget, ease);
      if (k >= 1) this.flyAnim = null;
    }

    // Camera shake saat MCB jeglek
    if (this.shakeIntensity > 0.004) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.pow(0.05, dt);
    }

    this.controls.update();

    // 3. Animasi hidup 18 alat saat ON
    if (state) {
      // 3 AC Flaps buka 55 deg saat ON, tutup saat OFF
      const flaps: [string, string][] = [
        ['ac_utama', 'APP_AC_UTAMA_FLAP'],
        ['ac_kamar1', 'APP_AC_KAMAR1_FLAP'],
        ['ac_kamar2', 'APP_AC_KAMAR2_FLAP'],
      ];
      for (const [id, fname] of flaps) {
        const f = this.meshMap.get(fname);
        if (f) {
          const targetRot = !isBlackout && state.appliances[id]?.on ? THREE.MathUtils.degToRad(55) : 0;
          f.rotation.x += (targetRot - f.rotation.x) * Math.min(1, dt * 8);
        }
      }

      // Kulkas pintu atas buka 25 deg selama 1.1 detik saat dinyalakan
      const fridgeDoor = this.meshMap.get('APP_KULKAS_DOOR_TOP');
      if (fridgeDoor) {
        const wantOpen = !isBlackout && state.appliances.kulkas?.on && now < this.fridgeDoorOpenUntil;
        const targetY = wantOpen ? THREE.MathUtils.degToRad(26) : 0;
        fridgeDoor.rotation.y += (targetY - fridgeDoor.rotation.y) * Math.min(1, dt * 7);
      }

      // Kipas baling-baling muter kenceng + kepala geleng kiri-kanan
      if (!isBlackout && state.appliances.kipas?.on) {
        const blades = this.meshMap.get('APP_KIPAS_BLADES');
        const head = this.meshMap.get('APP_KIPAS_HEAD');
        if (blades) blades.rotation.z += dt * 18;
        if (head) head.rotation.y = Math.sin(elapsed * 1.4) * 0.55;
      }

      // Microwave piring putar
      if (!isBlackout && state.appliances.microwave?.on) {
        const plate = this.meshMap.get('APP_MICROWAVE_PLATE');
        if (plate) plate.rotation.y += dt * 2.5;
      }

      // Mesin cuci drum muter kenceng + bodi bergetar halus (wobble)
      const washer = this.meshMap.get('APP_MESIN_CUCI');
      const drum = this.meshMap.get('APP_MESIN_CUCI_DRUM');
      if (!isBlackout && state.appliances.mesin_cuci?.on) {
        if (drum) drum.rotation.z += dt * 11;
        if (washer) washer.rotation.z = Math.sin(elapsed * 42) * 0.014;
      } else if (washer) {
        washer.rotation.z = 0;
      }

      // Pompa air getar halus
      const pompa = this.meshMap.get('APP_POMPA_AIR');
      if (pompa) {
        pompa.rotation.z = !isBlackout && state.appliances.pompa_air?.on ? Math.sin(elapsed * 55) * 0.016 : 0;
      }

      // TV animasi layar
      if (!isBlackout && state.appliances.tv?.on && now - this.tvLastDraw > 110) {
        this.tvLastDraw = now;
        this.drawTvScreen(now);
      }

      // Router LED kedip ritmis
      const routerSp = this.glowSprites.get('router');
      if (routerSp && !isBlackout && state.appliances.router?.on) {
        routerSp.material.opacity = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 9));
      }

      // Meteran LED Impuls berkedip makin cepat sesuai total Watt aktif
      const impSp = this.glowSprites.get('METER_LED_IMPULSE');
      if (impSp) {
        if (isBlackout || this.totalWattSnapshot <= 0) {
          impSp.visible = false;
        } else {
          const blinkHz = 0.6 + (this.totalWattSnapshot / 400);
          this.impulseAccum += dt * blinkHz;
          impSp.visible = (this.impulseAccum % 1.0) < 0.25;
        }
      }

      // Meteran LED Alarm berkedip saat alarm aktif
      const almSp = this.glowSprites.get('METER_LED_ALARM');
      if (almSp) {
        if (!isBlackout && state.alarmActive) {
          this.alarmBlinkAccum += dt;
          const phase = Math.floor(this.alarmBlinkAccum * 2.2) % 2 === 0;
          almSp.visible = phase;
          this.meterLcd.render(phase);
        } else {
          almSp.visible = false;
        }
      }
    }

    // 4. Bounce elastis singkat saat objek diklik
    for (const [id, t] of Array.from(this.bounceTimers.entries())) {
      const nextT = t - dt * 3.8;
      const obj = this.applianceRoots.get(id);
      if (obj) {
        if (nextT <= 0) {
          obj.scale.set(1, 1, 1);
          this.bounceTimers.delete(id);
        } else {
          const s = 1 + Math.sin(nextT * Math.PI * 2) * 0.09 * nextT;
          obj.scale.set(s, s, s);
          this.bounceTimers.set(id, nextT);
        }
      }
    }

    // Keypad spring-back
    for (const [kn, entry] of Array.from(this.keyPressTimers.entries())) {
      entry.t -= dt * 7;
      if (entry.t <= 0) {
        entry.mesh.position.z = entry.baseZ;
        this.keyPressTimers.delete(kn);
      } else {
        entry.mesh.position.z = entry.baseZ - Math.sin(entry.t * Math.PI) * 0.012;
      }
    }

    // 5. Particles
    this.updateParticles(dt, state);

    // 6. Render scene
    this.renderer.render(this.scene, this.camera);

    // 7. Project 3D pins to 2D screen coords
    if (state?.showPins) {
      this.emitPinPositions();
    }
  };

  private emitPinPositions() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const vec = new THREE.Vector3();
    const out: PinScreenPos[] = [];

    for (const def of APPLIANCES) {
      const obj = this.applianceRoots.get(def.id);
      if (!obj) continue;
      obj.getWorldPosition(vec);
      vec.y += def.pinOffsetY ?? 0.55;
      vec.project(this.camera);
      const visible = vec.z < 1.0 && vec.x >= -1.05 && vec.x <= 1.05 && vec.y >= -1.05 && vec.y <= 1.05;
      out.push({
        id: def.id,
        x: (vec.x * 0.5 + 0.5) * w,
        y: (-vec.y * 0.5 + 0.5) * h,
        visible,
      });
    }
    this.cb.onPinsUpdate(out);
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 8) return; // Drag orbit, bukan klik!

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickableTargets, true);
    if (hits.length === 0) return;

    // Cari ancestor tertinggi yang punya metadata interaksi
    let cur: THREE.Object3D | null = hits[0].object;
    while (cur) {
      if (cur.userData.keypadKey) {
        const key = cur.userData.keypadKey as string;
        this.triggerKeypadAnim(key);
        this.cb.onKeypadPress(key);
        return;
      }
      if (cur.userData.special === 'mcb') {
        this.cb.onMcbClick();
        return;
      }
      if (cur.userData.special === 'meter') {
        this.flyTo('meteran', 0.8);
        this.cb.onMeterFocus();
        return;
      }
      if (cur.userData.applianceId) {
        const id = cur.userData.applianceId as string;
        this.triggerBounce(id);
        this.cb.onApplianceClick(id, e.clientX, e.clientY);
        return;
      }
      cur = cur.parent;
    }
  };

  private handleResize = () => {
    if (!this.container) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.cb.onContextLost();
  };

  private countTriangles(): number {
    let tris = 0;
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        const geo = obj.geometry;
        if (geo.index) tris += geo.index.count / 3;
        else if (geo.attributes.position) tris += geo.attributes.position.count / 3;
      }
    });
    return Math.round(tris);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.meterLcd.dispose();
    this.tvTex.dispose();
    this.glowTexture.dispose();
    this.renderer.dispose();
  }
}
