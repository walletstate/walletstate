import { claudeCodeCommand, mcpConfig, mcpServer } from './access-snippets';

describe('access snippets', () => {
  const origin = 'https://walletstate.example.com';

  it.each([
    ['Wallet', 'walletstate', `${origin}/api/mcp`],
    ['Admin', 'walletstate-admin', `${origin}/api/admin/mcp`],
  ] as const)('gives the %s target its own name and endpoint', (kind, name, url) => {
    expect(mcpServer(origin, kind)).toEqual({ name, url });
  });

  it.each(['Wallet', 'Admin'] as const)(
    'fills the Claude Code command for the %s target',
    (kind) => {
      const server = mcpServer(origin, kind);
      expect(claudeCodeCommand(server, 'wsat_abc')).toBe(
        `claude mcp add --transport http ${server.name} ${server.url} --header "Authorization: Bearer wsat_abc"`,
      );
    },
  );

  it.each(['Wallet', 'Admin'] as const)(
    'writes the JSON configuration for the %s target, indented',
    (kind) => {
      const { name, url } = mcpServer(origin, kind);
      const text = mcpConfig({ name, url }, 'wsat_abc');
      expect(JSON.parse(text)).toEqual({
        mcpServers: {
          [name]: { type: 'http', url, headers: { Authorization: 'Bearer wsat_abc' } },
        },
      });
      expect(text).toContain(`\n  "mcpServers": {\n    "${name}": {`);
    },
  );
});
