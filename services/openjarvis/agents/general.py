from .base import FactoryAgent
general_agent = FactoryAgent(
    name="general", division="*",
    instructions="Orchestrator: classify the request and route it to the right division agent.",
)
