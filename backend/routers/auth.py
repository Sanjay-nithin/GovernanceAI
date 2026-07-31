import secrets
import hashlib
import logging
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from typing import Optional
from routers.dependencies import get_current_user
import services.db as db
from services.auth_utils import hash_password, verify_password, create_jwt

router = APIRouter(prefix="/api/v1", tags=["auth"])
logger = logging.getLogger("governance_auth")

class AuthRequest(BaseModel):
    email: str
    password: str

class APIKeyCreateRequest(BaseModel):
    name: str

@router.post("/register")
async def register(req: AuthRequest):
    if not req.email or not req.password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email and password are required"
        )
    try:
        existing_user = db.get_user_by_email(req.email)
        if existing_user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="User already exists"
            )
        hashed_password = hash_password(req.password)
        user_id = db.create_user(req.email, hashed_password)
        logger.info(f"Registered user: {req.email} ({user_id})")
        return {
            "id": user_id,
            "email": req.email,
            "message": "User registered successfully"
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Registration error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Registration failed: {e}"
        )

@router.post("/login")
async def login(req: AuthRequest):
    if not req.email or not req.password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email and password are required"
        )
    try:
        user = db.get_user_by_email(req.email)
        if not user or not verify_password(req.password, user["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid login credentials"
            )
        token = create_jwt({"id": user["id"], "email": user["email"]})
        logger.info(f"User logged in successfully: {req.email}")
        return {
            "access_token": token,
            "user": {
                "id": user["id"],
                "email": user["email"]
            }
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Login error: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Login failed: {e}"
        )

@router.post("/api-keys")
async def create_new_api_key(req: APIKeyCreateRequest, user: dict = Depends(get_current_user)):
    try:
        # Generate raw API key: gov_ + 24 characters of random hex
        raw_key = "gov_" + secrets.token_hex(12)
        
        # Hash it using SHA-256
        key_hash = hashlib.sha256(raw_key.encode()).hexdigest()
        
        # Create preview: e.g. gov_1234...5678
        key_preview = raw_key[:8] + "..." + raw_key[-4:]
        
        # Save key hash and preview to Supabase Postgres
        key_id = db.create_api_key(
            user_id=user["id"],
            key_hash=key_hash,
            key_preview=key_preview,
            name=req.name
        )
        
        return {
            "id": key_id,
            "api_key": raw_key,
            "name": req.name,
            "key_preview": key_preview
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate API Key: {e}"
        )

@router.get("/api-keys")
async def list_user_api_keys(user: dict = Depends(get_current_user)):
    try:
        keys = db.get_user_api_keys(user_id=user["id"])
        return keys
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to retrieve API Keys: {e}"
        )
