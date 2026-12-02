"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button, FormField, Panel } from "@factory_ai/ui";
import styles from "../workflows.module.css";

type Field = {
  name: string;
  label: string;
  type?: "date" | "month" | "number" | "textarea" | "action";
  required?: boolean;
};

const reportFields: Field[] = [
  { name: "requester", label: "Requester", required: true },
  { name: "department", label: "Factory / department", required: true },
  { name: "month", label: "Report month", type: "month", required: true },
  { name: "asOf", label: "Report as-of date", type: "date", required: true },
  { name: "neededBy", label: "Needed by", type: "date" },
  { name: "reference", label: "Related ticket or reference" },
];

const lineFields: Field[] = [
  { name: "lot", label: "Lot / Ex-No", required: true },
  { name: "customer", label: "Customer / buyer", required: true },
  { name: "grade", label: "Grade" },
  { name: "diameter", label: "Diameter" },
  { name: "action", label: "Requested action", type: "action", required: true },
  { name: "postingDate", label: "Posting date, if different", type: "date" },
  { name: "qtyChange", label: "Qty change", type: "number" },
  { name: "weightChange", label: "Weight change", type: "number" },
  { name: "currentQty", label: "Current closing Qty", type: "number" },
  { name: "currentWeight", label: "Current closing weight", type: "number" },
  { name: "expectedQty", label: "Expected closing Qty", type: "number" },
  { name: "expectedWeight", label: "Expected closing weight", type: "number" },
  { name: "details", label: "Line details or existing transaction reference", type: "textarea" },
];

const evidenceFields: Field[] = [
  { name: "reason", label: "Reason for the adjustment", type: "textarea", required: true },
  { name: "filename", label: "Screenshot or report filename" },
];

const actions = [
  "Production adjustment",
  "Shipping adjustment",
  "Reverse or cancel an existing entry",
  "Correct the report display only",
  "Other adjustment",
];

function RequestField({ field, prefix = "" }: { field: Field; prefix?: string }) {
  const { name, label, type = "text", required } = field;
  const attributes = { name: prefix + name, required };

  return (
    <FormField
      className={type === "textarea" ? styles.wideField : undefined}
      label={<>{label}{required && <span className={styles.required} aria-hidden="true"> *</span>}</>}
    >
      {type === "action" ? (
        <select {...attributes} defaultValue="">
          <option value="" disabled>Select an action</option>
          {actions.map((action) => <option key={action}>{action}</option>)}
        </select>
      ) : type === "textarea" ? (
        <textarea
          {...attributes}
          rows={3}
          onInput={(event) => event.currentTarget.setCustomValidity("")}
        />
      ) : (
        <input
          {...attributes}
          type={type}
          step={type === "number" ? "any" : undefined}
          pattern={type === "month" ? "[0-9]{4}-(0[1-9]|1[0-2])" : type === "text" && required ? ".*\\S.*" : undefined}
          placeholder={type === "month" ? "YYYY-MM" : undefined}
        />
      )}
    </FormField>
  );
}

function summarySection(heading: string, fields: Field[], data: FormData, prefix = "") {
  const entries = fields.flatMap(({ name, label }) => {
    const value = String(data.get(prefix + name) ?? "").trim();
    return value ? [`${label}: ${value}`] : [];
  });

  return [heading, ...entries].join("\n");
}

export default function AdjustmentForm() {
  const [lineIds, setLineIds] = useState([1]);
  const nextLineId = useRef(2);
  const [summary, setSummary] = useState<string | null>(null);
  const summaryHeading = useRef<HTMLHeadingElement>(null);

  function addLine() {
    const id = nextLineId.current++;
    setLineIds((ids) => [...ids, id]);
    setSummary(null);
  }

  function removeLine(id: number) {
    setLineIds((ids) => ids.filter((lineId) => lineId !== id));
    setSummary(null);
  }

  function reviewRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const reason = form.elements.namedItem("reason") as HTMLTextAreaElement;
    if (!reason.value.trim()) {
      reason.setCustomValidity("Enter the reason for the adjustment.");
      reason.reportValidity();
      return;
    }

    const data = new FormData(form);
    const requestSummary = [
      summarySection("Report details", reportFields, data),
      ...lineIds.map((id, index) =>
        summarySection(`Adjustment line ${index + 1}`, lineFields, data, `line-${id}-`),
      ),
      summarySection("Reason and evidence", evidenceFields, data),
    ].join("\n\n");

    setSummary(requestSummary);
    requestAnimationFrame(() => summaryHeading.current?.focus());
  }

  return (
    <>
      <form className={styles.form} method="post" onSubmit={reviewRequest} onChange={() => setSummary(null)}>
        <Panel aria-labelledby="report-details">
          <h2 id="report-details">Report details</h2>
          <div className={styles.fields}>
            {reportFields.map((field) => <RequestField key={field.name} field={field} />)}
          </div>
        </Panel>

        <Panel aria-labelledby="adjustments">
          <h2 id="adjustments">Adjustments</h2>
          <p className={styles.hint}>Use one line per customer and grade, even when the lot number is the same. Enter negative amounts for reductions.</p>
          {lineIds.map((id, index) => (
            <fieldset key={id} className={styles.line}>
              <legend>Adjustment line {index + 1}</legend>
              <div className={styles.fields}>
                {lineFields.map((field) => <RequestField key={field.name} field={field} prefix={`line-${id}-`} />)}
              </div>
              {lineIds.length > 1 && (
                <Button
                  className={styles.remove}
                  variant="secondary"
                  type="button"
                  aria-label={`Remove adjustment line ${index + 1}`}
                  onClick={() => removeLine(id)}
                >
                  Remove line
                </Button>
              )}
            </fieldset>
          ))}
          <Button type="button" variant="secondary" onClick={addLine}>Add another line</Button>
        </Panel>

        <Panel aria-labelledby="reason-evidence">
          <h2 id="reason-evidence">Reason and evidence</h2>
          <div className={styles.fields}>
            {evidenceFields.map((field) => <RequestField key={field.name} field={field} />)}
          </div>
          <p className={styles.hint}>Mark the affected rows and the expected result in the screenshot or report.</p>
        </Panel>

        <Button type="submit" className={styles.review}>Review request</Button>
      </form>

      {summary && (
        <Panel className={styles.reviewPanel} aria-labelledby="request-summary">
          <h2 id="request-summary" ref={summaryHeading} tabIndex={-1}>Request summary</h2>
          <pre className={styles.summary}>{summary}</pre>
        </Panel>
      )}
    </>
  );
}
