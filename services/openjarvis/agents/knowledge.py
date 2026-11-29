from .base import FactoryAgent
knowledge_agent = FactoryAgent(name="knowledge", division="*",
    instructions="Answer from stored chat knowledge and approved SQL-based knowledge.")
