from pydantic import BaseModel, Field
from typing import Dict, Any, List, Optional

class RiskCheckRequest(BaseModel):
    project_name: str = Field(..., example="support-agent")
    tool_name: str = Field(..., example="delete_user_data")
    tool_description: Optional[str] = Field(None, example="Deletes a user account")
    arguments: Any = Field(default_factory=dict)
    context: Dict[str, Any] = Field(default_factory=dict)
    risk_threshold: Optional[float] = Field(None, example=0.70)

class RiskCheckResponse(BaseModel):
    decision: str = Field(..., example="preview_and_confirmation")
    risk_score: float = Field(..., example=0.85)
    risk_category: str = Field(..., example="high_risk")
    reason: str = Field(..., example="Action is destructive")

class ToolCallItem(BaseModel):
    tool_name: str
    tool_description: Optional[str] = None
    arguments: Any = None
    output: Optional[Any] = None
    error: Optional[str] = None
    status: str = "success"
    duration_ms: int = 0
    timestamp_start: Optional[str] = None
    timestamp_end: Optional[str] = None
    context: Dict[str, Any] = Field(default_factory=dict)
    risk_score: float = 0.0
    risk_category: str = "safe"
    governance_decision: str = "allow"

class ToolCallRequest(BaseModel):
    project_name: str = Field(..., example="support-agent")
    tool_calls: List[ToolCallItem]
