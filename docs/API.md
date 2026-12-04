# SupplyLink B2B — Backend REST API & Database Specification

Đặc tả này ánh xạ trực tiếp từ tầng service trong `assets/supplylink-db.js` để đội ngũ IT triển khai trên Backend thực tế (Node.js / Python / Java + PostgreSQL).

## 1. Quy tắc dữ liệu & Bảo toàn toàn vẹn (Appendix D4)

1. **Referential Integrity:** Toàn bộ bảng con bắt buộc kiểm tra khóa ngoại (`rfq_lines.rfq_id`, `po_lines.po_id`, `grn_lines.grn_id`, `invoice_lines.invoice_id`, ...).
2. **Atomic Transactions:** Mọi thao tác tạo/chỉnh sửa chứng từ phải nằm trong database transaction (`BEGIN ... COMMIT / ROLLBACK`).
3. **Separation of Duties (RBAC):**
   - Người tạo PO (`buyer_purchaser`) không thể tự phê duyệt PO đó (`approved_by != created_by`).
   - Supplier chỉ được sửa `invoices` thuộc `company_id` của mình; Buyer Approver sửa `purchase_orders`; Buyer Receiving/Approver sửa `grns`.
4. **Append-only Audit & Version Control:** Mọi chỉnh sửa PO / GRN / Quotation / Invoice bắt buộc ghi nhận `reason`, tạo phiên bản mới (`version + 1`), lưu `before/after` vào `revisions` và nối tiếp vào `audit_log` (không có API `PUT`/`DELETE` trên `audit_log`).
5. **Payment Gate:** Chỉ hóa đơn ở trạng thái `verified` (hoặc `payment_authorized`) mới được phép gọi endpoint thanh toán. Hóa đơn thiếu GRN luôn dừng ở `pending_review`.

## 2. Danh sách Endpoints (REST API)

| Nhóm | Method & Path | Service tương ứng (`supplylink-db.js`) |
| :--- | :--- | :--- |
| Auth & Onboarding | `POST /api/auth/login` | `svc.login(email, password)` |
| Auth & Onboarding | `POST /api/companies/register` | `svc.registerBusiness(payload)` |
| Admin Verification | `POST /api/admin/companies/:id/verify` | `svc.verifyCompany(actor, id, decision, note)` |
| Catalogue | `PUT /api/supplier/products/:id?` | `svc.saveProduct(actor, payload)` |
| RFQ | `POST /api/rfqs` | `svc.createRFQ(actor, payload, publish)` |
| RFQ | `POST /api/rfqs/:id/quotations` | `svc.submitQuotation(actor, rfqId, payload)` |
| DSS Comparison | `GET /api/rfqs/:id/compare?price=50&lead=25&perf=25` | `db.compare(rfqId, weights)` |
| Purchase Order | `POST /api/rfqs/:id/award` | `svc.createPO(actor, rfqId, quotationId, note)` |
| Purchase Order | `POST /api/pos/:id/approve` / `reject` | `svc.approvePO` / `svc.rejectPO` |
| Purchase Order | `PATCH /api/pos/:id` | `svc.amendPO(actor, poId, payload)` (tự động re-match) |
| Supplier Ack | `POST /api/pos/:id/ack` | `svc.ackPO(actor, poId, accept, note)` |
| Delivery & GRN | `POST /api/pos/:id/deliveries` | `svc.createDelivery(actor, poId, payload)` |
| Delivery & GRN | `POST /api/pos/:id/grns` / `PATCH /api/grns/:id` | `svc.createGRN` / `svc.reviseGRN` (tự động re-match) |
| Invoice & Matching | `POST /api/pos/:id/invoices` / `PATCH /api/invoices/:id` | `svc.submitInvoice` / `svc.reviseInvoice` (tự động re-match) |
| Matching Engine | `POST /api/invoices/:id/match` | `svc.rematch(actor, invId)` |
| Discrepancy Case | `POST /api/cases/:id/dispute-grn` / `return` / `escalate` / `resolve` | `svc.disputeGRN`, `returnCase`, `escalateCase`, `resolveEscalation` |
| Payment & Fee | `POST /api/invoices/:id/authorize-payment` / `pay` | `svc.authorizePayment` / `svc.recordPayment` |
| Audit & Reports | `GET /api/admin/audit` | Đọc `audit_log` (chỉ đọc, không sửa/xóa) |
