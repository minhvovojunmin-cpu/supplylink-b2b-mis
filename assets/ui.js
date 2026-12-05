/* SupplyLink B2B — UI kit, router and app shell */
(function () {
  'use strict';
  const SLDB = window.SupplyLinkDB;
  const DB = SLDB.create({});
  window.SupplyLinkSeed.run(DB);

  const App = window.App = { db: DB, svc: DB.svc, routes: [], act: {}, form: {}, change: {}, cart: [], inviteSuppliers: [], ui: {}, charts: {} };

  /* ------------------------- helpers ------------------------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => DB.fmtN(Number(n) || 0);
  const money = n => num(n) + ' ₫';
  const moneyShort = n => { n = Number(n) || 0; const a = Math.abs(n); if (a >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ'; if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' tr'; if (a >= 1e3) return (n / 1e3).toFixed(0) + 'k'; return String(n); };
  const pad2 = n => String(n).padStart(2, '0');
  const date = iso => { if (!iso) return '—'; const d = new Date(iso); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear(); };
  const dt = iso => { if (!iso) return '—'; const d = new Date(iso); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const ago = iso => { const s = (Date.now() - new Date(iso).getTime()) / 1000; if (s < 60) return 'vừa xong'; if (s < 3600) return Math.floor(s / 60) + ' phút trước'; if (s < 86400) return Math.floor(s / 3600) + ' giờ trước'; if (s < 86400 * 30) return Math.floor(s / 86400) + ' ngày trước'; return date(iso); };
  const daysLeft = d => Math.ceil((new Date(d + 'T23:59:59').getTime() - Date.now()) / 864e5);
  const initials = n => String(n).split(/\s+/).slice(-2).map(x => x[0]).join('').toUpperCase();
  const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
  const sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);
  const uniq = a => a.filter((x, i) => a.indexOf(x) === i);

  const P = { // icon paths
    home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/>',
    truck: '<path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkc: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4 12 14.01l-3-3"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
    dollar: '<path d="M12 1v22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    chart: '<path d="M12 20V10M18 20V4M6 20v-4"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    send: '<path d="m22 2-11 11M22 2 15 22l-4-9-9-4z"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    layers: '<path d="M12 2 2 7l10 5 10-5z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
    clip: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>',
    building: '<path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 12v.01M9 15v.01M9 18v.01"/>',
    receipt: '<path d="M4 2v20l3-2 2 2 3-2 3 2 2-2 3 2V2l-3 2-2-2-3 2-3-2-2 2z"/><path d="M8 8h8M8 12h8"/>',
    refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>', lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
    trend: '<path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
    menu: '<path d="M3 12h18M3 6h18M3 18h18"/>', info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
    play: '<path d="M5 3l14 9-14 9z"/>', tool: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
    scale: '<path d="M12 3v18M5 21h14M3 9l3-6 3 6a3 3 0 0 1-6 0zM15 9l3-6 3 6a3 3 0 0 1-6 0z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    history: '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
    filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>', trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    tag: '<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><path d="M7 7h.01"/>',
    git: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>', mail: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="m22 6-10 7L2 6"/>'
  };
  const ic = (n, cls) => '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (P[n] || P.info) + '</svg>';

  const STATUS = {
    rfq: { draft: ['Nháp', 'slate'], open: ['Đang nhận báo giá', 'blue'], responded: ['Đã đủ phản hồi', 'green'], closed: ['Đã đóng báo giá', 'amber'], awarded: ['Đã trao thầu', 'green'], cancelled: ['Đã hủy', 'slate'] },
    quo: { submitted: ['Đã gửi', 'blue'], revised: ['Đã điều chỉnh', 'violet'], selected: ['Được chọn', 'green'], rejected: ['Không được chọn', 'slate'], withdrawn: ['Đã rút', 'slate'] },
    po: { pending_approval: ['Chờ phê duyệt', 'amber'], approved: ['Chờ NCC xác nhận', 'blue'], rejected: ['Bị từ chối', 'red'], supplier_rejected: ['NCC từ chối', 'red'], supplier_accepted: ['NCC đã xác nhận', 'blue'], in_delivery: ['Đang giao hàng', 'violet'], partially_received: ['Nhận một phần', 'violet'], received: ['Đã nhận đủ', 'green'], invoiced: ['Đã xuất hóa đơn', 'blue'], closed: ['Hoàn tất', 'green'], cancelled: ['Đã hủy', 'slate'] },
    inv: { submitted: ['Đã gửi', 'blue'], pending_review: ['Pending Review', 'amber'], discrepancy: ['Discrepancy', 'red'], verified: ['Verified / Matched', 'green'], payment_authorized: ['Đã duyệt thanh toán', 'violet'], paid: ['Đã thanh toán', 'green'], rejected: ['Bị từ chối', 'slate'] },
    match: { verified: ['Verified', 'green'], discrepancy: ['Discrepancy', 'red'], pending_review: ['Pending Review', 'amber'] },
    case: { open: ['Đang xử lý', 'red'], escalated: ['Chuyển Platform', 'violet'], resolved: ['Đã giải quyết', 'green'], overridden: ['Override', 'amber'], closed_rejected: ['Từ chối hóa đơn', 'slate'] },
    co: { pending: ['Chờ xác minh', 'amber'], verified: ['Đã xác minh', 'green'], rejected: ['Từ chối', 'red'], suspended: ['Tạm khóa', 'slate'] },
    dlv: { preparing: ['Chuẩn bị', 'slate'], shipped: ['Đang giao', 'blue'], delivered: ['Đã giao', 'green'] },
    pay: { authorized: ['Đã duyệt', 'violet'], paid: ['Đã thanh toán', 'green'] },
    invite: { invited: ['Chưa phản hồi', 'amber'], viewed: ['Đã xem', 'slate'], quoted: ['Đã báo giá', 'green'], declined: ['Từ chối', 'slate'] },
    user: { active: ['Hoạt động', 'green'], disabled: ['Vô hiệu', 'slate'] }
  };
  const badge = (kind, status) => { const s = (STATUS[kind] || {})[status] || [status, 'slate']; return '<span class="badge b-' + s[1] + '">' + esc(s[0]) + '</span>'; };
  const ISSUE = { QTY_OVER_RECEIVED: 'Vượt số lượng thực nhận', QTY_OVER_ORDER: 'Vượt số lượng đặt', PRICE_VARIANCE: 'Sai đơn giá', SUPPLIER_MISMATCH: 'Sai nhà cung cấp', PRODUCT_MISMATCH: 'Sai mặt hàng', AMOUNT_MISMATCH: 'Sai tổng tiền', QTY_INVALID: 'Số lượng không hợp lệ' };
  const OWNER = { supplier: 'Nhà cung cấp', receiving: 'Nhân viên nhận hàng (Buyer)', buyer: 'Buyer', platform: 'Platform Manager' };

  function table(cols, rows, o) {
    o = o || {};
    if (!rows.length) return '<div class="empty"><div class="ic">' + ic(o.icon || 'file', 's24') + '</div><div class="bold">' + esc(o.empty || 'Chưa có dữ liệu') + '</div>' + (o.emptyHint ? '<div class="sm mt-1">' + o.emptyHint + '</div>' : '') + '</div>';
    return '<div class="tbl-wrap"><table class="tbl' + (o.compact ? ' compact' : '') + '"><thead><tr>' + cols.map(c => '<th class="' + (c.cls || '') + '">' + (c.h || '') + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr class="' + (o.rowCls ? o.rowCls(r) : '') + (o.href ? ' click' : '') + '"' + (o.href ? ' data-href="' + esc(o.href(r)) + '"' : '') + '>' + cols.map(c => '<td class="' + (c.cls || '') + '">' + c.f(r) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  const kpi = (label, val, o) => { o = o || {}; const tag = o.href ? 'a' : 'div'; return '<' + tag + ' class="card kpi ' + (o.cls || '') + '"' + (o.href ? ' href="' + o.href + '"' : '') + '><div class="ic">' + ic(o.icon || 'chart', 's20') + '</div><div class="lbl">' + esc(label) + '</div><div class="val">' + val + '</div>' + (o.sub ? '<div class="sub">' + o.sub + '</div>' : '') + '</' + tag + '>'; };
  const pageHead = (title, sub, actions) => '<div class="page-h"><div><h1>' + title + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div><div class="row wrap">' + (actions || '') + '</div></div>';
  const banner = (kind, html, icon) => '<div class="banner ' + kind + '">' + ic(icon || (kind === 'bad' ? 'alert' : kind === 'good' ? 'checkc' : kind === 'warn' ? 'alert' : 'info'), 's20') + '<div class="grow">' + html + '</div></div>';
  const card = (title, body, o) => { o = o || {}; return '<div class="card ' + (o.cls || '') + '">' + (title ? '<div class="card-h"><h3>' + title + '</h3><div class="row">' + (o.actions || '') + '</div></div>' : '') + '<div class="card-b ' + (o.flush ? 'flush' : '') + '">' + body + '</div></div>'; };
  const tabs = (items, cur, act) => '<div class="tabs">' + items.map(t => '<button class="tab ' + (t.id === cur ? 'on' : '') + '" data-act="' + act + '" data-id="' + t.id + '">' + esc(t.label) + (t.n != null ? '<span class="n">' + t.n + '</span>' : '') + '</button>').join('') + '</div>';
  const field = (label, inner, hint, cls) => '<div class="field ' + (cls || '') + '"><label>' + label + '</label>' + inner + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
  const link = (href, text) => '<a href="' + href + '">' + esc(text) + '</a>';
  const csv = (name, header, rows) => {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const blob = new Blob(['\ufeff' + [header].concat(rows).map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  };

  /* ------------------------- charts ------------------------- */
  function barChart(o) {
    const W = 640, H = o.h || 240, L = 54, B = 28, T = 12, R = 8, iw = W - L - R, ih = H - T - B;
    const max = Math.max.apply(null, [1].concat(o.series.map(s => Math.max.apply(null, s.values))));
    const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; })();
    const n = o.labels.length, gw = iw / n, bw = Math.min(34, (gw * 0.7) / o.series.length);
    let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img">';
    for (let i = 0; i <= 4; i++) { const y = T + ih - ih * i / 4; s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#E6ECF5"/><text x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="#8A97AE">' + (o.fmt || moneyShort)(nice * i / 4) + '</text>'; }
    o.labels.forEach((lb, i) => {
      const cx = L + gw * i + gw / 2;
      o.series.forEach((se, k) => { const v = se.values[i], h = ih * v / nice, x = cx - (bw * o.series.length) / 2 + bw * k; s += '<rect x="' + x + '" y="' + (T + ih - h) + '" width="' + (bw - 3) + '" height="' + Math.max(h, v ? 2 : 0) + '" rx="4" fill="' + se.color + '"><title>' + esc(se.name + ' · ' + lb + ': ' + (o.fmt || money)(v)) + '</title></rect>'; });
      s += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="11.5" fill="#5B6B86">' + esc(lb) + '</text>';
    });
    return s + '</svg>' + (o.series.length > 1 || o.legend ? '<div class="legend mt-2">' + o.series.map(se => '<span><i style="background:' + se.color + '"></i>' + esc(se.name) + '</span>').join('') + '</div>' : '');
  }
  function donut(parts, size) {
    const total = sum(parts, p => p.value) || 1; size = size || 150; const r = 52, c = 2 * Math.PI * r; let off = 0;
    let s = '<svg viewBox="0 0 140 140" width="' + size + '" height="' + size + '"><circle cx="70" cy="70" r="' + r + '" fill="none" stroke="#EAEFF6" stroke-width="22"/>';
    parts.forEach(p => { const len = c * p.value / total; s += '<circle cx="70" cy="70" r="' + r + '" fill="none" stroke="' + p.color + '" stroke-width="22" stroke-dasharray="' + len + ' ' + (c - len) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 70 70)"><title>' + esc(p.label + ': ' + p.value) + '</title></circle>'; off += len; });
    s += '<text x="70" y="68" text-anchor="middle" font-size="22" font-weight="800" fill="#0A2150">' + total + '</text><text x="70" y="84" text-anchor="middle" font-size="10" fill="#5B6B86">tổng</text></svg>';
    return '<div class="row" style="gap:18px;align-items:center">' + s + '<div class="col" style="gap:6px">' + parts.map(p => '<div class="row sm" style="gap:8px"><i style="width:10px;height:10px;border-radius:3px;background:' + p.color + ';display:inline-block"></i>' + esc(p.label) + ' <b>' + p.value + '</b></div>').join('') + '</div></div>';
  }
  function funnel(rows) {
    const mx = Math.max.apply(null, [1].concat(rows.map(r => r.v)));
    return '<div class="funnel">' + rows.map(r => '<div class="f-row"><span class="muted">' + esc(r.l) + '</span><div><div class="bar" style="width:' + Math.max(3, r.v / mx * 100) + '%"></div></div><b>' + r.v + '</b></div>').join('') + '</div>';
  }
  const monthKey = iso => iso.slice(0, 7);
  function lastMonths(n) { const out = [], d = new Date(); d.setDate(1); for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push({ key: x.getFullYear() + '-' + pad2(x.getMonth() + 1), label: 'T' + (x.getMonth() + 1) }); } return out; }
  Object.assign(App.charts, { barChart: barChart, donut: donut, funnel: funnel, monthKey: monthKey, lastMonths: lastMonths });

  const rfqBadge = r => { if (r.status === 'open') { const x = DB.rfqResponses(r.id); if (x.complete) return badge('rfq', 'responded'); } return badge('rfq', r.status); };
  Object.assign(App.ui, { rfqBadge: rfqBadge, esc: esc, num: num, money: money, moneyShort: moneyShort, date: date, dt: dt, ago: ago, daysLeft: daysLeft, initials: initials, pct: pct, sum: sum, uniq: uniq, ic: ic, badge: badge, table: table, kpi: kpi, pageHead: pageHead, banner: banner, card: card, tabs: tabs, field: field, link: link, csv: csv, STATUS: STATUS, ISSUE: ISSUE, OWNER: OWNER });

  /* ------------------------- session ------------------------- */
  App.uid = () => sessionStorage.getItem('sl.uid');
  App.me = () => { const id = App.uid(); const u = id && DB.find('users', id); if (!u) return null; return Object.assign({}, u, { company: DB.find('companies', u.company_id), side: SLDB.sideOf(u.role) }); };
  App.login = (email, pw) => { const id = DB.svc.login(email, pw); sessionStorage.setItem('sl.uid', id); };
  App.logout = () => { sessionStorage.removeItem('sl.uid'); location.hash = '#/login'; };

  /* ------------------------- modal / toast ------------------------- */
  App.modal = function (o) {
    App.closeModal();
    const el = document.createElement('div'); el.className = 'overlay'; el.id = 'modal-root';
    el.innerHTML = '<div class="modal ' + (o.size || '') + '" role="dialog" aria-modal="true"><div class="modal-h"><h2>' + o.title + '</h2><button class="icon-btn" data-act="closeModal" aria-label="Đóng">' + ic('x') + '</button></div><div class="modal-b">' + o.body + '</div>' + (o.footer ? '<div class="modal-f">' + o.footer + '</div>' : '') + '</div>';
    el.addEventListener('mousedown', e => { if (e.target === el) App.closeModal(); });
    document.body.appendChild(el);
    const f = el.querySelector('input:not([readonly]):not([type=hidden]),textarea,select'); if (f) setTimeout(() => f.focus(), 30);
    return el;
  };
  App.closeModal = () => { const m = document.getElementById('modal-root'); if (m) m.remove(); };
  App.toast = function (msg, kind) {
    let box = document.querySelector('.toasts'); if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.innerHTML = ic(kind === 'err' ? 'alert' : 'checkc', 's20') + '<div>' + esc(msg) + '</div>'; box.appendChild(t);
    setTimeout(() => t.remove(), kind === 'err' ? 6500 : 3800);
  };
  App.confirm = function (title, text, okLabel, fn, danger) {
    App.modal({ title: title, body: '<p>' + text + '</p>', footer: '<button class="btn outline" data-act="closeModal">Hủy</button><button class="btn ' + (danger ? 'danger' : '') + '" id="cf-ok">' + esc(okLabel || 'Xác nhận') + '</button>' });
    document.getElementById('cf-ok').onclick = () => { App.closeModal(); run(fn); };
  };
  function run(fn) { try { const r = fn(); return r; } catch (e) { console.error(e); App.toast(e.message || String(e), 'err'); } }
  App.run = run;
  App.do = function (fn, okMsg, after) { try { const r = fn(); if (okMsg) App.toast(okMsg, 'ok'); App.closeModal(); if (after) after(r); App.refresh(); return r; } catch (e) { console.error(e); const m = document.getElementById('modal-err'); if (m) m.textContent = e.message; App.toast(e.message || String(e), 'err'); } };

  /* ------------------------- router ------------------------- */
  App.route = (pattern, fn, o) => App.routes.push(Object.assign({ pattern: pattern, keys: [], re: null, fn: fn }, o || {}));
  function compile(r) { const keys = []; const re = new RegExp('^' + r.pattern.replace(/:[a-zA-Z]+/g, m => { keys.push(m.slice(1)); return '([^/]+)'; }) + '/?$'); r.keys = keys; r.re = re; }
  App.parse = function () {
    const h = location.hash.replace(/^#/, '') || '/dashboard'; const [path, qs] = h.split('?');
    const q = {}; (qs || '').split('&').filter(Boolean).forEach(p => { const [k, v] = p.split('='); q[decodeURIComponent(k)] = decodeURIComponent(v || ''); });
    return { path: path, q: q };
  };
  App.nav = href => { if (location.hash === href) App.refresh(); else location.hash = href; };

  const NAV = {
    buyer: [['Tổng quan', [['/dashboard', 'home', 'Dashboard']]], ['Mua hàng', [['/suppliers', 'search', 'Tìm nhà cung cấp'], ['/catalogue', 'layers', 'Danh mục sản phẩm'], ['/rfqs', 'clip', 'My RFQs & Báo giá'], ['/pos', 'file', 'Đơn mua hàng (PO)'], ['/receiving', 'truck', 'Nhận hàng (GRN)']]], ['Đối soát & Thanh toán', [['/invoices', 'scale', 'Hóa đơn & 3-Way Match'], ['/cases', 'alert', 'Xử lý sai lệch'], ['/payments', 'dollar', 'Thanh toán']]], ['Quản lý', [['/team', 'users', 'Nhân sự'], ['/profile', 'building', 'Hồ sơ doanh nghiệp']]]],
    supplier: [['Tổng quan', [['/dashboard', 'home', 'Dashboard']]], ['Bán hàng', [['/rfqs', 'clip', 'RFQ Inbox'], ['/quotes', 'tag', 'Báo giá của tôi'], ['/pos', 'file', 'Đơn hàng (PO)'], ['/products', 'box', 'Danh mục sản phẩm']]], ['Hóa đơn & Thanh toán', [['/invoices', 'receipt', 'Hóa đơn'], ['/cases', 'alert', 'Sai lệch cần xử lý'], ['/payments', 'dollar', 'Thanh toán']]], ['Quản lý', [['/performance', 'trend', 'Hiệu suất NCC'], ['/team', 'users', 'Nhân sự'], ['/profile', 'building', 'Hồ sơ doanh nghiệp']]]],
    admin: [['Tổng quan', [['/dashboard', 'home', 'Management Dashboard']]], ['Vận hành', [['/verification', 'shield', 'Xác minh doanh nghiệp'], ['/companies', 'building', 'Doanh nghiệp'], ['/users', 'users', 'Người dùng & quyền']]], ['Giao dịch', [['/rfqs', 'clip', 'RFQ'], ['/pos', 'file', 'PO & giao dịch'], ['/invoices', 'scale', 'Hóa đơn & Matching'], ['/cases', 'alert', 'Sai lệch & tranh chấp']]], ['Tài chính & Báo cáo', [['/revenue', 'dollar', 'Doanh thu & phí'], ['/reports', 'chart', 'Báo cáo quản trị'], ['/audit', 'history', 'Nhật ký kiểm toán']]], ['Hệ thống', [['/settings', 'sliders', 'Cấu hình & dữ liệu'], ['/acceptance', 'checkc', 'Nghiệm thu E2E']]]]
  };

  function navCounts(me) {
    const c = {};
    const cid = me.company_id;
    if (me.side === 'buyer') {
      c['/pos'] = DB.where('purchase_orders', p => p.buyer_id === cid && p.status === 'pending_approval').length;
      c['/cases'] = DB.where('discrepancy_cases', k => k.buyer_id === cid && ['open', 'escalated'].indexOf(k.status) >= 0).length;
      c['/invoices'] = DB.where('invoices', i => DB.find('purchase_orders', i.po_id).buyer_id === cid && i.status === 'verified').length;
    } else if (me.side === 'supplier') {
      c['/pos'] = DB.where('purchase_orders', p => p.supplier_id === cid && p.status === 'approved').length;
      c['/cases'] = DB.where('discrepancy_cases', k => k.supplier_id === cid && k.status === 'open' && k.owner_role === 'supplier').length;
      c['/rfqs'] = DB.where('rfq_invites', i => i.supplier_id === cid && ['invited', 'viewed'].indexOf(i.status) >= 0 && DB.find('rfqs', i.rfq_id).status === 'open').length;
    } else {
      c['/verification'] = DB.where('companies', k => k.status === 'pending').length;
      c['/cases'] = DB.where('discrepancy_cases', k => k.status === 'escalated').length;
    }
    return c;
  }

  function shell(me, title, html, path) {
    const cnt = navCounts(me); const hot = { '/cases': 1, '/pos': 1, '/verification': 1, '/rfqs': 1, '/invoices': 1 };
    const nav = NAV[me.side].map(sec => (sec[0] === 'Tổng quan' ? '' : '<div class="nav-sec">' + sec[0] + '</div>') + sec[1].filter(i => !(i[0] === '/team' && me.role !== 'buyer_approver' && me.role !== 'supplier_sales')).map(i => '<a href="#' + i[0] + '" class="' + (path === i[0] || (path.indexOf(i[0] + '/') === 0 && i[0] !== '/dashboard') ? 'on' : '') + '">' + ic(i[1]) + '<span>' + i[2] + '</span>' + (cnt[i[0]] ? '<span class="cnt ' + (hot[i[0]] ? 'hot' : '') + '">' + cnt[i[0]] + '</span>' : '') + '</a>').join('')).join('');
    const unread = DB.unreadCount(me);
    return '<div class="app"><aside class="sidebar" id="sidebar"><a class="brand" href="index.html"><span class="logo-mark">' + logoSvg() + '</span><span>SupplyLink<small>B2B Procurement</small></span></a>' +
      '<div class="role-chip"><div class="t">' + (me.side === 'buyer' ? 'Buyer Portal' : me.side === 'supplier' ? 'Supplier Portal' : 'Admin Portal') + '</div><div class="n">' + esc(me.company.name) + '</div><div class="xs" style="color:#8FA6CF;margin-top:2px">' + esc(SLDB.ROLE_LABEL[me.role]) + '</div></div>' +
      '<nav class="nav">' + nav + '</nav><div style="margin-top:auto;padding:14px 16px;font-size:11.5px;color:#6F87B5">SupplyLink B2B · RFQ-to-Pay<br>Dữ liệu demo lưu trong trình duyệt</div></aside>' +
      '<div class="main"><header class="topbar"><button class="icon-btn menu-btn" data-act="menu" aria-label="Menu">' + ic('menu') + '</button><div class="crumb">' + esc(title) + '</div><div class="grow"></div>' +
      '<div class="search hide-sm" style="width:260px">' + ic('search', 's14') + '<input id="gsearch" placeholder="Tìm mã RFQ / PO / INV / CASE…" aria-label="Tìm kiếm"></div>' +
      '<div style="position:relative"><button class="icon-btn" data-act="bell" aria-label="Thông báo">' + ic('bell') + (unread ? '<span class="dot">' + unread + '</span>' : '') + '</button><div id="bell-pop"></div></div>' +
      '<div style="position:relative"><div class="user-pill" data-act="userMenu"><span class="avatar">' + esc(initials(me.name)) + '</span><span class="hide-sm"><b class="sm">' + esc(me.name) + '</b></span></div><div id="user-pop"></div></div></header>' +
      '<main class="content" id="view">' + (me.company.status === 'pending' && me.side !== 'admin' ? banner('warn', '<b>Doanh nghiệp của bạn đang chờ Platform Manager xác minh.</b> Bạn có thể xem dữ liệu và hoàn thiện hồ sơ, nhưng chưa thể tạo giao dịch cho đến khi được xác minh.') : '') + html + '</main></div></div>';
  }
  const logoSvg = () => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h10a3 3 0 0 1 0 6H8"/><path d="M20 16H10a3 3 0 0 1 0-6h6"/></svg>';
  App.logoSvg = logoSvg;

  App.refresh = function () {
    if (document.getElementById('modal-root') && App._noRefreshWhileModal) return;
    const sy = window.scrollY; render(); window.scrollTo(0, sy);
  };
  function render() {
    App.routes.forEach(r => { if (!r.re) compile(r); });
    const { path, q } = App.parse();
    const me = App.me();
    const root = document.getElementById('root');
    if (path === '/login' || !me) {
      if (!me && path !== '/login') { location.hash = '#/login' + (path ? '?next=' + encodeURIComponent(location.hash.slice(1)) : ''); return; }
      if (me && path === '/login') { location.hash = '#/dashboard'; return; }
      root.innerHTML = App.views.login(q); document.title = 'Đăng nhập · SupplyLink B2B'; return;
    }
    let route = null, params = {};
    for (const r of App.routes) { const m = r.re.exec(path); if (m) { route = r; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); break; } }
    let title = 'Không tìm thấy', html;
    try {
      if (!route) html = card('', '<div class="empty"><div class="ic">' + ic('search', 's24') + '</div><div class="bold">Không tìm thấy trang</div><div class="sm mt-2"><a href="#/dashboard">Về Dashboard</a></div></div>');
      else if (route.roles && route.roles.indexOf(me.side) < 0 && route.roles.indexOf(me.role) < 0) { title = 'Không có quyền'; html = banner('bad', '<b>Vai trò của bạn không được truy cập trang này.</b>') + '<a class="btn outline" href="#/dashboard">Về Dashboard</a>'; }
      else { const res = route.fn(params, q, me); title = res.title || route.title || ''; html = res.html; App._after = res.after || null; }
    } catch (e) { console.error(e); html = banner('bad', '<b>Có lỗi khi hiển thị trang:</b> ' + esc(e.message)); }
    root.innerHTML = shell(me, title, html, path === '' ? '/dashboard' : path);
    document.title = title.replace(/<[^>]+>/g, '') + ' · SupplyLink B2B';
    const gs = document.getElementById('gsearch');
    if (gs) gs.addEventListener('keydown', e => { if (e.key === 'Enter') globalSearch(gs.value); });
    if (App._after) { try { App._after(); } catch (e) { console.error(e); } }
    document.getElementById('sidebar').addEventListener('click', e => { if (e.target.closest('a')) document.getElementById('sidebar').classList.remove('open'); });
  }
  function globalSearch(v) {
    v = v.trim().toUpperCase(); if (!v) return;
    const tryT = [['rfqs', 'rfq'], ['purchase_orders', 'po'], ['invoices', 'invoice'], ['discrepancy_cases', 'case']];
    for (const [t, r] of tryT) { const x = DB.all(t).find(y => y.id.toUpperCase() === v || y.id.toUpperCase().endsWith(v)); if (x) { location.hash = '#/' + r + '/' + x.id; return; } }
    App.toast('Không tìm thấy chứng từ "' + v + '"', 'err');
  }

  /* ------------------------- events ------------------------- */
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-act]');
    if (a && App.act[a.dataset.act]) { e.preventDefault(); run(() => App.act[a.dataset.act](a.dataset, a, e)); return; }
    const row = e.target.closest('tr[data-href]');
    if (row && !e.target.closest('a,button,input,select,label')) { location.hash = row.dataset.href; return; }
    if (!e.target.closest('#bell-pop,#user-pop,[data-act=bell],[data-act=userMenu]')) { const b = document.getElementById('bell-pop'); if (b) b.innerHTML = ''; const u = document.getElementById('user-pop'); if (u) u.innerHTML = ''; }
  });
  document.addEventListener('submit', e => {
    const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault();
    const fn = App.form[f.dataset.form]; if (!fn) return;
    const d = {}; new FormData(f).forEach((v, k) => { if (k.slice(-2) === '[]') { (d[k] = d[k] || []).push(v); } else d[k] = v; });
    try { fn(d, f, e); } catch (err) { console.error(err); const m = document.getElementById('modal-err'); if (m) m.textContent = err.message; App.toast(err.message || String(err), 'err'); }
  });
  document.addEventListener('change', e => { const t = e.target.closest('[data-change]'); if (t && App.change[t.dataset.change]) run(() => App.change[t.dataset.change](t, e)); });
  document.addEventListener('input', e => { const t = e.target.closest('[data-input]'); if (t && App.change[t.dataset.input]) run(() => App.change[t.dataset.input](t, e)); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') App.closeModal(); });
  window.addEventListener('hashchange', () => { App.closeModal(); window.scrollTo(0, 0); render(); });
  window.addEventListener('storage', e => { if (e.key === 'supplylink.db.v2') { DB.reload(); if (!document.getElementById('modal-root')) render(); } });

  App.act.closeModal = () => App.closeModal();
  App.act.menu = () => document.getElementById('sidebar').classList.toggle('open');
  App.act.bell = () => {
    const me = App.me(), pop = document.getElementById('bell-pop'); if (pop.innerHTML) { pop.innerHTML = ''; return; }
    const list = DB.notificationsFor(me).slice(0, 7);
    pop.innerHTML = '<div class="pop"><div class="card-h"><b>Thông báo</b><a href="#/notifications" class="sm">Xem tất cả</a></div>' + (list.length ? list.map(n => ntfRow(n, me)).join('') : '<div class="empty">Chưa có thông báo</div>') + '</div>';
  };
  function ntfRow(n, me) { const un = n.read_by.indexOf(me.id) < 0; return '<a class="ntf ' + (un ? 'unread' : '') + '" href="' + (n.link || '#/notifications') + '" data-act="readNtf" data-id="' + n.id + '"><span class="p"></span><div class="grow"><div class="sm bold">' + esc(n.title) + '</div>' + (n.body ? '<div class="xs muted">' + esc(n.body) + '</div>' : '') + '<div class="xs faint mt-1">' + ago(n.at) + '</div></div></a>'; }
  App.ntfRow = ntfRow;
  App.act.readNtf = (d, el) => {
    DB.svc.markRead(App.uid(), d.id);
    const b = document.getElementById('bell-pop'); if (b) b.innerHTML = '';
    const h = el.getAttribute('href');
    if (h && h.indexOf('#/') === 0) { if (location.hash === h) render(); else location.hash = h; } else render();
  };
  App.act.markAllRead = () => { DB.svc.markRead(App.uid()); App.refresh(); };
  App.act.userMenu = () => {
    const me = App.me(), pop = document.getElementById('user-pop'); if (pop.innerHTML) { pop.innerHTML = ''; return; }
    const accs = [['purchaser@tanthinh.vn', 'Buyer · Nhân viên mua hàng'], ['manager@tanthinh.vn', 'Buyer · Quản lý phê duyệt'], ['warehouse@tanthinh.vn', 'Buyer · Nhân viên nhận hàng'], ['sales@minhlong.vn', 'Supplier · Minh Long'], ['sales@safetyfirst.vn', 'Supplier · Safety First'], ['sales@demo01.supplylink.demo', 'Demo Supplier 01 (Đã báo giá)'], ['sales@demo05.supplylink.demo', 'Demo Supplier 05 (Pending RFQ-001)'], ['admin@supplylink.vn', 'Admin · Platform Manager']];
    pop.innerHTML = '<div class="pop" style="width:300px"><div style="padding:14px 16px;border-bottom:1px solid var(--line)"><b>' + esc(me.name) + '</b><div class="xs muted">' + esc(me.email) + '</div><div class="xs muted">' + esc(SLDB.ROLE_LABEL[me.role]) + '</div></div><div style="padding:8px 8px 4px" class="xs faint">&nbsp;ĐỔI VAI TRÒ NHANH (DEMO)</div>' + accs.filter(a => a[0] !== me.email).map(a => '<a class="ntf" href="#" data-act="switchUser" data-email="' + a[0] + '"><div class="grow"><div class="sm bold">' + a[1] + '</div><div class="xs muted">' + a[0] + '</div></div></a>').join('') + '<a class="ntf" href="#" data-act="logout">' + ic('logout', 's14') + ' <b class="sm">Đăng xuất</b></a></div>';
  };
  App.act.switchUser = d => { App.login(d.email, 'demo123'); location.hash = '#/dashboard'; render(); };
  App.act.logout = () => App.logout();
  App.act.goto = d => { location.hash = d.href; };

  App.start = function () {
    const sp = new URLSearchParams(location.search);
    const demo = sp.get('demo');
    const to = sp.get('to');
    if (demo) {
      try {
        App.login(demo, 'demo123');
        const targetHash = to || location.hash || '#/dashboard';
        history.replaceState(null, '', location.pathname + targetHash);
      } catch (e) { console.warn('Demo login failed:', e.message); }
    }
    if (!location.hash) location.hash = App.uid() ? '#/dashboard' : '#/login';
    render();
  };
})();
