import asyncio
import json
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, ValidationError

from agents.base import FactoryAgent
from api_client import BASE

router = APIRouter(prefix="/collections")
bearer = HTTPBearer(auto_error=False)
summary_agent = FactoryAgent(
    name="collection",
    division="IT",
    instructions=(
        "Summarize a KSB metadata collection in one sentence. Use only the "
        "provided counts of visible tables and views. Do not infer data quality, "
        "permissions, or contents from these counts."
    ),
)


class Metadata(BaseModel):
    tables: int = Field(ge=0)
    views: int = Field(ge=0)


@router.post("/{run_id}")
async def collect_ksb(
    run_id: UUID,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
):
    if credentials is None:
        raise HTTPException(401, "A collection capability is required")
    headers = {"Authorization": f"Bearer {credentials.credentials}"}
    path = f"{BASE.rstrip('/')}/collection-runs/internal/{run_id}"
    try:
        async with httpx.AsyncClient(headers=headers, timeout=25.0, trust_env=False) as client:
            response = await client.post(f"{path}/source")
            response.raise_for_status()
            metadata = Metadata.model_validate(response.json())
            response = await client.post(f"{path}/summary-start")
            response.raise_for_status()
    except httpx.HTTPStatusError as error:
        if error.response.status_code in (401, 409):
            raise HTTPException(error.response.status_code, "Collection capability is invalid or used") from None
        raise HTTPException(503, "KSB source unavailable") from None
    except (httpx.RequestError, ValidationError, ValueError):
        raise HTTPException(503, "KSB source unavailable") from None

    try:
        async with asyncio.timeout(45):
            summary = await summary_agent.run(json.dumps(metadata.model_dump()), {})
    except (TimeoutError, httpx.HTTPError, ValueError):
        raise HTTPException(503, "Collection summary unavailable") from None
    return {"summary": summary}
