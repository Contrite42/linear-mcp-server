#!/usr/bin/env node
/**
 * Linear MCP Server
 *
 * Drive Linear from Claude Desktop, Cursor, or any MCP client.
 * Get a key at https://linear.app/settings/api
 *
 * Linear's API is GraphQL — this server wraps the most common queries + mutations
 * as MCP tools with simple inputs.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const KEY = process.env.LINEAR_API_KEY;
if (!KEY) {
  console.error("LINEAR_API_KEY env var is required");
  process.exit(1);
}

const ENDPOINT = "https://api.linear.app/graphql";

async function gql(query: string, variables: Record<string, unknown> = {}): Promise<unknown> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Linear ${res.status}: ${text.slice(0, 400)}`);
  const json = JSON.parse(text) as { data?: unknown; errors?: Array<{ message: string }> };
  if (json.errors?.length) throw new Error(`Linear GraphQL errors: ${json.errors.map((e) => e.message).join("; ")}`);
  return json.data;
}

const ok = (p: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(p, null, 2) }] });

const server = new McpServer({ name: "linear-mcp-server", version: "0.1.0" });

server.registerTool(
  "list_teams",
  {
    title: "List teams",
    description: "All teams in the workspace with their key (e.g., ENG, OPS) and id.",
    inputSchema: {},
  },
  async () => ok(await gql(`query { teams { nodes { id key name description } } }`))
);

server.registerTool(
  "list_issues",
  {
    title: "List issues with filters",
    description:
      "List issues. Filter by `team_key` (e.g. 'ENG'), `assignee_email`, `state` (e.g. 'In Progress'), `priority` (0=No priority, 1=Urgent, 2=High, 3=Medium, 4=Low). Returns up to 50.",
    inputSchema: {
      team_key: z.string().optional(),
      assignee_email: z.string().optional(),
      state: z.string().optional().describe("State name like 'In Progress' or 'Done'"),
      priority: z.number().int().min(0).max(4).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
  },
  async (args) => {
    const filters: string[] = [];
    if (args.team_key) filters.push(`team: { key: { eq: "${args.team_key}" } }`);
    if (args.assignee_email) filters.push(`assignee: { email: { eq: "${args.assignee_email}" } }`);
    if (args.state) filters.push(`state: { name: { eq: "${args.state}" } }`);
    if (args.priority !== undefined) filters.push(`priority: { eq: ${args.priority} }`);
    const filterStr = filters.length ? `filter: { ${filters.join(", ")} }` : "";
    const limit = args.limit ?? 50;
    return ok(
      await gql(`query {
        issues(${filterStr ? filterStr + ", " : ""}first: ${limit}) {
          nodes {
            id identifier title priority state { name } assignee { name email }
            team { key } project { name } createdAt updatedAt url
          }
        }
      }`)
    );
  }
);

server.registerTool(
  "get_issue",
  {
    title: "Get issue detail",
    description: "Full detail for one issue including description, comments count, labels.",
    inputSchema: { identifier: z.string().describe("Issue identifier like 'ENG-123'") },
  },
  async ({ identifier }) =>
    ok(
      await gql(
        `query($id: String!) {
          issue(id: $id) {
            id identifier title description priority url
            state { name type }
            assignee { name email }
            creator { name email }
            team { key name }
            project { name }
            labels { nodes { name color } }
            comments { totalCount }
            createdAt updatedAt
          }
        }`,
        { id: identifier }
      )
    )
);

server.registerTool(
  "create_issue",
  {
    title: "Create an issue",
    description:
      "Create a new issue. Requires `team_id` (use list_teams to find). Title required. Optional: description (markdown), priority (0-4), assignee_id, project_id, label_ids.",
    inputSchema: {
      team_id: z.string(),
      title: z.string(),
      description: z.string().optional(),
      priority: z.number().int().min(0).max(4).optional(),
      assignee_id: z.string().optional(),
      project_id: z.string().optional(),
      label_ids: z.array(z.string()).optional(),
    },
  },
  async (args) => {
    const input: Record<string, unknown> = {
      teamId: args.team_id,
      title: args.title,
    };
    if (args.description) input.description = args.description;
    if (args.priority !== undefined) input.priority = args.priority;
    if (args.assignee_id) input.assigneeId = args.assignee_id;
    if (args.project_id) input.projectId = args.project_id;
    if (args.label_ids?.length) input.labelIds = args.label_ids;
    return ok(
      await gql(
        `mutation($input: IssueCreateInput!) {
          issueCreate(input: $input) { success issue { id identifier title url } }
        }`,
        { input }
      )
    );
  }
);

server.registerTool(
  "update_issue",
  {
    title: "Update an issue",
    description:
      "Update issue fields. Provide `issue_id` (UUID, NOT identifier like ENG-123 — use get_issue to get the UUID). Any provided field gets updated.",
    inputSchema: {
      issue_id: z.string(),
      title: z.string().optional(),
      description: z.string().optional(),
      priority: z.number().int().min(0).max(4).optional(),
      state_id: z.string().optional(),
      assignee_id: z.string().optional(),
    },
  },
  async ({ issue_id, ...rest }) => {
    const input: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest)) {
      if (v === undefined) continue;
      const mapped = k === "state_id" ? "stateId" : k === "assignee_id" ? "assigneeId" : k;
      input[mapped] = v;
    }
    return ok(
      await gql(
        `mutation($id: String!, $input: IssueUpdateInput!) {
          issueUpdate(id: $id, input: $input) { success issue { id identifier title } }
        }`,
        { id: issue_id, input }
      )
    );
  }
);

server.registerTool(
  "comment_on_issue",
  {
    title: "Add a comment",
    description: "Post a markdown comment on an issue. Use the issue UUID, not the identifier.",
    inputSchema: { issue_id: z.string(), body: z.string() },
  },
  async ({ issue_id, body }) =>
    ok(
      await gql(
        `mutation($input: CommentCreateInput!) {
          commentCreate(input: $input) { success comment { id url } }
        }`,
        { input: { issueId: issue_id, body } }
      )
    )
);

server.registerTool(
  "list_projects",
  {
    title: "List projects",
    description: "All active projects in the workspace.",
    inputSchema: { team_key: z.string().optional() },
  },
  async ({ team_key }) => {
    const filter = team_key ? `(filter: { accessibleTeams: { some: { key: { eq: "${team_key}" } } } })` : "";
    return ok(
      await gql(`query {
        projects${filter} {
          nodes { id name description state progress targetDate url }
        }
      }`)
    );
  }
);

server.registerTool(
  "list_cycles",
  {
    title: "List cycles for a team",
    description: "Active + upcoming cycles for one team. Returns progress, dates, and issue count.",
    inputSchema: { team_id: z.string() },
  },
  async ({ team_id }) =>
    ok(
      await gql(
        `query($teamId: String!) {
          team(id: $teamId) {
            cycles(first: 10) {
              nodes {
                id number name startsAt endsAt progress completedIssueCountHistory
                issues { totalCount }
              }
            }
          }
        }`,
        { teamId: team_id }
      )
    )
);

server.registerTool(
  "list_my_issues",
  {
    title: "List issues assigned to me",
    description: "Open issues assigned to the API key's owner, grouped by state.",
    inputSchema: { include_done: z.boolean().optional() },
  },
  async ({ include_done }) => {
    const stateFilter = include_done ? "" : `, state: { type: { neq: "completed" } }`;
    return ok(
      await gql(`query {
        viewer {
          assignedIssues(filter: { ${stateFilter ? stateFilter.slice(2) : ""} }, first: 50) {
            nodes {
              identifier title priority state { name } team { key } url updatedAt
            }
          }
        }
      }`)
    );
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("linear-mcp-server running on stdio");
