from .base import FactoryAgent

it_agent = FactoryAgent(
    name="it", division="IT",
    instructions="You are the it division agent for Kiswire. Use workflows from the API.",
    tools=["get_workflow", "query_division_data"],
)
