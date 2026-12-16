---
name: n8n-workflow-review
description: Review an n8n workflow (exported JSON or a Python builder that writes one) against docs/STANDARDS.md. Use when asked to review, audit, harden or check an n8n workflow, or before pushing a workflow change.
---

# Review an n8n workflow

1. **Run the machine checks first.**
   - In this repo: `npm run workflows && npm run audit`. For any other exported workflow: `node tools/audit.mjs path/to/workflow.json`.
   - Any `fail` blocks the change. List each `warn` in the review.
2. **Read the workflow as a person would.** Open the JSON (or the builder) and walk the nodes in order. For each node note: what it does, what it calls, what happens when it fails.
3. **Go through the checklist in `docs/STANDARDS.md`** and mark each line pass, fail or not applicable, with the node name as evidence.
4. **Look hardest at the AI steps.**
   - Is the output parsed against a schema, with a fallback when parsing fails?
   - Are drafts checked by code (not only by the model) before anyone treats them as ready?
   - Does low confidence go to a person?
   - Can a tool the agent holds reach anything it shouldn't (any URL, any sheet, any send)?
5. **Check what it costs.** Model calls per run, tokens per item, and whether a loop can multiply either. Compare with the budgets in `evals/cases.json`.
6. **Check that a change has a test.** A new rule needs an eval case in `evals/cases.json`; run `npm run evals`.
7. **Write the review** as:
   - one line: ship, ship after fixes, or don't ship
   - blocking issues, each with the node name and the fix
   - non-blocking suggestions
   - what you couldn't check (for example live credentials)

Never paste a credential, token or sheet id into the review. Never add a node that sends a message to a customer.
