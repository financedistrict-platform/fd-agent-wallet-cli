# Configuration

FDX works with zero configuration in production. All defaults point to the production services.

## Environment Variables

| Variable | Scope | Default | Description |
|----------|-------|---------|-------------|
| `FDX_AUTHORITY` | Auth | production authority | Entra authority URL (HTTPS) |
| `FDX_CLIENT_ID` | Auth | production client | Entra client (application) ID |
| `FDX_SCOPES` | Auth | production scopes | Entra scopes |
| `FDX_WALLET_MCP_URL` | Wallet only | `https://mcp.fd.xyz` | Wallet MCP service URL |
| `FDX_PRISM_MCP_URL` | Prism only | `https://prism-mcp.fd.xyz` | Prism MCP service URL |
| `FDX_STORE_PATH` | Auth | `~/.fdx/auth.json` | Token store file path |
| `FDX_LOG_PATH` | Logging | `~/.fdx/fdx.log` | Log file path |
| `FDX_LOG_LEVEL` | Logging | `info` | `debug` \| `info` \| `warn` \| `error` \| `off` |

Endpoints are read from the process environment only. FDX does not load a `.env` file and
does not persist endpoints in `~/.fdx/config.json`, so nothing an agent writes to disk can
redirect where tokens go.

`FDX_MCP_SERVER` was removed. Setting it is an error; use the per-service variables.

## Where Tokens May Go

`FDX_AUTHORITY` must be a plain HTTPS URL (no port, no credentials) on a Finance District
sign-in host. Tokens are tied to the host of the authority that issued them.

| Authority host | Treated as | Allowed MCP URLs |
|----------------|------------|------------------|
| `fd.xyz` or any subdomain (default `auth.fd.xyz`) | Production | `https://mcp.fd.xyz`, `https://wallet-mcp.fd.xyz`, `https://prism-mcp.fd.xyz` |
| Any subdomain of `1stdigital.tech` | Non-production | Any HTTPS URL, or `http://localhost` / `http://127.0.0.1` / `http://[::1]` |
| Anything else | Refused | — |

- A production token is only sent to the production MCP hosts above.
- A non-production authority has its own sign-in, its own pending verification and its own
  stored tokens. Production tokens are never reused for it.
- Sign-in requests ignore `HTTP(S)_PROXY` and do not follow redirects.
- MCP URLs with a username or password are refused.

## Persistent Config File

`fdx config` persists only `log_level` to `~/.fdx/config.json`. Real env vars win over the file.

```bash
fdx config                          # show resolved config + source of each value
fdx config set log_level debug
fdx config get log_level
fdx config unset log_level
```

Older versions stored endpoint keys such as `authority` or `wallet_mcp_url`. They are ignored
with a warning; remove them with `fdx config unset <key>`.

## Examples

**Production (no config needed):**

```bash
fdx wallet getMyInfo             # → https://mcp.fd.xyz
fdx prism listPayments           # → https://prism-mcp.fd.xyz
```

**Non-production environment** (values are shared privately with the team):

```bash
export FDX_AUTHORITY=https://<test-authority>/<tenant>.onmicrosoft.com
export FDX_CLIENT_ID=<test-client-id>
export FDX_WALLET_MCP_URL=https://<test-wallet-mcp-host>
export FDX_PRISM_MCP_URL=https://<test-prism-mcp-host>

fdx login --email you@example.com
fdx wallet getMyInfo
```

**Local MCP server against a non-production authority:**

```bash
FDX_AUTHORITY=https://<test-authority>/<tenant>.onmicrosoft.com \
FDX_CLIENT_ID=<test-client-id> \
FDX_WALLET_MCP_URL=http://localhost:5000 \
fdx wallet getMyInfo
```

Pointing only `FDX_WALLET_MCP_URL` at a non-production host while the authority is still
production fails with `Refusing to send Finance District production credentials`.
