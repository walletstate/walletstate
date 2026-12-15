import { claudeCodeCommand, mcpConfig, mcpUrl } from './access-snippets';

describe('access snippets', () => {
  const url = mcpUrl('https://walletstate.example.com');

  it('points at the MCP endpoint of the page origin', () => {
    expect(url).toBe('https://walletstate.example.com/api/mcp');
  });

  it('fills the Claude Code command with the url and the secret', () => {
    expect(claudeCodeCommand(url, 'wsat_abc')).toBe(
      'claude mcp add --transport http walletstate https://walletstate.example.com/api/mcp --header "Authorization: Bearer wsat_abc"',
    );
  });

  it('writes the JSON configuration with the same values, indented', () => {
    const text = mcpConfig(url, 'wsat_abc');
    expect(JSON.parse(text)).toEqual({
      mcpServers: {
        walletstate: {
          type: 'http',
          url: 'https://walletstate.example.com/api/mcp',
          headers: { Authorization: 'Bearer wsat_abc' },
        },
      },
    });
    expect(text).toContain('\n  "mcpServers": {\n    "walletstate": {');
  });
});
