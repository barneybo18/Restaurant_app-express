<div align="center">

# 🍲 Fill ur belly — Express.js + EJS

**Authentic Nigerian Food Restaurant — Online Ordering, Flutterwave Payments & OTP Handover Platform**

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-0B3D1A?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-4.21-166534?style=for-the-badge&logo=express&logoColor=white)
![EJS](https://img.shields.io/badge/EJS-3.1-EAB308?style=for-the-badge&logoColor=1C1917)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-0B3D1A?style=for-the-badge&logo=postgresql&logoColor=white)
![Flutterwave](https://img.shields.io/badge/Payments-Flutterwave_v3-FACC15?style=for-the-badge&logoColor=1C1917)

</div>

---

## ✨ Features

- **Public Storefront (EJS)** — Home showcase, searchable & filterable menu (60 Nigerian dishes), category sidebar, pagination, and dish customization with required/optional options and live price preview.
- **Authentication & RBAC** — `crypto.scrypt` password hashing with random salt, `express-session` cookies, and role guards (`customer`, `staff`, `admin`). Sign-in is **required before checkout**.
- **Session Cart & Server-Side Pricing** — All totals, add-ons (e.g. Large `+₦300`, proteins), and delivery zone fees (Zone A `₦500`, Zone B `₦800`) are computed strictly on the server in **integer kobo**. Unpaid orders **stay in the customer's cart** until payment confirms.
- **Flutterwave v3 Payments** — Hosted checkout links, HMAC/hash webhook verification (`/webhooks/flutterwave`), and server-side verification fallback on `/order/:number`.
- **6-Digit OTP Meal Handover** — Every order generates a cryptographically random 6-digit OTP displayed only to the owning customer in **My Orders** (`/account`) and **Order Status** (`/order/:number`).
- **Kitchen Board & Worker Handover Console** — Staff/Admin screens (`/admin/orders` and `/admin/handover`) enforce legal order transitions (cancelled/refunded orders cannot progress) and verify customer OTPs with `timingSafeEqual` before marking orders delivered/picked up.

---

## 📁 Project Structure

```text
Restaurant_app-express/
├── server.js                  # Express entry point, EJS setup, session & routers
├── lib/
│   ├── db.js                  # PostgreSQL connection pool (Neon SSL)
│   ├── auth.js                # scrypt hashing & RBAC middleware
│   ├── pricing.js             # Server-side kobo pricing & order state machine
│   └── flutterwave.js         # Flutterwave v3 API helpers
├── routes/
│   ├── public.js              # /, /menu, /dish/:slug
│   ├── auth.js                # /register, /login, /logout
│   ├── cart.js                # /cart, /cart/add, /cart/update, /cart/remove
│   ├── orders.js              # /checkout, /account, /order/:number, /orders/:number/pay
│   ├── admin.js               # /admin/orders, /admin/handover
│   └── webhooks.js            # /webhooks/flutterwave
├── views/                     # 12 EJS templates + header/footer partials
└── public/                    # CSS theme, hero images & dish cutouts
```

---

## 🚀 Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your credentials:
   ```env
   PORT=4000
   NODE_ENV=development
   APP_URL=http://localhost:4000
   SESSION_SECRET=your-long-random-secret
   DATABASE_URL=postgresql://USER:PASSWORD@HOST/DB?sslmode=require
   FLW_SECRET_KEY=FLWSECK_TEST-xxxxxxxxxxxxxxxx-X
   FLW_SECRET_HASH=your-flutterwave-webhook-secret-hash
   ```

3. **Start the server**
   ```bash
   npm start
   # or with live reload:
   npm run dev
   ```
   Open **http://localhost:4000** in your browser.
