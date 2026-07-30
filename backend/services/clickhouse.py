import asyncio
import json
import logging
import sys
import threading
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
import clickhouse_connect
from config import (
    CLICKHOUSE_DB_HOST,
    CLICKHOUSE_DB_USER,
    CLICKHOUSE_DB_PASSWORD,
    CLICKHOUSE_DB_PORT,
    CLICKHOUSE_DB_SECURE,
    CLICKHOUSE_DB_DATABASE
)

logger = logging.getLogger("governance_clickhouse")

client = None
client_lock = threading.Lock()

# Async Write Queues
risk_check_queue = asyncio.Queue()
tool_call_queue = asyncio.Queue()
background_tasks = []

def init_clickhouse():
    """Initializes connection to ClickHouse, creates tables, and verifies health."""
    global client
    try:
        logger.info(f"Connecting to ClickHouse (Host: {CLICKHOUSE_DB_HOST})...")
        client = clickhouse_connect.get_client(
            host=CLICKHOUSE_DB_HOST,
            username=CLICKHOUSE_DB_USER,
            password=CLICKHOUSE_DB_PASSWORD,
            port=CLICKHOUSE_DB_PORT,
            secure=CLICKHOUSE_DB_SECURE,
            database=CLICKHOUSE_DB_DATABASE
        )
        
        # Verify connection works
        with client_lock:
            client.command("SELECT 1")
        logger.info("ClickHouse connection verified successfully.")
        
        # 1. Create risk_checks table
        with client_lock:
            client.command("""
            CREATE TABLE IF NOT EXISTS risk_checks (
                timestamp DateTime64(3),
                project_name String,
                tool_name String,
                tool_description String,
                arguments String,
                caller String,
                session_id String,
                agent_name String,
                risk_score Float32,
                risk_category String,
                decision String,
                reason String
            ) ENGINE = MergeTree()
            ORDER BY (project_name, timestamp)
            """)
            
            # 2. Create tool_calls table
            client.command("""
            CREATE TABLE IF NOT EXISTS tool_calls (
                timestamp DateTime64(3),
                project_name String,
                tool_name String,
                tool_description String,
                arguments String,
                output String,
                error String,
                status String,
                duration_ms UInt32,
                caller String,
                session_id String,
                agent_name String,
                risk_score Float32,
                risk_category String,
                governance_decision String
            ) ENGINE = MergeTree()
            ORDER BY (project_name, timestamp)
            """)
            
            # 3. Create api_keys table
            client.command("""
            CREATE TABLE IF NOT EXISTS api_keys (
                api_key String,
                owner String,
                created_at DateTime64(3)
            ) ENGINE = MergeTree()
            ORDER BY api_key
            """)
        
        # Insert a default mock key if the table is completely empty
        with client_lock:
            count_res = client.query("SELECT count(*) FROM api_keys")
            if count_res.result_rows[0][0] == 0:
                logger.info("api_keys table is empty. Seeding default 'mock_key' for testing.")
                client.insert("api_keys", [("mock_key", "Developer", datetime.now(timezone.utc))], column_names=["api_key", "owner", "created_at"])
            
    except Exception as e:
        logger.critical(f"ClickHouse initialization failed: {e}. Server shutting down.")
        sys.exit(1)

def verify_health() -> bool:
    """Verifies that the ClickHouse client is alive and responsive."""
    if client is None:
        return False
    try:
        with client_lock:
            res = client.query("SELECT 1")
            return len(res.result_rows) > 0
    except Exception:
        return False

def is_api_key_valid(api_key: str) -> bool:
    """Checks if the provided API key exists in the api_keys database table."""
    if client is None:
        return False
    try:
        with client_lock:
            res = client.query("SELECT count(*) FROM api_keys WHERE api_key = %(api_key)s", parameters={"api_key": api_key})
            return res.result_rows[0][0] > 0
    except Exception as e:
        logger.error(f"Error validating api key from ClickHouse: {e}")
        return False

# Database insert batching workers
def _insert_risk_checks(batch: List[Dict[str, Any]]):
    try:
        data = []
        for item in batch:
            ts = datetime.fromisoformat(item["timestamp"]) if "timestamp" in item else datetime.now(timezone.utc)
            data.append((
                ts,
                item.get("project_name", "default-project"),
                item.get("tool_name", "unknown"),
                item.get("tool_description", ""),
                json.dumps(item.get("arguments", {})),
                item.get("caller", "unknown"),
                item.get("session_id", "unknown"),
                item.get("agent_name", "unknown"),
                float(item.get("risk_score", 0.0)),
                item.get("risk_category", "safe"),
                item.get("decision", "allow"),
                item.get("reason", "")
            ))
        with client_lock:
            client.insert("risk_checks", data, column_names=[
                "timestamp", "project_name", "tool_name", "tool_description", "arguments",
                "caller", "session_id", "agent_name", "risk_score", "risk_category", "decision", "reason"
            ])
    except Exception as e:
        logger.error(f"Failed to batch insert risk checks: {e}")

def _insert_tool_calls(batch: List[Dict[str, Any]]):
    try:
        data = []
        for item in batch:
            ts = datetime.fromisoformat(item["timestamp_start"]) if "timestamp_start" in item else datetime.now(timezone.utc)
            data.append((
                ts,
                item.get("project_name", "default-project"),
                item.get("tool_name", "unknown"),
                item.get("tool_description", ""),
                json.dumps(item.get("arguments", {})),
                str(item.get("output", "")),
                item.get("error", "") or "",
                item.get("status", "success"),
                int(item.get("duration_ms", 0)),
                item.get("caller", "unknown"),
                item.get("session_id", "unknown"),
                item.get("agent_name", "unknown"),
                float(item.get("risk_score", 0.0)),
                item.get("risk_category", "safe"),
                item.get("governance_decision", "allow")
            ))
        with client_lock:
            client.insert("tool_calls", data, column_names=[
                "timestamp", "project_name", "tool_name", "tool_description", "arguments",
                "output", "error", "status", "duration_ms", "caller", "session_id", "agent_name",
                "risk_score", "risk_category", "governance_decision"
            ])
    except Exception as e:
        logger.error(f"Failed to batch insert tool calls: {e}")

async def worker_risk_checks():
    while True:
        batch = []
        try:
            item = await risk_check_queue.get()
            batch.append(item)
            
            start_time = asyncio.get_event_loop().time()
            while len(batch) < 100:
                elapsed = asyncio.get_event_loop().time() - start_time
                if elapsed > 0.5:
                    break
                try:
                    item = risk_check_queue.get_nowait()
                    batch.append(item)
                    risk_check_queue.task_done()
                except asyncio.QueueEmpty:
                    await asyncio.sleep(0.05)
            
            await asyncio.to_thread(_insert_risk_checks, batch)
            risk_check_queue.task_done()
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.error(f"Worker risk-checks exception: {e}")
            await asyncio.sleep(1)

async def worker_tool_calls():
    while True:
        batch = []
        try:
            item = await tool_call_queue.get()
            batch.append(item)
            
            start_time = asyncio.get_event_loop().time()
            while len(batch) < 100:
                elapsed = asyncio.get_event_loop().time() - start_time
                if elapsed > 0.5:
                    break
                try:
                    item = tool_call_queue.get_nowait()
                    batch.append(item)
                    tool_call_queue.task_done()
                except asyncio.QueueEmpty:
                    await asyncio.sleep(0.05)
                    
            await asyncio.to_thread(_insert_tool_calls, batch)
            tool_call_queue.task_done()
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.error(f"Worker tool-calls exception: {e}")
            await asyncio.sleep(1)

def start_background_workers():
    global background_tasks
    background_tasks.append(asyncio.create_task(worker_risk_checks()))
    background_tasks.append(asyncio.create_task(worker_tool_calls()))
    logger.info("Database background logging consumers started.")

def stop_background_workers():
    for task in background_tasks:
        task.cancel()
    logger.info("Database background logging consumers stopped.")

# Analytics & Log fetching service methods
def fetch_logs(project_name: Optional[str] = None, session_id: Optional[str] = None, limit: int = 100) -> Dict[str, Any]:
    try:
        where_clauses = []
        params = {}
        if project_name:
            where_clauses.append("project_name = %(project_name)s")
            params["project_name"] = project_name
        if session_id:
            where_clauses.append("session_id = %(session_id)s")
            params["session_id"] = session_id
            
        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        
        with client_lock:
            rc_query = f"SELECT timestamp, project_name, tool_name, arguments, risk_score, risk_category, decision, reason, session_id, agent_name, caller FROM risk_checks {where_sql} ORDER BY timestamp DESC LIMIT {limit}"
            rc_res = client.query(rc_query, parameters=params)
            
            tc_query = f"SELECT timestamp, project_name, tool_name, arguments, output, error, status, duration_ms, risk_score, risk_category, governance_decision, session_id, agent_name, caller FROM tool_calls {where_sql} ORDER BY timestamp DESC LIMIT {limit}"
            tc_res = client.query(tc_query, parameters=params)
        
        risk_checks = []
        for row in rc_res.result_rows:
            risk_checks.append({
                "timestamp": row[0].isoformat(),
                "project_name": row[1],
                "tool_name": row[2],
                "arguments": json.loads(row[3]) if row[3] else {},
                "risk_score": row[4],
                "risk_category": row[5],
                "decision": row[6],
                "reason": row[7],
                "session_id": row[8],
                "agent_name": row[9],
                "caller": row[10]
            })
            
        tool_calls = []
        for row in tc_res.result_rows:
            tool_calls.append({
                "timestamp": row[0].isoformat(),
                "project_name": row[1],
                "tool_name": row[2],
                "arguments": json.loads(row[3]) if row[3] else {},
                "output": row[4],
                "error": row[5],
                "status": row[6],
                "duration_ms": row[7],
                "risk_score": row[8],
                "risk_category": row[9],
                "governance_decision": row[10],
                "session_id": row[11],
                "agent_name": row[12],
                "caller": row[13]
            })
            
        return {
            "risk_checks": risk_checks,
            "tool_calls": tool_calls
        }
    except Exception as e:
        logger.error(f"Error fetching logs from ClickHouse: {e}")
        return {"risk_checks": [], "tool_calls": []}

def fetch_analytics(project_name: Optional[str] = None) -> Dict[str, Any]:
    try:
        where_clause = "WHERE project_name = %(project_name)s" if project_name else ""
        params = {"project_name": project_name} if project_name else {}
        
        with client_lock:
            # 1. Total counts
            rc_count = client.query(f"SELECT count(*) FROM risk_checks {where_clause}", parameters=params).result_rows[0][0]
            tc_count = client.query(f"SELECT count(*) FROM tool_calls {where_clause}", parameters=params).result_rows[0][0]
            
            # 2. Blocked Rate
            blocked_where = f"WHERE status = 'blocked'" if not project_name else "WHERE project_name = %(project_name)s AND status = 'blocked'"
            tc_blocked = client.query(f"SELECT count(*) FROM tool_calls {blocked_where}", parameters=params).result_rows[0][0]
            blocked_rate = (tc_blocked / tc_count * 100) if tc_count > 0 else 0.0
            
            # 3. Latency Metrics
            success_where = f"WHERE status = 'success'" if not project_name else "WHERE project_name = %(project_name)s AND status = 'success'"
            avg_latency_res = client.query(f"SELECT avg(duration_ms) FROM tool_calls {success_where}", parameters=params).result_rows[0][0]
            avg_latency = avg_latency_res or 0.0
            
            # 4. Risk Category counts
            risk_dist_res = client.query(f"SELECT risk_category, count(*) FROM risk_checks {where_clause} GROUP BY risk_category", parameters=params)
            risk_distribution = {row[0]: row[1] for row in risk_dist_res.result_rows}
            
            # 5. Top Tools
            top_tools_res = client.query(f"SELECT tool_name, count(*) as count FROM tool_calls {where_clause} GROUP BY tool_name ORDER BY count DESC LIMIT 5", parameters=params)
            top_tools = [{row[0]: row[1]} for row in top_tools_res.result_rows]
            
            # 6. Active Projects
            projects_res = client.query("SELECT DISTINCT project_name FROM tool_calls")
            projects = [row[0] for row in projects_res.result_rows]
        
        return {
            "metrics": {
                "total_risk_checks": rc_count,
                "total_tool_calls": tc_count,
                "blocked_rate": round(blocked_rate, 2),
                "avg_latency_ms": round(avg_latency, 2)
            },
            "risk_distribution": risk_distribution,
            "top_tools": top_tools,
            "projects": projects
        }
    except Exception as e:
        logger.error(f"Error fetching analytics from ClickHouse: {e}")
        return {
            "metrics": {"total_risk_checks": 0, "total_tool_calls": 0, "blocked_rate": 0, "avg_latency_ms": 0},
            "risk_distribution": {},
            "top_tools": [],
            "projects": []
        }
