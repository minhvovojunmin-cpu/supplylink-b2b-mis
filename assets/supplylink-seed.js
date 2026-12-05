/* SupplyLink B2B — demo seed data (generated through the real service API) */
(function (root) {
  'use strict';

  function run(db) {
    if (db.isSeeded()) return;
    const svc = db.svc;
    const hash = db.hash;
    const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    const ts = n => new Date(Date.now() - n * 864e5).toISOString();

    db.tx(() => {
      db.all('categories').push(
        { id: 'cat-mro', name: 'MRO – Vật tư bảo trì', icon: 'wrench', desc: 'Dầu mỡ, vòng bi, dây curoa, keo, hóa chất bảo trì' },
        { id: 'cat-pack', name: 'Bao bì đóng gói', icon: 'box', desc: 'Thùng carton, băng keo, màng PE, dây đai, pallet' },
        { id: 'cat-ppe', name: 'PPE – Bảo hộ lao động', icon: 'shield', desc: 'Găng tay, kính, khẩu trang, giày, mũ bảo hộ' },
        { id: 'cat-tools', name: 'Dụng cụ công nghiệp', icon: 'tool', desc: 'Dụng cụ cầm tay, đo lường, máy mài/khoan tiêu chuẩn' }
      );

      const co = (id, type, name, tax, city, addr, contact, email, phone, status, cats, extra) => db.all('companies').push(Object.assign({
        id: id, type: type, name: name, tax_code: tax, city: city, address: addr, contact_name: contact, email: email, phone: phone, status: status,
        verified_at: status === 'verified' ? ts(200) : null, premium: false, categories: cats, created_at: ts(210), industry: '', description: '', delivery_area: 'TP.HCM & các KCN lân cận', demo: false
      }, extra || {}));
      co('C-PLATFORM', 'platform', 'SupplyLink Platform', '0312345678', 'TP. Hồ Chí Minh', '12 Nguyễn Huệ, Quận 1', 'Platform Manager', 'admin@supplylink.vn', '028 3822 0000', 'verified', []);
      co('C-TANTHINH', 'buyer', 'Công ty CP Cơ khí Tân Thịnh', '0301234501', 'Bình Dương', 'KCN VSIP 1, Thuận An', 'Nguyễn Minh Anh', 'purchaser@tanthinh.vn', '0274 3756 111', 'verified', [], { industry: 'Cơ khí chế tạo', description: 'Gia công cơ khí chính xác, 320 nhân sự.' });
      co('C-DAIVIET', 'buyer', 'Công ty TNHH Nhựa Đại Việt', '0301234502', 'TP. Hồ Chí Minh', 'KCN Tân Tạo, Bình Tân', 'Phạm Quang Huy', 'purchaser@daiviet.vn', '028 3756 2222', 'verified', [], { industry: 'Nhựa kỹ thuật', description: 'Sản xuất nhựa kỹ thuật & bao bì nhựa.' });
      co('C-SAIGONXANH', 'buyer', 'Công ty TNHH Dệt may Sài Gòn Xanh', '0301234503', 'Đồng Nai', 'KCN Long Thành', 'Võ Thị Lan', 'purchaser@sgxanh.vn', '0251 3514 333', 'verified', [], { industry: 'Dệt may', description: 'Dệt may xuất khẩu, 850 nhân sự.' });
      co('C-PHUMY', 'buyer', 'Công ty TNHH Điện tử Phú Mỹ', '0301234504', 'Bà Rịa – Vũng Tàu', 'KCN Phú Mỹ 1', 'Đặng Hoàng Nam', 'nam@phumy-electronics.vn', '0254 3922 444', 'pending', [], { industry: 'Điện tử', created_at: ts(1) });
      co('C-MINHLONG', 'supplier', 'Minh Long Industrial Supply', '0309876501', 'TP. Hồ Chí Minh', '45 Lũy Bán Bích, Tân Phú', 'Trần Văn Long', 'sales@minhlong.vn', '028 3815 5551', 'verified', ['cat-mro', 'cat-tools'], { premium: true, description: 'Nhà phân phối vật tư MRO & dụng cụ, 12 năm kinh nghiệm, kho 2.000 m².' });
      co('C-HOANGGIA', 'supplier', 'Hoàng Gia Packaging', '0309876502', 'Bình Dương', 'Đường DT743, Dĩ An', 'Lê Hoàng Gia', 'sales@hoanggia.vn', '0274 3730 552', 'verified', ['cat-pack'], { premium: true, description: 'Sản xuất thùng carton, màng PE, băng keo – giao hàng 48 giờ khu vực phía Nam.' });
      co('C-SAFETY', 'supplier', 'Safety First Vietnam', '0309876503', 'TP. Hồ Chí Minh', '210 Quang Trung, Gò Vấp', 'Ngô Thanh Tùng', 'sales@safetyfirst.vn', '028 3894 5553', 'verified', ['cat-ppe'], { description: 'Chuyên PPE nhập khẩu chính hãng (3M, Honeywell), có đầy đủ CO/CQ.' });
      co('C-DAIPHAT', 'supplier', 'Đại Phát Tools & Hardware', '0309876504', 'TP. Hồ Chí Minh', '88 Hậu Giang, Quận 6', 'Huỳnh Đại Phát', 'sales@daiphat.vn', '028 3855 5554', 'verified', ['cat-tools', 'cat-mro', 'cat-ppe'], { description: 'Dụng cụ cầm tay, thiết bị đo, vật tư bảo trì tổng hợp.' });
      co('C-PHUONGNAM', 'supplier', 'Phương Nam Packaging & Pallets', '0309876505', 'Long An', 'KCN Hải Sơn, Đức Hòa', 'Mai Phương Nam', 'sales@phuongnam.vn', '0272 3770 555', 'verified', ['cat-pack'], { description: 'Pallet gỗ/nhựa, thùng carton, màng co.' });
      co('C-BAOAN', 'supplier', 'Bảo An PPE Co., Ltd', '0309876506', 'TP. Hồ Chí Minh', '17 Tô Ký, Quận 12', 'Châu Bảo An', 'info@baoan-ppe.vn', '028 3715 5556', 'pending', ['cat-ppe'], { created_at: ts(2) });
      // ---- 5 clearly-labelled DEMONSTRATION suppliers for RFQ-2026-001 (illustrative, not real offers) ----
      const dsup = [
        ['C-DEMO01', 'Demo Supplier 01', '0319900001', 'TP. Hồ Chí Minh', 'Quận Tân Bình (dữ liệu demo)', 'sales@demo01.supplylink.demo', 'TP.HCM, Bình Dương, Đồng Nai', 'Nhà phân phối PPE nhập khẩu – dữ liệu minh họa.', 'U-D01'],
        ['C-DEMO02', 'Demo Supplier 02', '0319900002', 'Bình Dương', 'Thuận An (dữ liệu demo)', 'sales@demo02.supplylink.demo', 'Toàn miền Nam – giao nhanh 3 ngày', 'Kho PPE khu vực Bình Dương – dữ liệu minh họa.', 'U-D02'],
        ['C-DEMO03', 'Demo Supplier 03', '0319900003', 'Long An', 'Đức Hòa (dữ liệu demo)', 'sales@demo03.supplylink.demo', 'Long An, TP.HCM (giao theo xe tải)', 'Nhà sản xuất găng tay quy mô vừa – dữ liệu minh họa.', 'U-D03'],
        ['C-DEMO04', 'Demo Supplier 04', '0319900004', 'Đồng Nai', 'Biên Hòa (dữ liệu demo)', 'sales@demo04.supplylink.demo', 'Đồng Nai, TP.HCM, Bình Dương', 'Nhà phân phối vật tư bảo hộ – dữ liệu minh họa.', 'U-D04'],
        ['C-DEMO05', 'Demo Supplier 05', '0319900005', 'TP. Hồ Chí Minh', 'Quận 12 (dữ liệu demo)', 'sales@demo05.supplylink.demo', 'TP.HCM', 'Nhà cung cấp mới đăng ký – chưa có lịch sử giao dịch trên nền tảng.', 'U-D05']
      ];
      dsup.forEach((s, i) => co(s[0], 'supplier', s[1], s[2], s[3], s[4], 'Đại diện ' + s[1], s[5], '0900 000 00' + (i + 1), 'verified', ['cat-ppe'], { demo: true, delivery_area: s[6], description: s[7], created_at: ts(i === 4 ? 4 : 190), verified_at: ts(i === 4 ? 3 : 180) }));

      const U = (id, cid, name, email, role) => db.all('users').push({ id: id, company_id: cid, name: name, email: email, password_hash: hash('demo123'), role: role, status: 'active', created_at: ts(200) });
      U('U-ADMIN', 'C-PLATFORM', 'Hà Thu Trang', 'admin@supplylink.vn', 'admin');
      U('U-TT-PUR', 'C-TANTHINH', 'Nguyễn Minh Anh', 'purchaser@tanthinh.vn', 'buyer_purchaser');
      U('U-TT-APP', 'C-TANTHINH', 'Trần Quốc Bảo', 'manager@tanthinh.vn', 'buyer_approver');
      U('U-TT-RCV', 'C-TANTHINH', 'Lê Thị Hoa', 'warehouse@tanthinh.vn', 'buyer_receiving');
      U('U-DV-PUR', 'C-DAIVIET', 'Phạm Quang Huy', 'purchaser@daiviet.vn', 'buyer_purchaser');
      U('U-DV-APP', 'C-DAIVIET', 'Đỗ Thanh Hải', 'manager@daiviet.vn', 'buyer_approver');
      U('U-DV-RCV', 'C-DAIVIET', 'Bùi Văn Kho', 'warehouse@daiviet.vn', 'buyer_receiving');
      U('U-SX-PUR', 'C-SAIGONXANH', 'Võ Thị Lan', 'purchaser@sgxanh.vn', 'buyer_purchaser');
      U('U-SX-APP', 'C-SAIGONXANH', 'Nguyễn Hữu Tín', 'manager@sgxanh.vn', 'buyer_approver');
      U('U-SX-RCV', 'C-SAIGONXANH', 'Trương Mỹ Dung', 'warehouse@sgxanh.vn', 'buyer_receiving');
      U('U-PM-APP', 'C-PHUMY', 'Đặng Hoàng Nam', 'nam@phumy-electronics.vn', 'buyer_approver');
      U('U-ML', 'C-MINHLONG', 'Trần Văn Long', 'sales@minhlong.vn', 'supplier_sales');
      U('U-HG', 'C-HOANGGIA', 'Lê Hoàng Gia', 'sales@hoanggia.vn', 'supplier_sales');
      U('U-SF', 'C-SAFETY', 'Ngô Thanh Tùng', 'sales@safetyfirst.vn', 'supplier_sales');
      U('U-DP', 'C-DAIPHAT', 'Huỳnh Đại Phát', 'sales@daiphat.vn', 'supplier_sales');
      U('U-PN', 'C-PHUONGNAM', 'Mai Phương Nam', 'sales@phuongnam.vn', 'supplier_sales');
      U('U-BA', 'C-BAOAN', 'Châu Bảo An', 'info@baoan-ppe.vn', 'supplier_sales');
      dsup.forEach((s, i) => U(s[8], s[0], 'Đại diện ' + s[1], s[5], 'supplier_sales'));

      // ---- product catalogue ----
      const P = {};
      let pn = 0;
      const prod = (sup, cat, sku, name, spec, unit, price, moq, lead) => {
        const id = 'P-' + String(++pn).padStart(4, '0');
        const p = { id: id, supplier_id: sup, category_id: cat, sku: sku, name: name, spec: spec, unit: unit, unit_price: price, moq: moq, lead_days: lead, active: true };
        db.all('products').push(p); if (!P[sku]) P[sku] = p;
      };
      prod('C-MINHLONG', 'cat-mro', 'DAU-HTL-20', 'Dầu thủy lực ISO VG46 (thùng 20L)', 'ISO VG46, chống mài mòn', 'thùng', 2150000, 4, 3);
      prod('C-MINHLONG', 'cat-mro', 'VONGBI-6205', 'Vòng bi 6205-2RS', 'Ø25×52×15 mm, kín 2 phía', 'cái', 38000, 50, 2);
      prod('C-MINHLONG', 'cat-mro', 'DAUCURO-B', 'Dây curoa chữ B', 'B-64, cao su chịu nhiệt', 'sợi', 96000, 20, 3);
      prod('C-MINHLONG', 'cat-mro', 'KEO-KHOA', 'Keo khóa ren Loctite 243', '50 ml, cường độ trung bình', 'chai', 285000, 12, 3);
      prod('C-MINHLONG', 'cat-mro', 'XITRONG-WD', 'Bình xịt chống gỉ WD-40', '412 ml', 'bình', 78000, 24, 2);
      prod('C-MINHLONG', 'cat-tools', 'CAPDT-150', 'Thước cặp điện tử 150 mm', 'Sai số ±0.02 mm, IP54', 'cái', 690000, 5, 4);
      prod('C-MINHLONG', 'cat-tools', 'MOLET-12', 'Mỏ lết 12 inch', 'Thép Cr-V, mạ crôm', 'cái', 165000, 10, 2);
      prod('C-DAIPHAT', 'cat-tools', 'CAPDT-150', 'Thước cặp điện tử 150 mm', 'Sai số ±0.02 mm', 'cái', 675000, 5, 5);
      prod('C-DAIPHAT', 'cat-tools', 'MAYMAI-100', 'Máy mài góc 100 mm 850W', '850W, 11.000 vòng/phút', 'cái', 1250000, 5, 4);
      prod('C-DAIPHAT', 'cat-tools', 'BOLUC-9', 'Bộ lục giác 9 chi tiết', 'Hệ mét 1.5–10 mm', 'bộ', 125000, 10, 3);
      prod('C-DAIPHAT', 'cat-mro', 'DAU-HTL-20', 'Dầu thủy lực ISO VG46 (thùng 20L)', 'ISO VG46', 'thùng', 2240000, 4, 5);
      prod('C-DAIPHAT', 'cat-mro', 'KEO-KHOA', 'Keo khóa ren 243 (tương đương)', '50 ml', 'chai', 265000, 12, 4);
      prod('C-DAIPHAT', 'cat-mro', 'XITRONG-WD', 'Bình xịt chống gỉ đa năng', '400 ml', 'bình', 72000, 24, 3);
      prod('C-DAIPHAT', 'cat-ppe', 'G-CUT5', 'Găng tay chống cắt cấp 5', 'HPPE, phủ PU, size M–XL', 'đôi', 47000, 100, 4);
      prod('C-DAIPHAT', 'cat-ppe', 'KINH-01', 'Kính bảo hộ chống trầy', 'Polycarbonate, chống UV', 'cái', 38000, 50, 4);
      prod('C-HOANGGIA', 'cat-pack', 'CARTON-5L', 'Thùng carton 5 lớp 40×30×30', 'Sóng BC, chịu tải 20 kg', 'thùng', 8500, 1000, 7);
      prod('C-HOANGGIA', 'cat-pack', 'BANGKEO-48', 'Băng keo OPP 48 mm × 100 yard', 'Trong suốt, 45 micron', 'cuộn', 21000, 200, 4);
      prod('C-HOANGGIA', 'cat-pack', 'MANGPE-500', 'Màng PE co quấn pallet 500 mm', '17 micron, 2.5 kg/cuộn', 'cuộn', 92000, 50, 5);
      prod('C-HOANGGIA', 'cat-pack', 'DAYDAI-PP', 'Dây đai nhựa PP 12 mm', 'Cuộn 10 kg', 'cuộn', 310000, 20, 4);
      prod('C-PHUONGNAM', 'cat-pack', 'CARTON-5L', 'Thùng carton 5 lớp 40×30×30', 'Sóng BC', 'thùng', 8200, 2000, 10);
      prod('C-PHUONGNAM', 'cat-pack', 'BANGKEO-48', 'Băng keo OPP 48 mm × 100 yard', '45 micron', 'cuộn', 20500, 300, 5);
      prod('C-PHUONGNAM', 'cat-pack', 'PALLET-NHUA', 'Pallet nhựa 1100×1100', 'Tải trọng động 1 tấn', 'cái', 420000, 20, 7);
      prod('C-PHUONGNAM', 'cat-pack', 'MANGPE-500', 'Màng PE co quấn pallet 500 mm', '17 micron', 'cuộn', 89000, 100, 6);
      prod('C-SAFETY', 'cat-ppe', 'G-CUT5', 'Găng tay chống cắt cấp 5 (Honeywell)', 'HPPE phủ PU, size M–XL', 'đôi', 45000, 100, 3);
      prod('C-SAFETY', 'cat-ppe', 'KINH-01', 'Kính bảo hộ chống trầy 3M', 'PC, chống sương mù', 'cái', 42000, 50, 3);
      prod('C-SAFETY', 'cat-ppe', 'N95-01', 'Khẩu trang N95 (hộp 20)', 'FFP2/N95, có van', 'cái', 4500, 500, 3);
      prod('C-SAFETY', 'cat-ppe', 'NUTTAI-01', 'Nút tai chống ồn', 'SNR 32 dB', 'đôi', 6500, 200, 3);
      prod('C-SAFETY', 'cat-ppe', 'MUBH-ABS', 'Mũ bảo hộ ABS', 'Có lưới điều chỉnh', 'cái', 55000, 50, 4);
      prod('C-SAFETY', 'cat-ppe', 'GIAY-BH', 'Giày bảo hộ mũi thép', 'Chống đâm xuyên, size 38–44', 'đôi', 320000, 20, 5);
      db.all('products').push({ id: 'P-9999', supplier_id: 'C-BAOAN', category_id: 'cat-ppe', sku: 'BA-FACE', name: 'Tấm che mặt chống hóa chất', spec: 'PC trong suốt', unit: 'cái', unit_price: 68000, moq: 20, lead_days: 5, active: true });
      P['N95-01'].lead_days = 3;
      [[0, 36500, 500, 5], [1, 38000, 200, 3], [2, 35800, 1000, 8], [3, 37200, 500, 4], [4, 37000, 500, 5]].forEach(x => prod(dsup[x[0]][0], 'cat-ppe', 'GLOVE-NIT', 'Găng tay bảo hộ phủ Nitrile', 'Phủ Nitrile lòng bàn tay, size M–XL, đạt EN 388 (giá minh họa)', 'đôi', x[1], x[2], x[3]));
      db.all('categories'); // noop

      // seed counters so generated ids don't collide with fixed ones
      db.seedCounters && db.seedCounters();

      // ---- transaction flows through the real services ----
      const BUY = {
        tt: { co: 'C-TANTHINH', pur: 'U-TT-PUR', app: 'U-TT-APP', rcv: 'U-TT-RCV', addr: 'KCN VSIP 1, Thuận An, Bình Dương' },
        dv: { co: 'C-DAIVIET', pur: 'U-DV-PUR', app: 'U-DV-APP', rcv: 'U-DV-RCV', addr: 'KCN Tân Tạo, Bình Tân, TP.HCM' },
        sx: { co: 'C-SAIGONXANH', pur: 'U-SX-PUR', app: 'U-SX-APP', rcv: 'U-SX-RCV', addr: 'KCN Long Thành, Đồng Nai' }
      };
      const SUP = { ml: { co: 'C-MINHLONG', u: 'U-ML' }, hg: { co: 'C-HOANGGIA', u: 'U-HG' }, sf: { co: 'C-SAFETY', u: 'U-SF' }, dp: { co: 'C-DAIPHAT', u: 'U-DP' }, pn: { co: 'C-PHUONGNAM', u: 'U-PN' }, d1: { co: 'C-DEMO01', u: 'U-D01' }, d2: { co: 'C-DEMO02', u: 'U-D02' } };
      const ST = ['rfq', 'quoted', 'po', 'approved', 'accepted', 'delivery', 'grn', 'invoice', 'paid'];

      function flow(o) {
        const B = BUY[o.buyer], idx = ST.indexOf(o.stage);
        const at = (off, fn) => db.at(Math.max(0, o.d0 - off), fn);
        const win = o.sup[o.win || 0];
        let rfq, po, inv, qids = {}, dlv;
        at(0, () => {
          rfq = svc.createRFQ(B.pur, {
            title: o.title, category_id: o.cat, deadline: day(o.d0 - 4), delivery_date: day(o.d0 - (o.due || 8)), delivery_address: B.addr, notes: o.notes || '',
            lines: o.items.map(i => ({ product_name: P[i.sku].name, spec: P[i.sku].spec, qty: i.qty, unit: P[i.sku].unit, product_id: P[i.sku].id })), invite_ids: o.sup.map(s => SUP[s.k].co)
          });
        });
        if (idx < 1) return { rfq: rfq };
        const rl = db.where('rfq_lines', l => l.rfq_id === rfq);
        at(1, () => {
          o.sup.forEach(s => {
            qids[s.k] = svc.submitQuotation(SUP[s.k].u, rfq, {
              lead_days: s.lead, payment_terms: s.terms || 'Net 30', delivery_terms: 'Giao tại kho người mua', validity_date: day(o.d0 - 15), notes: s.notes || '',
              lines: rl.map((l, i) => ({ rfq_line_id: l.id, qty: l.qty, unit_price: Math.round(P[o.items[i].sku].unit_price * s.f / 50) * 50 }))
            });
          });
        });
        if (idx < 2) return { rfq: rfq };
        at(2, () => { po = svc.createPO(B.pur, rfq, qids[win.k], o.poNote || ''); });
        if (idx < 3) return { rfq: rfq, po: po };
        at(2, () => svc.approvePO(B.app, po, 'Phê duyệt theo kế hoạch mua sắm'));
        if (idx < 4) return { rfq: rfq, po: po };
        at(3, () => svc.ackPO(SUP[win.k].u, po, true, ''));
        if (idx < 5) return { rfq: rfq, po: po };
        const pl = db.where('po_lines', l => l.po_id === po);
        at(5, () => { dlv = svc.createDelivery(SUP[win.k].u, po, { carrier: o.carrier || 'Giao hàng nội bộ', tracking_no: 'VN' + Math.floor(Math.random() * 9e6 + 1e6), eta: day(o.d0 - 6), lines: pl.map(l => ({ po_line_id: l.id, qty: Math.round(l.qty * (o.ship || 1)) })) }); });
        if (idx < 6 && !o.skipGrn) return { rfq: rfq, po: po };
        let accQty = {};
        if (!o.skipGrn && idx >= 6) {
          at(6, () => {
            svc.createGRN(B.rcv, po, {
              delivery_id: dlv, note: o.grnNote || 'Kiểm đếm theo phiếu giao hàng', lines: pl.map(l => {
                const rc = Math.round(l.qty * (o.ship || 1)); const ac = Math.round(rc * (o.acc || 1)); accQty[l.id] = ac;
                return { po_line_id: l.id, qty_received: rc, qty_accepted: ac, reject_reason: ac < rc ? 'Hàng móp méo/không đạt kiểm tra' : '' };
              })
            });
          });
        }
        if (idx < 7) return { rfq: rfq, po: po };
        at(7, () => {
          inv = svc.submitInvoice(SUP[win.k].u, po, {
            invoice_no: o.invNo || ('HD' + Math.floor(Math.random() * 90000 + 10000)), issue_date: day(o.d0 - 7), due_date: day(o.d0 - 37),
            lines: pl.map(l => ({ po_line_id: l.id, qty: Math.round((accQty[l.id] != null ? accQty[l.id] : l.qty * (o.ship || 1)) * (o.invF || 1)), unit_price: Math.round(l.unit_price * (o.invPF || 1)) }))
          });
        });
        if (o.fix) {
          at(7.5, () => {
            const il = db.where('invoice_lines', l => l.invoice_id === inv);
            svc.reviseInvoice(SUP[win.k].u, inv, { reason: 'Điều chỉnh số lượng theo GRN đã xác nhận', lines: il.map(l => ({ id: l.id, qty: accQty[l.po_line_id], unit_price: db.find('po_lines', l.po_line_id).unit_price })) });
          });
        }
        if (idx < 8) return { rfq: rfq, po: po, inv: inv };
        at(9, () => svc.recordPayment(B.app, inv, { method: 'Chuyển khoản', reference: 'FT' + Math.floor(Math.random() * 9e9 + 1e9) }));
        if (o.rate) at(10, () => svc.rateSupplier(B.app, po, o.rate, o.rateNote || 'Giao hàng đúng hẹn, chứng từ đầy đủ.'));
        return { rfq: rfq, po: po, inv: inv };
      }

      // ===== RFQ-2026-001 — DEMONSTRATION RFQ: 5 suppliers invited, 4 quotations received, 1 pending =====
      // (illustrative prices, excl. VAT — demonstration data, not real supplier offers)
      db.at(3, () => {
        const rfq = svc.createRFQ('U-TT-PUR', {
          title: 'Găng tay bảo hộ phủ Nitrile – 1.000 đôi', category_id: 'cat-ppe', deadline: day(-7), delivery_date: day(-14), delivery_address: 'TP. Hồ Chí Minh',
          notes: 'RFQ MINH HỌA (dữ liệu demo). Yêu cầu và thông số giống hệt nhau cho cả 5 nhà cung cấp được mời. Giá chưa gồm VAT.',
          attachments: [{ name: 'Yeu-cau-ky-thuat-gang-tay-nitrile.pdf', size: 184320 }], demo: true,
          lines: [{ product_name: 'Găng tay bảo hộ phủ Nitrile', spec: 'Phủ Nitrile lòng bàn tay, size M–XL, đạt EN 388', qty: 1000, unit: 'đôi', product_id: P['GLOVE-NIT'].id }],
          invite_ids: dsup.map(s => s[0])
        });
        const line = db.where('rfq_lines', l => l.rfq_id === rfq)[0];
        const quotes = [
          [2.0, 'U-D01', 36500, 350000, false, 5, 'Net 30', 500, 'full', ''],
          [1.7, 'U-D02', 38000, 0, true, 3, 'Net 15', 200, 'full', ''],
          [1.2, 'U-D03', 35800, 500000, false, 8, '50% advance', 1000, 'partial', 'Đáp ứng size M–L; size XL giao đợt 2 — cần xác nhận mẫu.'],
          [0.6, 'U-D04', 37200, 0, true, 4, 'Net 30', 500, 'full', '']
        ];
        quotes.forEach(x => db.at(x[0], () => svc.submitQuotation(x[1], rfq, {
          lead_days: x[5], payment_terms: x[6], delivery_terms: 'Giao tại TP. Hồ Chí Minh', validity_date: day(-20), moq: x[7], delivery_fee: x[3], fee_included: x[4], demo: true,
          spec_status: x[8], spec_note: x[9], attachments: [{ name: 'Bao-gia-' + x[1] + '.pdf', size: 92160 }], notes: 'Báo giá minh họa, chưa gồm VAT.',
          lines: [{ rfq_line_id: line.id, qty: 1000, unit_price: x[2] }]
        })));
        svc.viewRFQ('U-D05', rfq);
      });

      // Verified history for Demo Supplier 01 & 02 (Demo Supplier 05 intentionally has NO history → no performance score)
      flow({ buyer: 'sx', cat: 'cat-ppe', stage: 'paid', d0: 90, title: 'Găng tay Nitrile đợt 1', items: [{ sku: 'GLOVE-NIT', qty: 2000 }], sup: [{ k: 'd1', f: 1, lead: 5 }, { k: 'sf', f: 1.1, lead: 4 }], rate: 4, rateNote: 'Giao đúng hẹn.' });
      flow({ buyer: 'dv', cat: 'cat-ppe', stage: 'paid', d0: 70, title: 'Găng tay Nitrile đợt 2', items: [{ sku: 'GLOVE-NIT', qty: 1500 }], sup: [{ k: 'd2', f: 1, lead: 3 }, { k: 'd1', f: 1.03, lead: 5 }], rate: 5, rateNote: 'Giao nhanh, chứng từ đầy đủ.' });

      // Historical, fully paid transactions (build revenue & supplier performance history)
      flow({ buyer: 'tt', cat: 'cat-ppe', stage: 'paid', d0: 168, title: 'Găng tay & kính bảo hộ Q2', items: [{ sku: 'G-CUT5', qty: 3000 }, { sku: 'KINH-01', qty: 800 }], sup: [{ k: 'sf', f: 1, lead: 5 }, { k: 'dp', f: 1.06, lead: 4 }], rate: 5 });
      flow({ buyer: 'dv', cat: 'cat-pack', stage: 'paid', d0: 142, title: 'Thùng carton & băng keo tháng 7', items: [{ sku: 'CARTON-5L', qty: 20000 }, { sku: 'BANGKEO-48', qty: 1500 }], sup: [{ k: 'hg', f: 1, lead: 7 }, { k: 'pn', f: 0.97, lead: 10 }], win: 1, due: 4, rate: 3, rateNote: 'Giao trễ 1 ngày nhưng chất lượng đạt.' });
      flow({ buyer: 'tt', cat: 'cat-mro', stage: 'paid', d0: 120, title: 'Dầu thủy lực & vòng bi bảo trì', items: [{ sku: 'DAU-HTL-20', qty: 60 }, { sku: 'VONGBI-6205', qty: 400 }], sup: [{ k: 'ml', f: 1, lead: 3 }, { k: 'dp', f: 1.04, lead: 5 }], rate: 5 });
      flow({ buyer: 'sx', cat: 'cat-ppe', stage: 'paid', d0: 98, title: 'Khẩu trang N95 & nút tai', items: [{ sku: 'N95-01', qty: 10000 }, { sku: 'NUTTAI-01', qty: 500 }, { sku: 'MUBH-ABS', qty: 300 }], sup: [{ k: 'sf', f: 1, lead: 3 }, { k: 'dp', f: 1.08, lead: 5 }], rate: 5 });
      flow({ buyer: 'dv', cat: 'cat-tools', stage: 'paid', d0: 77, title: 'Thước cặp & máy mài góc', items: [{ sku: 'CAPDT-150', qty: 40 }, { sku: 'MAYMAI-100', qty: 25 }], sup: [{ k: 'ml', f: 1, lead: 4 }, { k: 'dp', f: 0.98, lead: 5 }], win: 1, rate: 4 });
      flow({ buyer: 'tt', cat: 'cat-pack', stage: 'paid', d0: 60, title: 'Carton & màng PE đợt 9', items: [{ sku: 'CARTON-5L', qty: 15000 }, { sku: 'MANGPE-500', qty: 300 }, { sku: 'DAYDAI-PP', qty: 200 }], sup: [{ k: 'hg', f: 1, lead: 6 }, { k: 'pn', f: 1.02, lead: 8 }], rate: 4 });
      flow({ buyer: 'sx', cat: 'cat-mro', stage: 'paid', d0: 43, title: 'Keo khóa ren & chống gỉ', items: [{ sku: 'KEO-KHOA', qty: 300 }, { sku: 'XITRONG-WD', qty: 400 }, { sku: 'DAUCURO-B', qty: 150 }], sup: [{ k: 'ml', f: 1, lead: 3 }, { k: 'dp', f: 0.94, lead: 4 }], win: 1, rate: 4 });
      flow({ buyer: 'dv', cat: 'cat-ppe', stage: 'paid', d0: 28, title: 'Giày bảo hộ mũi thép', items: [{ sku: 'GIAY-BH', qty: 120 }], sup: [{ k: 'sf', f: 1, lead: 5 }, { k: 'dp', f: 1.1, lead: 6 }], rate: 5 });
      // A transaction that hit a discrepancy (GRN 4,000 of 4,200) and was fixed by the supplier, then paid
      flow({ buyer: 'tt', cat: 'cat-tools', stage: 'paid', d0: 17, title: 'Bộ lục giác & mỏ lết xưởng B', items: [{ sku: 'BOLUC-9', qty: 200 }, { sku: 'MOLET-12', qty: 150 }], sup: [{ k: 'ml', f: 1, lead: 3 }, { k: 'dp', f: 1.03, lead: 4 }], acc: 0.96, invF: 1.04166, fix: true, rate: 4, rateNote: 'Có sai lệch hóa đơn nhưng NCC xử lý nhanh.' });

      // Live transactions at different stages (for walkthrough demos)
      flow({ buyer: 'tt', cat: 'cat-pack', stage: 'quoted', d0: 2, title: 'Thùng carton & băng keo đợt 12', items: [{ sku: 'CARTON-5L', qty: 12000 }, { sku: 'BANGKEO-48', qty: 800 }], sup: [{ k: 'hg', f: 1, lead: 7, notes: 'Giá đã gồm vận chuyển nội thành' }, { k: 'pn', f: 0.96, lead: 11, notes: 'Giao theo đợt, tối thiểu 2.000 thùng/đợt' }], notes: 'Cần giao trước ngày 20, in logo 1 màu.' });
      flow({ buyer: 'tt', cat: 'cat-mro', stage: 'rfq', d0: 1, title: 'Vật tư bảo trì tháng 12', items: [{ sku: 'VONGBI-6205', qty: 300 }, { sku: 'DAUCURO-B', qty: 80 }, { sku: 'XITRONG-WD', qty: 200 }], sup: [{ k: 'ml', f: 1, lead: 3 }, { k: 'dp', f: 1, lead: 4 }] });
      flow({ buyer: 'tt', cat: 'cat-ppe', stage: 'po', d0: 4, title: 'Mũ & kính bảo hộ cho xưởng mới', items: [{ sku: 'MUBH-ABS', qty: 400 }, { sku: 'KINH-01', qty: 400 }], sup: [{ k: 'sf', f: 1, lead: 4 }, { k: 'dp', f: 1.05, lead: 5 }] });
      flow({ buyer: 'dv', cat: 'cat-mro', stage: 'approved', d0: 7, title: 'Dầu thủy lực cho dây chuyền ép', items: [{ sku: 'DAU-HTL-20', qty: 40 }], sup: [{ k: 'ml', f: 1, lead: 3 }, { k: 'dp', f: 1.04, lead: 5 }] });
      flow({ buyer: 'tt', cat: 'cat-tools', stage: 'delivery', d0: 11, title: 'Máy mài & thước cặp xưởng A', items: [{ sku: 'MAYMAI-100', qty: 30 }, { sku: 'CAPDT-150', qty: 20 }], sup: [{ k: 'dp', f: 1, lead: 4 }, { k: 'ml', f: 1.03, lead: 4 }] });
      // Brief's exact scenario: PO 1,000 · GRN 950 · invoice 1,000 -> Discrepancy
      flow({ buyer: 'tt', cat: 'cat-ppe', stage: 'invoice', d0: 13, title: 'Găng tay chống cắt – lô 1.000 đôi', items: [{ sku: 'G-CUT5', qty: 1000 }], sup: [{ k: 'sf', f: 1, lead: 3 }, { k: 'dp', f: 1.04, lead: 4 }], acc: 0.95, invF: 1.0526, invNo: 'SF-2026-0412' });
      flow({ buyer: 'tt', cat: 'cat-mro', stage: 'invoice', d0: 19, title: 'Keo khóa ren & xịt chống gỉ', items: [{ sku: 'KEO-KHOA', qty: 120 }, { sku: 'XITRONG-WD', qty: 240 }], sup: [{ k: 'ml', f: 1, lead: 3 }, { k: 'dp', f: 0.97, lead: 4 }], invNo: 'ML-26-1187' });
      flow({ buyer: 'dv', cat: 'cat-pack', stage: 'invoice', d0: 21, skipGrn: true, title: 'Màng PE & pallet nhựa', items: [{ sku: 'MANGPE-500', qty: 200 }, { sku: 'PALLET-NHUA', qty: 60 }], sup: [{ k: 'pn', f: 1, lead: 6 }, { k: 'hg', f: 1.03, lead: 6 }], invNo: 'PN-0932' });

      db.all('notifications').forEach(n => { /* seeded notifications stay unread for realism */ });
      db.settings(); // ensure settings
    });
    db.markSeeded();
  }

  const api = { run: run };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SupplyLinkSeed = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
