/* SupplyLink B2B — Portal-specific views: Dashboards, Catalogue, Supplier, Admin & MIS Reports */
(function () {
  'use strict';
  const App = window.App, DB = App.db, svc = App.svc, U = App.ui, C = App.charts, S = App.scope, SLDB = window.SupplyLinkDB;
  const { esc, num, money, moneyShort, date, dt, ago, ic, badge, table, kpi, pageHead, banner, card, tabs, field, ISSUE, OWNER, sum, pct } = U;
  const formModal = App.formModal;
  const hid = (n, v) => '<input type="hidden" name="' + n + '" value="' + esc(v) + '">';
  const nm = id => esc(DB.name(id));
  const byDate = f => (a, b) => (a[f] < b[f] ? 1 : -1);
  const PO_ACTIVE = ['approved', 'supplier_accepted', 'in_delivery', 'partially_received', 'received', 'invoiced', 'closed'];
  const tabAct = (name, key) => { App.act[name] = d => { App.state[key] = d.id; App.refresh(); }; };

  /* ======================= DASHBOARD ======================= */
  App.route('/dashboard', (p, q, me) => {
    if (me.side === 'buyer') return buyerDash(me);
    if (me.side === 'supplier') return supplierDash(me);
    return adminDash(me);
  });

  function actionItem(icon, title, sub, href, btnLabel, cls) {
    return '<div class="row between" style="padding:11px 16px;border-bottom:1px solid #EEF2F8">' +
      '<div class="row grow" style="min-width:0"><span class="icon-btn" style="pointer-events:none;background:var(--blue-50);color:var(--blue-600);border-color:var(--blue-100)">' + ic(icon) + '</span>' +
      '<div class="grow" style="min-width:0"><div class="bold sm">' + title + '</div><div class="xs muted">' + sub + '</div></div></div>' +
      '<a class="btn sm ' + (cls || 'outline') + '" href="' + href + '">' + esc(btnLabel) + '</a></div>';
  }

  function buyerDash(me) {
    const rfqs = S.rfqs(me), pos = S.pos(me), invs = S.invoices(me), cases = S.cases(me);
    const openRfqs = rfqs.filter(r => r.status === 'open');
    const waitApprove = pos.filter(p => p.status === 'pending_approval');
    const readyPay = invs.filter(i => ['verified', 'payment_authorized'].indexOf(i.status) >= 0);
    const openCases = cases.filter(c => ['open', 'escalated'].indexOf(c.status) >= 0);
    const paidTotal = sum(invs.filter(i => i.status === 'paid'), i => i.total);

    const tasks = [];
    if (me.role === 'buyer_approver') {
      waitApprove.forEach(p => tasks.push(actionItem('checkc', 'Phê duyệt PO ' + esc(p.id), nm(p.supplier_id) + ' · ' + money(p.total) + (p.created_by === me.id ? ' (cần Quản lý khác duyệt)' : ''), '#/po/' + p.id, 'Xem & duyệt', p.created_by === me.id ? 'outline' : '')));
      readyPay.forEach(i => tasks.push(actionItem('dollar', 'Hóa đơn ' + esc(i.id) + ' sẵn sàng thanh toán', nm(i.supplier_id) + ' · ' + money(i.total), '#/invoice/' + i.id, 'Thanh toán', 'success')));
    }
    if (me.role === 'buyer_receiving' || me.role === 'buyer_approver') {
      pos.filter(p => ['in_delivery', 'partially_received'].indexOf(p.status) >= 0).forEach(p => tasks.push(actionItem('truck', 'Nhận hàng & lập GRN cho ' + esc(p.id), nm(p.supplier_id) + ' · ' + money(p.total), '#/po/' + p.id, 'Lập GRN', '')));
    }
    if (me.role === 'buyer_purchaser' || me.role === 'buyer_approver') {
      openRfqs.filter(r => DB.where('quotations', x => x.rfq_id === r.id && x.status !== 'withdrawn').length > 0).forEach(r => {
        const resp = DB.rfqResponses(r.id);
        tasks.push(actionItem('scale', 'Received Quotations: ' + esc(r.id), esc(r.title) + ' · ' + resp.quoted + '/' + resp.invited + ' báo giá (' + resp.pending + ' chờ)', '#/rfq/' + r.id, 'So sánh báo giá', r.id === 'RFQ-2026-001' ? '' : 'outline'));
      });
    }
    openCases.forEach(c => tasks.push(actionItem('alert', 'Discrepancy Case ' + esc(c.id), esc(ISSUE[c.type] || c.type) + ' · Phụ trách: ' + esc(OWNER[c.owner_role]), '#/case/' + c.id, 'Xem case', 'outline')));

    const months = C.lastMonths(6);
    const spendSeries = months.map(m => sum(pos.filter(p => PO_ACTIVE.indexOf(p.status) >= 0 && C.monthKey(p.created_at) === m.key), p => p.total));
    const chartHtml = C.barChart({ labels: months.map(m => m.label), series: [{ name: 'Giá trị PO (₫)', color: '#1D5FD1', values: spendSeries }] });

    const kpis = '<div class="grid g4 mb-4">' +
      kpi('RFQ đang mở', openRfqs.length, { icon: 'clip', sub: rfqs.length + ' tổng RFQ', href: '#/rfqs' }) +
      kpi('PO chờ phê duyệt', waitApprove.length, { icon: 'file', sub: pos.filter(p => PO_ACTIVE.indexOf(p.status) >= 0).length + ' PO đang hiệu lực', cls: waitApprove.length ? 'warn' : '', href: '#/pos' }) +
      kpi('Hóa đơn chờ TT', readyPay.length, { icon: 'dollar', sub: 'Đã TT: ' + moneyShort(paidTotal), cls: readyPay.length ? 'good' : '', href: '#/payments' }) +
      kpi('Sai lệch đang mở', openCases.length, { icon: 'alert', sub: cases.length + ' tổng case', cls: openCases.length ? 'bad' : '', href: '#/cases' }) +
      '</div>';

    const recentPos = table([
      { h: 'PO', f: p => '<a class="mono bold" href="#/po/' + p.id + '">' + p.id + '</a>' },
      { h: 'Nhà cung cấp', f: p => nm(p.supplier_id) },
      { h: 'Giá trị', cls: 'r', f: p => '<b>' + money(p.total) + '</b>' },
      { h: 'Trạng thái', f: p => badge('po', p.status) }
    ], pos.slice().sort(byDate('created_at')).slice(0, 5), { compact: true, href: p => '#/po/' + p.id, empty: 'Chưa có PO' });

    const recentRfqs = table([
      { h: 'RFQ', f: r => '<a class="mono bold" href="#/rfq/' + r.id + '">' + r.id + '</a>' },
      { h: 'Tiêu đề', f: r => esc(r.title) },
      { h: 'Báo giá', cls: 'c', f: r => DB.where('quotations', q => q.rfq_id === r.id && q.status !== 'withdrawn').length },
      { h: 'Trạng thái', f: r => badge('rfq', r.status) }
    ], rfqs.slice().sort(byDate('created_at')).slice(0, 5), { compact: true, href: r => '#/rfq/' + r.id, empty: 'Chưa có RFQ' });

    const acts = '<a class="btn outline" href="#/suppliers">' + ic('search') + ' Tìm nhà cung cấp</a>' + (me.role !== 'buyer_receiving' ? '<a class="btn" href="#/rfq/new">' + ic('plus') + ' Tạo RFQ mới</a>' : '');
    return {
      title: 'Buyer Dashboard',
      html: pageHead('Buyer Portal · ' + esc(me.company.name), 'Vai trò: ' + esc(SLDB.ROLE_LABEL[me.role]) + ' · Supplier Discovery → RFQ → Multi-Supplier Quotation → PO → GRN → 3-Way Matching', acts) +
        kpis +
        '<div class="grid g-main"><div class="col" style="gap:16px">' +
        card('Chi tiêu mua hàng 6 tháng gần nhất', chartHtml) +
        card('Đơn mua hàng gần đây', recentPos, { flush: true, actions: '<a class="sm" href="#/pos">Xem tất cả →</a>' }) +
        '</div><div class="col" style="gap:16px">' +
        card('Việc cần làm ngay (' + tasks.length + ')', tasks.length ? tasks.slice(0, 6).join('') : '<div class="empty"><div class="ic">' + ic('checkc', 's24') + '</div><div class="bold">Không có tác vụ tồn đọng</div></div>', { flush: true }) +
        card('RFQ gần đây', recentRfqs, { flush: true, actions: '<a class="sm" href="#/rfqs">Xem tất cả →</a>' }) +
        '</div></div>'
    };
  }

  function supplierDash(me) {
    const rfqs = S.rfqs(me), pos = S.pos(me), invs = S.invoices(me), cases = S.cases(me), pays = S.payments(me);
    const waitQuote = rfqs.filter(r => r.status === 'open' && !DB.where('quotations', q => q.rfq_id === r.id && q.supplier_id === me.company_id && q.status !== 'withdrawn').length);
    const waitAck = pos.filter(p => p.status === 'approved');
    const myCases = cases.filter(c => c.status === 'open' && c.owner_role === 'supplier');
    const paidAmt = sum(pays.filter(x => x.status === 'paid'), x => x.amount);
    const st = DB.supplierStats(me.company_id);

    const tasks = [];
    myCases.forEach(c => tasks.push(actionItem('alert', 'Sai lệch hóa đơn ' + esc(c.invoice_id), esc(ISSUE[c.type] || c.type) + ' · Cần chỉnh hóa đơn', '#/case/' + c.id, 'Xử lý ngay', 'danger')));
    waitAck.forEach(p => tasks.push(actionItem('file', 'Xác nhận đơn hàng ' + esc(p.id), nm(p.buyer_id) + ' · ' + money(p.total), '#/po/' + p.id, 'Xác nhận PO', '')));
    waitQuote.forEach(r => tasks.push(actionItem('clip', 'RFQ mới chờ báo giá: ' + esc(r.id), esc(r.title) + ' · Hạn ' + date(r.deadline), '#/rfq/' + r.id, 'Gửi báo giá', '')));
    pos.filter(p => p.status === 'supplier_accepted').forEach(p => tasks.push(actionItem('truck', 'Tạo phiếu giao cho ' + esc(p.id), nm(p.buyer_id) + ' · ' + money(p.total), '#/po/' + p.id, 'Giao hàng', 'outline')));

    const months = C.lastMonths(6);
    const revVals = months.map(m => sum(pays.filter(x => x.status === 'paid' && C.monthKey(x.paid_at) === m.key), x => x.amount));
    const feeVals = months.map(m => sum(pays.filter(x => x.status === 'paid' && C.monthKey(x.paid_at) === m.key), x => x.fee_amount));
    const chartHtml = C.barChart({ labels: months.map(m => m.label), series: [{ name: 'Doanh thu đã thu (₫)', color: '#1D5FD1', values: revVals }, { name: 'Phí nền tảng (₫)', color: '#94A3B8', values: feeVals }] });

    const kpis = '<div class="grid g4 mb-4">' +
      kpi('RFQ chờ báo giá', waitQuote.length, { icon: 'clip', sub: rfqs.length + ' RFQ được mời', cls: waitQuote.length ? 'warn' : '', href: '#/rfqs' }) +
      kpi('PO chờ xác nhận', waitAck.length, { icon: 'file', sub: pos.length + ' tổng PO', cls: waitAck.length ? 'warn' : '', href: '#/pos' }) +
      kpi('Doanh thu đã thu', moneyShort(paidAmt), { icon: 'dollar', sub: invs.filter(i => i.status === 'paid').length + ' hóa đơn đã TT', cls: 'good', href: '#/payments' }) +
      kpi('Điểm hiệu suất NCC', st.score != null ? st.score + '/100' : '—', { icon: 'trend', sub: st.rating ? '★ ' + st.rating.toFixed(1) + ' (' + st.ratingCount + ' đánh giá)' : 'Chưa có đánh giá', href: '#/performance' }) +
      '</div>';

    const recentPos = table([
      { h: 'PO', f: p => '<a class="mono bold" href="#/po/' + p.id + '">' + p.id + '</a>' },
      { h: 'Buyer', f: p => nm(p.buyer_id) },
      { h: 'Giá trị', cls: 'r', f: p => '<b>' + money(p.total) + '</b>' },
      { h: 'Trạng thái', f: p => badge('po', p.status) }
    ], pos.slice().sort(byDate('created_at')).slice(0, 6), { compact: true, href: p => '#/po/' + p.id, empty: 'Chưa có đơn hàng' });

    return {
      title: 'Supplier Dashboard',
      html: pageHead('Supplier Portal · ' + esc(me.company.name), (me.company.premium ? '<span class="badge b-violet">Verified Premium</span> · ' : '') + 'Nhận RFQ, gửi báo giá, giao hàng và đối chiếu hóa đơn', '<a class="btn" href="#/rfqs">' + ic('clip') + ' Xem RFQ mới</a><a class="btn outline" href="#/products">' + ic('box') + ' Sản phẩm</a>') +
        kpis +
        '<div class="grid g-main"><div class="col" style="gap:16px">' +
        card('Doanh thu & phí nền tảng 6 tháng', chartHtml) +
        card('Đơn hàng gần đây', recentPos, { flush: true, actions: '<a class="sm" href="#/pos">Xem tất cả →</a>' }) +
        '</div><div class="col" style="gap:16px">' +
        card('Việc cần xử lý (' + tasks.length + ')', tasks.length ? tasks.slice(0, 7).join('') : '<div class="empty"><div class="ic">' + ic('checkc', 's24') + '</div><div class="bold">Không có việc tồn đọng</div></div>', { flush: true }) +
        '</div></div>'
    };
  }

  function adminDash(me) {
    const rfqs = DB.all('rfqs'), quotes = DB.where('quotations', q => q.status !== 'withdrawn'), pos = DB.all('purchase_orders');
    const invs = DB.all('invoices'), cases = DB.all('discrepancy_cases'), pays = DB.all('payments');
    const buyers = DB.where('companies', c => c.type === 'buyer' && c.status === 'verified');
    const sups = DB.where('companies', c => c.type === 'supplier' && c.status === 'verified');
    const pendingCos = DB.where('companies', c => c.status === 'pending');
    const activePOs = pos.filter(p => PO_ACTIVE.indexOf(p.status) >= 0);
    const totalGMV = sum(activePOs, p => p.total);
    const completedTx = pos.filter(p => p.status === 'closed').length;
    const pendingInvs = invs.filter(i => ['submitted', 'pending_review', 'discrepancy', 'verified', 'payment_authorized'].indexOf(i.status) >= 0);
    const openCases = cases.filter(c => ['open', 'escalated'].indexOf(c.status) >= 0);
    const commRev = sum(pays, x => x.fee_amount);
    const premMRR = sups.filter(s => s.premium).length * DB.settings().premium_fee_month;
    const rfqAwarded = rfqs.filter(r => r.status === 'awarded').length;
    const convRate = pct(rfqAwarded, rfqs.filter(r => r.status !== 'draft').length);

    const kpis = '<div class="grid g4 mb-4">' +
      kpi('Tổng RFQ / Tỷ lệ chuyển đổi', rfqs.length + ' <span class="sm muted">(' + convRate + '% thành PO)</span>', { icon: 'clip', sub: quotes.length + ' báo giá đã nhận', href: '#/rfqs' }) +
      kpi('DN hoạt động / Chờ duyệt', (buyers.length + sups.length) + ' <span class="sm muted">(' + buyers.length + 'B · ' + sups.length + 'S)</span>', { icon: 'building', sub: pendingCos.length + ' hồ sơ chờ xác minh', cls: pendingCos.length ? 'warn' : '', href: '#/verification' }) +
      kpi('Tổng giá trị PO (GMV)', moneyShort(totalGMV), { icon: 'trend', sub: completedTx + ' giao dịch hoàn tất · ' + activePOs.length + ' PO hiệu lực', cls: 'good', href: '#/pos' }) +
      kpi('Doanh thu phí nền tảng', moneyShort(commRev + premMRR), { icon: 'dollar', sub: 'Hoa hồng: ' + moneyShort(commRev) + ' + Premium: ' + moneyShort(premMRR) + '/th', href: '#/revenue' }) +
      '</div><div class="grid g4 mb-4">' +
      kpi('Hóa đơn đang xử lý', pendingInvs.length, { icon: 'receipt', sub: invs.filter(i => i.status === 'paid').length + ' đã thanh toán', href: '#/invoices' }) +
      kpi('Discrepancy Cases', openCases.length + ' mở', { icon: 'alert', sub: cases.length + ' tổng case đã tạo', cls: openCases.length ? 'bad' : 'good', href: '#/cases' }) +
      kpi('Tỷ lệ khớp lần đầu', pct(invs.filter(i => !cases.some(c => c.invoice_id === i.id) && i.status !== 'pending_review').length, invs.length) + '%', { icon: 'scale', sub: DB.all('matching_runs').length + ' lần đối chiếu đã chạy', href: '#/invoices' }) +
      kpi('Nhật ký kiểm toán', DB.all('audit_log').length, { icon: 'history', sub: DB.all('revisions').length + ' phiên bản chứng từ', href: '#/audit' }) +
      '</div>';

    const months = C.lastMonths(6);
    const gmvVals = months.map(m => sum(activePOs.filter(p => C.monthKey(p.created_at) === m.key), p => p.total));
    const commVals = months.map(m => sum(pays.filter(x => x.paid_at && C.monthKey(x.paid_at) === m.key), x => x.fee_amount));
    const funnelHtml = C.funnel([
      { l: 'RFQ phát hành', v: rfqs.filter(r => r.status !== 'draft').length },
      { l: 'Có báo giá', v: rfqs.filter(r => DB.where('quotations', q => q.rfq_id === r.id).length > 0).length },
      { l: 'PO đã duyệt', v: activePOs.length },
      { l: 'Có GRN', v: activePOs.filter(p => DB.where('grns', g => g.po_id === p.id).length > 0).length },
      { l: 'Hóa đơn Verified', v: invs.filter(i => ['verified', 'payment_authorized', 'paid'].indexOf(i.status) >= 0).length },
      { l: 'Đã thanh toán', v: invs.filter(i => i.status === 'paid').length }
    ]);
    const donutHtml = C.donut([
      { label: 'Đã TT / Verified', value: invs.filter(i => ['verified', 'payment_authorized', 'paid'].indexOf(i.status) >= 0).length, color: '#0E9F6E' },
      { label: 'Discrepancy', value: invs.filter(i => i.status === 'discrepancy').length, color: '#D92D20' },
      { label: 'Pending Review', value: invs.filter(i => ['submitted', 'pending_review'].indexOf(i.status) >= 0).length, color: '#D97706' }
    ]);
    const supRows = sups.map(s => Object.assign({ co: s }, DB.supplierStats(s.id))).sort((a, b) => (b.gmv - a.gmv));
    const supTbl = table([
      { h: 'Nhà cung cấp', f: r => '<b>' + esc(r.co.name) + '</b>' + (r.co.premium ? ' <span class="badge b-violet">Premium</span>' : '') },
      { h: 'Đơn', cls: 'c', f: r => r.orders },
      { h: 'GMV', cls: 'r', f: r => '<b>' + money(r.gmv) + '</b>' },
      { h: 'Đúng hạn', cls: 'r', f: r => r.onTime != null ? pct(r.onTime, 1) + '%' : '—' },
      { h: 'Chính xác HĐ', cls: 'r', f: r => r.accuracy != null ? pct(r.accuracy, 1) + '%' : '—' },
      { h: 'Điểm', cls: 'r', f: r => '<b>' + (r.score != null ? r.score : '—') + '</b>' }
    ], supRows, { compact: true });

    return {
      title: 'Management Dashboard',
      html: pageHead('Admin Portal · Management Dashboard', 'Module 9 — Giám sát toàn bộ vận hành RFQ-to-Pay, sai lệch Three-Way Matching & doanh thu nền tảng', '<a class="btn outline" href="#/reports">' + ic('chart') + ' Báo cáo MIS</a><a class="btn" href="#/acceptance">' + ic('checkc') + ' Nghiệm thu E2E</a>') +
        (pendingCos.length ? banner('warn', 'Có <b>' + pendingCos.length + ' doanh nghiệp</b> đang chờ xác minh hồ sơ. <a href="#/verification">Xử lý ngay →</a>') : '') +
        kpis +
        '<div class="grid g-main"><div class="col" style="gap:16px">' +
        card('GMV & Doanh thu hoa hồng 6 tháng', C.barChart({ labels: months.map(m => m.label), series: [{ name: 'GMV PO (₫)', color: '#1D5FD1', values: gmvVals }, { name: 'Hoa hồng (₫)', color: '#0E9F6E', values: commVals }] })) +
        card('Hiệu suất nhà cung cấp', supTbl, { flush: true }) +
        '</div><div class="col" style="gap:16px">' +
        card('Phễu chuyển đổi RFQ → Payment', funnelHtml) +
        card('Trạng thái đối chiếu hóa đơn', donutHtml) +
        '</div></div>'
    };
  }

  /* ======================= BUYER: SUPPLIER DISCOVERY & PROFILE ======================= */
  App.route('/suppliers', (p, q, me) => {
    const cats = DB.all('categories');
    const fCat = App.state.supCat || 'all';
    const fSearch = App.state.supQ || '';
    const items = DB.discover({ q: fSearch, category: fCat });
    const sel = App.inviteSuppliers || [];
    const rfqDemo = DB.find('rfqs', 'RFQ-2026-001');

    const demoShortcut = rfqDemo ? banner('info', '<div class="row between wrap"><span><b>Demo trình diễn báo giá nhiều nhà cung cấp:</b> Xem ngay <b>RFQ-2026-001</b> (5 nhà cung cấp được mời: 4 đã gửi báo giá, 1 đang chờ phản hồi).</span><a class="btn sm" href="#/rfq/RFQ-2026-001">Mở RFQ-2026-001 →</a></div>', 'scale') : '';
    const selBanner = sel.length ? banner('good', '<div class="row between wrap"><span>Đã chọn <b>' + sel.length + ' nhà cung cấp</b> để gửi chung 1 RFQ (' + sel.map(id => esc(DB.name(id))).join(', ') + ').</span><div class="row"><button class="btn sm outline" data-act="clearInvSup">Bỏ chọn</button><a class="btn sm" href="#/rfq/new">' + ic('send', 's14') + ' Tạo RFQ mời ' + sel.length + ' NCC đã chọn →</a></div></div>', 'users') : '';

    const filters = '<div class="row wrap between mb-4"><div class="chip-row">' +
      '<button class="btn sm ' + (fCat === 'all' ? '' : 'outline') + '" data-act="supCat" data-id="all">Tất cả nhóm (' + DB.discover({}).length + ')</button>' +
      cats.map(c => '<button class="btn sm ' + (fCat === c.id ? '' : 'outline') + '" data-act="supCat" data-id="' + c.id + '">' + esc(c.name) + '</button>').join('') +
      '</div><div class="search" style="width:320px">' + ic('search', 's14') + '<input id="sup-q" value="' + esc(fSearch) + '" placeholder="Tìm tên NCC, sản phẩm (vd: găng tay), khu vực…" data-input="supSearch"></div></div>';

    const cards = items.length ? '<div class="grid g2">' + items.map(item => {
      const c = item.company, st = item.stats, picked = sel.indexOf(c.id) >= 0;
      const catTags = (c.categories || []).map(cid => '<span class="tag">' + esc((DB.find('categories', cid) || {}).name) + '</span>').join(' ');
      const prodList = item.products.slice(0, 3).map(pr => '<div class="row between xs" style="padding:3px 0;border-bottom:1px dashed #EEF2F8"><span>' + esc(pr.name) + '</span><span class="nowrap muted"><b>' + money(pr.unit_price) + '</b>/' + esc(pr.unit) + ' · MOQ ' + num(pr.moq) + ' · ' + pr.lead_days + ' ngày</span></div>').join('');
      const verifiedPerf = item.hasHistory
        ? '<div class="grid g3" style="gap:8px">' +
            '<div><div class="xs muted">Đơn hoàn tất</div><div class="bold sm">' + st.orders + ' đơn</div></div>' +
            '<div><div class="xs muted">Giao đúng hạn</div><div class="bold sm">' + (st.onTime != null ? pct(st.onTime, 1) + '%' : '—') + '</div></div>' +
            '<div><div class="xs muted">Đánh giá / Điểm</div><div class="bold sm">' + (st.rating ? '★ ' + st.rating.toFixed(1) + ' (' + st.ratingCount + ')' : '—') + (st.score != null ? ' · ' + st.score + '/100' : '') + '</div></div>' +
          '</div>'
        : '<div class="xs muted"><span class="tag">Chưa có lịch sử giao dịch</span> Hệ thống <b>không gán điểm giả định</b> cho nhà cung cấp mới chưa phát sinh giao dịch trên nền tảng.</div>';

      return '<div class="card" style="' + (picked ? 'border-color:var(--blue-500);box-shadow:0 0 0 3px var(--blue-100)' : '') + '"><div class="card-b col" style="gap:10px">' +
        '<div class="row between wrap"><div class="row wrap"><b style="font-size:16px">' + esc(c.name) + '</b>' + (c.demo ? '<span class="tag">Demo</span>' : '') + (c.premium ? '<span class="badge b-violet">Premium</span>' : '') + '</div><span class="badge b-green">Đã xác minh</span></div>' +
        '<div class="xs muted">' + esc(c.city) + ' · MST <span class="mono">' + esc(c.tax_code) + '</span> · Khu vực giao: ' + esc(c.delivery_area || c.city) + '</div>' +
        '<div class="chip-row">' + catTags + '</div>' +
        '<div style="background:#F8FAFD;border:1px solid var(--line);border-radius:9px;padding:10px 12px"><div class="xs bold muted mb-1">THÔNG TIN NCC CUNG CẤP (DANH MỤC · MOQ · LEAD TIME)</div>' +
        '<div class="xs mb-1">MOQ: <b>' + (item.moqRange ? num(item.moqRange[0]) + (item.moqRange[1] > item.moqRange[0] ? '–' + num(item.moqRange[1]) : '') : '—') + '</b> · Lead time: <b>' + (item.leadRange ? item.leadRange[0] + (item.leadRange[1] > item.leadRange[0] ? '–' + item.leadRange[1] : '') + ' ngày' : '—') + '</b> · ' + item.products.length + ' sản phẩm</div>' +
        (prodList || '<div class="xs muted">Chưa đăng sản phẩm</div>') + '</div>' +
        '<div style="background:#F4F8FF;border:1px solid var(--blue-100);border-radius:9px;padding:10px 12px"><div class="xs bold mb-1" style="color:var(--navy-800)">HIỆU SUẤT XÁC THỰC BỞI SUPPLYLINK</div>' + verifiedPerf + '</div>' +
        '<div class="row between wrap mt-1"><a class="btn sm outline" href="#/supplier/' + c.id + '">' + ic('eye', 's14') + ' Hồ sơ &amp; danh mục SP</a>' +
        (me.side === 'buyer' && me.role !== 'buyer_receiving' ? '<button class="btn sm ' + (picked ? 'success' : '') + '" data-act="toggleInviteSup" data-id="' + c.id + '">' + (picked ? ic('check', 's14') + ' Đã chọn mời RFQ' : ic('plus', 's14') + ' Chọn mời RFQ') + '</button>' : '') +
        '</div></div></div>';
    }).join('') + '</div>' : '<div class="empty"><div class="ic">' + ic('search', 's24') + '</div><div class="bold">Không tìm thấy nhà cung cấp phù hợp</div></div>';

    return {
      title: 'Tìm nhà cung cấp',
      html: pageHead('Supplier Discovery · Tìm kiếm & Đánh giá Nhà cung cấp', 'Tìm theo từ khóa, lọc nhóm hàng (MRO, Bao bì, PPE, Dụng cụ), đối chiếu hồ sơ và chọn nhiều NCC để gửi cùng 1 RFQ', '<a class="btn" href="#/rfq/new">' + ic('plus') + ' Tạo RFQ mới</a>') +
        demoShortcut + selBanner + filters + cards
    };
  }, { roles: ['buyer', 'admin'] });

  App.act.supCat = d => { App.state.supCat = d.id; App.refresh(); };
  App.change.supSearch = el => { App.state.supQ = el.value; clearTimeout(App._sq); App._sq = setTimeout(() => { App.refresh(); const inp = document.getElementById('sup-q'); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }, 120); };
  App.act.toggleInviteSup = d => { const i = App.inviteSuppliers.indexOf(d.id); if (i >= 0) App.inviteSuppliers.splice(i, 1); else App.inviteSuppliers.push(d.id); App.refresh(); };
  App.act.clearInvSup = () => { App.inviteSuppliers = []; App.refresh(); };

  App.route('/supplier/:id', (p, q, me) => {
    const c = DB.find('companies', p.id);
    if (!c || c.type !== 'supplier') return { title: 'Không tìm thấy', html: banner('bad', 'Không tìm thấy nhà cung cấp.') };
    const prods = DB.where('products', x => x.supplier_id === c.id && x.active);
    const st = DB.supplierStats(c.id);
    const hasHistory = st.orders > 0 || st.ratingCount > 0 || st.deliveries > 0 || st.invoices > 0;
    const ratings = DB.where('ratings', r => r.supplier_id === c.id).sort(byDate('at'));
    const picked = App.inviteSuppliers.indexOf(c.id) >= 0;
    const acts = '<a class="btn outline" href="#/suppliers">← Danh sách NCC</a>' + (me.side === 'buyer' && me.role !== 'buyer_receiving' ? '<button class="btn ' + (picked ? 'success' : '') + '" data-act="toggleInviteSup" data-id="' + c.id + '">' + (picked ? ic('check') + ' Đã chọn mời RFQ' : ic('plus') + ' Chọn mời RFQ') + '</button>' : '');
    const declaredCard = card('1. Thông tin năng lực (NCC cung cấp)', '<div class="col sm" style="gap:8px">' +
      '<div><span class="muted">Mã số thuế:</span> <span class="mono bold">' + esc(c.tax_code) + '</span> · ' + badge('co', c.status) + '</div>' +
      '<div><span class="muted">Địa chỉ:</span> ' + esc(c.address) + ', ' + esc(c.city) + '</div>' +
      '<div><span class="muted">Khu vực giao hàng:</span> ' + esc(c.delivery_area || c.city) + '</div>' +
      '<div><span class="muted">Liên hệ:</span> ' + esc(c.contact_name) + ' · ' + esc(c.phone) + ' · ' + esc(c.email) + '</div>' +
      '<div><span class="muted">Nhóm hàng:</span> ' + (c.categories || []).map(cid => '<span class="tag">' + esc((DB.find('categories', cid) || {}).name) + '</span>').join(' ') + '</div>' +
      (c.description ? '<div class="muted">' + esc(c.description) + '</div>' : '') + '</div>');
    const verifiedCard = card('2. Lịch sử vận hành xác thực bởi SupplyLink', hasHistory
      ? '<div class="grid g2">' + [['Số đơn hàng', st.orders], ['Tỷ lệ phản hồi RFQ', st.responseRate != null ? pct(st.responseRate, 1) + '%' : '—'], ['Giao đúng hạn', st.onTime != null ? pct(st.onTime, 1) + '%' : '—'], ['Chính xác hóa đơn', st.accuracy != null ? pct(st.accuracy, 1) + '%' : '—'], ['Đánh giá TB', st.rating ? '★ ' + st.rating.toFixed(1) + ' (' + st.ratingCount + ')' : '—'], ['Điểm hiệu suất', st.score != null ? st.score + '/100' : '—']].map(x => '<div><div class="xs muted">' + x[0] + '</div><div class="bold">' + x[1] + '</div></div>').join('') + '</div>'
      : '<div class="banner info" style="margin-bottom:0"><div><b>Nhà cung cấp mới — Chưa có lịch sử giao dịch.</b><br><span class="sm">SupplyLink phân tách dữ liệu NCC tự khai báo với hiệu suất được nền tảng xác thực, không tạo điểm giả cho NCC chưa có đơn hàng.</span></div></div>');
    const prodTbl = table([
      { h: 'SKU', f: x => '<span class="mono bold">' + esc(x.sku) + '</span>' },
      { h: 'Sản phẩm & Thông số', f: x => '<b>' + esc(x.name) + '</b><div class="xs muted">' + esc(x.spec) + '</div>' },
      { h: 'Nhóm', f: x => esc((DB.find('categories', x.category_id) || {}).name) },
      { h: 'Giá tham khảo (chưa VAT)', cls: 'r', f: x => '<b>' + money(x.unit_price) + '</b>/' + esc(x.unit) },
      { h: 'MOQ', cls: 'r', f: x => num(x.moq) },
      { h: 'Lead time', cls: 'c', f: x => x.lead_days + ' ngày' },
      { h: '', f: x => me.side === 'buyer' && me.role !== 'buyer_receiving' ? '<button class="btn sm ' + (App.cart.indexOf(x.id) >= 0 ? 'success' : 'outline') + '" data-act="toggleCart" data-id="' + x.id + '">' + (App.cart.indexOf(x.id) >= 0 ? 'Đã thêm SP' : 'Thêm SP vào RFQ') + '</button>' : '' }
    ], prods, { compact: true, empty: 'Chưa có sản phẩm trong danh mục' });
    const revHtml = ratings.length ? ratings.map(r => '<div style="padding:10px 0;border-bottom:1px solid #EEF2F8"><div class="row between"><b>' + nm(r.buyer_id) + '</b><span style="color:#F59E0B">' + '★'.repeat(r.score) + '</span></div><div class="sm">' + esc(r.comment) + '</div><div class="xs faint">' + dt(r.at) + '</div></div>').join('') : '<div class="muted sm">Chưa có đánh giá từ khách hàng.</div>';
    return { title: c.name, html: pageHead(esc(c.name) + (c.demo ? ' <span class="tag">Demo</span>' : ''), 'Hồ sơ nhà cung cấp & danh mục sản phẩm', acts) + '<div class="grid g2 mb-4">' + declaredCard + verifiedCard + '</div>' + card('Danh mục sản phẩm (' + prods.length + ')', prodTbl, { flush: true }) + '<div class="mt-4">' + card('Đánh giá từ Buyer (' + ratings.length + ')', revHtml) + '</div>' };
  });

  /* ======================= BUYER: CATALOGUE & SUPPLIERS ======================= */
  tabAct('tabCat', 'catTab');
  App.route('/catalogue', (p, q, me) => {
    const tab = App.state.catTab || 'products';
    const cats = DB.all('categories');
    const fCat = App.state.catFilter || 'all';
    const fSearch = (App.state.catSearch || '').toLowerCase();
    const verifiedSups = DB.where('companies', c => c.type === 'supplier' && c.status === 'verified');
    const prods = DB.where('products', x => x.active && verifiedSups.some(s => s.id === x.supplier_id))
      .filter(x => (fCat === 'all' || x.category_id === fCat) && (!fSearch || (x.name + ' ' + x.sku + ' ' + x.spec + ' ' + DB.name(x.supplier_id)).toLowerCase().indexOf(fSearch) >= 0));

    const chips = '<div class="row wrap between mb-3"><div class="chip-row">' +
      '<button class="btn sm ' + (fCat === 'all' ? '' : 'outline') + '" data-act="catFilter" data-id="all">Tất cả (' + DB.where('products', x => x.active && verifiedSups.some(s => s.id === x.supplier_id)).length + ')</button>' +
      cats.map(c => '<button class="btn sm ' + (fCat === c.id ? '' : 'outline') + '" data-act="catFilter" data-id="' + c.id + '">' + esc(c.name) + '</button>').join('') +
      '</div><div class="search" style="width:280px">' + ic('search', 's14') + '<input id="cat-q" value="' + esc(App.state.catSearch || '') + '" placeholder="Tìm tên SP, SKU, NCC…" data-input="catSearch"></div></div>';

    const grid = prods.length ? '<div class="grid g3">' + prods.map(pr => {
      const sup = DB.find('companies', pr.supplier_id); const st = DB.supplierStats(sup.id);
      const inCart = App.cart.indexOf(pr.id) >= 0;
      return '<div class="pcard"><div class="row between"><span class="mono xs muted">' + esc(pr.sku) + '</span>' + (sup.premium ? '<span class="badge b-violet">Premium</span>' : '<span class="tag">' + esc((DB.find('categories', pr.category_id) || {}).name) + '</span>') + '</div>' +
        '<div class="bold" style="font-size:14.5px">' + esc(pr.name) + '</div><div class="xs muted grow">' + esc(pr.spec) + '</div>' +
        '<div class="sm"><b>' + esc(sup.name) + '</b> <span class="xs muted">' + (st.rating ? '· ★ ' + st.rating.toFixed(1) : '') + '</span></div>' +
        '<div class="row between mt-1" style="padding-top:8px;border-top:1px solid #EEF2F8"><div><b style="color:var(--navy-900);font-size:15px">' + money(pr.unit_price) + '</b><span class="xs muted">/' + esc(pr.unit) + '</span><div class="xs muted">MOQ ' + num(pr.moq) + ' · Giao ~' + pr.lead_days + ' ngày</div></div>' +
        (me.side === 'buyer' && me.role !== 'buyer_receiving' ? '<button class="btn sm ' + (inCart ? 'success' : 'outline') + '" data-act="toggleCart" data-id="' + pr.id + '">' + (inCart ? ic('check', 's14') + ' Đã chọn' : ic('plus', 's14') + ' Thêm vào RFQ') + '</button>' : '') + '</div></div>';
    }).join('') + '</div>' : '<div class="empty"><div class="ic">' + ic('box', 's24') + '</div><div class="bold">Không tìm thấy sản phẩm phù hợp</div></div>';

    const supTbl = table([
      { h: 'Nhà cung cấp', f: s => '<b>' + esc(s.name) + '</b>' + (s.premium ? ' <span class="badge b-violet">Premium</span>' : '') + '<div class="xs muted">' + esc(s.city) + ' · MST ' + esc(s.tax_code) + '</div>' },
      { h: 'Nhóm hàng', f: s => (s.categories || []).map(cid => '<span class="tag">' + esc((DB.find('categories', cid) || {}).name) + '</span>').join(' ') },
      { h: 'Sản phẩm', cls: 'c', f: s => DB.where('products', pr => pr.supplier_id === s.id && pr.active).length },
      { h: 'Đơn hàng', cls: 'c', f: s => DB.supplierStats(s.id).orders },
      { h: 'Đúng hạn', cls: 'r', f: s => { const x = DB.supplierStats(s.id).onTime; return x != null ? pct(x, 1) + '%' : '—'; } },
      { h: 'Đánh giá', cls: 'r', f: s => { const x = DB.supplierStats(s.id).rating; return x ? '★ ' + x.toFixed(1) : '—'; } },
      { h: 'Điểm DSS', cls: 'r', f: s => { const x = DB.supplierStats(s.id).score; return '<b>' + (x != null ? x + '/100' : 'Mới') + '</b>'; } }
    ], verifiedSups, { compact: false });

    const cartBanner = App.cart.length ? banner('info', '<div class="row between wrap"><span>Đã chọn <b>' + App.cart.length + ' sản phẩm</b> vào giỏ yêu cầu báo giá.</span><div class="row"><button class="btn sm outline" data-act="clearCart">Xóa chọn</button><a class="btn sm" href="#/rfq/new">' + ic('send', 's14') + ' Tạo RFQ từ ' + App.cart.length + ' sản phẩm →</a></div></div>', 'clip') : '';
    const tl = [{ id: 'products', label: 'Sản phẩm công nghiệp', n: prods.length }, { id: 'suppliers', label: 'Nhà cung cấp đã xác minh', n: verifiedSups.length }];
    return {
      title: 'Danh mục & Nhà cung cấp',
      html: pageHead('Danh mục sản phẩm & Nhà cung cấp', '4 nhóm vật tư công nghiệp: MRO, Bao bì đóng gói, PPE và Dụng cụ tiêu chuẩn', me.side === 'buyer' && me.role !== 'buyer_receiving' ? '<a class="btn" href="#/rfq/new">' + ic('plus') + ' Tạo RFQ mới</a>' : '') +
        cartBanner +
        card('', tabs(tl, tab, 'tabCat') + '<div class="card-b">' + (tab === 'products' ? chips + grid : supTbl) + '</div>', { flush: true })
    };
  });
  App.act.catFilter = d => { App.state.catFilter = d.id; App.refresh(); };
  App.change.catSearch = el => { App.state.catSearch = el.value; clearTimeout(App._cs); App._cs = setTimeout(() => { App.refresh(); const inp = document.getElementById('cat-q'); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }, 120); };
  App.act.toggleCart = d => { const i = App.cart.indexOf(d.id); if (i >= 0) App.cart.splice(i, 1); else App.cart.push(d.id); App.refresh(); };
  App.act.clearCart = () => { App.cart = []; App.refresh(); };

  /* ======================= SUPPLIER PORTAL VIEWS ======================= */
  tabAct('tabQuo', 'quoTab');
  App.route('/quotes', (p, q, me) => {
    let list = DB.where('quotations', x => x.supplier_id === me.company_id).sort(byDate('updated_at'));
    const tab = App.state.quoTab || 'all';
    const g = { all: () => true, active: x => ['submitted', 'revised'].indexOf(x.status) >= 0, selected: x => x.status === 'selected', other: x => ['rejected', 'withdrawn'].indexOf(x.status) >= 0 };
    const tl = [{ id: 'all', label: 'Tất cả', n: list.length }, { id: 'active', label: 'Đang chờ duyệt', n: list.filter(g.active).length }, { id: 'selected', label: 'Trúng thầu', n: list.filter(g.selected).length }, { id: 'other', label: 'Không chọn / Rút', n: list.filter(g.other).length }];
    list = list.filter(g[tab] || g.all);
    const cols = [
      { h: 'Mã báo giá', f: x => '<a class="mono bold" href="#/rfq/' + x.rfq_id + '">' + x.id + '</a> <span class="tag">v' + x.version + '</span>' },
      { h: 'RFQ & Buyer', f: x => { const r = DB.find('rfqs', x.rfq_id); return '<b>' + esc(r.title) + '</b><div class="xs muted">' + nm(r.buyer_id) + '</div>'; } },
      { h: 'Tổng báo giá', cls: 'r', f: x => '<b>' + money(x.total) + '</b>' },
      { h: 'Giao hàng', cls: 'c', f: x => x.lead_days + ' ngày' },
      { h: 'Điều khoản', f: x => esc(x.payment_terms || '—') },
      { h: 'Trạng thái', f: x => badge('quo', x.status) },
      { h: 'Cập nhật', f: x => '<span class="muted">' + dt(x.updated_at) + '</span>' }
    ];
    return { title: 'Báo giá của tôi', html: pageHead('Báo giá của tôi', 'Theo dõi tất cả báo giá đã gửi và kết quả lựa chọn từ Buyer', '') + card('', tabs(tl, tab, 'tabQuo') + table(cols, list, { href: x => '#/rfq/' + x.rfq_id, empty: 'Chưa có báo giá nào', icon: 'tag' }), { flush: true }) };
  }, { roles: ['supplier'] });

  App.route('/products', (p, q, me) => {
    const list = DB.where('products', x => x.supplier_id === me.company_id);
    const cols = [
      { h: 'SKU', f: x => '<span class="mono bold">' + esc(x.sku) + '</span>' },
      { h: 'Tên sản phẩm', f: x => '<b>' + esc(x.name) + '</b><div class="xs muted">' + esc(x.spec) + '</div>' },
      { h: 'Nhóm hàng', f: x => esc((DB.find('categories', x.category_id) || {}).name) },
      { h: 'Đơn giá tham khảo', cls: 'r', f: x => '<b>' + money(x.unit_price) + '</b>/' + esc(x.unit) },
      { h: 'MOQ', cls: 'r', f: x => num(x.moq) },
      { h: 'Giao (ngày)', cls: 'c', f: x => x.lead_days },
      { h: 'Trạng thái', f: x => x.active ? '<span class="badge b-green">Đang bán</span>' : '<span class="badge b-slate">Tạm ẩn</span>' },
      { h: '', f: x => '<button class="btn sm outline" data-act="prodEdit" data-id="' + x.id + '">' + ic('edit', 's14') + ' Sửa</button>' }
    ];
    return { title: 'Danh mục sản phẩm', html: pageHead('Danh mục sản phẩm của tôi', 'Quản lý sản phẩm giúp Buyer dễ tìm kiếm và mời báo giá chính xác', me.company.status === 'verified' ? '<button class="btn" data-act="prodNew">' + ic('plus') + ' Thêm sản phẩm</button>' : '') + card('', table(cols, list, { empty: 'Chưa có sản phẩm', icon: 'box' }), { flush: true }) };
  }, { roles: ['supplier'] });

  function openProductModal(pr) {
    const cats = DB.all('categories');
    formModal({
      id: 'saveProd', title: pr ? 'Chỉnh sửa sản phẩm ' + esc(pr.sku) : 'Thêm sản phẩm mới', size: 'wide',
      body: (pr ? hid('id', pr.id) : '') + '<div class="form-grid">' +
        field('Mã SKU', '<input name="sku" value="' + esc(pr ? pr.sku : '') + '" placeholder="VD: VONGBI-6205">') +
        field('Nhóm hàng', '<select name="category_id">' + cats.map(c => '<option value="' + c.id + '" ' + (pr && pr.category_id === c.id ? 'selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select>') +
        field('Tên sản phẩm', '<input name="name" value="' + esc(pr ? pr.name : '') + '">', '', 'full') +
        field('Thông số kỹ thuật', '<input name="spec" value="' + esc(pr ? pr.spec : '') + '">', '', 'full') +
        field('Đơn vị tính', '<input name="unit" value="' + esc(pr ? pr.unit : 'cái') + '">') +
        field('Đơn giá tham khảo (₫)', '<input type="number" name="unit_price" min="1" value="' + (pr ? pr.unit_price : '') + '">') +
        field('Số lượng tối thiểu (MOQ)', '<input type="number" name="moq" min="1" value="' + (pr ? pr.moq : 10) + '">') +
        field('Thời gian giao chuẩn (ngày)', '<input type="number" name="lead_days" min="1" value="' + (pr ? pr.lead_days : 3) + '">') +
        (pr ? '<label class="check full"><input type="checkbox" name="active" value="1" ' + (pr.active ? 'checked' : '') + '> Đang mở bán trong danh mục</label>' : '') +
        '</div>', submit: 'Lưu sản phẩm'
    });
  }
  App.act.prodNew = () => openProductModal(null);
  App.act.prodEdit = d => openProductModal(DB.find('products', d.id));
  App.form.saveProd = d => App.do(() => svc.saveProduct(App.uid(), { id: d.id, sku: d.sku, category_id: d.category_id, name: d.name, spec: d.spec, unit: d.unit, unit_price: d.unit_price, moq: d.moq, lead_days: d.lead_days, active: !d.id || !!d.active }), 'Đã lưu sản phẩm');

  App.route('/performance', (p, q, me) => {
    const st = DB.supplierStats(me.company_id);
    const ratings = DB.where('ratings', r => r.supplier_id === me.company_id).sort(byDate('at'));
    const pays = S.payments(me).filter(x => x.status === 'paid');
    const months = C.lastMonths(6);
    const vals = months.map(m => sum(pays.filter(x => C.monthKey(x.paid_at) === m.key), x => x.amount));
    const score = st.score != null ? st.score : 0;
    const summary = '<div class="row" style="gap:24px;flex-wrap:wrap"><div class="ring" style="--p:' + score + '"><div>' + (st.score != null ? score : '—') + '</div></div><div class="grow"><div style="font-size:18px;font-weight:800">' + esc(me.company.name) + '</div><div class="muted sm mt-1">Điểm hiệu suất tổng hợp dùng trong bảng so sánh báo giá (DSS) của Buyer</div><div class="row wrap mt-3" style="gap:18px"><span><b>' + st.orders + '</b> đơn hàng</span><span><b>' + money(st.gmv) + '</b> tổng GMV</span><span><b>' + (st.rating ? '★ ' + st.rating.toFixed(1) : '—') + '</b> (' + st.ratingCount + ' đánh giá)</span></div></div></div>';
    const mGrid = '<div class="grid g4 mt-4 mb-4">' +
      kpi('Tỷ lệ phản hồi RFQ', st.responseRate != null ? pct(st.responseRate, 1) + '%' : '—', { icon: 'clip', sub: st.responded + '/' + st.invites + ' lời mời' }) +
      kpi('Tỷ lệ trúng thầu', st.winRate != null ? pct(st.winRate, 1) + '%' : '—', { icon: 'checkc', sub: st.won + '/' + st.quotes + ' báo giá' }) +
      kpi('Giao hàng đúng hạn', st.onTime != null ? pct(st.onTime, 1) + '%' : '—', { icon: 'truck', sub: st.deliveries + ' lượt giao', cls: 'good' }) +
      kpi('Độ chính xác hóa đơn', st.accuracy != null ? pct(st.accuracy, 1) + '%' : '—', { icon: 'scale', sub: st.discrepancyInvoices + ' HĐ có sai lệch', cls: st.discrepancyInvoices ? 'warn' : 'good' }) +
      '</div>';
    const rList = ratings.length ? ratings.map(r => '<div style="padding:12px 0;border-bottom:1px solid #EEF2F8"><div class="row between"><b>' + nm(r.buyer_id) + ' · <span class="mono sm">' + r.po_id + '</span></b><span style="color:#F59E0B">' + '★'.repeat(r.score) + '<span style="color:#DDE5F0">' + '★'.repeat(5 - r.score) + '</span></span></div><div class="sm mt-1">' + esc(r.comment || 'Không có nhận xét') + '</div><div class="xs faint mt-1">' + dt(r.at) + '</div></div>').join('') : '<div class="empty">Chưa có đánh giá từ Buyer</div>';
    return { title: 'Hiệu suất NCC', html: pageHead('Báo cáo hiệu suất nhà cung cấp', 'Chỉ số vận hành ảnh hưởng trực tiếp tới xếp hạng DSS khi Buyer so sánh báo giá', '') + card('', summary) + mGrid + '<div class="grid g2">' + card('Doanh số qua nền tảng (6 tháng)', C.barChart({ labels: months.map(m => m.label), series: [{ name: 'Doanh thu đã thu', color: '#1D5FD1', values: vals }] })) + card('Đánh giá từ Buyer', rList) + '</div>' };
  }, { roles: ['supplier'] });

  /* ======================= ADMIN PORTAL VIEWS ======================= */
  App.route('/verification', (p, q, me) => {
    const pending = DB.where('companies', c => c.status === 'pending').sort(byDate('created_at'));
    const done = DB.where('companies', c => c.type !== 'platform' && c.status !== 'pending').sort(byDate('created_at'));
    const pCols = [
      { h: 'Doanh nghiệp', f: c => '<b>' + esc(c.name) + '</b><div class="xs muted">MST: <span class="mono">' + esc(c.tax_code) + '</span> · ' + esc(c.address) + ', ' + esc(c.city) + '</div>' },
      { h: 'Loại hình', f: c => c.type === 'buyer' ? '<span class="badge b-blue">Buyer</span>' : '<span class="badge b-violet">Supplier</span>' },
      { h: 'Liên hệ', f: c => esc(c.contact_name) + '<div class="xs muted">' + esc(c.email) + ' · ' + esc(c.phone) + '</div>' },
      { h: 'Nhóm hàng', f: c => (c.categories || []).map(x => '<span class="tag">' + esc((DB.find('categories', x) || {}).name) + '</span>').join(' ') || '<span class="faint">—</span>' },
      { h: 'Ngày ĐK', f: c => date(c.created_at) },
      { h: 'Quyết định', f: c => '<div class="row"><button class="btn sm success" data-act="coVerify" data-id="' + c.id + '">' + ic('check', 's14') + ' Xác minh</button><button class="btn sm danger outline" data-act="coReject" data-id="' + c.id + '">Từ chối</button></div>' }
    ];
    const dCols = [
      { h: 'Doanh nghiệp', f: c => '<b>' + esc(c.name) + '</b> <span class="mono xs muted">' + esc(c.tax_code) + '</span>' },
      { h: 'Loại', f: c => c.type === 'buyer' ? 'Buyer' : 'Supplier' },
      { h: 'Trạng thái', f: c => badge('co', c.status) },
      { h: 'Ngày xác minh / ghi chú', f: c => (c.verified_at ? dt(c.verified_at) : '—') + (c.review_note ? '<div class="xs muted">' + esc(c.review_note) + '</div>' : '') }
    ];
    return { title: 'Xác minh doanh nghiệp', html: pageHead('Xác minh doanh nghiệp', 'Kiểm tra MST, thông tin liên hệ và phê duyệt doanh nghiệp trước khi giao dịch', '') + card('Hồ sơ chờ xác minh (' + pending.length + ')', table(pCols, pending, { empty: 'Không có hồ sơ chờ xác minh', icon: 'shield' }), { flush: true }) + '<div class="mt-4">' + card('Doanh nghiệp đã xử lý', table(dCols, done, { compact: true }), { flush: true }) + '</div>' };
  }, { roles: ['admin'] });
  App.act.coVerify = d => App.confirm('Xác minh doanh nghiệp ' + DB.name(d.id) + '?', 'Doanh nghiệp sẽ được mở toàn bộ quyền giao dịch RFQ / Báo giá / PO.', 'Phê duyệt xác minh', () => App.do(() => svc.verifyCompany(App.uid(), d.id, 'verified', 'Đã kiểm tra MST và hồ sơ doanh nghiệp'), 'Đã xác minh doanh nghiệp'));
  App.act.coReject = d => formModal({ id: 'coReject', title: 'Từ chối hồ sơ ' + DB.name(d.id), body: hid('id', d.id) + field('Lý do từ chối (bắt buộc)', '<textarea name="note" placeholder="VD: MST không khớp thông tin đăng ký kinh doanh"></textarea>'), submit: 'Từ chối', cls: 'danger' });
  App.form.coReject = d => App.do(() => svc.verifyCompany(App.uid(), d.id, 'rejected', d.note), 'Đã từ chối hồ sơ');

  tabAct('tabCo', 'coTab');
  App.route('/companies', (p, q, me) => {
    let list = DB.where('companies', c => c.type !== 'platform');
    const tab = App.state.coTab || 'all';
    const g = { all: () => true, buyer: c => c.type === 'buyer', supplier: c => c.type === 'supplier', pending: c => c.status === 'pending' };
    const tl = [{ id: 'all', label: 'Tất cả', n: list.length }, { id: 'buyer', label: 'Buyer', n: list.filter(g.buyer).length }, { id: 'supplier', label: 'Supplier', n: list.filter(g.supplier).length }, { id: 'pending', label: 'Chờ xác minh', n: list.filter(g.pending).length }];
    list = list.filter(g[tab] || g.all);
    const cols = [
      { h: 'Doanh nghiệp', f: c => '<b>' + esc(c.name) + '</b><div class="xs muted">MST ' + esc(c.tax_code) + ' · ' + esc(c.city) + '</div>' },
      { h: 'Loại', f: c => c.type === 'buyer' ? '<span class="badge b-blue">Buyer</span>' : '<span class="badge b-violet">Supplier</span>' },
      { h: 'Trạng thái', f: c => badge('co', c.status) + (c.premium ? ' <span class="badge b-violet">Premium</span>' : '') },
      { h: 'PO hiệu lực', cls: 'c', f: c => DB.where('purchase_orders', po => (po.buyer_id === c.id || po.supplier_id === c.id) && PO_ACTIVE.indexOf(po.status) >= 0).length },
      { h: 'Quản trị', f: c => {
        const b = [];
        if (c.type === 'supplier' && c.status === 'verified') b.push('<button class="btn sm outline" data-act="togglePrem" data-id="' + c.id + '" data-on="' + (c.premium ? '0' : '1') + '">' + (c.premium ? 'Hủy Premium' : 'Bật Premium') + '</button>');
        if (c.status === 'verified') b.push('<button class="btn sm danger outline" data-act="coSuspend" data-id="' + c.id + '">Tạm khóa</button>');
        if (c.status === 'suspended' || c.status === 'pending') b.push('<button class="btn sm success" data-act="coVerify" data-id="' + c.id + '">Xác minh</button>');
        return '<div class="row">' + b.join('') + '</div>';
      } }
    ];
    return { title: 'Quản lý doanh nghiệp', html: pageHead('Doanh nghiệp trên nền tảng', 'Quản lý Buyer, Supplier, gói Verified Premium (1,5 tr/tháng) và trạng thái xác minh', '') + card('', tabs(tl, tab, 'tabCo') + table(cols, list), { flush: true }) };
  }, { roles: ['admin'] });
  App.act.togglePrem = d => App.do(() => svc.setPremium(App.uid(), d.id, d.on === '1'), d.on === '1' ? 'Đã bật gói Verified Premium' : 'Đã tắt gói Verified Premium');
  App.act.coSuspend = d => App.confirm('Tạm khóa doanh nghiệp ' + DB.name(d.id) + '?', 'Người dùng thuộc doanh nghiệp sẽ không thể đăng nhập.', 'Tạm khóa', () => App.do(() => svc.verifyCompany(App.uid(), d.id, 'suspended', 'Tạm khóa bởi Platform Manager'), 'Đã tạm khóa doanh nghiệp'), true);

  App.route('/users', (p, q, me) => {
    const users = DB.all('users');
    const cols = [
      { h: 'Họ tên', f: u => '<b>' + esc(u.name) + '</b><div class="xs muted">' + esc(u.email) + '</div>' },
      { h: 'Doanh nghiệp', f: u => nm(u.company_id) },
      { h: 'Vai trò (RBAC)', f: u => '<span class="tag">' + esc(SLDB.ROLE_LABEL[u.role]) + '</span>' },
      { h: 'Trạng thái', f: u => badge('user', u.status) },
      { h: '', f: u => u.id === me.id ? '<span class="xs muted">Đang đăng nhập</span>' : '<button class="btn sm outline" data-act="userToggle" data-id="' + u.id + '" data-st="' + (u.status === 'active' ? 'disabled' : 'active') + '">' + (u.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt') + '</button>' }
    ];
    const matrix = [
      ['Tạo & phát hành RFQ', '✔', '✔', '—', '—', '—'],
      ['So sánh báo giá & tạo PO', '✔', '✔', '—', '—', '—'],
      ['Phê duyệt / Điều chỉnh PO (khác người tạo)', '—', '✔', '—', '—', '—'],
      ['Gửi & sửa báo giá, giao hàng, xuất & sửa hóa đơn', '—', '—', '—', '✔', '—'],
      ['Ghi nhận & chỉnh sửa GRN theo chứng từ thực tế', '—', '✔', '✔', '—', '—'],
      ['Duyệt & ghi nhận thanh toán (chỉ Verified)', '—', '✔', '—', '—', '—'],
      ['Xác minh DN, Override tranh chấp, Cấu hình hệ thống', '—', '—', '—', '—', '✔']
    ];
    const mTbl = '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Chức năng</th><th class="c">Buyer Purchaser</th><th class="c">Buyer Approver</th><th class="c">Buyer Receiving</th><th class="c">Supplier Sales</th><th class="c">Admin</th></tr></thead><tbody>' +
      matrix.map(r => '<tr><td><b>' + r[0] + '</b></td>' + r.slice(1).map(v => '<td class="c">' + (v === '✔' ? '<b style="color:var(--green)">✔</b>' : '<span class="faint">—</span>') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    return { title: 'Người dùng & Phân quyền', html: pageHead('Người dùng & Phân quyền RBAC', 'Kiểm soát truy cập theo vai trò và phân tách nhiệm vụ (Separation of Duties)', '') + card('Danh sách tài khoản (' + users.length + ')', table(cols, users), { flush: true }) + '<div class="mt-4">' + card('Ma trận phân quyền RBAC', mTbl, { flush: true }) + '</div>' };
  }, { roles: ['admin'] });
  App.act.userToggle = d => App.do(() => svc.setUserStatus(App.uid(), d.id, d.st), d.st === 'active' ? 'Đã kích hoạt tài khoản' : 'Đã vô hiệu hóa tài khoản');

  App.route('/revenue', (p, q, me) => {
    const pays = DB.all('payments').slice().sort(byDate('authorized_at'));
    const paid = pays.filter(x => x.status === 'paid');
    const premSups = DB.where('companies', c => c.type === 'supplier' && c.status === 'verified' && c.premium);
    const totalGMV = sum(paid, x => x.amount), totalComm = sum(paid, x => x.fee_amount);
    const premMRR = premSups.length * DB.settings().premium_fee_month;
    const avgRate = totalGMV ? (totalComm / totalGMV * 100).toFixed(2) : '0';

    const leakageRows = [[0, 1350, 0], [10, 1215, 135], [20, 1080, 270], [30, 945, 405], [40, 810, 540]].map(r => ({ rate: r[0], rev: r[1], loss: r[2] }));
    const leakTbl = table([
      { h: 'Tỷ lệ Leakage', f: r => '<b>' + r.rate + '%</b>' + (r.rate === 30 ? ' <span class="badge b-amber">Mốc cảnh báo</span>' : '') },
      { h: 'Doanh thu phí/năm (triệu ₫)', cls: 'r', f: r => num(r.rev) },
      { h: 'Thất thoát doanh thu (triệu ₫)', cls: 'r', f: r => '<b style="color:' + (r.loss ? 'var(--red)' : 'var(--green)') + '">' + num(r.loss) + '</b>' }
    ], leakageRows, { compact: true, rowCls: r => (r.rate === 30 ? 'hl' : '') });

    const tierTbl = table([
      { h: 'Bậc giá trị PO', f: t => t.upto == null ? 'Trên 100 triệu ₫' : 'Đến ' + moneyShort(t.upto) },
      { h: 'Mức phí hoa hồng', cls: 'r', f: t => '<b>' + t.rate + '%</b> GMV' }
    ], DB.settings().fee_tiers, { compact: true });

    const payTbl = table([
      { h: 'Mã TT', f: x => '<span class="mono bold">' + x.id + '</span>' },
      { h: 'Hóa đơn / PO', f: x => '<a class="mono" href="#/invoice/' + x.invoice_id + '">' + x.invoice_id + '</a><div class="xs muted">' + x.po_id + '</div>' },
      { h: 'Nhà cung cấp', f: x => nm(x.supplier_id) },
      { h: 'Giá trị thanh toán', cls: 'r', f: x => money(x.amount) },
      { h: 'Tỷ lệ phí', cls: 'c', f: x => x.fee_rate + '%' },
      { h: 'Phí SupplyLink', cls: 'r', f: x => '<b style="color:var(--green)">' + money(x.fee_amount) + '</b>' },
      { h: 'Trạng thái', f: x => badge('pay', x.status) },
      { h: 'Ngày TT', f: x => dt(x.paid_at) }
    ], pays, { compact: true, empty: 'Chưa có giao dịch thanh toán' });

    return {
      title: 'Doanh thu & Phí giao dịch',
      html: pageHead('Doanh thu & Phí giao dịch', 'Mô hình Freemium cho Buyer + Hoa hồng bậc thang cho Supplier (1,5%–3,5%) + Verified Premium', '<button class="btn outline" data-act="revCsv">' + ic('download') + ' Xuất sổ cái phí CSV</button>') +
        '<div class="grid g4 mb-4">' +
        kpi('GMV đã thanh toán', moneyShort(totalGMV), { icon: 'trend', sub: paid.length + ' hóa đơn đã tất toán' }) +
        kpi('Hoa hồng giao dịch', money(totalComm), { icon: 'dollar', sub: 'Take rate TB: ' + avgRate + '%', cls: 'good' }) +
        kpi('Gói Verified Premium', money(premMRR) + '/th', { icon: 'star', sub: premSups.length + ' NCC Premium' }) +
        kpi('Chờ quyết toán', money(sum(pays.filter(x => x.status === 'authorized'), x => x.fee_amount)), { icon: 'clock', sub: pays.filter(x => x.status === 'authorized').length + ' khoản đã duyệt TT' }) +
        '</div>' +
        '<div class="grid g2 mb-4">' + card('Biểu phí hoa hồng bậc thang (Appendix B2)', tierTbl, { flush: true }) + card('Độ nhạy thất thoát giao dịch — Transaction Leakage (GMV 45 tỷ, phí 3%)', leakTbl, { flush: true }) + '</div>' +
        card('Sổ cái thanh toán & phí nền tảng', payTbl, { flush: true })
    };
  }, { roles: ['admin'] });
  App.act.revCsv = () => U.csv('doanh-thu-supplylink.csv', ['Ma TT', 'Hoa don', 'PO', 'Buyer', 'NCC', 'Gia tri', 'Ty le (%)', 'Phi SupplyLink', 'Trang thai', 'Ngay TT'], DB.all('payments').map(x => [x.id, x.invoice_id, x.po_id, DB.name(x.buyer_id), DB.name(x.supplier_id), x.amount, x.fee_rate, x.fee_amount, x.status, x.paid_at || '']));

  App.route('/reports', (p, q, me) => {
    const pos = DB.where('purchase_orders', x => PO_ACTIVE.indexOf(x.status) >= 0);
    const cats = DB.all('categories').map(c => {
      const catRfqs = DB.where('rfqs', r => r.category_id === c.id).map(r => r.id);
      const cPos = pos.filter(x => catRfqs.indexOf(x.rfq_id) >= 0);
      return { name: c.name, rfqs: catRfqs.length, pos: cPos.length, gmv: sum(cPos, x => x.total) };
    });
    const catTbl = table([
      { h: 'Nhóm hàng', f: c => '<b>' + esc(c.name) + '</b>' },
      { h: 'Số RFQ', cls: 'c', f: c => c.rfqs },
      { h: 'Số PO', cls: 'c', f: c => c.pos },
      { h: 'Tổng giá trị PO', cls: 'r', f: c => '<b>' + money(c.gmv) + '</b>' }
    ], cats, { compact: true });

    const cbaRows = [
      ['Chi phí đầu tư ban đầu (CapEx)', 'Thiết kế, phát triển, tích hợp & kiểm thử', '300 triệu ₫'],
      ['Chi phí vận hành hàng năm (OpEx)', 'Hosting, bảo trì, hỗ trợ kỹ thuật, nâng cấp', '90 triệu ₫/năm'],
      ['Lợi ích gộp dự kiến (Gross Benefit)', 'Tiết kiệm nhân công đối chiếu, giảm sai sót & xử lý lại', '180 triệu ₫/năm'],
      ['Lợi ích ròng hàng năm (Net Benefit)', 'Lợi ích gộp − OpEx', '90 triệu ₫/năm'],
      ['ROI hàng năm', '(Lợi ích ròng ÷ CapEx) × 100%', '30%'],
      ['Thời gian hoàn vốn (Payback)', 'CapEx ÷ Lợi ích ròng hàng năm', '3,33 năm']
    ];
    const cbaTbl = '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Chỉ tiêu tài chính</th><th>Cơ sở giả định (Table 9 – Báo cáo MIS)</th><th class="r">Giá trị ước tính</th></tr></thead><tbody>' +
      cbaRows.map(r => '<tr><td><b>' + r[0] + '</b></td><td class="muted">' + r[1] + '</td><td class="r"><b>' + r[2] + '</b></td></tr>').join('') + '</tbody></table></div>';

    const feasRows = [
      ['Kỹ thuật (Technical)', 'CSDL quan hệ 11 thực thể, đối chiếu rule-based', 'Khả thi', 'green'],
      ['Vận hành (Operational)', 'Phân vai rõ ràng Buyer / Receiving / Supplier / Admin', 'Khả thi có điều kiện', 'amber'],
      ['Kinh tế (Economic)', 'Mục tiêu Năm 3: 300 Buyers · GMV 45 tỷ · Doanh thu 1,35 tỷ ₫', 'Cần kiểm chứng Pilot', 'amber'],
      ['Pháp lý (Legal & Compliance)', 'Luật GDĐT 20/2023/QH15, NĐ 254/2026 (HĐĐT), Luật BVDLCN 91/2025, NĐ 52/2024', 'Khả thi có điều kiện', 'blue']
    ];
    const feasTbl = '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Khía cạnh</th><th>Cơ sở & Quy định liên quan</th><th>Đánh giá</th></tr></thead><tbody>' +
      feasRows.map(r => '<tr><td><b>' + r[0] + '</b></td><td class="muted">' + r[1] + '</td><td><span class="badge b-' + r[3] + '">' + r[2] + '</span></td></tr>').join('') + '</tbody></table></div>';

    return {
      title: 'Báo cáo quản trị MIS',
      html: pageHead('Báo cáo quản trị & Phân tích khả thi (MIS / DSS)', 'Tổng hợp số liệu vận hành thực tế cùng mô hình tài chính – khả thi từ Báo cáo Nhóm 07', '') +
        '<div class="grid g2 mb-4">' + card('Cơ cấu mua sắm theo 4 nhóm hàng', catTbl, { flush: true }) + card('Đánh giá khả thi & Tuân thủ pháp lý (Table 8 & Appendix E3)', feasTbl, { flush: true }) + '</div>' +
        card('Phân tích Chi phí – Lợi ích module Three-Way Matching (Table 9 – Báo cáo MIS)', banner('info', 'Số liệu dưới đây là <b>giả định lập kế hoạch minh họa</b> cho giai đoạn Pilot; hiệu quả thực tế sẽ được đo lường qua tỷ lệ khớp, tần suất sai lệch và thời gian xử lý.') + cbaTbl)
    };
  }, { roles: ['admin'] });

  App.route('/audit', (p, q, me) => {
    const ft = App.state.audType || 'all';
    const fs = (App.state.audQ || '').toLowerCase();
    const types = U.uniq(DB.all('audit_log').map(a => a.doc_type));
    const list = DB.all('audit_log').filter(a => (ft === 'all' || a.doc_type === ft) && (!fs || (a.action + ' ' + a.doc_id + ' ' + a.user_name + ' ' + a.detail).toLowerCase().indexOf(fs) >= 0)).sort(byDate('at'));
    const bar = '<div class="row wrap between" style="padding:12px 16px;border-bottom:1px solid var(--line)"><div class="row wrap"><select data-change="audType" style="width:180px"><option value="all">Mọi đối tượng</option>' + types.map(t => '<option value="' + t + '" ' + (ft === t ? 'selected' : '') + '>' + esc(t) + '</option>').join('') + '</select><div class="search" style="width:260px">' + ic('search', 's14') + '<input id="aud-q" value="' + esc(App.state.audQ || '') + '" placeholder="Lọc theo mã chứng từ, user…" data-input="audQ"></div></div><span class="sm muted">' + list.length + ' bản ghi (chỉ thêm mới)</span></div>';
    const cols = [
      { h: 'Thời gian', f: a => '<span class="muted xs">' + dt(a.at) + '</span>' },
      { h: 'Người thực hiện', f: a => '<b>' + esc(a.user_name) + '</b><div class="xs muted">' + esc(a.role) + '</div>' },
      { h: 'Hành động', f: a => '<span class="tag">' + esc(a.action) + '</span>' },
      { h: 'Đối tượng', f: a => '<span class="mono sm">' + esc(a.doc_type) + ' / ' + esc(a.doc_id) + '</span>' },
      { h: 'Chi tiết', f: a => esc(a.detail) }
    ];
    return { title: 'Nhật ký kiểm toán', html: pageHead('Nhật ký kiểm toán (Append-only Audit Log)', 'Theo Appendix D4: mọi thao tác được ghi nối tiếp, không cho phép chỉnh sửa hoặc xóa lịch sử', '<button class="btn outline" data-act="audCsv">' + ic('download') + ' Xuất CSV</button>') + card('', bar + table(cols, list.slice(0, 120), { compact: true }), { flush: true }) };
  }, { roles: ['admin'] });
  App.change.audType = el => { App.state.audType = el.value; App.refresh(); };
  App.change.audQ = el => { App.state.audQ = el.value; clearTimeout(App._aq); App._aq = setTimeout(() => { App.refresh(); const i = document.getElementById('aud-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 120); };
  App.act.audCsv = () => U.csv('audit-log.csv', ['ID', 'Thoi gian', 'Nguoi dung', 'Vai tro', 'Hanh dong', 'Loai', 'Ma chung tu', 'Chi tiet'], DB.all('audit_log').map(a => [a.id, a.at, a.user_name, a.role, a.action, a.doc_type, a.doc_id, a.detail]));

  App.route('/settings', (p, q, me) => {
    const s = DB.settings();
    return {
      title: 'Cấu hình hệ thống',
      html: pageHead('Cấu hình hệ thống & Quản lý dữ liệu', 'Thiết lập ngưỡng sai lệch Three-Way Matching (Tolerance) và sao lưu / đặt lại dữ liệu demo', '') +
        '<div class="grid g2"><form data-form="saveSettings" novalidate>' + card('Tham số nghiệp vụ', '<div class="col" style="gap:14px">' +
          field('Ngưỡng dung sai đơn giá Three-Way Matching (%)', '<input type="number" step="0.1" min="0" max="10" name="price_tolerance_pct" value="' + s.price_tolerance_pct + '">', 'Cho phép chênh lệch đơn giá nhỏ (mặc định 0,5%). Số lượng vượt GRN luôn bị chặn bất kể ngưỡng.') +
          field('Phí gói Verified Premium Supplier (₫/tháng)', '<input type="number" step="50000" min="0" name="premium_fee_month" value="' + s.premium_fee_month + '">') +
          '<div class="err" id="modal-err"></div><button class="btn" type="submit">' + ic('check') + ' Lưu cấu hình</button></div>') + '</form>' +
        card('Quản lý dữ liệu & Sao lưu', '<div class="col" style="gap:12px"><p class="sm muted">Dữ liệu hiện được lưu cục bộ trong <code>localStorage</code> theo mô hình CSDL quan hệ (26 bảng, kiểm tra khóa ngoại & transaction atomic).</p>' +
          '<button class="btn outline" data-act="exportJson">' + ic('download') + ' Tải xuống toàn bộ CSDL (JSON)</button>' +
          '<button class="btn danger outline" data-act="resetDemo">' + ic('refresh') + ' Khôi phục dữ liệu demo ban đầu</button></div>') + '</div>'
    };
  }, { roles: ['admin'] });
  App.form.saveSettings = d => App.do(() => svc.updateSettings(App.uid(), { price_tolerance_pct: d.price_tolerance_pct, premium_fee_month: d.premium_fee_month }), 'Đã cập nhật cấu hình hệ thống');
  App.act.exportJson = () => {
    const dump = {}; DB.TABLES.forEach(t => { dump[t] = DB.all(t); });
    const b = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'supplylink-db-backup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  };
  App.act.resetDemo = () => App.confirm('Khôi phục dữ liệu demo?', 'Mọi giao dịch bạn vừa tạo thêm trong trình duyệt sẽ được đặt lại về bộ dữ liệu mẫu ban đầu.', 'Khôi phục', () => { DB.reset(); window.SupplyLinkSeed.run(DB); App.toast('Đã khôi phục dữ liệu demo ban đầu', 'ok'); App.refresh(); }, true);

  App.route('/acceptance', (p, q, me) => {
    const res = App.state.accResult;
    const renderSuite = (title, r) => '<div class="mt-4"><h3 class="mb-2">' + title + ' (' + r.steps.filter(s => s.ok).length + '/' + r.steps.length + ')</h3>' +
      r.steps.map(s => '<div class="row between" style="padding:10px 14px;border-bottom:1px solid #EEF2F8"><div class="grow"><div class="bold sm">' + s.n + '. ' + esc(s.title) + '</div><div class="xs muted">' + esc(s.detail) + '</div></div>' + (s.ok ? '<span class="badge b-green">PASS</span>' : '<span class="badge b-red">FAIL</span>') + '</div>').join('') + '</div>';
    const body = res ? '<div class="mt-4">' + banner(res.ok ? 'good' : 'bad', res.ok ? '<b>ĐẠT TOÀN BỘ TIÊU CHÍ NGHIỆM THU (' + (res.multi.steps.length + res.match.steps.length) + '/' + (res.multi.steps.length + res.match.steps.length) + ')!</b>' : '<b>Có bước chưa đạt!</b>') +
      renderSuite('Phần A · Multi-Supplier Discovery → 4/5 Báo giá → So sánh → PO → 3-Way Match', res.multi) +
      renderSuite('Phần B · End-to-End Three-Way Matching & Discrepancy Resolution (14 bước)', res.match) + '</div>' : '';
    return {
      title: 'Nghiệm thu E2E',
      html: pageHead('Kiểm thử Nghiệm thu End-to-End', 'Tự động kiểm chứng cả luồng Multi-Supplier Discovery/Quotation lẫn luồng Three-Way Matching & Discrepancy', '<a class="btn outline" href="acceptance.html" target="_blank">Mở trang Nghiệm thu độc lập ↗</a>') +
        card('Bảng điều khiển kiểm thử', '<div class="row wrap"><button class="btn" data-act="runAccMem">' + ic('play') + ' Chạy kiểm thử độc lập (bộ nhớ tạm)</button><button class="btn outline" data-act="runAccLive">' + ic('db') + ' Chạy & ghi vào CSDL hiện tại để xem chứng từ</button></div>' + body)
    };
  }, { roles: ['admin'] });
  App.act.runAccMem = () => {
    const tmp = SLDB.create({ storage: 'memory' }); window.SupplyLinkSeed.run(tmp);
    const multi = window.SupplyLinkAcceptance.runMulti(tmp), match = window.SupplyLinkAcceptance.run(tmp);
    App.state.accResult = { multi: multi, match: match, ok: multi.ok && match.ok }; App.refresh();
  };
  App.act.runAccLive = () => {
    const multi = window.SupplyLinkAcceptance.runMulti(DB), match = window.SupplyLinkAcceptance.run(DB);
    App.state.accResult = { multi: multi, match: match, ok: multi.ok && match.ok }; App.toast('Đã ghi giao dịch E2E vào CSDL hiện tại', 'ok'); App.refresh();
  };

  /* ======================= SHARED: TEAM & PROFILE ======================= */
  App.route('/team', (p, q, me) => {
    const members = DB.where('users', u => u.company_id === me.company_id);
    const cols = [
      { h: 'Họ tên', f: u => '<b>' + esc(u.name) + '</b><div class="xs muted">' + esc(u.email) + '</div>' },
      { h: 'Vai trò', f: u => '<span class="tag">' + esc(SLDB.ROLE_LABEL[u.role]) + '</span>' },
      { h: 'Trạng thái', f: u => badge('user', u.status) },
      { h: '', f: u => u.id === me.id ? '<span class="xs muted">Bạn</span>' : '<button class="btn sm outline" data-act="userToggle" data-id="' + u.id + '" data-st="' + (u.status === 'active' ? 'disabled' : 'active') + '">' + (u.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt') + '</button>' }
    ];
    return {
      title: 'Nhân sự',
      html: pageHead('Quản lý nhân sự doanh nghiệp', 'Phân tách vai trò mua hàng – phê duyệt PO – nhận hàng (GRN) để bảo đảm kiểm soát nội bộ', '<button class="btn" data-act="teamAdd">' + ic('plus') + ' Thêm nhân sự</button>') +
        (me.side === 'buyer' ? banner('info', '<b>Nguyên tắc phân tách nhiệm vụ:</b> Nhân viên mua hàng tạo RFQ & PO; Quản lý phê duyệt PO (không thể tự duyệt PO mình tạo); Nhân viên nhận hàng lập & sửa GRN theo chứng từ thực tế.') : '') +
        card('', table(cols, members), { flush: true })
    };
  }, { roles: ['buyer_approver', 'supplier_sales'] });

  App.act.teamAdd = () => {
    const me = App.me();
    const roles = me.side === 'buyer'
      ? [['buyer_purchaser', 'Nhân viên mua hàng (tạo RFQ, lập PO)'], ['buyer_receiving', 'Nhân viên nhận hàng (lập & sửa GRN)'], ['buyer_approver', 'Quản lý phê duyệt (duyệt PO, thanh toán)']]
      : [['supplier_sales', 'Kinh doanh nhà cung cấp']];
    formModal({
      id: 'teamAdd', title: 'Thêm tài khoản nhân sự',
      body: '<div class="col" style="gap:12px">' + field('Họ và tên', '<input name="name">') + field('Email công việc', '<input type="email" name="email">') +
        field('Vai trò', '<select name="role">' + roles.map(r => '<option value="' + r[0] + '">' + esc(r[1]) + '</option>').join('') + '</select>') +
        field('Mật khẩu khởi tạo', '<input type="password" name="password" value="demo123">') + '</div>', submit: 'Tạo tài khoản'
    });
  };
  App.form.teamAdd = d => App.do(() => svc.addTeamMember(App.uid(), d), 'Đã thêm nhân sự mới');

  App.route('/profile', (p, q, me) => {
    const co = me.company, cats = DB.all('categories');
    return {
      title: 'Hồ sơ doanh nghiệp',
      html: pageHead('Hồ sơ doanh nghiệp', 'Thông tin pháp lý và liên hệ của ' + esc(co.name), badge('co', co.status)) +
        '<form data-form="saveProfile" novalidate>' + card('Thông tin doanh nghiệp', '<div class="form-grid">' +
          field('Tên doanh nghiệp', '<input value="' + esc(co.name) + '" readonly>') +
          field('Mã số thuế', '<input value="' + esc(co.tax_code) + '" readonly>') +
          field('Người liên hệ chính', '<input name="contact_name" value="' + esc(co.contact_name) + '">') +
          field('Số điện thoại', '<input name="phone" value="' + esc(co.phone) + '">') +
          field('Địa chỉ', '<input name="address" value="' + esc(co.address) + '">', '', 'full') +
          field('Giới thiệu năng lực / nhu cầu', '<textarea name="description">' + esc(co.description || '') + '</textarea>', '', 'full') +
          (me.side === 'supplier' ? '<div class="field full"><label>Nhóm hàng cung cấp</label><div class="chip-row">' + cats.map(c => '<label class="check"><input type="checkbox" name="categories[]" value="' + c.id + '" ' + ((co.categories || []).indexOf(c.id) >= 0 ? 'checked' : '') + '>' + esc(c.name) + '</label>').join('') + '</div></div>' : '') +
          '</div><div class="err" id="modal-err"></div><div class="row end mt-4"><button class="btn" type="submit">' + ic('check') + ' Cập nhật hồ sơ</button></div>') + '</form>'
    };
  });
  App.form.saveProfile = d => App.do(() => svc.updateProfile(App.uid(), { contact_name: d.contact_name, phone: d.phone, address: d.address, description: d.description, categories: d['categories[]'] || undefined }), 'Đã cập nhật hồ sơ doanh nghiệp');
})();
