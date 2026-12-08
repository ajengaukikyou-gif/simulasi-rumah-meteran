# Simulasi Rumah 2 Kamar & Meteran Token PLN 3D — Panduan Deploy & Monetisasi

Aplikasi web 3D interaktif mobile-first (Vite + TypeScript + Three.js + Tailwind CSS + Blender Cycles Baked Lighting).

## 1. Cara Ganti Link Shopee & Saklar Kuis (5 Detik)
Buka file [`src/config/affiliate.ts`](src/config/affiliate.ts):

- **Matikan / Nyalakan Kuis Klik ke-2:**
  ```ts
  ENABLE_QUIZ_GATE: true, // Ubah ke false jika ingin 100% tanpa kuis (organik murni)
  ```
- **Ganti 3 Link Produk Organik (di bawah Kartu Vonis):**
  Edit nilai `url` pada array `RECOMMENDATIONS` (Watt Meter Digital, Smart Plug Wi-Fi Timer, Stop Kontak Kuningan SNI) dengan link affiliate Shopee Anda.
- **Ganti Link Sponsor di Modal Kuis:**
  Edit nilai `sponsorUrl` di dalam objek `QUIZ`.

---

## 2. Jalankan Lokal & Build Produksi
```bash
npm install
npm run dev      # Mode pengembangan lokal
npm run build    # Build produksi ke folder dist/
npm run preview  # Uji hasil build produksi lokal
```

---

## 3. Deploy Cepat ke Cloudflare Pages (Gratis & Kencang di Indonesia)
1. Push folder proyek `simulasi-rumah-meteran` ke repository GitHub (atau drag & drop folder `dist/` langsung di Cloudflare Pages Dashboard -> **Direct Upload**).
2. Jika lewat GitHub:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Klik **Save and Deploy**. Seluruh file `.glb`, `.webp`, dan decoder lokal `public/draco/` ikut ter-deploy tanpa CDN eksternal.

---

## 4. Deploy Cepat ke Vercel
1. Jalankan `npx vercel --prod` di folder proyek, atau hubungkan repo GitHub di dashboard Vercel.
2. Pengaturan otomatis terdeteksi:
   - **Framework:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`

---

## 5. Mode Studio Rekam Video 9:16 (Reels / TikTok / Threads)
Tambahkan `?studio=1` di akhir URL aplikasi (contoh: `https://domain-kamu.pages.dev/?studio=1`):
- Viewport terkunci rapi ke rasio **9:16 vertikal** dengan safe zone atas 15% & bawah 22%.
- Tersedia tombol cepat **Adegan Auto-Jeglek**, **Demo Klik Kulkas & AC**, **Tur Rumah 360°**, dan **Alarm Tit-Tit**.
- Tekan tombol **`H`** pada keyboard untuk menyembunyikan/menampilkan tombol kontrol saat merekam layar.
