# Kiswire Factory AI Hub

The Manager Portal and Operator Kiosk default to English. Use **Language** in the header to switch to **Bahasa Melayu**, **한국어** (Korean), or **Tiếng Việt** (Vietnamese). The browser remembers your choice.

The web hub on port 4000 signs in with **Factory ID**, **User ID**, and **Password**. The API checks the active legacy account in `ksbcimdb.dbo.tblZUser` and resolves its identity and access in JARVIS_DB. Available areas are displayed after sign-in. Dedicated kiosk ports use station sign-in.

JARVIS_DB grants link a role to a factory and, optionally, to a division in that factory. The Hub requires an existing active JARVIS profile with a grant applicable to the selected factory. A global `it_admin` can access both areas across configured factories. Factory-scoped admin, editor and approver roles can access the Manager Portal and Operator Kiosk. A factory-scoped `division_viewer` or `operator` can access the Operator Kiosk. Conflicting or inactive factory mappings are disabled in the login form.

For a new setup, apply `apps/api/migrations/002_hub_transactions.sql` in PostgreSQL and grant the API account `INSERT` on `kiosk.hub_transactions`. Keep SQL Server credentials and service tokens outside Git. Configure the API with `KSB_*`, `LOGIN_DATABASE`, `JARVIS_*`, `KISWIRE_INTERNAL_TOKEN` and `KISWIRE_AGENT_TOKEN`. Configure web with the same `KISWIRE_INTERNAL_TOKEN` and a separate random `KISWIRE_HUB_SESSION_SECRET`. Configure the Python agent with `KISWIRE_AGENT_TOKEN`. The native Windows development scripts load `sql-login.env`, `hub.env` and `agent.env` from `%LOCALAPPDATA%\PapaBuilder` for the respective processes. Hub and AI transaction records contain outcomes and identifiers or timing metadata. Passwords, prompts and model replies are excluded from the transaction table.

On Windows, copy `sql-login.env.sample` to `%LOCALAPPDATA%\PapaBuilder\sql-login.env` for a new setup. The file contains `JARVIS_*` for JARVIS_DB and `DB1_SERVER`, optional `DB1_PORT`, `DB1_DATABASE`, `DB1_COLLECTION_USER` and `DB1_COLLECTION_PASS` for D1_DB. D1_DB is the Manager Portal label for the main DB1 SQL Server. The agent connects to `master` by default for database discovery and counts only objects visible to its separate reader. PostgreSQL uses `DATABASE_URL` in `%LOCALAPPDATA%\PapaBuilder\PostgreSQL\api.env`. Apply `apps/api/migrations/003_db1_analysis.sql` in PostgreSQL and grant the API account `SELECT, INSERT` on `kiosk.db1_analysis` to save the summary. The latest DB1 analysis is shown to global EDP admins.

The AI runtime reads its registry, agent assignments, DB1 catalog classifications and database assignments from the PostgreSQL `ai` schema. Apply `apps/api/migrations/004_ai_catalog.sql` before importing. With JARVIS_DB configured and `JARVIS_AI_IMPORT_DATABASE_URL` set temporarily to an authorized PostgreSQL import account, run `npm --prefix apps/api run migrate:jarvis-ai`. The import verifies each migrated record and rolls back if an existing PostgreSQL record differs. Grant the API account schema `USAGE` and `SELECT` on the four AI tables. The DB1 collector uses the active `SQL_AGENT` entry by default, configurable through `DB1_AGENT_CODE`. SQL Server still handles login and RBAC.

Global IT Admins can open **AI Administration** from the Manager Portal to edit the four PostgreSQL datasets. Apply `apps/api/migrations/005_ai_admin.sql`, give the API account read access to `ai.db1_object_labels`, insert access to `ai.admin_changes`, and update access to the editable columns of the four AI tables. Run `npm --prefix apps/api run index:db1-catalog` with the import account to resolve imported catalog hashes against visible DB1 metadata. Reviews preserve original AI drafts. Every saved edit records the acting JARVIS identity and the values before and after in PostgreSQL.

Sistem operasi lantai kilang berautonomi (*Local-First*) yang menyokong seni bina pelbagai kilang (10 kilang), integrasi stesen kiosk tablet (Port 4001–4099), portal induk pengurus (Port 4000), gerbang API berpusat (Port 9000), serta ejen pintar Python/Ollama tempatan.

---

## 🚀 Struktur Port Sistem
- **Port 4000**: Portal Pengurusan Induk (Management Cockpit Next.js)
- **Port 4001 – 4099**: Kiosk Stesen Kerja / Operator (Touchscreen & Sarung Tangan)
- **Port 9000**: Central API Gateway (Fastify Backend)
- **Port 1883**: Broker Sensor & PLC (MQTT Mosquitto)
- **Port 11434**: Ollama LLM Tempatan (Offline AI)

---

## 📦 Cara Memulakan Sistem

### Kaedah A: Menggunakan Docker (Linux / Windows Docker Desktop)
1. Salin fail `.env.example` ke `.env`:
   ```bash
   cp .env.example .env
   ```
2. Mulakan servis teras:
   ```bash
   docker compose up -d
   docker compose exec -T db psql -U papa_admin -d papa_operations -v ON_ERROR_STOP=1 < apps/api/migrations/001_station_login_events.sql
   ```
   Gunakan peranan dan nama pangkalan data dalam `.env` jika anda menukar nilai lalai.
3. Mulakan bersama Ejen AI Tempatan (Ollama):
   ```bash
   docker compose --profile ai up -d
   docker exec -it papa_ollama ollama pull qwen3:4b-instruct
   ```

### Kaedah B: Menggunakan Windows Tanpa Docker (Bare-Metal)
1. Pasang Node.js 20.12 atau lebih baharu bersama npm.
2. Sediakan PostgreSQL dan pangkalan data `papa_operations`. Jalankan `apps/api/migrations/001_station_login_events.sql` sebagai pemilik pangkalan data. Beri akaun API akses `CONNECT` pada pangkalan data, `USAGE` pada skema `kiosk` dan `INSERT` pada `kiosk.station_login_events`. Tetapkan `DATABASE_URL` untuk akaun API.
3. Jalankan `.\start-system.bat` dari folder projek. Untuk pemasangan PostgreSQL setempat di `%LOCALAPPDATA%\PapaBuilder\PostgreSQL`, pelancar memulakan PostgreSQL apabila perlu dan membaca `DATABASE_URL` daripada `api.env` di folder tersebut. Pelancar turut memasang kebergantungan yang belum ada dan memulakan API serta web.
4. Buka [log masuk Hub](http://localhost:4000/) untuk memilih Portal Pengurus atau Kiosk Operator. Pilih nombor stesen 4001–4099 pada portal atau gunakan skrip pembangunan kiosk untuk port khusus. [Semak kesihatan API](http://localhost:9000/health).
5. Jalankan `check-logs.bat` untuk menyemak status HTTP. Log web dan API disimpan di `logs\windows`.

Pengesahan kiosk masih menggunakan identiti demo. Setiap log masuk yang berjaya menyimpan satu rekod bertanda `DEMO`, termasuk stesen, ID pekerja demo, peranan, tujuan log masuk dan masa. PIN dan ID kad RFID tidak disimpan.

### Skrip pembangunan

Jalankan arahan dari folder projek dalam terminal berasingan. Untuk pemasangan baharu, jalankan `npm ci --prefix apps/api` dan `npm ci --prefix apps/web`. PostgreSQL perlu berjalan untuk log masuk kiosk. Jika `start-system.bat` sudah menjalankan API dan portal, gunakan servis tersebut pada port 9000 dan 4000.

| Arahan | Servis |
| --- | --- |
| `npm run dev:api` | API pada port 9000 dengan muat semula automatik |
| `npm run dev:ai` | Ejen Python 3 merumuskan metadata DB1 semasa mula, kemudian memaparkan heartbeat |
| `npm run dev:4000` | Login Hub pada port 4000 |
| `npm run dev:4001` | Kiosk Maintenance pada port 4001 |
| `npm run dev:4002` | Kiosk Finance pada port 4002 |
| `npm run dev:4099` | Kiosk IT pada port 4099 |

Untuk ejen AI setempat pada Windows, jalankan `ollama serve` jika Ollama belum berjalan. Ejen menggunakan `http://127.0.0.1:11434` dan model `qwen3:4b-instruct` secara lalai. Jalankan `npm run dev:ai -- --once` untuk imbas metadata DB1, simpan ringkasan Ollama, dan keluar. Untuk menukar pelayan Ollama atau model, tetapkan `OLLAMA_BASE_URL` atau `DEFAULT_LLM_MODEL` sebelum memulakan ejen.

---

## 🔒 Ciri Keselamatan Stesen (Port 4001–4099)
- **Imbasan Kad Pekerja RFID USB (< 1 saat)**: Akses pantas tanpa kata laluan.
- **PIN Maya 4-Digit Gergasi**: Sandaran jika tertinggal pas.
- **Kunci Automatik (Auto-Lock 5 minit)**: Melindungi rekod syif kerja jika operator meninggalkan tablet.
- **Supervisor Override (60 saat)**: Mod kelulusan pantas untuk ralat kualiti/lot.
