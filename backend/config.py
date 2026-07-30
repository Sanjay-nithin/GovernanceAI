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
