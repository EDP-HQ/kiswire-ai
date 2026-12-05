import time
import requests
import os

PLANT_ID = os.getenv("PLANT_ID", "KLG-01")
HQ_SYNC_URL = os.getenv("HQ_SYNC_URL", "https://hq.papaproject.internal/api/v1/sync/push-batch")

def sync_batch():
    print(f"📦 Menyegerakkan data kelompok dari {PLANT_ID} ke HQ...")

if __name__ == "__main__":
    while True:
        sync_batch()
        time.sleep(15)
