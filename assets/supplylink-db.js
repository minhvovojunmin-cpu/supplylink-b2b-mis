/* =====================================================================
 * SupplyLink B2B — Data layer & business engine
 * ---------------------------------------------------------------------
 * - Relational tables with foreign-key validation (see FK map)
 * - Atomic transactions (rollback on error)
 * - Role-based service API (RFQ -> Quotation -> PO -> Delivery -> GRN
 *   -> Invoice -> Three-Way Matching -> Discrepancy -> Payment)
 * - Append-only audit log + document revisions (version control)
 * Persistence: localStorage (browser) or memory (tests / acceptance run).
 * The service API mirrors the REST endpoints in docs/API.md so IT can
 * re-implement it on a real server + PostgreSQL without changing logic.
 * ===================================================================== */
(function (root) {
  'use strict';

  const TABLES = ['companies', 'users', 'categories', 'products', 'rfqs', 'rfq_lines', 'rfq_invites',
    'quotations', 'quotation_lines', 'purchase_orders', 'po_lines', 'po_approvals', 'deliveries',
    'delivery_lines', 'grns', 'grn_lines', 'invoices', 'invoice_lines', 'matching_runs',
    'discrepancy_cases', 'case_events', 'payments', 'ratings', 'notifications', 'revisions', 'audit_log'];

  // child table -> { column: parent table }
  const FK = {
    users: { company_id: 'companies' },
    products: { supplier_id: 'companies', category_id: 'categories' },
    rfqs: { buyer_id: 'companies', created_by: 'users' },
    rfq_lines: { rfq_id: 'rfqs' },
    rfq_invites: { rfq_id: 'rfqs', supplier_id: 'companies' },
    quotations: { rfq_id: 'rfqs', supplier_id: 'companies' },
    quotation_lines: { quotation_id: 'quotations', rfq_line_id: 'rfq_lines' },
    purchase_orders: { rfq_id: 'rfqs', quotation_id: 'quotations', buyer_id: 'companies', supplier_id: 'companies' },
    po_lines: { po_id: 'purchase_orders' },
    po_approvals: { po_id: 'purchase_orders' },
    deliveries: { po_id: 'purchase_orders', supplier_id: 'companies' },
    delivery_lines: { delivery_id: 'deliveries', po_line_id: 'po_lines' },
    grns: { po_id: 'purchase_orders' },
    grn_lines: { grn_id: 'grns', po_line_id: 'po_lines' },
    invoices: { po_id: 'purchase_orders', supplier_id: 'companies' },
    invoice_lines: { invoice_id: 'invoices', po_line_id: 'po_lines' },
    matching_runs: { invoice_id: 'invoices' },
    discrepancy_cases: { invoice_id: 'invoices', po_id: 'purchase_orders' },
    case_events: { case_id: 'discrepancy_cases' },
    payments: { invoice_id: 'invoices' },
    ratings: { po_id: 'purchase_orders' }
  };

  const ROLE_LABEL = {
    buyer_purchaser: 'Nhân viên mua hàng', buyer_approver: 'Quản lý phê duyệt',
    buyer_receiving: 'Nhân viên nhận hàng', supplier_sales: 'Kinh doanh nhà cung cấp', admin: 'Platform Manager'
  };
  const sideOf = r => (r === 'admin' ? 'admin' : r.indexOf('buyer') === 0 ? 'buyer' : 'supplier');
  const SLDB_side = sideOf;

  const DEFAULT_SETTINGS = {
    price_tolerance_pct: 0.5,
    fee_tiers: [
      { upto: 20000000, rate: 3.5 },
      { upto: 100000000, rate: 2.5 },
      { upto: null, rate: 1.5 }
    ],
    premium_fee_month: 1500000
  };

  const PO_ACTIVE = ['approved', 'supplier_accepted', 'in_delivery', 'partially_received', 'received', 'invoiced', 'closed'];
  const INV_OPEN = ['submitted', 'pending_review', 'discrepancy', 'verified'];

  const pad = (n, w) => String(n).padStart(w, '0');
  const round = n => Math.round(n);
  const sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);
  function hash(pw) { // DEMO ONLY (FNV-1a). Production: bcrypt/argon2 on server.
    let h = 0x811c9dc5; const s = 'sl:' + pw;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }
  function memStorage() {
    const m = {};
    return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
  }
  function fmtN(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  /* ------------------------------------------------------------------
   * Pure Three-Way Matching core (shared by engine + landing demo)
   * ------------------------------------------------------------------ */
  function evaluateMatch(x) {
    const checks = [], issues = [];
    const tol = (x.tolPct || 0) / 100;
    const lines = x.lines || [];
    const holds = [];

    // 1. PO reference
    if (!x.poExists) { checks.push({ id: 'po_ref', status: 'hold', label: 'Tham chiếu PO', detail: 'Không tìm thấy PO tham chiếu' }); }
    else if (!x.poApproved) { checks.push({ id: 'po_ref', status: 'hold', label: 'Tham chiếu PO', detail: 'PO chưa ở trạng thái đã phê duyệt' }); }
    else checks.push({ id: 'po_ref', status: 'pass', label: 'Tham chiếu PO', detail: 'Hóa đơn tham chiếu PO hợp lệ, đã phê duyệt' });

    // 2. Document completeness (GRN + invoice lines)
    if (!lines.length) checks.push({ id: 'complete', status: 'hold', label: 'Chứng từ đầy đủ', detail: 'Hóa đơn không có dòng hàng' });
    else if (!x.hasGrn) checks.push({ id: 'complete', status: 'hold', label: 'Chứng từ đầy đủ', detail: 'Chưa có GRN — chưa thể xác nhận hàng thực nhận' });
    else checks.push({ id: 'complete', status: 'pass', label: 'Chứng từ đầy đủ', detail: 'Có đủ PO, GRN và hóa đơn' });

    // 3. Supplier identity
    const supGrnOk = (x.supplierGrn || []).every(s => s === x.supplierPo);
    if (x.poExists && (x.supplierPo !== x.supplierInv || !supGrnOk)) {
      checks.push({ id: 'supplier', status: 'fail', label: 'Nhà cung cấp', detail: 'Nhà cung cấp trên hóa đơn/GRN không khớp PO' });
      issues.push({ code: 'SUPPLIER_MISMATCH', label: 'Sai nhà cung cấp', owner: 'platform', line: null, variance: 0, variance_amount: 0, message: 'Đơn vị phát hành hóa đơn/giao hàng khác nhà cung cấp trên PO đã duyệt.' });
    } else checks.push({ id: 'supplier', status: x.poExists ? 'pass' : 'hold', label: 'Nhà cung cấp', detail: x.poExists ? 'Khớp nhà cung cấp trên PO' : 'Chưa xác định' });

    // 4. Product identity
    const unknown = lines.filter(l => !l.known);
    if (unknown.length) {
      checks.push({ id: 'product', status: 'fail', label: 'Hàng hóa', detail: unknown.length + ' dòng không tương ứng dòng PO' });
      unknown.forEach(l => issues.push({ code: 'PRODUCT_MISMATCH', label: 'Sai mặt hàng', owner: 'supplier', line: l.name, variance: 0, variance_amount: 0, message: 'Dòng "' + l.name + '" không có trong PO.' }));
    } else if (lines.length) checks.push({ id: 'product', status: 'pass', label: 'Hàng hóa', detail: 'Mọi dòng hàng khớp dòng PO' });
    else checks.push({ id: 'product', status: 'hold', label: 'Hàng hóa', detail: 'Chưa có dòng hàng' });

    const known = lines.filter(l => l.known);
    // 5. Quantity
    let qtyFail = 0;
    known.forEach(l => {
      const cum = l.prior + l.invQty;
      if (!(l.invQty > 0)) { qtyFail++; issues.push({ code: 'QTY_INVALID', label: 'Số lượng không hợp lệ', owner: 'supplier', line: l.name, variance: 0, variance_amount: 0, message: 'Số lượng hóa đơn phải > 0.' }); return; }
      if (cum > l.ordered) {
        qtyFail++;
        const v = cum - l.ordered;
        issues.push({ code: 'QTY_OVER_ORDER', label: 'Hóa đơn vượt số lượng đặt', owner: 'supplier', line: l.name, ordered: l.ordered, accepted: l.accepted, invoiced: cum, variance: v, variance_amount: v * l.price, message: 'Lũy kế xuất hóa đơn ' + fmtN(cum) + ' vượt số lượng đặt ' + fmtN(l.ordered) + '.' });
      } else if (x.hasGrn && cum > l.accepted) {
        qtyFail++;
        const v = cum - l.accepted;
        issues.push({ code: 'QTY_OVER_RECEIVED', label: 'Hóa đơn vượt số lượng thực nhận', owner: 'supplier', line: l.name, ordered: l.ordered, accepted: l.accepted, invoiced: cum, variance: v, variance_amount: v * l.price, message: 'Hóa đơn ' + fmtN(cum) + ' > số lượng nhận hợp lệ (GRN) ' + fmtN(l.accepted) + ' — chênh ' + fmtN(v) + '.' });
      }
    });
    if (!known.length) checks.push({ id: 'qty', status: 'hold', label: 'Số lượng PO–GRN–Hóa đơn', detail: 'Chưa có dữ liệu để đối chiếu' });
    else if (qtyFail) checks.push({ id: 'qty', status: 'fail', label: 'Số lượng PO–GRN–Hóa đơn', detail: qtyFail + ' dòng vượt số lượng được phép' });
    else if (!x.hasGrn) checks.push({ id: 'qty', status: 'hold', label: 'Số lượng PO–GRN–Hóa đơn', detail: 'Chờ GRN để đối chiếu số lượng nhận' });
    else checks.push({ id: 'qty', status: 'pass', label: 'Số lượng PO–GRN–Hóa đơn', detail: 'Số lượng hóa đơn ≤ số lượng nhận hợp lệ' });

    // 6. Unit price
    let priceFail = 0;
    known.forEach(l => {
      const diff = l.invPrice - l.price;
      if (Math.abs(diff) > l.price * tol + 0.0001) {
        priceFail++;
        issues.push({ code: 'PRICE_VARIANCE', label: 'Sai đơn giá', owner: 'supplier', line: l.name, expectedPrice: l.price, actualPrice: l.invPrice, variance: diff, variance_amount: diff * l.invQty, message: 'Đơn giá hóa đơn ' + fmtN(l.invPrice) + ' khác đơn giá PO ' + fmtN(l.price) + ' (ngưỡng ±' + (x.tolPct || 0) + '%).' });
      }
    });
    if (!known.length) checks.push({ id: 'price', status: 'hold', label: 'Đơn giá', detail: 'Chưa có dữ liệu' });
    else if (priceFail) checks.push({ id: 'price', status: 'fail', label: 'Đơn giá', detail: priceFail + ' dòng lệch đơn giá vượt ngưỡng' });
    else checks.push({ id: 'price', status: 'pass', label: 'Đơn giá', detail: 'Đơn giá khớp PO (trong ngưỡng ±' + (x.tolPct || 0) + '%)' });

    // 7. Totals
    const invFee = Number(x.invDeliveryFee) || 0;
    const poFee = Number(x.poDeliveryFee) || 0;
    if (x.poExists && invFee > poFee + 0.5) {
      issues.push({ code: 'DELIVERY_FEE_VARIANCE', label: 'Phí giao hàng vượt PO', owner: 'supplier', line: 'Phí vận chuyển', expectedPrice: poFee, actualPrice: invFee, variance: invFee - poFee, variance_amount: invFee - poFee, message: 'Phí giao hàng trên hóa đơn (' + fmtN(invFee) + ' ₫) vượt phí đã duyệt trên PO (' + fmtN(poFee) + ' ₫).' });
    }
    const invoiced = sum(known, l => l.invQty * l.invPrice) + sum(lines.filter(l => !l.known), l => l.invQty * l.invPrice) + invFee;
    const expected = sum(known, l => Math.max(0, Math.min(l.invQty, (x.hasGrn ? l.accepted : 0) - l.prior, l.ordered - l.prior)) * l.price) + (x.hasGrn && known.length ? poFee : 0);
    const totals = {
      poQty: sum(known, l => l.ordered), acceptedQty: sum(known, l => l.accepted), invoicedQty: sum(lines, l => l.invQty),
      expected: expected, invoiced: invoiced, variance: invoiced - expected
    };
    if (!x.hasGrn || !lines.length) checks.push({ id: 'amount', status: 'hold', label: 'Tổng tiền hóa đơn', detail: 'Chưa thể tính số tiền hợp lệ' });
    else if (invoiced - expected > expected * tol + 0.5) {
      checks.push({ id: 'amount', status: 'fail', label: 'Tổng tiền hóa đơn', detail: 'Hóa đơn ' + fmtN(invoiced) + ' > số tiền hợp lệ ' + fmtN(expected) });
      if (!issues.length) issues.push({ code: 'AMOUNT_MISMATCH', label: 'Sai tổng tiền', owner: 'supplier', line: null, variance: invoiced - expected, variance_amount: invoiced - expected, message: 'Tổng tiền hóa đơn vượt số tiền được xác nhận.' });
    } else checks.push({ id: 'amount', status: 'pass', label: 'Tổng tiền hóa đơn', detail: 'Tổng tiền hóa đơn phù hợp số lượng nhận × đơn giá duyệt' });

    holds.push.apply(holds, checks.filter(c => c.status === 'hold'));
    let result = 'verified';
    if (issues.length) result = 'discrepancy';
    else if (holds.length) result = 'pending_review';
    return { result: result, checks: checks, issues: issues, totals: totals };
  }

  /* ------------------------------------------------------------------
   * Database factory
   * ------------------------------------------------------------------ */
  function create(opts) {
    opts = opts || {};
    const key = opts.key || 'supplylink.db.v2';
    const storage = opts.storage === 'memory' ? memStorage() : (opts.storage || (typeof localStorage !== 'undefined' ? localStorage : memStorage()));
    let state = null, fixed = null, depth = 0;
    const listeners = [];
    const db = { TABLES: TABLES, ROLE_LABEL: ROLE_LABEL, sideOf: sideOf, evaluateMatch: evaluateMatch, fmtN: fmtN, hash: hash };

    function blank() {
      const t = {}; TABLES.forEach(x => { t[x] = []; });
      return { tables: t, seq: {}, meta: { v: 1, seeded: false }, settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) };
    }
    function load() {
      try { const raw = storage.getItem(key); state = raw ? JSON.parse(raw) : blank(); } catch (e) { state = blank(); }
      if (!state || !state.tables) state = blank();
      TABLES.forEach(x => { if (!state.tables[x]) state.tables[x] = []; });
    }
    function save() { storage.setItem(key, JSON.stringify(state)); }
    db.reload = function () { load(); };
    db.reset = function () { state = blank(); save(); emit(); };
    db.isSeeded = () => !!state.meta.seeded;
    db.markSeeded = function () { state.meta.seeded = true; save(); emit(); };
    db.onChange = fn => listeners.push(fn);
    function emit() { listeners.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); }

    const now = () => (fixed != null ? new Date(fixed) : new Date()).toISOString();
    db.now = now;
    db.at = function (daysAgo, fn) {
      const prev = fixed; fixed = Date.now() - daysAgo * 864e5;
      try { return fn(); } finally { fixed = prev; }
    };
    const nowMs = () => (fixed != null ? fixed : Date.now());

    function nid(prefix, withYear) {
      state.seq[prefix] = (state.seq[prefix] || 0) + 1;
      const n = state.seq[prefix];
      return withYear ? prefix + '-' + new Date(nowMs()).getUTCFullYear() + '-' + pad(n, prefix === 'RFQ' ? 3 : 4) : prefix + '-' + pad(n, 5);
    }
    db.peekId = function (prefix, withYear) {
      const n = (state.seq[prefix] || 0) + 1;
      return withYear ? prefix + '-' + new Date(nowMs()).getUTCFullYear() + '-' + pad(n, prefix === 'RFQ' ? 3 : 4) : prefix + '-' + pad(n, 5);
    };

    /* ---- table helpers ---- */
    const all = t => state.tables[t];
    const find = (t, id) => state.tables[t].find(r => r.id === id) || null;
    const where = (t, f) => state.tables[t].filter(f);
    function must(t, id, msg) { const r = find(t, id); if (!r) throw new Error(msg || ('Không tìm thấy bản ghi ' + t + ' / ' + id)); return r; }
    function insert(t, row) {
      const fk = FK[t] || {};
      Object.keys(fk).forEach(col => {
        if (row[col] != null && !find(fk[col], row[col])) throw new Error('Ràng buộc khóa ngoại: ' + t + '.' + col + ' = ' + row[col] + ' không tồn tại trong ' + fk[col]);
      });
      if (find(t, row.id)) throw new Error('Trùng khóa chính ' + t + '/' + row.id);
      state.tables[t].push(row); return row;
    }
    function patch(t, id, obj) { const r = must(t, id); Object.assign(r, obj); return r; }
    db.all = all; db.find = find; db.where = where; db.insert = insert;
    db.tx = tx;
    function tx(fn) {
      if (depth > 0) return fn();
      const snap = JSON.stringify(state); depth++;
      try { const r = fn(); depth--; save(); emit(); return r; }
      catch (e) { depth--; state = JSON.parse(snap); throw e; }
    }

    /* ---- audit / notify ---- */
    function audit(u, action, doc_type, doc_id, detail) {
      state.tables.audit_log.push({ id: nid('AUD'), at: now(), user_id: u ? u.id : null, user_name: u ? u.name : 'Hệ thống', role: u ? u.role : 'system', action: action, doc_type: doc_type, doc_id: doc_id, detail: detail || '' });
    }
    function notify(n) {
      state.tables.notifications.push({ id: nid('NTF'), at: now(), user_id: n.user_id || null, company_id: n.company_id || null, roles: n.roles || null, title: n.title, body: n.body || '', link: n.link || '', kind: n.kind || 'info', read_by: [] });
    }
    function revision(u, doc_type, doc_id, version, before, after, reason) {
      state.tables.revisions.push({ id: nid('REV'), at: now(), doc_type: doc_type, doc_id: doc_id, version: version, before: before, after: after, user_id: u.id, user_name: u.name, role: u.role, reason: reason });
    }

    /* ---- actors / permissions ---- */
    function actorOf(a) {
      const u = typeof a === 'string' ? find('users', a) : (a && a.id ? find('users', a.id) : null);
      if (!u) throw new Error('Phiên đăng nhập không hợp lệ');
      if (u.status !== 'active') throw new Error('Tài khoản đã bị vô hiệu hóa');
      return u;
    }
    function need(a, roles) {
      const u = actorOf(a);
      if (roles && roles.indexOf(u.role) < 0) throw new Error('Vai trò "' + ROLE_LABEL[u.role] + '" không có quyền thực hiện thao tác này');
      return u;
    }
    function needVerified(u) {
      if (u.role === 'admin') return;
      const c = must('companies', u.company_id);
      if (c.status !== 'verified') throw new Error('Doanh nghiệp chưa được xác minh — chưa thể thực hiện giao dịch');
    }
    function sameCompany(u, companyId, what) {
      if (u.role === 'admin') return;
      if (u.company_id !== companyId) throw new Error('Bạn không có quyền truy cập ' + (what || 'chứng từ') + ' của doanh nghiệp khác');
    }

    /* ==================================================================
     * SERVICES
     * ================================================================== */
    const svc = db.svc = {};

    // ---------- Auth & registration ----------
    svc.login = function (email, pw) {
      const u = where('users', x => x.email.toLowerCase() === String(email || '').trim().toLowerCase())[0];
      if (!u || u.password_hash !== hash(pw || '')) throw new Error('Email hoặc mật khẩu không đúng');
      if (u.status !== 'active') throw new Error('Tài khoản đã bị vô hiệu hóa');
      const c = find('companies', u.company_id);
      if (c && (c.status === 'rejected' || c.status === 'suspended')) throw new Error('Doanh nghiệp đang ở trạng thái "' + c.status + '" — liên hệ Platform Manager');
      tx(() => audit(u, 'LOGIN', 'user', u.id, ''));
      return u.id;
    };
    svc.registerBusiness = function (d) {
      return tx(() => {
        ['type', 'company_name', 'tax_code', 'contact_name', 'email', 'password'].forEach(k => { if (!String(d[k] || '').trim()) throw new Error('Thiếu thông tin bắt buộc: ' + k); });
        if (d.type !== 'buyer' && d.type !== 'supplier') throw new Error('Loại hình doanh nghiệp không hợp lệ');
        if (d.password.length < 6) throw new Error('Mật khẩu tối thiểu 6 ký tự');
        if (!/^\d{10}(-\d{3})?$/.test(d.tax_code.trim())) throw new Error('Mã số thuế phải gồm 10 chữ số (hoặc 13 số cho chi nhánh)');
        if (where('users', u => u.email.toLowerCase() === d.email.trim().toLowerCase()).length) throw new Error('Email đã được sử dụng');
        if (where('companies', c => c.tax_code === d.tax_code.trim()).length) throw new Error('Mã số thuế đã được đăng ký');
        const cid = nid('C');
        insert('companies', {
          id: cid, type: d.type, name: d.company_name.trim(), tax_code: d.tax_code.trim(), address: d.address || '', city: d.city || 'TP. Hồ Chí Minh',
          contact_name: d.contact_name.trim(), email: d.email.trim(), phone: d.phone || '', status: 'pending', verified_at: null, premium: false,
          categories: d.categories || [], created_at: now(), industry: d.industry || ''
        });
        const uid = nid('U');
        insert('users', { id: uid, company_id: cid, name: d.contact_name.trim(), email: d.email.trim(), password_hash: hash(d.password), role: d.type === 'buyer' ? 'buyer_approver' : 'supplier_sales', status: 'active', created_at: now() });
        audit(find('users', uid), 'REGISTER', 'company', cid, 'Đăng ký ' + d.type);
        notify({ company_id: 'C-PLATFORM', roles: ['admin'], title: 'Hồ sơ doanh nghiệp mới chờ xác minh', body: d.company_name + ' (' + d.type + ')', link: '#/verification', kind: 'task' });
        return uid;
      });
    };
    svc.verifyCompany = function (actor, companyId, decision, note) {
      return tx(() => {
        const u = need(actor, ['admin']);
        const c = must('companies', companyId);
        if (['verified', 'rejected', 'suspended'].indexOf(decision) < 0) throw new Error('Quyết định không hợp lệ');
        if (decision === 'rejected' && !String(note || '').trim()) throw new Error('Cần nhập lý do từ chối');
        patch('companies', companyId, { status: decision, verified_at: decision === 'verified' ? now() : c.verified_at, review_note: note || '' });
        audit(u, 'COMPANY_' + decision.toUpperCase(), 'company', companyId, note || '');
        notify({ company_id: companyId, title: decision === 'verified' ? 'Doanh nghiệp đã được xác minh' : 'Cập nhật trạng thái doanh nghiệp: ' + decision, body: note || '', link: '#/dashboard', kind: decision === 'verified' ? 'success' : 'warn' });
      });
    };
    svc.setPremium = function (actor, companyId, on) {
      return tx(() => { const u = need(actor, ['admin']); patch('companies', companyId, { premium: !!on }); audit(u, 'PREMIUM_' + (on ? 'ON' : 'OFF'), 'company', companyId, ''); });
    };
    svc.addTeamMember = function (actor, d) {
      return tx(() => {
        const u = need(actor, ['buyer_approver', 'supplier_sales']);
        const allowed = u.role === 'buyer_approver' ? ['buyer_purchaser', 'buyer_approver', 'buyer_receiving'] : ['supplier_sales'];
        if (allowed.indexOf(d.role) < 0) throw new Error('Vai trò không hợp lệ');
        if (!d.name || !d.email || !d.password || d.password.length < 6) throw new Error('Cần nhập đủ họ tên, email, mật khẩu (≥ 6 ký tự)');
        if (where('users', x => x.email.toLowerCase() === d.email.trim().toLowerCase()).length) throw new Error('Email đã được sử dụng');
        const id = nid('U');
        insert('users', { id: id, company_id: u.company_id, name: d.name.trim(), email: d.email.trim(), password_hash: hash(d.password), role: d.role, status: 'active', created_at: now() });
        audit(u, 'USER_CREATE', 'user', id, d.role); return id;
      });
    };
    svc.setUserStatus = function (actor, userId, status) {
      return tx(() => {
        const u = need(actor); const t = must('users', userId);
        if (u.role !== 'admin') { if (['buyer_approver', 'supplier_sales'].indexOf(u.role) < 0 || t.company_id !== u.company_id) throw new Error('Không có quyền'); }
        if (t.id === u.id) throw new Error('Không thể tự vô hiệu hóa tài khoản của mình');
        patch('users', userId, { status: status }); audit(u, 'USER_' + status.toUpperCase(), 'user', userId, '');
      });
    };
    svc.updateSettings = function (actor, d) {
      return tx(() => {
        const u = need(actor, ['admin']);
        if (d.price_tolerance_pct != null) { const v = Number(d.price_tolerance_pct); if (!(v >= 0 && v <= 10)) throw new Error('Ngưỡng sai lệch đơn giá phải từ 0–10%'); state.settings.price_tolerance_pct = v; }
        if (d.fee_tiers) state.settings.fee_tiers = d.fee_tiers;
        if (d.premium_fee_month != null) state.settings.premium_fee_month = Number(d.premium_fee_month);
        audit(u, 'SETTINGS_UPDATE', 'settings', 'global', JSON.stringify(d));
      });
    };
    db.settings = () => state.settings;
    svc.updateProfile = function (actor, d) {
      return tx(() => {
        const u = need(actor); const c = must('companies', u.company_id);
        patch('companies', c.id, { address: d.address != null ? d.address : c.address, phone: d.phone != null ? d.phone : c.phone, contact_name: d.contact_name || c.contact_name, categories: d.categories || c.categories, description: d.description != null ? d.description : c.description });
        audit(u, 'PROFILE_UPDATE', 'company', c.id, '');
      });
    };

    // ---------- Catalogue ----------
    svc.saveProduct = function (actor, d) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']); needVerified(u);
        if (!d.name || !d.sku || !d.category_id || !d.unit) throw new Error('Cần nhập SKU, tên, nhóm hàng, đơn vị');
        if (!(Number(d.unit_price) > 0)) throw new Error('Đơn giá tham khảo phải > 0');
        must('categories', d.category_id);
        if (d.id) {
          const p = must('products', d.id); sameCompany(u, p.supplier_id, 'sản phẩm');
          patch('products', d.id, { sku: d.sku, name: d.name, spec: d.spec || '', unit: d.unit, unit_price: Number(d.unit_price), moq: Number(d.moq) || 1, lead_days: Number(d.lead_days) || 3, category_id: d.category_id, active: d.active !== false });
          audit(u, 'PRODUCT_UPDATE', 'product', d.id, d.name); return d.id;
        }
        const id = nid('P');
        insert('products', { id: id, supplier_id: u.company_id, category_id: d.category_id, sku: d.sku, name: d.name, spec: d.spec || '', unit: d.unit, unit_price: Number(d.unit_price), moq: Number(d.moq) || 1, lead_days: Number(d.lead_days) || 3, active: true });
        audit(u, 'PRODUCT_CREATE', 'product', id, d.name); return id;
      });
    };

    // ---------- RFQ ----------
    svc.createRFQ = function (actor, d, publish) {
      return tx(() => {
        const u = need(actor, ['buyer_purchaser', 'buyer_approver']); needVerified(u);
        publish = publish !== false;
        if (!String(d.title || '').trim()) throw new Error('Cần nhập tiêu đề RFQ');
        must('categories', d.category_id, 'Cần chọn nhóm hàng');
        if (!d.lines || !d.lines.length) throw new Error('RFQ cần ít nhất một dòng hàng');
        d.lines.forEach((l, i) => {
          if (!String(l.product_name || '').trim()) throw new Error('Dòng ' + (i + 1) + ': thiếu tên sản phẩm');
          if (!(Number(l.qty) > 0)) throw new Error('Dòng ' + (i + 1) + ': số lượng phải > 0');
          if (!String(l.unit || '').trim()) throw new Error('Dòng ' + (i + 1) + ': thiếu đơn vị tính');
        });
        if (!d.deadline) throw new Error('Cần nhập hạn nộp báo giá');
        if (new Date(d.deadline + 'T23:59:59').getTime() < nowMs()) throw new Error('Hạn nộp báo giá phải ở tương lai');
        const id = nid('RFQ', true);
        insert('rfqs', { id: id, buyer_id: u.company_id, created_by: u.id, title: d.title.trim(), category_id: d.category_id, status: publish ? 'open' : 'draft', deadline: d.deadline, delivery_date: d.delivery_date || '', delivery_address: d.delivery_address || '', notes: d.notes || '', attachments: d.attachments || [], demo: !!d.demo, created_at: now(), awarded_quotation_id: null });
        d.lines.forEach((l, i) => insert('rfq_lines', { id: nid('RFL'), rfq_id: id, line_no: i + 1, product_name: l.product_name.trim(), spec: l.spec || '', qty: Number(l.qty), unit: l.unit.trim(), product_id: l.product_id || null }));
        let ids = (d.invite_ids || []).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i);
        if (!ids.length) ids = where('companies', c => c.type === 'supplier' && c.status === 'verified' && (c.categories || []).indexOf(d.category_id) >= 0).map(c => c.id);
        ids.forEach(sid => {
          const s = must('companies', sid);
          if (s.type !== 'supplier' || s.status !== 'verified') throw new Error('Chỉ có thể mời nhà cung cấp đã xác minh');
          insert('rfq_invites', { id: nid('INV8'), rfq_id: id, supplier_id: sid, status: 'invited', at: now() });
        });
        if (!ids.length) throw new Error('Chưa có nhà cung cấp phù hợp để mời — hãy chọn nhà cung cấp thủ công');
        audit(u, publish ? 'RFQ_PUBLISH' : 'RFQ_DRAFT', 'rfq', id, d.title);
        if (publish) ids.forEach(sid => notify({ company_id: sid, roles: ['supplier_sales'], title: 'RFQ mới: ' + d.title, body: 'Hạn báo giá ' + d.deadline, link: '#/rfq/' + id, kind: 'task' }));
        return id;
      });
    };
    svc.publishRFQ = function (actor, id) {
      return tx(() => {
        const u = need(actor, ['buyer_purchaser', 'buyer_approver']); const r = must('rfqs', id); sameCompany(u, r.buyer_id, 'RFQ');
        if (r.status !== 'draft') throw new Error('Chỉ RFQ nháp mới có thể phát hành');
        if (new Date(r.deadline + 'T23:59:59').getTime() < nowMs()) throw new Error('Hạn báo giá đã qua — hãy tạo RFQ mới');
        patch('rfqs', id, { status: 'open' }); audit(u, 'RFQ_PUBLISH', 'rfq', id, '');
        where('rfq_invites', i => i.rfq_id === id).forEach(i => notify({ company_id: i.supplier_id, roles: ['supplier_sales'], title: 'RFQ mới: ' + r.title, body: 'Hạn báo giá ' + r.deadline, link: '#/rfq/' + id, kind: 'task' }));
      });
    };
    svc.closeRFQ = function (actor, id) {
      return tx(() => {
        const u = need(actor, ['buyer_purchaser', 'buyer_approver']); const r = must('rfqs', id); sameCompany(u, r.buyer_id, 'RFQ');
        if (r.status !== 'open') throw new Error('Chỉ RFQ đang mở mới có thể đóng nhận báo giá');
        patch('rfqs', id, { status: 'closed' }); audit(u, 'RFQ_CLOSE', 'rfq', id, '');
      });
    };
    svc.cancelRFQ = function (actor, id, reason) {
      return tx(() => {
        const u = need(actor, ['buyer_purchaser', 'buyer_approver']); const r = must('rfqs', id); sameCompany(u, r.buyer_id, 'RFQ');
        if (['draft', 'open', 'closed'].indexOf(r.status) < 0) throw new Error('RFQ đã trao thầu/hủy — không thể hủy');
        patch('rfqs', id, { status: 'cancelled' }); audit(u, 'RFQ_CANCEL', 'rfq', id, reason || '');
        where('rfq_invites', i => i.rfq_id === id).forEach(i => notify({ company_id: i.supplier_id, roles: ['supplier_sales'], title: 'RFQ đã bị hủy: ' + r.title, link: '#/rfq/' + id, kind: 'warn' }));
      });
    };
    svc.declineRFQ = function (actor, rfqId, reason) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']);
        const inv = where('rfq_invites', i => i.rfq_id === rfqId && i.supplier_id === u.company_id)[0];
        if (!inv) throw new Error('Bạn không được mời tham gia RFQ này');
        patch('rfq_invites', inv.id, { status: 'declined', decline_reason: reason || '' }); audit(u, 'RFQ_DECLINE', 'rfq', rfqId, reason || '');
      });
    };

    // ---------- Quotation ----------
    svc.submitQuotation = function (actor, rfqId, d) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']); needVerified(u);
        const r = must('rfqs', rfqId);
        const inv = where('rfq_invites', i => i.rfq_id === rfqId && i.supplier_id === u.company_id)[0];
        if (!inv) throw new Error('Bạn không được mời tham gia RFQ này');
        if (r.status !== 'open') throw new Error('RFQ không còn nhận báo giá');
        if (new Date(r.deadline + 'T23:59:59').getTime() < nowMs()) throw new Error('Đã quá hạn nộp báo giá');
        const rl = where('rfq_lines', l => l.rfq_id === rfqId);
        if (!d.lines || d.lines.length !== rl.length) throw new Error('Cần báo giá đầy đủ ' + rl.length + ' dòng hàng');
        const lines = rl.map(l => {
          const x = d.lines.find(y => y.rfq_line_id === l.id);
          if (!x) throw new Error('Thiếu báo giá cho dòng ' + l.line_no);
          const price = Number(x.unit_price), qty = Number(x.qty != null ? x.qty : l.qty);
          if (!(price > 0)) throw new Error('Dòng ' + l.line_no + ': đơn giá phải > 0');
          if (!(qty > 0) || qty > l.qty) throw new Error('Dòng ' + l.line_no + ': số lượng chào phải trong khoảng 1–' + l.qty);
          return { rfq_line_id: l.id, unit_price: price, qty: qty };
        });
        if (!(Number(d.lead_days) >= 0)) throw new Error('Cần nhập thời gian giao hàng (ngày)');
        const fee = d.fee_included ? 0 : Number(d.delivery_fee) || 0;
        if (fee < 0) throw new Error('Phí vận chuyển không hợp lệ');
        const moq = Number(d.moq) || 0;
        if (moq < 0) throw new Error('MOQ không hợp lệ');
        const specStatus = d.spec_status || 'full';
        if (['full', 'partial', 'none'].indexOf(specStatus) < 0) throw new Error('Cần xác nhận mức độ đáp ứng thông số kỹ thuật');
        if (specStatus !== 'full' && !String(d.spec_note || '').trim()) throw new Error('Cần ghi rõ nội dung chưa đáp ứng thông số kỹ thuật');
        const extra = { moq: moq, delivery_fee: fee, fee_included: !!d.fee_included, spec_status: specStatus, spec_note: d.spec_note || '', attachments: d.attachments || [], demo: !!d.demo };
        const goods = sum(lines, l => l.unit_price * l.qty);
        const total = goods + fee;
        let q = where('quotations', x => x.rfq_id === rfqId && x.supplier_id === u.company_id && x.status !== 'withdrawn')[0];
        if (q) {
          if (q.status === 'selected') throw new Error('Báo giá đã được chọn — không thể sửa');
          const before = { version: q.version, total: q.total, delivery_fee: q.delivery_fee || 0, lead_days: q.lead_days, payment_terms: q.payment_terms, lines: where('quotation_lines', l => l.quotation_id === q.id).map(l => ({ rfq_line_id: l.rfq_line_id, unit_price: l.unit_price, qty: l.qty })) };
          state.tables.quotation_lines = state.tables.quotation_lines.filter(l => l.quotation_id !== q.id);
          patch('quotations', q.id, Object.assign({ version: q.version + 1, status: 'revised', lead_days: Number(d.lead_days), payment_terms: d.payment_terms || '', delivery_terms: d.delivery_terms || '', validity_date: d.validity_date || '', notes: d.notes || '', total: total, updated_at: now() }, extra));
          lines.forEach(l => insert('quotation_lines', { id: nid('QTL'), quotation_id: q.id, rfq_line_id: l.rfq_line_id, unit_price: l.unit_price, qty: l.qty }));
          revision(u, 'quotation', q.id, q.version, before, { total: total, lead_days: Number(d.lead_days), lines: lines }, d.reason || 'Điều chỉnh báo giá');
          audit(u, 'QUOTATION_REVISE', 'quotation', q.id, 'v' + q.version);
        } else {
          const id = nid('QUO', true);
          q = insert('quotations', Object.assign({ id: id, rfq_id: rfqId, supplier_id: u.company_id, version: 1, status: 'submitted', lead_days: Number(d.lead_days), payment_terms: d.payment_terms || '', delivery_terms: d.delivery_terms || '', validity_date: d.validity_date || '', notes: d.notes || '', total: total, created_at: now(), updated_at: now() }, extra));
          lines.forEach(l => insert('quotation_lines', { id: nid('QTL'), quotation_id: id, rfq_line_id: l.rfq_line_id, unit_price: l.unit_price, qty: l.qty }));
          audit(u, 'QUOTATION_SUBMIT', 'quotation', id, fmtN(total) + ' VND');
        }
        patch('rfq_invites', inv.id, { status: 'quoted' });
        notify({ company_id: r.buyer_id, roles: ['buyer_purchaser', 'buyer_approver'], title: 'Báo giá mới cho ' + r.id, body: must('companies', u.company_id).name + ' · ' + fmtN(total) + ' VND', link: '#/rfq/' + rfqId, kind: 'info' });
        return q.id;
      });
    };
    svc.withdrawQuotation = function (actor, qid) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']); const q = must('quotations', qid); sameCompany(u, q.supplier_id, 'báo giá');
        if (['submitted', 'revised'].indexOf(q.status) < 0) throw new Error('Không thể rút báo giá ở trạng thái này');
        patch('quotations', qid, { status: 'withdrawn' });
        const inv = where('rfq_invites', i => i.rfq_id === q.rfq_id && i.supplier_id === q.supplier_id)[0]; if (inv) patch('rfq_invites', inv.id, { status: 'viewed' });
        audit(u, 'QUOTATION_WITHDRAW', 'quotation', qid, '');
      });
    };

    // ---------- Supplier performance & comparison ----------
    db.supplierStats = function (sid) {
      const invites = where('rfq_invites', i => i.supplier_id === sid);
      const responded = invites.filter(i => i.status === 'quoted' || i.status === 'declined').length;
      const quotes = where('quotations', q => q.supplier_id === sid && q.status !== 'withdrawn');
      const won = quotes.filter(q => q.status === 'selected').length;
      const pos = where('purchase_orders', p => p.supplier_id === sid && PO_ACTIVE.indexOf(p.status) >= 0);
      const invs = where('invoices', i => i.supplier_id === sid && i.status !== 'rejected');
      const bad = invs.filter(i => where('discrepancy_cases', c => c.invoice_id === i.id).length > 0).length;
      const dl = where('deliveries', d => d.supplier_id === sid && d.shipped_at);
      const onTime = dl.filter(d => { const p = find('purchase_orders', d.po_id); return !p.delivery_date || d.shipped_at.slice(0, 10) <= p.delivery_date; }).length;
      const rts = where('ratings', r => r.supplier_id === sid);
      const rating = rts.length ? sum(rts, r => r.score) / rts.length : null;
      const responseRate = invites.length ? responded / invites.length : null;
      const accuracy = invs.length ? 1 - bad / invs.length : null;
      const ot = dl.length ? onTime / dl.length : null;
      const parts = [], w = [];
      if (rating != null) { parts.push(rating / 5 * 0.3); w.push(0.3); }
      if (responseRate != null) { parts.push(responseRate * 0.2); w.push(0.2); }
      if (accuracy != null) { parts.push(accuracy * 0.25); w.push(0.25); }
      if (ot != null) { parts.push(ot * 0.25); w.push(0.25); }
      const hasHistory = pos.length > 0 || dl.length > 0 || invs.length > 0 || rts.length > 0;
      const score = hasHistory && w.length ? Math.round(sum(parts) / sum(w) * 100) : null; // never invent a score for a supplier with no transaction history
      return { invites: invites.length, responded: responded, responseRate: responseRate, quotes: quotes.length, won: won, winRate: quotes.length ? won / quotes.length : null, orders: pos.length, gmv: sum(pos, p => p.total), invoices: invs.length, discrepancyInvoices: bad, accuracy: accuracy, deliveries: dl.length, onTime: ot, rating: rating, ratingCount: rts.length, score: score };
    };
    db.compare = function (rfqId, weights) {
      weights = weights || { price: 50, lead: 25, perf: 25 };
      const wsum = (weights.price + weights.lead + weights.perf) || 1;
      const rl = where('rfq_lines', l => l.rfq_id === rfqId);
      const qs = where('quotations', q => q.rfq_id === rfqId && ['submitted', 'revised', 'selected'].indexOf(q.status) >= 0);
      const rows = qs.map(q => {
        const ql = where('quotation_lines', l => l.quotation_id === q.id);
        const cover = sum(ql, l => l.qty) / (sum(rl, l => l.qty) || 1);
        const st = db.supplierStats(q.supplier_id);
        return { quotation: q, supplier: find('companies', q.supplier_id), lines: ql, total: q.total, lead: q.lead_days, perf: st.score, stats: st, coverage: cover };
      });
      const minTotal = Math.min.apply(null, rows.map(r => r.total / (r.coverage || 1)).concat([Infinity]));
      const minLead = Math.min.apply(null, rows.map(r => Math.max(r.lead, 1)).concat([Infinity]));
      rows.forEach(r => {
        const ps = minTotal / (r.total / (r.coverage || 1));
        const ls = minLead / Math.max(r.lead, 1);
        // Supplier without verified platform history is NOT given an invented performance score:
        // the performance weight is excluded and the remaining weights are renormalised.
        const hasPerf = r.perf != null;
        const wp = hasPerf ? weights.perf : 0;
        const den = (weights.price + weights.lead + wp) || 1;
        r.score = Math.round((ps * weights.price + ls * weights.lead + (hasPerf ? r.perf / 100 * wp : 0)) / den * 100);
        r.scoreBasis = hasPerf ? 'giá + giao hàng + hiệu suất' : 'giá + giao hàng (chưa có lịch sử hiệu suất)';
      });
      // Rows keep submission order — the platform never auto-selects (or auto-ranks) the cheapest supplier.
      rows.sort((a, b) => (a.quotation.created_at < b.quotation.created_at ? -1 : 1));
      if (rows.length) {
        const lo = rows.reduce((a, b) => (b.total / b.coverage < a.total / a.coverage ? b : a));
        const fast = rows.reduce((a, b) => (b.lead < a.lead ? b : a));
        lo.flagLowest = true; fast.flagFastest = true;
      }
      return { rfqLines: rl, rows: rows, pending: db.rfqResponses(rfqId).pendingList };
    };
    db.rfqResponses = function (rfqId) {
      const inv = where('rfq_invites', i => i.rfq_id === rfqId);
      const quoted = inv.filter(i => i.status === 'quoted');
      const declined = inv.filter(i => i.status === 'declined');
      const pendingList = inv.filter(i => ['invited', 'viewed'].indexOf(i.status) >= 0);
      return { invited: inv.length, quoted: quoted.length, declined: declined.length, pending: pendingList.length, viewed: inv.filter(i => i.status === 'viewed').length, pendingList: pendingList, complete: inv.length > 0 && pendingList.length === 0 };
    };
    // Access-controlled read of quotations: buyer -> own RFQ only; supplier -> own quotation only; admin -> monitor.
    svc.listQuotations = function (actor, rfqId) {
      const u = actorOf(actor); const r = must('rfqs', rfqId);
      const all = where('quotations', q => q.rfq_id === rfqId && q.status !== 'withdrawn');
      if (u.role === 'admin') return all;
      if (SLDB_side(u.role) === 'buyer') { sameCompany(u, r.buyer_id, 'RFQ'); return all; }
      if (u.role === 'supplier_sales') return all.filter(q => q.supplier_id === u.company_id);
      throw new Error('Không có quyền');
    };
    svc.viewRFQ = function (actor, rfqId) {
      const u = actorOf(actor); if (u.role !== 'supplier_sales') return;
      const inv = where('rfq_invites', i => i.rfq_id === rfqId && i.supplier_id === u.company_id)[0];
      if (inv && inv.status === 'invited') { patch('rfq_invites', inv.id, { status: 'viewed' }); save(); }
    };
    // Supplier Discovery — verified suppliers only. Platform-verified metrics are kept apart from supplier-declared data.
    db.discover = function (f) {
      f = f || {}; const kw = String(f.q || '').trim().toLowerCase();
      return where('companies', c => c.type === 'supplier' && c.status === 'verified').filter(c => {
        if (f.category && f.category !== 'all' && (c.categories || []).indexOf(f.category) < 0) return false;
        if (!kw) return true;
        const prods = where('products', p => p.supplier_id === c.id && p.active).map(p => p.name + ' ' + p.sku + ' ' + p.spec).join(' ');
        return (c.name + ' ' + c.city + ' ' + (c.description || '') + ' ' + prods).toLowerCase().indexOf(kw) >= 0;
      }).map(c => {
        const prods = where('products', p => p.supplier_id === c.id && p.active);
        const st = db.supplierStats(c.id);
        return { company: c, products: prods, stats: st, hasHistory: st.orders > 0 || st.ratingCount > 0 || st.deliveries > 0 || st.invoices > 0,
          moqRange: prods.length ? [Math.min.apply(null, prods.map(p => p.moq)), Math.max.apply(null, prods.map(p => p.moq))] : null,
          leadRange: prods.length ? [Math.min.apply(null, prods.map(p => p.lead_days)), Math.max.apply(null, prods.map(p => p.lead_days))] : null };
      });
    };

    // ---------- Purchase Order ----------
    svc.createPO = function (actor, rfqId, quotationId, note) {
      return tx(() => {
        const u = need(actor, ['buyer_purchaser', 'buyer_approver']); needVerified(u);
        const r = must('rfqs', rfqId); sameCompany(u, r.buyer_id, 'RFQ');
        const q = must('quotations', quotationId);
        if (q.rfq_id !== rfqId) throw new Error('Báo giá không thuộc RFQ này');
        if (['open', 'closed'].indexOf(r.status) < 0) throw new Error('RFQ không ở trạng thái có thể trao thầu');
        if (['submitted', 'revised'].indexOf(q.status) < 0) throw new Error('Báo giá không còn hiệu lực');
        const id = nid('PO', true);
        const ql = where('quotation_lines', l => l.quotation_id === q.id);
        const goods = sum(ql, l => l.qty * l.unit_price);
        const fee = Number(q.delivery_fee) || 0;
        const total = goods + fee;
        insert('purchase_orders', { id: id, rfq_id: rfqId, quotation_id: q.id, buyer_id: r.buyer_id, supplier_id: q.supplier_id, version: 1, status: 'pending_approval', total: total, goods_total: goods, delivery_fee: fee, moq: q.moq || 0, spec_status: q.spec_status || 'full', delivery_terms: q.delivery_terms || '', created_by: u.id, created_at: now(), approved_by: null, approved_at: null, delivery_date: r.delivery_date, delivery_address: r.delivery_address, payment_terms: q.payment_terms, lead_days: q.lead_days, note: note || '', supplier_ack_at: null });
        ql.forEach((l, i) => {
          const rl = must('rfq_lines', l.rfq_line_id); const prod = rl.product_id ? find('products', rl.product_id) : null;
          insert('po_lines', { id: nid('POL'), po_id: id, line_no: i + 1, product_name: rl.product_name, product_code: prod ? prod.sku : 'ITEM-' + pad(rl.line_no, 3), spec: rl.spec, qty: l.qty, unit: rl.unit, unit_price: l.unit_price, rfq_line_id: rl.id });
        });
        insert('po_approvals', { id: nid('POA'), po_id: id, action: 'submitted', user_id: u.id, user_name: u.name, note: note || '', at: now() });
        patch('quotations', q.id, { status: 'selected' });
        where('quotations', x => x.rfq_id === rfqId && x.id !== q.id && ['submitted', 'revised'].indexOf(x.status) >= 0).forEach(x => {
          patch('quotations', x.id, { status: 'rejected' });
          notify({ company_id: x.supplier_id, roles: ['supplier_sales'], title: 'Báo giá không được chọn: ' + rfqId, body: 'Cảm ơn bạn đã tham gia', link: '#/rfq/' + rfqId, kind: 'info' });
        });
        patch('rfqs', rfqId, { status: 'awarded', awarded_quotation_id: q.id });
        audit(u, 'PO_CREATE', 'po', id, fmtN(total) + ' VND · ' + q.supplier_id);
        notify({ company_id: r.buyer_id, roles: ['buyer_approver'], title: 'PO ' + id + ' chờ phê duyệt', body: fmtN(total) + ' VND', link: '#/po/' + id, kind: 'task' });
        return id;
      });
    };
    svc.approvePO = function (actor, poId, note) {
      return tx(() => {
        const u = need(actor, ['buyer_approver']); const p = must('purchase_orders', poId); sameCompany(u, p.buyer_id, 'PO');
        if (p.status !== 'pending_approval') throw new Error('PO không ở trạng thái chờ phê duyệt');
        if (p.created_by === u.id) throw new Error('Phân tách nhiệm vụ: người tạo PO không được tự phê duyệt PO của mình');
        patch('purchase_orders', poId, { status: 'approved', approved_by: u.id, approved_at: now() });
        insert('po_approvals', { id: nid('POA'), po_id: poId, action: 'approved', user_id: u.id, user_name: u.name, note: note || '', at: now() });
        audit(u, 'PO_APPROVE', 'po', poId, note || '');
        notify({ company_id: p.supplier_id, roles: ['supplier_sales'], title: 'Đơn mua hàng mới ' + poId, body: 'Vui lòng xác nhận đơn · ' + fmtN(p.total) + ' VND', link: '#/po/' + poId, kind: 'task' });
        notify({ user_id: p.created_by, title: 'PO ' + poId + ' đã được phê duyệt', link: '#/po/' + poId, kind: 'success' });
      });
    };
    svc.rejectPO = function (actor, poId, note) {
      return tx(() => {
        const u = need(actor, ['buyer_approver']); const p = must('purchase_orders', poId); sameCompany(u, p.buyer_id, 'PO');
        if (p.status !== 'pending_approval') throw new Error('PO không ở trạng thái chờ phê duyệt');
        if (!String(note || '').trim()) throw new Error('Cần nhập lý do từ chối PO');
        patch('purchase_orders', poId, { status: 'rejected' });
        insert('po_approvals', { id: nid('POA'), po_id: poId, action: 'rejected', user_id: u.id, user_name: u.name, note: note, at: now() });
        patch('rfqs', p.rfq_id, { status: 'open', awarded_quotation_id: null });
        where('quotations', x => x.rfq_id === p.rfq_id && ['selected', 'rejected'].indexOf(x.status) >= 0).forEach(x => patch('quotations', x.id, { status: 'submitted' }));
        audit(u, 'PO_REJECT', 'po', poId, note);
        notify({ user_id: p.created_by, title: 'PO ' + poId + ' bị từ chối', body: note, link: '#/po/' + poId, kind: 'warn' });
      });
    };
    svc.amendPO = function (actor, poId, d) {
      return tx(() => {
        const u = need(actor, ['buyer_approver']); const p = must('purchase_orders', poId); sameCompany(u, p.buyer_id, 'PO');
        if (PO_ACTIVE.indexOf(p.status) < 0 || p.status === 'closed') throw new Error('PO ở trạng thái này không thể điều chỉnh');
        if (!String(d.reason || '').trim()) throw new Error('Bắt buộc nhập lý do điều chỉnh PO');
        lockCheck(p.id);
        const lines = where('po_lines', l => l.po_id === poId);
        const before = { version: p.version, total: p.total, lines: lines.map(l => ({ id: l.id, qty: l.qty, unit_price: l.unit_price })) };
        (d.lines || []).forEach(x => {
          const l = lines.find(y => y.id === x.id); if (!l) throw new Error('Dòng PO không hợp lệ');
          const qty = Number(x.qty), price = Number(x.unit_price);
          if (!(qty > 0) || !(price > 0)) throw new Error('Số lượng và đơn giá phải > 0');
          l.qty = qty; l.unit_price = price;
        });
        const total = sum(lines, l => l.qty * l.unit_price);
        const ver = p.version + 1;
        patch('purchase_orders', poId, { total: total, version: ver });
        revision(u, 'po', poId, ver, before, { total: total, lines: lines.map(l => ({ id: l.id, qty: l.qty, unit_price: l.unit_price })) }, d.reason);
        insert('po_approvals', { id: nid('POA'), po_id: poId, action: 'amended', user_id: u.id, user_name: u.name, note: d.reason, at: now() });
        audit(u, 'PO_AMEND', 'po', poId, 'v' + ver + ' · ' + d.reason);
        notify({ company_id: p.supplier_id, roles: ['supplier_sales'], title: 'PO ' + poId + ' đã được điều chỉnh (v' + ver + ')', body: d.reason, link: '#/po/' + poId, kind: 'warn' });
        rematchPO(poId, 'po_amended', u);
        refreshPO(poId);
      });
    };
    svc.ackPO = function (actor, poId, accept, note) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']); needVerified(u);
        const p = must('purchase_orders', poId); sameCompany(u, p.supplier_id, 'PO');
        if (p.status !== 'approved') throw new Error('PO không ở trạng thái chờ nhà cung cấp xác nhận');
        if (!accept && !String(note || '').trim()) throw new Error('Cần nhập lý do từ chối đơn');
        patch('purchase_orders', poId, accept ? { status: 'supplier_accepted', supplier_ack_at: now() } : { status: 'supplier_rejected' });
        if (!accept) {
          patch('rfqs', p.rfq_id, { status: 'open', awarded_quotation_id: null });
          where('quotations', x => x.rfq_id === p.rfq_id && ['selected', 'rejected'].indexOf(x.status) >= 0 && x.id !== p.quotation_id).forEach(x => patch('quotations', x.id, { status: 'submitted' }));
          patch('quotations', p.quotation_id, { status: 'rejected' });
        }
        audit(u, accept ? 'PO_ACCEPT' : 'PO_DECLINE', 'po', poId, note || '');
        notify({ company_id: p.buyer_id, roles: ['buyer_purchaser', 'buyer_approver'], title: 'PO ' + poId + (accept ? ' đã được NCC xác nhận' : ' bị NCC từ chối'), body: note || '', link: '#/po/' + poId, kind: accept ? 'success' : 'warn' });
      });
    };
    svc.closePO = function (actor, poId, note) {
      return tx(() => {
        const u = need(actor, ['buyer_approver']); const p = must('purchase_orders', poId); sameCompany(u, p.buyer_id, 'PO');
        const prog = db.poProgress(poId);
        if (prog.openInvoices > 0 || prog.unpaidInvoices > 0) throw new Error('Còn hóa đơn chưa thanh toán — chưa thể đóng PO');
        if (p.status !== 'invoiced' && p.status !== 'received' && p.status !== 'partially_received') throw new Error('PO ở trạng thái này không thể đóng');
        patch('purchase_orders', poId, { status: 'closed', closed_note: note || 'Đóng PO (chấp nhận giao thiếu)' });
        audit(u, 'PO_CLOSE', 'po', poId, note || ''); 
      });
    };
    function lockCheck(poId) {
      if (where('invoices', i => i.po_id === poId && ['payment_authorized', 'paid'].indexOf(i.status) >= 0).length)
        throw new Error('Chứng từ đã bị khóa: có hóa đơn liên quan đã vào bước thanh toán');
    }

    // ---------- Delivery ----------
    svc.createDelivery = function (actor, poId, d) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']); needVerified(u);
        const p = must('purchase_orders', poId); sameCompany(u, p.supplier_id, 'PO');
        if (['supplier_accepted', 'in_delivery', 'partially_received', 'received', 'invoiced'].indexOf(p.status) < 0) throw new Error('PO chưa được xác nhận — chưa thể giao hàng');
        const pl = where('po_lines', l => l.po_id === poId);
        const lines = (d.lines || []).filter(l => Number(l.qty) > 0);
        if (!lines.length) throw new Error('Nhập số lượng giao cho ít nhất một dòng hàng');
        lines.forEach(l => {
          const x = pl.find(y => y.id === l.po_line_id); if (!x) throw new Error('Dòng PO không hợp lệ');
          const shipped = sum(where('delivery_lines', y => y.po_line_id === x.id), y => y.qty_shipped);
          if (shipped + Number(l.qty) > x.qty) throw new Error('Dòng ' + x.line_no + ': tổng số lượng giao (' + fmtN(shipped + Number(l.qty)) + ') vượt số lượng đặt (' + fmtN(x.qty) + ')');
        });
        const id = nid('DLV', true);
        insert('deliveries', { id: id, po_id: poId, supplier_id: p.supplier_id, status: 'shipped', carrier: d.carrier || '', tracking_no: d.tracking_no || '', eta: d.eta || '', shipped_at: now(), created_at: now() });
        lines.forEach(l => insert('delivery_lines', { id: nid('DLL'), delivery_id: id, po_line_id: l.po_line_id, qty_shipped: Number(l.qty) }));
        audit(u, 'DELIVERY_CREATE', 'delivery', id, poId);
        notify({ company_id: p.buyer_id, roles: ['buyer_receiving', 'buyer_approver'], title: 'Hàng đang giao cho PO ' + poId, body: 'Phiếu giao ' + id + (d.eta ? ' · dự kiến ' + d.eta : ''), link: '#/po/' + poId, kind: 'info' });
        refreshPO(poId); return id;
      });
    };
    svc.updateDeliveryStatus = function (actor, id, status) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']); const d = must('deliveries', id); sameCompany(u, d.supplier_id, 'phiếu giao');
        if (['preparing', 'shipped', 'delivered'].indexOf(status) < 0) throw new Error('Trạng thái không hợp lệ');
        patch('deliveries', id, { status: status }); audit(u, 'DELIVERY_STATUS', 'delivery', id, status);
        const p = find('purchase_orders', d.po_id);
        notify({ company_id: p.buyer_id, roles: ['buyer_receiving'], title: 'Phiếu giao ' + id + ': ' + status, link: '#/po/' + p.id, kind: 'info' });
      });
    };

    // ---------- GRN ----------
    svc.createGRN = function (actor, poId, d) {
      return tx(() => {
        const u = need(actor, ['buyer_receiving', 'buyer_approver']); needVerified(u);
        const p = must('purchase_orders', poId); sameCompany(u, p.buyer_id, 'PO');
        if (['in_delivery', 'partially_received', 'received', 'invoiced'].indexOf(p.status) < 0) throw new Error('PO chưa có hàng giao — chưa thể lập GRN');
        const pl = where('po_lines', l => l.po_id === poId);
        const lines = (d.lines || []).filter(l => Number(l.qty_received) > 0 || Number(l.qty_accepted) > 0);
        if (!lines.length) throw new Error('Nhập số lượng thực nhận cho ít nhất một dòng');
        if (d.delivery_id) { const dl = must('deliveries', d.delivery_id); if (dl.po_id !== poId) throw new Error('Phiếu giao không thuộc PO này'); }
        lines.forEach(l => {
          const x = pl.find(y => y.id === l.po_line_id); if (!x) throw new Error('Dòng PO không hợp lệ');
          const rc = Number(l.qty_received), ac = Number(l.qty_accepted);
          if (rc < 0 || ac < 0 || ac > rc) throw new Error('Dòng ' + x.line_no + ': số lượng chấp nhận không được vượt số lượng nhận');
          if (ac < rc && !String(l.reject_reason || '').trim()) throw new Error('Dòng ' + x.line_no + ': cần ghi lý do hàng bị từ chối');
          const prev = sum(where('grn_lines', y => y.po_line_id === x.id), y => y.qty_received);
          if (prev + rc > x.qty) throw new Error('Dòng ' + x.line_no + ': tổng số lượng nhận (' + fmtN(prev + rc) + ') vượt số lượng đặt (' + fmtN(x.qty) + ')');
        });
        const id = nid('GRN', true);
        insert('grns', { id: id, po_id: poId, delivery_id: d.delivery_id || null, version: 1, received_by: u.id, received_by_name: u.name, received_at: now(), note: d.note || '' });
        lines.forEach(l => insert('grn_lines', { id: nid('GRL'), grn_id: id, po_line_id: l.po_line_id, qty_received: Number(l.qty_received), qty_accepted: Number(l.qty_accepted), qty_rejected: Number(l.qty_received) - Number(l.qty_accepted), reject_reason: l.reject_reason || '' }));
        if (d.delivery_id) patch('deliveries', d.delivery_id, { status: 'delivered' });
        audit(u, 'GRN_CREATE', 'grn', id, poId + ' · nhận ' + fmtN(sum(lines, l => Number(l.qty_accepted))) + ' đạt');
        notify({ company_id: p.supplier_id, roles: ['supplier_sales'], title: 'GRN ' + id + ' đã ghi nhận cho ' + poId, body: 'Nhận đạt: ' + fmtN(sum(lines, l => Number(l.qty_accepted))), link: '#/po/' + poId, kind: 'info' });
        refreshPO(poId);
        rematchPO(poId, 'grn_created', u);
        refreshPO(poId);
        return id;
      });
    };
    svc.reviseGRN = function (actor, grnId, d) {
      return tx(() => {
        const u = need(actor, ['buyer_receiving', 'buyer_approver']);
        const g = must('grns', grnId); const p = must('purchase_orders', g.po_id); sameCompany(u, p.buyer_id, 'GRN');
        if (!String(d.reason || '').trim()) throw new Error('Bắt buộc nhập lý do chỉnh sửa GRN (theo chứng từ thực tế)');
        lockCheck(p.id);
        const lines = where('grn_lines', l => l.grn_id === grnId);
        const before = { version: g.version, lines: lines.map(l => ({ id: l.id, qty_received: l.qty_received, qty_accepted: l.qty_accepted, reject_reason: l.reject_reason })) };
        (d.lines || []).forEach(x => {
          const l = lines.find(y => y.id === x.id); if (!l) throw new Error('Dòng GRN không hợp lệ');
          const rc = Number(x.qty_received), ac = Number(x.qty_accepted);
          if (rc < 0 || ac < 0 || ac > rc) throw new Error('Số lượng chấp nhận không được vượt số lượng nhận');
          if (ac < rc && !String(x.reject_reason || '').trim()) throw new Error('Cần ghi lý do hàng bị từ chối');
          const pl = find('po_lines', l.po_line_id);
          const others = sum(where('grn_lines', y => y.po_line_id === l.po_line_id && y.id !== l.id), y => y.qty_received);
          if (others + rc > pl.qty) throw new Error('Tổng số lượng nhận vượt số lượng đặt trên PO');
          l.qty_received = rc; l.qty_accepted = ac; l.qty_rejected = rc - ac; l.reject_reason = x.reject_reason || '';
        });
        const ver = g.version + 1;
        patch('grns', grnId, { version: ver });
        revision(u, 'grn', grnId, ver, before, { lines: lines.map(l => ({ id: l.id, qty_received: l.qty_received, qty_accepted: l.qty_accepted, reject_reason: l.reject_reason })) }, d.reason);
        audit(u, 'GRN_REVISE', 'grn', grnId, 'v' + ver + ' · ' + d.reason);
        notify({ company_id: p.supplier_id, roles: ['supplier_sales'], title: 'GRN ' + grnId + ' được cập nhật (v' + ver + ')', body: d.reason, link: '#/po/' + p.id, kind: 'info' });
        refreshPO(p.id);
        rematchPO(p.id, 'grn_revised', u);
        refreshPO(p.id);
      });
    };

    // ---------- Invoice ----------
    svc.submitInvoice = function (actor, poId, d) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']); needVerified(u);
        const p = must('purchase_orders', poId); sameCompany(u, p.supplier_id, 'PO');
        if (['supplier_accepted', 'in_delivery', 'partially_received', 'received', 'invoiced'].indexOf(p.status) < 0) throw new Error('PO chưa được xác nhận — chưa thể xuất hóa đơn');
        if (!String(d.invoice_no || '').trim()) throw new Error('Cần nhập số hóa đơn');
        if (where('invoices', i => i.supplier_id === u.company_id && i.supplier_invoice_no === d.invoice_no.trim() && i.status !== 'rejected').length) throw new Error('Số hóa đơn đã tồn tại');
        const lines = (d.lines || []).filter(l => Number(l.qty) > 0);
        if (!lines.length) throw new Error('Hóa đơn cần ít nhất một dòng có số lượng > 0');
        const id = nid('INV', true);
        lines.forEach(l => { if (!(Number(l.unit_price) > 0)) throw new Error('Đơn giá phải > 0'); });
        const invFee = Number(d.delivery_fee) || 0;
        if (invFee < 0) throw new Error('Phí giao hàng không hợp lệ');
        insert('invoices', { id: id, supplier_invoice_no: d.invoice_no.trim(), po_id: poId, supplier_id: u.company_id, version: 1, status: 'submitted', issue_date: d.issue_date || now().slice(0, 10), due_date: d.due_date || '', notes: d.notes || '', delivery_fee: invFee, total: 0, override: false, created_at: now(), created_by: u.id });
        lines.forEach(l => {
          const pl = find('po_lines', l.po_line_id);
          insert('invoice_lines', { id: nid('IVL'), invoice_id: id, po_line_id: pl && pl.po_id === poId ? pl.id : null, product_code: pl ? pl.product_code : (l.product_code || 'UNKNOWN'), qty: Number(l.qty), unit_price: Number(l.unit_price) });
        });
        patch('invoices', id, { total: sum(lines, l => Number(l.qty) * Number(l.unit_price)) + invFee });
        audit(u, 'INVOICE_SUBMIT', 'invoice', id, d.invoice_no + ' · ' + poId);
        notify({ company_id: p.buyer_id, roles: ['buyer_approver'], title: 'Hóa đơn mới ' + id + ' cho ' + poId, link: '#/invoice/' + id, kind: 'info' });
        runMatching(id, 'invoice_submitted', u);
        refreshPO(poId);
        return id;
      });
    };
    svc.reviseInvoice = function (actor, invId, d) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']);
        const inv = must('invoices', invId); sameCompany(u, inv.supplier_id, 'hóa đơn');
        if (['discrepancy', 'pending_review'].indexOf(inv.status) < 0) throw new Error('Chỉ hóa đơn đang Discrepancy / Pending Review mới được chỉnh sửa');
        if (!String(d.reason || '').trim()) throw new Error('Bắt buộc nhập lý do chỉnh sửa hóa đơn');
        const lines = where('invoice_lines', l => l.invoice_id === invId);
        const before = { version: inv.version, total: inv.total, lines: lines.map(l => ({ id: l.id, qty: l.qty, unit_price: l.unit_price })) };
        (d.lines || []).forEach(x => {
          const l = lines.find(y => y.id === x.id); if (!l) throw new Error('Dòng hóa đơn không hợp lệ');
          const qty = Number(x.qty), pr = Number(x.unit_price);
          if (!(qty >= 0) || !(pr > 0)) throw new Error('Số lượng ≥ 0 và đơn giá > 0');
          l.qty = qty; l.unit_price = pr;
        });
        state.tables.invoice_lines = state.tables.invoice_lines.filter(l => !(l.invoice_id === invId && l.qty === 0));
        const cur = where('invoice_lines', l => l.invoice_id === invId);
        if (!cur.length) throw new Error('Hóa đơn phải còn ít nhất một dòng hàng (nếu muốn hủy hãy nhờ Platform Manager)');
        const ver = inv.version + 1;
        const invFee = d.delivery_fee != null ? Number(d.delivery_fee) : (inv.delivery_fee || 0);
        const newTotal = sum(cur, l => l.qty * l.unit_price) + invFee;
        patch('invoices', invId, { version: ver, delivery_fee: invFee, total: newTotal, due_date: d.due_date || inv.due_date });
        revision(u, 'invoice', invId, ver, before, { total: newTotal, lines: cur.map(l => ({ id: l.id, qty: l.qty, unit_price: l.unit_price })) }, d.reason);
        audit(u, 'INVOICE_REVISE', 'invoice', invId, 'v' + ver + ' · ' + d.reason);
        const cs = openCase(invId); if (cs) addCaseEvent(cs.id, u, 'correction', 'Nhà cung cấp chỉnh sửa hóa đơn v' + ver + ': ' + d.reason);
        runMatching(invId, 'invoice_revised', u);
        refreshPO(inv.po_id);
      });
    };

    /* ---------- Matching engine ---------- */
    function openCase(invId) { return where('discrepancy_cases', c => c.invoice_id === invId && ['open', 'escalated'].indexOf(c.status) >= 0)[0] || null; }
    function addCaseEvent(caseId, u, type, note) { insert('case_events', { id: nid('CEV'), case_id: caseId, at: now(), user_id: u ? u.id : null, user_name: u ? u.name : 'Hệ thống', type: type, note: note }); }
    function evalInvoice(inv) {
      const po = find('purchase_orders', inv.po_id);
      const pls = where('po_lines', l => l.po_id === inv.po_id);
      const grns = where('grns', g => g.po_id === inv.po_id);
      const gls = where('grn_lines', l => grns.some(g => g.id === l.grn_id));
      const others = where('invoices', i => i.po_id === inv.po_id && i.id !== inv.id && ['rejected'].indexOf(i.status) < 0);
      const ils = where('invoice_lines', l => l.invoice_id === inv.id);
      const lines = ils.map(il => {
        const pl = il.po_line_id ? pls.find(x => x.id === il.po_line_id) : null;
        const prior = pl ? sum(where('invoice_lines', y => y.po_line_id === pl.id && others.some(o => o.id === y.invoice_id)), y => y.qty) : 0;
        return { key: il.id, name: pl ? pl.product_name : il.product_code, known: !!pl, ordered: pl ? pl.qty : 0, price: pl ? pl.unit_price : 0, accepted: pl ? sum(gls.filter(g => g.po_line_id === pl.id), g => g.qty_accepted) : 0, prior: prior, invQty: il.qty, invPrice: il.unit_price };
      });
      const grnSup = grns.map(g => { const dl = g.delivery_id ? find('deliveries', g.delivery_id) : null; return dl ? dl.supplier_id : (po ? po.supplier_id : null); });
      const ev = evaluateMatch({ poExists: !!po, poApproved: !!po && PO_ACTIVE.indexOf(po.status) >= 0, hasGrn: gls.length > 0, supplierPo: po ? po.supplier_id : null, supplierInv: inv.supplier_id, supplierGrn: grnSup, lines: lines, tolPct: state.settings.price_tolerance_pct, poDeliveryFee: po ? (po.delivery_fee || 0) : 0, invDeliveryFee: inv.delivery_fee || 0 });
      ev.versions = { invoice: inv.version, po: po ? po.version : null, grn: grns.map(g => g.id + '@v' + g.version) };
      return ev;
    }
    function runMatching(invId, trigger, u) {
      const inv = must('invoices', invId);
      if (['payment_authorized', 'paid', 'rejected'].indexOf(inv.status) >= 0) return null;
      const ev = evalInvoice(inv);
      const run = insert('matching_runs', { id: nid('MATCH', true), invoice_id: invId, invoice_version: inv.version, po_version: ev.versions.po, grn_versions: ev.versions.grn, result: ev.result, checks: ev.checks, issues: ev.issues, totals: ev.totals, trigger: trigger, at: now(), user_name: u ? u.name : 'Hệ thống' });
      const po = find('purchase_orders', inv.po_id);
      const prev = openCase(invId);
      if (ev.result === 'discrepancy') {
        const owner = ev.issues[0].owner;
        if (prev) {
          patch('discrepancy_cases', prev.id, { issues: ev.issues, last_run: run.id, runs: prev.runs.concat([run.id]) });
          addCaseEvent(prev.id, null, 'rematch', 'Đối chiếu lại ' + run.id + ': vẫn còn ' + ev.issues.length + ' sai lệch.');
        } else {
          const cid = nid('CASE', true);
          const ownerCompany = owner === 'platform' ? 'C-PLATFORM' : owner === 'supplier' ? inv.supplier_id : po.buyer_id;
          insert('discrepancy_cases', { id: cid, invoice_id: invId, po_id: inv.po_id, supplier_id: inv.supplier_id, buyer_id: po.buyer_id, type: ev.issues[0].code, issues: ev.issues, owner_role: owner, owner_company_id: ownerCompany, status: 'open', created_at: now(), resolved_at: null, resolution: '', last_run: run.id, runs: [run.id] });
          addCaseEvent(cid, null, 'created', 'Phát hiện ' + ev.issues.length + ' sai lệch tại ' + run.id + '. Giao cho: ' + (owner === 'supplier' ? 'Nhà cung cấp' : owner === 'platform' ? 'Platform Manager' : 'Buyer') + '.');
          audit(u, 'CASE_CREATE', 'case', cid, inv.id + ' · ' + ev.issues[0].code);
          notify({ company_id: ownerCompany, roles: owner === 'platform' ? ['admin'] : owner === 'supplier' ? ['supplier_sales'] : ['buyer_approver'], title: 'Sai lệch hóa đơn ' + inv.id + ' — Case ' + cid, body: ev.issues[0].message, link: '#/case/' + cid, kind: 'alert' });
          if (owner === 'supplier') notify({ company_id: po.buyer_id, roles: ['buyer_approver', 'buyer_receiving'], title: 'Hóa đơn ' + inv.id + ' có sai lệch (Case ' + cid + ')', body: 'NCC đang được yêu cầu chỉnh sửa. ' + ev.issues[0].message, link: '#/case/' + cid, kind: 'warn' });
        }
        patch('invoices', invId, { status: 'discrepancy', match_status: 'discrepancy' });
      } else if (ev.result === 'verified') {
        if (prev) {
          patch('discrepancy_cases', prev.id, { status: 'resolved', resolved_at: now(), resolution: 'Tự động giải quyết: đối chiếu lại ' + run.id + ' đạt (Verified)', last_run: run.id, runs: prev.runs.concat([run.id]), issues: [] });
          addCaseEvent(prev.id, null, 'resolved', 'Đối chiếu lại ' + run.id + ' → Verified. Case đóng tự động.');
          audit(u, 'CASE_RESOLVED', 'case', prev.id, run.id);
        }
        patch('invoices', invId, { status: 'verified', match_status: 'verified' });
        audit(u, 'MATCH_VERIFIED', 'invoice', invId, run.id);
        notify({ company_id: po.buyer_id, roles: ['buyer_approver'], title: 'Hóa đơn ' + inv.id + ' đã Verified — sẵn sàng thanh toán', body: fmtN(inv.total) + ' VND', link: '#/invoice/' + inv.id, kind: 'success' });
        notify({ company_id: inv.supplier_id, roles: ['supplier_sales'], title: 'Hóa đơn ' + inv.id + ' đã được xác minh', body: 'Chờ Buyer thanh toán', link: '#/invoice/' + inv.id, kind: 'success' });
      } else {
        patch('invoices', invId, { status: 'pending_review', match_status: 'pending_review' });
        audit(u, 'MATCH_PENDING', 'invoice', invId, run.id);
        if (trigger === 'invoice_submitted') notify({ company_id: po.buyer_id, roles: ['buyer_receiving'], title: 'Hóa đơn ' + inv.id + ' đang chờ GRN', body: 'Cần ghi nhận hàng nhận (GRN) để đối chiếu', link: '#/po/' + po.id, kind: 'task' });
      }
      return run;
    }
    function rematchPO(poId, trigger, u) {
      where('invoices', i => i.po_id === poId && INV_OPEN.indexOf(i.status) >= 0).forEach(i => runMatching(i.id, trigger, u));
    }
    db.evalInvoice = function (invId) { return evalInvoice(must('invoices', invId)); };
    svc.rematch = function (actor, invId) {
      return tx(() => { const u = need(actor, ['admin', 'buyer_approver', 'buyer_receiving', 'supplier_sales']); const inv = must('invoices', invId); sameCompany(u, u.role.indexOf('supplier') === 0 ? inv.supplier_id : find('purchase_orders', inv.po_id).buyer_id, 'hóa đơn'); runMatching(invId, 'manual', u); refreshPO(inv.po_id); });
    };

    // ---------- Discrepancy handling ----------
    svc.disputeGRN = function (actor, caseId, note) {
      return tx(() => {
        const u = need(actor, ['supplier_sales']); const c = must('discrepancy_cases', caseId); sameCompany(u, c.supplier_id, 'case');
        if (c.status !== 'open' || c.owner_role !== 'supplier') throw new Error('Case không ở trạng thái chờ nhà cung cấp xử lý');
        if (!String(note || '').trim()) throw new Error('Cần nhập căn cứ (vd: biên bản giao nhận) để yêu cầu Buyer kiểm tra lại GRN');
        patch('discrepancy_cases', caseId, { owner_role: 'receiving', owner_company_id: c.buyer_id });
        addCaseEvent(caseId, u, 'dispute_grn', 'NCC phản hồi đã giao đủ, đề nghị kiểm tra lại GRN: ' + note);
        audit(u, 'CASE_DISPUTE_GRN', 'case', caseId, note);
        notify({ company_id: c.buyer_id, roles: ['buyer_receiving', 'buyer_approver'], title: 'NCC đề nghị kiểm tra lại GRN — Case ' + caseId, body: note, link: '#/case/' + caseId, kind: 'task' });
      });
    };
    svc.returnCase = function (actor, caseId, note) {
      return tx(() => {
        const u = need(actor, ['buyer_receiving', 'buyer_approver']); const c = must('discrepancy_cases', caseId); sameCompany(u, c.buyer_id, 'case');
        if (c.status !== 'open' || c.owner_role !== 'receiving') throw new Error('Case không ở trạng thái chờ Buyer xử lý');
        if (!String(note || '').trim()) throw new Error('Cần nhập kết quả kiểm tra thực tế');
        patch('discrepancy_cases', caseId, { owner_role: 'supplier', owner_company_id: c.supplier_id });
        addCaseEvent(caseId, u, 'return_supplier', 'Buyer xác nhận GRN đúng thực tế, trả về NCC chỉnh hóa đơn: ' + note);
        audit(u, 'CASE_RETURN', 'case', caseId, note);
        notify({ company_id: c.supplier_id, roles: ['supplier_sales'], title: 'Buyer xác nhận GRN — vui lòng chỉnh hóa đơn (Case ' + caseId + ')', body: note, link: '#/case/' + caseId, kind: 'alert' });
      });
    };
    svc.addCaseNote = function (actor, caseId, note) {
      return tx(() => {
        const u = need(actor, ['supplier_sales', 'buyer_purchaser', 'buyer_approver', 'buyer_receiving', 'admin']);
        const c = must('discrepancy_cases', caseId);
        if (u.role !== 'admin') sameCompany(u, u.role === 'supplier_sales' ? c.supplier_id : c.buyer_id, 'case');
        const txt = String(note || '').trim();
        if (!txt) throw new Error('Cần nhập nội dung trao đổi / đàm phán');
        addCaseEvent(caseId, u, 'negotiation', txt);
        audit(u, 'CASE_NOTE', 'case', caseId, txt);
        if (u.role !== 'admin') {
          const targetCompany = u.role === 'supplier_sales' ? c.buyer_id : c.supplier_id;
          const targetRoles = u.role === 'supplier_sales' ? ['buyer_purchaser', 'buyer_approver', 'buyer_receiving'] : ['supplier_sales'];
          notify({ company_id: targetCompany, roles: targetRoles, title: 'Ghi chú đàm phán mới — Case ' + caseId, body: u.name + ': ' + txt, link: '#/case/' + caseId, kind: 'info' });
        }
      });
    };
    svc.escalateCase = function (actor, caseId, note) {
      return tx(() => {
        const u = need(actor, ['supplier_sales', 'buyer_approver']); const c = must('discrepancy_cases', caseId);
        sameCompany(u, u.role === 'supplier_sales' ? c.supplier_id : c.buyer_id, 'case');
        if (c.status !== 'open') throw new Error('Case không ở trạng thái có thể chuyển cấp');
        if (!String(note || '').trim()) throw new Error('Cần nhập lý do chuyển cấp');
        patch('discrepancy_cases', caseId, { status: 'escalated', owner_role: 'platform', owner_company_id: 'C-PLATFORM' });
        addCaseEvent(caseId, u, 'escalate', 'Chuyển cấp Platform Manager: ' + note);
        audit(u, 'CASE_ESCALATE', 'case', caseId, note);
        notify({ company_id: 'C-PLATFORM', roles: ['admin'], title: 'Tranh chấp cần xử lý — Case ' + caseId, body: note, link: '#/case/' + caseId, kind: 'alert' });
      });
    };
    svc.resolveEscalation = function (actor, caseId, decision, note) {
      return tx(() => {
        const u = need(actor, ['admin']); const c = must('discrepancy_cases', caseId); const inv = must('invoices', c.invoice_id);
        if (['open', 'escalated'].indexOf(c.status) < 0) throw new Error('Case đã đóng');
        if (c.status !== 'escalated' && c.owner_role !== 'platform') throw new Error('Admin chỉ xử lý tranh chấp đã được chuyển cấp (Escalated)');
        if (!String(note || '').trim()) throw new Error('Cần ghi lại căn cứ quyết định');
        if (decision === 'override_verify') {
          patch('invoices', inv.id, { status: 'verified', match_status: 'verified', override: true, override_by: u.id, override_note: note });
          patch('discrepancy_cases', caseId, { status: 'overridden', resolved_at: now(), resolution: 'Platform Manager override (cho phép thanh toán): ' + note });
          audit(u, 'CASE_OVERRIDE_VERIFY', 'case', caseId, note);
        } else if (decision === 'reject_invoice') {
          patch('invoices', inv.id, { status: 'rejected', match_status: 'rejected' });
          patch('discrepancy_cases', caseId, { status: 'closed_rejected', resolved_at: now(), resolution: 'Từ chối hóa đơn: ' + note });
          audit(u, 'CASE_REJECT_INVOICE', 'case', caseId, note);
        } else throw new Error('Quyết định không hợp lệ');
        addCaseEvent(caseId, u, 'decision', (decision === 'override_verify' ? 'Override → Verified: ' : 'Từ chối hóa đơn: ') + note);
        [c.supplier_id, c.buyer_id].forEach(cid => notify({ company_id: cid, title: 'Quyết định Platform Manager — Case ' + caseId, body: note, link: '#/case/' + caseId, kind: 'info' }));
        refreshPO(inv.po_id);
      });
    };

    // ---------- Payment ----------
    function feeRate(poTotal) {
      const t = state.settings.fee_tiers;
      for (let i = 0; i < t.length; i++) { if (t[i].upto == null || poTotal <= t[i].upto) { return t[i].rate; } }
      return t[t.length - 1].rate;
    }
    db.feeRate = feeRate;
    svc.authorizePayment = function (actor, invId, note) {
      return tx(() => {
        const u = need(actor, ['buyer_approver']);
        const inv = must('invoices', invId); const po = must('purchase_orders', inv.po_id); sameCompany(u, po.buyer_id, 'hóa đơn');
        if (inv.status !== 'verified') throw new Error('Chỉ hóa đơn ở trạng thái Verified/Matched mới được chuyển sang thanh toán (hiện tại: ' + inv.status + ')');
        const rate = feeRate(po.total);
        const id = nid('PAY', true);
        insert('payments', { id: id, invoice_id: invId, po_id: po.id, buyer_id: po.buyer_id, supplier_id: inv.supplier_id, amount: inv.total, fee_rate: rate, fee_amount: round(inv.total * rate / 100), status: 'authorized', method: '', reference: '', authorized_by: u.id, authorized_at: now(), paid_at: null, note: note || '' });
        patch('invoices', invId, { status: 'payment_authorized' });
        audit(u, 'PAYMENT_AUTHORIZE', 'invoice', invId, fmtN(inv.total) + ' VND');
        notify({ company_id: inv.supplier_id, roles: ['supplier_sales'], title: 'Thanh toán hóa đơn ' + invId + ' đã được duyệt', body: fmtN(inv.total) + ' VND', link: '#/invoice/' + invId, kind: 'success' });
        refreshPO(po.id); return id;
      });
    };
    svc.recordPayment = function (actor, invId, d) {
      return tx(() => {
        const u = need(actor, ['buyer_approver']);
        let inv = must('invoices', invId); const po = must('purchase_orders', inv.po_id); sameCompany(u, po.buyer_id, 'hóa đơn');
        if (inv.status === 'verified') svc.authorizePayment(u, invId, 'Tự động duyệt khi ghi nhận thanh toán');
        inv = must('invoices', invId);
        if (inv.status !== 'payment_authorized') throw new Error('Chỉ hóa đơn ở trạng thái Verified/Matched mới được thanh toán (hiện tại: ' + inv.status + ')');
        const pay = where('payments', p => p.invoice_id === invId && p.status === 'authorized')[0];
        patch('payments', pay.id, { status: 'paid', method: (d && d.method) || 'Chuyển khoản', reference: (d && d.reference) || '', paid_at: now(), recorded_by: u.id });
        patch('invoices', invId, { status: 'paid', paid_at: now() });
        audit(u, 'PAYMENT_PAID', 'invoice', invId, fmtN(pay.amount) + ' VND · phí ' + fmtN(pay.fee_amount));
        notify({ company_id: inv.supplier_id, roles: ['supplier_sales'], title: 'Đã thanh toán hóa đơn ' + invId, body: fmtN(pay.amount) + ' VND · phí nền tảng ' + fmtN(pay.fee_amount) + ' VND (' + pay.fee_rate + '%)', link: '#/invoice/' + invId, kind: 'success' });
        refreshPO(po.id); return pay.id;
      });
    };
    svc.rateSupplier = function (actor, poId, score, comment) {
      return tx(() => {
        const u = need(actor, ['buyer_approver', 'buyer_purchaser']); const p = must('purchase_orders', poId); sameCompany(u, p.buyer_id, 'PO');
        score = Number(score); if (!(score >= 1 && score <= 5)) throw new Error('Điểm đánh giá từ 1 đến 5');
        if (where('ratings', r => r.po_id === poId).length) throw new Error('PO này đã được đánh giá');
        if (!where('invoices', i => i.po_id === poId && i.status === 'paid').length) throw new Error('Chỉ đánh giá sau khi có ít nhất một hóa đơn đã thanh toán');
        const id = nid('RT'); insert('ratings', { id: id, po_id: poId, supplier_id: p.supplier_id, buyer_id: p.buyer_id, score: score, comment: comment || '', at: now(), by: u.id });
        audit(u, 'RATING', 'po', poId, score + '/5'); return id;
      });
    };

    // ---------- Notifications ----------
    db.notificationsFor = function (u) {
      return where('notifications', n => n.user_id === u.id || (n.company_id === u.company_id && (!n.roles || n.roles.indexOf(u.role) >= 0))).sort((a, b) => (a.at < b.at ? 1 : -1));
    };
    db.unreadCount = u => db.notificationsFor(u).filter(n => n.read_by.indexOf(u.id) < 0).length;
    svc.markRead = function (actor, id) {
      return tx(() => { const u = actorOf(actor); const ids = id ? [id] : db.notificationsFor(u).map(n => n.id); ids.forEach(i => { const n = find('notifications', i); if (n && n.read_by.indexOf(u.id) < 0) n.read_by.push(u.id); }); });
    };

    /* ---------- Derived info ---------- */
    function refreshPO(poId) {
      const po = find('purchase_orders', poId);
      if (!po || PO_ACTIVE.indexOf(po.status) < 0 || po.status === 'approved') return;
      if (po.status === 'closed') return;
      const pr = db.poProgress(poId);
      let st = 'supplier_accepted';
      if (pr.deliveries) st = 'in_delivery';
      if (pr.grns) st = pr.accepted >= pr.ordered ? 'received' : 'partially_received';
      if (pr.invoices) st = 'invoiced';
      if (pr.invoices && pr.accepted >= pr.ordered && pr.invoicedQty >= pr.accepted && pr.openInvoices === 0 && pr.unpaidInvoices === 0 && pr.paidInvoices > 0) st = 'closed';
      if (st !== po.status) { patch('purchase_orders', poId, { status: st }); }
    }
    db.poProgress = function (poId) {
      const lines = where('po_lines', l => l.po_id === poId);
      const ids = lines.map(l => l.id);
      const dls = where('delivery_lines', d => ids.indexOf(d.po_line_id) >= 0);
      const gls = where('grn_lines', g => ids.indexOf(g.po_line_id) >= 0);
      const invs = where('invoices', i => i.po_id === poId && i.status !== 'rejected');
      const ils = where('invoice_lines', l => invs.some(i => i.id === l.invoice_id));
      return {
        ordered: sum(lines, l => l.qty), shipped: sum(dls, d => d.qty_shipped), received: sum(gls, g => g.qty_received), accepted: sum(gls, g => g.qty_accepted), rejected: sum(gls, g => g.qty_rejected),
        invoicedQty: sum(ils, l => l.qty), invoicedAmount: sum(invs, i => i.total),
        paidAmount: sum(invs.filter(i => i.status === 'paid'), i => i.total),
        deliveries: where('deliveries', d => d.po_id === poId).length, grns: where('grns', g => g.po_id === poId).length, invoices: invs.length,
        paidInvoices: invs.filter(i => i.status === 'paid').length,
        openInvoices: invs.filter(i => ['submitted', 'pending_review', 'discrepancy'].indexOf(i.status) >= 0).length,
        unpaidInvoices: invs.filter(i => ['verified', 'payment_authorized'].indexOf(i.status) >= 0).length
      };
    };
    db.revisionsOf = (type, id) => where('revisions', r => r.doc_type === type && r.doc_id === id).sort((a, b) => (a.at < b.at ? -1 : 1));
    db.chainOf = function (poId) {
      const po = find('purchase_orders', poId);
      return { rfq: find('rfqs', po.rfq_id), quotation: find('quotations', po.quotation_id), po: po, deliveries: where('deliveries', d => d.po_id === poId), grns: where('grns', g => g.po_id === poId), invoices: where('invoices', i => i.po_id === poId), payments: where('payments', p => p.po_id === poId), cases: where('discrepancy_cases', c => c.po_id === poId) };
    };
    db.name = id => { const c = find('companies', id); return c ? c.name : id; };

    db.load = load;
    load();
    return db;
  }

  const api = { create: create, evaluateMatch: evaluateMatch, ROLE_LABEL: ROLE_LABEL, sideOf: sideOf, fmtN: fmtN, DEFAULT_SETTINGS: DEFAULT_SETTINGS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SupplyLinkDB = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
