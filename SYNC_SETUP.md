# LoadFast Cloud Sync Setup Guide

This guide will help you set up cloud synchronization between your LoadFast desktop app and loadfast.store.

## Prerequisites

1. A LoadFast account at https://loadfast.store
2. LoadFast desktop app installed on your computer
3. Active internet connection

---

## Quick Start (3 Steps)

### Step 1: Get Your JWT Token

1. Log in to https://loadfast.store
2. Go to your Account Settings
3. Find the "API Token" section
4. Copy your JWT authentication token

### Step 2: Authenticate LoadFast Desktop

Open your terminal and run:

```bash
loadfast auth login
```

When prompted, paste your JWT token (input will be hidden for security).

Alternatively, you can pass the token directly:

```bash
loadfast auth login --token "your_jwt_token_here"
```

You should see:
```
✓ Authentication successful!
  Logged in as: your.email@example.com

LoadFast will now sync your snippets from loadfast.store
Restart LoadFast for changes to take effect.
```

### Step 3: Enable Sync in Configuration

Edit your LoadFast config file:
- Linux/macOS: `~/.config/loadfast/config/default.yml`
- Windows: `%APPDATA%\loadfast\config\default.yml`

Add or update the sync section:

```yaml
sync:
  enabled: true
  api_url: "https://loadfast.store"
  environment: "production"
  sync_interval: 300  # Sync every 5 minutes
  sync_on_startup: true
```

Save the file and restart LoadFast:

```bash
loadfast restart
```

---

## Verify Setup

Check your authentication status:

```bash
loadfast auth status
```

Check sync status:

```bash
loadfast sync status
```

You should see:
```
LoadFast Sync Status

Authentication: ✓ Logged in
  Account: your.email@example.com
  Access: ✓ Enabled

Worker Status: ✓ Running

Sync Enabled: ✓ Yes
Sync Interval: 300 seconds
Sync on Startup: Yes
API Endpoint: https://loadfast.store
```

---

## Managing Sync

### Manual Sync

Trigger an immediate sync:

```bash
loadfast sync now
```

### Disable/Enable Sync

Temporarily disable sync:

```bash
loadfast sync disable
```

Re-enable sync:

```bash
loadfast sync enable
```

### Logout

Remove your authentication token:

```bash
loadfast auth logout
```

---

## Managing Snippets from CLI

### List All Snippets

```bash
loadfast snippet list
```

Output as JSON (for scripting):

```bash
loadfast snippet list --json
```

### Create a New Snippet

Interactive mode:

```bash
loadfast snippet create
```

With flags:

```bash
loadfast snippet create \
  --trigger ":hello" \
  --label "Greeting" \
  --content "Hello, how are you?"
```

### Edit a Snippet

```bash
loadfast snippet edit <SNIPPET_ID> --content "Updated content"
```

### Delete a Snippet

```bash
loadfast snippet delete <SNIPPET_ID>
```

Skip confirmation:

```bash
loadfast snippet delete <SNIPPET_ID> --yes
```

### Search Snippets

```bash
loadfast snippet search "email"
```

---

## Configuration Options

Here are all available sync configuration options:

```yaml
sync:
  # Enable/disable cloud sync
  enabled: true

  # API endpoint
  api_url: "https://loadfast.store"

  # Environment (production | development)
  environment: "production"

  # How often to sync (seconds)
  sync_interval: 300  # 5 minutes

  # Sync when LoadFast starts
  sync_on_startup: true

  # Push changes immediately when you edit a snippet
  sync_on_change: true

  # What to do if the same snippet is edited both locally and remotely
  # Options: server_wins | local_wins | manual
  conflict_resolution: server_wins

  # Work offline with cached snippets
  offline_mode: true

  # Custom cache location (optional)
  # cache_path: "~/.config/loadfast/sync_cache.db"
```

---

## How Sync Works

1. **On Startup**: If `sync_on_startup: true`, LoadFast fetches all snippets from loadfast.store
2. **Periodic Sync**: Every `sync_interval` seconds, LoadFast checks for updates
3. **Remote Priority**: Snippets from loadfast.store take precedence over local YAML files
4. **Local Fallback**: Local snippets in `match/` folder still work and won't be synced
5. **Two-Way Sync**: Changes made via CLI or web app sync across all devices

---

## Sync Behavior

### What Gets Synced

✅ Snippets created on loadfast.store
✅ Snippets created via `loadfast snippet create`
✅ Edits made via web app or CLI
✅ Deletions via web app or CLI

### What Doesn't Get Synced

❌ Local snippets in YAML files (e.g., `match/base.yml`)
❌ Configuration settings (these are machine-specific)
❌ Local-only files

### Conflict Resolution

When the same snippet is edited in multiple places:

- **server_wins** (default): Remote version from loadfast.store wins
- **local_wins**: Local version on this machine wins
- **manual**: You'll be prompted to choose (future feature)

---

## Troubleshooting

### "Not authenticated" Error

Your token might have expired. Re-authenticate:

```bash
loadfast auth login
```

### Sync Not Working

1. Check authentication: `loadfast auth status`
2. Check sync status: `loadfast sync status`
3. Check logs: `loadfast log`
4. Manually trigger sync: `loadfast sync now`

### Token Not Found

The token is stored securely in your system's credential manager:
- **macOS**: Keychain
- **Windows**: Credential Manager
- **Linux**: Secret Service (GNOME Keyring)

If you need to re-authenticate, just run `loadfast auth login` again.

### Offline Mode

If you lose internet connection, LoadFast continues to work with cached snippets. When connection is restored, sync resumes automatically.

---

## Security

- **Tokens**: Stored securely in OS-native credential managers
- **Transport**: All API calls use HTTPS
- **JWT**: Tokens are verified on each request
- **No Password Storage**: Only JWT tokens are stored

---

## Development Mode

For testing with a local development server:

```yaml
sync:
  enabled: true
  api_url: "http://localhost:3000"
  environment: "development"
```

Then authenticate with your development server token.

---

## Support

- Issues: https://github.com/vidursaini/LoadFast-Desktop/issues
- Web App: https://loadfast.store
- Documentation: https://docs.loadfast.store

---

## Entitlement Enforcement (Read-Only When Expired)

Desktop now follows the same entitlement model as web/extension:

- Reading snippets/categories is allowed when authenticated.
- Writing snippets/categories (create/update/delete/reorder/favorite changes) requires active entitlement.
- If entitlement is inactive, the app blocks the write and opens:
  - `https://loadfast.store/dashboard`
  so the user can choose a plan.

### Manual Dev Test

1. Use a valid token and confirm writes work.
2. In MongoDB, set user fields:
   - `isSubscribed=false`
   - `subscriptionStatus="expired"`
   - `subscriptionPeriodEnd` to a past date
3. Re-open desktop UI and try:
   - create snippet
   - edit snippet
   - delete snippet
   - category create/update/delete/reorder
4. Expected:
   - read/list still works
   - each write is blocked and opens dashboard plan picker

**Happy Expanding! 🚀**
