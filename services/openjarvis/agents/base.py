import os
from dataclasses import dataclass, field

import httpx


@dataclass
class FactoryAgent:
    name: str
    division: str
    instructions: str | None
    tools: list[str] = field(default_factory=list)

    async def run(self, message: str, session: dict, *, system_prompt: str | None = None) -> str:
        prompt = system_prompt if system_prompt is not None else self.instructions
        if not prompt:
            raise ValueError("Agent instructions are unavailable")

        base_url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
        model = os.getenv("OLLAMA_MODEL", "qwen3:4b")
        # The Ollama 4B tag requires thinking. Enabling it keeps that output
        # in a separate field so the chat route can return only the answer.
        requires_thinking = model == "qwen3:4b"
        instructions = (
            f"{prompt}\n\n"
            "Answer the user's message directly. This chat only supports text replies. "
            "You have no access to tools, factory records, or other agents. "
            "If the request needs that access, explain the limitation."
        )
        # The verified session is for app authorization. Ollama only needs the prompt.
        timeout = httpx.Timeout(300.0 if requires_thinking else 120.0, connect=5.0)
        async with httpx.AsyncClient(timeout=timeout, trust_env=False) as client:
            response = await client.post(
                f"{base_url}/api/chat",
                json={
                    "model": model,
                    "messages": [
                        {"role": "system", "content": instructions},
                        {"role": "user", "content": message},
                    ],
                    "stream": False,
                    "think": requires_thinking,
                },
            )
        response.raise_for_status()
        payload = response.json()
        reply = payload.get("message") if isinstance(payload, dict) else None
        content = reply.get("content") if isinstance(reply, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Ollama returned no chat reply")
        return content.strip()
