# SupplyLink B2B — Nền tảng Quản lý Mua hàng Công nghiệp (RFQ-to-Pay)

> **Đồ án môn Hệ thống Thông tin Quản lý (Management Information Systems – MIS)**  
> **Trường Đại học Bách Khoa – ĐHQG TP.HCM (HCMUT)** · Lớp CC02 · Nhóm 07 · GVHD: TS. Trần Thị Ánh Tuyết  

SupplyLink B2B kết nối doanh nghiệp sản xuất vừa và nhỏ (**Buyer**) với nhà phân phối/sản xuất công nghiệp (**Supplier**) tại Việt Nam qua 4 nhóm hàng: **MRO**, **Bao bì đóng gói**, **PPE** và **Dụng cụ công nghiệp tiêu chuẩn**. Hệ thống không đơn thuần là website TMĐT mà quản lý trọn vẹn chu trình **RFQ → Quotation → PO → Delivery & GRN → Three-Way Matching → Payment Status**.

---

## 1. Các thành phần bàn giao

| Tệp | Mục đích |
| :--- | :--- |
| `index.html` | Trang chủ giới thiệu nền tảng, quy trình 8 bước & trình mô phỏng **Three-Way Matching** trực tiếp |
| `app.html` | Ứng dụng web đầy đủ 3 cổng **Buyer Portal**, **Supplier Portal**, **Admin Portal** với 26 bảng quan hệ |
| `brief.html` | Tài liệu **Website Development Brief** & thiết kế kỹ thuật (ERD, RBAC, lộ trình) gửi cho đội IT |
| `acceptance.html` | Bảng kiểm thử **End-to-End 14 bước** theo đúng kịch bản nghiệm thu trong mục 5 của Brief |
| `docs/API.md` | Đặc tả REST API & lược đồ PostgreSQL cho đội phát triển backend |
| `tests/e2e.test.js` | Bộ kiểm thử tự động chạy trên Node.js kiểm chứng engine nghiệp vụ, phân quyền & khóa ngoại |

---

## 2. Tài khoản Demo (Mật khẩu chung: `demo123`)

| Cổng | Vai trò | Email |
| :--- | :--- | :--- |
| **Buyer Portal** | Nhân viên mua hàng (tạo RFQ, lập PO) | `purchaser@tanthinh.vn` |
| **Buyer Portal** | Quản lý phê duyệt PO & thanh toán | `manager@tanthinh.vn` |
| **Buyer Portal** | Nhân viên nhận hàng (lập & sửa GRN) | `warehouse@tanthinh.vn` |
| **Supplier Portal** | Minh Long Industrial Supply (MRO & Tools) | `sales@minhlong.vn` |
| **Supplier Portal** | Safety First Vietnam (đang có Case sai lệch mẫu) | `sales@safetyfirst.vn` |
| **Admin Portal** | Platform Manager (Xác minh DN, Tranh chấp, MIS/DSS) | `admin@supplylink.vn` |

---

## 3. Chạy cục bộ & Kiểm thử tự động

```bash
# 1. Chạy bộ kiểm thử E2E bằng Node.js
node tests/e2e.test.js

# 2. Mở website qua HTTP server cục bộ
python3 -m http.server 8080
# Sau đó truy cập http://localhost:8080/index.html
```
