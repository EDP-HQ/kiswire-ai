"""All DB/workflow access goes through NestJS (9000). OpenJarvis never touches SQL directly."""
import os, httpx
BASE = os.getenv("API_BASE", "http://localhost:9000")
HEADERS = {"Authorization": f"Bearer {os.getenv('SERVICE_TOKEN', '')}"}

async def get_session(token: str, prompt_agent: str | None = None) -> dict:
    path = f"/auth/agent-session/{prompt_agent}" if prompt_agent else "/auth/me"
    async with httpx.AsyncClient(timeout=5.0) as client:
        response = await client.get(f"{BASE}{path}", headers={"Authorization": f"Bearer {token}"})
        response.raise_for_status()
        return response.json()

async def get_workflow(wf_id: int) -> dict:
    async with httpx.AsyncClient() as c:
        r = await c.get(f"{BASE}/workflows/{wf_id}", headers=HEADERS); r.raise_for_status()
        return r.json()          # published version only
