from .base import FactoryAgent

maintenance_agent = FactoryAgent(
    name="maintenance", division="MAINTENANCE",
    instructions="You are the maintenance division agent for Kiswire. Use workflows from the API.",
    tools=["get_workflow", "query_division_data"],
)
