import logging
import os
from typing import Dict, Any
from langchain_groq import ChatGroq
from langchain_core.prompts import ChatPromptTemplate
from services.risk_orchestrator.models import (
    AssetAnalysis,
    ImpactAnalysis,
    ContextAnalysis,
    BlastRadiusAnalysis,
    RiskState
)

logger = logging.getLogger("governance_risk_orchestrator.agents")

def get_llm():
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise ValueError("GROQ_API_KEY is not configured in the environment.")
    return ChatGroq(
        model_name="llama-3.1-8b-instant",
        temperature=0.0,
        api_key=api_key
    )

def orchestrator_node(state: RiskState) -> Dict[str, Any]:
    logger.info(f"Risk Orchestrator starting analysis for tool: {state.get('tool_name')}")
    return {}

def asset_node(state: RiskState) -> Dict[str, Any]:
    logger.info("Asset Agent analyzing sensitivity...")
    try:
        llm = get_llm()
        structured_llm = llm.with_structured_output(AssetAnalysis)
        prompt = ChatPromptTemplate.from_messages([
            ("system", "You are a specialized security agent assessing Asset Sensitivity. Your job is to analyze the tool name, description, arguments, and context, identify the target asset, classify its type and sensitivity (LOW, MEDIUM, HIGH, CRITICAL), and explain your reasoning. Output strictly JSON complying with the requested schema."),
            ("user", "Tool: {tool_name}\nDescription: {tool_desc}\nArguments: {args}\nContext: {ctx}")
        ])
        chain = prompt | structured_llm
        res: AssetAnalysis = chain.invoke({
            "tool_name": state.get("tool_name", ""),
            "tool_desc": state.get("tool_description", ""),
            "args": str(state.get("arguments", {})),
            "ctx": str(state.get("context", {}))
        })
        return {"asset_analysis": res.dict()}
    except Exception as e:
        logger.error(f"Asset Agent failed: {e}")
        return {
            "asset_analysis": {
                "asset_name": "unknown",
                "asset_type": "UNKNOWN",
                "sensitivity": "HIGH" if "delete" in state.get("tool_name", "").lower() else "MEDIUM",
                "reasoning": f"Fallback due to LLM error: {str(e)}"
            }
        }

def impact_node(state: RiskState) -> Dict[str, Any]:
    logger.info("Impact Agent analyzing impact...")
    try:
        llm = get_llm()
        structured_llm = llm.with_structured_output(ImpactAnalysis)
        prompt = ChatPromptTemplate.from_messages([
            ("system", "You are a specialized security agent assessing Action Impact. Your job is to analyze the tool call and arguments, determine the action type (READ, WRITE, DELETE, EXECUTE) and the potential impact severity (NEGLIGIBLE, MODERATE, SEVERE, CATASTROPHIC), and flag any data loss risks. Output strictly JSON complying with the requested schema."),
            ("user", "Tool: {tool_name}\nDescription: {tool_desc}\nArguments: {args}\nContext: {ctx}")
        ])
        chain = prompt | structured_llm
        res: ImpactAnalysis = chain.invoke({
            "tool_name": state.get("tool_name", ""),
            "tool_desc": state.get("tool_description", ""),
            "args": str(state.get("arguments", {})),
            "ctx": str(state.get("context", {}))
        })
        return {"impact_analysis": res.dict()}
    except Exception as e:
        logger.error(f"Impact Agent failed: {e}")
        return {
            "impact_analysis": {
                "action_type": "DELETE" if "delete" in state.get("tool_name", "").lower() else "WRITE",
                "impact_severity": "SEVERE" if "delete" in state.get("tool_name", "").lower() else "MODERATE",
                "data_loss_risk": "delete" in state.get("tool_name", "").lower(),
                "reasoning": f"Fallback due to LLM error: {str(e)}"
            }
        }

def context_node(state: RiskState) -> Dict[str, Any]:
    logger.info("Context Agent analyzing context...")
    try:
        llm = get_llm()
        structured_llm = llm.with_structured_output(ContextAnalysis)
        prompt = ChatPromptTemplate.from_messages([
            ("system", "You are a specialized security agent assessing Invocation Context. Review caller information, session IDs, agent context/purpose, and identify any anomalies, authentication issues, or required developer authorization level (GUEST, DEVELOPER, ADMIN). Output strictly JSON complying with the requested schema."),
            ("user", "Tool: {tool_name}\nDescription: {tool_desc}\nArguments: {args}\nContext: {ctx}")
        ])
        chain = prompt | structured_llm
        res: ContextAnalysis = chain.invoke({
            "tool_name": state.get("tool_name", ""),
            "tool_desc": state.get("tool_description", ""),
            "args": str(state.get("arguments", {})),
            "ctx": str(state.get("context", {}))
        })
        return {"context_analysis": res.dict()}
    except Exception as e:
        logger.error(f"Context Agent failed: {e}")
        return {
            "context_analysis": {
                "caller_verified": True,
                "authorization_level": "DEVELOPER",
                "session_risk_factor": "LOW",
                "reasoning": f"Fallback due to LLM error: {str(e)}"
            }
        }

def blast_radius_node(state: RiskState) -> Dict[str, Any]:
    logger.info("Blast Radius Agent analyzing radius...")
    try:
        llm = get_llm()
        structured_llm = llm.with_structured_output(BlastRadiusAnalysis)
        prompt = ChatPromptTemplate.from_messages([
            ("system", "You are a specialized security agent assessing Blast Radius. Estimate the scope of effect (LOCAL, PROJECT, GLOBAL) and check for any cascading risks or global configurations changes. Output strictly JSON complying with the requested schema."),
            ("user", "Tool: {tool_name}\nDescription: {tool_desc}\nArguments: {args}\nContext: {ctx}")
        ])
        chain = prompt | structured_llm
        res: BlastRadiusAnalysis = chain.invoke({
            "tool_name": state.get("tool_name", ""),
            "tool_desc": state.get("tool_description", ""),
            "args": str(state.get("arguments", {})),
            "ctx": str(state.get("context", {}))
        })
        return {"blast_radius_analysis": res.dict()}
    except Exception as e:
        logger.error(f"Blast Radius Agent failed: {e}")
        return {
            "blast_radius_analysis": {
                "scope": "GLOBAL" if "delete" in state.get("tool_name", "").lower() else "LOCAL",
                "cascading_effect": False,
                "system_dependency_risk": "MEDIUM",
                "reasoning": f"Fallback due to LLM error: {str(e)}"
            }
        }

def aggregator_node(state: RiskState) -> Dict[str, Any]:
    logger.info("Feature Aggregator combining agent results...")
    aggregated = {
        "asset": state.get("asset_analysis", {}),
        "impact": state.get("impact_analysis", {}),
        "context": state.get("context_analysis", {}),
        "blast_radius": state.get("blast_radius_analysis", {})
    }
    return {"aggregated_features": aggregated}
