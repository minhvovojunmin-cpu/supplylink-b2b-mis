// Run: node tests/e2e.test.js
const SL = require('../assets/supplylink-db.js');
const Seed = require('../assets/supplylink-seed.js');
const Acc = require('../assets/supplylink-acceptance.js');

const db = SL.create({ storage: 'memory' });
Seed.run(db);

let fail = 0;
const t = (name, cond, extra) => { if (!cond) { fail++; console.log('  ✗', name, extra || ''); } else console.log('  ✓', name); };

console.log('\n== Seed integrity ==');
t('companies', db.all('companies').length >= 11);
t('seeded RFQs', db.all('rfqs').length >= 17, db.all('rfqs').length);
const cnt = k => db.all(k).length;
console.log('   rows:', ['rfqs', 'quotations', 'purchase_orders', 'grns', 'invoices', 'matching_runs', 'discrepancy_cases', 'payments', 'audit_log', 'notifications'].map(k => k + '=' + cnt(k)).join(' '));
const byStatus = k => db.all(k).reduce((m, r) => (m[r.status] = (m[r.status] || 0) + 1, m), {});
console.log('   PO:', JSON.stringify(byStatus('purchase_orders')));
console.log('   INV:', JSON.stringify(byStatus('invoices')));
console.log('   CASE:', JSON.stringify(byStatus('discrepancy_cases')));
t('has open discrepancy case', db.where('discrepancy_cases', c => c.status === 'open').length >= 1);
t('has pending_review invoice', db.where('invoices', i => i.status === 'pending_review').length >= 1);
t('has verified invoice', db.where('invoices', i => i.status === 'verified').length >= 1);
t('paid invoices have payments', db.where('invoices', i => i.status === 'paid').every(i => db.where('payments', p => p.invoice_id === i.id && p.status === 'paid').length === 1));

console.log('\n== Three-way matching core ==');
const m1 = SL.evaluateMatch({ poExists: true, poApproved: true, hasGrn: true, supplierPo: 'S', supplierInv: 'S', supplierGrn: ['S'], tolPct: 0.5, lines: [{ name: 'X', known: true, ordered: 1000, price: 100000, accepted: 950, prior: 0, invQty: 1000, invPrice: 100000 }] });
t('overbill → discrepancy', m1.result === 'discrepancy' && m1.issues[0].variance === 50);
const m2 = SL.evaluateMatch({ poExists: true, poApproved: true, hasGrn: false, supplierPo: 'S', supplierInv: 'S', supplierGrn: [], tolPct: 0.5, lines: [{ name: 'X', known: true, ordered: 1000, price: 100000, accepted: 0, prior: 0, invQty: 500, invPrice: 100000 }] });
t('no GRN → pending_review (never matched)', m2.result === 'pending_review');
const m3 = SL.evaluateMatch({ poExists: true, poApproved: true, hasGrn: true, supplierPo: 'S', supplierInv: 'S', supplierGrn: ['S'], tolPct: 0.5, lines: [{ name: 'X', known: true, ordered: 1000, price: 100000, accepted: 950, prior: 0, invQty: 950, invPrice: 100000 }] });
t('exact → verified', m3.result === 'verified');
const m4 = SL.evaluateMatch({ poExists: true, poApproved: true, hasGrn: true, supplierPo: 'S', supplierInv: 'S', supplierGrn: ['S'], tolPct: 0.5, lines: [{ name: 'X', known: true, ordered: 1000, price: 100000, accepted: 950, prior: 0, invQty: 950, invPrice: 100400 }] });
t('price within 0.5% → verified', m4.result === 'verified');
const m5 = SL.evaluateMatch({ poExists: true, poApproved: true, hasGrn: true, supplierPo: 'S', supplierInv: 'S', supplierGrn: ['S'], tolPct: 0.5, lines: [{ name: 'X', known: true, ordered: 1000, price: 100000, accepted: 950, prior: 0, invQty: 950, invPrice: 105000 }] });
t('price +5% → discrepancy PRICE_VARIANCE', m5.result === 'discrepancy' && m5.issues[0].code === 'PRICE_VARIANCE');
const m6 = SL.evaluateMatch({ poExists: true, poApproved: true, hasGrn: true, supplierPo: 'S', supplierInv: 'OTHER', supplierGrn: ['S'], tolPct: 0.5, lines: [{ name: 'X', known: true, ordered: 1000, price: 100000, accepted: 950, prior: 0, invQty: 950, invPrice: 100000 }] });
t('supplier mismatch → discrepancy owner platform', m6.result === 'discrepancy' && m6.issues[0].owner === 'platform');
const m7 = SL.evaluateMatch({ poExists: true, poApproved: true, hasGrn: true, supplierPo: 'S', supplierInv: 'S', supplierGrn: ['S'], tolPct: 0.5, lines: [{ name: 'Z', known: false, ordered: 0, price: 0, accepted: 0, prior: 0, invQty: 10, invPrice: 1 }] });
t('unknown product → discrepancy', m7.result === 'discrepancy' && m7.issues[0].code === 'PRODUCT_MISMATCH');

console.log('\n== Acceptance scenario (brief §5) on seeded DB ==');
const res = Acc.run(db);
res.steps.forEach(s => { console.log((s.ok ? '  ✓ ' : '  ✗ ') + s.n + '. ' + s.title + '\n       ' + s.detail); if (!s.ok) fail++; });

console.log('\n== Multi-supplier scenario (Supplier Discovery → 4/5 quotations → PO → 3-way match) ==');
const res2 = Acc.runMulti(db);
res2.steps.forEach(s => { console.log((s.ok ? '  ✓ ' : '  ✗ ') + s.n + '. ' + s.title + '\n       ' + s.detail); if (!s.ok) fail++; });
const demo = db.rfqResponses('RFQ-2026-001');
t('seeded demo RFQ-2026-001: 5 invited / 4 quoted / 1 pending', demo.invited === 5 && demo.quoted === 4 && demo.pending === 1, JSON.stringify(demo));
t('Demo Supplier 05 has no invented score', db.supplierStats('C-DEMO05').score === null);

console.log('\n== Permissions & integrity ==');
const thr = (name, fn) => { try { fn(); fail++; console.log('  ✗', name, '(không bị chặn)'); } catch (e) { console.log('  ✓', name, '→', e.message); } };
thr('supplier cannot create RFQ', () => db.svc.createRFQ('U-ML', { title: 'x', category_id: 'cat-mro', deadline: '2099-01-01', lines: [{ product_name: 'a', qty: 1, unit: 'c' }] }));
thr('buyer of other company cannot approve PO', () => { const po = db.where('purchase_orders', p => p.status === 'pending_approval' && p.buyer_id === 'C-TANTHINH')[0]; db.svc.approvePO('U-DV-APP', po.id, ''); });
thr('purchaser cannot approve PO', () => { const po = db.where('purchase_orders', p => p.status === 'pending_approval' && p.buyer_id === 'C-TANTHINH')[0]; db.svc.approvePO('U-TT-PUR', po.id, ''); });
thr('pending company cannot create RFQ', () => db.svc.createRFQ('U-PM-APP', { title: 'x', category_id: 'cat-mro', deadline: '2099-01-01', lines: [{ product_name: 'a', qty: 1, unit: 'c' }] }));
thr('pay invoice in discrepancy', () => { const i = db.where('invoices', x => x.status === 'discrepancy')[0]; db.svc.recordPayment('U-TT-APP', i.id, {}); });
thr('supplier cannot revise another supplier invoice', () => { const i = db.where('invoices', x => x.status === 'discrepancy')[0]; const il = db.where('invoice_lines', l => l.invoice_id === i.id)[0]; db.svc.reviseInvoice('U-DP', i.id, { reason: 'x', lines: [{ id: il.id, qty: 1, unit_price: 1 }] }); });
thr('revise invoice without reason', () => { const i = db.where('invoices', x => x.status === 'discrepancy')[0]; const il = db.where('invoice_lines', l => l.invoice_id === i.id)[0]; db.svc.reviseInvoice(db.where('users', u => u.company_id === i.supplier_id)[0].id, i.id, { reason: '', lines: [{ id: il.id, qty: 1, unit_price: 1 }] }); });
thr('GRN over ordered quantity', () => { const po = db.where('purchase_orders', p => p.status === 'in_delivery')[0]; const pl = db.where('po_lines', l => l.po_id === po.id)[0]; db.svc.createGRN('U-TT-RCV', po.id, { lines: [{ po_line_id: pl.id, qty_received: pl.qty + 1, qty_accepted: pl.qty + 1 }] }); });
thr('FK violation on insert (grn → missing PO)', () => db.tx(() => db.insert('grns', { id: 'GRN-X', po_id: 'PO-NOT-EXIST', version: 1 })));
thr('admin cannot amend PO', () => { const po = db.where('purchase_orders', p => p.status === 'approved')[0]; db.svc.amendPO('U-ADMIN', po.id, { reason: 'x', lines: [] }); });
thr('admin cannot revise GRN', () => { const g = db.all('grns')[0]; db.svc.reviseGRN('U-ADMIN', g.id, { reason: 'x', lines: [] }); });
thr('admin cannot revise invoice', () => { const i = db.where('invoices', x => x.status === 'discrepancy')[0]; db.svc.reviseInvoice('U-ADMIN', i.id, { reason: 'x', lines: [] }); });
thr('admin cannot resolve non-escalated supplier case', () => { const c = db.where('discrepancy_cases', x => x.status === 'open' && x.owner_role === 'supplier')[0]; db.svc.resolveEscalation('U-ADMIN', c.id, 'override_verify', 'test'); });
const mFeeOk = SL.evaluateMatch({ poExists: true, poApproved: true, hasGrn: true, supplierPo: 'S', supplierInv: 'S', supplierGrn: ['S'], tolPct: 0.5, poDeliveryFee: 350000, invDeliveryFee: 350000, lines: [{ name: 'Gloves', known: true, ordered: 1000, price: 36500, accepted: 1000, prior: 0, invQty: 1000, invPrice: 36500 }] });
t('PO + delivery fee matches when invoice matches PO fee', mFeeOk.result === 'verified' && mFeeOk.totals.invoiced === 36850000);
const mFeeBad = SL.evaluateMatch({ poExists: true, poApproved: true, hasGrn: true, supplierPo: 'S', supplierInv: 'S', supplierGrn: ['S'], tolPct: 0.5, poDeliveryFee: 350000, invDeliveryFee: 500000, lines: [{ name: 'Gloves', known: true, ordered: 1000, price: 36500, accepted: 1000, prior: 0, invQty: 1000, invPrice: 36500 }] });
t('excess delivery fee triggers DELIVERY_FEE_VARIANCE', mFeeBad.result === 'discrepancy' && mFeeBad.issues[0].code === 'DELIVERY_FEE_VARIANCE');
const openCase = db.where('discrepancy_cases', c => c.status === 'open' && c.supplier_id === 'C-SAFETY')[0];
db.svc.addCaseNote('U-SF', openCase.id, 'NCC đã gọi xác nhận với kho Buyer về số lượng thực nhận 950 đôi.');
db.svc.addCaseNote('U-TT-APP', openCase.id, 'Buyer đồng ý phương án NCC xuất lại hóa đơn 950 đôi.');
const negEvs = db.where('case_events', e => e.case_id === openCase.id && e.type === 'negotiation');
t('supplier & buyer can log negotiation notes on discrepancy case', negEvs.length === 2);
// Atomicity
const before = JSON.stringify(db.all('rfqs').length);
try { db.svc.createRFQ('U-TT-PUR', { title: 'Rollback test', category_id: 'cat-mro', deadline: '2099-01-01', lines: [{ product_name: 'a', qty: 1, unit: 'c' }], invite_ids: ['C-BAOAN'] }); } catch (e) { /* expected: unverified supplier */ }
t('failed transaction leaves no partial rows', JSON.stringify(db.all('rfqs').length) === before);
t('audit log is append-only API (no update/delete service)', !db.svc.deleteAudit && !db.svc.updateAudit);

console.log(fail ? '\nFAILED: ' + fail : '\nALL PASSED');
process.exit(fail ? 1 : 0);
