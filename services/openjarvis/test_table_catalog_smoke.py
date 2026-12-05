import asyncio, json, runpy, sys, types
from pathlib import Path
from uuid import uuid4
import httpx
from fastapi import HTTPException
agents = types.ModuleType("agents.base")
agents.ollama_settings = lambda: ("http://127.0.0.1:11434", "mock-model")
sys.modules["agents"] = types.ModuleType("agents")
sys.modules["agents.base"] = agents
api = types.ModuleType("api_client")
api.BASE = "http://127.0.0.1:9000"
sys.modules["api_client"] = api
env = runpy.run_path(str(Path(__file__).parent / "collectors" / "table_catalog.py"))
assert env["local_ollama_url"]("http://localhost:11434")
assert env["local_ollama_url"]("http://[::1]:11434")
assert not env["local_ollama_url"]("https://example.com")
assert not env["local_ollama_url"]("http://example.com@localhost")
points = []
class FakeClient:
    def __init__(self, **kwargs): pass
    async def __aenter__(self): return self
    async def __aexit__(self, *exc): pass
    async def post(self, url, **kwargs):
        points.append(url)
        if url.endswith("/source"):
            assert kwargs["headers"] == {"Authorization": "Bearer sample-capability"}
            data = {"factories": [], "divisions": [], "roles": [{"id": 4, "code": "division_viewer"}],
                    "objects": [{"index": 0, "database": "ksbproductdb", "kind": "stored procedure",
                                 "name": "FindBuyer", "columns": [], "parameters": ["@BuyerCode"]}]}
        else:
            assert "Authorization" not in kwargs.get("headers", {})
            assert kwargs["json"]["model"] == "mock-model"
            source = json.loads(kwargs["json"]["messages"][1]["content"])
            assert source["objects"][0]["database"] == "ksbproductdb"
            assert source["objects"][0]["kind"] == "stored procedure"
            assert source["objects"][0]["parameters"] == ["@BuyerCode"]
            assert source["roles"] == [{"id": 4, "code": "division_viewer"}]
            data = {"message": {"content": '{"items":[{"index":0,"factories":[],"divisions":[],"roles":[],"reason":"Unknown"}]}'}}
        return httpx.Response(200, json=data, request=httpx.Request("POST", url))
httpx.AsyncClient = FakeClient
async def main():
    run = uuid4()
    try: await env["classify_objects"](run, None)
    except HTTPException as e: assert e.status_code == 401
    else: raise AssertionError("Missing capability was accepted")
    got = await env["classify_objects"](run, types.SimpleNamespace(credentials="sample-capability"))
    assert got["items"][0]["roles"] == []
    assert got["items"][0]["reason"] == "Unknown"
    assert points == [f"http://127.0.0.1:9000/table-catalog/internal/{run}/source", "http://127.0.0.1:11434/api/chat"]
asyncio.run(main())
print("Python smoke passed: capability required, metadata-only handoff, local-model restriction.")
