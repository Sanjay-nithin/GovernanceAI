import os
import logging
import psycopg2
from contextlib import contextmanager

logger = logging.getLogger("governance_db")

from config import DATABASE_URL, SUPABASE_URL, POSTGRESQL_PASSWORD

# Parse Supabase Postgres connection parameters
# Extract project reference host name from Supabase URL
# e.g., "https://ejvsudyjcwryluqujwvn.supabase.co" -> "db.ejvsudyjcwryluqujwvn.supabase.co"
project_ref = ""
if "https://" in SUPABASE_URL:
    project_ref = SUPABASE_URL.split("https://")[1].split(".supabase.co")[0]

DB_HOST = f"db.{project_ref}.supabase.co" if project_ref else "localhost"
DB_PORT = 5432
DB_USER = "postgres"
DB_PASSWORD = POSTGRESQL_PASSWORD
DB_NAME = "postgres"

@contextmanager
def get_db_connection():
    if DATABASE_URL:
        conn = psycopg2.connect(DATABASE_URL)
    else:
        conn = psycopg2.connect(
            host=DB_HOST,
            port=DB_PORT,
            user=DB_USER,
            password=DB_PASSWORD,
            database=DB_NAME
        )
    try:
        yield conn
    finally:
        conn.close()

def init_db():
    """Initializes PostgreSQL tables for users and API keys if they do not exist."""
    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                # Create users table
                cur.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    email VARCHAR(255) NOT NULL UNIQUE,
                    password_hash VARCHAR(255) NOT NULL,
                    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
                );
                """)
                # Create api_keys table
                cur.execute("""
                CREATE TABLE IF NOT EXISTS api_keys (
                    id SERIAL PRIMARY KEY,
                    user_id UUID NOT NULL,
                    key_hash VARCHAR(64) NOT NULL UNIQUE,
                    key_preview VARCHAR(50) NOT NULL,
                    name VARCHAR(100) NOT NULL,
                    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
                );
                """)
                conn.commit()
        logger.info("Supabase PostgreSQL initialized successfully.")
    except Exception as e:
        logger.critical(f"Failed to initialize Supabase PostgreSQL: {e}")
        raise e

def create_user(email: str, password_hash: str) -> str:
    """Inserts a new user and returns their UUID string."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
            INSERT INTO users (email, password_hash)
            VALUES (%s, %s) RETURNING id;
            """, (email, password_hash))
            user_id = cur.fetchone()[0]
            conn.commit()
            return str(user_id)

def get_user_by_email(email: str):
    """Retrieves a user profile by their email."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
            SELECT id, email, password_hash, created_at FROM users WHERE email = %s;
            """, (email,))
            row = cur.fetchone()
            if row:
                return {
                    "id": str(row[0]),
                    "email": row[1],
                    "password_hash": row[2],
                    "created_at": row[3]
                }
            return None

def create_api_key(user_id: str, key_hash: str, key_preview: str, name: str) -> int:
    """Inserts a new API key and returns its ID."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
            INSERT INTO api_keys (user_id, key_hash, key_preview, name)
            VALUES (%s, %s, %s, %s) RETURNING id;
            """, (user_id, key_hash, key_preview, name))
            key_id = cur.fetchone()[0]
            conn.commit()
            return key_id

def get_api_key_by_hash(key_hash: str):
    """Retrieves an API key and its owner details from its hash."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
            SELECT id, user_id, key_preview, name, created_at FROM api_keys WHERE key_hash = %s;
            """, (key_hash,))
            row = cur.fetchone()
            if row:
                return {
                    "id": row[0],
                    "user_id": str(row[1]),
                    "key_preview": row[2],
                    "name": row[3],
                    "created_at": row[4]
                }
            return None

def get_user_api_keys(user_id: str):
    """Lists all API keys owned by a specific user."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
            SELECT id, key_preview, name, created_at FROM api_keys WHERE user_id = %s ORDER BY created_at DESC;
            """, (user_id,))
            rows = cur.fetchall()
            return [
                {
                    "id": row[0],
                    "key_preview": row[1],
                    "name": row[2],
                    "created_at": row[3].isoformat()
                }
                for row in rows
            ]
