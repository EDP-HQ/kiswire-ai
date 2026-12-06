import argparse
import json
import os
import sys
import time
from urllib.request import Request, urlopen

from summarizer import MODEL, format_scan_summary, summarize_db1


def call_hub(path: str, payload: dict | None = None, timeout: int = 8):
    token = os.getenv("KISWIRE_AGENT_TOKEN")
    if not token:
        raise RuntimeError("KISWIRE_AGENT_TOKEN belum dikonfigurasi.")
    base = os.getenv("KISWIRE_API_URL", "http://127.0.0.1:9000").rstrip("/")
    request = Request(
        f"{base}/internal/ai/{path}", data=json.dumps(payload).encode() if payload is not None else None,
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            return None if response.status == 204 else json.load(response)
    except (OSError, ValueError) as error:
        raise RuntimeError(f"Permintaan {path} gagal: {error}") from error


def main() -> int:
    parser = argparse.ArgumentParser(description="Kiswire Factory AI Hub collector")
    parser.add_argument("--once", action="store_true", help="Analisis metadata semua sumber DB sekali dan keluar")
    args = parser.parse_args()
    plant = os.getenv('PLANT_ID', 'KLG-01')
    print(f"Kiswire Factory AI Hub collector started for {plant}")

    started = time.monotonic()
    outcome = "success"
    analysis_model = MODEL
    try:
        metadata = call_hub("db1-metadata", timeout=90)
        if metadata.get("inaccessible") or metadata.get("failedSources"):
            outcome = "error"
        try:
            summary = summarize_db1(metadata)
        except RuntimeError as error:
            print(f"[OLLAMA] {error}", file=sys.stderr)
            summary = format_scan_summary(metadata)
            analysis_model = "metadata"
            outcome = "error"
        call_hub("db1-analysis", {"metadata": metadata, "summary": summary, "model": analysis_model})
        agent = metadata["agent"]
        print(f"[PostgreSQL] {agent['code']}: {agent['activeAssignments']} penugasan aktif, "
              f"{agent['classifications']} klasifikasi, {agent['scannedAssigned']}/{len(agent['assignedDatabases'])} "
              "pangkalan data yang ditugaskan diimbas.")
        for source in metadata.get("sources", []):
            print(f"[{source['id'].upper()}] {source['scanned']}/{source['visible']} pangkalan data diimbas.")
        for issue in metadata.get("issues", []):
            print(f"[{issue['source'].upper()}] {issue['name']}: {issue['status']}", file=sys.stderr)
        for source in metadata.get("failedSources", []):
            print(f"[{source.upper()}] Sumber tidak dapat diimbas sepenuhnya.", file=sys.stderr)
        print(f"[ANALYSIS] {analysis_model}: {summary}")
    except RuntimeError as error:
        print(f"[COLLECTION] {error}", file=sys.stderr)
        outcome = "error"

    try:
        call_hub("transactions", {
            "outcome": outcome, "plant": plant, "model": analysis_model,
            "duration": round((time.monotonic() - started) * 1000),
        })
        print("[AUDIT] AI transaction recorded.")
        recorded = True
    except RuntimeError as error:
        print(f"[AUDIT] {error}", file=sys.stderr)
        recorded = False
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
