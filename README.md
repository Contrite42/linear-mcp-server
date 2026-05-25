# Linear MCP Server

Drive Linear from Claude Desktop, Cursor, Cline, or any MCP-compatible client. Nine tools cover the daily issue workflow: list and create issues, comment, update, list projects + cycles, and a quick "what's assigned to me" lookup.

Built for developers who run their backlog in Linear and want a conversational interface to it.

## What you get

- 9 production-ready MCP tools
- Single-file TypeScript source (`src/index.ts`) you can fork, audit, or extend
- Install snippets for Claude Desktop, Cursor, and Cline
- MIT licensed - use commercially, no attribution required

## Tools

| Tool | Purpose |
|---|---|
| `list_teams` | All teams (with key like ENG, OPS) |
| `list_issues` | Filter by team / assignee / state / priority |
| `get_issue` | Full detail for one issue (`ENG-123`) |
| `create_issue` | Create with title, description, priority, assignee, project, labels |
| `update_issue` | Patch title, description, priority, state, assignee |
| `comment_on_issue` | Post a markdown comment |
| `list_projects` | All active projects (optionally per team) |
| `list_cycles` | Cycles for a team with progress + issue count |
| `list_my_issues` | Issues assigned to the API key owner |

## Install

### 1. Build

```bash
npm install
npm run build
```

### 2. Get a Linear API key

`https://linear.app/settings/api` — create a personal API key. Save it.

### 3. Wire it in

#### Claude Desktop

`~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "linear": {
      "command": "node",
      "args": ["/absolute/path/to/linear-mcp-server/build/index.js"],
      "env": {
        "LINEAR_API_KEY": "lin_api_your_key_here"
      }
    }
  }
}
```

Restart Claude Desktop.

#### Cursor

`~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (project):

```json
{
  "mcpServers": {
    "linear": {
      "command": "node",
      "args": ["/absolute/path/to/linear-mcp-server/build/index.js"],
      "env": {
        "LINEAR_API_KEY": "lin_api_your_key_here"
      }
    }
  }
}
```

#### Cline (VS Code)

Same JSON shape - paste into Cline's MCP Servers settings.

## Usage examples

> "List all P1 issues in ENG team."
> Calls `list_issues` with team_key=ENG, priority=1.

> "Create an issue in ENG titled 'Investigate timeout on /api/users' with priority high and assign to me."
> Chains `list_teams` -> `create_issue`.

> "Show me what's on my plate this cycle."
> Calls `list_my_issues` then `list_cycles`.

> "Update ENG-456 to Done."
> Chains `get_issue` (to get UUID + state UUID) -> `update_issue`.

> "Comment on ENG-789 saying 'Repro confirmed on staging, working on fix.'"
> Calls `comment_on_issue`.

## Why this exists

Linear's web UI is good but tab-switching from your IDE to triage an issue, write a comment, and update status costs context. This server lets you stay in your AI client + drive the same operations via English.

## API notes

Linear's API is GraphQL. This server wraps the most common patterns. For anything more elaborate, you can extend `src/index.ts` directly - each tool is a short GraphQL query + tool registration.

The `create_issue` tool uses `teamId` from `list_teams`. The `update_issue` and `comment_on_issue` tools use the issue UUID (not the identifier like `ENG-123`). Use `get_issue` to find the UUID first if needed.

## License

MIT. Modify, redistribute, embed in client deliverables, no attribution required.
