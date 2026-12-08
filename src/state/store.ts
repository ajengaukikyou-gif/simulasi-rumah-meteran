import { APPLIANCES, AcType, PRESETS } from '../data/appliances';

const STORAGE_KEY = 'simulasi_rumah_meteran_v21';

export interface ApplianceItemState {
  on: boolean;
  hours: number;
  customWatt?: number;
}

export interface AppState {
  va: number;
  acType: AcType;
  mcbTripped: boolean;
  kwhBalance: number;
  alarmActive: boolean;
  showPins: boolean;
  muted: boolean;
  calcCount: number;
  quizUnlocked: boolean;
  quizModalOpen: boolean;
  appliances: Record<string, ApplianceItemState>;
}

export function createDefaultState(): AppState {
  const appliances: Record<string, ApplianceItemState> = {};
  for (const def of APPLIANCES) {
    appliances[def.id] = {
      on: def.defaultOn,
      hours: def.defaultHours,
    };
  }
  return {
    va: 1300,
    acType: 'non-inverter', // Sesuai permintaan user: diset Non-Inverter by default
    mcbTripped: false,
    kwhBalance: 48.6,
    alarmActive: false,
    showPins: true,
    muted: false,
    calcCount: 0,
    quizUnlocked: false,
    quizModalOpen: false,
    appliances,
  };
}

export function loadPersistedState(): AppState {
  const def = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const mergedAppliances: Record<string, ApplianceItemState> = { ...def.appliances };
    if (parsed.appliances && typeof parsed.appliances === 'object') {
      for (const a of APPLIANCES) {
        const saved = parsed.appliances[a.id];
        if (saved && typeof saved.on === 'boolean') {
          mergedAppliances[a.id] = {
            on: saved.on,
            hours: typeof saved.hours === 'number' && saved.hours > 0 ? saved.hours : a.defaultHours,
            customWatt: typeof saved.customWatt === 'number' ? saved.customWatt : undefined,
          };
        }
      }
    }
    return {
      va: typeof parsed.va === 'number' ? parsed.va : def.va,
      acType: parsed.acType === 'inverter' ? 'inverter' : 'non-inverter',
      mcbTripped: Boolean(parsed.mcbTripped),
      kwhBalance: typeof parsed.kwhBalance === 'number' ? parsed.kwhBalance : def.kwhBalance,
      alarmActive: Boolean(parsed.alarmActive),
      showPins: typeof parsed.showPins === 'boolean' ? parsed.showPins : true,
      muted: Boolean(parsed.muted),
      calcCount: typeof parsed.calcCount === 'number' ? parsed.calcCount : 0,
      quizUnlocked: Boolean(parsed.quizUnlocked),
      quizModalOpen: Boolean(parsed.quizModalOpen),
      appliances: mergedAppliances,
    };
  } catch {
    return def;
  }
}

export function savePersistedState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted in-app webviews
  }
}

export function applyPresetToState(state: AppState, presetId: string): AppState {
  const preset = PRESETS.find((p) => p.id === presetId);
  if (!preset) return state;
  const nextAppliances: Record<string, ApplianceItemState> = {};
  for (const def of APPLIANCES) {
    nextAppliances[def.id] = {
      ...state.appliances[def.id],
      on: preset.onIds.includes(def.id),
    };
  }
  return {
    ...state,
    va: preset.va,
    mcbTripped: false,
    appliances: nextAppliances,
  };
}

export function clearPersistedState(): AppState {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  return createDefaultState();
}
