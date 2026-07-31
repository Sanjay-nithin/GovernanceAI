import os
import time
import json
import base64
import hmac
import hashlib
import secrets

JWT_SECRET = os.environ.get("POSTGRESQL_PASSWORD", "governance_default_secret_key_12345")

def hash_password(password: str) -> str:
    """Hashes a password using PBKDF2 with SHA-256 and a random salt."""
    salt = secrets.token_bytes(16)
    hash_bytes = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, 100000)
    return f"{salt.hex()}:{hash_bytes.hex()}"

def verify_password(password: str, hashed: str) -> bool:
    """Verifies a password against its PBKDF2 hash."""
    try:
        salt_hex, hash_hex = hashed.split(":")
        salt = bytes.fromhex(salt_hex)
        hash_bytes = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, 100000)
        return secrets.compare_digest(hash_bytes.hex(), hash_hex)
    except Exception:
        return False

def base64url_encode(data: bytes) -> str:
    """Encodes bytes to base64url string without padding."""
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('utf-8')

def base64url_decode(data: str) -> bytes:
    """Decodes a base64url string back to bytes, adding padding back if necessary."""
    padding = '=' * (4 - len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)

def create_jwt(payload: dict, expires_in: int = 86400) -> str:
    """Creates a signed JWT-like token string."""
    header = {"alg": "HS256", "typ": "JWT"}
    full_payload = payload.copy()
    full_payload["exp"] = int(time.time()) + expires_in
    
    header_b64 = base64url_encode(json.dumps(header).encode('utf-8'))
    payload_b64 = base64url_encode(json.dumps(full_payload).encode('utf-8'))
    
    message = f"{header_b64}.{payload_b64}"
    signature = hmac.new(JWT_SECRET.encode('utf-8'), message.encode('utf-8'), hashlib.sha256).digest()
    signature_b64 = base64url_encode(signature)
    
    return f"{message}.{signature_b64}"

def decode_jwt(token: str) -> dict:
    """Decodes and validates a signed JWT token, raising ValueError if invalid or expired."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            raise ValueError("Token does not consist of header, payload, and signature")
        
        header_b64, payload_b64, signature_b64 = parts
        message = f"{header_b64}.{payload_b64}"
        
        # Verify signature
        expected_signature = hmac.new(JWT_SECRET.encode('utf-8'), message.encode('utf-8'), hashlib.sha256).digest()
        expected_signature_b64 = base64url_encode(expected_signature)
        
        if not hmac.compare_digest(signature_b64, expected_signature_b64):
            raise ValueError("Signature mismatch")
            
        payload = json.loads(base64url_decode(payload_b64).decode('utf-8'))
        
        # Check expiration
        if payload.get("exp", 0) < time.time():
            raise ValueError("Token has expired")
            
        return payload
    except Exception as e:
        raise ValueError(f"Invalid token: {e}")
