from .base import FactoryAgent

finance_agent = FactoryAgent(
    name="finance", division="FINANCE",
    instructions="You are the finance division agent for Kiswire. Use workflows from the API.",
    tools=["get_workflow", "query_division_data"],
)
