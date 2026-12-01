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

class PromptSession(BaseModel):
    session: AgentSession
    systemPrompt: str

async def authenticate(
    credentials: HTTPAuthorizationCredentials | None,
    prompt_agent: str | None,
) -> tuple[AgentSession, str | None]:
    unauthorized = HTTPException(401, "A valid session is required", headers={"WWW-Authenticate": "Bearer"})
    if credentials is None:
        raise unauthorized
    try:
        payload = await get_session(credentials.credentials, prompt_agent)
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 401:
            raise unauthorized from None
        if error.response.status_code == 404 and prompt_agent:
            raise HTTPException(503, "Agent prompt is unavailable from NestJS") from None
        raise HTTPException(503, "Session service is unavailable") from None
    except (httpx.RequestError, ValueError):
        raise HTTPException(503, "Session service is unavailable") from None

    if prompt_agent:
        try:
            response = PromptSession.model_validate(payload)
        except ValidationError:
            raise HTTPException(502, "NestJS returned an invalid agent session") from None
        if not response.systemPrompt.strip():
            raise HTTPException(502, "NestJS returned an empty agent prompt")
        return response.session, response.systemPrompt

    try:
        return AgentSession.model_validate(payload), None
    except ValidationError:
        raise unauthorized from None

@app.post("/chat")
async def chat(m: Msg, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    agent = get_agent(m.division)
    prompt_agent = agent.division if agent.instructions is None else None
    session, system_prompt = await authenticate(credentials, prompt_agent)
    logger.info(
        "Agent request agent=%r jarvis_user_id=%d group_id=%r user_id=%r",
        agent.name, session.sub, session.groupId, session.userId,
    )
    try:
        reply = await agent.run(m.message, session.model_dump(), system_prompt=system_prompt)
    except httpx.TimeoutException:
        raise HTTPException(504, "Ollama did not respond in time") from None
    except httpx.RequestError:
        raise HTTPException(503, "Ollama is unavailable. Check that it is running") from None
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 404:
            raise HTTPException(503, "Ollama chat is unavailable. Check the model and server URL") from None
        raise HTTPException(502, "Ollama could not complete the chat request") from None
    except (httpx.InvalidURL, ValueError):
        raise HTTPException(502, "Ollama chat failed. Check the server URL and model response") from None
    return {"agent": agent.name, "reply": reply}

@app.get("/health")
def health(): return {"ok": True}
