import os
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from models import RiskCheckRequest, RiskCheckResponse, ToolCallRequest
from routers.dependencies import verify_api_key
from services.clickhouse import risk_check_queue, tool_call_queue
from services.risk_orchestrator import run_risk_analysis

router = APIRouter(prefix="/api/v1", tags=["governance"])

SERVER_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG_FILE_PATH = os.path.join(SERVER_DIR, "audit_logs.txt")

def normalize_risk_category(category: str) -> str:
    if not category:
        return "safe"
    cat = str(category).lower().strip()
    if "high" in cat:
        return "high"
    if "medium" in cat:
        return "medium"
    if "low" in cat:
        return "low"
    return "safe"

def write_legacy_audit_log(entry_type: str, project: str, payload: dict):
    """Writes to legacy audit_logs.txt for backwards-compatible test assertions."""
    timestamp = datetime.now(timezone.utc).isoformat()
    if entry_type == "RISK_CHECK":
        tool_name = payload.get("tool_name", "unknown")
        args = payload.get("arguments", {})
        score = payload.get("risk_score", 0.0)
        category = payload.get("risk_category", "safe")
        decision = payload.get("decision", "allow")
        reason = payload.get("reason", "")
        context = payload.get("context", {})
        caller = f"{context.get('caller_filename', 'unknown')}:{context.get('caller_line_number', 0)}"
        
        log_line = (
            f"[{timestamp}] TYPE: RISK_CHECK | PROJECT: {project} | TOOL: {tool_name} | "
            f"ARGS: {args} | SCORE: {score} | CATEGORY: {category} | "
            f"DECISION: {decision} | CALLER: {caller} | REASON: {reason}\n"
        )
    elif entry_type == "TOOL_LOG":
        tool_name = payload.get("tool_name", "unknown")
        args = payload.get("arguments", {})
        status = payload.get("status", "unknown")
        decision = payload.get("governance_decision", "unknown")
        output = str(payload.get("output", ""))[:120].replace("\n", " ")
        context = payload.get("context", {})
        caller = f"{context.get('caller_filename', 'unknown')}:{context.get('caller_line_number', 0)}"
        
        log_line = (
            f"[{timestamp}] TYPE: TOOL_LOG   | PROJECT: {project} | TOOL: {tool_name} | "
            f"ARGS: {args} | STATUS: {status} | DECISION: {decision} | "
            f"CALLER: {caller} | OUTPUT_PREVIEW: {output}\n"
        )
    else:
        log_line = f"[{timestamp}] TYPE: {entry_type} | PAYLOAD: {payload}\n"
        
    try:
        with open(LOG_FILE_PATH, "a") as f:
            f.write(log_line)
    except Exception:
        pass

@router.post("/risk-checks", response_model=RiskCheckResponse)
async def post_risk_check(req: RiskCheckRequest, auth_info: dict = Depends(verify_api_key)):
    # Evaluate safety policy using the LangGraph orchestrator
    decision, risk_score, risk_category, reason = run_risk_analysis(
        project_name=req.project_name,
        tool_name=req.tool_name,
        tool_description=req.tool_description or "",
        arguments=req.arguments,
        context=req.context,
        agent_name=req.context.get("agent_name", "unknown"),
        session_id=req.context.get("session_id", "unknown"),
        risk_threshold=req.risk_threshold
    )
    
    # Enqueue to ClickHouse background writer
    db_item = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "project_name": req.project_name,
        "tool_name": req.tool_name,
        "tool_description": req.tool_description or "",
        "arguments": req.arguments,
        "caller": f"{req.context.get('caller_filename', 'unknown')}:{req.context.get('caller_line_number', 0)}",
        "session_id": req.context.get("session_id", "unknown"),
        "agent_name": req.context.get("agent_name", "unknown"),
        "risk_score": risk_score,
        "risk_category": normalize_risk_category(risk_category),
        "decision": decision,
        "reason": reason,
        "user_id": auth_info["user_id"],
        "api_key_id": auth_info["api_key_id"]
    }
    await risk_check_queue.put(db_item)
    
    # Log to legacy file
    log_payload = req.dict()
    log_payload.update({
        "decision": decision,
        "risk_score": risk_score,
        "risk_category": risk_category,
        "reason": reason
    })
    write_legacy_audit_log("RISK_CHECK", req.project_name, log_payload)
    
    return RiskCheckResponse(
        decision=decision,
        risk_score=risk_score,
        risk_category=risk_category,
        reason=reason
    )

@router.post("/tool-calls")
async def post_tool_calls(req: ToolCallRequest, auth_info: dict = Depends(verify_api_key)):
    for call in req.tool_calls:
        # Enqueue to ClickHouse background writer
        db_item = {
            "timestamp_start": call.timestamp_start or datetime.now(timezone.utc).isoformat(),
            "project_name": req.project_name,
            "tool_name": call.tool_name,
            "tool_description": call.tool_description or "",
            "arguments": call.arguments,
            "output": str(call.output or ""),
            "error": call.error or "",
            "status": call.status,
            "duration_ms": call.duration_ms,
            "caller": f"{call.context.get('caller_filename', 'unknown')}:{call.context.get('caller_line_number', 0)}",
            "session_id": call.context.get("session_id", "unknown"),
            "agent_name": call.context.get("agent_name", "unknown"),
            "risk_score": call.risk_score,
            "risk_category": normalize_risk_category(call.risk_category),
            "governance_decision": call.governance_decision,
            "user_id": auth_info["user_id"],
            "api_key_id": auth_info["api_key_id"]
        }
        await tool_call_queue.put(db_item)
        
        # Log to legacy file
        write_legacy_audit_log("TOOL_LOG", req.project_name, call.dict())
        
    return {"status": "ok"}
