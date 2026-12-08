import { HouseScene } from '../scene/HouseScene';
import { AppState, clearPersistedState } from '../state/store';

export interface ViralBeatsV3 {
  beat1_end: number;
  beat2_end: number;
  beat3_wh: number;
  jeglek_time: number;
  beat5_start: number;
  beat6_start: number;
  total_dur: number;
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}
function easeOutCubic(t: number): number {
  const k = clamp01(t);
  return 1 - Math.pow(1 - k, 3);
}
function easeInOutCubic(t: number): number {
  const k = clamp01(t);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}
function easeOutBack(t: number): number {
  const k = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/**
 * Controller deterministik frame-by-frame untuk Part B Viral v3.0 (?studio=1&renderMode=frames).
 * Memastikan ZERO frame statis > 0.4s dan seluruh visual terkunci < 0.05s ke beats_v3.json!
 */
export function mountViralDirector(
  scene: HouseScene,
  onSyncState: (st: AppState, watt: number) => void
) {
  scene.setDeterministicMode(true);

  // Pasang layer overlay khusus Viral v3.0 di atas canvas (safe zone X:60..890, Y:280..1420)
  const overlay = document.createElement('div');
  overlay.id = 'viral-v3-overlay';
  overlay.className = 'absolute inset-0 pointer-events-none z-40 overflow-hidden';
  overlay.innerHTML = `
    <!-- Red Danger Vignette -->
    <div id="v3-vignette" class="absolute inset-0 transition-opacity duration-100" style="opacity:0; box-shadow: inset 0 0 180px 65px rgba(220, 20, 20, 0.85);"></div>
    <!-- White Flash Cut -->
    <div id="v3-flash" class="absolute inset-0 bg-white" style="opacity:0;"></div>

    <!-- Top Brand Pill (Safe Zone) -->
    <div class="absolute top-[190px] left-[60px] flex items-center gap-2">
      <div class="px-3.5 py-1 rounded-full bg-slate-950/88 border-2 border-amber-400/80 text-xs font-extrabold tracking-wider text-amber-300 shadow-lg">WASPADA.IN</div>
      <div class="px-2.5 py-1 rounded-full bg-slate-950/75 border border-slate-500/70 text-[11px] font-bold text-slate-200">ILUSTRASI</div>
    </div>

    <!-- HUD Bar Watt Raksasa di Y=265px (Safe Zone X:60..890) -->
    <div id="v3-watt-hud" class="absolute top-[265px] left-[60px] w-[760px] rounded-3xl bg-slate-950/90 border-2 border-amber-400/80 px-6 py-4 shadow-2xl" style="opacity:0;">
      <div class="flex items-center justify-between">
        <div>
          <div class="text-xs font-extrabold tracking-widest text-slate-300 uppercase">BEBAN LISTRIK AKTIF</div>
          <div class="flex items-baseline gap-2 mt-0.5">
            <span id="v3-watt-num" class="font-mono text-5xl font-black text-amber-300">800 W</span>
            <span class="text-xl font-bold text-slate-400">/ 1.300 W</span>
          </div>
        </div>
        <div id="v3-watt-badge" class="px-4 py-2 rounded-2xl bg-amber-400/20 border-2 border-amber-300 text-amber-200 font-black text-base tracking-wide">AUTO SENSOR</div>
      </div>
      <div class="w-full h-3.5 bg-slate-800 rounded-full overflow-hidden mt-3">
        <div id="v3-watt-bar" class="h-full bg-amber-400" style="width:62%;"></div>
      </div>
    </div>

    <!-- Label Bahaya Bergetar (Beat 3: NYALA 24 JAM!) -->
    <div id="v3-danger-tag" class="absolute top-[470px] left-[60px] px-5 py-2.5 rounded-2xl bg-red-600 border-2 border-yellow-300 text-white font-black text-2xl tracking-wide shadow-2xl" style="opacity:0;">
      🔥 NYALA 24 JAM!
    </div>

    <!-- Stempel Raksasa Miring OVERLOAD 2.150W! (Beat 4) -->
    <div id="v3-overload-stamp" class="absolute inset-0 flex items-center justify-center" style="opacity:0;">
      <div class="px-8 py-5 rounded-3xl border-[8px] border-red-500 bg-red-950/92 text-center shadow-[0_0_80px_rgba(239,68,68,0.85)]" style="transform: rotate(-9deg);">
        <div class="text-red-300 font-black text-2xl tracking-widest">⚡ MCB JEGLEK! ⚡</div>
        <div class="text-white font-black text-6xl tracking-tight mt-1">OVERLOAD 2.150W!</div>
      </div>
    </div>

    <!-- Kartu Vonis Pop-Bounce (Beat 5, 84% width) -->
    <div id="v3-verdict-wrap" class="absolute inset-0 flex items-center justify-center" style="opacity:0;">
      <div id="v3-verdict-card" class="w-[84%] rounded-[36px] bg-gradient-to-b from-slate-900 to-slate-950 border-[4px] border-amber-400 p-8 shadow-[0_25px_90px_rgba(0,0,0,0.9)] text-center">
        <div class="inline-block px-4 py-1.5 rounded-full bg-red-600 text-white font-black text-base tracking-widest mb-4">🚨 AUTO JEGLEK • 1300 VA</div>
        <div class="text-slate-300 font-extrabold text-2xl tracking-wide">VONIS TOKEN Rp 100.000</div>
        <div class="text-[#FFE600] font-black text-7xl leading-none tracking-tight my-5 drop-shadow-[0_6px_0_rgba(0,0,0,0.9)]">CUMA KUAT<br/>3,8 HARI!</div>
        <div class="mt-4 pt-4 border-t border-slate-700/80 text-slate-200 font-bold text-xl">
          Vampir Utama:<br/>
          <span class="text-red-400 font-black text-2xl">Dispenser • Magic Com • Water Heater</span>
        </div>
      </div>
    </div>

    <!-- Tap Circle Indicator -->
    <div id="v3-tap-ring" class="absolute w-20 h-20 rounded-full border-[5px] border-white bg-white/30 shadow-[0_0_30px_#fff]" style="opacity:0; transform:translate(-50%,-50%);"></div>
  `;
  document.getElementById('app')?.firstElementChild?.appendChild(overlay);

  const canvasWrap = document.getElementById('canvas-wrap')!;
  const vignetteEl = document.getElementById('v3-vignette')!;
  const flashEl = document.getElementById('v3-flash')!;
  const wattHud = document.getElementById('v3-watt-hud')!;
  const wattNum = document.getElementById('v3-watt-num')!;
  const wattBadge = document.getElementById('v3-watt-badge')!;
  const wattBar = document.getElementById('v3-watt-bar')!;
  const dangerTag = document.getElementById('v3-danger-tag')!;
  const overloadStamp = document.getElementById('v3-overload-stamp')!;
  const verdictWrap = document.getElementById('v3-verdict-wrap')!;
  const verdictCard = document.getElementById('v3-verdict-card')!;
  const tapRing = document.getElementById('v3-tap-ring')!;

  // Pose kamera Three.js (Y-up)
  const POS_METER: [number, number, number] = [-2.55, 1.54, 4.95];
  const TGT_METER: [number, number, number] = [-3.26, 1.47, 3.55];
  const POS_AC: [number, number, number] = [1.8, 3.4, 3.2];
  const TGT_AC: [number, number, number] = [0.25, 2.0, -3.5];
  const POS_DAPUR: [number, number, number] = [-0.4, 2.8, 3.8];
  const TGT_DAPUR: [number, number, number] = [-2.7, 0.9, 0.2];
  const POS_KM: [number, number, number] = [5.4, 2.9, 3.2];
  const TGT_KM: [number, number, number] = [3.2, 1.1, 0.4];
  const POS_FULL: [number, number, number] = [8.2, 9.0, 10.6];
  const TGT_FULL: [number, number, number] = [0.0, 0.75, -0.1];

  const baseState = clearPersistedState();

  function renderFrame(t: number, beats: ViralBeatsV3) {
    const b1 = beats.beat1_end;
    const b2 = beats.beat2_end;
    const b3wh = beats.beat3_wh;
    const jeglek = beats.jeglek_time;
    const b5 = beats.beat5_start;
    const b6 = beats.beat6_start;

    const st: AppState = JSON.parse(JSON.stringify(baseState));
    st.showPins = false;
    // Reset default overlay visuals
    vignetteEl.style.opacity = '0';
    flashEl.style.opacity = '0';
    wattHud.style.opacity = '0';
    dangerTag.style.opacity = '0';
    overloadStamp.style.opacity = '0';
    verdictWrap.style.opacity = '0';
    tapRing.style.opacity = '0';
    canvasWrap.style.filter = 'none';

    let camPos = POS_FULL;
    let camTgt = TGT_FULL;
    let fov = 36;
    let displayWatt = 0;

    // ------------------------------------------------------------------
    // BEAT 2 (b1 .. b2): White flash -> tap MCB naik -> swoosh ke AC 1 PK
    // ------------------------------------------------------------------
    if (t < b2) {
      const lt = t - b1;
      // White flash cut di 2 frame awal (0.00s - 0.08s)
      if (lt < 0.08) {
        flashEl.style.opacity = String(1 - lt / 0.08);
      }

      if (lt < 0.55) {
        // Close-up MCB OFF -> tap naik di lt = 0.25s
        st.mcbTripped = lt < 0.25;
        camPos = POS_METER;
        camTgt = TGT_METER;
        fov = 38 - lt * 4;
        if (lt >= 0.15 && lt <= 0.45) {
          const p = scene.getMeshScreenPosition('MCB_LEVER');
          if (p) {
            tapRing.style.left = `${p.x}px`;
            tapRing.style.top = `${p.y}px`;
            tapRing.style.opacity = String(1 - (lt - 0.15) / 0.3);
          }
        }
      } else {
        // Swoosh ke Ruang Utama -> zoom AC 1 PK
        st.mcbTripped = false;
        st.appliances.ac_utama.on = true;
        st.appliances.ac_kamar1.on = false;
        displayWatt = 800;

        const sw = easeInOutCubic((lt - 0.55) / 0.65);
        const drift = Math.max(0, lt - 1.2) * 0.12;
        camPos = lerp3(POS_METER, [POS_AC[0] - drift, POS_AC[1] - drift * 0.25, POS_AC[2] - drift * 0.6], sw);
        camTgt = lerp3(TGT_METER, TGT_AC, sw);
        fov = lerp(36, 33, sw);

        wattHud.style.opacity = '1';
        wattHud.style.borderColor = 'rgba(251, 191, 36, 0.85)';
        wattNum.textContent = '800 W';
        wattNum.className = 'font-mono text-5xl font-black text-amber-300';
        wattBadge.textContent = 'AUTO SENSOR';
        wattBadge.className = 'px-4 py-2 rounded-2xl bg-amber-400/20 border-2 border-amber-300 text-amber-200 font-black text-base';
        wattBar.style.width = '62%';
        wattBar.className = 'h-full bg-amber-400';
      }
    }
    // ------------------------------------------------------------------
    // BEAT 3 (b2 .. jeglek): Rapid Whip-Pan Dapur -> KM (3 Vampir!)
    // ------------------------------------------------------------------
    else if (t < jeglek) {
      st.mcbTripped = false;
      st.appliances.ac_utama.on = true;
      st.appliances.magic_com.on = true;
      st.appliances.dispenser.on = true;

      if (t < b3wh) {
        // Dapur: Magic Com + Dispenser -> 1.480 W (Oranye) + label NYALA 24 JAM!
        const lt = t - b2;
        const sw = easeOutCubic(lt / 0.35);
        const punch = Math.min(1, lt / 4.0) * 0.55;
        camPos = lerp3(POS_AC, [POS_DAPUR[0] - punch * 0.3, POS_DAPUR[1] - punch * 0.2, POS_DAPUR[2] - punch], sw);
        camTgt = lerp3(TGT_AC, TGT_DAPUR, sw);
        fov = 34 - punch * 3;
        displayWatt = 1480;

        wattHud.style.opacity = '1';
        wattHud.style.borderColor = 'rgba(249, 115, 22, 0.95)';
        wattNum.textContent = '1.480 W';
        wattNum.className = 'font-mono text-5xl font-black text-orange-400';
        wattBadge.textContent = 'BOROS!';
        wattBadge.className = 'px-4 py-2 rounded-2xl bg-orange-500/25 border-2 border-orange-400 text-orange-200 font-black text-base';
        wattBar.style.width = '100%';
        wattBar.className = 'h-full bg-orange-500';

        // Label bahaya bergetar NYALA 24 JAM!
        dangerTag.style.opacity = '1';
        const jx = Math.sin(t * 48) * 4;
        const jy = Math.cos(t * 53) * 3;
        dangerTag.style.transform = `translate(${jx}px, ${jy}px)`;
      } else {
        // KM: Water Heater + Pompa Air -> 2.150 W!! (Merah berkedip + vignette + shake halus)
        st.appliances.water_heater.on = true;
        st.appliances.pompa_air.on = true;
        const lt = t - b3wh;
        const sw = easeOutCubic(lt / 0.32);
        const punch = Math.min(1, lt / 3.0) * 0.45;
        const shake = 0.035 * Math.min(1, lt / 1.5);
        camPos = lerp3(POS_DAPUR, [POS_KM[0] - punch * 0.4, POS_KM[1] - punch * 0.2, POS_KM[2] - punch], sw);
        camPos = [camPos[0] + Math.sin(t * 60) * shake, camPos[1] + Math.cos(t * 55) * shake, camPos[2]];
        camTgt = lerp3(TGT_DAPUR, TGT_KM, sw);
        fov = 33 - punch * 3;
        displayWatt = 2150;

        const blink = Math.floor(t * 10) % 2 === 0;
        wattHud.style.opacity = '1';
        wattHud.style.borderColor = blink ? '#ff2a2a' : '#991b1b';
        wattNum.textContent = '2.150 W!!';
        wattNum.className = 'font-mono text-5xl font-black text-red-400';
        wattBadge.textContent = 'OVERLOAD!';
        wattBadge.className = 'px-4 py-2 rounded-2xl bg-red-600 border-2 border-red-300 text-white font-black text-base';
        wattBar.style.width = '100%';
        wattBar.className = 'h-full bg-red-500';

        vignetteEl.style.opacity = blink ? '0.95' : '0.55';
      }
    }
    // ------------------------------------------------------------------
    // BEAT 4 (jeglek .. b5): KLIMAKS JEGLEK! BLACKOUT + STEMPEL OVERLOAD
    // ------------------------------------------------------------------
    else if (t < b5) {
      const lt = t - jeglek;
      st.mcbTripped = true;
      displayWatt = 0;

      // Heavy screen shake decay 0.45s
      const decay = Math.exp(-lt * 6.5);
      const sx = Math.sin(t * 75) * 0.22 * decay;
      const sy = Math.cos(t * 68) * 0.18 * decay;
      camPos = [POS_FULL[0] + sx, POS_FULL[1] + sy, POS_FULL[2]];
      camTgt = TGT_FULL;
      fov = 36;

      vignetteEl.style.opacity = lt < 0.2 ? '1' : '0.45';
      // Stempel raksasa terbanting 230% -> 100%
      const sc = lerp(2.3, 1.0, easeOutCubic(lt / 0.18));
      overloadStamp.style.opacity = '1';
      overloadStamp.style.transform = `scale(${sc})`;
    }
    // ------------------------------------------------------------------
    // BEAT 5 (b5 .. b6): KARTU VONIS POP-BOUNCE + SLOW ZOOM 100% -> 108%
    // ------------------------------------------------------------------
    else if (t < b6) {
      const lt = t - b5;
      st.mcbTripped = false;
      st.appliances.ac_utama.on = true;
      st.appliances.magic_com.on = true;
      st.appliances.dispenser.on = true;
      st.appliances.water_heater.on = true;
      displayWatt = 2150;

      // Slow orbit 3D di belakang yang digelapkan & blur
      const ang = lt * 0.18;
      camPos = [Math.cos(ang) * 9.5, 8.8, Math.sin(ang) * 9.5 + 3.0];
      camTgt = TGT_FULL;

      const blurK = clamp01(lt / 0.25);
      canvasWrap.style.filter = `brightness(${lerp(1, 0.3, blurK)}) blur(${lerp(0, 8, blurK)}px)`;

      verdictWrap.style.opacity = String(blurK);
      const pop = lt < 0.35 ? easeOutBack(lt / 0.35) : 1.0 + ((lt - 0.35) / Math.max(1, b6 - b5)) * 0.08;
      verdictCard.style.transform = `scale(${pop})`;
    }
    // ------------------------------------------------------------------
    // BEAT 6 (b6 .. end): SNAP-ZOOM EKSTREM METERAN PLN LCD MERAH 04.20 kWh!
    // ------------------------------------------------------------------
    else {
      const lt = t - b6;
      st.mcbTripped = false;
      st.alarmActive = true;
      displayWatt = 2150;

      const sw = easeOutCubic(lt / 0.35);
      const slowZoom = Math.min(1, lt / 6.0) * 0.25;
      camPos = lerp3(POS_FULL, [POS_METER[0] - slowZoom * 0.15, POS_METER[1], POS_METER[2] - slowZoom * 0.45], sw);
      camTgt = lerp3(TGT_FULL, TGT_METER, sw);
      fov = lerp(38, 30, sw);

      const blinkPhase = Math.floor(lt * 2.0) % 2 === 0; // berkedip tiap 0.5 detik!
      scene.meterLcd.setTraumaRedDisplay('04.20', blinkPhase);
      vignetteEl.style.opacity = blinkPhase ? '0.45' : '0.15';
    }

    onSyncState(st, displayWatt);
    scene.setCameraPoseDirect(camPos, camTgt, fov);
    scene.renderDeterministicStep(1 / 30, t);
  }

  (window as unknown as { __RENDER_FRAME__: typeof renderFrame }).__RENDER_FRAME__ = renderFrame;
}
