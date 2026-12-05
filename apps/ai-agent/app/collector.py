import argparse
import json
import os
import sys
import time
from urllib.request import Request, urlopen

from summarizer import MODEL, ringkaskan_isu


def record_summary(outcome: str, plant: str, started: float) -> bool:
    token = os.getenv("KISWIRE_AGENT_TOKEN")
    if not token:
        return False
    base = os.getenv("KISWIRE_API_URL", "http://127.0.0.1:9000").rstrip("/")
    payload = {"outcome": outcome, "plant": plant, "model": MODEL, "duration": round((time.monotonic() - started) * 1000)}
    request = Request(
        base + "/internal/ai/transactions", data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
    )
    try:
        with urlopen(request, timeout=8) as response:
            return response.status == 204
    except OSError:
        return False


def main() -> int:
    parser = argparse.ArgumentParser(description="Kiswire Factory AI Hub collector")
    parser.add_argument("--once", action="store_true", help="Uji Ollama sekali dan keluar")
    args = parser.parse_args()
    plant = os.getenv('PLANT_ID', 'KLG-01')
    print(f"Kiswire Factory AI Hub collector started for {plant}")

    # The startup probe only sends a synthetic record.
    sample = [{"stesen": "4001", "isu": "Tali sawat berhenti", "tempoh_minit": 3}]
    started = time.monotonic()
    outcome = "success"
    try:
        summary = ringkaskan_isu(sample, "ujian sintetik")
        print(f"[OLLAMA] {MODEL}: {summary}")
    except RuntimeError as error:
        print(f"[OLLAMA] {error}", file=sys.stderr)
        outcome = "error"

    recorded = record_summary(outcome, plant, started)
    if recorded:
        print("[AUDIT] AI transaction recorded.")
    else:
        print("[AUDIT] AI transaction could not be recorded.", file=sys.stderr)
    if args.once:
        return 0 if outcome == "success" and recorded else 1

    while True:
        print("[HEARTBEAT] Memantau status stesen dan log operasi kilang...")
        time.sleep(30)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
