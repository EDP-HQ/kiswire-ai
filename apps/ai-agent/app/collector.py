import argparse
import os
import sys
import time

from summarizer import MODEL, ringkaskan_isu


def main() -> int:
    parser = argparse.ArgumentParser(description="Kiswire Factory AI Hub collector")
    parser.add_argument("--once", action="store_true", help="Uji Ollama sekali dan keluar")
    args = parser.parse_args()
    print(f"Kiswire Factory AI Hub collector started for {os.getenv('PLANT_ID', 'KLG-01')}")

    # The startup probe only sends a synthetic record.
    sample = [{"stesen": "4001", "isu": "Tali sawat berhenti", "tempoh_minit": 3}]
    try:
        summary = ringkaskan_isu(sample, "ujian sintetik")
        print(f"[OLLAMA] {MODEL}: {summary}")
    except RuntimeError as error:
        print(f"[OLLAMA] {error}", file=sys.stderr)
        if args.once:
            return 1

    if args.once:
        return 0

    while True:
        print("[HEARTBEAT] Memantau status stesen dan log operasi kilang...")
        time.sleep(30)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
