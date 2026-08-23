# XO1 dApp (Next.js)

หน้าเว็บเดียวที่รวมทุกฟังก์ชัน: Landing page + Live on-chain dashboard + Swap (ซื้อ/ขาย XO1) + Add Liquidity — ทั้งหมดอยู่ใน `pages/index.js` ไฟล์เดียว

## รันในเครื่อง (Development)

```bash
npm install
npm run dev
```

เปิด http://localhost:3000

## Build สำหรับ deploy จริง

```bash
npm run build
npm run start
```

## Deploy ขึ้นเว็บจริง (แนะนำ Vercel — ฟรีสำหรับโปรเจกต์เล็ก)

1. Push โค้ดขึ้น GitHub repo
2. ไปที่ https://vercel.com → New Project → เลือก repo นี้
3. Vercel จะ detect Next.js อัตโนมัติ กด Deploy ได้เลย ไม่ต้องตั้งค่าอะไรเพิ่ม

## ฟังก์ชันที่มีในหน้าเว็บ

- **Connect Wallet** — เชื่อม MetaMask ผ่าน `window.ethereum`, เด้งเตือนถ้าอยู่ผิดเชน (ต้องเป็น BNB Smart Chain)
- **Live Dashboard** — อ่าน price/liquidity ตรงจาก pair contract แบบ real-time (รีเฟรชทุก 30 วินาที) ไม่ใช้ตัวเลขปลอม
- **Swap (Buy/Sell)** — เรียก PancakeSwap Router V2 โดยตรง (`swapExactETHForTokensSupportingFeeOnTransferTokens` / `swapExactTokensForETHSupportingFeeOnTransferTokens` — ใช้เวอร์ชัน "SupportingFeeOnTransferTokens" เพราะ XO1 มีค่าธรรมเนียม 0.1% ตอน swap)
- **Add Liquidity** — เรียก `addLiquidityETH` ของ Router โดยตรง คำนวณสัดส่วน XO1 ที่ต้องใช้จาก pool ratio ปัจจุบันให้อัตโนมัติ

## Contract addresses ที่ hardcode ไว้ในไฟล์ (แก้ได้ที่ด้านบนของ `pages/index.js`)

| ตัวแปร | ค่า |
|---|---|
| `XO1_ADDRESS` | 0x81fFEA64B6D8f95FBFe2056a90F1744D07997c2C |
| `PAIR_ADDRESS` | 0x9813d793f3ecfc0eeaecc96b2b31bb2f7c2ca03a |
| `ROUTER_ADDRESS` | 0x10ED43C718714eb63d5aA57B78B54704E256024 (PancakeSwap V2 Router — ที่อยู่มาตรฐาน ไม่ต้องเปลี่ยน) |
| `WBNB_ADDRESS` | 0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095 (Wrapped BNB — ที่อยู่มาตรฐาน ไม่ต้องเปลี่ยน) |

## ⚠️ สำคัญก่อนใช้งานจริง

1. **Slippage default ตั้งไว้ 5%** เพราะ liquidity ยังต่ำ ราคาขยับแรงง่าย — ปรับได้ในหน้าเว็บ
2. **ทดสอบด้วยจำนวนน้อย ๆ ก่อนเสมอ** ก่อนให้คนอื่นใช้งานจริง
3. Amount ที่ approve ใช้ `MaxUint256` (approve ไม่จำกัด) เพื่อไม่ต้อง approve ซ้ำทุกครั้ง — ถ้าต้องการความปลอดภัยสูงขึ้น เปลี่ยนเป็น approve เท่าจำนวนที่ใช้จริงแต่ละครั้งแทนได้
4. เพราะ Total Supply มีแค่ 1 XO1 คนส่วนใหญ่จะถือได้แค่เศษส่วนเล็ก ๆ เท่านั้น การเพิ่ม liquidity จึงทำได้ในจำนวนจำกัดตามที่แต่ละคนถืออยู่จริง
