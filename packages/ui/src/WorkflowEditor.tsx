"use client";
import * as React from "react";
import type { WorkflowDefinition } from "@factory_ai/types";
// Placeholder: JSON editor. Replace later with a drag-and-drop step builder.
export function WorkflowEditor({ value, onChange }: { value: WorkflowDefinition; onChange: (v: WorkflowDefinition) => void }) {
  const [text, setText] = React.useState(JSON.stringify(value, null, 2));
  return (
    <textarea rows={20} style={{ width: "100%", fontFamily: "monospace" }} value={text}
      onChange={(e) => { setText(e.target.value); try { onChange(JSON.parse(e.target.value)); } catch {} }} />
  );
}
