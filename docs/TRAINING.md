# Training: running Lead Engine day to day

For someone who will use the tool, not change it. About 30 minutes, best done side by side the first time.

## 1. What it is (5 min)

Open the dashboard and go to **How it works**. Press **Play walkthrough**. Each step shows what happens, the rule it follows and what happens if it fails. The point to take away: the computer finds and prepares; a person decides and sends.

## 2. The daily routine (10 min)

1. Click **Lead Engine – Run** on the desktop. You can close it; your phone gets a message when it's done (usually 10 to 20 minutes).
2. Open the Google Sheet, filter view **By score**. Light green rows are today's.
3. If the agent is on, open the **AgentReview** tab. Rows with `needsReview = TRUE` need you to read the draft first; the `reviewNote` says why.
4. For each lead you want to contact: tap **WhatsApp** or **Email**. The message is already filled in. Read it, change anything that sounds wrong, then send.
5. Set `status` to **Messaged** and fill `nextFollowUp` with a real date.
6. Stop at 15 to 20 WhatsApp messages a day. More than that risks the number being banned.

## 3. Follow-ups (5 min)

- Filter view **Follow up today** shows who is due.
- The agent's day-3 and day-7 drafts are in `AgentReview`. Use them as a starting point.
- A lead who says no: set `status` to **Dead**. Don't delete the row, or it comes back on a later run.

## 4. When something goes wrong (5 min)

| You see | It means | Do this |
|---|---|---|
| Phone: "Lead run failed at ..." | A step broke | Open n8n at `localhost:5678`, Executions, read the red node. The `Errors` tab has the same message |
| Phone: "0 new leads" | Everything found was already in the sheet or didn't qualify | Nothing. Add new rows to `Queries` if it keeps happening |
| A lead says "Not scored (AI step failed)" | Gemini didn't answer | Judge it yourself; the next run scores new leads again |
| Run icon does nothing | Already ran today | Use the Manual Trigger in n8n if you really need a second run |

## 5. Rules (5 min)

- Never send a message you haven't read.
- No prices in a first message.
- Don't scrape or bulk-check ads; use the **Check ads** link one lead at a time.
- Don't share the sheet or the `secrets/` folder.
