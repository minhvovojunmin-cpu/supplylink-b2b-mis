/* SupplyLink B2B — End-to-end acceptance scenario (from the Development Brief, section 5)
 * Runs the 12-step purchase through the real service API and verifies persistence,
 * linkage, the Three-Way Matching logic and the payment gate. */
(function (root) {
  'use strict';

  function run(db) {
    const svc = db.svc, steps = [];
    const fmt = db.fmtN;
    const rec = (n, title, fn) => {
      const s = { n: n, title: title, ok: false, detail: '' };
      steps.push(s);
      try { const r = fn(); s.ok = r.ok !== false; s.detail = r.detail || ''; s.data = r.data; }
      catch (e) { s.ok = false; s.detail = 'LỖI: ' + e.message; }
      return s;
    };
    const ctx = {};
    const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

    rec(1, 'Buyer đăng nhập và tạo RFQ mua 1.000 sản phẩm', () => {
      const uid = svc.login('purchaser@tanthinh.vn', 'demo123');
      ctx.pur = uid;
      ctx.rfq = svc.createRFQ(uid, {
        title: 'E2E — Vòng bi công nghiệp 6310 (1.000 cái)', category_id: 'cat-mro', deadline: day(5), delivery_date: day(14), delivery_address: 'KCN VSIP 1, Bình Dương',
        lines: [{ product_name: 'Vòng bi công nghiệp 6310', spec: 'Ø50×110×27 mm', qty: 1000, unit: 'cái' }], invite_ids: ['C-MINHLONG', 'C-DAIPHAT']
      });
      const r = db.find('rfqs', ctx.rfq);
      return { ok: r.status === 'open', detail: ctx.rfq + ' · 1.000 cái · 2 NCC được mời' };
    });
    rec(2, 'Hai Supplier gửi báo giá', () => {
      const line = db.where('rfq_lines', l => l.rfq_id === ctx.rfq)[0];
      ctx.qa = svc.submitQuotation('U-ML', ctx.rfq, { lead_days: 3, payment_terms: 'Net 30', lines: [{ rfq_line_id: line.id, qty: 1000, unit_price: 100000 }] });
      ctx.qb = svc.submitQuotation('U-DP', ctx.rfq, { lead_days: 5, payment_terms: 'Net 30', lines: [{ rfq_line_id: line.id, qty: 1000, unit_price: 104000 }] });
      return { ok: !!ctx.qa && !!ctx.qb, detail: 'Supplier A: 100.000 ₫/cái · 3 ngày — Supplier B: 104.000 ₫/cái · 5 ngày' };
    });
    rec(3, 'Buyer so sánh và chọn Supplier A', () => {
      const c = db.compare(ctx.rfq);
      const lo = c.rows.find(r => r.flagLowest), fast = c.rows.find(r => r.flagFastest);
      return { ok: c.rows.length === 2 && lo.quotation.id === ctx.qa && fast.quotation.id === ctx.qa, detail: 'So sánh song song 2 báo giá: ' + lo.supplier.name + ' có giá thấp nhất & giao nhanh nhất — Buyer tự quyết định chọn (hệ thống không tự động chọn)' };
    });
    rec(4, 'Hệ thống tạo PO (chờ phê duyệt) và Quản lý phê duyệt', () => {
      ctx.po = svc.createPO(ctx.pur, ctx.rfq, ctx.qa, '');
      let blocked = false;
      try { svc.approvePO(ctx.pur, ctx.po, ''); } catch (e) { blocked = true; }
      svc.approvePO('U-TT-APP', ctx.po, 'Đồng ý');
      const p = db.find('purchase_orders', ctx.po);
      return { ok: p.status === 'approved' && p.total === 100000000 && blocked, detail: ctx.po + ' · ' + fmt(p.total) + ' ₫ · phân tách nhiệm vụ: người tạo PO không tự duyệt được ✔' };
    });
    rec(5, 'Supplier A xác nhận và giao hàng', () => {
      svc.ackPO('U-ML', ctx.po, true, '');
      const pl = db.where('po_lines', l => l.po_id === ctx.po)[0]; ctx.pl = pl;
      ctx.dlv = svc.createDelivery('U-ML', ctx.po, { carrier: 'Minh Long Logistics', tracking_no: 'ML-E2E-001', lines: [{ po_line_id: pl.id, qty: 1000 }] });
      return { ok: db.find('purchase_orders', ctx.po).status === 'in_delivery', detail: 'Phiếu giao ' + ctx.dlv + ' · 1.000 cái' };
    });
    rec(6, 'Buyer xác nhận thực nhận 950 sản phẩm (GRN)', () => {
      ctx.grn = svc.createGRN('U-TT-RCV', ctx.po, { delivery_id: ctx.dlv, lines: [{ po_line_id: ctx.pl.id, qty_received: 1000, qty_accepted: 950, reject_reason: '50 cái vỡ bi khi vận chuyển' }] });
      const gl = db.where('grn_lines', l => l.grn_id === ctx.grn)[0];
      return { ok: gl.qty_accepted === 950, detail: ctx.grn + ' · nhận 1.000, chấp nhận 950, từ chối 50' };
    });
    rec(7, 'Supplier gửi Invoice với số lượng 1.000', () => {
      ctx.inv = svc.submitInvoice('U-ML', ctx.po, { invoice_no: 'ML-E2E-0001', issue_date: day(0), due_date: day(30), lines: [{ po_line_id: ctx.pl.id, qty: 1000, unit_price: 100000 }] });
      return { ok: !!ctx.inv, detail: ctx.inv + ' · 1.000 × 100.000 = 100.000.000 ₫' };
    });
    rec(8, 'Hệ thống tự động phát hiện sai lệch 50 sản phẩm', () => {
      const inv = db.find('invoices', ctx.inv);
      const run = db.where('matching_runs', r => r.invoice_id === ctx.inv)[0];
      const iss = run.issues[0];
      return { ok: inv.status === 'discrepancy' && iss.code === 'QTY_OVER_RECEIVED' && iss.variance === 50 && iss.variance_amount === 5000000, detail: run.id + ' → Discrepancy · ' + iss.label + ' · chênh ' + iss.variance + ' cái = ' + fmt(iss.variance_amount) + ' ₫' };
    });
    rec(9, 'Hệ thống tạo Discrepancy Case và thông báo Supplier', () => {
      const cs = db.where('discrepancy_cases', c => c.invoice_id === ctx.inv)[0]; ctx.cs = cs && cs.id;
      const user = db.find('users', 'U-ML');
      const ntf = db.notificationsFor(user).filter(n => n.link === '#/case/' + ctx.cs);
      // negative test: unverified invoice can never be paid
      let gate = false;
      try { svc.recordPayment('U-TT-APP', ctx.inv, {}); } catch (e) { gate = true; }
      return { ok: !!cs && cs.owner_role === 'supplier' && ntf.length > 0 && gate, detail: ctx.cs + ' · chủ xử lý: Supplier · đã gửi ' + ntf.length + ' thông báo · cổng thanh toán chặn hóa đơn chưa Verified ✔' };
    });
    rec(10, 'Supplier chỉnh sửa Invoice xuống 950, hệ thống tự đối chiếu lại', () => {
      const il = db.where('invoice_lines', l => l.invoice_id === ctx.inv)[0];
      svc.reviseInvoice('U-ML', ctx.inv, { reason: 'Điều chỉnh theo số lượng GRN đã xác nhận (950)', lines: [{ id: il.id, qty: 950, unit_price: 100000 }] });
      const runs = db.where('matching_runs', r => r.invoice_id === ctx.inv);
      const revs = db.revisionsOf('invoice', ctx.inv);
      return { ok: runs.length === 2 && runs[1].trigger === 'invoice_revised' && revs.length === 1 && revs[0].before.lines[0].qty === 1000 && revs[0].after.lines[0].qty === 950, detail: 'Auto re-match ' + runs[1].id + ' · lưu phiên bản v1→v2, người sửa, thời gian, lý do ✔' };
    });
    rec(11, 'Invoice chuyển sang Verified', () => {
      const inv = db.find('invoices', ctx.inv); const cs = db.find('discrepancy_cases', ctx.cs);
      return { ok: inv.status === 'verified' && cs.status === 'resolved' && inv.total === 95000000, detail: 'Invoice Verified · ' + fmt(inv.total) + ' ₫ · Case ' + ctx.cs + ' tự động đóng' };
    });
    rec(12, 'Buyer cập nhật trạng thái thanh toán', () => {
      svc.recordPayment('U-TT-APP', ctx.inv, { method: 'Chuyển khoản', reference: 'FT-E2E-0001' });
      const pay = db.where('payments', p => p.invoice_id === ctx.inv)[0];
      const inv = db.find('invoices', ctx.inv);
      return { ok: inv.status === 'paid' && pay.status === 'paid' && pay.fee_rate === 2.5 && pay.fee_amount === 2375000, detail: pay.id + ' · Paid · phí giao dịch ' + pay.fee_rate + '% = ' + fmt(pay.fee_amount) + ' ₫ (PO 100 triệu → bậc 2,5%)' };
    });
    rec(13, 'Truy xuất toàn bộ chuỗi RFQ → Payment từ một bản ghi', () => {
      const ch = db.chainOf(ctx.po);
      const audits = db.where('audit_log', a => a.doc_id === ctx.inv || a.doc_id === ctx.po || a.doc_id === ctx.rfq);
      const ok = ch.rfq && ch.quotation && ch.po && ch.deliveries.length === 1 && ch.grns.length === 1 && ch.invoices.length === 1 && ch.payments.length === 1 && ch.cases.length === 1 && audits.length >= 8;
      return { ok: !!ok, detail: 'RFQ → Quotation → PO → Delivery → GRN → Invoice → Case → Payment đều liên kết · ' + audits.length + ' dòng nhật ký kiểm toán' };
    });
    rec(14, 'Hóa đơn gửi trước GRN không bao giờ được xếp loại Matched', () => {
      const po2 = (() => {
        const rfq = svc.createRFQ('U-TT-PUR', { title: 'E2E phụ — Xịt chống gỉ', category_id: 'cat-mro', deadline: day(5), lines: [{ product_name: 'Xịt chống gỉ', qty: 100, unit: 'bình' }], invite_ids: ['C-MINHLONG'] });
        const l = db.where('rfq_lines', x => x.rfq_id === rfq)[0];
        const q = svc.submitQuotation('U-ML', rfq, { lead_days: 2, lines: [{ rfq_line_id: l.id, qty: 100, unit_price: 80000 }] });
        const po = svc.createPO('U-TT-PUR', rfq, q, ''); svc.approvePO('U-TT-APP', po, ''); svc.ackPO('U-ML', po, true, ''); return po;
      })();
      const pl = db.where('po_lines', l => l.po_id === po2)[0];
      const inv = svc.submitInvoice('U-ML', po2, { invoice_no: 'ML-E2E-0002', lines: [{ po_line_id: pl.id, qty: 100, unit_price: 80000 }] });
      const st1 = db.find('invoices', inv).status;
      let gate = false; try { svc.authorizePayment('U-TT-APP', inv, ''); } catch (e) { gate = true; }
      svc.createDelivery('U-ML', po2, { lines: [{ po_line_id: pl.id, qty: 100 }] });
      const d = db.where('deliveries', x => x.po_id === po2)[0];
      svc.createGRN('U-TT-RCV', po2, { delivery_id: d.id, lines: [{ po_line_id: pl.id, qty_received: 100, qty_accepted: 100 }] });
      const st2 = db.find('invoices', inv).status;
      return { ok: st1 === 'pending_review' && gate && st2 === 'verified', detail: 'Chưa có GRN → Pending Review (thanh toán bị chặn) → có GRN → tự đối chiếu → Verified' };
    });
    return { steps: steps, ok: steps.every(s => s.ok) };
  }

  /* Scenario 2 — Supplier Discovery → multi-supplier RFQ → 4/5 quotations → comparison → PO → GRN → Invoice → 3-way matching */
  function runMulti(db) {
    const svc = db.svc, steps = [], fmt = db.fmtN, ctx = {};
    const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const rec = (n, title, fn) => {
      const s = { n: n, title: title, ok: false, detail: '' }; steps.push(s);
      try { const r = fn(); s.ok = r.ok !== false; s.detail = r.detail || ''; } catch (e) { s.ok = false; s.detail = 'LỖI: ' + e.message; }
    };
    rec(1, 'Đăng nhập Buyer, tìm kiếm và xem ≥ 5 nhà cung cấp (Supplier Discovery)', () => {
      ctx.pur = svc.login('purchaser@tanthinh.vn', 'demo123');
      const found = db.discover({ q: 'găng tay', category: 'cat-ppe' });
      const demo = found.filter(f => f.company.demo);
      const noHist = demo.filter(f => !f.hasHistory);
      const noScore = noHist.every(f => f.stats.score == null);
      return { ok: found.length >= 5 && demo.length === 5 && noScore, detail: found.length + ' NCC đã xác minh phù hợp từ khóa "găng tay" (nhóm PPE); ' + noHist.length + ' NCC chưa có lịch sử giao dịch → không gán điểm hiệu suất giả ✔' };
    });
    rec(2, 'Tạo RFQ 1.000 đôi găng tay và mời cả 5 nhà cung cấp', () => {
      const invite = db.discover({ q: 'găng tay', category: 'cat-ppe' }).filter(f => f.company.demo).map(f => f.company.id);
      ctx.rfq = svc.createRFQ(ctx.pur, { title: 'E2E — Găng tay bảo hộ phủ Nitrile 1.000 đôi', category_id: 'cat-ppe', deadline: day(7), delivery_date: day(14), delivery_address: 'TP. Hồ Chí Minh', notes: 'Cùng thông số cho mọi NCC', lines: [{ product_name: 'Găng tay bảo hộ phủ Nitrile', spec: 'EN 388, size M–XL', qty: 1000, unit: 'đôi' }], invite_ids: invite });
      const r = db.rfqResponses(ctx.rfq);
      return { ok: r.invited === 5 && r.pending === 5 && db.find('rfqs', ctx.rfq).status === 'open', detail: ctx.rfq + ' · mời ' + r.invited + ' NCC · chờ phản hồi ' + r.pending };
    });
    rec(3, 'Bốn Supplier khác nhau đăng nhập và gửi 4 báo giá khác nhau', () => {
      const line = db.where('rfq_lines', l => l.rfq_id === ctx.rfq)[0];
      const Q = [['demo.supplier01', 'U-D01', 36500, 350000, false, 5, 'Net 30'], ['demo.supplier02', 'U-D02', 38000, 0, true, 3, 'Net 15'], ['demo.supplier03', 'U-D03', 35800, 500000, false, 8, '50% advance'], ['demo.supplier04', 'U-D04', 37200, 0, true, 4, 'Net 30']];
      ctx.q = {};
      Q.forEach(x => { const uid = svc.login('sales@' + x[0].replace('demo.supplier', 'demo') + '.supplylink.demo', 'demo123'); ctx.q[x[1]] = svc.submitQuotation(uid, ctx.rfq, { lead_days: x[5], payment_terms: x[6], moq: 200, delivery_fee: x[3], fee_included: x[4], spec_status: 'full', lines: [{ rfq_line_id: line.id, qty: 1000, unit_price: x[2] }] }); });
      const totals = Object.keys(ctx.q).map(k => db.find('quotations', ctx.q[k]).total);
      return { ok: totals.join() === '36850000,38000000,36300000,37200000', detail: '4 báo giá: ' + totals.map(fmt).join(' · ') + ' ₫ (đã gồm phí giao hàng)' };
    });
    rec(4, 'Buyer thấy 4 báo giá đã nhận và 1 phản hồi đang chờ', () => {
      const r = db.rfqResponses(ctx.rfq);
      return { ok: r.invited === 5 && r.quoted === 4 && r.pending === 1, detail: 'Đã mời ' + r.invited + ' · Đã báo giá ' + r.quoted + ' · Chờ phản hồi ' + r.pending + ' (cập nhật tự động khi NCC gửi báo giá)' };
    });
    rec(5, 'Phân quyền: Supplier chỉ thấy báo giá của mình; Buyer khác không truy cập được', () => {
      const own = svc.listQuotations('U-D01', ctx.rfq);
      let other = false; try { svc.listQuotations('U-DV-APP', ctx.rfq); } catch (e) { other = true; }
      const buyer = svc.listQuotations(ctx.pur, ctx.rfq).length, admin = svc.listQuotations('U-ADMIN', ctx.rfq).length;
      return { ok: own.length === 1 && own[0].supplier_id === 'C-DEMO01' && other && buyer === 4 && admin === 4, detail: 'Demo Supplier 01 thấy ' + own.length + ' báo giá (của mình) · Buyer công ty khác bị chặn ✔ · Buyer sở hữu thấy ' + buyer + ' · Admin giám sát ' + admin };
    });
    rec(6, 'So sánh song song cùng số lượng & thông số — hệ thống không tự chọn nhà cung cấp rẻ nhất', () => {
      const c = db.compare(ctx.rfq);
      const lo = c.rows.find(r => r.flagLowest), rfq = db.find('rfqs', ctx.rfq);
      const noPO = !db.where('purchase_orders', p => p.rfq_id === ctx.rfq).length;
      const same = c.rows.every(r => r.coverage === 1);
      return { ok: c.rows.length === 4 && c.pending.length === 1 && lo.supplier.id === 'C-DEMO03' && noPO && rfq.status === 'open' && same, detail: '4 cột báo giá + 1 NCC chờ · giá thấp nhất: ' + lo.supplier.name + ' (' + fmt(lo.total) + ' ₫) nhưng giao 8 ngày & trả trước 50% → Buyer tự đánh giá; chưa có PO tự động ✔' };
    });
    rec(7, 'Chọn Supplier và tạo PO kế thừa thông tin báo giá', () => {
      ctx.po = svc.createPO(ctx.pur, ctx.rfq, ctx.q['U-D02'], '');
      const p = db.find('purchase_orders', ctx.po), pl = db.where('po_lines', l => l.po_id === ctx.po)[0];
      const others = db.where('quotations', x => x.rfq_id === ctx.rfq && x.id !== ctx.q['U-D02']).every(x => x.status === 'rejected');
      return { ok: p.supplier_id === 'C-DEMO02' && p.total === 38000000 && pl.qty === 1000 && pl.unit_price === 38000 && p.payment_terms === 'Net 15' && p.lead_days === 3 && others, detail: ctx.po + ' · ' + db.name(p.supplier_id) + ' · 1.000 × 38.000 = ' + fmt(p.total) + ' ₫ · Net 15 · giao 3 ngày · 3 báo giá còn lại được thông báo' };
    });
    rec(8, 'PO → phê duyệt → giao hàng → GRN (950) → Hóa đơn (1.000) → Discrepancy → sửa → Verified', () => {
      svc.approvePO('U-TT-APP', ctx.po, ''); svc.ackPO('U-D02', ctx.po, true, '');
      const pl = db.where('po_lines', l => l.po_id === ctx.po)[0];
      const dlv = svc.createDelivery('U-D02', ctx.po, { lines: [{ po_line_id: pl.id, qty: 1000 }] });
      svc.createGRN('U-TT-RCV', ctx.po, { delivery_id: dlv, lines: [{ po_line_id: pl.id, qty_received: 1000, qty_accepted: 950, reject_reason: '50 đôi lỗi' }] });
      const inv = svc.submitInvoice('U-D02', ctx.po, { invoice_no: 'DEMO02-E2E-1', lines: [{ po_line_id: pl.id, qty: 1000, unit_price: 38000 }] });
      const s1 = db.find('invoices', inv).status, cs = db.where('discrepancy_cases', c => c.invoice_id === inv)[0];
      const il = db.where('invoice_lines', l => l.invoice_id === inv)[0];
      svc.reviseInvoice('U-D02', inv, { reason: 'Điều chỉnh theo GRN 950', lines: [{ id: il.id, qty: 950, unit_price: 38000 }] });
      const i2 = db.find('invoices', inv);
      return { ok: s1 === 'discrepancy' && !!cs && i2.status === 'verified' && i2.total === 36100000, detail: 'Hóa đơn 1.000 vs GRN 950 → Discrepancy (' + cs.id + ') → NCC sửa còn 950 → tự đối chiếu lại → Verified · ' + fmt(i2.total) + ' ₫' };
    });
    return { steps: steps, ok: steps.every(s => s.ok) };
  }

  const api = { run: run, runMulti: runMulti };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SupplyLinkAcceptance = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
