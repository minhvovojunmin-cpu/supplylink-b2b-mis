# SupplyLink B2B — Backend REST API & Database Specification

Đặc tả này ánh xạ trực tiếp từ tầng service trong `assets/supplylink-db.js` để đội ngũ IT triển khai trên Backend thực tế (Node.js / Python / Java + PostgreSQL).

## 1. Phân tách Dữ liệu Marketplace & Kho Giao dịch D1–D5

- **Marketplace Master Data (tách biệt với ERD Three-Way Matching):** `companies` (hồ sơ Buyer/Supplier, trạng thái xác minh, khu vực giao hàng), `categories`, `products` (danh mục sản phẩm, SKU, MOQ, lead time), `ratings`.
- **D1 – D2 (Sourcing):** `rfqs`, `rfq_lines`, `rfq_invites` (1 RFQ → N Suppliers), `quotations` (1 RFQ → N Quotations, kèm `moq`, `delivery_fee`, `fee_included`, `spec_status`, `spec_note`, `attachments`), `quotation_lines`, `revisions`.
- **D3 – D5 (PO, GRN, Three-Way Matching):** Giữ nguyên ERD 11 thực thể trong Báo cáo MIS (`purchase_orders`, `po_lines`, `grns`, `grn_lines`, `invoices`, `invoice_lines`, `matching_runs`, `discrepancy_cases`, `document_revisions`, `audit_log`).

## 2. Quy tắc Bảo toàn & Kiểm soát Truy cập (RBAC)

1. **Referential Integrity & Atomic Transactions:** Mọi bản ghi con kiểm tra khóa ngoại và bọc trong database transaction.
2. **Cách ly báo giá theo vai trò:**
   - Buyer chỉ xem được báo giá thuộc RFQ của chính doanh nghiệp mình (`rfq.buyer_id == user.company_id`).
   - Supplier chỉ xem và chỉnh sửa báo giá của chính công ty mình (`quotation.supplier_id == user.company_id`), tuyệt đối không truy cập giá của đối thủ.
   - Admin (Platform Manager) chỉ có quyền giám sát và xử lý tranh chấp đã chuyển cấp (`escalated`), **không có quyền tự ý sửa chứng từ giao dịch (RFQ, PO, GRN, Invoice)** của Buyer hay Supplier.
3. **Separation of Duties:** Người tạo PO không tự duyệt PO; Receiving Personnel quản lý GRN; mỗi lần sửa đều lưu version mới và nối tiếp `audit_log` (append-only).
4. **Payment Gate:** Chỉ hóa đơn `verified` (hoặc `payment_authorized`) mới được phép thanh toán; hóa đơn thiếu GRN luôn dừng ở `pending_review`.

## 3. Danh sách Endpoints (REST API)

| Nhóm | Method & Path | Service tương ứng (`supplylink-db.js`) |
| :--- | :--- | :--- |
| Auth & Onboarding | `POST /api/auth/login` · `POST /api/companies/register` | `svc.login` · `svc.registerBusiness` |
| Supplier Discovery | `GET /api/suppliers?q=&category=` | `db.discover(filter)` |
| Admin Verification | `POST /api/admin/companies/:id/verify` | `svc.verifyCompany(actor, id, decision, note)` |
| Catalogue | `PUT /api/supplier/products/:id?` | `svc.saveProduct(actor, payload)` |
| RFQ & Invitations | `POST /api/rfqs` · `POST /api/rfqs/:id/view` | `svc.createRFQ` · `svc.viewRFQ` |
| Quotations | `POST /api/rfqs/:id/quotations` · `GET /api/rfqs/:id/quotations` | `svc.submitQuotation` · `svc.listQuotations` |
| Comparison (DSS) | `GET /api/rfqs/:id/compare?price=50&lead=25&perf=25` | `db.compare(rfqId, weights)` |
| Purchase Order | `POST /api/rfqs/:id/award` · `POST /api/pos/:id/approve` | `svc.createPO` · `svc.approvePO` |
| Delivery & GRN | `POST /api/pos/:id/deliveries` · `POST /api/pos/:id/grns` | `svc.createDelivery` · `svc.createGRN` |
| Invoice & Matching | `POST /api/pos/:id/invoices` · `PATCH /api/invoices/:id` | `svc.submitInvoice` · `svc.reviseInvoice` |
| Discrepancy Case | `POST /api/cases/:id/dispute-grn` / `return` / `escalate` / `resolve` | `svc.disputeGRN`, `returnCase`, `escalateCase`, `resolveEscalation` |
| Payment & Fee | `POST /api/invoices/:id/authorize-payment` / `pay` | `svc.authorizePayment` · `svc.recordPayment` |
