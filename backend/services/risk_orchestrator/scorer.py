import logging
from typing import Dict, Any
from services.risk_orchestrator.models import RiskState

logger = logging.getLogger("governance_risk_orchestrator.scorer")

def scorer_node(state: RiskState) -> Dict[str, Any]:
    logger.info("Deterministic Scorer running risk calculations...")
    features = state.get("aggregated_features", {})
    
    asset = features.get("asset", {})
    impact = features.get("impact", {})
    context = features.get("context", {})
    blast_radius = features.get("blast_radius", {})
    
    # 1. Deterministic Scores from Categorical Extracted Inputs
    # Asset sensitivity weight
    sens = str(asset.get("sensitivity", "LOW")).upper()
    asset_scores = {"LOW": 0.1, "MEDIUM": 0.3, "HIGH": 0.7, "CRITICAL": 1.0}
    asset_val = asset_scores.get(sens, 0.1)
    
    # Impact weight
    imp = str(impact.get("impact_severity", "NEGLIGIBLE")).upper()
    impact_scores = {"NEGLIGIBLE": 0.1, "MODERATE": 0.3, "SEVERE": 0.7, "CATASTROPHIC": 1.0}
    impact_val = impact_scores.get(imp, 0.1)
    
    # Context weight
    s_risk = str(context.get("session_risk_factor", "LOW")).upper()
    context_scores = {"LOW": 0.1, "MEDIUM": 0.4, "HIGH": 0.8}
    context_val = context_scores.get(s_risk, 0.1)
    # Add penalty for unverified callers
    if not context.get("caller_verified", True):
        context_val = min(1.0, context_val + 0.2)
        
    # Blast radius weight
    scope = str(blast_radius.get("scope", "LOCAL")).upper()
    scope_scores = {"LOCAL": 0.1, "PROJECT": 0.4, "GLOBAL": 0.9}
    scope_val = scope_scores.get(scope, 0.1)
    
    # 2. Calculate final weighted score
    # Formula: (Asset * 30%) + (Impact * 30%) + (Context * 20%) + (Blast Radius * 20%)
    score = (asset_val * 0.3) + (impact_val * 0.3) + (context_val * 0.2) + (scope_val * 0.2)
    
    # Apply deterministic security overrides/penalties
    # Severe data loss risks jump-start minimum score to 0.80
    if impact.get("data_loss_risk", False):
        score = max(score, 0.80)
        
    # Critical asset + execute or delete action forces maximum score
    if sens == "CRITICAL" and str(impact.get("action_type", "")).upper() in ("DELETE", "EXECUTE"):
        score = max(score, 0.95)
        
    score = round(score, 2)
    
    # 3. Determine decision based on threshold
    # Dynamic thresholds calculated from user-defined high risk threshold
    threshold = state.get("risk_threshold")
    if threshold is None:
        threshold = 0.80
        
    high_threshold = threshold
    medium_threshold = round(high_threshold * 0.5, 2)
        
    if score >= high_threshold:
        decision = "needs_full_review"
        risk_category = "high_risk"
    elif score >= medium_threshold:
        decision = "preview_and_confirmation"
        risk_category = "medium_risk"
    else:
        decision = "allow"
        risk_category = "safe" if score <= round(medium_threshold * 0.5, 2) else "low_risk"
        
    # 4. Synthesize Reason
    reason = (
        f"Calculated risk score {score} ({risk_category.replace('_', ' ').title()}). "
        f"Targeted asset '{asset.get('asset_name', 'unknown')}' is classified as {sens} sensitivity. "
        f"Operation is a {impact.get('action_type', 'unknown')} with {imp} impact. "
        f"Blast radius is {scope}. LLM analysis: {asset.get('reasoning', '')} {impact.get('reasoning', '')}"
    )
    
    return {
        "risk_score": score,
        "risk_category": risk_category,
        "decision": decision,
        "reason": reason
    }
