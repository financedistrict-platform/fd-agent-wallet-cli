# Development Guide

Step-by-step instructions to set up FDX for local development on any machine.

---

## Prerequisites

- Node.js >= 18
- Git

---

## 1. Clone the repo

```bash
git clone https://github.com/financedistrict-platform/fd-agent-wallet-cli.git
cd fd-agent-wallet-cli
```

## 2. Install dependencies and link the CLI

```bash
npm install
npm link
```

Verify the `fdx` command is available:

```bash
fdx
```

Should print usage info with `register`, `login`, `verify`, `status`, `wallet`, and `prism` commands.

## 3. Sign in

Create the account in the browser first (`fdx register` prints the URL), then:

```bash
fdx login --email you@example.com
# Check your email for an 8-digit OTP
fdx verify --code 12345678
```

This will:

- Send a one-time passcode to your email via Entra External ID
- Exchange the OTP for access and refresh tokens
- Store tokens in the OS credential store (fallback: `~/.fdx/auth.json`)

## 4. Verify the CLI works

```bash
fdx status                       # auth status
fdx wallet getMyInfo             # account info
fdx wallet getAppVersion         # server version
fdx wallet                       # list all available wallet tools
fdx prism                        # discover prism tools (fetched from service)
```

All commands should return data. Run `fdx wallet` or `fdx prism` without arguments to see the full list of available tools. If auth errors occur, run `fdx login --email you@example.com` and `fdx verify --code <OTP>` again.

## 5. Environment Variables

See [CONFIGURATION.md](CONFIGURATION.md) for the full list. Endpoints come from the process
environment only: the CLI does not load a `.env` file and does not persist endpoints in
`~/.fdx/config.json`.

## 6. Testing against a non-production environment

The CLI defaults to production. Production tokens are only ever sent to the production MCP
hosts, so a non-production environment needs its own authority as well as its own MCP URLs.
The test values are shared privately with the test team and must never be committed.

**Option A — inline (one command):**

```bash
FDX_AUTHORITY=https://... FDX_CLIENT_ID=... FDX_WALLET_MCP_URL=https://... fdx wallet getMyInfo
```

**Option B — shell export (current session):**

```bash
export FDX_AUTHORITY=https://...
export FDX_CLIENT_ID=...
export FDX_WALLET_MCP_URL=https://...
export FDX_PRISM_MCP_URL=https://...
fdx login --email you@example.com
fdx wallet getMyInfo
```

**Option C — env file you source yourself:**

```bash
cp .env.example .env
# edit .env, then load it into the current shell
set -a; . ./.env; set +a
fdx login --email you@example.com
```

The CLI never reads `.env` on its own. Keep the file out of git.

---

## Updating after code changes

When changes are pushed to the repo:

```bash
cd fd-agent-wallet-cli
git pull
npm install
npm link
```

---

## Running Tests

```bash
npm test
```

## Linting

```bash
npm run lint
npm run lint:fix  # auto-fix
```

---

## Troubleshooting

| Problem                   | Fix                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------- |
| `fdx: command not found`  | Run `npm link` in the repo directory                                               |
| Auth errors on `fdx wallet/prism` | Run `fdx login --email you@example.com` then `fdx verify --code <OTP>` |
| Token expired             | Auto-refreshes via refresh token. If that also expired, run `fdx login` again      |
