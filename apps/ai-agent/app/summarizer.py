import json
import os
from urllib.error import HTTPError
from urllib.request import Request, urlopen

OLLAMA_API = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/") + "/api/chat"
MODEL = os.getenv("DEFAULT_LLM_MODEL", "qwen3:4b-instruct")


def ringkaskan_isu(rekod_list: list, db_asal: str = "db1") -> str:
    prompt = (
        f"Ringkaskan rekod dari {db_asal} dalam satu ayat Bahasa Melayu. "
        f"Kekalkan nama stesen dan tempoh jika dinyatakan. Rekod: {json.dumps(rekod_list, ensure_ascii=False)}"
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
    return summary.strip()
