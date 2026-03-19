# Alinda Booking System

## วิธี Deploy ขึ้น Vercel

### ขั้นตอนที่ 1 — อัปโหลดขึ้น GitHub
1. ไปที่ github.com → New repository → ชื่อ `alinda-booking`
2. อัปโหลดไฟล์ทั้งโฟลเดอร์นี้ขึ้น repo

### ขั้นตอนที่ 2 — Deploy บน Vercel
1. ไปที่ vercel.com → Sign up ด้วย Google
2. กด "Add New Project" → Import จาก GitHub
3. เลือก repo `alinda-booking`
4. Framework: **Vite** (เลือกอัตโนมัติ)
5. กด Deploy → รอ 2 นาที
6. ได้ URL เช่น `https://alinda-booking.vercel.app`

### ขั้นตอนที่ 3 — ฝังใน WordPress
เปิดหน้าที่ต้องการ → เพิ่ม Block "Custom HTML" → วางโค้ดนี้:

```html
<iframe
  src="https://alinda-booking.vercel.app"
  width="100%"
  height="950px"
  style="border:none; border-radius:16px; box-shadow: 0 4px 20px rgba(0,0,0,0.08);"
  allow="clipboard-write">
</iframe>
```

### หมายเหตุ
- ไฟล์หลักคือ `src/App.jsx`
- Webhook URL อยู่บรรทัดแรกใน App.jsx
- รหัส Admin: alinda2025
