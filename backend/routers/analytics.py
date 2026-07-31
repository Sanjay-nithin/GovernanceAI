from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from routers.dependencies import get_current_user
from services.clickhouse import fetch_logs, fetch_analytics

router = APIRouter(prefix="/api/v1", tags=["analytics"])

@router.get("/logs")
async def get_user_logs(
    project_name: Optional[str] = None,
    session_id: Optional[str] = None,
    limit: int = 100,
    user: dict = Depends(get_current_user)
):
    try:
        return fetch_logs(
            project_name=project_name,
            session_id=session_id,
            limit=limit,
            user_id=user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/analyse-logs")
@router.get("/analytics")
async def get_user_analytics(
    project_name: Optional[str] = None,
    user: dict = Depends(get_current_user)
):
    try:
        return fetch_analytics(
            project_name=project_name,
            user_id=user["id"]
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

