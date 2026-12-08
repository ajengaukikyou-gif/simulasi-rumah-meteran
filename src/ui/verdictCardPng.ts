import { AcType, VerdictResult } from '../data/appliances';

function formatRupiah(n: number): string {
  return 'Rp ' + Math.round(n).toLocaleString('id-ID');
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Ekspor Kartu Vonis Listrik bersih (PNG 1080x1350) TANPA blok link affiliate,
 * siap dibagikan ke komentar Threads / Facebook / Instagram Story.
 */
export function downloadVerdictPng(verdict: VerdictResult, acType: AcType) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background elegan dark slate gradient
  const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.5, '#172033');
  bg.addColorStop(1, '#0b1120');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1350);

  // Border frame emas tipis
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 4;
  roundRect(ctx, 36, 36, 1008, 1278, 36);
  ctx.stroke();

  // Header Badge
  ctx.fillStyle = '#fbbf24';
  ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('⚡ KARTU VONIS LISTRIK RUMAH 3D', 84, 118);

  // Status Badge kanan atas
  const statusColor =
    verdict.statusBadge === 'AUTO JEGLEK'
      ? '#ef4444'
      : verdict.statusBadge === 'MEPET'
      ? '#f59e0b'
      : '#10b981';
  ctx.fillStyle = statusColor;
  roundRect(ctx, 740, 74, 256, 62, 31);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 26px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(verdict.statusBadge, 868, 114);
  ctx.textAlign = 'left';

  // Sub-info golongan daya & tipe AC
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Daya ${verdict.tier.label}  •  Tarif ${formatRupiah(verdict.tier.tarifPerKwh)}/kWh  •  AC ${
      acType === 'inverter' ? 'Inverter' : 'Non-Inverter'
    }`,
    84,
    172
  );

  // Hero Box: Token Rp 100.000 habis dalam X,X Hari
  ctx.fillStyle = 'rgba(30, 41, 59, 0.92)';
  roundRect(ctx, 84, 218, 912, 260, 28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TOKEN Rp 100.000 (BERSIH Rp 90rb) HABIS DALAM:', 124, 280);

  const daysText =
    verdict.token100kDays >= 999
      ? '∞ HARI'
      : `${verdict.token100kDays.toFixed(1).replace('.', ',')} HARI`;
  ctx.fillStyle = '#fde047';
  ctx.font = '800 104px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(daysText, 124, 405);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Dapat ${verdict.token100kKwh.toFixed(1)} kWh  •  Pemakaian ${verdict.dailyKwh.toFixed(2)} kWh/hari`,
    124,
    452
  );

  // 2 Metric Cards (Beban Aktif & Estimasi Bulanan)
  const drawStatBox = (x: number, title: string, value: string, sub: string) => {
    ctx.fillStyle = 'rgba(30, 41, 59, 0.78)';
    roundRect(ctx, x, 512, 438, 178, 24);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(title, x + 32, 562);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 44px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(value, x + 32, 622);
    ctx.fillStyle = '#64748b';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(sub, x + 32, 662);
  };

  drawStatBox(
    84,
    'TOTAL BEBAN NYALA',
    `${verdict.totalActiveWatt.toLocaleString('id-ID')} W`,
    `Batas MCB: ${verdict.tier.maxWatt.toLocaleString('id-ID')} W`
  );
  drawStatBox(
    558,
    'ESTIMASI PER BULAN',
    formatRupiah(verdict.monthlyCostRp),
    `${verdict.monthlyKwh.toFixed(1)} kWh / 30 hari`
  );

  // Tersangka Utama Boncos Box
  ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
  roundRect(ctx, 84, 728, 912, 260, 28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#fca5a5';
  ctx.font = '800 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('🚨 TERSANGKA UTAMA BONCOS', 124, 782);

  if (verdict.topCulprit) {
    const c = verdict.topCulprit;
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${c.def.icon} ${c.def.name} (${c.percent}%)`, 124, 845);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${c.watt}W × ${c.hours} jam/hari = ${c.dailyKwh.toFixed(2)} kWh/hari`, 124, 888);

    // Wrap roast line
    ctx.fillStyle = '#fde68a';
    ctx.font = 'italic 600 24px "Plus Jakarta Sans", sans-serif';
    const words = `"${c.def.roastLine}"`.split(' ');
    let line = '';
    let ly = 936;
    for (const w of words) {
      const test = line + w + ' ';
      if (ctx.measureText(test).width > 820) {
        ctx.fillText(line.trim(), 124, ly);
        line = w + ' ';
        ly += 34;
      } else {
        line = test;
      }
    }
    if (line.trim()) ctx.fillText(line.trim(), 124, ly);
  } else {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Semua barang mati — hemat maksimal!', 124, 850);
  }

  // Top 3 Breakdown ringkas
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TOP PEMAKAN LISTRIK DI RUMAH INI:', 84, 1045);

  verdict.breakdown.slice(0, 3).forEach((item, idx) => {
    const y = 1095 + idx * 54;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 25px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `${idx + 1}. ${item.def.icon} ${item.def.shortName} (${item.watt}W × ${item.hours}j)`,
      84,
      y
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 25px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${item.percent}%`, 996, y);
    ctx.textAlign = 'left';
  });

  // Footer bersih
  ctx.fillStyle = '#64748b';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Simulasi Rumah & Meteran Token PLN 3D • Coba hitung boros rumahmu!', 540, 1280);

  const link = document.createElement('a');
  link.download = `kartu-vonis-listrik-${verdict.tier.va}VA.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
