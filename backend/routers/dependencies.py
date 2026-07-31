import hashlib
from fastapi import Security, Depends, HTTPException, status, Header
from fastapi.security.api_key import APIKeyHeader
from typing import Optional
from services.db import get_api_key_by_hash
from services.auth_utils import decode_jwt

API_KEY_HEADER = APIKeyHeader(name="Authorization", auto_error=False)

async def verify_api_key(api_key: Optional[str] = Depends(API_KEY_HEADER)):
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization Header or API Key"
        )
        
    # Standardize Bearer token extraction
    if api_key.startswith("Bearer "):
        token = api_key[7:]
    else:
        token = api_key
        
    # Hash token using SHA-256
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    
    key_details = get_api_key_by_hash(token_hash)
    if not key_details:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Invalid API Key"
        )
        
    return {
        "api_key_id": key_details["id"],
        "user_id": key_details["user_id"]
    }

async def get_current_user(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header"
        )
    
    token = authorization.split(" ")[1]
    
    try:
        payload = decode_jwt(token)
        return {
            "id": payload["id"],
            "email": payload.get("email")
        }
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(e)
        )
