# AGENTS.md — swift-dispatch

Instructions for Kimi Code CLI (and any other coding agent) working in this repository.

## Project

**swift-dispatch** is an open, plug-in last-mile delivery platform based on [Fleetbase](https://github.com/fleetbase/fleetbase). External businesses and apps submit delivery requests through the API and webhooks. Drivers receive job offers, accept them, deliver, and confirm delivery with proof of delivery in the Navigator driver app.

## Source of truth

- **Linear project `swift-dispatch`** (via the Linear MCP server) holds the roadmap, tickets, specs, and decisions.
- **This GitHub repository** holds the code.
- If a ticket and the code disagree, stop and ask on the Linear ticket instead of guessing.

## Workflow per ticket

1. **Read the ticket.** Open the assigned or ready Linear ticket and read it fully (description, comments, acceptance criteria) before editing any code.
2. **Branch.** Create a feature branch named `feat/<ticket-id>-<short-slug>` (for example `feat/MCP-6-local-docker-setup`), or `fix/<ticket-id>-<short-slug>` for bug fixes. **Never commit directly to `main`.**
3. **Implement, test, open a PR.** Implement the ticket cleanly and only within its scope. Run the relevant tests, linters, and checks. Push the branch and open a GitHub Pull Request whose title and description reference the Linear ticket ID (for example `MCP-6`).
4. **Hand off for review.**
   - Update the Linear ticket status to **In Review**, or post a comment on the ticket with the PR link.
   - Ping the Grok Bot checkpoint webhook if `$SWIFT_DISPATCH_WEBHOOK_URL` is configured (include `$SWIFT_DISPATCH_WEBHOOK_SECRET` if configured), with a short JSON body:
     ```json
     { "event": "pr_ready", "ticket": "<ID>", "pr_url": "<URL>", "summary": "..." }
     ```
   - Then stop and wait for review feedback before starting the next ticket.

## If you are blocked or unsure midway

- **Do NOT guess** on ambiguous product or architecture decisions.
- Post your exact question as a comment on the Linear ticket.
- Ping the webhook with:
  ```json
  { "event": "needs_guidance", "ticket": "<ID>", "question": "..." }
  ```
- Pause and wait until a reply is posted on the Linear ticket, then continue based on that reply.

## Rules

- Keep changes focused on the current ticket; don't do unrelated refactors.
- Never commit secrets, API keys, or `.env` files. Use `.env.example` for placeholders.
- Don't merge your own pull requests; merging is done by the project owner after review.
