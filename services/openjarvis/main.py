from fastapi import FastAPI
from pydantic import BaseModel
from factory_agents import get_agent

app = FastAPI(title="Factory AI", 
              description="Open Multi-Agent AI for Factory Operations", 
              version="0.0.1")

class Msg(BaseModel):
    division: str = "GENERAL"
    message: str
    session: dict = {}      # decoded JWT from NestJS (scopes enforced there too)

@app.post("/chat")
async def chat(m: Msg):
    agent = get_agent(m.division)
    return {"agent": agent.name, "reply": await agent.run(m.message, m.session)}

@app.get("/health")
def health(): return {"ok": True}
