from dataclasses import dataclass, field

@dataclass
class FactoryAgent:
    name: str
    division: str
    instructions: str
    tools: list[str] = field(default_factory=list)

    async def run(self, message: str, session: dict) -> str:
        # TODO: call Claude with self.instructions + tools; enforce session scopes
        raise NotImplementedError
