# SupplyLink B2B — Nền tảng Quản lý Mua hàng Công nghiệp (RFQ-to-Pay)

> **Đồ án môn Hệ thống Thông tin Quản lý (Management Information Systems – MIS)**  
> **Trường Đại học Bách Khoa – ĐHQG TP.HCM (HCMUT)** · Lớp CC02 · Nhóm 07 · GVHD: TS. Trần Thị Ánh Tuyết  

SupplyLink B2B kết nối doanh nghiệp sản xuất vừa và nhỏ (**Buyer**) với nhà phân phối/sản xuất công nghiệp (**Supplier**) tại Việt Nam qua 4 nhóm hàng: **MRO**, **Bao bì đóng gói**, **PPE** và **Dụng cụ công nghiệp tiêu chuẩn**. Hệ thống thể hiện trọn vẹn hành trình hai chiều của marketplace từ **Supplier Discovery → Multi-Supplier RFQ & Quotation Comparison → PO → Delivery & GRN → Three-Way Matching → Payment Status**.

---

## 1. Các thành phần bàn giao

| Tệp | Mục đích |
| :--- | :--- |
| `index.html` | Trang chủ giới thiệu hành trình 9 bước (Onboarding + Supplier Discovery + 7 bước giao dịch) & đối chiếu 3 bên liên kết CSDL |
| `app.html` | Ứng dụng web đầy đủ 3 cổng **Buyer Portal**, **Supplier Portal**, **Admin Portal** với 26 bảng quan hệ |
| `brief.html` | Tài liệu **Website Development Brief** & đặc tả căn chỉnh demo gửi đội IT |
| `acceptance.html` | Bảng kiểm thử **End-to-End 22 bước** (8 bước Multi-Supplier Discovery/Quotation + 14 bước Three-Way Matching) |
| `docs/API.md` | Đặc tả REST API & phân tách dữ liệu Marketplace / D1–D5 cho đội backend |
| `tests/e2e.test.js` | Bộ kiểm thử tự động chạy trên Node.js kiểm chứng engine, RBAC, phân quyền báo giá & khóa ngoại |

---

## 2. Dữ liệu Demo trọng tâm (`RFQ-2026-001`)

Trong CSDL khởi tạo sẵn có **5 nhà cung cấp minh họa (`Demo Supplier 01` – `Demo Supplier 05`)** được mời cho `RFQ-2026-001` (*Găng tay bảo hộ phủ Nitrile – 1.000 đôi, giao tại TP.HCM* — giá minh họa chưa gồm VAT):

- **4 báo giá đã gửi:** `Demo Supplier 01` (36.850.000 ₫ · 5 ngày · Net 30), `Demo Supplier 02` (38.000.000 ₫ · 3 ngày · Net 15), `Demo Supplier 03` (36.300.000 ₫ · 8 ngày · 50% advance), `Demo Supplier 04` (37.200.000 ₫ · 4 ngày · Net 30).
- **1 phản hồi đang chờ:** `Demo Supplier 05` (Pending, chưa có lịch sử giao dịch nên không gán điểm hiệu suất giả).

---

## 3. Tài khoản Demo (Mật khẩu chung: `demo123`)

| Cổng | Vai trò | Email |
| :--- | :--- | :--- |
| **Buyer Portal** | Nhân viên mua hàng (Supplier Discovery, RFQ, so sánh, lập PO) | `purchaser@tanthinh.vn` |
| **Buyer Portal** | Quản lý phê duyệt PO & thanh toán | `manager@tanthinh.vn` |
| **Buyer Portal** | Nhân viên nhận hàng (Receiving Personnel – lập & sửa GRN) | `warehouse@tanthinh.vn` |
| **Supplier Portal** | Demo Supplier 01 (đã gửi báo giá `RFQ-2026-001`) | `sales@demo01.supplylink.demo` |
| **Supplier Portal** | Demo Supplier 05 (đang chờ gửi báo giá `RFQ-2026-001`) | `sales@demo05.supplylink.demo` |
| **Supplier Portal** | Safety First Vietnam (đang có `Discrepancy Case` mẫu) | `sales@safetyfirst.vn` |
| **Admin Portal** | Platform Manager (Xác minh DN, Giám sát, Tranh chấp leo thang, MIS) | `admin@supplylink.vn` |

---

## 4. Chạy cục bộ & Kiểm thử tự động

```bash
# 1. Chạy bộ kiểm thử E2E bằng Node.js
node tests/e2e.test.js

# 2. Mở website qua HTTP server cục bộ
python3 -m http.server 8080
# Truy cập http://localhost:8080/index.html
```
