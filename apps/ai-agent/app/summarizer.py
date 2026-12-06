import json
import os
import re
from urllib.error import HTTPError
from urllib.request import Request, urlopen

OLLAMA_API = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/") + "/api/chat"
MODEL = os.getenv("DEFAULT_LLM_MODEL", "qwen3:4b-instruct")


def summarize_db1(metadata: dict) -> str:
    facts = {field: metadata[field] for field in ("visible", "scanned", "inaccessible", "failed", "totals")}
    facts["sources"] = metadata.get("sources", [])
    prompt = (
        "Terangkan batas liputan imbasan metadata SQL Server ini dalam satu ayat Bahasa Melayu, maksimum 25 perkataan. "
        "Jika liputan separa, nyatakan bahawa kesimpulan hanya mewakili pangkalan data yang dapat diimbas. "
        "Akhiri ayat dengan noktah. Jangan tulis angka atau membuat kesimpulan tentang kandungan jadual. "
        f"Fakta: {json.dumps(facts, ensure_ascii=False)}"
    )
    request = Request(
        OLLAMA_API,
        data=json.dumps({
            "model": MODEL,
            "messages": [{"role": "user", "content": prompt}],
            "stream": False,
            "think": False,
            "options": {"temperature": 0, "num_predict": 128},
        }).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urlopen(request, timeout=120) as response:
            result = json.load(response)
    except HTTPError as error:
        raise RuntimeError(f"Ollama memulangkan HTTP {error.code} untuk {MODEL}.") from error
    except (OSError, ValueError) as error:
        raise RuntimeError(f"Gagal membaca respons Ollama pada {OLLAMA_API}: {error}") from error

    message = result.get("message") if isinstance(result, dict) else None
    summary = message.get("content") if isinstance(message, dict) else None
    if not isinstance(summary, str) or not summary.strip():
        raise RuntimeError(f"Ollama tidak memulangkan ringkasan untuk {MODEL}.")
    measured = format_scan_summary(metadata)
    commentary = re.match(r"[^.!?\d]{1,240}[.!?](?=\s|$)", " ".join(summary.split()))
    if commentary:
        return f"{measured} {commentary.group()}"
    return measured


def format_scan_summary(metadata: dict) -> str:
    totals = metadata["totals"]
    agent = metadata["agent"]
    coverage = " ".join(
        f"{source['id'].upper()} mengimbas {source['scanned']} daripada {source['visible']} pangkalan data."
        for source in metadata.get("sources", [])
    )
    measured = (
        f"{coverage + ' ' if coverage else ''}"
        f"Jumlah {metadata['scanned']} daripada {metadata['visible']} pangkalan data diimbas. "
        f"{metadata['inaccessible']} tidak tersedia kepada akaun pembaca dan {metadata['failed']} gagal diimbas. "
        f"Objek yang kelihatan: {totals['tables']} jadual, {totals['views']} view, "
        f"{totals['functions']} fungsi dan {totals['procedures']} prosedur tersimpan. "
        f"Penugasan PostgreSQL meliputi {len(agent['assignedDatabases'])} pangkalan data; "
        f"{agent['scannedAssigned']} diimbas. Katalog mempunyai {agent['classifications']} klasifikasi, "
        f"termasuk {agent['reviewed']} yang mempunyai hasil semakan."
    )
    failed_sources = metadata.get("failedSources", [])
    if failed_sources:
        measured += f" Sumber dengan kegagalan imbasan: {', '.join(failed_sources)}."
    return measured
