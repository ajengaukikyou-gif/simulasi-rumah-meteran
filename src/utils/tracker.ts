import { ACTIVE_PROFILE } from '../config/affiliate';

const UNIQUE_STORAGE_KEY = 'sim_uniq_shopee';

declare global {
  interface Window {
    umami?: {
      track: (eventName: string, data?: Record<string, string | number | boolean>) => void;
    };
  }
}

export type FunnelEventName =
  | 'funnel_1_3d_ready'
  | 'funnel_2_toggle_alat'
  | 'funnel_3_quiz_open'
  | 'funnel_4_vonis_open';

const sentFunnelEvents = new Set<FunnelEventName>();

/**
 * Injeksi script Umami v2 secara aman memakai VITE_UMAMI_WEBSITE_ID.
 * Aman jika env kosong (tidak memuat script / tidak error).
 */
export function initUmamiTracker(): void {
  const websiteId = (import.meta.env.VITE_UMAMI_WEBSITE_ID || '').trim();
  if (!websiteId) return;
  if (document.querySelector('script[data-website-id]')) return;

  const s = document.createElement('script');
  s.defer = true;
  s.src = 'https://cloud.umami.is/script.js';
  s.setAttribute('data-website-id', websiteId);
  document.head.appendChild(s);
}

/**
 * Tracker 1 orang = 1 klik unik (key localStorage `sim_uniq_shopee`) via Umami v2 `window.umami?.track(...)`.
 * Tetap kirim `shopee_total_click` di setiap klik.
 */
export function trackShopeeClick(productName: string, source: 'verdict' | 'quiz'): void {
  const profile = ACTIVE_PROFILE;
  const umami = window.umami;

  try {
    const alreadyCounted = localStorage.getItem(UNIQUE_STORAGE_KEY);
    if (!alreadyCounted) {
      localStorage.setItem(UNIQUE_STORAGE_KEY, '1');
      umami?.track(`unique_click_${profile}`);
      umami?.track('shopee_unique_person', { profile, source, productName });
    }
  } catch {
    // Fallback jika localStorage diblokir in-app webview tertentu
  }

  umami?.track('shopee_total_click', { profile, source, productName });
}

/**
 * 4 Funnel Event Umami (maksimal 1x per sesi per event) agar durasi kunjungan akurat
 * & kelihatan titik bocor funnel.
 */
export function trackFunnelStep(eventName: FunnelEventName): void {
  if (sentFunnelEvents.has(eventName)) return;
  sentFunnelEvents.add(eventName);
  window.umami?.track(eventName, { profile: ACTIVE_PROFILE });
}
