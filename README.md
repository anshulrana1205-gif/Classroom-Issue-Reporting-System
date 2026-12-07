# CLASSROOM CARE – Smart Classroom Issue Reporting System

## Run locally (no Azure needed)
```
npm install
npm start        # http://localhost:3000
```
Data is stored in `data/db.json` (auto-seeded), images in `uploads/`.

## Demo logins (password for all: `password123`)
| Role | Email |
|---|---|
| Student | student@demo.com |
| Admin | admin@demo.com |
| Staff | staff@demo.com (also staff2@demo.com) |

Sample issues (CC-2025-1001 … 1004) are seeded for the student account. Try tracking `CC-2025-1001`.

## Architecture
Frontend (`public/index.html`, vanilla JS SPA) → Express REST API (`server.js`) → store adapter.
Local mode: JSON file + disk. Production: Azure SQL (`database/schema.sql`) + Azure Blob Storage.
Passwords use scrypt; sessions are bearer tokens (use `express-session` + Azure Cache for Redis or JWT in production).

## Azure deployment
1. **Azure SQL**: create a SQL Database, run `database/schema.sql` in Query Editor, allow Azure services in the firewall.
2. **Blob Storage**: create a storage account + private container `issue-images`.
3. **Code changes**: `npm i mssql @azure/storage-blob`; replace `store.load/save` with SQL queries and `saveImage` with a Blob `upload`, reading `AZURE_SQL_CONNECTION` / `AZURE_BLOB_CONNECTION`.
4. **App Service**: `az group create -n cc-rg -l centralindia`
   `az webapp up -n classroomcare-<unique> -g cc-rg --runtime "NODE:20-lts" --sku B1`
5. In *App Service > Configuration* add the variables from `.env.example`. Enable HTTPS-only.
6. Seed admin/staff accounts in the Users table (hash with the `hash()` function in server.js).
