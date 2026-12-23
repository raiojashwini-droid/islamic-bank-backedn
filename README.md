# Islami Bank QR Statement Verification — Backend API

Modular **Node.js + Express (ES Modules) + MySQL + Prisma** backend for the Islami Bank Bangladesh PLC Bank Statement QR Verification System.

---

## Architecture Overview

```text
backend/
├── prisma/
│   ├── schema.prisma          # MySQL Prisma schema (7 models + StatementStatus enum)
│   └── seed.js                # Controlled Admin + SystemSettings seed script
├── src/
│   ├── config/
│   │   ├── env.js             # Zod-validated environment configuration
│   │   └── prisma.js          # Shared PrismaClient singleton & disconnect helper
│   ├── controllers/           # HTTP layer (auth, statements, qr, public, history, settings)
│   ├── services/              # Business logic, Prisma transactions, SHA-256 verification
│   ├── routes/                # Express routers mounted under /api
│   ├── middleware/            # JWT auth guard, Multer storage, rate limits, Zod validation, errors
│   ├── validators/            # Zod request validation schemas
│   ├── utils/                 # ApiError, structured logger, crypto/HMAC/masking, PDF magic-byte check
│   └── app.js                 # Express application factory (createApp)
├── storage/                   # Private non-public storage (never served directly by Express static)
│   ├── statements/            # Uploaded original statement PDFs (UUID filenames)
│   ├── logos/                 # Custom uploaded institution logos
│   └── tmp/                   # Ephemeral comparison uploads (deleted immediately after hashing)
├── tests/
│   └── api.test.js            # Unit, validation, security & end-to-end API test suite
├── .env                       # Local runtime secrets & DB connection (gitignored)
├── .env.example               # Placeholder environment template
├── .gitignore
├── package.json
└── server.js                  # HTTP bootstrap and graceful shutdown
```

---

## Prerequisites

- **Node.js** `>= 20` (native `node --test` and `fetch` support)
- **XAMPP MySQL / MariaDB** running locally (default port `3306`) and accessible via phpMyAdmin or CLI

---

## Environment Variables (`.env`)

Copy `.env.example` to `.env` and supply valid values:

| Variable | Description | Example / Default |
|---|---|---|
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | `development` |
| `PORT` | Backend HTTP port | `5000` |
| `DATABASE_URL` | Prisma MySQL connection URI (XAMPP MySQL) | `mysql://root:@localhost:3306/islami_bank_qr` |
| `PUBLIC_APP_URL` | Public frontend base URL used inside generated QR verification URLs (no trailing slash) | `http://localhost:5174` |
| `CORS_ORIGIN` | Comma-separated allowed CORS origins | `http://localhost:5173,http://localhost:5174` |
| `JWT_SECRET` | Secret key (>= 32 chars) for signing admin JWTs | *(required 32+ char secret)* |
| `JWT_EXPIRES_IN` | Standard session lifetime | `8h` |
| `JWT_REMEMBER_EXPIRES_IN` | Extended session lifetime when Remember Me is enabled | `7d` |
| `ACCOUNT_HMAC_SECRET` | Secret key (>= 32 chars) for deterministic HMAC-SHA256 account hashing | *(required 32+ char secret)* |
| `MAX_PDF_SIZE_MB` | Maximum PDF upload size in MB (`1`–`50`) | `15` |
| `DEMO_ADMIN_USERNAME` | Seeded admin username | `admin` |
| `DEMO_ADMIN_EMAIL` | Seeded admin email | `admin@qrverify.com` |
| `DEMO_ADMIN_NAME` | Seeded admin display name | `Elena Vance` |
| `DEMO_ADMIN_PASSWORD` | Seeded admin password (required in `production`; hashed with `bcrypt`) | *(set in `.env`)* |

---

## XAMPP MySQL Setup & Prisma Migrations

1. Start **MySQL** from the XAMPP Control Panel and confirm the active port (default `3306`).
2. Create the empty database without altering existing XAMPP databases:

```sql
CREATE DATABASE IF NOT EXISTS `islami_bank_qr`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

3. Update `DATABASE_URL` in `backend/.env` with your actual MySQL user/password and port.
4. Generate the Prisma Client, apply migrations, and run the seed script from `d:\kiaan projects\QR-code\backend`:

```bash
npm install
npm run prisma:generate
npm run prisma:migrate
npm run db:seed
```

---

## Running the Server & Tests

```bash
# Development mode with watch reload
npm run dev

# Production start
npm start

# Run automated unit + API test suite
npm test
```

> Note: Live MySQL integration cases in `tests/api.test.js` automatically run against the database configured in `DATABASE_URL` when MySQL is reachable and tables are migrated, or report as skipped with the exact database status when MySQL credentials/migrations are pending.

---

## Security & PDF Storage Design

- **Private PDF Storage:** Statement PDFs are stored with random UUID filenames inside `storage/statements/` and are never mounted via `express.static`. Downloads go through controller endpoints after status checks (`X-Content-Type-Options: nosniff`).
- **MIME + Magic-Byte Validation:** Both Multer filters and `verifyPdfMagicBytes()` require `%PDF-` file headers in addition to `.pdf` / MIME checks.
- **Document Integrity (`SHA-256`):** PDFs are hashed with SHA-256 upon upload (`StatementDocument.sha256Hash`). On `POST /api/public/verify/:referenceId/compare`, the uploaded copy is streamed to `storage/tmp/`, hashed, compared against the stored hash, and deleted in a `finally` block so comparison copies are never permanently stored.
- **Account Privacy:** Full account numbers are **never stored in plaintext** and **never returned by public APIs**. Only masked strings (`•••• •••• XXXX`) and keyed `HMAC-SHA256` digests are stored.
- **JWT Revocation:** `Admin.tokenVersion` increments on `POST /api/auth/logout` and `PUT /api/auth/change-password`, invalidating prior tokens immediately.

---

## API Endpoint Reference

### Health
- `GET /api/health` — Public health check.

### Authentication (`/api/auth`)
- `GET /api/auth/demo-credentials` — Public (staging/demo only when `ENABLE_DEMO_LOGIN=true` and `NODE_ENV !== 'production'`). Returns dedicated demo credentials configured in `.env`.
- `POST /api/auth/login` — Public. Body: `{ identifier, password, rememberMe }`. Returns JWT + sanitized admin profile.
- `POST /api/auth/logout` — Protected (Bearer JWT). Increments `tokenVersion` to revoke active tokens.
- `GET /api/auth/me` — Protected. Returns current authenticated admin profile.
- `PUT /api/auth/change-password` — Protected. Body: `{ currentPassword, newPassword, confirmPassword }`.

### Statements (`/api/statements` — Protected)
- `GET /api/statements/suggest-ref` — Generates a candidate `STMT-YYYY-XXXXX` reference.
- `GET /api/statements` — Paginated list with `search`, `status`, `dateFrom`, `dateTo`, `page`, `limit`.
- `POST /api/statements` — Creates customer + statement + initial QR verification record (`multipart/form-data` with optional `pdf` or `application/json`).
- `GET /api/statements/:id` — Returns statement, customer, document metadata, and QR verification records.
- `PUT /api/statements/:id` — Updates statement/customer fields and syncs linked QR status & expiry.
- `DELETE /api/statements/:id` — Deletes statement, cascades documents/QRs, removes stored PDF file, and logs audit event.
- `POST /api/statements/:id/document` — Attaches or replaces statement PDF (`pdf` field).
- `GET /api/statements/:id/document` — Authenticated PDF download.

### QR Verifications (`/api/qr` — Protected)
- `POST /api/qr/generate` — Body: `{ statementId | statementRefId, expiresAt?, status? }`. Generates unique `VRF-...` reference, `PUBLIC_APP_URL/verify/:statementRefId`, PNG data URL, and SVG markup.
- `GET /api/qr` — Paginated QR verification list with `search` & `status`.
- `GET /api/qr/:id` — Returns QR record + fresh PNG/SVG media.
- `POST /api/qr/:id/regenerate` — Rotates `verificationRef` and returns regenerated QR images.

### Public Verification (`/api/public` — Unauthenticated)
- `GET /api/public/settings` — Public issuer branding metadata (never exposes admin PII).
- `GET /api/public/logo/:filename` — Serves active custom institution logo image safely.
- `GET /api/public/verify/:referenceId` — Looks up statement by `statementRefId` or `verificationRef`, recalculates server-side `VALID`/`PENDING`/`EXPIRED`/`INVALID` status against `validUntil`, increments scan counter, logs public check, returns sanitized statement & customer details.
- `GET /api/public/verify/:referenceId/document` — Downloads original PDF only when server-computed effective status is `Verified`.
- `POST /api/public/verify/:referenceId/compare` — Multipart field `pdf`; returns SHA-256 `MATCH` or `MISMATCH` and deletes temporary upload immediately.

### History (`/api/history` — Protected)
- `GET /api/history` — Paginated verification audit logs (`search`, `status`, `actionType`, `dateFrom`, `dateTo`, `page`, `limit`), unread notification count (`unreadNotifications`), and date-aware dashboard KPI summary (`totalGenerated`, `totalVerified`, `pendingVerification`, `expiredCodes`).
- `POST /api/history/mark-read` — Marks all unread verification log notifications as read (`isRead: true`).
- `GET /api/history/:id` — Detailed single audit log entry.

### Settings (`/api/settings` — Protected)
- `GET /api/settings` — Returns `{ admin, systemSettings }`.
- `PUT /api/settings` — Updates admin profile fields and/or portal system settings.
- `POST /api/settings/logo` — Multipart `logo` image (`PNG/JPG/WEBP <= 2 MB`).
- `DELETE /api/settings/logo` — Resets logo to default branding.
