import { ACTIVE_PROFILE } from '../config/affiliate';

const UNIQUE_STORAGE_KEY = 'sim_uniq_shopee';

declare global {
  interface Window {
    umami?: {
      track: (eventName: string, data?: Record<string, string | number | boolean>) => void;
    };
  }
}

/**
 * Injeksi script Umami secara aman memakai VITE_UMAMI_WEBSITE_ID.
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
 * Tracker 1 orang = 1 klik unik (key localStorage `sim_uniq_shopee`)
 * + tetap kirim `shopee_total_click` untuk pembanding.
 */
export function trackShopeeClick(productId: string, source: 'verdict' | 'quiz'): void {
  const profile = ACTIVE_PROFILE;
  const umami = window.umami;

  try {
    const alreadyCounted = localStorage.getItem(UNIQUE_STORAGE_KEY);
    if (!alreadyCounted) {
      localStorage.setItem(UNIQUE_STORAGE_KEY, '1');
      umami?.track(`unique_click_${profile}`, { product: productId, source });
    }
  } catch {
    // Fallback jika localStorage diblokir in-app webview tertentu
  }

  umami?.track('shopee_total_click', { profile, product: productId, source });
}
