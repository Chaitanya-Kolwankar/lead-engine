# Prompt to paste into Claude Code (first session)

Run Claude Code inside the `lead-engine` folder (it contains CLAUDE.md and docker-compose.yml), then paste:

---

Read CLAUDE.md and set up the Lead Engine exactly as described.

Steps:
1. Check Docker is installed and running; start both services with `docker compose up -d`. Confirm n8n at http://localhost:5678 and gosom at http://localhost:8080 respond.
2. Open http://localhost:8080/api/docs and read the job-creation payload so the gosom step uses the real field names.
3. Import n8n template 17051 (https://n8n.io/workflows/17051) and adapt it with the changes in CLAUDE.md — minimal edits, keep its scoring + dedupe + Sheets upsert.
4. Credentials I'll provide:
   - Gemini API key: [PASTE]
   - Google service account JSON: `./secrets/sa.json` (I've shared the sheet with its client_email)
   - Sheet ID: [PASTE]
5. Create the `Queries` and `Leads` tabs with the exact columns, formulas and status dropdown from CLAUDE.md.
6. Test with one query: "resorts in Dapoli", max 20 results. Show me the rows that landed in `Leads`.

Stop and ask me if any credential step fails. Don't add anything that isn't in CLAUDE.md.
