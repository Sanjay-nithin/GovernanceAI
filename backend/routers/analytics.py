from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from routers.dependencies import verify_api_key
from services.clickhouse import fetch_logs, fetch_analytics

router = APIRouter(prefix="/api/v1", tags=["analytics"])

@router.get("/logs", dependencies=[Depends(verify_api_key)])
async def get_logs(
    project_name: Optional[str] = None, 
    session_id: Optional[str] = None, 
    limit: int = 100
):
    try:
        return fetch_logs(project_name=project_name, session_id=session_id, limit=limit)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/analytics", dependencies=[Depends(verify_api_key)])
async def get_analytics(project_name: Optional[str] = None):
    try:
        return fetch_analytics(project_name=project_name)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
