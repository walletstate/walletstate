/** Where MCP clients reach this server: the same origin the page is served from (nginx proxies `/api`). */
export const mcpUrl = (origin: string): string => `${origin}/api/mcp`;

/** The Claude Code command that adds this server with the token. */
export const claudeCodeCommand = (url: string, secret: string): string =>
  `claude mcp add --transport http walletstate ${url} --header "Authorization: Bearer ${secret}"`;

/** The `mcpServers` JSON for other MCP clients, pretty-printed. */
export const mcpConfig = (url: string, secret: string): string =>
  JSON.stringify(
    {
      mcpServers: {
        walletstate: { type: 'http', url, headers: { Authorization: `Bearer ${secret}` } },
      },
    },
    null,
    2,
  );
