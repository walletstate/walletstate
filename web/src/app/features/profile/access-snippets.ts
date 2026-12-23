import type { AccessTarget } from '../../api/generated';

/** One MCP server of this deployment: the name a client keeps it under, and its address. */
export interface McpServer {
  readonly name: string;
  readonly url: string;
}

/**
 * Where MCP clients reach what a token of this target opens: the same origin the page is served from (nginx proxies
 * `/api`). The admin server has its own name, so both can be configured side by side.
 */
export const mcpServer = (origin: string, target: AccessTarget['kind']): McpServer =>
  target === 'Admin'
    ? { name: 'walletstate-admin', url: `${origin}/api/admin/mcp` }
    : { name: 'walletstate', url: `${origin}/api/mcp` };

/** The Claude Code command that adds the server with the token. */
export const claudeCodeCommand = ({ name, url }: McpServer, secret: string): string =>
  `claude mcp add --transport http ${name} ${url} --header "Authorization: Bearer ${secret}"`;

/** The `mcpServers` JSON for other MCP clients, pretty-printed. */
export const mcpConfig = ({ name, url }: McpServer, secret: string): string =>
  JSON.stringify(
    {
      mcpServers: {
        [name]: { type: 'http', url, headers: { Authorization: `Bearer ${secret}` } },
      },
    },
    null,
    2,
  );
