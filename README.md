# ⬡ Autonomous Chemical Record Keeper
### DBMS Project — Full Stack (Node.js + Express + MySQL + HTML/CSS/JS)

---

## Project Structure

```
chemical-record-keeper/
├── sql/
│   └── schema.sql          ← Run this in MySQL first
├── backend/
│   ├── server.js           ← Main Express server
│   ├── db.js               ← MySQL connection pool
│   ├── .env                ← Your DB credentials (edit this!)
│   ├── package.json
│   ├── middleware/
│   │   └── auth.js         ← JWT authentication
│   └── routes/
│       ├── auth.js         ← Login / Register
│       ├── chemicals.js    ← Chemical CRUD
│       ├── inventory.js    ← Inventory CRUD
│       ├── transactions.js ← Record usage/addition/disposal
│       └── notifications.js ← Alerts, locations, suppliers, dashboard
└── frontend/
    └── index.html          ← Single-page dashboard (no build needed)
```

---

## Prerequisites

- **MySQL** 8.0+ (XAMPP / MySQL Workbench / standalone)
- **Node.js** 18+ — https://nodejs.org

---

## Setup — Step by Step

### Step 1 — Create the database

Open **MySQL Workbench** (or run via terminal):

```bash
mysql -u root -p < sql/schema.sql
```

Or paste the contents of `sql/schema.sql` into MySQL Workbench and run it.

This creates:
- All 7 tables (chemicals, inventory, transactions, users, locations, suppliers, notifications, inventory_history)
- Triggers: `after_inventory_update`, `after_inventory_insert`
- Daily event: `daily_expiry_check`
- Views: `v_inventory_dashboard`, `v_low_stock`, `v_expiring_soon`
- Seed data (chemicals, locations, users)

---

### Step 2 — Configure backend

Edit `backend/.env`:

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=YOUR_MYSQL_PASSWORD   ← change this
DB_NAME=chemical_record_keeper
JWT_SECRET=any_long_random_string  ← change this
PORT=5000
```

---

### Step 3 — Install dependencies & start server

```bash
cd backend
npm install
npm start
```

You should see:
```
✅  MySQL connected successfully
🚀  Chemical Record Keeper running at http://localhost:5000
```

---

### Step 4 — Open the frontend

Open your browser and go to:

```
http://localhost:5000
```

The Express server serves the frontend automatically.

**Default login credentials (from seed data):**

| Role      | Username   | Password  |
|-----------|-----------|-----------|
| Admin     | admin      | Admin@123 |
| Lab Tech  | lab_tech1  | Admin@123 |
| Auditor   | auditor1   | Admin@123 |

> **Note:** The seed data uses placeholder password hashes. To set real passwords, register via `POST /api/auth/register` or update the DB directly after hashing with bcrypt.

---

### Step 5 — Register a proper admin (optional but recommended)

```bash
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"youradmin","full_name":"Your Name","email":"you@lab.edu","password":"YourPass@123","role":"admin"}'
```

---

## API Reference

| Method | Endpoint                          | Description               |
|--------|-----------------------------------|---------------------------|
| POST   | /api/auth/login                   | Login                     |
| POST   | /api/auth/register                | Register user             |
| GET    | /api/chemicals                    | List chemicals            |
| POST   | /api/chemicals                    | Add chemical              |
| DELETE | /api/chemicals/:id                | Delete chemical           |
| GET    | /api/inventory                    | All batches (dashboard view) |
| GET    | /api/inventory/low-stock          | Low stock items           |
| GET    | /api/inventory/expiring-soon      | Expiring within 30 days   |
| POST   | /api/inventory                    | Add new batch             |
| PUT    | /api/inventory/:id                | Update batch              |
| GET    | /api/transactions                 | Transaction log           |
| POST   | /api/transactions                 | Record transaction        |
| GET    | /api/notifications                | All alerts                |
| PATCH  | /api/notifications/:id/read       | Mark alert read           |
| PATCH  | /api/notifications/read-all       | Mark all read             |
| GET    | /api/locations                    | Storage locations         |
| POST   | /api/locations                    | Add location              |
| GET    | /api/suppliers                    | Suppliers list            |
| GET    | /api/dashboard                    | Stats + recent activity   |
| GET    | /api/history                      | Full audit trail          |

---

## Key Database Features (DBMS Concepts Demonstrated)

| Concept | Implementation |
|---------|---------------|
| Normalization (3NF) | Separate tables for chemicals, suppliers, locations |
| Triggers | `after_inventory_update` fires low-stock notifications + audit log |
| Scheduled Events | Daily expiry check inserts alerts automatically |
| Views | `v_inventory_dashboard`, `v_low_stock`, `v_expiring_soon` |
| Transactions (ACID) | POST /api/transactions uses `BEGIN/COMMIT/ROLLBACK` |
| CHECK Constraints | `quantity >= 0` on inventory |
| Foreign Keys | Cascading deletes/updates across all tables |
| Generated Column | `is_expired` auto-calculated from `expiry_date` |
| RBAC | JWT roles: admin / lab_tech / auditor |

---

## Development Mode (auto-restart on save)

```bash
npm run dev
```

---

## Troubleshooting

**ER_ACCESS_DENIED** — wrong DB password in `.env`  
**ECONNREFUSED**     — MySQL not running, start it via XAMPP/Services  
**ER_DUP_ENTRY**     — CAS number or username already exists  
**Event scheduler**  — If daily events don't fire: `SET GLOBAL event_scheduler = ON;` in MySQL
