/* SupplyLink B2B — shared views: auth, RFQ, PO, invoice (3-way matching), cases, trace, lists */
(function () {
  'use strict';
  const App = window.App, DB = App.db, svc = App.svc, U = App.ui, SLDB = window.SupplyLinkDB;
  const { esc, num, money, date, dt, ago, ic, badge, table, kpi, pageHead, banner, card, tabs, field, link, ISSUE, OWNER, sum, pct, daysLeft } = U;
  App.state = App.state || {};
  App.views = App.views || {};
  const tabAct = (name, key) => { App.act[name] = d => { App.state[key] = d.id; App.refresh(); }; };
  const nm = id => esc(DB.name(id));
  const notFound = what => ({ title: 'Không tìm thấy', html: banner('bad', '<b>Không tìm thấy ' + what + '</b> hoặc bạn không có quyền xem.') + '<a class="btn outline" href="#/dashboard">Về Dashboard</a>' });
  const PO_ACTIVE = ['approved', 'supplier_accepted', 'in_delivery', 'partially_received', 'received', 'invoiced', 'closed'];

  function formModal(o) {
    return App.modal({
      title: o.title, size: o.size,
      body: '<form id="f-' + o.id + '" data-form="' + o.id + '" novalidate>' + o.body + '<div class="err" id="modal-err"></div></form>',
      footer: '<button class="btn outline" type="button" data-act="closeModal">Hủy</button><button class="btn ' + (o.cls || '') + '" type="submit" form="f-' + o.id + '">' + (o.submit || 'Xác nhận') + '</button>'
    });
  }
  App.formModal = formModal;
  const hid = (n, v) => '<input type="hidden" name="' + n + '" value="' + esc(v) + '">';
  const num0 = v => (v === '' || v == null ? 0 : Number(v));

  /* ---------------- scoped data ---------------- */
  const S = App.scope = {
    rfqs(me) {
      if (me.side === 'buyer') return DB.where('rfqs', r => r.buyer_id === me.company_id);
      if (me.side === 'supplier') { const ids = DB.where('rfq_invites', i => i.supplier_id === me.company_id).map(i => i.rfq_id); return DB.where('rfqs', r => ids.indexOf(r.id) >= 0 && r.status !== 'draft'); }
      return DB.all('rfqs').slice();
    },
    pos(me) {
      if (me.side === 'buyer') return DB.where('purchase_orders', p => p.buyer_id === me.company_id);
      if (me.side === 'supplier') return DB.where('purchase_orders', p => p.supplier_id === me.company_id && ['pending_approval', 'rejected'].indexOf(p.status) < 0);
      return DB.all('purchase_orders').slice();
    },
    invoices(me) {
      if (me.side === 'buyer') return DB.where('invoices', i => DB.find('purchase_orders', i.po_id).buyer_id === me.company_id);
      if (me.side === 'supplier') return DB.where('invoices', i => i.supplier_id === me.company_id);
      return DB.all('invoices').slice();
    },
    cases(me) {
      if (me.side === 'buyer') return DB.where('discrepancy_cases', c => c.buyer_id === me.company_id);
      if (me.side === 'supplier') return DB.where('discrepancy_cases', c => c.supplier_id === me.company_id);
      return DB.all('discrepancy_cases').slice();
    },
    payments(me) {
      if (me.side === 'buyer') return DB.where('payments', p => p.buyer_id === me.company_id);
      if (me.side === 'supplier') return DB.where('payments', p => p.supplier_id === me.company_id);
      return DB.all('payments').slice();
    }
  };
  const byDate = f => (a, b) => (a[f] < b[f] ? 1 : -1);
  const canAccessPO = (me, po) => me.side === 'admin' || (me.side === 'buyer' && po.buyer_id === me.company_id) || (me.side === 'supplier' && po.supplier_id === me.company_id && ['pending_approval', 'rejected'].indexOf(po.status) < 0);
  const verifiedCo = me => me.side === 'admin' || (me.company && me.company.status === 'verified');

  /* ======================= AUTH ======================= */
  App.views.login = function (q) {
    const demos = [
      ['purchaser@tanthinh.vn', 'Nguyễn Minh Anh', 'Buyer · Nhân viên mua hàng'], ['manager@tanthinh.vn', 'Trần Quốc Bảo', 'Buyer · Quản lý phê duyệt PO'],
      ['warehouse@tanthinh.vn', 'Lê Thị Hoa', 'Buyer · Nhân viên nhận hàng (GRN)'], ['sales@minhlong.vn', 'Trần Văn Long', 'Supplier · Minh Long Industrial'],
      ['sales@safetyfirst.vn', 'Ngô Thanh Tùng', 'Supplier · Safety First VN'], ['sales@demo01.supplylink.demo', 'Demo Supplier 01', 'Báo giá mẫu RFQ-2026-001 (đã gửi)'],
      ['sales@demo05.supplylink.demo', 'Demo Supplier 05', 'RFQ Inbox · Đang chờ báo giá RFQ-2026-001'], ['admin@supplylink.vn', 'Hà Thu Trang', 'Admin · Platform Manager']
    ];
    const mode = App.state.authMode || 'login';
    const cats = DB.all('categories');
    return '<div class="auth"><div class="auth-l"><div><a class="brand" href="index.html" style="padding:0"><span class="logo-mark">' + App.logoSvg() + '</span><span>SupplyLink<small>B2B Procurement Platform</small></span></a>' +
      '<h1 style="font-size:38px;margin-top:64px;line-height:1.15">Từ RFQ đến Thanh toán.<br><span style="color:#7DB7FF">Một quy trình. Một sổ cái.</span></h1><p style="margin-top:16px;color:#B8C9E8;font-size:16px;max-width:480px">Nền tảng quản lý quy trình mua hàng công nghiệp cho doanh nghiệp sản xuất vừa và nhỏ: so sánh báo giá, phê duyệt PO, xác nhận nhận hàng và tự động đối chiếu hóa đơn 3 bên.</p>' +
      '<div class="col mt-5" style="gap:14px;color:#DCE8FF">' + ['Báo giá song song từ nhà cung cấp đã xác minh', 'Phê duyệt PO có phân tách nhiệm vụ', 'Three-Way Matching PO – GRN – Invoice tự động', 'Nhật ký kiểm toán & lịch sử phiên bản chứng từ'].map(t => '<div class="row">' + ic('checkc', 's20') + t + '</div>').join('') + '</div></div>' +
      '<div class="xs" style="color:#8FA6CF">© 2026 SupplyLink B2B · Đồ án Hệ thống Thông tin Quản lý · Nhóm 07 – HCMUT</div></div>' +
      '<div class="auth-r"><div class="auth-box"><div class="tabs mb-4"><button class="tab ' + (mode === 'login' ? 'on' : '') + '" data-act="authMode" data-id="login">Đăng nhập</button><button class="tab ' + (mode === 'register' ? 'on' : '') + '" data-act="authMode" data-id="register">Đăng ký doanh nghiệp</button></div>' +
      (mode === 'login' ?
        '<h1>Chào mừng trở lại</h1><p class="muted mt-1 mb-4">Đăng nhập để tiếp tục quản lý giao dịch mua bán.</p><form data-form="login" class="col" style="gap:14px" novalidate>' + field('Email', '<input type="email" name="email" placeholder="ten@congty.vn" autocomplete="username">') + field('Mật khẩu', '<input type="password" name="password" placeholder="••••••••" autocomplete="current-password">') + '<div class="err" id="modal-err"></div><button class="btn lg" type="submit">Đăng nhập</button></form>' +
        '<div class="mt-5"><div class="lbl-t mb-2">Tài khoản demo <span class="muted" style="font-weight:400">(mật khẩu: demo123)</span></div><div class="demo-acc">' + demos.map(d => '<button class="demo-btn" data-act="demoLogin" data-email="' + d[0] + '"><b>' + d[1] + '</b><span>' + d[2] + '</span></button>').join('') + '</div></div>' :
        '<h1>Đăng ký doanh nghiệp</h1><p class="muted mt-1 mb-4">Hồ sơ sẽ được Platform Manager xác minh trước khi bạn tạo giao dịch.</p><form data-form="register" class="form-grid" novalidate>' +
        field('Loại hình', '<select name="type" data-change="regType"><option value="buyer">Buyer – Doanh nghiệp sản xuất cần mua hàng</option><option value="supplier">Supplier – Nhà phân phối / sản xuất</option></select>', '', 'full') +
        field('Tên doanh nghiệp', '<input name="company_name">', '', 'full') + field('Mã số thuế', '<input name="tax_code" placeholder="10 chữ số">') + field('Tỉnh / Thành phố', '<input name="city" value="TP. Hồ Chí Minh">') +
        field('Địa chỉ', '<input name="address">', '', 'full') + field('Người liên hệ', '<input name="contact_name">') + field('Điện thoại', '<input name="phone" type="tel">') +
        field('Email đăng nhập', '<input type="email" name="email">') + field('Mật khẩu', '<input type="password" name="password" placeholder="Tối thiểu 6 ký tự">') +
        '<div class="field full hidden" id="reg-cats"><label>Nhóm hàng cung cấp</label><div class="chip-row">' + cats.map(c => '<label class="check"><input type="checkbox" name="categories[]" value="' + c.id + '">' + esc(c.name) + '</label>').join('') + '</div></div>' +
        '<div class="err full" id="modal-err"></div><button class="btn lg full" type="submit">Gửi hồ sơ đăng ký</button></form>') +
      '</div></div></div>';
  };
  App.act.authMode = d => { App.state.authMode = d.id; document.getElementById('root').innerHTML = App.views.login({}); };
  App.change.regType = el => { document.getElementById('reg-cats').classList.toggle('hidden', el.value !== 'supplier'); };
  App.act.demoLogin = d => { App.login(d.email, 'demo123'); location.hash = '#/dashboard'; App.refresh(); };
  App.form.login = d => { App.login(d.email, d.password); const n = App.parse().q.next; location.hash = n ? decodeURIComponent(n) : '#/dashboard'; App.refresh(); };
  App.form.register = d => {
    svc.registerBusiness({ type: d.type, company_name: d.company_name, tax_code: d.tax_code, city: d.city, address: d.address, contact_name: d.contact_name, phone: d.phone, email: d.email, password: d.password, categories: d['categories[]'] || [] });
    App.login(d.email, d.password); location.hash = '#/dashboard'; App.refresh(); App.toast('Đã gửi hồ sơ. Vui lòng chờ Platform Manager xác minh.', 'ok');
  };

  /* ======================= NOTIFICATIONS ======================= */
  App.route('/notifications', (p, q, me) => {
    const list = DB.notificationsFor(me);
    return { title: 'Thông báo', html: pageHead('Thông báo', 'Cảnh báo sai lệch, yêu cầu phê duyệt và cập nhật chứng từ', '<button class="btn outline" data-act="markAllRead">Đánh dấu đã đọc tất cả</button>') + card('', list.length ? list.map(n => App.ntfRow(n, me)).join('') : '<div class="empty">Chưa có thông báo</div>', { flush: true }) };
  });

  /* ======================= RFQ ======================= */
  tabAct('tabRfq', 'rfqTab');
  App.route('/rfqs', (p, q, me) => {
    let list = S.rfqs(me).sort(byDate('created_at'));
    if (me.side === 'supplier') return supplierInbox(me, list);
    const tab = App.state.rfqTab || 'all';
    const counts = { all: list.length };
    ['draft', 'open', 'awarded', 'closed', 'cancelled'].forEach(s => { counts[s] = list.filter(r => r.status === s).length; });
    const tl = [{ id: 'all', label: 'Tất cả', n: counts.all }, { id: 'open', label: 'Đang mở', n: counts.open }, { id: 'awarded', label: 'Đã trao thầu', n: counts.awarded }, { id: 'closed', label: 'Đã đóng', n: counts.closed }].concat(me.side === 'buyer' ? [{ id: 'draft', label: 'Nháp', n: counts.draft }] : []).concat([{ id: 'cancelled', label: 'Đã hủy', n: counts.cancelled }]);
    if (tab !== 'all') list = list.filter(r => r.status === tab);
    const cols = [{ h: 'Mã RFQ', f: r => '<a class="mono bold" href="#/rfq/' + r.id + '">' + r.id + '</a>' }, { h: 'Tiêu đề', f: r => '<b>' + esc(r.title) + '</b><div class="xs muted">' + esc((DB.find('categories', r.category_id) || {}).name) + '</div>' }];
    if (me.side !== 'buyer') cols.push({ h: 'Buyer', f: r => nm(r.buyer_id) });
    cols.push({ h: 'Hạn báo giá', f: r => { const d = daysLeft(r.deadline); return date(r.deadline) + (r.status === 'open' ? '<div class="xs ' + (d <= 1 ? 'bold' : 'muted') + '" style="' + (d <= 1 ? 'color:var(--red)' : '') + '">' + (d >= 0 ? 'còn ' + d + ' ngày' : 'quá hạn') + '</div>' : ''); } });
    if (me.side === 'supplier') cols.push({ h: 'Phản hồi của tôi', f: r => { const q = DB.where('quotations', x => x.rfq_id === r.id && x.supplier_id === me.company_id && x.status !== 'withdrawn')[0]; if (q) return badge('quo', q.status); const iv = DB.where('rfq_invites', i => i.rfq_id === r.id && i.supplier_id === me.company_id)[0]; return badge('invite', iv.status); } });
    else cols.push({ h: 'Phản hồi NCC', f: r => { const x = DB.rfqResponses(r.id); if (!x.invited) return '—'; return '<b>' + x.invited + '</b> mời · <b style="color:var(--green)">' + x.quoted + '</b> báo giá · <span style="color:' + (x.pending ? 'var(--amber)' : 'var(--muted)') + '">' + x.pending + ' chờ</span>'; } });
    cols.push({ h: 'Trạng thái', f: r => U.rfqBadge(r) + (r.demo ? ' <span class="tag">Demo</span>' : '') }, { h: 'Ngày tạo', f: r => '<span class="muted">' + date(r.created_at) + '</span>' });
    const act = me.side === 'buyer' && (me.role === 'buyer_purchaser' || me.role === 'buyer_approver') ? '<a class="btn outline" href="#/suppliers">' + ic('search') + ' Tìm nhà cung cấp</a><a class="btn" href="#/rfq/new">' + ic('plus') + ' Tạo RFQ</a>' : '';
    return { title: 'My RFQs', html: pageHead('My RFQs & Báo giá nhận được', 'Chọn một RFQ để xem Received Quotations, so sánh song song và tạo PO', act) + card('', tabs(tl, tab, 'tabRfq') + table(cols, list, { href: r => '#/rfq/' + r.id, empty: 'Chưa có RFQ', emptyHint: me.side === 'buyer' ? 'Bắt đầu bằng cách tìm nhà cung cấp và tạo RFQ đầu tiên.' : '', icon: 'clip' }), { flush: true }) };
  });

  function supplierInbox(me, list) {
    const tab = App.state.inboxTab || 'pending';
    const my = r => DB.where('quotations', x => x.rfq_id === r.id && x.supplier_id === me.company_id && x.status !== 'withdrawn')[0];
    const inv = r => DB.where('rfq_invites', i => i.rfq_id === r.id && i.supplier_id === me.company_id)[0];
    const g = {
      pending: r => r.status === 'open' && !my(r) && inv(r).status !== 'declined',
      quoted: r => !!my(r),
      other: r => !my(r) && !(r.status === 'open' && inv(r).status !== 'declined')
    };
    const tl = [{ id: 'pending', label: 'Chờ báo giá', n: list.filter(g.pending).length }, { id: 'quoted', label: 'Đã báo giá', n: list.filter(g.quoted).length }, { id: 'other', label: 'Đã đóng / Từ chối', n: list.filter(g.other).length }, { id: 'all', label: 'Tất cả', n: list.length }];
    const shown = tab === 'all' ? list : list.filter(g[tab]);
    const cols = [
      { h: 'Mã RFQ', f: r => '<a class="mono bold" href="#/rfq/' + r.id + '">' + r.id + '</a>' },
      { h: 'Yêu cầu của Buyer', f: r => { const l = DB.where('rfq_lines', x => x.rfq_id === r.id); return '<b>' + esc(r.title) + '</b><div class="xs muted">' + nm(r.buyer_id) + ' · ' + l.map(x => num(x.qty) + ' ' + esc(x.unit)).join(', ') + ' · giao ' + esc(r.delivery_address || '—') + '</div>'; } },
      { h: 'Hạn báo giá', f: r => { const d = daysLeft(r.deadline); return date(r.deadline) + (r.status === 'open' ? '<div class="xs" style="color:' + (d <= 1 ? 'var(--red)' : 'var(--muted)') + '">' + (d >= 0 ? 'còn ' + d + ' ngày' : 'quá hạn') + '</div>' : ''); } },
      { h: 'Phản hồi của tôi', f: r => { const x = my(r); return x ? badge('quo', x.status) + '<div class="xs muted">' + money(x.total) + '</div>' : badge('invite', inv(r).status); } },
      { h: 'Trạng thái RFQ', f: r => badge('rfq', r.status) + (r.demo ? ' <span class="tag">Demo</span>' : '') },
      { h: 'Nhận lúc', f: r => '<span class="muted">' + ago(inv(r).at) + '</span>' }
    ];
    return { title: 'RFQ Inbox', html: pageHead('RFQ Inbox', 'Các RFQ được Buyer gửi riêng cho doanh nghiệp của bạn. Bạn chỉ thấy báo giá của chính mình — không truy cập được giá của nhà cung cấp khác.', '') + card('', tabs(tl, tab, 'tabInbox') + table(cols, shown, { href: r => '#/rfq/' + r.id, empty: 'Hộp thư RFQ trống', icon: 'clip' }), { flush: true }) };
  }
  tabAct('tabInbox', 'inboxTab');

  const lineRow = (v) => '<tr><td><input name="ln_name[]" list="plist" data-change="lineName" value="' + esc(v.name || '') + '" placeholder="Tên sản phẩm"></td><td><input name="ln_spec[]" value="' + esc(v.spec || '') + '" placeholder="Thông số kỹ thuật"></td><td><input type="number" name="ln_qty[]" min="1" value="' + esc(v.qty || '') + '"></td><td><input name="ln_unit[]" value="' + esc(v.unit || '') + '" style="min-width:70px" placeholder="cái"></td><td><input type="hidden" name="ln_pid[]" value="' + esc(v.pid || '') + '"><button type="button" class="icon-btn" data-act="delLine" aria-label="Xóa dòng">' + ic('trash', 's14') + '</button></td></tr>';
  function supplierChecks(catId, selectedIds) {
    const sups = DB.where('companies', c => c.type === 'supplier' && c.status === 'verified' && (c.categories || []).indexOf(catId) >= 0);
    if (!sups.length) return '<div class="muted sm">Chưa có nhà cung cấp đã xác minh cho nhóm hàng này.</div>';
    return sups.map(s => {
      const st = DB.supplierStats(s.id);
      const checked = selectedIds && selectedIds.length ? selectedIds.indexOf(s.id) >= 0 : true;
      const perf = st.score != null ? (st.rating ? '★ ' + st.rating.toFixed(1) + ' · ' : '') + 'Hiệu suất ' + st.score + '/100' : 'Chưa có lịch sử giao dịch';
      return '<label class="check"><input type="checkbox" name="invite[]" value="' + s.id + '" ' + (checked ? 'checked' : '') + ' data-change="invCount"><div class="grow"><b>' + esc(s.name) + '</b>' + (s.demo ? ' <span class="tag">Demo</span>' : '') + (s.premium ? ' <span class="badge b-violet">Premium</span>' : '') + '<div class="xs muted">' + esc(s.city) + ' · ' + esc(s.delivery_area || '') + '</div><div class="xs" style="color:var(--blue-600)">' + perf + '</div></div></label>';
    }).join('');
  }
  App.route('/rfq/new', (p, q, me) => {
    if (me.role !== 'buyer_purchaser' && me.role !== 'buyer_approver') return { title: 'Tạo RFQ', html: banner('bad', '<b>Chỉ Nhân viên mua hàng / Quản lý mới được tạo RFQ.</b>') };
    const cats = DB.all('categories');
    const preSups = (App.inviteSuppliers || []).slice();
    const cart = App.cart.map(id => DB.find('products', id)).filter(Boolean);
    const rows = cart.length ? cart.map(c => lineRow({ name: c.name, spec: c.spec, qty: c.moq, unit: c.unit, pid: c.id })).join('') : lineRow({});
    const d1 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), d2 = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    let initCat = App.state.rfqCat || cats[0].id;
    if (cart.length) initCat = cart[0].category_id;
    else if (preSups.length) {
      const firstSup = DB.find('companies', preSups[0]);
      if (firstSup && firstSup.categories && firstSup.categories.length) initCat = firstSup.categories[0];
    }
    const nextRfq = DB.peekId('RFQ', true);
    return {
      title: 'Tạo RFQ mới', html: pageHead('Tạo yêu cầu báo giá (RFQ)', 'Gửi cùng một RFQ tới nhiều nhà cung cấp đã xác minh để nhận và so sánh báo giá công bằng', '<a class="btn outline" href="#/suppliers">' + ic('search') + ' Tìm nhà cung cấp</a><a class="btn outline" href="#/rfqs">Hủy</a>') +
        '<form data-form="rfqNew" novalidate class="grid g-main"><div class="col" style="gap:16px">' +
        card('Thông tin chung', '<div class="form-grid">' +
          field('Mã RFQ (tự động cấp)', '<input value="' + esc(nextRfq) + '" readonly class="mono bold">') +
          field('Nhóm hàng', '<select name="category_id" data-change="rfqCat">' + cats.map(c => '<option value="' + c.id + '" ' + (c.id === initCat ? 'selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select>') +
          field('Tên sản phẩm / Tiêu đề RFQ', '<input name="title" placeholder="VD: Găng tay bảo hộ phủ Nitrile – 1.000 đôi">', '', 'full') +
          field('Hạn nộp báo giá', '<input type="date" name="deadline" value="' + d1 + '">') + field('Ngày cần giao hàng', '<input type="date" name="delivery_date" value="' + d2 + '">') +
          field('Địa điểm giao hàng', '<input name="delivery_address" value="' + esc(me.company.address + (me.company.city ? ', ' + me.company.city : '')) + '">', '', 'full') +
          field('Yêu cầu bổ sung / Điều kiện kỹ thuật', '<textarea name="notes" placeholder="Tiêu chuẩn chất lượng, chứng chỉ CO/CQ, điều kiện thanh toán mong muốn…"></textarea>', '', 'full') +
          field('Tài liệu kỹ thuật đính kèm (nếu có)', '<input type="file" id="rfq-files" multiple>', 'Tên tệp được lưu kèm RFQ để các NCC nhận cùng thông số.') +
          '</div>') +
        card('Dòng hàng & Thông số kỹ thuật', '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Sản phẩm</th><th>Thông số kỹ thuật</th><th class="r">Số lượng</th><th>Đơn vị</th><th></th></tr></thead><tbody id="ln-body">' + rows + '</tbody></table></div><div class="mt-3"><button type="button" class="btn outline sm" data-act="addLine">' + ic('plus', 's14') + ' Thêm dòng</button></div><datalist id="plist"></datalist>') +
        '</div><div class="col" style="gap:16px">' + card('Mời nhiều nhà cung cấp', '<div class="row between mb-2"><span class="sm bold" id="inv-cnt">Đã chọn 0 nhà cung cấp</span><div class="row"><button type="button" class="btn sm outline" data-act="invAll" data-v="1">Chọn tất cả</button><button type="button" class="btn sm outline" data-act="invAll" data-v="0">Bỏ chọn</button></div></div><div class="sm muted mb-3">Chỉ hiển thị nhà cung cấp <b>đã xác minh</b> thuộc nhóm hàng đã chọn.</div><div class="checks" id="sup-list">' + supplierChecks(initCat, preSups) + '</div>') +
        card('Phát hành', '<div class="col"><button class="btn" type="submit" value="publish">' + ic('send') + ' Phát hành RFQ</button><button class="btn outline" type="submit" value="draft">Lưu nháp</button><div class="hint muted xs">Sau khi phát hành, tất cả NCC được chọn sẽ nhận cùng một RFQ trong RFQ Inbox.</div></div>') + '</div></form>',
      after: () => { fillPlist(initCat); App.cart = []; App.inviteSuppliers = []; if (App.change.invCount) App.change.invCount(); }
    };
  });
  function fillPlist(catId) {
    const dl = document.getElementById('plist'); if (!dl) return;
    const seen = {}; dl.innerHTML = DB.where('products', p => p.category_id === catId && p.active).filter(p => !seen[p.name] && (seen[p.name] = 1)).map(p => '<option value="' + esc(p.name) + '">' + esc(p.spec) + '</option>').join('');
  }
  App.change.invCount = () => { const el = document.getElementById('inv-cnt'); if (el) el.textContent = 'Đã chọn ' + document.querySelectorAll('#sup-list input[name="invite[]"]:checked').length + ' nhà cung cấp'; };
  App.act.invAll = d => { document.querySelectorAll('#sup-list input[name="invite[]"]').forEach(c => { c.checked = d.v === '1'; }); App.change.invCount(); };
  App.change.rfqCat = el => { document.getElementById('sup-list').innerHTML = supplierChecks(el.value); fillPlist(el.value); App.change.invCount(); };
  App.change.lineName = el => {
    const pr = DB.where('products', p => p.name === el.value)[0]; if (!pr) return;
    const tr = el.closest('tr'); tr.querySelector('[name="ln_spec[]"]').value = pr.spec; tr.querySelector('[name="ln_unit[]"]').value = pr.unit; tr.querySelector('[name="ln_pid[]"]').value = pr.id; const q = tr.querySelector('[name="ln_qty[]"]'); if (!q.value) q.value = pr.moq;
  };
  App.act.addLine = () => { document.getElementById('ln-body').insertAdjacentHTML('beforeend', lineRow({})); };
  App.act.delLine = (d, el) => { const b = document.getElementById('ln-body'); if (b.rows.length > 1) el.closest('tr').remove(); else App.toast('RFQ cần ít nhất một dòng hàng', 'err'); };
  App.form.rfqNew = (d, f, e) => {
    const names = [].concat(d['ln_name[]'] || []), specs = [].concat(d['ln_spec[]'] || []), qtys = [].concat(d['ln_qty[]'] || []), units = [].concat(d['ln_unit[]'] || []), pids = [].concat(d['ln_pid[]'] || []);
    const lines = names.map((n, i) => ({ product_name: n, spec: specs[i], qty: qtys[i], unit: units[i], product_id: pids[i] || null })).filter(l => l.product_name || l.qty);
    const fi = document.getElementById('rfq-files');
    const attachments = fi && fi.files ? Array.from(fi.files).map(x => ({ name: x.name, size: x.size })) : [];
    const draft = e.submitter && e.submitter.value === 'draft';
    const id = svc.createRFQ(App.uid(), { title: d.title, category_id: d.category_id, deadline: d.deadline, delivery_date: d.delivery_date, delivery_address: d.delivery_address, notes: d.notes, attachments: attachments, lines: lines, invite_ids: d['invite[]'] || [] }, !draft);
    App.toast(draft ? 'Đã lưu nháp ' + id : 'Đã phát hành ' + id + ' tới ' + (d['invite[]'] || []).length + ' nhà cung cấp', 'ok'); location.hash = '#/rfq/' + id;
  };

  App.route('/rfq/:id', (p, q, me) => {
    const r = DB.find('rfqs', p.id); if (!r) return notFound('RFQ');
    const invite = me.side === 'supplier' ? DB.where('rfq_invites', i => i.rfq_id === r.id && i.supplier_id === me.company_id)[0] : null;
    if ((me.side === 'buyer' && r.buyer_id !== me.company_id) || (me.side === 'supplier' && (!invite || r.status === 'draft'))) return notFound('RFQ');
    if (me.side === 'supplier') svc.viewRFQ(App.uid(), r.id);
    const lines = DB.where('rfq_lines', l => l.rfq_id === r.id);
    const cat = DB.find('categories', r.category_id);
    const po = DB.where('purchase_orders', x => x.rfq_id === r.id && ['rejected', 'supplier_rejected', 'cancelled'].indexOf(x.status) < 0)[0];
    const isBuyer = me.side === 'buyer' && (me.role === 'buyer_purchaser' || me.role === 'buyer_approver');
    const resp = DB.rfqResponses(r.id);
    let acts = '';
    if (isBuyer && r.status === 'draft') acts += '<button class="btn" data-act="rfqPublish" data-id="' + r.id + '">' + ic('send') + ' Phát hành</button>';
    if (isBuyer && r.status === 'open') acts += '<button class="btn outline" data-act="rfqClose" data-id="' + r.id + '">Đóng nhận báo giá</button>';
    if (isBuyer && ['draft', 'open', 'closed'].indexOf(r.status) >= 0) acts += '<button class="btn danger outline" data-act="rfqCancel" data-id="' + r.id + '">Hủy RFQ</button>';
    if (po) acts += '<a class="btn outline" href="#/po/' + po.id + '">' + ic('file') + ' Xem ' + po.id + '</a><a class="btn outline" href="#/trace/' + po.id + '">' + ic('link') + ' Truy vết</a>';
    const attHtml = (r.attachments && r.attachments.length) ? '<div class="mt-2 row wrap sm"><span class="muted">Đính kèm:</span>' + r.attachments.map(a => '<span class="tag">' + esc(a.name) + '</span>').join('') + '</div>' : '';
    const info = '<div class="grid g4">' + [['Buyer', nm(r.buyer_id)], ['Nhóm hàng', esc(cat.name)], ['Hạn báo giá', date(r.deadline) + (r.status === 'open' ? ' <span class="muted xs">(còn ' + daysLeft(r.deadline) + ' ngày)</span>' : '')], ['Cần giao', date(r.delivery_date)], ['Địa điểm giao', esc(r.delivery_address || '—')], ['Tạo bởi', esc((DB.find('users', r.created_by) || {}).name)], ['Ngày tạo', dt(r.created_at)], ['Trạng thái', U.rfqBadge(r)]].map(x => '<div><div class="xs muted">' + x[0] + '</div><div class="bold">' + x[1] + '</div></div>').join('') + '</div>' + (r.notes ? '<div class="mt-3 sm"><span class="muted">Yêu cầu thêm:</span> ' + esc(r.notes) + '</div>' : '') + attHtml;
    const linesTbl = table([{ h: '#', f: l => l.line_no }, { h: 'Sản phẩm', f: l => '<b>' + esc(l.product_name) + '</b>' }, { h: 'Thông số kỹ thuật', f: l => '<span class="muted">' + esc(l.spec) + '</span>' }, { h: 'Số lượng', cls: 'r', f: l => '<b>' + num(l.qty) + '</b> ' + esc(l.unit) }], lines, { compact: true });
    const demoNote = r.demo ? banner('warn', '<b>Dữ liệu minh họa (Demonstration Data):</b> Các báo giá dưới đây là dữ liệu mẫu phục vụ trình diễn hệ thống, <b>không phải chào giá thương mại thực tế</b>. Tất cả đơn giá và tổng tiền chưa bao gồm VAT.') : '';
    const respStrip = me.side !== 'supplier' ? '<div class="grid g3 mb-4">' + kpi('Tổng NCC được mời', resp.invited, { icon: 'users', sub: 'Gửi cùng 1 bộ yêu cầu & thông số' }) + kpi('Báo giá đã nhận', resp.quoted, { icon: 'checkc', cls: 'good', sub: resp.complete ? 'Tất cả NCC đã phản hồi' : 'Tự động cập nhật khi NCC gửi' }) + kpi('Đang chờ phản hồi', resp.pending, { icon: 'clock', cls: resp.pending ? 'warn' : '', sub: resp.declined ? resp.declined + ' NCC từ chối' : 'Chưa nộp báo giá' }) + '</div>' : '';
    let body = '';
    if (me.side === 'supplier') body = supplierQuotePanel(r, lines, me, invite);
    else body = comparePanel(r, lines, me, isBuyer, po);
    return { title: r.id, html: pageHead(esc(r.title) + ' <span class="mono muted" style="font-size:14px">' + r.id + '</span>', (me.side === 'buyer' ? 'Buyer Portal → My RFQs → ' + r.id + ' → Received Quotations · ' : 'RFQ Inbox · ') + U.rfqBadge(r), acts) + demoNote + respStrip + card('Thông tin RFQ', info) + '<div class="mt-4">' + card('Dòng hàng yêu cầu (chung cho mọi NCC)', linesTbl, { flush: true }) + '</div><div class="mt-4">' + body + '</div>', after: () => { if (me.side === 'supplier' && App.change.quoteCalc) App.change.quoteCalc(); } };
  });

  function comparePanel(r, lines, me, isBuyer, po) {
    const invites = DB.where('rfq_invites', i => i.rfq_id === r.id);
    const w = App.state.weights || { price: 50, lead: 25, perf: 25 };
    const cmp = DB.compare(r.id, w);
    const invTbl = table([{ h: 'Nhà cung cấp', f: i => '<b>' + nm(i.supplier_id) + '</b>' }, { h: 'Trạng thái', f: i => badge('invite', i.status) }, { h: 'Ghi chú / Lý do', f: i => esc(i.decline_reason || '') }], invites, { compact: true });
    if (!cmp.rows.length) return card('Received Quotations', '<div class="empty"><div class="ic">' + ic('tag', 's24') + '</div><div class="bold">Chưa có báo giá nào</div><div class="sm mt-1">Nhà cung cấp được mời sẽ gửi báo giá trước ' + date(r.deadline) + '.</div></div><div class="mt-3">' + invTbl + '</div>');

    const canPick = isBuyer && ['open', 'closed'].indexOf(r.status) >= 0;
    const viewMode = App.state.cmpView || 'both';
    const specTxt = st => st === 'partial' ? '<span class="badge b-amber">Đáp ứng một phần</span>' : st === 'none' ? '<span class="badge b-red">Không đạt</span>' : '<span class="badge b-green">Đáp ứng 100%</span>';
    const unitCell = row => {
      const qls = row.lines;
      if (qls.length === 1) return '<b>' + money(qls[0].unit_price) + '</b>';
      return qls.map(x => { const rl = lines.find(l => l.id === x.rfq_line_id); return '<div class="xs">' + esc(rl ? rl.product_name : '') + ': <b>' + money(x.unit_price) + '</b></div>'; }).join('');
    };

    const allRows = cmp.rows.map(row => ({ kind: 'q', row: row })).concat((cmp.pending || []).map(inv => ({ kind: 'p', inv: inv, s: DB.find('companies', inv.supplier_id) })));
    const cmpTbl = table([
      { h: 'Nhà cung cấp', f: x => { const s = x.kind === 'q' ? x.row.supplier : x.s; return '<b>' + esc(s.name) + '</b>' + (s.demo ? ' <span class="tag">Demo</span>' : '') + ' <span class="badge b-green">Đã xác minh</span>' + (x.kind === 'q' && x.row.quotation.status === 'selected' ? ' <span class="badge b-blue">Đã chọn</span>' : ''); } },
      { h: 'Đơn giá (chưa VAT)', cls: 'r', f: x => x.kind === 'p' ? '<span class="badge b-amber">Pending</span>' : unitCell(x.row) },
      { h: 'Phí giao hàng', cls: 'r', f: x => x.kind === 'p' ? '<span class="muted">Pending</span>' : (x.row.quotation.fee_included || !x.row.quotation.delivery_fee ? '<span class="badge b-green">Included</span>' : money(x.row.quotation.delivery_fee)) },
      { h: 'Tổng giá trị', cls: 'r', f: x => x.kind === 'p' ? '<span class="muted">Pending</span>' : '<b>' + money(x.row.total) + '</b>' + (x.row.flagLowest ? '<div class="xs" style="color:var(--blue-600)">Thấp nhất</div>' : '') },
      { h: 'MOQ', cls: 'r', f: x => x.kind === 'p' ? '<span class="muted">—</span>' : (x.row.quotation.moq ? num(x.row.quotation.moq) : '—') },
      { h: 'Lead time', cls: 'c', f: x => x.kind === 'p' ? '<span class="muted">Pending</span>' : '<b>' + x.row.lead + ' ngày</b>' + (x.row.flagFastest ? '<div class="xs" style="color:var(--violet)">Nhanh nhất</div>' : '') },
      { h: 'Thanh toán', f: x => x.kind === 'p' ? '<span class="muted">Pending</span>' : esc(x.row.quotation.payment_terms || '—') },
      { h: 'Hiệu lực', f: x => x.kind === 'p' ? '<span class="muted">—</span>' : date(x.row.quotation.validity_date) },
      { h: 'Đáp ứng thông số', f: x => x.kind === 'p' ? '<span class="muted">—</span>' : specTxt(x.row.quotation.spec_status) },
      { h: 'Hiệu suất (xác thực)', f: x => { const s = x.kind === 'q' ? x.row.supplier : x.s; const st = x.kind === 'q' ? x.row.stats : DB.supplierStats(s.id); return st.score != null ? '<b>' + st.score + '/100</b>' + (st.rating ? ' <span class="xs muted">· ★ ' + st.rating.toFixed(1) + '</span>' : '') : '<span class="tag">Chưa có lịch sử GD</span>'; } },
      { h: 'Thao tác', f: x => x.kind === 'p' ? '<span class="xs muted">Đang chờ phản hồi</span>' : '<div class="row"><button class="btn sm outline" data-act="quoDetail" data-rfq="' + r.id + '" data-q="' + x.row.quotation.id + '">Chi tiết</button>' + (x.row.quotation.status === 'selected' ? (po ? '<a class="btn sm success" href="#/po/' + po.id + '">Xem ' + po.id + '</a>' : '') : canPick ? '<button class="btn sm" data-act="pickQuote" data-rfq="' + r.id + '" data-q="' + x.row.quotation.id + '">Chọn &amp; Tạo PO</button>' : '') + '</div>' }
    ], allRows, { compact: false, rowCls: x => (x.kind === 'q' && x.row.quotation.status === 'selected' ? 'good' : x.kind === 'p' ? 'hl' : '') });

    const sl = (k, label) => '<div class="field"><label>' + label + ': <b id="w-' + k + '">' + w[k] + '%</b></label><input type="range" min="0" max="100" step="5" value="' + w[k] + '" data-input="weight" data-k="' + k + '"></div>';
    const cols = cmp.rows.map(row => {
      const q = row.quotation, st = row.stats, s = row.supplier;
      const items = lines.map(l => { const ql = row.lines.find(x => x.rfq_line_id === l.id); return '<div class="item"><span class="muted">' + esc(l.product_name) + '</span><span class="right nowrap"><b>' + money(ql.unit_price) + '</b><div class="xs muted">× ' + num(ql.qty) + ' = ' + money(ql.unit_price * ql.qty) + '</div></span></div>'; }).join('');
      const flags = (row.flagLowest ? '<span class="badge b-blue">Giá thấp nhất</span> ' : '') + (row.flagFastest ? '<span class="badge b-violet">Giao nhanh nhất</span>' : '');
      return '<div class="cmp-col ' + (q.status === 'selected' ? 'best' : '') + '"><div class="head"><div class="row between"><b>' + esc(s.name) + '</b><span class="badge b-green">Đã xác minh</span></div><div class="xs muted mt-1">' + badge('quo', q.status) + ' · v' + q.version + (s.demo ? ' · Demo' : '') + '</div><div class="chip-row mt-2">' + flags + '</div></div>' + items +
        '<div class="item"><span class="muted">Phí giao hàng</span><b>' + (q.fee_included || !q.delivery_fee ? 'Included' : money(q.delivery_fee)) + '</b></div>' +
        '<div class="item" style="background:#F8FAFD"><b>Tổng giá trị (chưa VAT)</b><b style="font-size:16px;color:var(--navy-900)">' + money(q.total) + '</b></div>' +
        '<div class="item"><span class="muted">MOQ / SL đáp ứng</span><b>' + (q.moq ? num(q.moq) : '—') + ' / ' + Math.round(row.coverage * 100) + '%</b></div>' +
        '<div class="item"><span class="muted">Thời gian giao</span><b>' + q.lead_days + ' ngày</b></div><div class="item"><span class="muted">Điều khoản TT</span><b>' + esc(q.payment_terms || '—') + '</b></div><div class="item"><span class="muted">Hiệu lực</span><b>' + date(q.validity_date) + '</b></div>' +
        '<div class="item"><span class="muted">Thông số kỹ thuật</span>' + specTxt(q.spec_status) + '</div>' +
        '<div class="item"><span class="muted">Hiệu suất xác thực</span><b>' + (st.score != null ? st.score + '/100' + (st.rating ? ' (★ ' + st.rating.toFixed(1) + ')' : '') : 'Chưa có lịch sử') + '</b></div>' +
        '<div class="item" style="flex-direction:column;gap:6px"><div class="row between"><span class="muted">Điểm tham khảo DSS</span><b>' + row.score + '/100</b></div><div class="score-bar"><i style="width:' + row.score + '%"></i></div><div class="xs faint">' + esc(row.scoreBasis) + '</div></div>' +
        '<div class="item" style="gap:8px"><button class="btn sm outline" data-act="quoDetail" data-rfq="' + r.id + '" data-q="' + q.id + '">Chi tiết</button>' + (q.status === 'selected' ? (po ? '<a class="btn sm success grow" href="#/po/' + po.id + '">' + ic('check') + ' ' + po.id + '</a>' : '') : canPick ? '<button class="btn sm grow" data-act="pickQuote" data-rfq="' + r.id + '" data-q="' + q.id + '">Chọn &amp; Tạo PO</button>' : '') + '</div></div>';
    }).join('');
    const dssBox = '<div class="banner info mt-4">' + ic('scale', 's20') + '<div class="grow"><b>So sánh song song &amp; Công cụ hỗ trợ quyết định (DSS):</b> Điểm DSS chỉ mang tính tham khảo theo trọng số của bạn. <b>Hệ thống không tự động chọn nhà cung cấp rẻ nhất</b> — Buyer tự đánh giá giá, thời gian giao, đáp ứng thông số, điều khoản thanh toán và lịch sử thực tế.<div class="grid g3 mt-2">' + sl('price', 'Giá') + sl('lead', 'Thời gian giao') + sl('perf', 'Hiệu suất NCC') + '</div></div></div>';
    const cardsGrid = viewMode !== 'table' ? dssBox + '<div class="cmp" style="grid-template-columns:repeat(' + Math.min(cmp.rows.length, 4) + ',minmax(0,1fr))" id="cmp-grid">' + cols + '</div>' : '';
    return card('Received Quotations — ' + cmp.rows.length + ' đã nhận · ' + (cmp.pending || []).length + ' đang chờ (trên cùng số lượng &amp; thông số)',
      '<div class="row between wrap mb-3"><span class="sm muted">Tổng NCC được mời: <b>' + invites.length + '</b> · Giá minh họa chưa gồm VAT</span><div class="row"><button class="btn sm ' + (viewMode === 'table' ? '' : 'outline') + '" data-act="cmpMode" data-m="table">Bảng so sánh</button><button class="btn sm ' + (viewMode === 'both' ? '' : 'outline') + '" data-act="cmpMode" data-m="both">Bảng + So sánh song song</button></div></div>' +
      cmpTbl + cardsGrid + '<div class="mt-4"><h3 class="mb-2">Theo dõi phản hồi từng NCC</h3>' + invTbl + '</div>');
  }
  App.act.cmpMode = d => { App.state.cmpView = d.m; App.refresh(); };
  App.act.quoDetail = d => {
    const q = DB.find('quotations', d.q), r = DB.find('rfqs', d.rfq), s = DB.find('companies', q.supplier_id), st = DB.supplierStats(s.id);
    const ql = DB.where('quotation_lines', l => l.quotation_id === q.id), rl = DB.where('rfq_lines', l => l.rfq_id === r.id);
    const po = DB.where('purchase_orders', x => x.rfq_id === r.id && ['rejected', 'supplier_rejected', 'cancelled'].indexOf(x.status) < 0)[0];
    const revs = DB.revisionsOf('quotation', q.id);
    const body = '<div class="grid g3 mb-3">' + [['Nhà cung cấp', esc(s.name)], ['Trạng thái', badge('quo', q.status) + ' (v' + q.version + ')'], ['Hiệu suất xác thực', st.score != null ? st.score + '/100' : 'Chưa có lịch sử GD'], ['Phí giao hàng', q.fee_included || !q.delivery_fee ? 'Included' : money(q.delivery_fee)], ['MOQ / Lead time', (q.moq ? num(q.moq) : '—') + ' / ' + q.lead_days + ' ngày'], ['Thanh toán / Hiệu lực', esc(q.payment_terms) + ' · ' + date(q.validity_date)]].map(x => '<div><div class="xs muted">' + x[0] + '</div><div class="bold">' + x[1] + '</div></div>').join('') + '</div>' +
      table([{ h: 'Sản phẩm', f: l => esc((rl.find(y => y.id === l.rfq_line_id) || {}).product_name) }, { h: 'SL chào', cls: 'r', f: l => num(l.qty) }, { h: 'Đơn giá', cls: 'r', f: l => money(l.unit_price) }, { h: 'Thành tiền', cls: 'r', f: l => '<b>' + money(l.qty * l.unit_price) + '</b>' }], ql, { compact: true }) +
      '<div class="row between mt-3"><span><b>Tổng giá trị báo giá (chưa VAT):</b></span><b style="font-size:18px;color:var(--navy-900)">' + money(q.total) + '</b></div>' +
      (q.spec_note ? '<div class="banner warn mt-3"><div><b>Ghi chú thông số kỹ thuật:</b> ' + esc(q.spec_note) + '</div></div>' : '<div class="mt-2 sm muted">Thông số kỹ thuật: Đáp ứng 100% yêu cầu RFQ.</div>') +
      (q.attachments && q.attachments.length ? '<div class="mt-2 row wrap sm"><span class="muted">Đính kèm:</span>' + q.attachments.map(a => '<span class="tag">' + esc(a.name) + '</span>').join('') + '</div>' : '') +
      (revs.length ? '<div class="mt-3"><div class="bold sm mb-1">Lịch sử chỉnh sửa báo giá</div>' + revs.map(v => '<div class="xs muted">v' + v.version + '→v' + (v.version + 1) + ' · ' + dt(v.at) + ' · ' + money(v.before.total) + '→' + money(v.after.total) + ' · ' + esc(v.reason) + '</div>').join('') + '</div>' : '');
    const canPick = ['open', 'closed'].indexOf(r.status) >= 0 && q.status !== 'selected' && !po;
    App.modal({ title: 'Chi tiết báo giá ' + q.id, size: 'wide', body: body, footer: '<button class="btn outline" data-act="closeModal">Đóng</button>' + (canPick ? '<button class="btn" data-act="pickQuote" data-rfq="' + r.id + '" data-q="' + q.id + '">Chọn NCC &amp; Tạo PO</button>' : '') });
  };
  App.change.weight = el => {
    const w = App.state.weights || { price: 50, lead: 25, perf: 25 }; w[el.dataset.k] = Number(el.value); App.state.weights = w;
    document.getElementById('w-' + el.dataset.k).textContent = el.value + '%';
    clearTimeout(App._wt); App._wt = setTimeout(App.refresh, 120);
  };
  App.act.pickQuote = d => {
    const q = DB.find('quotations', d.q), r = DB.find('rfqs', d.rfq);
    const ql = DB.where('quotation_lines', l => l.quotation_id === q.id), rl = DB.where('rfq_lines', l => l.rfq_id === r.id);
    const preview = '<div class="banner info"><b>PO sẽ kế thừa đầy đủ thông tin từ báo giá đã chọn:</b></div><div class="grid g2 mb-3">' +
      [['Nhà cung cấp', esc(DB.name(q.supplier_id))], ['Sản phẩm & thông số', rl.map(l => esc(l.product_name) + ' (' + esc(l.spec) + ')').join('; ')], ['Số lượng thỏa thuận', ql.map(l => num(l.qty)).join(', ')], ['Đơn giá', ql.map(l => money(l.unit_price)).join(', ')], ['Phí giao hàng', q.fee_included || !q.delivery_fee ? 'Đã bao gồm (Included)' : money(q.delivery_fee)], ['Tổng giá trị PO', '<b>' + money(q.total) + '</b>'], ['Điều kiện giao hàng', esc(q.delivery_terms || r.delivery_address) + ' · ' + q.lead_days + ' ngày'], ['Điều khoản thanh toán', esc(q.payment_terms)]].map(x => '<div><div class="xs muted">' + x[0] + '</div><div class="sm">' + x[1] + '</div></div>').join('') +
      '</div><p class="sm muted">PO sẽ được tạo ở trạng thái <b>Chờ phê duyệt</b> (người tạo PO không thể tự phê duyệt). Các NCC còn lại nhận thông báo không được chọn.</p>';
    App.confirm('Chọn ' + DB.name(q.supplier_id) + ' & Tạo PO?', preview, 'Xác nhận tạo PO', () => {
      const id = svc.createPO(App.uid(), d.rfq, d.q, ''); App.toast('Đã tạo ' + id + ' — chờ phê duyệt', 'ok'); location.hash = '#/po/' + id;
    });
  };
  App.act.rfqPublish = d => App.do(() => svc.publishRFQ(App.uid(), d.id), 'Đã phát hành RFQ');
  App.act.rfqClose = d => App.confirm('Đóng nhận báo giá?', 'NCC sẽ không thể gửi/sửa báo giá nữa.', 'Đóng', () => App.do(() => svc.closeRFQ(App.uid(), d.id), 'Đã đóng nhận báo giá'));
  App.act.rfqCancel = d => App.confirm('Hủy RFQ?', 'Các nhà cung cấp được mời sẽ nhận thông báo hủy.', 'Hủy RFQ', () => App.do(() => svc.cancelRFQ(App.uid(), d.id, ''), 'Đã hủy RFQ'), true);

  function supplierQuotePanel(r, lines, me, invite) {
    const q = DB.where('quotations', x => x.rfq_id === r.id && x.supplier_id === me.company_id && x.status !== 'withdrawn')[0];
    const ql = q ? DB.where('quotation_lines', l => l.quotation_id === q.id) : [];
    const myProds = DB.where('products', pr => pr.supplier_id === me.company_id);
    const editable = r.status === 'open' && (!q || ['submitted', 'revised'].indexOf(q.status) >= 0) && invite.status !== 'declined' && verifiedCo(me);
    let html = '';
    if (q && q.status === 'selected') html += banner('good', '<b>Báo giá của bạn đã được chọn!</b> Theo dõi đơn hàng tại trang PO.');
    if (q && q.status === 'rejected') html += banner('warn', 'Rất tiếc, Buyer đã chọn nhà cung cấp khác cho RFQ này.');
    if (r.status !== 'open' && !q) html += banner('warn', 'RFQ này không còn nhận báo giá.');
    if (invite.status === 'declined') html += banner('info', 'Bạn đã từ chối tham gia RFQ này.');
    if (!editable) {
      if (q) html += card('Báo giá của tôi (v' + q.version + ')', table([{ h: 'Sản phẩm', f: l => esc(DB.find('rfq_lines', l.rfq_line_id).product_name) }, { h: 'Đơn giá', cls: 'r', f: l => money(l.unit_price) }, { h: 'SL', cls: 'r', f: l => num(l.qty) }, { h: 'Thành tiền', cls: 'r', f: l => '<b>' + money(l.unit_price * l.qty) + '</b>' }], ql, { compact: true }) + '<div class="row between wrap mt-3"><span class="muted">Phí giao: ' + (q.fee_included || !q.delivery_fee ? 'Included' : money(q.delivery_fee)) + ' · MOQ: ' + (q.moq || '—') + ' · Giao ' + q.lead_days + ' ngày · ' + esc(q.payment_terms) + '</span><b>Tổng: ' + money(q.total) + '</b></div>', { flush: false });
      return html;
    }
    const rows = lines.map(l => {
      const x = ql.find(y => y.rfq_line_id === l.id); const ref = myProds.find(pr => pr.id === l.product_id || pr.name === l.product_name || (l.product_id && DB.find('products', l.product_id) && pr.sku === DB.find('products', l.product_id).sku));
      return '<tr><td><b>' + esc(l.product_name) + '</b><div class="xs muted">' + esc(l.spec) + '</div></td><td class="r">' + num(l.qty) + ' ' + esc(l.unit) + '</td><td class="r"><input type="number" name="qty_' + l.id + '" value="' + (x ? x.qty : l.qty) + '" min="1" max="' + l.qty + '" data-input="quoteCalc"></td><td class="r"><input type="number" name="price_' + l.id + '" value="' + (x ? x.unit_price : (ref ? ref.unit_price : '')) + '" min="1" data-input="quoteCalc">' + (ref ? '<div class="xs muted">Giá tham khảo: ' + money(ref.unit_price) + '</div>' : '') + '</td><td class="r bold" id="sub_' + l.id + '">0</td></tr>';
    }).join('');
    const feeInc = q ? !!q.fee_included : false;
    html += '<form data-form="quote" novalidate>' + hid('rfq_id', r.id) + card(q ? 'Điều chỉnh báo giá (hiện v' + q.version + ')' : 'Gửi báo giá cho ' + r.id,
      '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Sản phẩm</th><th class="r">Yêu cầu</th><th class="r">SL đáp ứng</th><th class="r">Đơn giá (chưa VAT)</th><th class="r">Thành tiền</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="form-grid mt-4">' +
      field('MOQ (Số lượng tối thiểu)', '<input type="number" name="moq" min="1" value="' + (q && q.moq ? q.moq : (lines[0] ? Math.min(200, lines[0].qty) : 1)) + '">') +
      field('Thời gian giao hàng (Lead time - ngày)', '<input type="number" name="lead_days" min="0" value="' + (q ? q.lead_days : 5) + '">') +
      field('Phí vận chuyển / giao hàng (₫)', '<input type="number" name="delivery_fee" id="q-fee" min="0" value="' + (q ? (q.delivery_fee || 0) : 0) + '" ' + (feeInc ? 'disabled' : '') + ' data-input="quoteCalc"><label class="check mt-1" style="padding:6px 10px"><input type="checkbox" name="fee_included" value="1" ' + (feeInc ? 'checked' : '') + ' data-change="quoteFeeInc"> <span class="sm">Đã bao gồm phí vận chuyển (Included)</span></label>') +
      field('Điều khoản thanh toán', '<select name="payment_terms">' + ['Net 15', 'Net 30', 'Net 45', '50% advance', 'COD'].map(t => '<option ' + (q && q.payment_terms === t ? 'selected' : (!q && t === 'Net 30' ? 'selected' : '')) + '>' + t + '</option>').join('') + '</select>') +
      field('Hiệu lực báo giá đến', '<input type="date" name="validity_date" value="' + (q ? q.validity_date : new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10)) + '">') +
      field('Điều kiện giao hàng', '<input name="delivery_terms" value="' + esc(q ? q.delivery_terms : 'Giao tại ' + (r.delivery_address || 'kho người mua')) + '">') +
      field('Xác nhận đáp ứng thông số kỹ thuật', '<select name="spec_status"><option value="full" ' + (!q || q.spec_status === 'full' ? 'selected' : '') + '>Đáp ứng 100% thông số RFQ</option><option value="partial" ' + (q && q.spec_status === 'partial' ? 'selected' : '') + '>Đáp ứng một phần / có điều kiện kèm theo</option></select>') +
      field('Ghi chú thông số (bắt buộc nếu đáp ứng một phần)', '<input name="spec_note" value="' + esc(q ? (q.spec_note || '') : '') + '" placeholder="VD: Đạt EN 388, giao đủ size M–XL">') +
      field('Tài liệu chứng từ / catalogue đính kèm', '<input type="file" id="quo-files" multiple>', (q && q.attachments && q.attachments.length) ? 'Hiện có: ' + q.attachments.map(a => esc(a.name)).join(', ') : '') +
      field('Ghi chú thương mại', '<textarea name="notes">' + esc(q ? q.notes : '') + '</textarea>', '', 'full') +
      (q ? field('Lý do điều chỉnh', '<input name="reason" placeholder="VD: Cập nhật đơn giá / phí giao hàng">', '', 'full') : '') + '</div>' +
      '<div class="row end mt-3" style="gap:12px"><span class="muted">Tổng giá trị báo giá (Hàng + Phí giao, chưa VAT):</span><b style="font-size:20px;color:var(--navy-900)" id="q-total">0 ₫</b></div><div class="err" id="modal-err"></div>' +
      '<div class="row end mt-4">' + (!q ? '<button class="btn outline danger" type="button" data-act="rfqDecline" data-id="' + r.id + '">Từ chối tham gia</button>' : '<button class="btn outline danger" type="button" data-act="quoteWithdraw" data-id="' + q.id + '">Rút báo giá</button>') + '<button class="btn" type="submit">' + ic('send') + ' ' + (q ? 'Cập nhật báo giá' : 'Gửi báo giá') + '</button></div>') + '</form>';
    if (q) { const revs = DB.revisionsOf('quotation', q.id); if (revs.length) html += '<div class="mt-4">' + card('Lịch sử phiên bản báo giá', revs.map(v => '<div class="sm mb-2"><b>v' + v.version + ' → v' + (v.version + 1) + '</b> · ' + dt(v.at) + ' · ' + esc(v.user_name) + ' · tổng ' + money(v.before.total) + ' → <b>' + money(v.after.total) + '</b> · <i>' + esc(v.reason) + '</i></div>').join('')) + '</div>'; }
    return html;
  }
  App.change.quoteFeeInc = el => { const f = document.getElementById('q-fee'); if (f) { f.disabled = el.checked; if (el.checked) f.value = 0; } App.change.quoteCalc(); };
  App.change.quoteCalc = () => {
    let total = 0;
    document.querySelectorAll('input[name^=price_]').forEach(p => { const id = p.name.slice(6); const qy = document.querySelector('input[name=qty_' + id + ']'); const s = (Number(p.value) || 0) * (Number(qy.value) || 0); total += s; const sb = document.getElementById('sub_' + id); if (sb) sb.textContent = num(s); });
    const f = document.getElementById('q-fee'); const inc = document.querySelector('input[name=fee_included]');
    if (f && !(inc && inc.checked)) total += (Number(f.value) || 0);
    const t = document.getElementById('q-total'); if (t) t.textContent = money(total);
  };
  App.form.quote = d => {
    const rl = DB.where('rfq_lines', l => l.rfq_id === d.rfq_id);
    const qPrev = DB.where('quotations', x => x.rfq_id === d.rfq_id && x.supplier_id === App.me().company_id && x.status !== 'withdrawn')[0];
    const fi = document.getElementById('quo-files');
    const atts = fi && fi.files && fi.files.length ? Array.from(fi.files).map(x => ({ name: x.name, size: x.size })) : (qPrev ? qPrev.attachments : []);
    svc.submitQuotation(App.uid(), d.rfq_id, {
      moq: d.moq, lead_days: d.lead_days, delivery_fee: d.delivery_fee, fee_included: !!d.fee_included,
      payment_terms: d.payment_terms, validity_date: d.validity_date, delivery_terms: d.delivery_terms,
      spec_status: d.spec_status, spec_note: d.spec_note, attachments: atts, notes: d.notes, reason: d.reason,
      lines: rl.map(l => ({ rfq_line_id: l.id, qty: d['qty_' + l.id], unit_price: d['price_' + l.id] }))
    });
    App.toast('Đã gửi báo giá — trạng thái phản hồi của Buyer đã được cập nhật', 'ok'); App.refresh();
  };
  App.act.rfqDecline = d => formModal({ id: 'rfqDecline', title: 'Từ chối tham gia RFQ', body: hid('id', d.id) + field('Lý do', '<textarea name="reason" placeholder="VD: Không đủ năng lực cung cấp"></textarea>'), submit: 'Từ chối', cls: 'danger' });
  App.form.rfqDecline = d => App.do(() => svc.declineRFQ(App.uid(), d.id, d.reason), 'Đã từ chối RFQ');
  App.act.quoteWithdraw = d => App.confirm('Rút báo giá?', 'Bạn có thể gửi lại báo giá mới nếu RFQ còn mở.', 'Rút báo giá', () => App.do(() => svc.withdrawQuotation(App.uid(), d.id), 'Đã rút báo giá'), true);

  /* ======================= PO ======================= */
  tabAct('tabPo', 'poTab');
  App.route('/pos', (p, q, me) => {
    let list = S.pos(me).sort(byDate('created_at')); const tab = App.state.poTab || 'all';
    const groups = { all: () => true, action: x => (me.side === 'buyer' ? x.status === 'pending_approval' : me.side === 'supplier' ? x.status === 'approved' : false), active: x => ['approved', 'supplier_accepted', 'in_delivery', 'partially_received', 'received', 'invoiced'].indexOf(x.status) >= 0, closed: x => x.status === 'closed', rejected: x => ['rejected', 'supplier_rejected', 'cancelled'].indexOf(x.status) >= 0 };
    const tl = [{ id: 'all', label: 'Tất cả', n: list.length }].concat(me.side !== 'admin' ? [{ id: 'action', label: me.side === 'buyer' ? 'Chờ phê duyệt' : 'Chờ xác nhận', n: list.filter(groups.action).length }] : []).concat([{ id: 'active', label: 'Đang thực hiện', n: list.filter(groups.active).length }, { id: 'closed', label: 'Hoàn tất', n: list.filter(groups.closed).length }, { id: 'rejected', label: 'Từ chối/Hủy', n: list.filter(groups.rejected).length }]);
    list = list.filter(groups[tab] || groups.all);
    const cols = [{ h: 'Mã PO', f: x => '<a class="mono bold" href="#/po/' + x.id + '">' + x.id + '</a>' + (x.version > 1 ? ' <span class="tag">v' + x.version + '</span>' : '') }, { h: me.side === 'supplier' ? 'Buyer' : 'Nhà cung cấp', f: x => nm(me.side === 'supplier' ? x.buyer_id : x.supplier_id) }, { h: 'RFQ', f: x => '<span class="mono muted">' + x.rfq_id + '</span>' }, { h: 'Giá trị', cls: 'r', f: x => '<b>' + money(x.total) + '</b>' },
      { h: 'Tiến độ', f: x => { const pr = DB.poProgress(x.id); const pc = pct(pr.accepted, pr.ordered); return PO_ACTIVE.indexOf(x.status) >= 0 ? '<div class="prog ' + (pc >= 100 ? 'g' : '') + '"><i style="width:' + pc + '%"></i></div><div class="xs muted">Nhận ' + pc + '%</div>' : '<span class="faint">—</span>'; } }, { h: 'Trạng thái', f: x => badge('po', x.status) }, { h: 'Ngày tạo', f: x => '<span class="muted">' + date(x.created_at) + '</span>' }];
    return { title: 'Đơn mua hàng (PO)', html: pageHead(me.side === 'supplier' ? 'Đơn hàng (PO)' : 'Đơn mua hàng (PO)', 'Theo dõi PO từ phê duyệt, giao hàng, nhận hàng đến hóa đơn', '') + card('', tabs(tl, tab, 'tabPo') + table(cols, list, { href: x => '#/po/' + x.id, empty: 'Chưa có PO', emptyHint: me.side === 'buyer' ? 'PO được tạo khi bạn chọn một báo giá trong RFQ.' : '', icon: 'file' }), { flush: true }) };
  });

  const PO_STEPS = ['Tạo PO', 'Phê duyệt', 'NCC xác nhận', 'Giao hàng', 'Nhận hàng (GRN)', 'Hóa đơn', 'Thanh toán'];
  function stepper(po, pr) {
    const done = [true, !!po.approved_at, !!po.supplier_ack_at, pr.deliveries > 0, pr.grns > 0, pr.invoices > 0, pr.paidInvoices > 0];
    const bad = ['rejected', 'supplier_rejected', 'cancelled'].indexOf(po.status) >= 0;
    let first = done.indexOf(false);
    return '<div class="stepper">' + PO_STEPS.map((s, i) => { let cls = done[i] ? 'done' : (i === first ? (bad ? 'bad' : 'now') : ''); return '<div class="step ' + cls + '"><div class="c">' + (done[i] ? ic('check', 's14') : bad && i === first ? ic('x', 's14') : (i + 1)) + '</div>' + s + '</div>'; }).join('') + '</div>';
  }
  App.route('/po/:id', (p, q, me) => {
    const po = DB.find('purchase_orders', p.id); if (!po || !canAccessPO(me, po)) return notFound('PO');
    const lines = DB.where('po_lines', l => l.po_id === po.id), pr = DB.poProgress(po.id);
    const dls = DB.where('deliveries', d => d.po_id === po.id).sort(byDate('created_at')), grns = DB.where('grns', g => g.po_id === po.id), invs = DB.where('invoices', i => i.po_id === po.id), cases = DB.where('discrepancy_cases', c => c.po_id === po.id);
    const pays = DB.where('payments', x => x.po_id === po.id), apprs = DB.where('po_approvals', a => a.po_id === po.id), rating = DB.where('ratings', r => r.po_id === po.id)[0];
    const side = me.side, role = me.role, isBuyerSide = side === 'buyer';
    const canGrn = isBuyerSide && (role === 'buyer_receiving' || role === 'buyer_approver') && ['in_delivery', 'partially_received', 'received', 'invoiced'].indexOf(po.status) >= 0 && pr.received < pr.shipped;
    const remainShip = pr.ordered - pr.shipped;
    let acts = '<a class="btn outline" href="#/trace/' + po.id + '">' + ic('link') + ' Truy vết giao dịch</a>';
    if (role === 'buyer_approver' && po.status === 'pending_approval') {
      if (po.created_by !== me.id) acts += '<button class="btn danger outline" data-act="poReject" data-id="' + po.id + '">Từ chối</button><button class="btn success" data-act="poApprove" data-id="' + po.id + '">' + ic('check') + ' Phê duyệt PO</button>';
    }
    if (role === 'buyer_approver' && PO_ACTIVE.indexOf(po.status) >= 0 && po.status !== 'closed') acts += '<button class="btn outline" data-act="poAmend" data-id="' + po.id + '">' + ic('edit') + ' Điều chỉnh PO</button>';
    if (role === 'buyer_approver' && ['received', 'partially_received', 'invoiced'].indexOf(po.status) >= 0 && pr.openInvoices === 0 && pr.unpaidInvoices === 0 && pr.invoices > 0) acts += '<button class="btn outline" data-act="poClose" data-id="' + po.id + '">Đóng PO</button>';
    if (side === 'supplier' && po.status === 'approved') acts += '<button class="btn danger outline" data-act="poDecline" data-id="' + po.id + '">Từ chối đơn</button><button class="btn success" data-act="poAccept" data-id="' + po.id + '">' + ic('check') + ' Xác nhận đơn hàng</button>';
    if (side === 'supplier' && ['supplier_accepted', 'in_delivery', 'partially_received', 'received', 'invoiced'].indexOf(po.status) >= 0) {
      if (remainShip > 0) acts += '<button class="btn" data-act="dlvNew" data-id="' + po.id + '">' + ic('truck') + ' Tạo phiếu giao</button>';
      if (po.status !== 'closed') acts += '<a class="btn outline" href="#/invoice/new?po=' + po.id + '">' + ic('receipt') + ' Tạo hóa đơn</a>';
    }
    if (canGrn) acts += '<button class="btn" data-act="grnNew" data-id="' + po.id + '">' + ic('clip') + ' Lập GRN</button>';
    if (isBuyerSide && !rating && pr.paidInvoices > 0 && (role === 'buyer_approver' || role === 'buyer_purchaser')) acts += '<button class="btn outline" data-act="rate" data-id="' + po.id + '">' + ic('star') + ' Đánh giá NCC</button>';
    let notice = '';
    if (po.status === 'pending_approval') notice = role === 'buyer_approver' && po.created_by === me.id ? banner('warn', '<b>Phân tách nhiệm vụ:</b> bạn là người tạo PO này nên không thể tự phê duyệt. Cần một Quản lý khác của doanh nghiệp.') : banner('warn', '<b>PO đang chờ Quản lý phê duyệt.</b> Chưa gửi tới nhà cung cấp.');
    if (po.status === 'rejected') notice = banner('bad', '<b>PO bị từ chối.</b> RFQ đã được mở lại để chọn báo giá khác.');
    const info = '<div class="grid g4">' + [['Nhà cung cấp', nm(po.supplier_id)], ['Buyer', nm(po.buyer_id)], ['Tổng giá trị', '<span style="font-size:17px">' + money(po.total) + '</span>'], ['Phí giao hàng', po.delivery_fee ? money(po.delivery_fee) : 'Đã bao gồm (Included)'], ['RFQ nguồn', '<a class="mono" href="#/rfq/' + po.rfq_id + '">' + po.rfq_id + '</a>'], ['Báo giá', '<span class="mono">' + po.quotation_id + '</span> · v' + po.version], ['Điều kiện & thời hạn giao', esc(po.delivery_terms || po.delivery_address || '—') + (po.lead_days ? ' · ' + po.lead_days + ' ngày' : '') + ' (hạn ' + date(po.delivery_date) + ')'], ['Điều khoản TT / Thông số', esc(po.payment_terms || '—') + ' · ' + (po.spec_status === 'partial' ? 'Đáp ứng một phần' : 'Đáp ứng 100%')]].map(x => '<div><div class="xs muted">' + x[0] + '</div><div class="bold">' + x[1] + '</div></div>').join('') + '</div>';
    const linesTbl = table([{ h: '#', f: l => l.line_no }, { h: 'Sản phẩm', f: l => '<b>' + esc(l.product_name) + '</b><div class="xs muted mono">' + esc(l.product_code) + '</div>' }, { h: 'Đặt', cls: 'r', f: l => '<b>' + num(l.qty) + '</b> ' + esc(l.unit) }, { h: 'Đơn giá', cls: 'r', f: l => money(l.unit_price) }, { h: 'Thành tiền', cls: 'r', f: l => money(l.qty * l.unit_price) },
      { h: 'Đã giao', cls: 'r', f: l => num(sum(DB.where('delivery_lines', x => x.po_line_id === l.id), x => x.qty_shipped)) }, { h: 'Nhận hợp lệ', cls: 'r', f: l => num(sum(DB.where('grn_lines', x => x.po_line_id === l.id), x => x.qty_accepted)) }, { h: 'Đã xuất HĐ', cls: 'r', f: l => num(sum(DB.where('invoice_lines', x => x.po_line_id === l.id && DB.find('invoices', x.invoice_id).status !== 'rejected'), x => x.qty)) }], lines, { compact: true });
    const dlTbl = table([{ h: 'Phiếu giao', f: d => '<span class="mono bold">' + d.id + '</span>' }, { h: 'Vận chuyển', f: d => esc(d.carrier || '—') + '<div class="xs muted mono">' + esc(d.tracking_no || '') + '</div>' }, { h: 'Nội dung', f: d => DB.where('delivery_lines', x => x.delivery_id === d.id).map(x => esc(DB.find('po_lines', x.po_line_id).product_name) + ': <b>' + num(x.qty_shipped) + '</b>').join('<br>') }, { h: 'Xuất kho', f: d => dt(d.shipped_at) }, { h: 'Trạng thái', f: d => badge('dlv', d.status) + (side === 'supplier' && d.status !== 'delivered' ? ' <button class="btn sm outline" data-act="dlvDone" data-id="' + d.id + '">Đã giao</button>' : '') }], dls, { compact: true, empty: 'Chưa có phiếu giao' });
    const grnTbl = table([{ h: 'GRN', f: g => '<span class="mono bold">' + g.id + '</span> <span class="tag">v' + g.version + '</span>' }, { h: 'Chi tiết', f: g => DB.where('grn_lines', x => x.grn_id === g.id).map(x => esc(DB.find('po_lines', x.po_line_id).product_name) + ': nhận ' + num(x.qty_received) + ' · <b>đạt ' + num(x.qty_accepted) + '</b>' + (x.qty_rejected ? ' · <span style="color:var(--red)">loại ' + num(x.qty_rejected) + '</span>' : '')).join('<br>') }, { h: 'Người nhận', f: g => esc(g.received_by_name) + '<div class="xs muted">' + dt(g.received_at) + '</div>' }, { h: '', f: g => isBuyerSide && (role === 'buyer_receiving' || role === 'buyer_approver') ? '<button class="btn sm outline" data-act="grnRevise" data-id="' + g.id + '">' + ic('edit', 's14') + ' Sửa</button>' : '' }], grns, { compact: true, empty: 'Chưa có GRN' });
    const invTbl = table([{ h: 'Hóa đơn', f: i => '<a class="mono bold" href="#/invoice/' + i.id + '">' + i.id + '</a><div class="xs muted">' + esc(i.supplier_invoice_no) + ' · v' + i.version + '</div>' }, { h: 'Giá trị', cls: 'r', f: i => money(i.total) }, { h: 'Trạng thái', f: i => badge('inv', i.status) }], invs, { compact: true, empty: 'Chưa có hóa đơn' });
    const apprTbl = apprs.map(a => '<div class="tl ' + (a.action === 'rejected' ? 'red' : a.action === 'amended' ? 'amber' : 'green') + '"><div class="pt">' + ic('check') + '</div><div class="t">' + ({ submitted: 'Trình duyệt', approved: 'Phê duyệt', rejected: 'Từ chối', amended: 'Điều chỉnh PO' }[a.action]) + '</div><div class="m">' + esc(a.user_name) + ' · ' + dt(a.at) + (a.note ? ' · ' + esc(a.note) : '') + '</div></div>').join('');
    const revs = DB.revisionsOf('po', po.id).concat([].concat.apply([], grns.map(g => DB.revisionsOf('grn', g.id)))).sort((a, b) => (a.at < b.at ? -1 : 1));
    const revHtml = revs.length ? revs.map(r => '<div class="sm mb-2"><span class="tag">' + r.doc_type.toUpperCase() + ' ' + r.doc_id + ' v' + r.version + '→v' + (r.version + 1) + '</span> ' + dt(r.at) + ' · ' + esc(r.user_name) + '<div class="muted">Lý do: ' + esc(r.reason) + '</div><div class="xs">' + diffRev(r, po) + '</div></div>').join('') : '<span class="muted sm">Chưa có chỉnh sửa nào sau khi tạo.</span>';
    let extra = '';
    if (cases.length) extra += '<div class="mt-4">' + card('Sai lệch liên quan', table([{ h: 'Case', f: c => '<a class="mono bold" href="#/case/' + c.id + '">' + c.id + '</a>' }, { h: 'Loại', f: c => esc(ISSUE[c.type] || c.type) }, { h: 'Người xử lý', f: c => esc(OWNER[c.owner_role]) }, { h: 'Trạng thái', f: c => badge('case', c.status) }], cases, { compact: true }), { flush: true }) + '</div>';
    if (pays.length) extra += '<div class="mt-4">' + card('Thanh toán', table([{ h: 'Mã', f: x => '<span class="mono">' + x.id + '</span>' }, { h: 'Số tiền', cls: 'r', f: x => money(x.amount) }, { h: 'Phí nền tảng', cls: 'r', f: x => money(x.fee_amount) + ' <span class="muted xs">(' + x.fee_rate + '%)</span>' }, { h: 'Trạng thái', f: x => badge('pay', x.status) }, { h: 'Ngày TT', f: x => dt(x.paid_at) }], pays, { compact: true }), { flush: true }) + '</div>';
    if (rating) extra += '<div class="mt-4">' + card('Đánh giá nhà cung cấp', '<div class="row"><span style="color:#F59E0B;font-size:20px">' + '★'.repeat(rating.score) + '<span style="color:#DDE5F0">' + '★'.repeat(5 - rating.score) + '</span></span><span class="muted">' + esc(rating.comment) + '</span></div>') + '</div>';
    return {
      title: po.id, html: pageHead('<span class="mono">' + po.id + '</span> ' + badge('po', po.status), esc(DB.name(po.buyer_id)) + ' → ' + esc(DB.name(po.supplier_id)), acts) + notice + card('', stepper(po, pr)) +
        '<div class="mt-4">' + card('Thông tin đơn hàng', info) + '</div><div class="mt-4">' + card('Dòng hàng', linesTbl, { flush: true }) + '</div>' +
        '<div class="grid g-main mt-4"><div class="col" style="gap:16px">' + card('Giao hàng', dlTbl, { flush: true }) + card('Phiếu nhận hàng (GRN)', grnTbl, { flush: true }) + card('Hóa đơn', invTbl, { flush: true }) + '</div><div class="col" style="gap:16px">' + card('Lịch sử phê duyệt', '<div class="timeline">' + apprTbl + '</div>') + card('Lịch sử phiên bản chứng từ', revHtml) + '</div></div>' + extra
    };
  });
  function diffRev(r, po) {
    const lines = r.after.lines || [], b = r.before.lines || [];
    return lines.map(a => { const o = b.find(x => x.id === a.id || x.rfq_line_id === a.rfq_line_id) || {}; const bits = []; ['qty', 'unit_price', 'qty_received', 'qty_accepted'].forEach(k => { if (a[k] != null && o[k] != null && a[k] !== o[k]) bits.push(({ qty: 'SL', unit_price: 'Đơn giá', qty_received: 'Nhận', qty_accepted: 'Đạt' })[k] + ': <span class="diff-old">' + num(o[k]) + '</span><span class="diff-new">' + num(a[k]) + '</span>'); }); return bits.join(' · '); }).filter(Boolean).join(' | ');
  }
  App.act.poApprove = d => formModal({ id: 'poApprove', title: 'Phê duyệt PO ' + d.id, body: hid('id', d.id) + field('Ghi chú phê duyệt (không bắt buộc)', '<textarea name="note"></textarea>'), submit: 'Phê duyệt', cls: 'success' });
  App.form.poApprove = d => App.do(() => svc.approvePO(App.uid(), d.id, d.note), 'PO đã được phê duyệt và gửi tới nhà cung cấp');
  App.act.poReject = d => formModal({ id: 'poReject', title: 'Từ chối PO ' + d.id, body: hid('id', d.id) + field('Lý do từ chối (bắt buộc)', '<textarea name="note"></textarea>'), submit: 'Từ chối PO', cls: 'danger' });
  App.form.poReject = d => App.do(() => svc.rejectPO(App.uid(), d.id, d.note), 'Đã từ chối PO');
  App.act.poAccept = d => App.confirm('Xác nhận đơn hàng?', 'Bạn cam kết thực hiện đơn hàng theo đúng số lượng, đơn giá và thời hạn trên PO.', 'Xác nhận', () => App.do(() => svc.ackPO(App.uid(), d.id, true, ''), 'Đã xác nhận đơn hàng'));
  App.act.poDecline = d => formModal({ id: 'poDecline', title: 'Từ chối đơn hàng', body: hid('id', d.id) + field('Lý do (bắt buộc)', '<textarea name="note"></textarea>'), submit: 'Từ chối', cls: 'danger' });
  App.form.poDecline = d => App.do(() => svc.ackPO(App.uid(), d.id, false, d.note), 'Đã từ chối đơn hàng');
  App.act.poClose = d => App.confirm('Đóng PO?', 'Chỉ nên đóng khi tất cả hóa đơn đã thanh toán và bạn chấp nhận số lượng đã nhận (kể cả giao thiếu).', 'Đóng PO', () => App.do(() => svc.closePO(App.uid(), d.id, ''), 'PO đã đóng'));
  App.act.poAmend = d => {
    const po = DB.find('purchase_orders', d.id), lines = DB.where('po_lines', l => l.po_id === d.id);
    formModal({ id: 'poAmend', title: 'Điều chỉnh PO ' + po.id + ' (v' + po.version + ' → v' + (po.version + 1) + ')', size: 'wide', body: hid('id', d.id) + banner('info', 'Chỉ Quản lý phê duyệt được sửa PO. Mọi thay đổi được lưu phiên bản mới, ghi nhật ký và <b>tự động đối chiếu lại</b> các hóa đơn liên quan.') + '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Sản phẩm</th><th class="r">Số lượng</th><th class="r">Đơn giá</th></tr></thead><tbody>' + lines.map(l => '<tr><td><b>' + esc(l.product_name) + '</b></td><td class="r"><input type="number" name="qty_' + l.id + '" value="' + l.qty + '"></td><td class="r"><input type="number" name="price_' + l.id + '" value="' + l.unit_price + '"></td></tr>').join('') + '</tbody></table></div><div class="mt-3">' + field('Lý do điều chỉnh (bắt buộc)', '<textarea name="reason" placeholder="VD: Điều chỉnh đơn giá theo thỏa thuận mới với NCC"></textarea>') + '</div>', submit: 'Lưu phiên bản mới' });
  };
  App.form.poAmend = d => { const lines = DB.where('po_lines', l => l.po_id === d.id); App.do(() => svc.amendPO(App.uid(), d.id, { reason: d.reason, lines: lines.map(l => ({ id: l.id, qty: d['qty_' + l.id], unit_price: d['price_' + l.id] })) }), 'Đã cập nhật PO và đối chiếu lại'); };
  App.act.dlvNew = d => {
    const po = DB.find('purchase_orders', d.id), lines = DB.where('po_lines', l => l.po_id === d.id);
    const rows = lines.map(l => { const sh = sum(DB.where('delivery_lines', x => x.po_line_id === l.id), x => x.qty_shipped); return '<tr><td><b>' + esc(l.product_name) + '</b></td><td class="r">' + num(l.qty) + '</td><td class="r">' + num(sh) + '</td><td class="r"><input type="number" name="qty_' + l.id + '" value="' + (l.qty - sh) + '" min="0" max="' + (l.qty - sh) + '"></td></tr>'; }).join('');
    formModal({ id: 'dlvNew', title: 'Tạo phiếu giao hàng — ' + po.id, size: 'wide', body: hid('id', d.id) + '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Sản phẩm</th><th class="r">Đặt</th><th class="r">Đã giao</th><th class="r">Giao lần này</th></tr></thead><tbody>' + rows + '</tbody></table></div><div class="form-grid mt-3">' + field('Đơn vị vận chuyển', '<input name="carrier" placeholder="VD: Giao hàng nội bộ">') + field('Mã vận đơn', '<input name="tracking_no">') + field('Dự kiến đến', '<input type="date" name="eta">') + '</div><div class="hint muted xs mt-2">Hỗ trợ giao hàng từng phần: tạo nhiều phiếu giao cho cùng một PO.</div>', submit: 'Xuất giao hàng' });
  };
  App.form.dlvNew = d => { const lines = DB.where('po_lines', l => l.po_id === d.id); App.do(() => svc.createDelivery(App.uid(), d.id, { carrier: d.carrier, tracking_no: d.tracking_no, eta: d.eta, lines: lines.map(l => ({ po_line_id: l.id, qty: d['qty_' + l.id] })) }), 'Đã tạo phiếu giao hàng'); };
  App.act.dlvDone = d => App.do(() => svc.updateDeliveryStatus(App.uid(), d.id, 'delivered'), 'Đã cập nhật: đã giao tới Buyer');

  function grnForm(po, lines, existing, deliveryId) {
    const rows = lines.map(l => {
      const gl = existing ? existing.find(x => x.po_line_id === l.id) : null;
      const shipped = deliveryId ? sum(DB.where('delivery_lines', x => x.delivery_id === deliveryId && x.po_line_id === l.id), x => x.qty_shipped) : sum(DB.where('delivery_lines', x => x.po_line_id === l.id), x => x.qty_shipped);
      const prevRecv = sum(DB.where('grn_lines', x => x.po_line_id === l.id && (!existing || x.id !== (gl && gl.id))), x => x.qty_received);
      const dflt = gl ? gl.qty_received : Math.max(0, Math.min(shipped, l.qty - prevRecv));
      const key = gl ? gl.id : l.id;
      return '<tr><td><b>' + esc(l.product_name) + '</b><div class="xs muted">Đặt ' + num(l.qty) + ' · Giao ' + num(shipped) + (prevRecv ? ' · Đã nhận trước ' + num(prevRecv) : '') + '</div></td><td class="r"><input type="number" name="rc_' + key + '" value="' + dflt + '" min="0"></td><td class="r"><input type="number" name="ac_' + key + '" value="' + (gl ? gl.qty_accepted : dflt) + '" min="0"></td><td><input name="rr_' + key + '" value="' + esc(gl ? gl.reject_reason : '') + '" placeholder="Bắt buộc nếu có hàng loại"></td></tr>';
    }).join('');
    return '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Sản phẩm</th><th class="r">Số lượng nhận</th><th class="r">Chấp nhận (đạt)</th><th>Lý do hàng bị loại</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  App.act.grnNew = d => {
    const po = DB.find('purchase_orders', d.id), lines = DB.where('po_lines', l => l.po_id === d.id);
    const dls = DB.where('deliveries', x => x.po_id === d.id && x.status !== 'preparing');
    const pend = dls.filter(x => !DB.where('grns', g => g.delivery_id === x.id).length); const sel = (pend[pend.length - 1] || dls[dls.length - 1] || {}).id || '';
    formModal({ id: 'grnNew', title: 'Lập phiếu nhận hàng (GRN) — ' + po.id, size: 'wide', body: hid('id', d.id) + field('Phiếu giao hàng', '<select name="delivery_id" data-change="grnDlv" data-po="' + d.id + '">' + dls.map(x => '<option value="' + x.id + '" ' + (x.id === sel ? 'selected' : '') + '>' + x.id + ' — ' + dt(x.shipped_at) + (DB.where('grns', g => g.delivery_id === x.id).length ? ' (đã có GRN)' : '') + '</option>').join('') + '</select>') + '<div class="mt-3" id="grn-lines">' + grnForm(po, lines, null, sel) + '</div><div class="mt-3">' + field('Ghi chú kiểm đếm', '<input name="note" placeholder="VD: Kiểm đếm theo phiếu giao, 50 cái vỡ bi khi vận chuyển">') + '</div><div class="hint muted xs mt-2">GRN là chứng từ xác nhận hàng nhận để đối chiếu hóa đơn — không phải sổ kho. Chỉ số lượng <b>chấp nhận</b> được dùng để Three-Way Matching.</div>', submit: 'Ghi nhận GRN' });
  };
  App.change.grnDlv = el => { const po = DB.find('purchase_orders', el.dataset.po); document.getElementById('grn-lines').innerHTML = grnForm(po, DB.where('po_lines', l => l.po_id === po.id), null, el.value); };
  App.form.grnNew = d => { const lines = DB.where('po_lines', l => l.po_id === d.id); App.do(() => svc.createGRN(App.uid(), d.id, { delivery_id: d.delivery_id, note: d.note, lines: lines.map(l => ({ po_line_id: l.id, qty_received: num0(d['rc_' + l.id]), qty_accepted: num0(d['ac_' + l.id]), reject_reason: d['rr_' + l.id] })) }), 'Đã ghi nhận GRN — hệ thống tự động đối chiếu hóa đơn liên quan'); };
  App.act.grnRevise = d => {
    const g = DB.find('grns', d.id), po = DB.find('purchase_orders', g.po_id), gl = DB.where('grn_lines', x => x.grn_id === g.id), lines = gl.map(x => DB.find('po_lines', x.po_line_id));
    formModal({ id: 'grnRevise', title: 'Chỉnh sửa GRN ' + g.id + ' (v' + g.version + ' → v' + (g.version + 1) + ')', size: 'wide', body: hid('id', g.id) + banner('info', 'Chỉ chỉnh GRN theo <b>chứng từ thực tế</b>. Phiên bản cũ được lưu lại; hệ thống tự đối chiếu lại các hóa đơn liên quan.') + grnForm(po, lines, gl, g.delivery_id) + '<div class="mt-3">' + field('Lý do chỉnh sửa / căn cứ (bắt buộc)', '<textarea name="reason" placeholder="VD: Kiểm đếm lại theo biên bản giao nhận số …"></textarea>') + '</div>', submit: 'Lưu phiên bản mới' });
  };
  App.form.grnRevise = d => { const gl = DB.where('grn_lines', x => x.grn_id === d.id); App.do(() => svc.reviseGRN(App.uid(), d.id, { reason: d.reason, lines: gl.map(x => ({ id: x.id, qty_received: num0(d['rc_' + x.id]), qty_accepted: num0(d['ac_' + x.id]), reject_reason: d['rr_' + x.id] })) }), 'Đã cập nhật GRN và đối chiếu lại'); };
  App.act.rate = d => formModal({ id: 'rate', title: 'Đánh giá nhà cung cấp', body: hid('id', d.id) + field('Điểm (1–5)', '<select name="score"><option value="5">★★★★★ Xuất sắc</option><option value="4">★★★★ Tốt</option><option value="3">★★★ Trung bình</option><option value="2">★★ Kém</option><option value="1">★ Rất kém</option></select>') + '<div class="mt-3">' + field('Nhận xét', '<textarea name="comment"></textarea>') + '</div>', submit: 'Gửi đánh giá' });
  App.form.rate = d => App.do(() => svc.rateSupplier(App.uid(), d.id, d.score, d.comment), 'Cảm ơn bạn đã đánh giá');

  /* ======================= RECEIVING ======================= */
  App.route('/receiving', (p, q, me) => {
    const pos = S.pos(me).filter(x => ['in_delivery', 'partially_received', 'received', 'invoiced', 'closed'].indexOf(x.status) >= 0);
    const dls = DB.where('deliveries', d => pos.some(x => x.id === d.po_id)).sort(byDate('created_at'));
    const wait = dls.filter(d => !DB.where('grns', g => g.delivery_id === d.id).length);
    const grns = DB.where('grns', g => pos.some(x => x.id === g.po_id)).sort(byDate('received_at'));
    const canG = me.role === 'buyer_receiving' || me.role === 'buyer_approver';
    return {
      title: 'Nhận hàng (GRN)', html: pageHead('Nhận hàng & GRN', 'Xác nhận số lượng thực nhận theo từng phiếu giao — hỗ trợ giao hàng từng phần', '') +
        card('Hàng đang chờ nhận (' + wait.length + ')', table([{ h: 'Phiếu giao', f: d => '<span class="mono bold">' + d.id + '</span>' }, { h: 'PO', f: d => '<a class="mono" href="#/po/' + d.po_id + '">' + d.po_id + '</a>' }, { h: 'NCC', f: d => nm(d.supplier_id) }, { h: 'Nội dung', f: d => DB.where('delivery_lines', x => x.delivery_id === d.id).map(x => esc(DB.find('po_lines', x.po_line_id).product_name) + ' × <b>' + num(x.qty_shipped) + '</b>').join('<br>') }, { h: 'Dự kiến', f: d => date(d.eta) }, { h: '', f: d => canG ? '<button class="btn sm" data-act="grnNew" data-id="' + d.po_id + '">Lập GRN</button>' : '' }], wait, { empty: 'Không có hàng chờ nhận', icon: 'truck' }), { flush: true }) +
        '<div class="mt-4">' + card('Lịch sử GRN', table([{ h: 'GRN', f: g => '<span class="mono bold">' + g.id + '</span> <span class="tag">v' + g.version + '</span>' }, { h: 'PO', f: g => '<a class="mono" href="#/po/' + g.po_id + '">' + g.po_id + '</a>' }, { h: 'Nhận / Đạt / Loại', f: g => { const l = DB.where('grn_lines', x => x.grn_id === g.id); return num(sum(l, x => x.qty_received)) + ' / <b>' + num(sum(l, x => x.qty_accepted)) + '</b> / ' + num(sum(l, x => x.qty_rejected)); } }, { h: 'Người nhận', f: g => esc(g.received_by_name) }, { h: 'Thời gian', f: g => dt(g.received_at) }, { h: '', f: g => canG ? '<button class="btn sm outline" data-act="grnRevise" data-id="' + g.id + '">Sửa</button>' : '' }], grns, { empty: 'Chưa có GRN', icon: 'clip' }), { flush: true }) + '</div>'
    };
  });

  /* ======================= INVOICES & THREE-WAY MATCHING ======================= */
  tabAct('tabInv', 'invTab');
  App.route('/invoices', (p, q, me) => {
    let list = S.invoices(me).sort(byDate('created_at')); const tab = App.state.invTab || 'all';
    const g = { all: () => true, review: x => ['submitted', 'pending_review'].indexOf(x.status) >= 0, disc: x => x.status === 'discrepancy', ver: x => x.status === 'verified', pay: x => x.status === 'payment_authorized', paid: x => x.status === 'paid' };
    const tl = [{ id: 'all', label: 'Tất cả', n: list.length }, { id: 'review', label: 'Pending Review', n: list.filter(g.review).length }, { id: 'disc', label: 'Discrepancy', n: list.filter(g.disc).length }, { id: 'ver', label: 'Verified', n: list.filter(g.ver).length }, { id: 'pay', label: 'Đã duyệt TT', n: list.filter(g.pay).length }, { id: 'paid', label: 'Đã thanh toán', n: list.filter(g.paid).length }];
    list = list.filter(g[tab] || g.all);
    const cols = [{ h: 'Hóa đơn', f: i => '<a class="mono bold" href="#/invoice/' + i.id + '">' + i.id + '</a><div class="xs muted">' + esc(i.supplier_invoice_no) + (i.version > 1 ? ' · v' + i.version : '') + '</div>' }, { h: 'PO', f: i => '<a class="mono" href="#/po/' + i.po_id + '">' + i.po_id + '</a>' }, { h: me.side === 'supplier' ? 'Buyer' : 'Nhà cung cấp', f: i => nm(me.side === 'supplier' ? DB.find('purchase_orders', i.po_id).buyer_id : i.supplier_id) }, { h: 'Giá trị', cls: 'r', f: i => '<b>' + money(i.total) + '</b>' }, { h: 'Ngày HĐ', f: i => date(i.issue_date) }, { h: 'Kết quả đối chiếu', f: i => (i.match_status ? badge('match', i.match_status) : '') + (i.override ? ' <span class="tag">override</span>' : '') }, { h: 'Trạng thái', f: i => badge('inv', i.status) }];
    const act = me.side === 'supplier' && verifiedCo(me) ? '<a class="btn" href="#/invoice/new">' + ic('plus') + ' Tạo hóa đơn</a>' : '';
    return { title: 'Hóa đơn', html: pageHead(me.side === 'supplier' ? 'Hóa đơn' : 'Hóa đơn & Three-Way Matching', 'Mỗi hóa đơn được đối chiếu tự động với PO đã duyệt và GRN. Chỉ hóa đơn Verified mới được thanh toán.', act) + card('', tabs(tl, tab, 'tabInv') + table(cols, list, { href: i => '#/invoice/' + i.id, rowCls: i => (i.status === 'discrepancy' ? 'bad' : ''), empty: 'Chưa có hóa đơn', icon: 'receipt' }), { flush: true }) };
  });

  App.route('/invoice/new', (p, q, me) => {
    if (me.role !== 'supplier_sales') return { title: 'Tạo hóa đơn', html: banner('bad', '<b>Chỉ nhà cung cấp mới tạo được hóa đơn.</b>') };
    const pos = S.pos(me).filter(x => ['supplier_accepted', 'in_delivery', 'partially_received', 'received', 'invoiced'].indexOf(x.status) >= 0);
    const sel = q.po && pos.some(x => x.id === q.po) ? q.po : (pos[0] || {}).id;
    return { title: 'Tạo hóa đơn', html: pageHead('Tạo hóa đơn', 'Hóa đơn được đối chiếu tự động với PO và GRN ngay khi gửi', '<a class="btn outline" href="#/invoices">Hủy</a>') + (pos.length ? '<form data-form="invNew" novalidate>' + card('Hóa đơn', '<div class="form-grid">' + field('Đơn mua hàng (PO)', '<select name="po_id" data-change="invPo">' + pos.map(x => '<option value="' + x.id + '" ' + (x.id === sel ? 'selected' : '') + '>' + x.id + ' — ' + esc(DB.name(x.buyer_id)) + ' — ' + money(x.total) + '</option>').join('') + '</select>') + field('Số hóa đơn', '<input name="invoice_no" value="HD-' + String(Date.now()).slice(-6) + '">') + field('Ngày phát hành', '<input type="date" name="issue_date" value="' + new Date().toISOString().slice(0, 10) + '">') + field('Hạn thanh toán', '<input type="date" name="due_date" value="' + new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) + '">') + '</div><div id="inv-lines" class="mt-4">' + invLines(sel) + '</div><div class="mt-3">' + field('Ghi chú', '<input name="notes">') + '</div><div class="err" id="modal-err"></div><div class="row end mt-4"><button class="btn" type="submit">' + ic('send') + ' Gửi hóa đơn & đối chiếu</button></div>') + '</form>' : card('', '<div class="empty"><div class="ic">' + ic('receipt', 's24') + '</div><div class="bold">Chưa có PO đủ điều kiện xuất hóa đơn</div><div class="sm mt-1">Hãy xác nhận đơn hàng trước.</div></div>')) };
  });
  function invLines(poId) {
    const po = DB.find('purchase_orders', poId);
    const lines = DB.where('po_lines', l => l.po_id === poId);
    const rows = lines.map(l => {
      const shipped = sum(DB.where('delivery_lines', x => x.po_line_id === l.id), x => x.qty_shipped), acc = sum(DB.where('grn_lines', x => x.po_line_id === l.id), x => x.qty_accepted);
      const invd = sum(DB.where('invoice_lines', x => x.po_line_id === l.id && DB.find('invoices', x.invoice_id).status !== 'rejected'), x => x.qty);
      return '<tr><td><b>' + esc(l.product_name) + '</b><div class="xs muted mono">' + esc(l.product_code) + '</div></td><td class="r">' + num(l.qty) + '</td><td class="r">' + num(shipped) + '</td><td class="r">' + (acc ? num(acc) : '<span class="faint">chưa có GRN</span>') + '</td><td class="r">' + num(invd) + '</td><td class="r"><input type="number" name="qty_' + l.id + '" value="' + Math.max(0, shipped - invd) + '" min="0"></td><td class="r"><input type="number" name="price_' + l.id + '" value="' + l.unit_price + '"><div class="xs muted">PO: ' + money(l.unit_price) + '</div></td></tr>';
    }).join('');
    const feeInput = po && po.delivery_fee > 0 ? '<div class="mt-3" style="max-width:300px">' + field('Phí giao hàng theo PO (₫)', '<input type="number" name="delivery_fee" min="0" value="' + po.delivery_fee + '">') + '</div>' : '';
    return '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Sản phẩm</th><th class="r">SL đặt</th><th class="r">Đã giao</th><th class="r">Buyer nhận (GRN)</th><th class="r">Đã xuất HĐ</th><th class="r">SL xuất HĐ</th><th class="r">Đơn giá</th></tr></thead><tbody>' + rows + '</tbody></table></div>' + feeInput;
  }
  App.change.invPo = el => { document.getElementById('inv-lines').innerHTML = invLines(el.value); };
  App.form.invNew = d => {
    const lines = DB.where('po_lines', l => l.po_id === d.po_id);
    const id = svc.submitInvoice(App.uid(), d.po_id, { invoice_no: d.invoice_no, issue_date: d.issue_date, due_date: d.due_date, delivery_fee: d.delivery_fee || 0, notes: d.notes, lines: lines.map(l => ({ po_line_id: l.id, qty: d['qty_' + l.id], unit_price: d['price_' + l.id] })) });
    const inv = DB.find('invoices', id); App.toast('Đã gửi ' + id + ' — kết quả đối chiếu: ' + ({ verified: 'Verified', discrepancy: 'Discrepancy', pending_review: 'Pending Review' }[inv.match_status] || inv.status), inv.status === 'discrepancy' ? 'err' : 'ok'); location.hash = '#/invoice/' + id;
  };

  function matchRows(inv) {
    const po = DB.find('purchase_orders', inv.po_id);
    const others = DB.where('invoices', i => i.po_id === inv.po_id && i.id !== inv.id && i.status !== 'rejected');
    return DB.where('invoice_lines', l => l.invoice_id === inv.id).map(il => {
      const pl = il.po_line_id ? DB.find('po_lines', il.po_line_id) : null;
      const gls = pl ? DB.where('grn_lines', g => g.po_line_id === pl.id) : [];
      const prior = pl ? sum(DB.where('invoice_lines', y => y.po_line_id === pl.id && others.some(o => o.id === y.invoice_id)), y => y.qty) : 0;
      return { il: il, pl: pl, acc: sum(gls, g => g.qty_accepted), rcv: sum(gls, g => g.qty_received), prior: prior, hasGrn: gls.length > 0, po: po };
    });
  }
  App.route('/invoice/:id', (p, q, me) => {
    const inv = DB.find('invoices', p.id); if (!inv) return notFound('hóa đơn');
    const po = DB.find('purchase_orders', inv.po_id);
    if (!canAccessPO(me, po) || (me.side === 'supplier' && inv.supplier_id !== me.company_id)) return notFound('hóa đơn');
    const runs = DB.where('matching_runs', r => r.invoice_id === inv.id).sort((a, b) => (a.at < b.at ? -1 : 1)); const last = runs[runs.length - 1];
    const rows = matchRows(inv); const cs = DB.where('discrepancy_cases', c => c.invoice_id === inv.id).sort(byDate('created_at'));
    const openCase = cs.filter(c => ['open', 'escalated'].indexOf(c.status) >= 0)[0];
    const ev = ['payment_authorized', 'paid', 'rejected'].indexOf(inv.status) >= 0 ? last : DB.evalInvoice(inv.id);
    const result = inv.status === 'rejected' ? 'discrepancy' : (ev ? ev.result : 'pending_review');
    const T = ev ? ev.totals : { poQty: 0, acceptedQty: 0, invoicedQty: 0, expected: 0, invoiced: 0, variance: 0 };
    const pays = DB.where('payments', x => x.invoice_id === inv.id);
    const titleMap = { verified: ['Verified / Matched', 'Hóa đơn khớp PO và GRN — đủ điều kiện chuyển sang thanh toán.', 'checkc'], discrepancy: ['Discrepancy Detected', 'Phát hiện sai lệch giữa PO – GRN – Hóa đơn. Hóa đơn chưa được phép thanh toán.', 'alert'], pending_review: ['Pending Review', 'Chưa đủ chứng từ để kết luận (vd: chưa có GRN). Hệ thống không xếp loại Matched khi dữ liệu chưa đầy đủ.', 'clock'] };
    const tm = titleMap[result];
    const banner3 = '<div class="m-banner ' + result + '"><div class="big">' + ic(tm[2], 's32') + '</div><div class="grow"><div style="font-size:19px;font-weight:800">' + tm[0] + (inv.override ? ' <span class="tag">Platform override</span>' : '') + '</div><div class="sm" style="margin-top:2px">' + tm[1] + '</div></div>' + (last ? '<div class="right xs">Lần đối chiếu gần nhất<br><b class="mono">' + last.id + '</b><br>' + dt(last.at) + '</div>' : '') + '</div>';
    const tiles = '<div class="match-3"><div><div class="h">Approved PO</div><div class="v">' + num(T.poQty) + ' <span class="sm muted">đơn vị</span></div><div class="sm muted">' + money(sum(rows, r => r.pl ? r.pl.qty * r.pl.unit_price : 0)) + '</div></div><div><div class="h">GRN (nhận hợp lệ)</div><div class="v" style="color:' + (T.acceptedQty < T.invoicedQty ? 'var(--red)' : 'var(--navy-900)') + '">' + (rows.some(r => r.hasGrn) ? num(T.acceptedQty) : '—') + ' <span class="sm muted">đơn vị</span></div><div class="sm muted">Số tiền hợp lệ: ' + (rows.some(r => r.hasGrn) ? money(T.expected) : '—') + '</div></div><div><div class="h">Supplier Invoice v' + inv.version + '</div><div class="v">' + num(T.invoicedQty) + ' <span class="sm muted">đơn vị</span></div><div class="sm muted">' + money(inv.total) + (T.variance > 0.5 ? ' · <b style="color:var(--red)">vượt ' + money(T.variance) + '</b>' : '') + '</div></div></div>';
    const lineTbl = table([{ h: 'Sản phẩm', f: r => '<b>' + esc(r.pl ? r.pl.product_name : r.il.product_code) + '</b>' + (!r.pl ? ' <span class="badge b-red">không có trong PO</span>' : '') }, { h: 'PO: SL', cls: 'r', f: r => r.pl ? num(r.pl.qty) : '—' }, { h: 'PO: Đơn giá', cls: 'r', f: r => r.pl ? money(r.pl.unit_price) : '—' }, { h: 'GRN: Đạt', cls: 'r', f: r => r.hasGrn ? num(r.acc) : '<span class="faint">—</span>' }, { h: 'Đã xuất HĐ trước', cls: 'r', f: r => num(r.prior) },
      { h: 'HĐ: SL', cls: 'r', f: r => num(r.il.qty) }, { h: 'HĐ: Đơn giá', cls: 'r', f: r => money(r.il.unit_price) }, { h: 'Chênh lệch', cls: 'r', f: r => { if (!r.pl) return '—'; const over = r.hasGrn ? Math.max(0, r.prior + r.il.qty - r.acc) : 0; const pd = r.il.unit_price - r.pl.unit_price; return (over ? '<span class="badge b-red">+' + num(over) + ' SL</span> ' : '') + (Math.abs(pd) > r.pl.unit_price * (DB.settings().price_tolerance_pct / 100) ? '<span class="badge b-red">' + (pd > 0 ? '+' : '') + num(pd) + ' ₫</span>' : '') + (!over && Math.abs(pd) <= r.pl.unit_price * (DB.settings().price_tolerance_pct / 100) ? (r.hasGrn ? '<span class="badge b-green">Khớp</span>' : '<span class="badge b-amber">Chờ GRN</span>') : ''); } }], rows, { compact: true, rowCls: r => (r.hasGrn && r.pl && r.prior + r.il.qty > r.acc ? 'bad' : '') });
    const checks = ev ? ev.checks.map(c => '<div class="chk"><div class="s ' + c.status + '">' + ic(c.status === 'pass' ? 'check' : c.status === 'fail' ? 'x' : 'clock') + '</div><div><b>' + esc(c.label) + '</b><div class="sm muted">' + esc(c.detail) + '</div></div></div>').join('') : '';
    const issues = ev && ev.issues.length ? ev.issues.map(i => '<div class="banner bad" style="margin-bottom:8px">' + ic('alert', 's20') + '<div class="grow"><b>' + esc(i.label) + '</b>' + (i.line ? ' — ' + esc(i.line) : '') + '<div class="sm">' + esc(i.message) + '</div>' + (i.variance_amount ? '<div class="sm">Giá trị chênh lệch: <b>' + money(Math.abs(i.variance_amount)) + '</b></div>' : '') + '<div class="xs">Người chịu trách nhiệm: <b>' + esc(OWNER[i.owner]) + '</b></div></div></div>').join('') : '';
    const runTbl = table([{ h: 'Lần', f: (r, i) => '<span class="mono bold">' + r.id + '</span>' }, { h: 'Kích hoạt', f: r => ({ invoice_submitted: 'Hóa đơn gửi', invoice_revised: 'Sửa hóa đơn', grn_created: 'GRN mới', grn_revised: 'Sửa GRN', po_amended: 'Sửa PO', manual: 'Thủ công' }[r.trigger] || r.trigger) + '<div class="xs muted">' + esc(r.user_name) + '</div>' }, { h: 'Phiên bản', f: r => 'INV v' + r.invoice_version + ' · PO v' + r.po_version + '<div class="xs muted">' + esc((r.grn_versions || []).join(', ') || 'chưa có GRN') + '</div>' }, { h: 'Kết quả', f: r => badge('match', r.result) }, { h: 'Thời gian', f: r => dt(r.at) }], runs, { compact: true });
    const revs = DB.revisionsOf('invoice', inv.id);
    const revHtml = revs.length ? revs.map(r => '<div class="sm mb-3"><span class="tag">v' + r.version + ' → v' + (r.version + 1) + '</span> ' + dt(r.at) + ' · <b>' + esc(r.user_name) + '</b><div class="muted">Lý do: ' + esc(r.reason) + '</div><div class="xs">' + diffRev(r, po) + ' · Tổng: <span class="diff-old">' + money(r.before.total) + '</span><span class="diff-new">' + money(r.after.total) + '</span></div></div>').join('') : '<span class="muted sm">Hóa đơn chưa được chỉnh sửa (v1).</span>';
    const audits = DB.where('audit_log', a => a.doc_id === inv.id).sort((a, b) => (a.at < b.at ? -1 : 1));
    const tl = audits.map(a => '<div class="tl"><div class="pt">' + ic('check') + '</div><div class="t">' + esc(a.action.replace(/_/g, ' ')) + '</div><div class="m">' + esc(a.user_name) + ' · ' + dt(a.at) + (a.detail ? ' · ' + esc(a.detail) : '') + '</div></div>').join('');
    // actions
    let acts = '<a class="btn outline" href="#/po/' + po.id + '">' + ic('file') + ' ' + po.id + '</a><a class="btn outline" href="#/trace/' + po.id + '">' + ic('link') + ' Truy vết</a>';
    if (me.role === 'supplier_sales' && ['discrepancy', 'pending_review'].indexOf(inv.status) >= 0) acts += '<button class="btn" data-act="invRevise" data-id="' + inv.id + '">' + ic('edit') + ' Chỉnh sửa hóa đơn</button>';
    if (me.side !== 'supplier' && ['submitted', 'pending_review', 'discrepancy', 'verified'].indexOf(inv.status) >= 0) acts += '<button class="btn outline" data-act="invRematch" data-id="' + inv.id + '">' + ic('refresh') + ' Đối chiếu lại</button>';
    let gate = '';
    if (me.role === 'buyer_approver') {
      if (inv.status === 'verified') gate = '<button class="btn" data-act="payAuth" data-id="' + inv.id + '">' + ic('check') + ' Duyệt thanh toán</button><button class="btn success" data-act="payRecord" data-id="' + inv.id + '">' + ic('dollar') + ' Ghi nhận đã thanh toán</button>';
      else if (inv.status === 'payment_authorized') gate = '<button class="btn success" data-act="payRecord" data-id="' + inv.id + '">' + ic('dollar') + ' Ghi nhận đã thanh toán</button>';
      else if (inv.status !== 'paid') gate = '<button class="btn" disabled title="Chỉ hóa đơn Verified mới được thanh toán">' + ic('lock') + ' Thanh toán bị khóa</button>';
    }
    const payBox = pays.length ? pays.map(x => '<div class="row between sm mb-2"><span>' + x.id + ' · ' + badge('pay', x.status) + '</span><b>' + money(x.amount) + '</b></div><div class="sm muted">Phí giao dịch SupplyLink: <b>' + money(x.fee_amount) + '</b> (' + x.fee_rate + '% theo bậc giá trị PO)' + (x.paid_at ? '<br>Thanh toán lúc ' + dt(x.paid_at) + (x.reference ? ' · Ref ' + esc(x.reference) : '') : '') + '</div>').join('') : '<div class="sm muted">' + (inv.status === 'verified' ? 'Sẵn sàng thanh toán.' : 'Chưa đủ điều kiện thanh toán. <b>Chỉ hóa đơn Verified/Matched</b> mới được chuyển sang bước thanh toán.') + '</div>';
    return {
      title: inv.id, html: pageHead('<span class="mono">' + inv.id + '</span> ' + badge('inv', inv.status), 'Hóa đơn ' + esc(inv.supplier_invoice_no) + ' · ' + esc(DB.name(inv.supplier_id)) + ' · ' + po.id, acts) + banner3 +
        (openCase ? '<div class="banner warn mt-4">' + ic('alert', 's20') + '<div class="grow"><b>Case ' + openCase.id + '</b> đang mở — người xử lý: <b>' + esc(OWNER[openCase.owner_role]) + '</b>. <a href="#/case/' + openCase.id + '">Xem & xử lý case →</a></div></div>' : '') +
        '<div class="mt-4">' + tiles + '</div><div class="grid g-main mt-4"><div class="col" style="gap:16px">' + card('Đối chiếu từng dòng hàng', lineTbl, { flush: true }) + (issues ? card('Sai lệch phát hiện', issues) : '') + card('Lịch sử đối chiếu (Matching runs)', runTbl, { flush: true }) + card('Dòng thời gian chứng từ', '<div class="timeline">' + tl + '</div>') + '</div>' +
        '<div class="col" style="gap:16px">' + card('Kiểm tra theo quy tắc', checks || '<span class="muted">—</span>') + card('Thanh toán', payBox + (gate ? '<div class="row wrap mt-3">' + gate + '</div>' : '')) + card('Phiên bản hóa đơn', revHtml) + '</div></div>'
    };
  });
  App.act.invRevise = d => {
    const inv = DB.find('invoices', d.id), rows = matchRows(inv);
    formModal({ id: 'invRevise', title: 'Chỉnh sửa hóa đơn ' + inv.id + ' (v' + inv.version + ' → v' + (inv.version + 1) + ')', size: 'wide', body: hid('id', d.id) + banner('info', 'Bạn chỉ được sửa hóa đơn của chính mình. Phiên bản cũ được lưu, thay đổi được ghi nhật ký, sau khi lưu hệ thống <b>tự động đối chiếu lại</b>.') + '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Sản phẩm</th><th class="r">GRN: Đạt</th><th class="r">PO: Đơn giá</th><th class="r">SL hóa đơn</th><th class="r">Đơn giá</th></tr></thead><tbody>' + rows.map(r => '<tr><td><b>' + esc(r.pl ? r.pl.product_name : r.il.product_code) + '</b></td><td class="r">' + (r.hasGrn ? num(r.acc - 0) : '—') + (r.prior ? '<div class="xs muted">đã xuất HĐ khác: ' + num(r.prior) + '</div>' : '') + '</td><td class="r">' + (r.pl ? money(r.pl.unit_price) : '—') + '</td><td class="r"><input type="number" name="qty_' + r.il.id + '" value="' + r.il.qty + '" min="0"></td><td class="r"><input type="number" name="price_' + r.il.id + '" value="' + r.il.unit_price + '"></td></tr>').join('') + '</tbody></table></div><div class="mt-3">' + field('Lý do chỉnh sửa (bắt buộc)', '<textarea name="reason" placeholder="VD: Điều chỉnh số lượng theo GRN đã xác nhận"></textarea>') + '</div>', submit: 'Lưu & đối chiếu lại' });
  };
  App.form.invRevise = d => {
    const ils = DB.where('invoice_lines', l => l.invoice_id === d.id);
    App.do(() => svc.reviseInvoice(App.uid(), d.id, { reason: d.reason, lines: ils.map(l => ({ id: l.id, qty: d['qty_' + l.id], unit_price: d['price_' + l.id] })) }), 'Đã lưu phiên bản mới — hệ thống đã đối chiếu lại');
  };
  App.act.invRematch = d => App.do(() => svc.rematch(App.uid(), d.id), 'Đã chạy đối chiếu lại');
  App.act.payAuth = d => formModal({ id: 'payAuth', title: 'Duyệt thanh toán ' + d.id, body: hid('id', d.id) + field('Ghi chú', '<textarea name="note"></textarea>'), submit: 'Duyệt thanh toán' });
  App.form.payAuth = d => App.do(() => svc.authorizePayment(App.uid(), d.id, d.note), 'Đã duyệt thanh toán');
  App.act.payRecord = d => formModal({ id: 'payRecord', title: 'Ghi nhận thanh toán ' + d.id, body: hid('id', d.id) + banner('info', 'SupplyLink chỉ <b>ghi nhận trạng thái</b> thanh toán (giai đoạn 1); chuyển tiền thực hiện qua ngân hàng/đơn vị thanh toán. Phí giao dịch được tính tự động theo bậc giá trị PO.') + '<div class="form-grid">' + field('Phương thức', '<select name="method"><option>Chuyển khoản</option><option>Thư tín dụng (L/C)</option><option>Bù trừ công nợ</option></select>') + field('Mã giao dịch ngân hàng', '<input name="reference" placeholder="VD: FT26123456">') + '</div>', submit: 'Xác nhận đã thanh toán', cls: 'success' });
  App.form.payRecord = d => App.do(() => svc.recordPayment(App.uid(), d.id, { method: d.method, reference: d.reference }), 'Đã ghi nhận thanh toán — phí giao dịch đã được tính');

  /* ======================= DISCREPANCY CASES ======================= */
  tabAct('tabCase', 'caseTab');
  function contactMini(companyId) {
    const co = DB.find('companies', companyId); if (!co) return nm(companyId);
    const tel = (co.phone || '').replace(/\s+/g, '');
    return '<b>' + esc(co.name) + '</b><div class="xs muted">' + esc(co.contact_name || '') +
      (co.phone ? ' · <a href="tel:' + esc(tel) + '">' + esc(co.phone) + '</a>' : '') +
      (co.email ? '<br><a href="mailto:' + esc(co.email) + '">' + esc(co.email) + '</a>' : '') + '</div>';
  }
  function contactCard(c, po, inv, me) {
    const buyer = DB.find('companies', c.buyer_id) || {}, sup = DB.find('companies', c.supplier_id) || {};
    const purUser = po.created_by ? DB.find('users', po.created_by) : null;
    const appUser = po.approved_by ? DB.find('users', po.approved_by) : null;
    const grns = DB.where('grns', g => g.po_id === po.id);
    const rcvUser = grns.length ? DB.find('users', grns[0].received_by) : DB.where('users', u => u.company_id === c.buyer_id && u.role === 'buyer_receiving')[0];
    const invUser = inv.created_by ? DB.find('users', inv.created_by) : null;
    const subj = encodeURIComponent('[SupplyLink] Đàm phán xử lý sai lệch ' + c.id + ' (' + inv.id + ' / ' + po.id + ')');
    const bodyTxt = encodeURIComponent('Chào anh/chị,\n\nLiên quan đến Discrepancy Case ' + c.id + ' (Hóa đơn ' + inv.id + ', PO ' + po.id + '), chúng tôi muốn trao đổi phương án xử lý sai lệch.\n');
    const copyStr = co => [co.name, co.contact_name, co.phone, co.email].filter(Boolean).join(' · ');

    const buyerBox = '<div class="pcard" style="' + (me.side === 'supplier' ? 'border-color:var(--blue-500);background:#F7FAFF' : '') + '">' +
      '<div class="row between"><span class="badge b-blue">Bên Mua (Buyer)</span>' + (me.side === 'supplier' ? '<span class="xs bold" style="color:var(--blue-600)">Liên hệ để đàm phán</span>' : '') + '</div>' +
      '<div class="bold" style="font-size:15.5px">' + esc(buyer.name) + '</div>' +
      '<div class="xs muted">MST: <span class="mono">' + esc(buyer.tax_code || '—') + '</span> · Địa chỉ nhận hàng: ' + esc(po.delivery_address || (buyer.address + (buyer.city ? ', ' + buyer.city : ''))) + '</div>' +
      '<div class="col xs" style="gap:4px;padding:10px 12px;background:#fff;border:1px solid var(--line);border-radius:9px">' +
      '<div><span class="muted">Đầu mối chính:</span> <b>' + esc(buyer.contact_name || '—') + '</b></div>' +
      '<div><span class="muted">Điện thoại:</span> ' + (buyer.phone ? '<a class="bold" href="tel:' + esc(buyer.phone.replace(/\s+/g, '')) + '">' + esc(buyer.phone) + '</a>' : '—') + '</div>' +
      '<div><span class="muted">Email:</span> ' + (buyer.email ? '<a href="mailto:' + esc(buyer.email) + '?subject=' + subj + '&body=' + bodyTxt + '">' + esc(buyer.email) + '</a>' : '—') + '</div>' +
      (purUser ? '<div><span class="muted">Mua hàng (lập PO):</span> ' + esc(purUser.name) + ' (<a href="mailto:' + esc(purUser.email) + '?subject=' + subj + '">' + esc(purUser.email) + '</a>)</div>' : '') +
      (appUser ? '<div><span class="muted">Quản lý duyệt PO:</span> ' + esc(appUser.name) + ' (<a href="mailto:' + esc(appUser.email) + '?subject=' + subj + '">' + esc(appUser.email) + '</a>)</div>' : '') +
      (rcvUser ? '<div><span class="muted">Kho nhận hàng (GRN):</span> ' + esc(rcvUser.name) + ' (<a href="mailto:' + esc(rcvUser.email) + '?subject=' + subj + '">' + esc(rcvUser.email) + '</a>)</div>' : '') +
      '</div>' +
      '<div class="row wrap mt-1">' +
      (buyer.phone ? '<a class="btn sm" href="tel:' + esc(buyer.phone.replace(/\s+/g, '')) + '">Gọi Buyer</a>' : '') +
      (buyer.email ? '<a class="btn sm outline" href="mailto:' + esc(buyer.email) + '?subject=' + subj + '&body=' + bodyTxt + '">' + ic('mail', 's14') + ' Gửi Email đàm phán</a>' : '') +
      '<button type="button" class="btn sm outline" data-act="copyText" data-text="' + esc(copyStr(buyer)) + '">Sao chép SĐT/Email</button>' +
      '</div></div>';

    const supBox = '<div class="pcard" style="' + (me.side === 'buyer' ? 'border-color:var(--blue-500);background:#F7FAFF' : '') + '">' +
      '<div class="row between"><span class="badge b-violet">Nhà cung ứng (Supplier)</span>' + (me.side === 'buyer' ? '<span class="xs bold" style="color:var(--blue-600)">Liên hệ để đàm phán</span>' : '') + '</div>' +
      '<div class="bold" style="font-size:15.5px">' + esc(sup.name) + '</div>' +
      '<div class="xs muted">MST: <span class="mono">' + esc(sup.tax_code || '—') + '</span> · Địa chỉ: ' + esc((sup.address || '') + (sup.city ? ', ' + sup.city : '')) + '</div>' +
      '<div class="col xs" style="gap:4px;padding:10px 12px;background:#fff;border:1px solid var(--line);border-radius:9px">' +
      '<div><span class="muted">Người đại diện:</span> <b>' + esc(sup.contact_name || '—') + '</b></div>' +
      '<div><span class="muted">Điện thoại:</span> ' + (sup.phone ? '<a class="bold" href="tel:' + esc(sup.phone.replace(/\s+/g, '')) + '">' + esc(sup.phone) + '</a>' : '—') + '</div>' +
      '<div><span class="muted">Email:</span> ' + (sup.email ? '<a href="mailto:' + esc(sup.email) + '?subject=' + subj + '&body=' + bodyTxt + '">' + esc(sup.email) + '</a>' : '—') + '</div>' +
      (invUser ? '<div><span class="muted">Người xuất hóa đơn:</span> ' + esc(invUser.name) + ' (<a href="mailto:' + esc(invUser.email) + '?subject=' + subj + '">' + esc(invUser.email) + '</a>)</div>' : '') +
      '</div>' +
      '<div class="row wrap mt-1">' +
      (sup.phone ? '<a class="btn sm" href="tel:' + esc(sup.phone.replace(/\s+/g, '')) + '">Gọi Nhà cung ứng</a>' : '') +
      (sup.email ? '<a class="btn sm outline" href="mailto:' + esc(sup.email) + '?subject=' + subj + '&body=' + bodyTxt + '">' + ic('mail', 's14') + ' Gửi Email đàm phán</a>' : '') +
      '<button type="button" class="btn sm outline" data-act="copyText" data-text="' + esc(copyStr(sup)) + '">Sao chép SĐT/Email</button>' +
      '</div></div>';

    const colsHtml = me.side === 'supplier' ? buyerBox + supBox : supBox + buyerBox;
    return card('Thông tin liên lạc đàm phán giải quyết sai lệch (Buyer ⇄ Nhà cung ứng)', '<div class="grid g2">' + colsHtml + '</div>');
  }

  App.route('/cases', (p, q, me) => {
    let list = S.cases(me).sort(byDate('created_at')); const tab = App.state.caseTab || 'open';
    const g = { open: c => ['open', 'escalated'].indexOf(c.status) >= 0, mine: c => c.status === 'open' && ((me.side === 'supplier' && c.owner_role === 'supplier') || (me.side === 'buyer' && (c.owner_role === 'receiving' || c.owner_role === 'buyer')) || (me.side === 'admin' && c.owner_role === 'platform')), done: c => ['open', 'escalated'].indexOf(c.status) < 0, all: () => true };
    const tl = [{ id: 'open', label: 'Đang mở', n: list.filter(g.open).length }, { id: 'done', label: 'Đã đóng', n: list.filter(g.done).length }, { id: 'all', label: 'Tất cả', n: list.length }];
    list = list.filter(g[tab] || g.all);
    const cols = [
      { h: 'Case', f: c => '<a class="mono bold" href="#/case/' + c.id + '">' + c.id + '</a>' },
      { h: 'Hóa đơn', f: c => '<a class="mono" href="#/invoice/' + c.invoice_id + '">' + c.invoice_id + '</a>' },
      { h: 'Loại sai lệch', f: c => '<b>' + esc(ISSUE[c.type] || c.type) + '</b>' + (c.issues && c.issues[0] ? '<div class="xs muted">' + esc(c.issues[0].message) + '</div>' : '') },
      { h: 'Người xử lý', f: c => esc(OWNER[c.owner_role]) }
    ];
    if (me.side === 'supplier') cols.push({ h: 'Buyer & Liên hệ đàm phán', f: c => contactMini(c.buyer_id) });
    else if (me.side === 'buyer') cols.push({ h: 'Nhà cung ứng & Liên hệ', f: c => contactMini(c.supplier_id) });
    else { cols.push({ h: 'Buyer', f: c => contactMini(c.buyer_id) }, { h: 'Nhà cung ứng', f: c => contactMini(c.supplier_id) }); }
    cols.push({ h: 'Trạng thái', f: c => badge('case', c.status) }, { h: 'Mở lúc', f: c => '<span class="muted">' + ago(c.created_at) + '</span>' });
    const title = me.side === 'supplier' ? 'Sai lệch cần xử lý' : 'Sai lệch & tranh chấp';
    const sub = 'Xem chi tiết sai lệch và thông tin liên lạc trực tiếp giữa Buyer và Nhà cung ứng để đàm phán phương án xử lý (sửa hóa đơn, kiểm tra lại GRN hoặc điều chỉnh PO).';
    return { title: title, html: pageHead(title, sub, '') + card('', tabs(tl, tab, 'tabCase') + table(cols, list, { href: c => '#/case/' + c.id, empty: 'Không có case nào', emptyHint: 'Tuyệt vời — không có sai lệch cần xử lý.', icon: 'checkc' }), { flush: true }) };
  });
  App.route('/case/:id', (p, q, me) => {
    const c = DB.find('discrepancy_cases', p.id); if (!c) return notFound('case');
    if ((me.side === 'buyer' && c.buyer_id !== me.company_id) || (me.side === 'supplier' && c.supplier_id !== me.company_id)) return notFound('case');
    const inv = DB.find('invoices', c.invoice_id), po = DB.find('purchase_orders', c.po_id), evs = DB.where('case_events', e => e.case_id === c.id).sort((a, b) => (a.at < b.at ? -1 : 1));
    const open = c.status === 'open', esc2 = c.status === 'escalated';
    let acts = '<a class="btn outline" href="#/invoice/' + inv.id + '">' + ic('receipt') + ' Mở hóa đơn</a>';
    if (open || esc2) acts += '<button class="btn outline" data-act="caseNote" data-id="' + c.id + '">' + ic('mail') + ' Ghi nhận trao đổi</button>';
    if (me.role === 'supplier_sales' && open && c.owner_role === 'supplier') acts += '<button class="btn outline" data-act="caseDispute" data-id="' + c.id + '">Phản hồi: đã giao đủ</button><button class="btn outline" data-act="caseEscalate" data-id="' + c.id + '">Chuyển Platform</button><button class="btn" data-act="invRevise" data-id="' + inv.id + '">' + ic('edit') + ' Sửa hóa đơn</button>';
    if ((me.role === 'buyer_receiving' || me.role === 'buyer_approver') && open && c.owner_role === 'receiving') DB.where('grns', g => g.po_id === po.id).forEach(g => { acts += '<button class="btn" data-act="grnRevise" data-id="' + g.id + '">' + ic('edit') + ' Sửa ' + g.id + '</button>'; }), acts += '<button class="btn outline" data-act="caseReturn" data-id="' + c.id + '">GRN đúng — trả NCC</button>';
    if (me.role === 'buyer_approver' && open) acts += '<a class="btn outline" href="#/po/' + po.id + '">Điều chỉnh PO</a><button class="btn outline" data-act="caseEscalate" data-id="' + c.id + '">Chuyển Platform</button>';
    if (me.role === 'admin' && (esc2 || (open && c.owner_role === 'platform'))) acts += '<button class="btn danger outline" data-act="caseDecide" data-id="' + c.id + '" data-d="reject_invoice">Từ chối hóa đơn</button><button class="btn success" data-act="caseDecide" data-id="' + c.id + '" data-d="override_verify">Override → Verified</button>';
    const issues = (c.issues || []).map(i => '<tr><td><b>' + esc(i.label) + '</b></td><td>' + esc(i.line || '—') + '</td><td>' + esc(i.message) + '</td><td class="r">' + (i.variance ? num(Math.abs(i.variance)) : '—') + '</td><td class="r"><b>' + (i.variance_amount ? money(Math.abs(i.variance_amount)) : '—') + '</b></td><td>' + esc(OWNER[i.owner]) + '</td></tr>').join('');
    const tl = evs.map(e => '<div class="tl ' + ({ created: 'red', resolved: 'green', decision: 'violet', escalate: 'amber', rematch: 'slate', negotiation: 'blue' }[e.type] || '') + '"><div class="pt">' + ic('check') + '</div><div class="t">' + ({ created: 'Tạo case', resolved: 'Đã giải quyết', decision: 'Quyết định Platform', escalate: 'Chuyển cấp', rematch: 'Đối chiếu lại', correction: 'Chỉnh sửa chứng từ', dispute_grn: 'NCC phản hồi', return_supplier: 'Buyer trả NCC', negotiation: 'Trao đổi đàm phán' }[e.type] || e.type) + '</div><div class="m">' + esc(e.user_name) + ' · ' + dt(e.at) + '</div><div class="sm">' + esc(e.note) + '</div></div>').join('');
    return {
      title: c.id, html: pageHead('<span class="mono">' + c.id + '</span> ' + badge('case', c.status), esc(ISSUE[c.type] || c.type) + ' · ' + inv.id + ' · ' + po.id, acts) +
        (open || esc2 ? banner('warn', 'Người chịu trách nhiệm xử lý hiện tại: <b>' + esc(OWNER[c.owner_role]) + '</b> (' + esc(DB.name(c.owner_company_id)) + '). Hóa đơn không thể thanh toán cho đến khi case được giải quyết.') : c.resolution ? banner('good', '<b>Kết quả:</b> ' + esc(c.resolution)) : '') +
        '<div class="mb-4">' + contactCard(c, po, inv, me) + '</div>' +
        '<div class="grid g-main"><div class="col" style="gap:16px">' + card('Sai lệch phát hiện', '<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Loại</th><th>Dòng hàng</th><th>Mô tả</th><th class="r">Chênh SL</th><th class="r">Chênh giá trị</th><th>Chịu trách nhiệm</th></tr></thead><tbody>' + (issues || '<tr><td colspan="6" class="muted">Đã giải quyết — không còn sai lệch</td></tr>') + '</tbody></table></div>', { flush: true }) + card('Thông tin liên quan', '<div class="grid g3">' + [['Hóa đơn', '<a class="mono" href="#/invoice/' + inv.id + '">' + inv.id + '</a> (v' + inv.version + ')'], ['Giá trị hóa đơn', money(inv.total)], ['PO', '<a class="mono" href="#/po/' + po.id + '">' + po.id + '</a>'], ['Nhà cung cấp', nm(c.supplier_id)], ['Buyer', nm(c.buyer_id)], ['Số lần đối chiếu', (c.runs || []).length]].map(x => '<div><div class="xs muted">' + x[0] + '</div><div class="bold">' + x[1] + '</div></div>').join('') + '</div>') + '</div>' +
        '<div class="col" style="gap:16px">' + card('Lịch sử xử lý & đàm phán', '<div class="timeline">' + tl + '</div>') + '</div></div>'
    };
  });
  App.act.copyText = d => {
    const txt = d.text || '';
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => {});
    App.toast('Đã sao chép thông tin liên hệ', 'ok');
  };
  App.act.caseNote = d => formModal({ id: 'caseNote', title: 'Ghi nhận nội dung đàm phán — ' + d.id, body: hid('id', d.id) + banner('info', 'Nội dung trao đổi sẽ được lưu vào lịch sử xử lý case và thông báo cho bên đối tác.') + field('Nội dung trao đổi / thỏa thuận', '<textarea name="note" placeholder="VD: Đã gọi trao đổi với chị Minh Anh (Buyer), thống nhất xuất lại hóa đơn theo số lượng GRN 950 đôi."></textarea>'), submit: 'Lưu trao đổi' });
  App.form.caseNote = d => App.do(() => svc.addCaseNote(App.uid(), d.id, d.note), 'Đã lưu ghi chú đàm phán và thông báo cho đối tác');
  App.act.caseDispute = d => formModal({ id: 'caseDispute', title: 'Phản hồi: đã giao đủ hàng', body: hid('id', d.id) + banner('info', 'Case sẽ chuyển cho <b>Nhân viên nhận hàng của Buyer</b> để kiểm tra lại GRN theo chứng từ thực tế.') + field('Căn cứ (vd: biên bản giao nhận số …)', '<textarea name="note"></textarea>'), submit: 'Gửi đề nghị kiểm tra GRN' });
  App.form.caseDispute = d => App.do(() => svc.disputeGRN(App.uid(), d.id, d.note), 'Đã chuyển case cho Buyer kiểm tra GRN');
  App.act.caseReturn = d => formModal({ id: 'caseReturn', title: 'Xác nhận GRN đúng thực tế', body: hid('id', d.id) + field('Kết quả kiểm tra thực tế', '<textarea name="note" placeholder="VD: Kiểm đếm lại tại kho, thực nhận 950"></textarea>'), submit: 'Trả case cho NCC' });
  App.form.caseReturn = d => App.do(() => svc.returnCase(App.uid(), d.id, d.note), 'Đã trả case cho nhà cung cấp chỉnh hóa đơn');
  App.act.caseEscalate = d => formModal({ id: 'caseEscalate', title: 'Chuyển cấp Platform Manager', body: hid('id', d.id) + field('Lý do chuyển cấp', '<textarea name="note"></textarea>'), submit: 'Chuyển cấp' });
  App.form.caseEscalate = d => App.do(() => svc.escalateCase(App.uid(), d.id, d.note), 'Đã chuyển cấp cho Platform Manager');
  App.act.caseDecide = d => formModal({ id: 'caseDecide', title: d.d === 'override_verify' ? 'Override — cho phép thanh toán' : 'Từ chối hóa đơn', body: hid('id', d.id) + hid('d', d.d) + banner(d.d === 'override_verify' ? 'warn' : 'bad', d.d === 'override_verify' ? 'Hóa đơn sẽ được đánh dấu Verified (override) dù còn sai lệch. Quyết định được ghi nhật ký kiểm toán.' : 'Hóa đơn bị từ chối; nhà cung cấp phải phát hành hóa đơn mới.') + field('Căn cứ quyết định (bắt buộc)', '<textarea name="note"></textarea>'), submit: 'Xác nhận quyết định', cls: d.d === 'override_verify' ? 'success' : 'danger' });
  App.form.caseDecide = d => App.do(() => svc.resolveEscalation(App.uid(), d.id, d.d, d.note), 'Đã ghi nhận quyết định');

  /* ======================= PAYMENTS ======================= */
  tabAct('tabPay', 'payTab');
  App.route('/payments', (p, q, me) => {
    const invs = S.invoices(me); const tab = App.state.payTab || 'due';
    const due = invs.filter(i => ['verified', 'payment_authorized'].indexOf(i.status) >= 0), paid = invs.filter(i => i.status === 'paid'), blocked = invs.filter(i => ['discrepancy', 'pending_review', 'submitted'].indexOf(i.status) >= 0);
    const tl = [{ id: 'due', label: 'Chờ thanh toán', n: due.length }, { id: 'paid', label: 'Đã thanh toán', n: paid.length }, { id: 'blocked', label: 'Bị chặn (chưa Verified)', n: blocked.length }];
    const list = { due: due, paid: paid, blocked: blocked }[tab];
    const payOf = i => DB.where('payments', x => x.invoice_id === i.id)[0];
    const cols = [{ h: 'Hóa đơn', f: i => '<a class="mono bold" href="#/invoice/' + i.id + '">' + i.id + '</a>' }, { h: 'PO', f: i => '<span class="mono muted">' + i.po_id + '</span>' }, { h: me.side === 'supplier' ? 'Buyer' : 'Nhà cung cấp', f: i => nm(me.side === 'supplier' ? DB.find('purchase_orders', i.po_id).buyer_id : i.supplier_id) }, { h: 'Số tiền', cls: 'r', f: i => '<b>' + money(i.total) + '</b>' }];
    if (me.side !== 'buyer') cols.push({ h: 'Phí nền tảng', cls: 'r', f: i => { const x = payOf(i); return x ? money(x.fee_amount) + '<div class="xs muted">' + x.fee_rate + '%</div>' : '<span class="faint">' + (DB.find('purchase_orders', i.po_id) ? DB.feeRate(DB.find('purchase_orders', i.po_id).total) + '% (dự kiến)' : '') + '</span>'; } });
    cols.push({ h: 'Trạng thái', f: i => badge('inv', i.status) }, { h: 'Ngày TT', f: i => dt(i.paid_at) }, { h: '', f: i => me.role === 'buyer_approver' && i.status === 'verified' ? '<button class="btn sm" data-act="payAuth" data-id="' + i.id + '">Duyệt</button> <button class="btn sm success" data-act="payRecord" data-id="' + i.id + '">Đã thanh toán</button>' : me.role === 'buyer_approver' && i.status === 'payment_authorized' ? '<button class="btn sm success" data-act="payRecord" data-id="' + i.id + '">Đã thanh toán</button>' : '' });
    const k = '<div class="grid g4 mb-4">' + kpi('Chờ thanh toán', money(sum(due, i => i.total)), { icon: 'clock', sub: due.length + ' hóa đơn Verified', cls: 'warn' }) + kpi('Đã thanh toán', money(sum(paid, i => i.total)), { icon: 'checkc', sub: paid.length + ' hóa đơn', cls: 'good' }) + kpi('Bị chặn', money(sum(blocked, i => i.total)), { icon: 'lock', sub: blocked.length + ' hóa đơn chưa Verified', cls: 'bad' }) + kpi(me.side === 'buyer' ? 'Số PO hoàn tất' : 'Phí nền tảng đã trả', me.side === 'buyer' ? S.pos(me).filter(x => x.status === 'closed').length : money(sum(S.payments(me).filter(x => x.status === 'paid'), x => x.fee_amount)), { icon: 'dollar' }) + '</div>';
    return { title: 'Thanh toán', html: pageHead('Theo dõi thanh toán', 'Giai đoạn 1: ghi nhận & theo dõi trạng thái thanh toán, phí giao dịch tự động. Tích hợp cổng thanh toán ở giai đoạn sau.', '<button class="btn outline" data-act="payCsv">' + ic('download') + ' Xuất CSV</button>') + k + card('', tabs(tl, tab, 'tabPay') + table(cols, list, { href: i => '#/invoice/' + i.id, empty: 'Không có hóa đơn', icon: 'dollar' }), { flush: true }) };
  });
  App.act.payCsv = () => { const me = App.me(); U.csv('thanh-toan.csv', ['Hóa đơn', 'PO', 'Buyer', 'NCC', 'Số tiền', 'Phí', 'Trạng thái', 'Ngày thanh toán'], S.invoices(me).map(i => { const x = DB.where('payments', y => y.invoice_id === i.id)[0]; const po = DB.find('purchase_orders', i.po_id); return [i.id, i.po_id, DB.name(po.buyer_id), DB.name(i.supplier_id), i.total, x ? x.fee_amount : '', i.status, i.paid_at || '']; })); };

  /* ======================= TRACE (RFQ → Payment) ======================= */
  App.route('/trace/:id', (p, q, me) => {
    const po = DB.find('purchase_orders', p.id); if (!po || !canAccessPO(me, po)) return notFound('giao dịch');
    const ch = DB.chainOf(po.id), ev = [];
    const add = (at, color, icon, title, meta, href) => ev.push({ at: at, color: color, icon: icon, title: title, meta: meta, href: href });
    add(ch.rfq.created_at, '', 'clip', 'RFQ ' + ch.rfq.id + ' được tạo — ' + ch.rfq.title, nm(ch.rfq.buyer_id), '#/rfq/' + ch.rfq.id);
    DB.where('quotations', x => x.rfq_id === ch.rfq.id).forEach(x => { add(x.created_at, '', 'tag', 'Báo giá ' + x.id + ' từ ' + DB.name(x.supplier_id), money(x.total) + ' · giao ' + x.lead_days + ' ngày' + (x.id === po.quotation_id ? ' · ĐƯỢC CHỌN' : ''), '#/rfq/' + ch.rfq.id); DB.revisionsOf('quotation', x.id).forEach(r => add(r.at, 'amber', 'edit', 'Báo giá ' + x.id + ' điều chỉnh v' + r.version + '→v' + (r.version + 1), r.reason + ' · ' + money(r.before.total) + ' → ' + money(r.after.total), '#/rfq/' + ch.rfq.id)); });
    add(po.created_at, '', 'file', 'PO ' + po.id + ' được tạo — ' + money(po.total), 'Người tạo: ' + ((DB.find('users', po.created_by) || {}).name), '#/po/' + po.id);
    DB.where('po_approvals', a => a.po_id === po.id && a.action !== 'submitted').forEach(a => add(a.at, a.action === 'rejected' ? 'red' : a.action === 'amended' ? 'amber' : 'green', 'check', 'PO ' + ({ approved: 'được phê duyệt', rejected: 'bị từ chối', amended: 'được điều chỉnh' }[a.action]), a.user_name + (a.note ? ' · ' + a.note : ''), '#/po/' + po.id));
    if (po.supplier_ack_at) add(po.supplier_ack_at, 'green', 'check', 'Nhà cung cấp xác nhận đơn hàng', DB.name(po.supplier_id), '#/po/' + po.id);
    ch.deliveries.forEach(d => add(d.shipped_at, '', 'truck', 'Giao hàng ' + d.id, DB.where('delivery_lines', x => x.delivery_id === d.id).map(x => num(x.qty_shipped) + ' × ' + DB.find('po_lines', x.po_line_id).product_name).join(', '), '#/po/' + po.id));
    ch.grns.forEach(g => { add(g.received_at, 'green', 'clip', 'GRN ' + g.id + ' — Buyer xác nhận nhận hàng', DB.where('grn_lines', x => x.grn_id === g.id).map(x => 'nhận ' + num(x.qty_received) + ', đạt ' + num(x.qty_accepted)).join(' · ') + ' · ' + g.received_by_name, '#/po/' + po.id); DB.revisionsOf('grn', g.id).forEach(r => add(r.at, 'amber', 'edit', 'GRN ' + g.id + ' sửa v' + r.version + '→v' + (r.version + 1), r.reason + ' · ' + r.user_name, '#/po/' + po.id)); });
    ch.invoices.forEach(i => { add(i.created_at, '', 'receipt', 'Hóa đơn ' + i.id + ' (' + i.supplier_invoice_no + ')', money(i.total), '#/invoice/' + i.id); DB.revisionsOf('invoice', i.id).forEach(r => add(r.at, 'amber', 'edit', 'Hóa đơn ' + i.id + ' sửa v' + r.version + '→v' + (r.version + 1), r.reason + ' · ' + r.user_name + ' · ' + money(r.before.total) + ' → ' + money(r.after.total), '#/invoice/' + i.id)); DB.where('matching_runs', m => m.invoice_id === i.id).forEach(m => add(m.at, m.result === 'verified' ? 'green' : m.result === 'discrepancy' ? 'red' : 'amber', 'scale', m.id + ' → ' + ({ verified: 'Verified', discrepancy: 'Discrepancy', pending_review: 'Pending Review' }[m.result]), m.issues.length ? m.issues.map(x => x.message).join(' ') : (m.result === 'verified' ? 'Tất cả điều kiện đối chiếu đạt' : 'Chờ đủ chứng từ'), '#/invoice/' + i.id)); });
    ch.cases.forEach(c => { add(c.created_at, 'red', 'alert', 'Discrepancy Case ' + c.id + ' tạo — giao cho ' + OWNER[c.owner_role], ISSUE[c.type], '#/case/' + c.id); if (c.resolved_at) add(c.resolved_at, 'green', 'checkc', 'Case ' + c.id + ' đóng', c.resolution, '#/case/' + c.id); });
    ch.payments.forEach(x => { if (x.authorized_at) add(x.authorized_at, 'green', 'dollar', 'Duyệt thanh toán ' + x.id, money(x.amount), '#/invoice/' + x.invoice_id); if (x.paid_at) add(x.paid_at, 'green', 'dollar', 'Đã thanh toán ' + x.id + ' — phí giao dịch ' + money(x.fee_amount) + ' (' + x.fee_rate + '%)', (x.method || '') + ' ' + (x.reference || ''), '#/invoice/' + x.invoice_id); });
    DB.where('ratings', r => r.po_id === po.id).forEach(r => add(r.at, '', 'star', 'Buyer đánh giá NCC ' + r.score + '/5', r.comment, '#/po/' + po.id));
    ev.sort((a, b) => (a.at < b.at ? -1 : 1));
    const chain = [['RFQ', ch.rfq.id, '#/rfq/' + ch.rfq.id, badge('rfq', ch.rfq.status)], ['Báo giá', ch.quotation.id, '#/rfq/' + ch.rfq.id, badge('quo', ch.quotation.status)], ['PO', po.id, '#/po/' + po.id, badge('po', po.status)]].concat(ch.deliveries.map(d => ['Giao hàng', d.id, '#/po/' + po.id, badge('dlv', d.status)])).concat(ch.grns.map(g => ['GRN', g.id, '#/po/' + po.id, '<span class="tag">v' + g.version + '</span>'])).concat(ch.invoices.map(i => ['Hóa đơn', i.id, '#/invoice/' + i.id, badge('inv', i.status)])).concat(ch.cases.map(c => ['Case', c.id, '#/case/' + c.id, badge('case', c.status)])).concat(ch.payments.map(x => ['Thanh toán', x.id, '#/invoice/' + x.invoice_id, badge('pay', x.status)]));
    return {
      title: 'Truy vết ' + po.id, html: pageHead('Truy vết giao dịch RFQ → Payment', 'Mọi chứng từ được lưu, liên kết và truy xuất từ một bản ghi duy nhất', '<a class="btn outline" href="#/po/' + po.id + '">← Về PO</a>') +
        '<div class="grid g-main"><div>' + card('Dòng thời gian (' + ev.length + ' sự kiện)', '<div class="timeline">' + ev.map(e => '<div class="tl ' + e.color + '"><div class="pt">' + ic(e.icon) + '</div><div class="t"><a href="' + e.href + '" style="color:inherit">' + esc(e.title) + '</a></div><div class="m">' + dt(e.at) + (e.meta ? ' · ' + esc(e.meta) : '') + '</div></div>').join('') + '</div>') + '</div>' +
        '<div>' + card('Chuỗi chứng từ liên kết', chain.map(c => '<div class="row between sm" style="padding:8px 0;border-bottom:1px solid #EEF2F8"><span class="muted" style="width:90px">' + c[0] + '</span><a class="mono bold grow" href="' + c[2] + '">' + c[1] + '</a>' + c[3] + '</div>').join('')) + '</div></div>'
    };
  });
})();
