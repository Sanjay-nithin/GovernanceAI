import asyncio
import json
import logging
import sys
import threading
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Optional

IST = timezone(timedelta(hours=5, minutes=30))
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
                reason String,
                user_id String,
                api_key_id Int32
            ) ENGINE = MergeTree()
            ORDER BY (user_id, project_name, timestamp)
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
                governance_decision String,
                user_id String,
                api_key_id Int32
            ) ENGINE = MergeTree()
            ORDER BY (user_id, project_name, timestamp)
            """)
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
                item.get("reason", ""),
                item.get("user_id", ""),
                int(item.get("api_key_id", 0))
            ))
        with client_lock:
            client.insert("risk_checks", data, column_names=[
                "timestamp", "project_name", "tool_name", "tool_description", "arguments",
                "caller", "session_id", "agent_name", "risk_score", "risk_category", "decision", "reason",
                "user_id", "api_key_id"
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
                item.get("governance_decision", "allow"),
                item.get("user_id", ""),
                int(item.get("api_key_id", 0))
            ))
        with client_lock:
            client.insert("tool_calls", data, column_names=[
                "timestamp", "project_name", "tool_name", "tool_description", "arguments",
                "output", "error", "status", "duration_ms", "caller", "session_id", "agent_name",
                "risk_score", "risk_category", "governance_decision", "user_id", "api_key_id"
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
def fetch_logs(project_name: Optional[str] = None, session_id: Optional[str] = None, limit: int = 100, user_id: Optional[str] = None) -> Dict[str, Any]:
    try:
        where_clauses = []
        params = {}
        if project_name:
            where_clauses.append("project_name = %(project_name)s")
            params["project_name"] = project_name
        if session_id:
            where_clauses.append("session_id = %(session_id)s")
            params["session_id"] = session_id
        if user_id is not None:
            where_clauses.append("user_id = %(user_id)s")
            params["user_id"] = user_id
            
        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        
        with client_lock:
            rc_query = f"SELECT timestamp, project_name, tool_name, arguments, risk_score, risk_category, decision, reason, session_id, agent_name, caller FROM risk_checks {where_sql} ORDER BY timestamp DESC LIMIT {limit}"
            rc_res = client.query(rc_query, parameters=params)
            
            tc_query = f"SELECT timestamp, project_name, tool_name, arguments, output, error, status, duration_ms, risk_score, risk_category, governance_decision, session_id, agent_name, caller FROM tool_calls {where_sql} ORDER BY timestamp DESC LIMIT {limit}"
            tc_res = client.query(tc_query, parameters=params)
        
        risk_checks = []
        for row in rc_res.result_rows:
            ts = row[0]
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            risk_checks.append({
                "timestamp": ts.astimezone(IST).isoformat(),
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
            ts = row[0]
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            tool_calls.append({
                "timestamp": ts.astimezone(IST).isoformat(),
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

def fetch_analytics(project_name: Optional[str] = None, user_id: Optional[str] = None) -> Dict[str, Any]:
    try:
        where_clauses = []
        params = {}
        if project_name:
            where_clauses.append("project_name = %(project_name)s")
            params["project_name"] = project_name
        if user_id is not None:
            where_clauses.append("user_id = %(user_id)s")
            params["user_id"] = user_id

        where_clause = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        
        with client_lock:
            # Query 1: Combined metrics from tool_calls
            tc_query = f"""
            SELECT 
                count(*), 
                countIf(status = 'blocked'), 
                avgIf(duration_ms, status = 'success'),
                groupUniqArray(project_name)
            FROM tool_calls 
            {where_clause}
            """
            tc_res = client.query(tc_query, parameters=params).result_rows[0]
            total_tool_calls = tc_res[0]
            tc_blocked = tc_res[1]
            avg_latency = tc_res[2] or 0.0
            projects = tc_res[3] or []
            blocked_rate = (tc_blocked / total_tool_calls * 100) if total_tool_calls > 0 else 0.0

            # Query 2: Risk distribution and total count from risk_checks
            rc_query = f"""
            SELECT risk_category, count(*) 
            FROM risk_checks 
            {where_clause} 
            GROUP BY risk_category
            """
            rc_rows = client.query(rc_query, parameters=params).result_rows
            risk_distribution = {row[0]: row[1] for row in rc_rows}
            total_risk_checks = sum(risk_distribution.values())

            # Query 3: Top Tools from tool_calls
            top_tools_query = f"""
            SELECT tool_name, count(*) as count 
            FROM tool_calls 
            {where_clause} 
            GROUP BY tool_name 
            ORDER BY count DESC 
            LIMIT 5
            """
            top_tools_rows = client.query(top_tools_query, parameters=params).result_rows
            top_tools = [{row[0]: row[1]} for row in top_tools_rows]
        
        return {
            "metrics": {
                "total_risk_checks": total_risk_checks,
                "total_tool_calls": total_tool_calls,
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
