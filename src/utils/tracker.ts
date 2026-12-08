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
const pendingQueue: Array<{ name: string; data?: Record<string, string | number | boolean> }> = [];

function sendUmamiEvent(name: string, data?: Record<string, string | number | boolean>): void {
  if (window.umami && typeof window.umami.track === 'function') {
    window.umami.track(name, data);
  } else {
    pendingQueue.push({ name, data });
  }
}

function flushPendingEvents(): void {
  if (!window.umami || typeof window.umami.track !== 'function') return;
  while (pendingQueue.length > 0) {
    const ev = pendingQueue.shift()!;
    window.umami.track(ev.name, ev.data);
  }
}

/**
 * Injeksi script Umami v2 secara aman memakai VITE_UMAMI_WEBSITE_ID.
 * Otomatis mengirim ulang event yang sempat masuk antrean sebelum script Umami selesai load.
 */
export function initUmamiTracker(): void {
  const websiteId = (import.meta.env.VITE_UMAMI_WEBSITE_ID || '').trim();
  if (!websiteId) return;
  if (document.querySelector('script[data-website-id]')) return;

  const s = document.createElement('script');
  s.defer = true;
  s.src = 'https://cloud.umami.is/script.js';
  s.setAttribute('data-website-id', websiteId);
  s.addEventListener('load', () => {
    flushPendingEvents();
  });
  document.head.appendChild(s);
}

/**
 * Tracker 1 orang = 1 klik unik (key localStorage `sim_uniq_shopee`) via Umami v2 `window.umami?.track(...)`.
 * Tetap kirim `shopee_total_click` di setiap klik.
 */
export function trackShopeeClick(productName: string, source: 'verdict' | 'quiz'): void {
  const profile = ACTIVE_PROFILE;

  try {
    const alreadyCounted = localStorage.getItem(UNIQUE_STORAGE_KEY);
    if (!alreadyCounted) {
      localStorage.setItem(UNIQUE_STORAGE_KEY, '1');
      sendUmamiEvent(`unique_click_${profile}`);
      sendUmamiEvent('shopee_unique_person', { profile, source, productName });
    }
  } catch {
    // Fallback jika localStorage diblokir in-app webview tertentu
  }

  sendUmamiEvent('shopee_total_click', { profile, source, productName });
}

/**
 * 4 Funnel Event Umami (maksimal 1x per sesi per event) agar durasi kunjungan akurat
 * & kelihatan titik bocor funnel.
 */
export function trackFunnelStep(eventName: FunnelEventName): void {
  if (sentFunnelEvents.has(eventName)) return;
  sentFunnelEvents.add(eventName);
  sendUmamiEvent(eventName, { profile: ACTIVE_PROFILE });
}
