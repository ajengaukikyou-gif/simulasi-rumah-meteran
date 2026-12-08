import './styles.css';
import {
  APPLIANCES,
  POWER_TIERS,
  PRESETS,
  calculateVerdict,
  getEffectiveWatt,
} from './data/appliances';
import {
  AppState,
  applyPresetToState,
  clearPersistedState,
  loadPersistedState,
  savePersistedState,
} from './state/store';
import { AFFILIATE_CONFIG, SITE_TITLE } from './config/affiliate';
import { initUmamiTracker, trackFunnelStep, trackShopeeClick } from './utils/tracker';
import { soundEngine } from './audio/soundEngine';
import { CameraPresetKey, HouseScene, PinScreenPos } from './scene/HouseScene';
import { downloadVerdictPng } from './ui/verdictCardPng';
import { mountViralDirector } from './studio/viralDirector';

const urlParams = new URLSearchParams(window.location.search);
const isStudioMode = urlParams.get('studio') === '1';
const isRenderFramesMode = urlParams.get('renderMode') === 'frames';
const isAutoRecord = urlParams.get('autorecord') === '1' || isRenderFramesMode;
let suppressAutoTrip = isAutoRecord;

let state: AppState = loadPersistedState();
soundEngine.setMuted(state.muted);

let keypadBuffer = '';
let activeCam: CameraPresetKey = 'full';
let activeTab: 'alat' | 'preset' = 'alat';
let activeQuickPreset: string | null = null;
let drawerOpen = false;
let verdictOpen = false;
let studioControlsVisible = true;
let overloadTimeout: number | null = null;
let sceneRef: HouseScene | null = null;

const SESSION_UNLOCK_KEY = 'sim_vonis_unlocked';

function isVonisUnlocked(): boolean {
  if (!AFFILIATE_CONFIG.ENABLE_QUIZ_GATE) return true;
  try {
    return sessionStorage.getItem(SESSION_UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

function markVonisUnlocked(): void {
  try {
    sessionStorage.setItem(SESSION_UNLOCK_KEY, '1');
  } catch {
    // ignore
  }
}

const QUICK_PRESETS: { id: string; label: string; icon: string; va: number; onIds: string[] }[] = [
  {
    id: 'kos_ac',
    label: 'Kos AC',
    icon: '🛏️',
    va: 900,
    onIds: ['ac_kamar1', 'kulkas', 'router', 'lampu_kamar1', 'lampu_utama'],
  },
  {
    id: 'rumah_1300',
    label: 'Rumah 1300VA',
    icon: '🏠',
    va: 1300,
    onIds: ['ac_utama', 'dispenser', 'magic_com', 'kulkas', 'lampu_utama', 'router'],
  },
  {
    id: 'rumah_2200',
    label: 'Rumah 2200VA',
    icon: '🏡',
    va: 2200,
    onIds: ['ac_utama', 'ac_kamar1', 'dispenser', 'magic_com', 'kulkas', 'mesin_cuci', 'tv', 'lampu_utama', 'lampu_kamar1'],
  },
];

// Expose diagnostic info for automated Phase 3 verification
declare global {
  interface Window {
    __SIM_DEBUG__?: {
      boundCount: number;
      totalTriangles: number;
      ready: boolean;
      getState: () => AppState;
    };
    __STUDIO_API__?: {
      setupMatchCutMcbOff: () => void;
      tapMcb: () => void;
      flyTo: (preset: CameraPresetKey, duration?: number) => void;
      tapAppliance: (id: string) => void;
      openVerdict: () => void;
      closeVerdict: () => void;
      triggerAlarm: () => void;
      setAutoOrbit: (on: boolean) => void;
    };
  }
}

const appRoot = document.getElementById('app')!;

function formatRp(n: number): string {
  return 'Rp ' + Math.round(n).toLocaleString('id-ID');
}

function getTotalActiveWatt(): number {
  let sum = 0;
  for (const def of APPLIANCES) {
    const st = state.appliances[def.id];
    if (st?.on) sum += getEffectiveWatt(def, state.acType, st.customWatt);
  }
  return sum;
}

function persistAndSync() {
  savePersistedState(state);
  const totalWatt = getTotalActiveWatt();
  sceneRef?.syncState(state, totalWatt);
  updateHudDom();
  updateDrawerDom();
}

function showToast(message: string, tone: 'info' | 'warn' | 'danger' | 'ok' = 'info') {
  const el = document.getElementById('toast-box');
  if (!el) return;
  const colorMap = {
    info: 'bg-slate-900/95 border-slate-600/80 text-slate-100',
    warn: 'bg-amber-950/95 border-amber-400/80 text-amber-100',
    danger: 'bg-red-950/95 border-red-400/90 text-red-100',
    ok: 'bg-emerald-950/95 border-emerald-400/80 text-emerald-100',
  };
  el.className = `fixed left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md transition-all duration-300 max-w-[92vw] text-center ${
    isStudioMode ? 'top-[16%]' : 'top-20'
  } ${colorMap[tone]}`;
  el.textContent = message;
  el.style.opacity = '1';
  el.style.pointerEvents = 'none';
  window.clearTimeout(Number(el.dataset.tid || 0));
  const tid = window.setTimeout(() => {
    el.style.opacity = '0';
  }, 3000);
  el.dataset.tid = String(tid);
}

function showFloatingPill(text: string, x: number, y: number, isOn: boolean) {
  const layer = document.getElementById('pill-layer');
  if (!layer) return;
  const pill = document.createElement('div');
  pill.className = `animate-float-pill fixed z-30 pointer-events-none px-3.5 py-1.5 rounded-full text-xs font-bold shadow-xl border backdrop-blur-md whitespace-nowrap ${
    isOn
      ? 'bg-slate-900/92 border-cyan-400/80 text-cyan-100'
      : 'bg-slate-900/90 border-slate-600/80 text-slate-300'
  }`;
  pill.style.left = `${Math.max(90, Math.min(window.innerWidth - 90, x))}px`;
  pill.style.top = `${Math.max(80, Math.min(window.innerHeight - 100, y))}px`;
  pill.textContent = text;
  layer.appendChild(pill);
  window.setTimeout(() => pill.remove(), 2550);
}

function showTapRipple(x: number, y: number) {
  const layer = document.getElementById('pill-layer');
  if (!layer) return;
  const ring = document.createElement('div');
  ring.className =
    'animate-tap-ripple fixed z-40 pointer-events-none w-16 h-16 rounded-full border-4 border-white/95 bg-white/25 shadow-[0_0_24px_rgba(255,255,255,0.85)]';
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  layer.appendChild(ring);
  window.setTimeout(() => ring.remove(), 600);
}

function checkOverloadAndTriggerJeglek() {
  if (state.mcbTripped || suppressAutoTrip) return;
  const totalWatt = getTotalActiveWatt();
  if (totalWatt > state.va) {
    if (overloadTimeout !== null) window.clearTimeout(overloadTimeout);
    soundEngine.playOverloadBuzz();
    sceneRef?.triggerOverloadFlicker();
    showToast(`⚠️ Beban ${totalWatt}W melebihi ${state.va} VA! MCB kepanasan...`, 'warn');

    overloadTimeout = window.setTimeout(() => {
      overloadTimeout = null;
      if (getTotalActiveWatt() <= state.va) return;
      state.mcbTripped = true;
      soundEngine.stopPulseAlarm();
      soundEngine.playMcbSnap(true);
      sceneRef?.triggerCameraShake(0.24);
      persistAndSync();
      activeCam = 'meteran';
      updateCamButtons();
      sceneRef?.flyTo('meteran', 0.95);
      showToast(
        '💥 JEGLEK! Listrik padam! Kurangi barang boros lalu klik tuas MCB biru buat nyalain lagi.',
        'danger'
      );
    }, 600);
  }
}

function toggleAppliance(id: string, screenX?: number, screenY?: number) {
  const def = APPLIANCES.find((a) => a.id === id);
  if (!def) return;
  trackFunnelStep('funnel_2_toggle_alat');
  const cur = state.appliances[id];
  const nextOn = !cur.on;
  state.appliances[id] = { ...cur, on: nextOn };

  // Sound unik per jenis alat
  if (def.isAc) {
    soundEngine.playAcBeep(nextOn);
  } else if (id === 'kulkas' || id === 'pompa_air') {
    soundEngine.playSwitchClick(nextOn);
    if (nextOn) soundEngine.playHumBurst(id === 'kulkas' ? 95 : 145, 0.55);
  } else if (id === 'microwave' && !nextOn) {
    soundEngine.playMicrowaveDing();
  } else {
    soundEngine.playSwitchClick(nextOn);
  }

  sceneRef?.triggerBounce(id);
  const watt = getEffectiveWatt(def, state.acType, cur.customWatt);
  const px = screenX ?? window.innerWidth / 2;
  const py = screenY ?? window.innerHeight * 0.42;
  showFloatingPill(
    `${def.icon} ${def.name} • ${nextOn ? `ON • ${watt}W` : 'OFF'}`,
    px,
    py,
    nextOn
  );

  persistAndSync();
  if (nextOn) {
    checkOverloadAndTriggerJeglek();
  }
}

function handleMcbClick() {
  if (!state.mcbTripped) {
    // User sengaja mematikan MCB manual
    state.mcbTripped = true;
    soundEngine.stopPulseAlarm();
    soundEngine.playMcbSnap(true);
    persistAndSync();
    showToast('🔌 MCB dimatikan manual. Klik tuas biru lagi untuk menyalakan listrik.', 'info');
    return;
  }

  // Mencoba menyalakan MCB kembali
  const totalWatt = getTotalActiveWatt();
  if (totalWatt > state.va) {
    soundEngine.playSwitchClick(true);
    sceneRef?.triggerMcbRejectAnim();
    showToast(
      `❌ Masih over daya (${totalWatt}W > ${state.va} VA)! Matiin dulu barang boros di dalam rumah.`,
      'danger'
    );
    return;
  }

  state.mcbTripped = false;
  soundEngine.playMcbSnap(false);
  persistAndSync();
  showToast('⚡ Listrik nyala lagi! Beban rumah aman.', 'ok');
}

function handleKeypadPress(keyName: string) {
  if (state.mcbTripped) {
    showToast('Listrik lagi padam! Naikin tuas MCB biru dulu.', 'warn');
    return;
  }

  // Mematikan alarm pulsa jika sedang berbunyi
  if (state.alarmActive) {
    state.alarmActive = false;
    soundEngine.stopPulseAlarm();
    soundEngine.playKeypadBeep('enter');
    persistAndSync();
    showToast('🔕 Alarm pulsa dimatikan lewat keypad meteran.', 'ok');
    return;
  }

  if (keyName === 'KEY_BACK') {
    soundEngine.playKeypadBeep('back');
    keypadBuffer = keypadBuffer.slice(0, -1);
    if (keypadBuffer.length === 0) {
      sceneRef?.meterLcd.clearInput();
      persistAndSync();
    } else {
      sceneRef?.meterLcd.showInput(keypadBuffer);
    }
    return;
  }

  if (keyName === 'KEY_ENTER') {
    const code = keypadBuffer;
    keypadBuffer = '';
    const totalWatt = getTotalActiveWatt();

    if (code === '41') {
      soundEngine.playKeypadBeep('enter');
      sceneRef?.meterLcd.showTempMessage('221.4', 'V', 'TEGANGAN LISTRIK PLN');
      showToast('⚡ Kode 41: Tegangan listrik 221.4 Volt (Normal).', 'info');
    } else if (code === '44') {
      soundEngine.playKeypadBeep('enter');
      const amp = (totalWatt / 221.4).toFixed(2);
      sceneRef?.meterLcd.showTempMessage(amp, 'A', 'ARUS BEBAN SAAT INI');
      showToast(`⚡ Kode 44: Arus aktif ${amp} Ampere.`, 'info');
    } else if (code === '47') {
      soundEngine.playKeypadBeep('enter');
      sceneRef?.meterLcd.showTempMessage(String(totalWatt), 'W', 'DAYA AKTIF REAL-TIME');
      showToast(`⚡ Kode 47: Total beban nyala ${totalWatt} Watt.`, 'info');
    } else if (code === '00') {
      soundEngine.playKeypadBeep('enter');
      sceneRef?.meterLcd.showTempMessage('888888', 'kWh', 'TES LAYAR LCD OK');
      showToast('✅ Kode 00: Tes segmen LCD meteran berhasil.', 'ok');
    } else if (code.length === 20) {
      soundEngine.playKeypadBeep('enter');
      const tier = POWER_TIERS.find((t) => t.va === state.va) || POWER_TIERS[2];
      const added = Number((90000 / tier.tarifPerKwh).toFixed(2));
      state.kwhBalance = Number((state.kwhBalance + added).toFixed(2));
      sceneRef?.meterLcd.showTempMessage('BENAR', 'OK', `+${added} kWh TOKEN MASUK!`, 3200);
      persistAndSync();
      showToast(`🎉 Token 20 digit BENAR! Saldo bertambah +${added} kWh.`, 'ok');
    } else {
      soundEngine.playKeypadBeep('error');
      sceneRef?.meterLcd.showTempMessage('GAGAL', 'ERR', 'COBA: 41, 44, 47, 00 / 20 DIGIT');
      showToast('Kode belum dikenali. Coba ketik 41, 44, 47, 00 lalu Enter (hijau).', 'warn');
    }
    return;
  }

  // Digit 0-9
  const digit = keyName.replace('KEY_', '');
  if (/^\d$/.test(digit) && keypadBuffer.length < 20) {
    soundEngine.playKeypadBeep('digit');
    keypadBuffer += digit;
    sceneRef?.meterLcd.showInput(keypadBuffer);
  }
}

function handleCalculateClick() {
  state.calcCount += 1;
  document.getElementById('btn-calc-verdict')?.classList.remove('animate-cta-pulse');
  savePersistedState(state);
  verdictOpen = true;
  renderVerdictModal();
}

// ============================================================================
// RENDER UI SHELL & MODALS
// ============================================================================
function buildAppShell() {
  const shellClass = isStudioMode ? 'studio-shell bg-slate-950' : 'relative w-full h-full';

  appRoot.innerHTML = `
    <div class="${shellClass}">
      <!-- 3D WebGL Canvas Container -->
      <div id="canvas-wrap" class="absolute inset-0 w-full h-full"></div>

      <!-- 3D Projected Pins Layer -->
      <div id="pins-layer" class="absolute inset-0 pointer-events-none overflow-hidden z-10"></div>

      <!-- Floating Pill Feedback Layer -->
      <div id="pill-layer" class="absolute inset-0 pointer-events-none z-30"></div>

      <!-- Toast -->
      <div id="toast-box" style="opacity:0"></div>

      <!-- Loading Overlay -->
      <div id="loading-overlay" class="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/95 backdrop-blur-md px-6">
        <div class="text-3xl mb-3">🏠⚡</div>
        <div class="text-base font-bold text-slate-100 mb-1">Memuat Rumah & Meteran 3D...</div>
        <div class="text-xs text-slate-400 mb-4">Baked Lighting Cycles • Super Ringan Mobile</div>
        <div class="w-56 h-2.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
          <div id="load-bar" class="h-full bg-gradient-to-r from-amber-400 to-cyan-400 transition-all duration-200" style="width:8%"></div>
        </div>
        <div id="load-pct" class="mt-2 font-mono text-xs text-amber-300">8%</div>
      </div>

      <!-- WebGL Context Lost Fallback -->
      <div id="context-lost" class="hidden absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/95 px-6 text-center">
        <div class="text-4xl mb-3">⚠️</div>
        <div class="text-base font-bold mb-2">Grafis 3D HP lagi istirahat sebentar</div>
        <p class="text-xs text-slate-400 mb-4 max-w-xs">Biasanya terjadi saat pindah aplikasi. Klik tombol di bawah buat nyalain ulang — data hitunganmu tetap aman!</p>
        <button id="btn-reload-webgl" class="px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-sm">Muat Ulang Tampilan 3D</button>
      </div>

      ${isStudioMode ? buildStudioOverlayHtml() : buildMainHudHtml()}

      <!-- Verdict Modal -->
      <div id="verdict-modal" class="hidden fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4"></div>

      <!-- Quiz Gate Modal -->
      <div id="quiz-modal" class="hidden fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"></div>
    </div>
  `;

  if (!isStudioMode) {
    bindHudEvents();
    updateHudDom();
    updateDrawerDom();
  } else {
    bindStudioEvents();
  }

  document.getElementById('btn-reload-webgl')?.addEventListener('click', () => window.location.reload());
}

function buildMainHudHtml(): string {
  const camButtons: { key: CameraPresetKey; label: string }[] = [
    { key: 'full', label: '🏠 Full Rumah' },
    { key: 'ruang_utama', label: '🛋️ R. Utama' },
    { key: 'kamar_1', label: '🛏️ Kamar 1' },
    { key: 'kamar_2', label: '💻 Kamar 2' },
    { key: 'dapur', label: '🍳 Dapur' },
    { key: 'km_cuci', label: '🚿 KM/Cuci' },
    { key: 'meteran', label: '⚡ Meteran & MCB' },
  ];

  return `
    <!-- TOP HUD BAR -->
    <div class="absolute top-0 inset-x-0 z-20 p-2.5 sm:p-3 pointer-events-none flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2 pointer-events-auto">
        <!-- Live Watt & Daya Pill -->
        <div class="flex items-center gap-2 bg-slate-900/88 border border-slate-700/80 backdrop-blur-md rounded-2xl px-3 py-1.5 shadow-xl">
          <div>
            <div class="flex items-center gap-1.5">
              <span id="hud-watt" class="font-mono text-sm sm:text-base font-extrabold text-amber-300">675 W</span>
              <span class="text-[11px] text-slate-400">/</span>
              <select id="select-va" class="bg-slate-800 text-slate-100 text-xs font-bold rounded-lg px-1.5 py-0.5 border border-slate-600 focus:outline-none">
                ${POWER_TIERS.map(
                  (t) => `<option value="${t.va}" ${t.va === state.va ? 'selected' : ''}>${t.label}</option>`
                ).join('')}
              </select>
            </div>
            <div class="w-36 sm:w-44 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1">
              <div id="hud-load-bar" class="h-full bg-emerald-400 transition-all duration-300" style="width:52%"></div>
            </div>
            <button id="hud-token-teaser" class="mt-1 text-left text-[10px] font-extrabold text-yellow-300 hover:text-yellow-200 flex items-center gap-1">
              🔥 Token 100rb: <span class="underline">??? Hari</span>
            </button>
          </div>
          <span id="hud-status-badge" class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">AMAN</span>
        </div>

        <!-- Quick Utility Buttons -->
        <div class="flex items-center gap-1.5">
          <button id="btn-ac-type" title="Pilih Tipe AC" class="px-2.5 py-1.5 rounded-xl bg-slate-900/88 border border-slate-700/80 backdrop-blur-md text-[11px] font-bold text-cyan-200 hover:border-cyan-400 transition">
            ❄️ AC: <span id="ac-type-label">${state.acType === 'inverter' ? 'Inverter' : 'Non-Inv'}</span>
          </button>
          <button id="btn-toggle-pins" title="Tampilkan/Sembunyikan Pin 3D" class="px-2.5 py-1.5 rounded-xl bg-slate-900/88 border border-slate-700/80 backdrop-blur-md text-[11px] font-bold text-slate-200 hover:border-amber-400 transition">
            🏷️ Pin
          </button>
          <button id="btn-alarm" title="Tes Alarm Pulsa" class="px-2.5 py-1.5 rounded-xl bg-slate-900/88 border border-slate-700/80 backdrop-blur-md text-[11px] font-bold text-amber-200 hover:border-amber-400 transition">
            🔔
          </button>
          <button id="btn-mute" title="Suara ON/OFF" class="px-2.5 py-1.5 rounded-xl bg-slate-900/88 border border-slate-700/80 backdrop-blur-md text-[11px] font-bold text-slate-200">
            ${state.muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      <!-- Camera Fly-To Bar -->
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pointer-events-auto pb-0.5">
        ${camButtons
          .map(
            (b) => `
          <button data-cam="${b.key}" class="cam-btn shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border backdrop-blur-md transition ${
              b.key === activeCam
                ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-lg'
                : 'bg-slate-900/80 text-slate-200 border-slate-700/80 hover:border-slate-500'
            }">${b.label}</button>`
          )
          .join('')}
      </div>
    </div>

    <!-- BOTTOM ACTION DOCK + EXPANDABLE DRAWER -->
    <div class="absolute bottom-0 inset-x-0 z-20 flex flex-col items-center pointer-events-none">
      <!-- Expandable Panel 18 Alat & 4 Preset -->
      <div id="control-drawer" class="hidden pointer-events-auto w-full max-w-2xl mx-auto bg-slate-950/94 border-t border-x border-slate-700/80 rounded-t-3xl backdrop-blur-xl shadow-2xl max-h-[56dvh] flex flex-col">
        <div class="flex items-center justify-between px-4 pt-3 pb-2 border-b border-slate-800">
          <div class="flex gap-1.5">
            <button id="tab-alat" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-400 text-slate-950">🔌 18 Alat Rumah</button>
            <button id="tab-preset" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 text-slate-300">⚡ 4 Mode Cepat</button>
          </div>
          <div class="flex items-center gap-2">
            <span id="drawer-ac-note" class="text-[10px] text-cyan-300 font-semibold hidden sm:inline">AC: Non-Inverter</span>
            <button id="btn-close-drawer" class="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold">Tutup ✕</button>
          </div>
        </div>
        <div id="drawer-content" class="overflow-y-auto p-3 space-y-2"></div>
        <div class="px-4 py-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
          <span>Tap langsung barang di 3D atau atur di sini</span>
          <button id="btn-reset-test" class="underline hover:text-amber-300">Reset Mode Tes</button>
        </div>
      </div>

      <!-- Primary Sticky Bottom Bar + 3 Preset Cepat (1-Tap Langsung Keluar Hasil) -->
      <div class="pointer-events-auto w-full max-w-2xl mx-auto px-2.5 pt-1.5 pb-2.5 sm:p-3 bg-gradient-to-t from-slate-950 via-slate-950/94 to-transparent">
        <div class="text-center text-[10px] font-bold text-slate-300 mb-1">
          ⚡ Pilih kondisi rumahmu (langsung keluar hasil):
        </div>
        <div id="quick-preset-bar" class="mb-2 flex items-center justify-center gap-1.5">
          ${QUICK_PRESETS.map(
            (qp) => `
            <button data-qpreset="${qp.id}" class="quick-preset-btn flex-1 py-1.5 px-2 rounded-full text-[11px] font-bold border backdrop-blur-md transition truncate ${
              activeQuickPreset === qp.id
                ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-lg'
                : 'bg-slate-900/90 text-slate-200 border-slate-700/90 hover:border-amber-400/70'
            }">${qp.icon} ${qp.label}</button>`
          ).join('')}
        </div>
        <div class="flex items-center gap-2">
          <button id="btn-open-drawer" class="shrink-0 px-3 py-3 rounded-2xl bg-slate-900/95 border border-slate-700 text-slate-100 text-xs sm:text-sm font-bold shadow-xl hover:border-slate-500 transition">
            🎛️ Atur Alat
          </button>
          <button id="btn-calc-verdict" class="flex-1 py-3 px-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-slate-950 font-extrabold text-xs sm:text-sm shadow-xl active:scale-[0.98] transition ${
            isVonisUnlocked() ? '' : 'animate-cta-pulse'
          }">
            ⚡ Hitung / Lihat Vonis
          </button>
        </div>
      </div>
    </div>
  `;
}

function buildStudioOverlayHtml(): string {
  return `
    <!-- Safe zone HUD untuk rekam 9:16 WASPADA.IN -->
    <div id="studio-hud" class="absolute top-[14%] inset-x-4 z-30 flex items-center justify-between pointer-events-none">
      <div id="studio-watt-box" class="bg-slate-950/88 border-2 border-amber-400/75 backdrop-blur-md px-4 py-2 rounded-2xl shadow-2xl transition-colors">
        <div class="text-[11px] font-extrabold tracking-wider text-slate-300 uppercase">BEBAN LISTRIK AKTIF</div>
        <div class="flex items-baseline gap-1.5">
          <span id="studio-watt" class="font-mono text-2xl font-extrabold text-amber-300">675 W</span>
          <span class="text-sm font-bold text-slate-300">/ ${state.va} VA</span>
        </div>
        <div class="w-44 h-2 bg-slate-800 rounded-full overflow-hidden mt-1.5">
          <div id="studio-load-bar" class="h-full bg-emerald-400 transition-all duration-300" style="width:52%"></div>
        </div>
      </div>
      ${
        isAutoRecord
          ? `<div class="flex flex-col items-end gap-1.5">
              <div class="px-3 py-1 rounded-full bg-slate-950/85 border border-amber-400/70 text-xs font-extrabold tracking-wider text-amber-300">WASPADA.IN</div>
              <div class="px-2.5 py-0.5 rounded-full bg-slate-950/75 border border-slate-600/80 text-[10px] font-bold text-slate-300">ILUSTRASI</div>
            </div>`
          : `<div class="text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-950/70 text-slate-300 border border-slate-700">
              STUDIO 9:16 • Tekan H
            </div>`
      }
    </div>

    ${
      isAutoRecord
        ? ''
        : `<div id="studio-controls" class="absolute bottom-[22%] inset-x-3 z-30 grid grid-cols-2 gap-2">
            <button id="st-jeglek" class="py-2.5 px-3 rounded-xl bg-red-600/85 text-white font-bold text-xs backdrop-blur-md border border-red-400/50">🎬 Adegan Auto-Jeglek</button>
            <button id="st-kulkas-ac" class="py-2.5 px-3 rounded-xl bg-cyan-600/85 text-white font-bold text-xs backdrop-blur-md border border-cyan-400/50">❄️ Demo Klik Kulkas & AC</button>
            <button id="st-orbit" class="py-2.5 px-3 rounded-xl bg-slate-900/80 text-slate-100 font-bold text-xs backdrop-blur-md border border-slate-600">🔄 Tur Rumah 360°</button>
            <button id="st-alarm" class="py-2.5 px-3 rounded-xl bg-amber-600/85 text-white font-bold text-xs backdrop-blur-md border border-amber-400/50">🔔 Alarm Tit-Tit</button>
          </div>`
    }
  `;
}

function updateCamButtons() {
  document.querySelectorAll<HTMLButtonElement>('.cam-btn').forEach((btn) => {
    const isAct = btn.dataset.cam === activeCam;
    btn.className = `cam-btn shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border backdrop-blur-md transition ${
      isAct
        ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-lg'
        : 'bg-slate-900/80 text-slate-200 border-slate-700/80 hover:border-slate-500'
    }`;
  });
}

function updateHudDom() {
  const totalWatt = getTotalActiveWatt();
  const ratio = Math.min(100, Math.round((totalWatt / state.va) * 100));

  const wattEl = document.getElementById('hud-watt');
  if (wattEl) wattEl.textContent = `${totalWatt.toLocaleString('id-ID')} W`;

  const teaserEl = document.getElementById('hud-token-teaser');
  if (teaserEl) {
    if (isVonisUnlocked()) {
      const v = calculateVerdict(state.va, state.acType, state.appliances);
      const dStr = v.token100kDays >= 999 ? '∞' : v.token100kDays.toFixed(1).replace('.', ',');
      teaserEl.innerHTML = `⚡ Token 100rb: <span class="text-emerald-300">${dStr} Hari</span>`;
    } else {
      teaserEl.innerHTML = `🔥 Token 100rb: <span class="underline">??? Hari</span>`;
    }
  }

  const stWatt = document.getElementById('studio-watt');
  if (stWatt) {
    stWatt.textContent = `${totalWatt.toLocaleString('id-ID')} W`;
    stWatt.className = `font-mono text-2xl font-extrabold ${
      totalWatt > state.va ? 'text-red-400' : ratio >= 80 ? 'text-amber-300' : 'text-emerald-300'
    }`;
  }
  const stBar = document.getElementById('studio-load-bar');
  if (stBar) {
    stBar.style.width = `${ratio}%`;
    stBar.className = `h-full transition-all duration-300 ${
      totalWatt > state.va ? 'bg-red-500' : ratio >= 80 ? 'bg-amber-400' : 'bg-emerald-400'
    }`;
  }
  const stBox = document.getElementById('studio-watt-box');
  if (stBox) {
    stBox.className = `backdrop-blur-md px-4 py-2 rounded-2xl shadow-2xl transition-colors border-2 ${
      totalWatt > state.va
        ? 'bg-red-950/90 border-red-400'
        : 'bg-slate-950/88 border-amber-400/75'
    }`;
  }

  const barEl = document.getElementById('hud-load-bar');
  if (barEl) {
    barEl.style.width = `${ratio}%`;
    barEl.className = `h-full transition-all duration-300 ${
      state.mcbTripped || totalWatt > state.va
        ? 'bg-red-500'
        : ratio >= 80
        ? 'bg-amber-400'
        : 'bg-emerald-400'
    }`;
  }

  const badgeEl = document.getElementById('hud-status-badge');
  if (badgeEl) {
    if (state.mcbTripped) {
      badgeEl.textContent = 'JEGLEK!';
      badgeEl.className =
        'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-red-500/25 text-red-300 border border-red-400/60';
    } else if (totalWatt > state.va) {
      badgeEl.textContent = 'OVERLOAD';
      badgeEl.className =
        'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-red-500/25 text-red-300 border border-red-400/60';
    } else if (ratio >= 80) {
      badgeEl.textContent = 'MEPET';
      badgeEl.className =
        'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/25 text-amber-300 border border-amber-400/60';
    } else {
      badgeEl.textContent = 'AMAN';
      badgeEl.className =
        'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40';
    }
  }

  const selVa = document.getElementById('select-va') as HTMLSelectElement | null;
  if (selVa) selVa.value = String(state.va);

  const acLabel = document.getElementById('ac-type-label');
  if (acLabel) acLabel.textContent = state.acType === 'inverter' ? 'Inverter' : 'Non-Inv';

  const acNote = document.getElementById('drawer-ac-note');
  if (acNote) {
    acNote.textContent =
      state.acType === 'inverter' ? 'AC: Inverter (Hemat ~35%)' : 'AC: Non-Inverter (Default)';
  }

  const pinBtn = document.getElementById('btn-toggle-pins');
  if (pinBtn) {
    pinBtn.className = `px-2.5 py-1.5 rounded-xl border backdrop-blur-md text-[11px] font-bold transition ${
      state.showPins
        ? 'bg-cyan-500/25 border-cyan-400/70 text-cyan-200'
        : 'bg-slate-900/88 border-slate-700/80 text-slate-400'
    }`;
  }

  const pinsLayer = document.getElementById('pins-layer');
  if (pinsLayer && !state.showPins) {
    pinsLayer.innerHTML = '';
  }
}

function updateDrawerDom() {
  const container = document.getElementById('drawer-content');
  if (!container) return;

  const tabAlat = document.getElementById('tab-alat');
  const tabPreset = document.getElementById('tab-preset');
  if (tabAlat && tabPreset) {
    tabAlat.className = `px-3 py-1.5 rounded-xl text-xs font-bold ${
      activeTab === 'alat' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
    }`;
    tabPreset.className = `px-3 py-1.5 rounded-xl text-xs font-bold ${
      activeTab === 'preset' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
    }`;
  }

  if (activeTab === 'preset') {
    container.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        ${PRESETS.map(
          (p) => `
          <button data-preset="${p.id}" class="preset-btn text-left p-3 rounded-2xl bg-slate-900 border border-slate-700/80 hover:border-amber-400 transition">
            <div class="flex items-center justify-between mb-1">
              <span class="font-bold text-sm text-slate-100">${p.icon} ${p.label}</span>
              <span class="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-amber-300">${p.va} VA</span>
            </div>
            <p class="text-[11px] text-slate-400 leading-snug">${p.description}</p>
          </button>
        `
        ).join('')}
      </div>
    `;
    container.querySelectorAll<HTMLButtonElement>('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.preset!;
        state = applyPresetToState(state, pid);
        soundEngine.playSwitchClick(true);
        persistAndSync();
        drawerOpen = false;
        document.getElementById('control-drawer')?.classList.add('hidden');
        if (pid === 'jeglek') {
          checkOverloadAndTriggerJeglek();
        } else {
          activeCam = 'full';
          updateCamButtons();
          sceneRef?.flyTo('full');
          showToast(`✅ Mode "${PRESETS.find((x) => x.id === pid)?.label}" aktif!`, 'ok');
        }
      });
    });
    return;
  }

  // Tab 18 Alat Rumah + pilihan AC Non-Inverter / Inverter di atas
  container.innerHTML = `
    <div class="flex items-center justify-between p-2.5 rounded-2xl bg-slate-900/90 border border-slate-800 mb-1">
      <div>
        <div class="text-xs font-bold text-slate-100">❄️ Tipe AC di Rumah Ini</div>
        <div class="text-[10px] text-slate-400">Default Non-Inverter. Ubah ke Inverter untuk simulasi hemat ~35%.</div>
      </div>
      <div class="flex bg-slate-800 p-0.5 rounded-xl border border-slate-700 shrink-0">
        <button data-actype="non-inverter" class="actype-btn px-2.5 py-1 rounded-lg text-[11px] font-bold ${
          state.acType === 'non-inverter' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
        }">Non-Inv</button>
        <button data-actype="inverter" class="actype-btn px-2.5 py-1 rounded-lg text-[11px] font-bold ${
          state.acType === 'inverter' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300'
        }">Inverter</button>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
      ${APPLIANCES.map((def) => {
        const st = state.appliances[def.id];
        const watt = getEffectiveWatt(def, state.acType, st.customWatt);
        return `
          <div class="p-2.5 rounded-2xl border transition ${
            st.on
              ? 'bg-slate-900 border-cyan-500/50'
              : 'bg-slate-900/50 border-slate-800'
          }">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-bold text-slate-100 truncate">${def.icon} ${def.name}</div>
                <div class="text-[11px] text-slate-400">${def.zoneLabel} • <span class="font-mono text-amber-300">${watt}W</span></div>
              </div>
              <button data-toggle="${def.id}" class="app-toggle-btn shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${
                st.on
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }">${st.on ? 'ON' : 'OFF'}</button>
            </div>
            <div class="mt-2 flex items-center gap-2 text-[11px] text-slate-300">
              <span class="shrink-0 text-slate-400">Nyala:</span>
              <input data-hours="${def.id}" type="range" min="0.5" max="24" step="0.5" value="${st.hours}" class="hours-slider flex-1 accent-amber-400 h-1.5" />
              <span class="font-mono w-10 text-right text-amber-200">${st.hours}j</span>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('.actype-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.acType = btn.dataset.actype === 'inverter' ? 'inverter' : 'non-inverter';
      soundEngine.playSwitchClick(true);
      persistAndSync();
      showToast(
        state.acType === 'inverter'
          ? '❄️ Mode AC Inverter aktif (lebih hemat ~35%).'
          : '❄️ Mode AC Non-Inverter aktif (standar umum).',
        'info'
      );
    });
  });

  container.querySelectorAll<HTMLButtonElement>('.app-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => toggleAppliance(btn.dataset.toggle!));
  });

  container.querySelectorAll<HTMLInputElement>('.hours-slider').forEach((inp) => {
    inp.addEventListener('input', () => {
      const id = inp.dataset.hours!;
      state.appliances[id].hours = parseFloat(inp.value);
      const span = inp.nextElementSibling;
      if (span) span.textContent = `${inp.value}j`;
      savePersistedState(state);
    });
  });
}

function renderVerdictModal() {
  const modal = document.getElementById('verdict-modal');
  if (!modal) return;
  if (!verdictOpen) {
    modal.classList.add('hidden');
    return;
  }

  const unlocked = isVonisUnlocked();
  const v = calculateVerdict(state.va, state.acType, state.appliances);
  const badgeColor =
    v.statusBadge === 'AUTO JEGLEK'
      ? 'bg-red-500 text-white'
      : v.statusBadge === 'MEPET'
      ? 'bg-amber-400 text-slate-950'
      : 'bg-emerald-400 text-slate-950';

  // Prioritaskan slot Smart Plug / Timer (index 1) untuk CTA 1-klik unlock sesuai akun aktif (default vs istri)
  const smartPlugSlot =
    AFFILIATE_CONFIG.RECOMMENDATIONS.find((p) => p.id === 'smart-plug') ||
    AFFILIATE_CONFIG.RECOMMENDATIONS[0];
  const wattMeterSlot =
    AFFILIATE_CONFIG.RECOMMENDATIONS.find((p) => p.id === 'watt-meter') ||
    AFFILIATE_CONFIG.RECOMMENDATIONS[0];

  const top2Solutions = [
    {
      ...smartPlugSlot,
      shortCopy: 'Biar dispenser & magic com otomatis mati pas malem',
    },
    {
      ...wattMeterSlot,
      shortCopy: 'Buat cek alat mana yang diam-diam nyedot watt gede',
    },
  ];

  modal.classList.remove('hidden');
  if (!unlocked) {
    trackFunnelStep('funnel_3_quiz_open');
  } else {
    trackFunnelStep('funnel_4_vonis_open');
  }

  modal.innerHTML = `
    <div class="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-slate-700 shadow-2xl p-4 sm:p-5">
      <!-- Konten Kartu Vonis (blur tebal saat belum unlock) -->
      <div class="space-y-4 transition-all duration-300" style="${
        unlocked ? '' : 'filter: blur(10px); user-select: none; pointer-events: none;'
      }">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-xs font-extrabold uppercase tracking-wider text-amber-400">⚡ Kartu Vonis Listrik</div>
            <div class="text-[11px] text-slate-400 mt-0.5">
              ${v.tier.label} • ${formatRp(v.tier.tarifPerKwh)}/kWh • AC ${
    state.acType === 'inverter' ? 'Inverter' : 'Non-Inverter'
  }
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold ${badgeColor}">${v.statusBadge}</span>
            <button id="close-verdict" class="w-8 h-8 rounded-full bg-slate-800 text-slate-300 font-bold">✕</button>
          </div>
        </div>

        <!-- Hero Token 100rb -->
        <div class="p-4 rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 border border-amber-400/35">
          <div class="text-xs font-semibold text-slate-300">Token Rp 100.000 (bersih Rp 90rb) habis dalam:</div>
          <div class="text-4xl sm:text-5xl font-extrabold text-yellow-300 mt-1">
            ${v.token100kDays >= 999 ? '∞' : v.token100kDays.toFixed(1).replace('.', ',')} <span class="text-xl text-amber-200">Hari</span>
          </div>
          <div class="mt-2 grid grid-cols-3 gap-2 pt-2 border-t border-slate-700/80 text-center">
            <div>
              <div class="text-[10px] text-slate-400">Harian</div>
              <div class="font-mono text-xs font-bold text-slate-100">${v.dailyKwh.toFixed(2)} kWh</div>
            </div>
            <div>
              <div class="text-[10px] text-slate-400">Bulanan</div>
              <div class="font-mono text-xs font-bold text-amber-300">${formatRp(v.monthlyCostRp)}</div>
            </div>
            <div>
              <div class="text-[10px] text-slate-400">Beban Aktif</div>
              <div class="font-mono text-xs font-bold text-cyan-300">${v.totalActiveWatt} W</div>
            </div>
          </div>
        </div>

        <!-- Tersangka Utama Boncos -->
        ${
          v.topCulprit
            ? `
          <div class="p-3.5 rounded-2xl bg-red-950/40 border border-red-500/40">
            <div class="text-[11px] font-extrabold text-red-300 uppercase">🚨 Tersangka Utama Boncos (${v.topCulprit.percent}%)</div>
            <div class="text-base font-extrabold text-white mt-0.5">${v.topCulprit.def.icon} ${v.topCulprit.def.name}</div>
            <div class="text-xs text-slate-300 mt-0.5">${v.topCulprit.watt}W × ${v.topCulprit.hours} jam/hari = ${v.topCulprit.dailyKwh.toFixed(2)} kWh/hari</div>
            <p class="text-xs italic text-amber-200 mt-1.5">"${v.topCulprit.def.roastLine}"</p>
          </div>
        `
            : ''
        }

        <!-- Tombol Simpan PNG (Bersih tanpa blok affiliate) -->
        <button id="btn-save-png" class="w-full py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm shadow-lg transition">
          📸 Simpan Kartu Vonis (PNG) — Siap Share!
        </button>

        <!-- 2 Kartu Solusi Shopee Ringkas (di luar PNG) -->
        <div class="pt-3 border-t border-slate-800 space-y-2">
          <div class="text-xs font-extrabold text-slate-200">💡 Cara Biar Token Nggak Cepet Jebol:</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            ${top2Solutions
              .map(
                (prod) => `
              <a href="${prod.url}" data-shopee-prod="${prod.title}" data-umami-event="shopee_click_native" target="_blank" rel="noopener noreferrer" class="shopee-rec-link block p-3 rounded-2xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 transition">
                <span class="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300">${prod.badge}</span>
                <div class="text-xs font-extrabold text-slate-100 mt-1.5">${prod.title}</div>
                <div class="text-[11px] text-slate-300 mt-0.5 leading-snug">${prod.shortCopy}</div>
              </a>
            `
              )
              .join('')}
          </div>
        </div>
      </div>

      <!-- Overlay Blur Unlock 1-Klik — Teaser Rasa Rugi (Loss Aversion) + Delay Close 2.5s -->
      ${
        unlocked
          ? ''
          : (() => {
              const culpritPct = v.topCulprit ? v.topCulprit.percent : 40;
              const headline =
                v.token100kDays < 7
                  ? '⚠️ Token 100rb-mu Nggak Nyampe Seminggu!'
                  : '⚠️ Token 100rb-mu Bocor di Sini!';
              return `
        <div id="blur-unlock-overlay" class="absolute inset-0 z-10 flex items-center justify-center p-4 bg-slate-950/50">
          <div class="relative w-full max-w-sm rounded-3xl bg-slate-900/98 border-2 border-orange-500/70 shadow-2xl p-5 text-center space-y-3.5">
            <button id="close-verdict-locked" class="absolute top-3 right-3 w-7 h-7 rounded-full bg-slate-800/80 text-slate-400 text-xs font-bold opacity-0 pointer-events-none transition-opacity duration-300">✕</button>
            <div class="inline-block px-3 py-1 rounded-full bg-red-600/25 border border-red-400/60 text-[11px] font-extrabold text-red-200">
              🚨 1 barang menyedot ${culpritPct}% saldo tokenmu${v.statusBadge === 'AUTO JEGLEK' ? ' • Bikin Jeglek!' : '!'}
            </div>
            <div class="text-lg font-extrabold text-white leading-snug">${headline}</div>
            <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Buka halaman sponsor 1 detik untuk langsung melihat <strong class="text-amber-300">nama barang boros & sisa harimu</strong> (100% gratis).
            </p>
            <a id="btn-unlock-promo" href="${smartPlugSlot.url}" data-umami-event="shopee_click_native" target="_blank" rel="noopener noreferrer" class="block w-full py-3.5 px-4 rounded-2xl bg-[#EE4D2D] hover:bg-[#ff5d3d] text-white font-extrabold text-sm shadow-xl shadow-orange-600/35 active:scale-[0.98] transition">
              🔓 Buka Hasil Vonis Sekarang
            </a>
          </div>
        </div>
      `;
            })()
      }
    </div>
  `;

  const closeFn = () => {
    verdictOpen = false;
    modal.classList.add('hidden');
  };
  document.getElementById('close-verdict')?.addEventListener('click', closeFn);
  const lockedCloseBtn = document.getElementById('close-verdict-locked');
  if (lockedCloseBtn) {
    lockedCloseBtn.addEventListener('click', closeFn);
    // Tunda munculnya tombol X 2.5 detik agar user sempat baca 1 kalimat (anti refleks tutup!)
    window.setTimeout(() => {
      lockedCloseBtn.classList.remove('opacity-0', 'pointer-events-none');
    }, 2500);
  }

  document.getElementById('btn-unlock-promo')?.addEventListener('click', () => {
    // 1. Fire tracking Umami v2 secara sinkron
    trackShopeeClick(smartPlugSlot.title, 'quiz');

    // 2. Auto-unlock setelah 1500ms ATAU saat user kembali ke tab (visibilitychange)
    let done = false;
    const finishUnlock = () => {
      if (done) return;
      done = true;
      document.removeEventListener('visibilitychange', onVis);
      markVonisUnlocked();
      updateHudDom();
      if (verdictOpen) {
        renderVerdictModal();
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        finishUnlock();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.setTimeout(finishUnlock, 1500);
  });

  document.getElementById('btn-save-png')?.addEventListener('click', () => {
    downloadVerdictPng(v, state.acType);
    showToast('📸 Kartu Vonis PNG berhasil diunduh!', 'ok');
  });
  modal.querySelectorAll<HTMLAnchorElement>('.shopee-rec-link').forEach((link) => {
    link.addEventListener('click', () => {
      trackShopeeClick(link.dataset.shopeeProd || 'unknown', 'verdict');
    });
  });
}

function renderQuizModal() {
  // Digantikan oleh Blur Vonis + 1-Klik Unlock di renderVerdictModal()
  const modal = document.getElementById('quiz-modal');
  if (modal) modal.classList.add('hidden');
}

function renderProjectedPins(pins: PinScreenPos[]) {
  const layer = document.getElementById('pins-layer');
  if (!layer || !state.showPins || isStudioMode) return;

  // Reuse DOM nodes by id for 60fps mobile performance
  for (const p of pins) {
    let el = document.getElementById(`pin-${p.id}`) as HTMLButtonElement | null;
    const def = APPLIANCES.find((a) => a.id === p.id);
    if (!def) continue;
    const isOn = !state.mcbTripped && Boolean(state.appliances[p.id]?.on);

    if (!el) {
      el = document.createElement('button');
      el.id = `pin-${p.id}`;
      el.className =
        'pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-full text-[10px] font-bold border shadow-md backdrop-blur-sm transition-colors flex items-center gap-1';
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleAppliance(p.id, ev.clientX, ev.clientY);
      });
      layer.appendChild(el);
    }

    el.style.display = p.visible ? 'flex' : 'none';
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${isOn ? 'bg-cyan-300' : 'bg-slate-500'}"></span><span>${def.icon}</span>`;
    el.className = `pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-full text-[10px] font-bold border shadow-md backdrop-blur-sm flex items-center gap-1 ${
      isOn
        ? 'bg-slate-900/90 border-cyan-400/80 text-cyan-100'
        : 'bg-slate-900/65 border-slate-600/60 text-slate-400'
    }`;
  }
}

function bindHudEvents() {
  document.getElementById('select-va')?.addEventListener('change', (e) => {
    const val = Number((e.target as HTMLSelectElement).value);
    state.va = val;
    soundEngine.playSwitchClick(true);
    persistAndSync();
    if (!state.mcbTripped) checkOverloadAndTriggerJeglek();
  });

  document.getElementById('btn-ac-type')?.addEventListener('click', () => {
    state.acType = state.acType === 'non-inverter' ? 'inverter' : 'non-inverter';
    soundEngine.playAcBeep(true);
    persistAndSync();
    showToast(
      state.acType === 'inverter'
        ? '❄️ Tipe AC diubah ke Inverter (lebih hemat ~35%).'
        : '❄️ Tipe AC diubah ke Non-Inverter (standar umum).',
      'info'
    );
  });

  document.getElementById('btn-toggle-pins')?.addEventListener('click', () => {
    state.showPins = !state.showPins;
    persistAndSync();
  });

  document.getElementById('btn-alarm')?.addEventListener('click', () => {
    if (state.mcbTripped) {
      showToast('Nyalain MCB dulu buat tes alarm pulsa.', 'warn');
      return;
    }
    state.alarmActive = !state.alarmActive;
    if (state.alarmActive) {
      soundEngine.startPulseAlarm();
      activeCam = 'meteran';
      updateCamButtons();
      sceneRef?.flyTo('meteran', 0.85);
      showToast('🔔 Alarm pulsa aktif (12.40 kWh)! Klik tombol keypad 3D mana pun buat matiin.', 'warn');
    } else {
      soundEngine.stopPulseAlarm();
      showToast('🔕 Alarm pulsa dimatikan.', 'ok');
    }
    persistAndSync();
  });

  document.getElementById('btn-mute')?.addEventListener('click', (e) => {
    state.muted = !state.muted;
    soundEngine.setMuted(state.muted);
    (e.currentTarget as HTMLButtonElement).textContent = state.muted ? '🔇' : '🔊';
    savePersistedState(state);
  });

  document.querySelectorAll<HTMLButtonElement>('.cam-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCam = btn.dataset.cam as CameraPresetKey;
      updateCamButtons();
      sceneRef?.flyTo(activeCam, 0.85);
    });
  });

  document.getElementById('btn-open-drawer')?.addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    document.getElementById('control-drawer')?.classList.toggle('hidden', !drawerOpen);
  });

  document.getElementById('btn-close-drawer')?.addEventListener('click', () => {
    drawerOpen = false;
    document.getElementById('control-drawer')?.classList.add('hidden');
  });

  document.getElementById('tab-alat')?.addEventListener('click', () => {
    activeTab = 'alat';
    updateDrawerDom();
  });

  document.getElementById('tab-preset')?.addEventListener('click', () => {
    activeTab = 'preset';
    updateDrawerDom();
  });

  document.getElementById('hud-token-teaser')?.addEventListener('click', handleCalculateClick);

  let presetAutoOpenTimer: number | null = null;
  document.querySelectorAll<HTMLButtonElement>('.quick-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qid = btn.dataset.qpreset!;
      const preset = QUICK_PRESETS.find((p) => p.id === qid);
      if (!preset) return;
      activeQuickPreset = qid;

      // Update status nyala/mati 18 alat + VA di scene 3D
      for (const def of APPLIANCES) {
        state.appliances[def.id] = {
          ...state.appliances[def.id],
          on: preset.onIds.includes(def.id),
        };
      }
      state.va = preset.va;
      state.mcbTripped = false;
      soundEngine.playAcBeep(true);
      trackFunnelStep('funnel_2_toggle_alat');
      persistAndSync();

      // Update tampilan pill aktif
      document.querySelectorAll<HTMLButtonElement>('.quick-preset-btn').forEach((b) => {
        const isAct = b.dataset.qpreset === qid;
        b.className = `quick-preset-btn flex-1 py-1.5 px-2 rounded-full text-[11px] font-bold border backdrop-blur-md transition truncate ${
          isAct
            ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-lg'
            : 'bg-slate-900/90 text-slate-200 border-slate-700/90 hover:border-amber-400/70'
        }`;
      });

      // 1-Tap Auto-Vonis: beri 850ms buat lihat rumah 3D menyala & Watt loncat -> OTOMATIS buka Blur Vonis!
      showToast(`${preset.icon} ${preset.label} aktif! Menghitung boros tokenmu...`, 'ok');
      if (presetAutoOpenTimer !== null) window.clearTimeout(presetAutoOpenTimer);
      presetAutoOpenTimer = window.setTimeout(() => {
        presetAutoOpenTimer = null;
        if (!verdictOpen) {
          handleCalculateClick();
        }
      }, 850);
    });
  });

  document.getElementById('btn-calc-verdict')?.addEventListener('click', handleCalculateClick);

  document.getElementById('btn-reset-test')?.addEventListener('click', () => {
    soundEngine.stopPulseAlarm();
    try {
      sessionStorage.removeItem(SESSION_UNLOCK_KEY);
    } catch {
      // ignore
    }
    activeQuickPreset = null;
    state = clearPersistedState();
    keypadBuffer = '';
    persistAndSync();
    showToast('🔄 Mode tes & state lokal berhasil di-reset ke default.', 'info');
  });
}

function bindStudioEvents() {
  const toggleControls = () => {
    studioControlsVisible = !studioControlsVisible;
    document.getElementById('studio-controls')?.classList.toggle('hidden', !studioControlsVisible);
    document.getElementById('studio-hud')?.classList.toggle('hidden', !studioControlsVisible);
  };
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'h') toggleControls();
  });

  document.getElementById('st-jeglek')?.addEventListener('click', () => {
    state = applyPresetToState(state, 'jeglek');
    state.mcbTripped = false;
    persistAndSync();
    sceneRef?.flyTo('full', 0.7);
    window.setTimeout(() => checkOverloadAndTriggerJeglek(), 900);
  });

  document.getElementById('st-kulkas-ac')?.addEventListener('click', () => {
    state.mcbTripped = false;
    persistAndSync();
    sceneRef?.flyTo('dapur', 0.8);
    window.setTimeout(() => toggleAppliance('kulkas'), 950);
    window.setTimeout(() => {
      sceneRef?.flyTo('ruang_utama', 0.85);
      window.setTimeout(() => toggleAppliance('ac_utama'), 950);
    }, 2600);
  });

  document.getElementById('st-orbit')?.addEventListener('click', () => {
    sceneRef?.flyTo('full', 0.7);
    window.setTimeout(() => sceneRef?.setAutoOrbit(true), 750);
  });

  document.getElementById('st-alarm')?.addEventListener('click', () => {
    state.mcbTripped = false;
    state.alarmActive = true;
    soundEngine.startPulseAlarm();
    persistAndSync();
    sceneRef?.flyTo('meteran', 0.85);
  });
}

// ============================================================================
// BOOTSTRAP APP
// ============================================================================
document.title = SITE_TITLE;
initUmamiTracker();
buildAppShell();

const canvasWrap = document.getElementById('canvas-wrap')!;
sceneRef = new HouseScene(canvasWrap, {
  onLoadProgress: (pct) => {
    const bar = document.getElementById('load-bar');
    const txt = document.getElementById('load-pct');
    if (bar) bar.style.width = `${pct}%`;
    if (txt) txt.textContent = `${pct}%`;
  },
  onReady: (boundCount, totalTriangles) => {
    document.getElementById('loading-overlay')?.classList.add('hidden');
    trackFunnelStep('funnel_1_3d_ready');
    persistAndSync();
    if (state.quizModalOpen && !isStudioMode) {
      renderQuizModal();
    }
    if (isRenderFramesMode && sceneRef) {
      document.getElementById('studio-hud')?.classList.add('hidden');
      mountViralDirector(sceneRef, (st, watt) => {
        state = st;
        sceneRef?.syncState(st, watt);
      });
    }
    window.__SIM_DEBUG__ = {
      boundCount,
      totalTriangles,
      ready: true,
      getState: () => state,
    };

    window.__STUDIO_API__ = {
      setupMatchCutMcbOff: () => {
        state = clearPersistedState();
        state.mcbTripped = true;
        state.showPins = false;
        persistAndSync();
        sceneRef?.snapToPreset('meteran');
      },
      tapMcb: () => {
        const pos = sceneRef?.getMeshScreenPosition('MCB_LEVER');
        if (pos) showTapRipple(pos.x, pos.y);
        state.mcbTripped = false;
        soundEngine.playMcbSnap(false);
        persistAndSync();
      },
      flyTo: (preset, duration = 0.85) => {
        sceneRef?.flyTo(preset, duration);
      },
      tapAppliance: (id) => {
        const def = APPLIANCES.find((a) => a.id === id);
        if (!def) return;
        const pos = sceneRef?.getMeshScreenPosition(def.meshName);
        if (pos) showTapRipple(pos.x, pos.y);
        if (!state.appliances[id].on) {
          toggleAppliance(id, pos?.x, pos?.y);
        } else {
          // Untuk kulkas yang sudah ON default, picu animasi buka pintu & embun dingin!
          sceneRef?.triggerBounce(id);
          const watt = getEffectiveWatt(def, state.acType, state.appliances[id].customWatt);
          showFloatingPill(
            `${def.icon} ${def.name} • ON • ${watt}W`,
            pos?.x ?? window.innerWidth / 2,
            pos?.y ?? window.innerHeight * 0.42,
            true
          );
        }
      },
      openVerdict: () => {
        showTapRipple(window.innerWidth / 2, window.innerHeight * 0.55);
        verdictOpen = true;
        renderVerdictModal();
      },
      closeVerdict: () => {
        verdictOpen = false;
        document.getElementById('verdict-modal')?.classList.add('hidden');
      },
      triggerAlarm: () => {
        state.mcbTripped = false;
        state.alarmActive = true;
        persistAndSync();
      },
      setAutoOrbit: (on) => {
        sceneRef?.setAutoOrbit(on);
      },
    };
  },
  onApplianceClick: (id, x, y) => toggleAppliance(id, x, y),
  onMeterFocus: () => {
    activeCam = 'meteran';
    updateCamButtons();
    showToast('⚡ Panel Meteran PLN: Klik angka (41/44/47/00 + Enter hijau) atau tuas MCB biru!', 'info');
  },
  onMcbClick: handleMcbClick,
  onKeypadPress: handleKeypadPress,
  onPinsUpdate: renderProjectedPins,
  onContextLost: () => {
    document.getElementById('context-lost')?.classList.remove('hidden');
  },
});
