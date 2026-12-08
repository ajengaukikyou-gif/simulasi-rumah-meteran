export type RoomZone = 'ruang_utama' | 'kamar_1' | 'kamar_2' | 'dapur' | 'km_cuci';
export type AcType = 'non-inverter' | 'inverter';

export interface PowerTier {
  va: number;
  label: string;
  maxWatt: number;
  tarifPerKwh: number;
}

export const POWER_TIERS: PowerTier[] = [
  { va: 450, label: '450 VA', maxWatt: 450, tarifPerKwh: 415 },
  { va: 900, label: '900 VA', maxWatt: 900, tarifPerKwh: 1352 },
  { va: 1300, label: '1300 VA', maxWatt: 1300, tarifPerKwh: 1445 },
  { va: 2200, label: '2200 VA', maxWatt: 2200, tarifPerKwh: 1445 },
  { va: 3500, label: '3500 VA', maxWatt: 3500, tarifPerKwh: 1699 },
];

export interface ApplianceDef {
  id: string;
  meshName: string;
  name: string;
  shortName: string;
  icon: string;
  zone: RoomZone;
  zoneLabel: string;
  /** Watt umum standar (Non-Inverter untuk AC) */
  defaultWatt: number;
  /** Khusus AC: watt rata-rata jika mode Inverter dipilih */
  inverterWatt?: number;
  isAc?: boolean;
  /** Jam nyala per hari pada umumnya */
  defaultHours: number;
  defaultOn: boolean;
  /** Komentar sarkas lucu kalau jadi Tersangka Utama Boncos */
  roastLine: string;
  pinOffsetY?: number;
}

export const APPLIANCES: ApplianceDef[] = [
  // RUANG UTAMA
  {
    id: 'ac_utama',
    meshName: 'APP_AC_UTAMA',
    name: 'AC Ruang Utama 1 PK',
    shortName: 'AC R. Utama',
    icon: '❄️',
    zone: 'ruang_utama',
    zoneLabel: 'Ruang Utama',
    defaultWatt: 750,
    inverterWatt: 490,
    isAc: true,
    defaultHours: 6,
    defaultOn: false,
    roastLine: 'Ademnya sih kayak mall, tapi saldo token langsung kering kerontang.',
    pinOffsetY: 0.35,
  },
  {
    id: 'tv',
    meshName: 'APP_TV',
    name: 'TV LED 43"',
    shortName: 'TV LED 43"',
    icon: '📺',
    zone: 'ruang_utama',
    zoneLabel: 'Ruang Utama',
    defaultWatt: 80,
    defaultHours: 4,
    defaultOn: true,
    roastLine: 'TV-nya nyala terus nemenin yang ketiduran di sofa.',
    pinOffsetY: 0.45,
  },
  {
    id: 'kipas',
    meshName: 'APP_KIPAS',
    name: 'Kipas Angin Berdiri',
    shortName: 'Kipas Angin',
    icon: '🌀',
    zone: 'ruang_utama',
    zoneLabel: 'Ruang Utama',
    defaultWatt: 50,
    defaultHours: 8,
    defaultOn: false,
    roastLine: 'Kipas ini sebenarnya irit banget, cuma kalau muter 24 jam ya kerasa juga.',
    pinOffsetY: 1.35,
  },
  {
    id: 'router',
    meshName: 'APP_ROUTER',
    name: 'Wi-Fi Router',
    shortName: 'Wi-Fi Router',
    icon: '📶',
    zone: 'ruang_utama',
    zoneLabel: 'Ruang Utama',
    defaultWatt: 15,
    defaultHours: 24,
    defaultOn: true,
    roastLine: 'Si kecil yang nggak pernah tidur 24 jam demi scroll Reels lancar.',
    pinOffsetY: 0.35,
  },
  {
    id: 'lampu_utama',
    meshName: 'APP_LAMPU_UTAMA',
    name: 'Lampu Utama & Teras',
    shortName: 'Lampu Utama',
    icon: '💡',
    zone: 'ruang_utama',
    zoneLabel: 'Ruang Utama',
    defaultWatt: 40,
    defaultHours: 10,
    defaultOn: true,
    roastLine: 'Lampu teras siang bolong jangan lupa dimatiin ya bos.',
    pinOffsetY: 0.3,
  },

  // KAMAR 1
  {
    id: 'ac_kamar1',
    meshName: 'APP_AC_KAMAR1',
    name: 'AC Kamar 1 (0.5 PK)',
    shortName: 'AC Kamar 1',
    icon: '❄️',
    zone: 'kamar_1',
    zoneLabel: 'Kamar 1',
    defaultWatt: 400,
    inverterWatt: 260,
    isAc: true,
    defaultHours: 8,
    defaultOn: true,
    roastLine: 'Tidur nyenyak ber-AC tiap malam, bangun-bangun meteran bunyi tit-tit-tit.',
    pinOffsetY: 0.35,
  },
  {
    id: 'setrika',
    meshName: 'APP_SETRIKA',
    name: 'Setrika Listrik',
    shortName: 'Setrika',
    icon: '👕',
    zone: 'kamar_1',
    zoneLabel: 'Kamar 1',
    defaultWatt: 350,
    defaultHours: 1,
    defaultOn: false,
    roastLine: 'Baju licin sih licin, tapi jangan nyetrika sambil nyalain AC & Water Heater barengan!',
    pinOffsetY: 0.35,
  },
  {
    id: 'lampu_kamar1',
    meshName: 'APP_LAMPU_KAMAR1',
    name: 'Lampu Kamar 1',
    shortName: 'Lampu Kmr 1',
    icon: '🛋️',
    zone: 'kamar_1',
    zoneLabel: 'Kamar 1',
    defaultWatt: 20,
    defaultHours: 8,
    defaultOn: true,
    roastLine: 'Lampu kamar adem banget, kontribusinya santai kok.',
    pinOffsetY: 0.45,
  },

  // KAMAR 2 / WFH
  {
    id: 'ac_kamar2',
    meshName: 'APP_AC_KAMAR2',
    name: 'AC Kamar 2 (0.5 PK)',
    shortName: 'AC Kamar 2',
    icon: '❄️',
    zone: 'kamar_2',
    zoneLabel: 'Kamar 2 WFH',
    defaultWatt: 400,
    inverterWatt: 260,
    isAc: true,
    defaultHours: 8,
    defaultOn: false,
    roastLine: 'WFH dingin nyaman, tapi saldo kWh ikut kerja lembur.',
    pinOffsetY: 0.35,
  },
  {
    id: 'pc_wfh',
    meshName: 'APP_PC_WFH',
    name: 'PC / Monitor WFH',
    shortName: 'PC WFH',
    icon: '💻',
    zone: 'kamar_2',
    zoneLabel: 'Kamar 2 WFH',
    defaultWatt: 180,
    defaultHours: 8,
    defaultOn: false,
    roastLine: 'Katanya kerja WFH, tapi monitor RGB nyala terus buat mabar malem.',
    pinOffsetY: 0.65,
  },
  {
    id: 'lampu_kamar2',
    meshName: 'APP_LAMPU_KAMAR2',
    name: 'Lampu Kamar 2',
    shortName: 'Lampu Kmr 2',
    icon: '💡',
    zone: 'kamar_2',
    zoneLabel: 'Kamar 2 WFH',
    defaultWatt: 20,
    defaultHours: 8,
    defaultOn: false,
    roastLine: 'Lampu kerja aman sentosa buat token.',
    pinOffsetY: 0.35,
  },

  // DAPUR
  {
    id: 'kulkas',
    meshName: 'APP_KULKAS',
    name: 'Kulkas 2 Pintu',
    shortName: 'Kulkas 2 Pintu',
    icon: '🧊',
    zone: 'dapur',
    zoneLabel: 'Dapur',
    defaultWatt: 120,
    defaultHours: 24,
    defaultOn: true,
    roastLine: 'Nonstop 24 jam ngejaga air dingin & skincare — diam-diam sedotannya paling konsisten!',
    pinOffsetY: 2.02,
  },
  {
    id: 'magic_com',
    meshName: 'APP_MAGIC_COM',
    name: 'Magic Com',
    shortName: 'Magic Com',
    icon: '🍚',
    zone: 'dapur',
    zoneLabel: 'Dapur',
    defaultWatt: 350,
    defaultHours: 2,
    defaultOn: false,
    roastLine: 'Nasi anget sepanjang hari = token ikut anget menguap.',
    pinOffsetY: 0.48,
  },
  {
    id: 'dispenser',
    meshName: 'APP_DISPENSER',
    name: 'Dispenser Galon Bawah',
    shortName: 'Dispenser',
    icon: '🚰',
    zone: 'dapur',
    zoneLabel: 'Dapur',
    defaultWatt: 350,
    defaultHours: 4,
    defaultOn: false,
    roastLine: 'Pemanas dispenser nyala terus cuma buat bikin kopi 1 gelas sehari — classic boncos!',
    pinOffsetY: 1.25,
  },
  {
    id: 'microwave',
    meshName: 'APP_MICROWAVE',
    name: 'Microwave',
    shortName: 'Microwave',
    icon: '🍲',
    zone: 'dapur',
    zoneLabel: 'Dapur',
    defaultWatt: 800,
    defaultHours: 0.5,
    defaultOn: false,
    roastLine: 'Sekali pencet langsung narik 800 Watt, musuh bebuyutan MCB 1300 VA!',
    pinOffsetY: 0.48,
  },

  // KAMAR MANDI & CUCI
  {
    id: 'water_heater',
    meshName: 'APP_WATER_HEATER',
    name: 'Water Heater Listrik',
    shortName: 'Water Heater',
    icon: '🚿',
    zone: 'km_cuci',
    zoneLabel: 'KM / Cuci',
    defaultWatt: 800,
    defaultHours: 1,
    defaultOn: false,
    roastLine: 'Mandi air hangat serasa hotel, tapi lupa matiin saklarnya bikin token nangis.',
    pinOffsetY: 0.42,
  },
  {
    id: 'mesin_cuci',
    meshName: 'APP_MESIN_CUCI',
    name: 'Mesin Cuci Front-Load',
    shortName: 'Mesin Cuci',
    icon: '🧺',
    zone: 'km_cuci',
    zoneLabel: 'KM / Cuci',
    defaultWatt: 350,
    defaultHours: 1,
    defaultOn: false,
    roastLine: 'Muter kenceng tiap weekend, aman asal nggak barengan sama Water Heater & AC.',
    pinOffsetY: 1.05,
  },
  {
    id: 'pompa_air',
    meshName: 'APP_POMPA_AIR',
    name: 'Pompa Air',
    shortName: 'Pompa Air',
    icon: '💧',
    zone: 'km_cuci',
    zoneLabel: 'KM / Cuci',
    defaultWatt: 250,
    defaultHours: 1,
    defaultOn: false,
    roastLine: 'Tarikan awalnya sering bikin rumah 900–1300 VA kaget kalau pas lagi rame nyala.',
    pinOffsetY: 0.72,
  },
];

export interface PresetConfig {
  id: string;
  label: string;
  icon: string;
  va: number;
  onIds: string[];
  description: string;
}

export const PRESETS: PresetConfig[] = [
  {
    id: 'kos',
    label: 'Hemat / Anak Kos',
    icon: '🛏️',
    va: 900,
    onIds: ['kipas', 'kulkas', 'router', 'lampu_utama', 'lampu_kamar1', 'magic_com'],
    description: '900 VA hemat — Kipas, Kulkas, Magic Com, Router & Lampu.',
  },
  {
    id: 'wfh',
    label: 'WFH Santuy',
    icon: '💻',
    va: 1300,
    onIds: ['ac_kamar2', 'pc_wfh', 'kulkas', 'router', 'lampu_kamar2', 'lampu_utama'],
    description: '1300 VA — AC Kamar 2, PC WFH, Kulkas, Router & Lampu.',
  },
  {
    id: 'keluarga',
    label: 'Keluarga 2 Kamar Full',
    icon: '🏡',
    va: 2200,
    onIds: ['ac_utama', 'ac_kamar1', 'kulkas', 'tv', 'mesin_cuci', 'pompa_air', 'router', 'lampu_utama', 'lampu_kamar1'],
    description: '2200 VA — 2 AC nyala, Kulkas, TV, Mesin Cuci, Pompa Air & Lampu.',
  },
  {
    id: 'jeglek',
    label: 'Tes Auto Jeglek',
    icon: '⚡',
    va: 1300,
    onIds: ['ac_utama', 'water_heater', 'pompa_air', 'magic_com', 'kulkas', 'tv', 'lampu_utama'],
    description: '1300 VA Overload (>2.150 W) — langsung memicu adegan MCB JEGLEK!',
  },
];

export function getEffectiveWatt(def: ApplianceDef, acType: AcType, customWatt?: number): number {
  if (typeof customWatt === 'number' && customWatt > 0) {
    if (def.isAc && acType === 'inverter') {
      return Math.round(customWatt * 0.65);
    }
    return customWatt;
  }
  if (def.isAc && acType === 'inverter' && def.inverterWatt) {
    return def.inverterWatt;
  }
  return def.defaultWatt;
}

export interface VerdictResult {
  tier: PowerTier;
  totalActiveWatt: number;
  dailyKwh: number;
  monthlyKwh: number;
  monthlyCostRp: number;
  token100kNetRp: number;
  token100kKwh: number;
  token100kDays: number;
  statusBadge: 'AMAN' | 'MEPET' | 'AUTO JEGLEK';
  topCulprit: {
    def: ApplianceDef;
    dailyKwh: number;
    percent: number;
    watt: number;
    hours: number;
  } | null;
  breakdown: {
    def: ApplianceDef;
    dailyKwh: number;
    percent: number;
    watt: number;
    hours: number;
  }[];
}

export function calculateVerdict(
  va: number,
  acType: AcType,
  states: Record<string, { on: boolean; hours: number; customWatt?: number }>
): VerdictResult {
  const tier = POWER_TIERS.find((t) => t.va === va) || POWER_TIERS[2];
  let totalActiveWatt = 0;
  const items: { def: ApplianceDef; dailyKwh: number; watt: number; hours: number }[] = [];

  for (const def of APPLIANCES) {
    const st = states[def.id];
    if (!st || !st.on) continue;
    const watt = getEffectiveWatt(def, acType, st.customWatt);
    const hours = Math.max(0.25, st.hours);
    totalActiveWatt += watt;
    const dailyKwh = (watt * hours) / 1000;
    items.push({ def, dailyKwh, watt, hours });
  }

  const dailyKwh = items.reduce((acc, it) => acc + it.dailyKwh, 0);
  const monthlyKwh = dailyKwh * 30;
  const monthlyCostRp = Math.round(monthlyKwh * tier.tarifPerKwh);

  // Rumus Token Rp 100.000: bersih setelah PPJ 10% = Rp 90.000
  const token100kNetRp = 90000;
  const token100kKwh = token100kNetRp / tier.tarifPerKwh;
  const token100kDays = dailyKwh > 0.001 ? token100kKwh / dailyKwh : 999;

  const loadRatio = totalActiveWatt / tier.maxWatt;
  const statusBadge: 'AMAN' | 'MEPET' | 'AUTO JEGLEK' =
    totalActiveWatt > tier.maxWatt ? 'AUTO JEGLEK' : loadRatio >= 0.8 ? 'MEPET' : 'AMAN';

  const breakdown = items
    .map((it) => ({
      ...it,
      percent: dailyKwh > 0 ? Math.round((it.dailyKwh / dailyKwh) * 100) : 0,
    }))
    .sort((a, b) => b.dailyKwh - a.dailyKwh);

  return {
    tier,
    totalActiveWatt,
    dailyKwh,
    monthlyKwh,
    monthlyCostRp,
    token100kNetRp,
    token100kKwh,
    token100kDays,
    statusBadge,
    topCulprit: breakdown[0] || null,
    breakdown,
  };
}
