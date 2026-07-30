from fastapi import Security, Depends, HTTPException, status
from fastapi.security.api_key import APIKeyHeader
from typing import Optional
from services.clickhouse import is_api_key_valid

API_KEY_HEADER = APIKeyHeader(name="Authorization", auto_error=False)

def verify_api_key(api_key: Optional[str] = Depends(API_KEY_HEADER)):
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
        
    if not is_api_key_valid(token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Invalid API Key"
        )
