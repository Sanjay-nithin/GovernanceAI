import logging
import sys
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
from contextlib import asynccontextmanager

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("governance_server")

# Import services & routers
from services.clickhouse import init_clickhouse, start_background_workers, stop_background_workers, verify_health
from services.db import init_db
from routers import governance, analytics, auth

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Enforces database connectivity. If it fails, it calls sys.exit(1) and halts the server
    init_db()
    init_clickhouse()
    start_background_workers()
    logger.info("Governance Server successfully initialized.")
    yield
    stop_background_workers()
    logger.info("Governance Server shutting down.")

app = FastAPI(title="Governance AI Server", lifespan=lifespan)

# Configure CORS - allow all origins to ensure external agentic SDKs can access security gateways
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(governance.router)
app.include_router(analytics.router)
app.include_router(auth.router)

# Healthcheck endpoint (implemented directly in server.py as requested)
@app.get("/health", tags=["health"])
@app.get("/api/v1/health", tags=["health"])
async def health_check():
    """Health check endpoint to ensure configuration and DB connectivity are satisfied."""
    clickhouse_ok = verify_health()
    
    if not clickhouse_ok:
        return {
            "status": "unhealthy",
            "database": "disconnected",
            "message": "ClickHouse connection verification failed."
        }
        
    return {
        "status": "healthy",
        "database": "connected",
        "message": "All configurations are satisfied and database is active."
    }

from mangum import Mangum
handler = Mangum(app)

def main():
    port = 8000
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
            
    logger.info(f"Starting FastAPI Governance Server on port {port}...")
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")

if __name__ == "__main__":
    main()
