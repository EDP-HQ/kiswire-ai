import logging
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from api_client import get_session
from factory_agents import get_agent

app = FastAPI(title="Factory AI", 
              description="Open Multi-Agent AI for Factory Operations", 
              version="0.0.1")

logger = logging.getLogger("uvicorn.error")
bearer = HTTPBearer(auto_error=False)

class Msg(BaseModel):
    model_config = ConfigDict(extra="forbid")

    division: str = "GENERAL"
    message: str

class AgentSession(BaseModel):
    sub: int = Field(gt=0)
    groupId: str = Field(min_length=1, max_length=2)
    userId: str = Field(min_length=1, max_length=20)
    displayName: str
    divisionId: int | None
    divisionCode: str | None
    factoryId: int | None
    roles: list[str]
    scopes: list[dict]

async def authenticate(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> AgentSession:
    unauthorized = HTTPException(401, "A valid session is required", headers={"WWW-Authenticate": "Bearer"})
    if credentials is None:
        raise unauthorized
    try:
        session = await get_session(credentials.credentials)
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 401:
            raise unauthorized from None
        raise HTTPException(503, "Session service is unavailable") from None
    except (httpx.RequestError, ValueError):
        raise HTTPException(503, "Session service is unavailable") from None

    try:
        return AgentSession.model_validate(session)
    except ValidationError:
        raise unauthorized from None

@app.post("/chat")
async def chat(m: Msg, session: Annotated[AgentSession, Depends(authenticate)]):
    agent = get_agent(m.division)
    logger.info(
        "Agent request agent=%r jarvis_user_id=%d group_id=%r user_id=%r",
        agent.name, session.sub, session.groupId, session.userId,
    )
    try:
        reply = await agent.run(m.message, session.model_dump())
    except NotImplementedError:
        raise HTTPException(501, "This agent does not support chat yet") from None
    return {"agent": agent.name, "reply": reply}

@app.get("/health")
def health(): return {"ok": True}
