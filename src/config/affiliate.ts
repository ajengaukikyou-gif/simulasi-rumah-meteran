export type AffiliateProfile = 'default' | 'istri';

export interface AffiliateProduct {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  priceHint: string;
  url: string;
}

export interface QuizQuestion {
  prompt: string;
  sponsorLabel: string;
  sponsorUrl: string;
  options: { id: string; label: string }[];
  correctId: string;
}

export const ACTIVE_PROFILE: AffiliateProfile =
  import.meta.env.VITE_AFFILIATE_PROFILE === 'istri' ? 'istri' : 'default';

const PROFILE_TITLES: Record<AffiliateProfile, string> = {
  default: 'Simulasi Rumah & Meteran Token PLN 3D — Cek Boros Listrikmu!',
  istri: 'Cek Boros Token Listrik 3D — Simulasi Rumah 2 Kamar Interaktif',
};

export const SITE_TITLE = PROFILE_TITLES[ACTIVE_PROFILE];

/**
 * 4 Link Shopee Akun Utama (JANGAN DIUBAH!)
 */
const DEFAULT_URLS = {
  wattMeter: 'https://s.shopee.co.id/1CYMhBTYy',
  smartPlug: 'https://s.shopee.co.id/4VexizvBdw',
  stopKontak: 'https://s.shopee.co.id/4fyNvL6Sij',
  mcb: 'https://s.shopee.co.id/9zzuHlNbaV',
};

/**
 * 4 Link Shopee Akun Istri
 */
const ISTRI_URLS = {
  wattMeter: 'https://s.shopee.co.id/LpOtQRtuj',
  smartPlug: 'https://s.shopee.co.id/9fN40eKabR?share_channel_code=1',
  stopKontak: 'https://s.shopee.co.id/3VmQfOlXt1',
  mcb: 'https://s.shopee.co.id/AAJKbhKoiI',
};

const ACTIVE_URLS = ACTIVE_PROFILE === 'istri' ? ISTRI_URLS : DEFAULT_URLS;

const RECOMMENDATIONS: AffiliateProduct[] = [
  {
    id: 'watt-meter',
    badge: '🔎 Detektif Boros',
    title: 'Watt Meter Digital Colokan',
    subtitle: 'Langsung ketahuan barang mana di rumah yang diam-diam nyedot token.',
    priceHint: 'Cek di Shopee',
    url: ACTIVE_URLS.wattMeter,
  },
  {
    id: 'smart-plug',
    badge: '⏰ Timer Otomatis',
    title: 'Smart Plug Wi-Fi Timer 16A',
    subtitle: 'Otomatis matiin Water Heater / Dispenser / AC pas lagi tidur atau lupa.',
    priceHint: 'Cek di Shopee',
    url: ACTIVE_URLS.smartPlug,
  },
  {
    id: 'stop-kontak',
    badge: '🛡️ Anti Leleh',
    title: 'Stop Kontak Terminal Kuningan SNI',
    subtitle: 'Wajib buat colokan Magic Com, Microwave & Setrika biar nggak bau gosong.',
    priceHint: 'Cek di Shopee',
    url: ACTIVE_URLS.stopKontak,
  },
  {
    id: 'mcb',
    badge: '⚡ Pengaman Rumah',
    title: 'MCB Listrik SNI Anti-Jeglek',
    subtitle: 'Ganti MCB yang udah lemah/sensitif biar pengaman listrik rumah tetap presisi.',
    priceHint: 'Cek di Shopee',
    url: ACTIVE_URLS.mcb,
  },
];

export const AFFILIATE_CONFIG = {
  /**
   * Ubah ke `false` kapan saja dalam 5 detik jika ingin 100% organik tanpa kuis klik ke-2.
   */
  ENABLE_QUIZ_GATE: true,

  /**
   * 4 produk affiliate Shopee mengikuti profil aktif (`default` vs `istri`).
   */
  RECOMMENDATIONS,

  /**
   * Modal kuis super simpel di klik #2: "Produk apakah ini?" + 4 pilihan ganda nama produk.
   * URL otomatis mengikuti profil aktif (`default` vs `istri`).
   */
  QUIZ: {
    prompt: 'Intip dulu produk di bawah, lalu jawab biar hitungan kebuka unlimited:',
    sponsorLabel: 'Cek Produk',
    get sponsorUrl() {
      return RECOMMENDATIONS[1].url;
    },
    options: [
      { id: 'a', label: 'A. Watt Meter Digital' },
      { id: 'b', label: 'B. Smart Plug Wi-Fi' },
      { id: 'c', label: 'C. Stop Kontak Kuningan' },
      { id: 'd', label: 'D. MCB Listrik SNI' },
    ],
    correctId: 'b',
  } as QuizQuestion,
};
