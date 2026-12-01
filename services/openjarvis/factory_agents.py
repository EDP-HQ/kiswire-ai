"""Registry only. Code = what agents CAN do. Workflows (JARVIS_DB) = what they DO."""
from agents.base import FactoryAgent
from agents.general import general_agent
from agents.knowledge import knowledge_agent
from agents.maintenance import maintenance_agent
from agents.it import it_agent
from agents.finance import finance_agent

REGISTRY = {
    "GENERAL": general_agent,
    "KNOWLEDGE": knowledge_agent,
    "MAINTENANCE": maintenance_agent,
    "IT": it_agent,
    "FINANCE": finance_agent,
    "CODE": FactoryAgent(name="code", division="CODE", instructions=None),
    "OPS": FactoryAgent(name="ops", division="OPS", instructions=None),
    "SYSTEM": FactoryAgent(name="system", division="SYSTEM", instructions=None),
}

def get_agent(division: str):
    return REGISTRY.get(division.upper(), general_agent)
