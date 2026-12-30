// Kategori NOKOS PUSAT: nomor virtual/SMS OTP, email sementara, saldo,
// deposit QRIS, pembelian sekaligus (batch), dan webhook.
// Dokumentasi API: https://nokospusat.com/docs/api
// Kredensial: config.js -> nokos.baseUrl / nokos.apiKey (JANGAN hardcode di sini).
// Semua perintah khusus owner bila config.nokos.ownerOnly !== false.
const config = require('../../config');
const nk = require('../nokos');
const QRCode = require('qrcode');

const P = config.prefix;
const numOf = (jid) => String(jid || '').split('@')[0].split(':')[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(args) {
  const flags = {};
  const pos = [];
  for (const a of args || []) {
    const m = /^--([a-z0-9]+)(?:=(.*))?$/i.exec(String(a));
    if (m) flags[m[1].toLowerCase()] = m[2] === undefined ? true : m[2];
    else pos.push(String(a));
  }
  return { pos, flags };
}

const posInt = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).replace(/[.,\s]/g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
};

function helpText() {
  const st = nk.hasKey() ? '✅ API key sudah terisi di config.js' : '💡 API key BELUM diisi (config.js → nokos.apiKey)';
  return [
    '📱 *NOKOS PUSAT — API OTP/NOMOR VIRTUAL*',
    st,
    '',
    '_Katalog & saldo:_',
    `${P}nokos — panduan ini`,
    `${P}nokossaldo — cek saldo akun`,
    `${P}nokosmutasi [halaman] [tipe] — mutasi saldo`,
    `${P}nokoslayanan [cari] [--cat=kategori] [--page=N]`,
    `${P}nokosnegara <layanan> [provider]`,
    `${P}nokosserver <layanan> [provider] [country_code]`,
    '',
    '_Beli & kelola nomor:_',
    `${P}nokosbeli <layanan> <provider> <country_code> <provider_id> <harga> [unseen]`,
    `${P}nokoskonfirmasi <token> — konfirmasi tagihan (berlaku 10 menit)`,
    `${P}nokoscek <id> [--tunggu] — cek status + OTP`,
    `${P}nokosriwayat [halaman] [status]`,
    `${P}nokosbatal <id> — batalkan pesanan`,
    `${P}nokosotpnext <id> — minta OTP berikutnya`,
    `${P}nokosfinish <id> — tutup aktivasi`,
    '',
    '_Deposit QRIS:_',
    `${P}nokosdeposit <nominal> — hitung tagihan + token konfirmasi`,
    `${P}nokosdepositstatus <reference> — cek status & QRIS`,
    '',
    '_Email sementara:_',
    `${P}nokosemail [service] — katalog`,
    `${P}nokosemailbeli <service> <domain> <harga>`,
    `${P}nokosemailcek <id> · ${P}nokosemailbatal <id> · ${P}nokosemailriwayat [halaman]`,
    '',
    '_Beli sekaligus (2–5 nomor):_',
    `${P}nokosbatch <layanan> <provider> <country> <provider_id> <harga> <jumlah> [unseen]`,
    `${P}nokosbatchcek <id> · ${P}nokosbatchriwayat [halaman]`,
    '',
    '_Webhook OTP (butuh URL HTTPS publik):_',
    `${P}nokoswebhook — lihat konfigurasi`,
    `${P}nokoswebhook set <url> [batch] [rotate]`,
    `${P}nokoswebhook off · ${P}nokoswebhook test`,
    '',
    '💡 Pembelian/deposit memakai saldo asli. Harga & ID server harus dari penawaran terbaru.',
  ].join('\n');
}

function orderDetail(o) {
  const lines = [];
  lines.push(`🧾 *PESANAN ${o.id || '-'}*`);
  lines.push(`Layanan: ${o.service?.name || '-'}${o.service?.id ? ` (${o.service.id})` : ''}`);
  lines.push(`Nomor: *${o.number || '-'}*`);
  lines.push(`Status: ${nk.statusLabel(o.status)}`);
  lines.push(`Harga: ${nk.fmtRp(o.price)}`);
  if (o.provider_label || o.provider) lines.push(`Provider: ${o.provider_label || o.provider}${o.provider ? ` (${o.provider})` : ''}`);
  if (o.server_label) lines.push(`Server: ${o.server_label}`);
  if (o.country_name) lines.push(`Negara: ${o.country_name}`);
  lines.push(`Dibuat: ${nk.fmtDate(o.created_at)}`);
  if (o.expires_at) lines.push(`Kedaluwarsa: ${nk.fmtDate(o.expires_at)}`);
  if (o.otp && o.otp.code) {
    lines.push('');
    lines.push(`🔑 *OTP: ${o.otp.code}*${o.otp_is_previous ? ' 💡 (kode lama, bukan OTP baru)' : ''}`);
    if (o.otp.message) lines.push(`Pesan: ${nk.cut(o.otp.message, 350)}`);
  } else if (o.has_receipt) {
    lines.push('');
    lines.push('📩 Bukti SMS sudah tersimpan tapi kode belum terbaca. Cek ulang ID yang sama (jangan beli ulang).');
  } else {
    lines.push('OTP: - (belum masuk)');
  }
  const notes = [];
  if (o.allocation_pending) notes.push('⏳ Alokasi nomor masih diproses.');
  if (o.needs_review || o.allocation_review) notes.push('🔎 Pesanan sedang diperiksa otomatis — baca ulang ID yang sama, jangan beli pengganti.');
  if (o.activation_operation_pending) notes.push('⚙️ Perubahan aktivasi masih dikonfirmasi — tunggu lalu cek ulang.');
  if (o.has_receipt && !(o.otp && o.otp.code)) notes.push('ℹ️ Bukti penerimaan ada → pembatalan/refund tidak berlaku.');
  if (o.next_check_after_seconds) notes.push(`⏱️ Cek berikutnya disarankan setelah ${o.next_check_after_seconds} dtk.`);
  if (o.completed_at) notes.push(`✅ Selesai pertama: ${nk.fmtDate(o.completed_at)}`);
  if (o.finalized_at) notes.push(`🔒 Aktivasi ditutup: ${nk.fmtDate(o.finalized_at)}`);
  if (o.can_request_next_otp) notes.push(`➡️ Bisa minta OTP berikutnya: ${P}nokosotpnext ${o.id}`);
  if (o.can_cancel) notes.push(`🚫 Bisa dibatalkan: ${P}nokosbatal ${o.id}`);
  if (notes.length) lines.push('', ...notes);
  return lines.join('\n');
}

function emailDetail(o) {
  const lines = [];
  lines.push(`📧 *EMAIL ${o.id || '-'}*`);
  lines.push(`Layanan: ${o.service_name || o.service || '-'}`);
  lines.push(`Email: *${o.email || '-'}*`);
  lines.push(`Domain: ${o.domain || '-'}`);
  lines.push(`Status: ${nk.statusLabel(o.status)}`);
  lines.push(`Harga: ${nk.fmtRp(o.price)}`);
  lines.push(`Dibuat: ${nk.fmtDate(o.created_at)}`);
  if (o.code) lines.push(`Kode: *${o.code}*`);
  if (o.message) lines.push(`Pesan: ${nk.cut(o.message, 600)}`);
  if (o.received_at) lines.push(`Diterima: ${nk.fmtDate(o.received_at)}`);
  const notes = [];
  if (o.cancel_requested) notes.push('🚫 Pembatalan diminta — tunggu konfirmasi cancelled (belum tentu refund).');
  if (o.sync_pending) notes.push('⏳ Sinkronisasi status sedang berjalan — snapshot belum final.');
  if (o.needs_review) notes.push('🔎 Perlu pemeriksaan.');
  if (o.next_check_at) notes.push(`⏱️ Cek berikutnya: ${nk.fmtDate(o.next_check_at)}`);
  if (o.can_cancel) notes.push(`Bisa dibatalkan: ${P}nokosemailbatal ${o.id}`);
  if (notes.length) lines.push('', ...notes);
  return lines.join('\n');
}

function batchDetail(b) {
  const lines = [];
  lines.push(`📦 *BATCH ${b.batch_id || '-'}*`);
  lines.push(`Layanan: ${b.service_id || '-'}`);
  lines.push(`Provider: ${b.provider_label || b.provider || '-'}${b.provider ? ` (${b.provider})` : ''}`);
  lines.push(`Negara: ${b.country_code || '-'}`);
  lines.push(`Jumlah: ${b.quantity ?? '-'} • Selesai dispatch: ${b.dispatch_complete ? 'ya' : 'belum'}`);
  if (b.provider_id) lines.push(`Server: ${b.server_label || '-'} (${b.provider_id})`);
  lines.push(`Maks total: ${nk.fmtRp(b.maximum_total)} • Terdebit: ${nk.fmtRp(b.charged_total)}${b.charged_total_complete === false ? ' (belum lengkap)' : ''}`);
  lines.push(`Dibuat: ${nk.fmtDate(b.created_at)}`);
  if (b.completed_at) lines.push(`Selesai dispatch: ${nk.fmtDate(b.completed_at)}`);
  if (b.multi_server) lines.push('ℹ️ Multi-server — cek provider_id & harga per item.');
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length) {
    lines.push('', '*Item:*');
    for (const it of items) {
      const ord = it.order || {};
      const bits = [];
      bits.push(`#${it.position ?? '?'} ${nk.statusLabel(it.state)}`);
      if (it.provider_id) bits.push(it.server_label ? `${it.server_label}` : it.provider_id);
      if (it.quoted_price != null) bits.push(nk.fmtRp(it.quoted_price));
      if (it.error_code) bits.push(`err=${it.error_code}`);
      if (ord.id) bits.push(`order=${ord.id}${ord.number ? ` (${ord.number})` : ''}`);
      lines.push('• ' + bits.join(' | '));
    }
  }
  if (!b.dispatch_complete) lines.push('', `⏳ Cek progres: ${P}nokosbatchcek ${b.batch_id}`);
  return lines.join('\n');
}

function depositLines(d) {
  const lines = [];
  lines.push(`💳 *DEPOSIT ${d.reference || '-'}*`);
  lines.push(`Status: ${nk.statusLabel(d.status)}`);
  lines.push(`Saldo: ${nk.fmtRp(d.amount)}`);
  lines.push(`Biaya layanan: ${nk.fmtRp(d.service_fee)}`);
  lines.push(`Biaya pembayaran: ${nk.fmtRp(d.payment_fee)}`);
  lines.push(`*Total bayar: ${nk.fmtRp(d.total_amount)}*`);
  if (d.payment_expires_at) lines.push(`Batas bayar: ${nk.fmtDate(d.payment_expires_at)}`);
  if (d.settlement_pending) lines.push('ℹ️ Pembayaran sebelumnya masih dikonfirmasi (settlement_pending).');
  if (d.paid_at) lines.push(`Dibayar: ${nk.fmtDate(d.paid_at)}`);
  if (d.checkout_url) lines.push(`Link bayar: ${d.checkout_url}`);
  if (d.status === 'preparing') lines.push(`⏳ Tagihan masih disiapkan. Cek ulang: ${P}nokosdepositstatus ${d.reference}`);
  return lines;
}

async function sendDeposit(ctx, d) {
  const lines = depositLines(d);
  let img = null;
  if (d && d.qr && d.qr.value && (d.status === 'pending' || !d.status)) {
    try {
      if (d.qr.format === 'png_data_url') {
        const b64 = String(d.qr.value).split(',').pop();
        img = Buffer.from(b64, 'base64');
      } else if (d.qr.format === 'emvco') {
        img = await QRCode.toBuffer(String(d.qr.value), { type: 'png', width: 640, margin: 1 });
      }
    } catch {}
  }
  if (img) {
    const cap = lines.join('\n') + `\n\n_Scan QRIS di atas sebelum batas bayar._\n\n_${config.footer}_`;
    const quoted = config.quotedReply ? { quoted: ctx.msg } : undefined;
    return ctx.sock.sendMessage(ctx.from, { image: img, caption: cap }, quoted);
  }
  return ctx.reply(lines.join('\n'));
}

async function guard(ctx, fn) {
  if (!nk.hasKey()) {
    await ctx.reply(`💡 API key Nokos Pusat belum diisi.\nBuka *config.js* → bagian *nokos* → isi *apiKey* dengan API key \`nkp_live_...\` dari https://nokospusat.com/dashboard/api`);
    return;
  }
  try {
    await fn();
  } catch (e) {
    await ctx.reply(nk.errorText(e));
  }
}

async function confirmPending(ctx, token) {
  const tok = String(token || '').toUpperCase();
  if (!tok) return ctx.reply(`Format: ${P}nokoskonfirmasi <token>`);
  const p = nk.getPending(tok);
  if (!p) return ctx.reply('😕 Token tidak ditemukan atau sudah kedaluwarsa (10 menit). Buat ulang tagihannya.');
  if (p.owner && p.owner !== numOf(ctx.senderJid)) return ctx.reply('😕 Token ini milik pengguna lain.');

  try {
    if (p.type === 'order') {
      const r = await nk.createOrder(p.payload, p.idempotencyKey);
      nk.delPending(tok);
      const o = r.data || {};
      nk.rememberOrder(o);
      await ctx.reply(`✅ Pesanan dibuat!\n\n${orderDetail(o)}`);
      return;
    }
    if (p.type === 'batch') {
      const r = await nk.createOrderBatch(p.payload, p.idempotencyKey);
      nk.delPending(tok);
      await ctx.reply(`✅ Batch diterima (dispatch berjalan di server).\n\n${batchDetail(r.data || {})}`);
      return;
    }
    if (p.type === 'email') {
      const r = await nk.createEmailOrder(p.payload, p.idempotencyKey);
      nk.delPending(tok);
      await ctx.reply(`✅ Pesanan email dibuat!\n\n${emailDetail(r.data || {})}`);
      return;
    }
    if (p.type === 'deposit') {
      const r = await nk.createDeposit(p.payload, p.idempotencyKey);
      nk.delPending(tok);
      let d = r.data || {};
      let ref = d.reference || '';
      let last = r;
      // Ikuti Retry-After/Location saat tagihan masih disiapkan (maks beberapa kali).
      const tries = Math.max(1, Math.min(4, Number(config.nokos?.pollMax) || 1));
      for (let i = 0; i < tries && d.status === 'preparing' && ref; i++) {
        const ra = Number(last.headers?.['retry-after']);
        const waitSec = Number.isFinite(ra) && ra > 0 ? Math.min(5, ra) : 3;
        await sleep(waitSec * 1000);
        const rr = await nk.getDeposit(ref);
        last = rr;
        d = rr.data || d;
      }
      await sendDeposit(ctx, d);
      return;
    }
    await ctx.reply('😕 Jenis pending tidak dikenal.');
  } catch (e) {
    // Hasil tidak pasti: JANGAN hapus pending agar user bisa retry token yang
    // sama (payload + Idempotency-Key sama) sesuai aturan API.
    const uncertain = ['timeout', 'network_error', 'internal_error', 'allocation_uncertain', 'allocation_review', 'batch_request_unconfirmed', 'batch_status_unavailable', 'email_request_unconfirmed', 'email_provider_unavailable', 'payment_unavailable', 'provider_unavailable', 'activation_unconfirmed'].includes(e?.code);
    const keep = uncertain || e?.status === 429 || e?.status === 401;
    if (!keep && e?.status >= 400 && e?.status < 500) nk.delPending(tok);
    let extra = '';
    if (uncertain || e?.status >= 500) {
      extra = `\n\n💡 Hasil belum pasti. Cek ${P}nokosriwayat dulu sebelum mencoba lagi. Untuk mengulang request yang sama, pakai token yang sama: ${P}nokoskonfirmasi ${tok} (jangan buat tagihan baru).`;
    }
    await ctx.reply(nk.errorText(e) + extra);
  }
}

module.exports = async (ctx) => {
  const { command, args, reply } = ctx;
  if (!String(command || '').startsWith('nokos')) return false;

  // Modul ini hanya berisi alat owner (API Nokos langsung). Pembeli ditangani
  // lib/case/nokos-shop.js lebih dulu. Jangan pernah melayani di grup (bocor).
  if (ctx.isGroup) {
    await reply('🔒 Demi keamanan data, fitur Nokos hanya lewat chat pribadi (PM) bot.');
    return true;
  }
  if (!ctx.isOwner) {
    await reply('😕 Perintah Nokos ini khusus owner bot.');
    return true;
  }

  const { pos, flags } = parseArgs(args);

  try {
    switch (command) {
      case 'nokos': {
        if (nk.hasKey()) {
          try {
            const w = await nk.getWallet();
            if (w.data) {
              await reply(`💰 Saldo Nokos Pusat: *${nk.fmtRp(w.data.balance)}* ${w.data.currency || 'IDR'}\n\n${helpText()}`);
              return true;
            }
          } catch (e) {
            await reply(`${nk.errorText(e)}\n\n${helpText()}`);
            return true;
          }
        }
        await reply(helpText());
        return true;
      }

      case 'nokossaldo': {
        await guard(ctx, async () => {
          const w = await nk.getWallet();
          await reply(`💰 Saldo Nokos Pusat: *${nk.fmtRp(w.data?.balance)}* ${w.data?.currency || 'IDR'}\n\nIsi saldo: ${P}nokosdeposit <nominal>`);
        });
        return true;
      }

      case 'nokoslayanan': {
        await guard(ctx, async () => {
          const q = pos.join(' ').trim();
          const cat = typeof flags.cat === 'string' ? flags.cat : undefined;
          const page = posInt(flags.page) || 1;
          const limit = Math.max(1, Math.min(25, posInt(flags.limit) || 15));
          const r = await nk.listServices({ q: q || undefined, category: cat, page, limit });
          const list = Array.isArray(r.data) ? r.data : [];
          if (!list.length) return reply(`📋 Tidak ada layanan ditemukan${q ? ` untuk "${q}"` : ''}.`);
          const lines = [`📋 *LAYANAN NOKOS PUSAT*${q ? ` — "${q}"` : ''}`];
          for (const s of list) {
            lines.push('', `• *${s.name}* (\`${s.id}\`)`);
            lines.push(`  ${nk.fmtRp(s.price)} • stok ${s.stock ?? '-'} • ${s.category || '-'}${s.featured ? ' • ⭐' : ''}`);
            if (s.description) lines.push(`  ${nk.cut(s.description, 90)}`);
          }
          if (r.meta) lines.push('', `Halaman ${r.meta.page}/${r.meta.total_pages || 1} • total ${r.meta.total ?? list.length}`);
          lines.push('', `Lihat wilayah: ${P}nokosnegara <id> [provider]`);
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokosnegara': {
        await guard(ctx, async () => {
          const sid = pos[0];
          if (!sid) return reply(`Format: ${P}nokosnegara <layanan> [provider]\nProvider: ${nk.PROVIDERS.join(', ')}`);
          const provider = pos[1] || config.nokos?.defaultProvider || 'provider_1';
          if (!nk.PROVIDERS.includes(provider)) return reply(`😕 Provider tidak dikenal. Pilih: ${nk.PROVIDERS.join(', ')}`);
          const r = await nk.listServiceCountries(sid, provider);
          const list = Array.isArray(r.data) ? r.data : [];
          if (!list.length) return reply('📍 Tidak ada wilayah yang bisa ditawarkan untuk layanan/provider ini.');
          const lines = [`📍 *WILAYAH ${sid}* (${provider})`];
          for (const c of list.slice(0, 35)) {
            lines.push(`• \`${c.country_code}\` ${c.name} — ${nk.fmtRp(c.price)} • stok ${c.stock ?? '-'}`);
          }
          if (list.length > 35) lines.push(`… dan ${list.length - 35} wilayah lain.`);
          lines.push('', `Lihat server: ${P}nokosserver ${sid} ${provider} <country_code>`);
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokosserver': {
        await guard(ctx, async () => {
          const sid = pos[0];
          if (!sid) return reply(`Format: ${P}nokosserver <layanan> [provider] [country_code]`);
          const provider = pos[1] || config.nokos?.defaultProvider || 'provider_1';
          if (!nk.PROVIDERS.includes(provider)) return reply(`😕 Provider tidak dikenal. Pilih: ${nk.PROVIDERS.join(', ')}`);
          const country = pos[2];
          const r = await nk.listServiceOffers(sid, { provider, country_code: country });
          const list = Array.isArray(r.data) ? r.data : [];
          if (!list.length) return reply('📡 Tidak ada penawaran server untuk pilihan ini. Ambil wilayah/penawaran terbaru dulu.');
          const lines = [`📡 *PENAWARAN ${sid}* (${provider}${country ? `, ${country}` : ''})`];
          for (const o of list.slice(0, 20)) {
            lines.push('', `• ${o.server_label || '-'}${o.operator_name ? ` / ${o.operator_name}` : ''}${o.recommended ? ' ⭐' : ''}`);
            lines.push(`  id: \`${o.provider_id}\``);
            lines.push(`  ${nk.fmtRp(o.price)} • stok ${o.stock ?? '-'}`);
          }
          if (list.length > 20) lines.push(`… dan ${list.length - 20} penawaran lain.`);
          lines.push('', `Beli: ${P}nokosbeli ${sid} ${provider} ${country || '<country_code>'} <provider_id> <harga>`);
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokosbeli': {
        await guard(ctx, async () => {
          const [sid, providerRaw, country, providerId, priceRaw, extra] = pos;
          const provider = providerRaw || config.nokos?.defaultProvider || 'provider_1';
          const price = posInt(priceRaw);
          if (!sid || !country || !providerId || !price) {
            return reply(`Format: ${P}nokosbeli <layanan> <provider> <country_code> <provider_id> <harga> [unseen]\n\nAmbil pilihan dari ${P}nokosnegara dan ${P}nokosserver dulu.`);
          }
          if (!nk.PROVIDERS.includes(provider)) return reply(`😕 Provider tidak dikenal. Pilih: ${nk.PROVIDERS.join(', ')}`);
          const unseen = extra === 'unseen' || flags.unseen === true || flags.unseen === 'true';
          const payload = {
            service_id: sid,
            provider,
            country_code: country,
            provider_id: providerId,
            quoted_price: price,
          };
          if (unseen) payload.unseen_number = true;
          const p = nk.addPending(numOf(ctx.senderJid), {
            type: 'order',
            payload,
            idempotencyKey: nk.newIdem('order'),
          });
          const lines = [
            '🧾 *KONFIRMASI PEMBELIAN NOMOR*',
            `Layanan: ${sid}`,
            `Provider: ${provider}`,
            `Wilayah: ${country}`,
            `Server: ${providerId}`,
            `Harga: ${nk.fmtRp(price)}${unseen ? ' (+ opsi nomor belum tercatat)' : ''}`,
            '',
            `Ketik: *${P}nokoskonfirmasi ${p.token}*`,
            'Token berlaku 10 menit. Ini transaksi nyata yang memotong saldo.',
          ];
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokoskonfirmasi': {
        await guard(ctx, async () => {
          await confirmPending(ctx, pos[0]);
        });
        return true;
      }

      case 'nokoscek': {
        await guard(ctx, async () => {
          const id = pos[0];
          if (!id) return reply(`Format: ${P}nokoscek <order_id> [--tunggu]`);
          const wait = flags.tunggu === true || flags.wait === true;
          let r = await nk.getOrder(id);
          let o = r.data || {};
          if (wait) {
            const max = Math.max(1, Math.min(10, Number(config.nokos?.pollMax) || 6));
            for (let i = 0; i < max; i++) {
              const terminal = ['completed', 'cancelled', 'expired'].includes(o.status) && !o.activation_operation_pending;
              if (terminal && o.otp && o.otp.code && !o.otp_is_previous) break;
              if (terminal && (o.status === 'cancelled' || o.status === 'expired' || o.has_receipt)) break;
              const hint = Number(o.next_check_after_seconds);
              const delayMs = Number.isFinite(hint) && hint > 0 ? Math.min(30, hint) * 1000 : 5000;
              await sleep(delayMs);
              try {
                r = await nk.getOrder(id);
                o = r.data || o;
              } catch (e) {
                await ctx.reply(nk.errorText(e));
                break;
              }
            }
          }
          nk.rememberOrder(o);
          await reply(orderDetail(o));
        });
        return true;
      }

      case 'nokosriwayat': {
        await guard(ctx, async () => {
          const page = posInt(pos[0]) || 1;
          const status = pos[1] || undefined;
          const q = pos.slice(2).join(' ').trim() || undefined;
          if (status && !['pending', 'awaiting_otp', 'completed', 'cancelled', 'expired'].includes(status)) {
            return reply('😕 Status tidak valid. Pilih: pending, awaiting_otp, completed, cancelled, expired.');
          }
          const r = await nk.listOrders({ page, limit: 10, status, q });
          const list = Array.isArray(r.data) ? r.data : [];
          if (!list.length) return reply('📜 Belum ada riwayat pesanan.');
          const lines = [`📜 *RIWAYAT PESANAN* (hal ${r.meta?.page || page}/${r.meta?.total_pages || 1}, total ${r.meta?.total ?? list.length})`];
          for (const o of list) {
            const otp = o.otp && o.otp.code ? ` • OTP ${o.otp_is_previous ? '(lama) ' : ''}${o.otp.code}` : '';
            lines.push('', `• \`${o.id}\` — ${nk.statusLabel(o.status)}`);
            lines.push(`  ${o.service?.name || o.service?.id || '-'} • ${o.number || '-'} • ${nk.fmtRp(o.price)}${otp}`);
            lines.push(`  ${nk.fmtDate(o.created_at)}`);
          }
          lines.push('', `Cek detail: ${P}nokoscek <id>`);
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokosbatal': {
        await guard(ctx, async () => {
          const id = pos[0];
          if (!id) return reply(`Format: ${P}nokosbatal <order_id>`);
          const r = await nk.cancelOrder(id);
          const o = r.data || {};
          nk.rememberOrder(o);
          await reply(`🚫 *PERMINTAAN PEMBATALAN DIKIRIM*\n\n${orderDetail(o)}\n\nℹ️ HTTP 200 belum tentu refund — cek ulang ID yang sama sampai status cancelled/expired.`);
        });
        return true;
      }

      case 'nokosotpnext': {
        await guard(ctx, async () => {
          const id = pos[0];
          if (!id) return reply(`Format: ${P}nokosotpnext <order_id>`);
          const r = await nk.requestNextOtp(id);
          const o = r.data || {};
          nk.rememberOrder(o);
          await reply(`📨 *PERMINTAAN OTP BERIKUTNYA DIKIRIM*\n\n${orderDetail(o)}\n\nℹ️ Jika OTP masih bertanda "kode lama", minta SMS lagi di aplikasi tujuan lalu cek ulang ID ini sampai ada OTP baru.`);
        });
        return true;
      }

      case 'nokosfinish': {
        await guard(ctx, async () => {
          const id = pos[0];
          if (!id) return reply(`Format: ${P}nokosfinish <order_id>`);
          const r = await nk.finishOrder(id);
          const o = r.data || {};
          nk.rememberOrder(o);
          await reply(`🔒 *AKTIVASI DITUTUP* (permanen, tanpa refund)\n\n${orderDetail(o)}`);
        });
        return true;
      }

      case 'nokosmutasi': {
        await guard(ctx, async () => {
          const page = posInt(pos[0]) || 1;
          const types = ['topup', 'purchase', 'refund', 'adjustment', 'referral', 'referral_reversal'];
          const type = pos[1] && types.includes(pos[1]) ? pos[1] : undefined;
          if (pos[1] && !type) return reply(`😕 Tipe tidak valid. Pilih: ${types.join(', ')}`);
          const r = await nk.listWalletTransactions({ page, limit: 10, type });
          const list = Array.isArray(r.data) ? r.data : [];
          const sm = r.meta?.summary;
          const lines = [`📊 *MUTASI SALDO* (hal ${r.meta?.page || page}/${r.meta?.total_pages || 1})`];
          if (sm) lines.push(`Masuk: ${nk.fmtRp(sm.incoming)} • Keluar: ${nk.fmtRp(sm.outgoing)} (total sesuai filter)`);
          if (!list.length) lines.push('', 'Tidak ada mutasi.');
          for (const t of list) {
            const sign = Number(t.amount) >= 0 ? '+' : '-';
            const note = [t.reference, t.note].filter(Boolean).join(' — ');
            lines.push('', `• ${nk.statusLabel(t.type)} • *${sign}${nk.fmtRp(Math.abs(t.amount))}*`);
            lines.push(`  Saldo: ${nk.fmtRp(t.balance_before)} → ${nk.fmtRp(t.balance_after)}`);
            lines.push(`  ${nk.fmtDate(t.created_at)}${note ? ` • ${nk.cut(note, 100)}` : ''}`);
          }
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokosdeposit': {
        await guard(ctx, async () => {
          const amount = posInt(pos[0]);
          if (!amount) return reply(`Format: ${P}nokosdeposit <nominal>\nContoh: ${P}nokosdeposit 50000 (min Rp2.000, maks Rp10.000.000)`);
          const r = await nk.quoteDeposit(amount);
          const q = r.data || {};
          const p = nk.addPending(numOf(ctx.senderJid), {
            type: 'deposit',
            payload: { amount: q.amount, quote_id: q.quote_id },
            idempotencyKey: nk.newIdem('deposit'),
          });
          const lines = [
            '💳 *RINCIAN DEPOSIT QRIS*',
            `Saldo: ${nk.fmtRp(q.amount)}`,
            `Biaya layanan: ${nk.fmtRp(q.service_fee)}`,
            `Biaya pembayaran: ${nk.fmtRp(q.payment_fee)}`,
            `*Total bayar: ${nk.fmtRp(q.total_amount)}*`,
            '',
            `Ketik: *${P}nokoskonfirmasi ${p.token}* untuk membuat tagihan QRIS (token 10 menit).`,
          ];
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokosdepositstatus': {
        await guard(ctx, async () => {
          const ref = pos[0];
          if (!ref) return reply(`Format: ${P}nokosdepositstatus <reference>`);
          const r = await nk.getDeposit(ref);
          await sendDeposit(ctx, r.data || {});
        });
        return true;
      }

      case 'nokosemail': {
        await guard(ctx, async () => {
          const service = pos[0];
          const r = await nk.getEmailCatalog({ provider: 'provider_1', service });
          const d = r.data || {};
          if (!service) {
            const services = Array.isArray(d.services) ? d.services : [];
            const lines = [`📧 *KATALOG EMAIL SEMENTARA* (${d.provider_label || d.provider || 'provider_1'})`];
            if (!services.length) lines.push('', 'Tidak ada layanan email tersedia.');
            for (const s of services.slice(0, 40)) lines.push(`• \`${s.code}\` — ${s.name}`);
            if (services.length > 40) lines.push(`… dan ${services.length - 40} layanan lain.`);
            lines.push('', `Lihat domain & harga: ${P}nokosemail <service>`);
            return reply(lines.join('\n'));
          }
          const offers = Array.isArray(d.offers) ? d.offers : [];
          const lines = [`📧 *EMAIL ${service}* (${d.provider_label || d.provider || 'provider_1'})`];
          if (!offers.length) lines.push('', 'Domain tidak tersedia untuk layanan ini. Ambil katalog terbaru.');
          for (const o of offers.slice(0, 25)) {
            lines.push(`• ${o.domain} — ${nk.fmtRp(o.price)} • stok ${o.stock ?? '-'}`);
          }
          lines.push('', `Beli: ${P}nokosemailbeli ${service} <domain> <harga>`);
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokosemailbeli': {
        await guard(ctx, async () => {
          const [service, domain, priceRaw] = pos;
          const price = posInt(priceRaw);
          if (!service || !domain || !price) {
            return reply(`Format: ${P}nokosemailbeli <service> <domain> <harga>\nAmbil domain & harga dari ${P}nokosemail <service>.`);
          }
          const payload = { provider: 'provider_1', service, domain, quoted_price: price };
          const p = nk.addPending(numOf(ctx.senderJid), {
            type: 'email',
            payload,
            idempotencyKey: nk.newIdem('email'),
          });
          await reply([
            '📧 *KONFIRMASI BELI EMAIL SEMENTARA*',
            `Layanan: ${service}`,
            `Domain: ${domain}`,
            `Harga: ${nk.fmtRp(price)}`,
            '',
            `Ketik: *${P}nokoskonfirmasi ${p.token}* (berlaku 10 menit, memotong saldo)`,
          ].join('\n'));
        });
        return true;
      }

      case 'nokosemailcek': {
        await guard(ctx, async () => {
          const id = pos[0];
          if (!id) return reply(`Format: ${P}nokosemailcek <email_order_id>`);
          const r = await nk.getEmailOrder(id);
          await reply(emailDetail(r.data || {}));
        });
        return true;
      }

      case 'nokosemailriwayat': {
        await guard(ctx, async () => {
          const page = posInt(pos[0]) || 1;
          const r = await nk.listEmailOrders({ page, limit: 10 });
          const list = Array.isArray(r.data) ? r.data : [];
          const lines = [`📧 *RIWAYAT EMAIL* (hal ${r.meta?.page || page}/${r.meta?.total_pages || 1}, total ${r.meta?.total ?? list.length})`];
          if (!list.length) lines.push('', 'Belum ada pesanan email.');
          for (const o of list) {
            lines.push('', `• \`${o.id}\` — ${nk.statusLabel(o.status)} • ${nk.fmtRp(o.price)}`);
            lines.push(`  ${o.email || '-'} (${o.service_name || o.service || '-'})`);
            if (o.code) lines.push(`  Kode: ${o.code}`);
            lines.push(`  ${nk.fmtDate(o.created_at)}`);
          }
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokosemailbatal': {
        await guard(ctx, async () => {
          const id = pos[0];
          if (!id) return reply(`Format: ${P}nokosemailbatal <email_order_id>`);
          const r = await nk.cancelEmailOrder(id);
          await reply(`🚫 *PERMINTAAN PEMBATALAN EMAIL DIKIRIM*\n\n${emailDetail(r.data || {})}\n\nℹ️ cancel_requested belum berarti refund — cek ulang sampai status cancelled.`);
        });
        return true;
      }

      case 'nokosbatch': {
        await guard(ctx, async () => {
          const [sid, providerRaw, country, providerId, priceRaw, qtyRaw, extra] = pos;
          const provider = providerRaw || config.nokos?.defaultProvider || 'provider_1';
          const price = posInt(priceRaw);
          const qty = posInt(qtyRaw);
          if (!sid || !country || !providerId || !price || !qty) {
            return reply(`Format: ${P}nokosbatch <layanan> <provider> <country_code> <provider_id> <harga> <jumlah 2-5> [unseen]`);
          }
          if (!nk.PROVIDERS.includes(provider)) return reply(`😕 Provider tidak dikenal. Pilih: ${nk.PROVIDERS.join(', ')}`);
          if (qty < 2 || qty > 5) return reply('😕 Jumlah batch harus 2–5 nomor.');
          const unseen = extra === 'unseen' || flags.unseen === true || flags.unseen === 'true';
          const payload = {
            service_id: sid,
            provider,
            country_code: country,
            provider_id: providerId,
            quoted_price: price,
            quantity: qty,
          };
          if (unseen) payload.unseen_number = true;
          const p = nk.addPending(numOf(ctx.senderJid), {
            type: 'batch',
            payload,
            idempotencyKey: nk.newIdem('batch'),
          });
          await reply([
            '📦 *KONFIRMASI BATCH (BELI SEKALIGUS)*',
            `Layanan: ${sid}`,
            `Provider: ${provider}`,
            `Wilayah: ${country}`,
            `Server: ${providerId}`,
            `Harga satuan: ${nk.fmtRp(price)}${unseen ? ' (+ opsi unseen)' : ''}`,
            `Jumlah: ${qty} nomor`,
            `*Maksimum total: ${nk.fmtRp(price * qty)}*`,
            '',
            `Ketik: *${P}nokoskonfirmasi ${p.token}* (berlaku 10 menit, transaksi nyata)`,
          ].join('\n'));
        });
        return true;
      }

      case 'nokosbatchcek': {
        await guard(ctx, async () => {
          const id = pos[0];
          if (!id) return reply(`Format: ${P}nokosbatchcek <batch_id>`);
          const r = await nk.getOrderBatch(id);
          await reply(batchDetail(r.data || {}));
        });
        return true;
      }

      case 'nokosbatchriwayat': {
        await guard(ctx, async () => {
          const page = posInt(pos[0]) || 1;
          const r = await nk.listOrderBatches({ page, limit: 10 });
          const list = Array.isArray(r.data) ? r.data : [];
          const lines = [`📦 *RIWAYAT BATCH* (hal ${r.meta?.page || page}/${r.meta?.total_pages || 1}, total ${r.meta?.total ?? list.length})`];
          if (!list.length) lines.push('', 'Belum ada batch.');
          for (const b of list) {
            lines.push('', `• \`${b.batch_id}\` — ${b.service_id || '-'} • ${b.quantity ?? '-'} nomor`);
            lines.push(`  dispatch ${b.dispatch_complete ? 'selesai' : 'belum'} • max ${nk.fmtRp(b.maximum_total)} • debit ${nk.fmtRp(b.charged_total)}`);
            lines.push(`  ${nk.fmtDate(b.created_at)}`);
          }
          await reply(lines.join('\n'));
        });
        return true;
      }

      case 'nokoswebhook': {
        await guard(ctx, async () => {
          const sub = (pos[0] || '').toLowerCase();
          if (sub === 'set') {
            const url = pos[1];
            if (!url) return reply(`Format: ${P}nokoswebhook set <url_https_publik> [batch] [rotate]`);
            const batchEvents = pos.slice(2).includes('batch') || flags.batch === true || flags.batch === 'true';
            const rotate = pos.slice(2).includes('rotate') || flags.rotate === true || flags.rotate === 'true';
            const cur = await nk.getWebhook();
            const revision = cur.data?.revision ?? null;
            const r = await nk.setWebhook({
              url,
              enabled: true,
              batch_events: batchEvents,
              rotate_secret: rotate,
              revision,
            });
            const saved = r.data || {};
            const d = saved.webhook || saved;
            const secret = saved.secret;
            const lines = [
              '🔗 *WEBHOOK DISIMPAN*',
              `URL: ${d.url || url}`,
              `Aktif: ${d.enabled ? 'ya' : 'tidak'} • Event batch: ${d.batch_events ? 'ya' : 'tidak'}`,
            ];
            if (secret) {
              lines.push('', `🔑 *Secret webhook (SIMPAN SEKARANG, hanya ditampilkan sekali):* \`${secret}\``);
              lines.push('Simpan juga di config.js → nokos.webhookSecret untuk verifikasi tanda tangan X-Nokos-Signature.');
            }
            const list = Array.isArray(d.deliveries) ? d.deliveries : [];
            if (list.length) lines.push('', 'Pengiriman terakhir: ' + list.slice(0, 5).map((x) => `${x.type || x.event_type || '-'}:${x.status || '-'}`).join(', '));
            return reply(lines.join('\n'));
          }
          if (sub === 'off') {
            const r = await nk.disableWebhook();
            return reply(`🔌 Webhook dinonaktifkan.${r.data?.url ? `\nURL: ${r.data.url}` : ''}`);
          }
          if (sub === 'test') {
            const r = await nk.testWebhook();
            const eid = r.data?.event_id || r.data?.id || r.data?.delivery_id;
            return reply(`🧪 Tes webhook diantrekan.${eid ? `\nEvent ID: ${eid}` : ''}\nCek hasilnya dengan ${P}nokoswebhook.`);
          }
          const r = await nk.getWebhook();
          const d = r.data;
          if (!d) return reply('🔗 Webhook belum dikonfigurasi.\nAtur: ' + `${P}nokoswebhook set https://domainmu/hook`);
          const lines = [
            '🔗 *KONFIGURASI WEBHOOK*',
            `URL: ${d.url || '-'}`,
            `Aktif: ${d.enabled ? 'ya' : 'tidak'} • Event batch: ${d.batch_events ? 'ya' : 'tidak'}`,
            `Diubah: ${nk.fmtDate(d.updated_at)}`,
            `Revisi: \`${d.revision || '-'}\``,
          ];
          const list = Array.isArray(d.deliveries) ? d.deliveries : [];
          if (list.length) {
            lines.push('', '*10 pengiriman terakhir:*');
            for (const x of list.slice(0, 10)) {
              lines.push(`• ${x.type || x.event_type || x.id || '-'} — ${x.status || '-'}${x.attempts ? ` (percobaan ${x.attempts})` : ''}${x.last_http_status ? ` • HTTP ${x.last_http_status}` : ''}${x.created_at ? ` • ${nk.fmtDate(x.created_at)}` : ''}`);
            }
          }
          lines.push('', `Ubah: ${P}nokoswebhook set <url> [batch] [rotate] • Matikan: ${P}nokoswebhook off • Tes: ${P}nokoswebhook test`);
          await reply(lines.join('\n'));
        });
        return true;
      }

      default:
        await reply(`😕 Perintah ${P}${command} tidak dikenal. Ketik ${P}nokos untuk panduan.`);
        return true;
    }
  } catch (e) {
    await reply(nk.errorText(e));
    return true;
  }
};
