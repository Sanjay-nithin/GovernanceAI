import os
import sys
import logging
import dotenv

# Load environment variables from .env
dotenv.load_dotenv()

logger = logging.getLogger("governance_config")

CLICKHOUSE_DB_HOST = os.getenv("CLICKHOUSE_DB_HOST", "")
CLICKHOUSE_DB_USER = os.getenv("CLICKHOUSE_DB_USER", "default")
CLICKHOUSE_DB_PASSWORD = os.getenv("CLICKHOUSE_DB_PASSWORD", "")
CLICKHOUSE_DB_PORT = int(os.getenv("CLICKHOUSE_DB_PORT", "8443"))
CLICKHOUSE_DB_SECURE = os.getenv("CLICKHOUSE_DB_SECURE", "true").lower() in ("true", "1", "yes")
CLICKHOUSE_DB_DATABASE = os.getenv("CLICKHOUSE_DB_DATABASE", "default")

if not CLICKHOUSE_DB_HOST:
    logger.critical("CLICKHOUSE_DB_HOST is not set. A valid ClickHouse connection is required. Server exiting.")
    sys.exit(1)

DATABASE_URL = os.getenv("DATABASE_URL", "") or os.getenv("SUPABASE_URI", "")
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")
POSTGRESQL_PASSWORD = os.getenv("POSTGRESQL_PASSWORD", "")

if not SUPABASE_URL or not SUPABASE_KEY:
    logger.critical("SUPABASE_URL or SUPABASE_KEY is not set. Supabase credentials are required. Server exiting.")
    sys.exit(1)

if not DATABASE_URL and not POSTGRESQL_PASSWORD:
    logger.critical("Neither DATABASE_URL nor POSTGRESQL_PASSWORD is set. PostgreSQL connection requires credentials. Server exiting.")
    sys.exit(1)
