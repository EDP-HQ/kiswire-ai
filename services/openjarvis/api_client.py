"""All DB/workflow access goes through NestJS (9000). OpenJarvis never touches SQL directly."""
import os, httpx
BASE = os.getenv("API_BASE", "http://localhost:9000")
HEADERS = {"Authorization": f"Bearer {os.getenv('SERVICE_TOKEN', '')}"}

async def get_workflow(wf_id: int) -> dict:
    async with httpx.AsyncClient() as c:
        r = await c.get(f"{BASE}/workflows/{wf_id}", headers=HEADERS); r.raise_for_status()
        return r.json()          # published version only
