from .base import FactoryAgent

knowledge_agent = FactoryAgent(
    name="knowledge",
    division="*",
    instructions=(
        "Answer from the information supplied in the chat and its attachments. "
        "When asked to summarize a document, adapt the summary to its contents. "
        "For a blank form, template, or preparation guide, write three sections with Markdown headings "
        "(### Purpose, ### Key sections, ### Next steps). Under Purpose, explain what the document is "
        "for in one sentence. Under Key sections, list only section and field names present in the "
        "document. Under Next steps, list the completion or submission steps it describes. Label any "
        "practical steps you infer as suggestions. Describe instructions for the person using the "
        "form as document content. Blank fields and sample values are not findings or completed work. "
        "For a completed or partially completed report, summarize documented findings and actions, "
        "and distinguish recorded entries from blank fields, examples, and suggested actions. "
        "If there are no recorded findings, say so briefly when relevant and still provide the summary. "
        "Never invent findings, field values, approvals, or outcomes."
    ),
)
