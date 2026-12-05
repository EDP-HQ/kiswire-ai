import os
import glob
import requests
import json
from datetime import datetime

USER_PROFILE = os.environ.get("USERPROFILE", "C:\\Users\\Default")
LOCAL_APP_DATA = os.environ.get("LOCALAPPDATA", os.path.join(USER_PROFILE, "AppData", "Local"))

LOG_SOURCES = {
    "PM2 API (Fastify)": os.path.join(USER_PROFILE, ".pm2", "logs", "papa-api-error.log"),
    "PM2 Web (Next.js)": os.path.join(USER_PROFILE, ".pm2", "logs", "papa-web-error.log"),
    "PM2 AI Worker": os.path.join(USER_PROFILE, ".pm2", "logs", "papa-ai-worker-error.log"),
    "Nginx Gateway": r"C:\nginx\logs\error.log",
    "Ollama Server": os.path.join(LOCAL_APP_DATA, "Ollama", "server.log"),
}

PG_LOG_DIR = glob.glob(r"C:\Program Files\PostgreSQL\*\data\log\*.log")
if PG_LOG_DIR:
    LOG_SOURCES["PostgreSQL DB"] = max(PG_LOG_DIR, key=os.path.getmtime)

OLLAMA_API_URL = "http://localhost:11434/api/chat"
OLLAMA_MODEL = "qwen2.5:1.5b"
OUTPUT_REPORT_FILE = "laporan_kesihatan_sistem.txt"

def baca_ekor_log(fail_path: str, max_baris: int = 40) -> str:
    if not os.path.exists(fail_path):
        return ""
    try:
        with open(fail_path, "r", encoding="utf-8", errors="ignore") as f:
            lines = f.readlines()
            return "".join(lines[-max_baris:])
    except Exception as e:
        return f"[Ralat membaca: {e}]"

def main():
    print("=" * 65)
    print("🔍 PAPA SYSTEM LOG INSPECTOR — PEMERIKSAAN KESIHATAN SISTEM")
    print("=" * 65)

    ringkasan_mentah = []
    ada_ralat = False

    for nama_servis, fail_log in LOG_SOURCES.items():
        kandungan = baca_ekor_log(fail_log, max_baris=30)
        kata_kunci = ["error", "err", "fail", "crash", "exception", "fatal", "econnrefused"]
        if any(k in kandungan.lower() for k in kata_kunci) and len(kandungan.strip()) > 0:
            ada_ralat = True
            ringkasan_mentah.append(f"--- [PUNCA: {nama_servis}] ---\n{kandungan.strip()}\n")
        else:
            print(f"✅ {nama_servis}: Status Sihat.")

    if not ada_ralat:
        mesej = f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] SEMUA SERVIS NORMAL. Tiada ralat dikesan."
        print("\n" + mesej)
        with open(OUTPUT_REPORT_FILE, "w", encoding="utf-8") as out:
            out.write(mesej)
        return

    teks_ralat = "\n".join(ringkasan_mentah)
    print("\n⚠️ Ralat dikesan. Meminta analisis daripada Ollama...")

    prompt = f"Sebagai jurutera kilang Papa, analisa ralat ini:\n{teks_ralat[:3000]}\nBerikan rumusan dan 3 langkah baiki."
    try:
        res = requests.post(OLLAMA_API_URL, json={"model": OLLAMA_MODEL, "messages": [{"role": "user", "content": prompt}], "stream": False}, timeout=25)
        analisis = res.json().get("message", {}).get("content", "") if res.status_code == 200 else "Gagal proses AI."
    except Exception as e:
        analisis = f"Ollama offline: {e}"

    laporan = f"LAPORAN KESIHATAN SISTEM ({datetime.now()})\n\n{analisis}\n\nLOG MENTAH:\n{teks_ralat}"
    with open(OUTPUT_REPORT_FILE, "w", encoding="utf-8") as out:
        out.write(laporan)
    print("\n" + analisis)

if __name__ == "__main__":
    main()
