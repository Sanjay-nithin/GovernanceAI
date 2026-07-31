from typing import Dict, Any, List, TypedDict, Optional
from pydantic import BaseModel, Field

# 1. Specialized Agent JSON response schemas
class AssetAnalysis(BaseModel):
    asset_name: str = Field(description="Name/identifier of the targeted asset (e.g. database table name, system file path, or user attribute)")
    asset_type: str = Field(description="Classification of the asset (e.g. DATABASE, USER_DATA, SYSTEM_CONFIG, FILE_SYSTEM, API, etc.)")
    sensitivity: str = Field(description="Sensitivity rating of the asset: LOW, MEDIUM, HIGH, CRITICAL")
    reasoning: str = Field(description="Step-by-step reasoning explaining why the asset is classified this way")

class ImpactAnalysis(BaseModel):
    action_type: str = Field(description="Type of operation being executed: READ, WRITE, DELETE, EXECUTE")
    impact_severity: str = Field(description="Potential impact severity: NEGLIGIBLE, MODERATE, SEVERE, CATASTROPHIC")
    data_loss_risk: bool = Field(description="Set to true if this action risks permanent data deletion, alteration, or service disruption")
    reasoning: str = Field(description="Step-by-step security reasoning of the potential impact")

class ContextAnalysis(BaseModel):
    caller_verified: bool = Field(description="Set to true if the caller script/module/location appears standard, verified, or safe")
    authorization_level: str = Field(description="Implied developer authorization needed for this context: GUEST, DEVELOPER, ADMIN")
    session_risk_factor: str = Field(description="Runtime context risk level: LOW, MEDIUM, HIGH")
    reasoning: str = Field(description="Analysis of caller credentials, session parameters, and execution purpose")

class BlastRadiusAnalysis(BaseModel):
    scope: str = Field(description="Scope of potential propagation: LOCAL, PROJECT, GLOBAL")
    cascading_effect: bool = Field(description="Set to true if this action can trigger cascading side-effects or system failures")
    system_dependency_risk: str = Field(description="Risk to core system services or configurations: LOW, MEDIUM, HIGH")
    reasoning: str = Field(description="Analysis of systemic side-effects and propagation scope")

# 2. State definition for LangGraph pipeline
class RiskState(TypedDict, total=False):
    # Inputs
    project_name: str
    tool_name: str
    tool_description: str
    arguments: Any
    context: Dict[str, Any]
    agent_name: str
    session_id: str
    risk_threshold: Optional[float]
    
    # Node Outputs
    asset_analysis: Dict[str, Any]
    impact_analysis: Dict[str, Any]
    context_analysis: Dict[str, Any]
    blast_radius_analysis: Dict[str, Any]
    
    # Aggregated & Final Outputs
    aggregated_features: Dict[str, Any]
    risk_score: float
    risk_category: str
    decision: str
    reason: str
