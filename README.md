# Al Magico Sports Store (`www.magicofit.shop`)

**Status:** Live Bilingual E-Commerce Storefront  
**Live Website:** [www.magicofit.shop](https://www.magicofit.shop)

---

## Overview
Bilingual Arabic/English (`RTL`/`LTR`) headless e-commerce platform for sportswear and sports products, built to unify product variants, live size-level inventory, 27-governorate shipping, and order confirmations—supporting a live catalog of nearly 500 products and hundreds of daily visits.

## Architecture

```mermaid
flowchart LR
    SF["Next.js 16 + React 19 Storefront (AR/EN RTL/LTR)"] --> MED["Medusa v2.14.1 Headless Commerce"]
    MED --> PG[("PostgreSQL + Redis + S3 Storage")]
    MED --> WA["Meta WhatsApp Cloud API / Evolution API Webhooks"]
    MED --> ADM["Custom Medusa Admin (Receipt & Confirmation Review)"]
```

## Key Features
- **Bilingual Storefront:** Responsive Arabic/English (`next-intl`, Tailwind CSS 4, Zustand) with variant catalogs, live per-size inventory, cart, and wishlist.
- **Egypt-Specific Logistics:** Shipping calculation across **27 Egyptian governorates**, free local delivery & fitting in Beni Suef, and store pickup.
- **Secure Order Confirmation:** HMAC-SHA256 signed confirmation workflows, payment receipt uploads, WhatsApp webhook notifications, and a custom Medusa Admin verification interface.

## Tech Stack
`Next.js 16` · `React 19` · `TypeScript 5` · `Tailwind CSS 4` · `Zustand` · `next-intl` · `Medusa v2.14.1` · `Node.js` · `PostgreSQL` · `Redis` · `S3-Compatible Storage` · `Meta WhatsApp Cloud API` · `Evolution API` · `Docker`
