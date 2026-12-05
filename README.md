# Kiswire Factory AI Hub

The Manager Portal and Operator Kiosk default to English. Use **Language** in the header to switch to **Bahasa Melayu**. The browser remembers your choice.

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
4. Buka [Portal Pengurus](http://localhost:4000/), [Kiosk Operator](http://localhost:4000/station?port=4001) dan [kesihatan API](http://localhost:9000/health). Pilih nombor stesen 4001–4099 pada portal atau gunakan skrip pembangunan kiosk untuk port khusus.
5. Jalankan `check-logs.bat` untuk menyemak status HTTP. Log web dan API disimpan di `logs\windows`.

Pengesahan kiosk masih menggunakan identiti demo. Setiap log masuk yang berjaya menyimpan satu rekod bertanda `DEMO`, termasuk stesen, ID pekerja demo, peranan, tujuan log masuk dan masa. PIN dan ID kad RFID tidak disimpan.

### Skrip pembangunan

Jalankan arahan dari folder projek dalam terminal berasingan. Untuk pemasangan baharu, jalankan `npm ci --prefix apps/api` dan `npm ci --prefix apps/web`. PostgreSQL perlu berjalan untuk log masuk kiosk. Jika `start-system.bat` sudah menjalankan API dan portal, gunakan servis tersebut pada port 9000 dan 4000.

| Arahan | Servis |
| --- | --- |
| `npm run dev:api` | API pada port 9000 dengan muat semula automatik |
| `npm run dev:ai` | Ejen Python 3 menguji Ollama semasa mula, kemudian memaparkan heartbeat |
| `npm run dev:4000` | Portal Pengurus pada port 4000 |
| `npm run dev:4099` | Kiosk stesen 4099 |
| `npm run dev:4001` | Kiosk stesen 4001 |

Untuk ejen AI setempat pada Windows, jalankan `ollama serve` jika Ollama belum berjalan. Ejen menggunakan `http://127.0.0.1:11434` dan model `qwen3:4b-instruct` secara lalai. Jalankan `npm run dev:ai -- --once` untuk merumuskan satu rekod ujian sintetik dan keluar. Untuk menukar pelayan atau model, tetapkan pemboleh ubah persekitaran `OLLAMA_BASE_URL` atau `DEFAULT_LLM_MODEL` sebelum memulakan ejen.

---

## 🔒 Ciri Keselamatan Stesen (Port 4001–4099)
- **Imbasan Kad Pekerja RFID USB (< 1 saat)**: Akses pantas tanpa kata laluan.
- **PIN Maya 4-Digit Gergasi**: Sandaran jika tertinggal pas.
- **Kunci Automatik (Auto-Lock 5 minit)**: Melindungi rekod syif kerja jika operator meninggalkan tablet.
- **Supervisor Override (60 saat)**: Mod kelulusan pantas untuk ralat kualiti/lot.
