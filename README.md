# Forge MCP Server

A remote MCP server that connects AI assistants to the full Salesforge product suite: Salesforge, Primeforge, Leadsforge, Infraforge, Warmforge, Mailforge, and Calendio.

Built on the [Model Context Protocol](https://modelcontextprotocol.io), works with Claude Desktop, Claude Code, Cursor, Windsurf, and any MCP-compatible client.

## Supported Products

**Salesforge** (108 tools) - Account credits and subscription, workspaces, contacts, sequences and subsequences, lead progress, mailboxes, Primebox threads, LinkedIn accounts, sender profiles, Calendio meeting links in sequences and replies, tags, enrollment preflight and confirmation, webhooks, email validation, do-not-contact lists, sequence and workspace analytics

**Primeforge** (23 tools) - Workspaces, domains, mailboxes, DNS management, prewarmed mailboxes, bulk mailbox lookup

**Leadsforge** (41 tools) - Contact search and count, email/phone/LinkedIn enrichment, company followers, lookalike search and free preview, local business discovery and owner enrichment, filter value lookups

**Infraforge** (24 tools) - Workspaces, domains, mailboxes, DNS, domain availability, credits

**Warmforge** (15 tools) - Workspaces, mailboxes, warmup stats, placement tests, latest mailbox placement results

**Mailforge** (23 tools) - Workspaces, domains, mailboxes, DNS management, domain availability, auto-renewal, domain masking, forwarding

**Calendio** (20 tools) - Workspaces, personal booking links for leads, AI booking pages, meeting outcomes, lead link analytics, meeting links, availabilities, link groups, calendar connections, date overrides, webhooks

Only provide API keys for the products you use. Tools for unconfigured products won't appear.

## Quick Start

### Claude (connect with your Salesforge login)

Add the connector with the URL `https://mcp.salesforge.ai/mcp` and click **Connect**. Claude opens a Salesforge page where you sign in and approve access; no API keys are needed. Claude can then use the Forge products your account uses. You can disconnect at any time in Salesforge under **Settings > API & MCP**.

- Only account admins can connect.
- A product can be connected once you have opened it at least once. To add one to an existing connection, connect again.
- Connecting creates an API key for each product you pick. Those keys aren't listed in the products' settings; remove a product from the connection under **Connected apps**.
- In Calendio, the connection works in every workspace you are an admin of.

Claude Code can connect the same way:

```bash
claude mcp add --transport http salesforge https://mcp.salesforge.ai/mcp
```

Then run `/mcp` in Claude Code to sign in. The API-key headers below keep working for any client.

### Claude Desktop (API keys)

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "salesforge": {
      "url": "https://mcp.salesforge.ai/mcp",
      "headers": {
        "X-Salesforge-Key": "YOUR_SALESFORGE_API_KEY",
        "X-Primeforge-Key": "YOUR_PRIMEFORGE_API_KEY",
        "X-Leadsforge-Key": "YOUR_LEADSFORGE_API_KEY",
        "X-Infraforge-Key": "YOUR_INFRAFORGE_API_KEY",
        "X-Warmforge-Key": "YOUR_WARMFORGE_API_KEY",
        "X-Mailforge-Key": "YOUR_MAILFORGE_API_KEY",
        "X-Calendio-Key": "YOUR_CALENDIO_API_KEY"
      }
    }
  }
}
```

Remove header lines for products you don't use. Restart Claude Desktop after saving.

### Claude Code (API keys)

```bash
claude mcp add salesforge \
  --transport streamable-http \
  --url https://mcp.salesforge.ai/mcp \
  --header "X-Salesforge-Key: YOUR_SALESFORGE_API_KEY" \
  --header "X-Primeforge-Key: YOUR_PRIMEFORGE_API_KEY" \
  --header "X-Leadsforge-Key: YOUR_LEADSFORGE_API_KEY" \
  --header "X-Infraforge-Key: YOUR_INFRAFORGE_API_KEY" \
  --header "X-Warmforge-Key: YOUR_WARMFORGE_API_KEY" \
  --header "X-Mailforge-Key: YOUR_MAILFORGE_API_KEY" \
  --header "X-Calendio-Key: YOUR_CALENDIO_API_KEY"
```

### Cursor

Go to Settings > MCP and add a new server:

- **Name:** salesforge
- **Type:** streamable-http
- **URL:** https://mcp.salesforge.ai/mcp
- **Headers:** same as above

## Getting API Keys

| Product | Where to get it |
|---|---|
| Salesforge | [app.salesforge.ai](https://app.salesforge.ai) > Settings > API |
| Primeforge | [app.primeforge.ai](https://app.primeforge.ai) > Settings > API |
| Leadsforge | [app.leadsforge.ai](https://app.leadsforge.ai) > Settings > API |
| Infraforge | [app.infraforge.ai](https://app.infraforge.ai) > Settings > API |
| Warmforge | [app.warmforge.ai](https://app.warmforge.ai) > Settings > API |
| Mailforge | [app.mailforge.ai](https://app.mailforge.ai) > Settings > API |
| Calendio | [app.calendio.ai](https://app.calendio.ai) > Integrations > Developers (admins only) |

## Authentication Headers

| Product | Header | Format |
|---|---|---|
| Salesforge | `X-Salesforge-Key` | `YOUR_API_KEY` |
| Primeforge | `X-Primeforge-Key` | `YOUR_API_KEY` |
| Leadsforge | `X-Leadsforge-Key` | `YOUR_API_KEY` |
| Infraforge | `X-Infraforge-Key` | `YOUR_API_KEY` |
| Warmforge | `X-Warmforge-Key` | `YOUR_API_KEY` |
| Mailforge | `X-Mailforge-Key` | `YOUR_API_KEY` |
| Calendio | `X-Calendio-Key` | `cal_...` |

## Multiple Accounts

If you manage multiple accounts (for example, different clients), add separate server entries, each with that account's keys:

```json
{
  "mcpServers": {
    "salesforge-client-a": {
      "url": "https://mcp.salesforge.ai/mcp",
      "headers": {
        "X-Salesforge-Key": "CLIENT_A_SALESFORGE_KEY"
      }
    },
    "salesforge-client-b": {
      "url": "https://mcp.salesforge.ai/mcp",
      "headers": {
        "X-Salesforge-Key": "CLIENT_B_SALESFORGE_KEY"
      }
    }
  }
}
```

Don't send a product key as `Authorization: Bearer …`: that header carries OAuth access tokens and a key there is rejected.

Each entry gets its own name and API keys. Your AI assistant sees tools from both and you specify which client to work with in your prompts.

## Usage Examples

After setup, try asking your AI assistant:

- "List my Salesforge workspaces"
- "Show contacts tagged with 'enterprise' in workspace X"
- "Create a new sequence called 'Q2 Outreach'"
- "List leads in sequence 31086 and show the actions and conditions executed for a lead"
- "Show the parent sequences and enrolled contacts for subsequence 31086"
- "Enroll these contacts into the sequence"
- "Set the meeting link of sequence X to Anna's intro call and launch it"
- "Show my Primeforge domains"
- "Search Leadsforge for CTOs at SaaS companies in New York"
- "Pull the followers of the Salesforge LinkedIn page and find their emails"
- "Show me companies similar to salesforge.ai before I spend credits"
- "Find dentists within 10km of Amsterdam and get their owners"
- "Check my Infraforge credit balance"
- "Show warmup stats for my mailboxes"
- "Show which Warmforge mailboxes have 100% latest placement results"
- "List my Mailforge domains"
- "Check if example.com is available on Mailforge"
- "Give every contact in sequence X their own Calendio booking link"
- "Which Calendio meetings still need an outcome?"
- "How are my Calendio booking links converting this month?"

## Asynchronous Email Validation

Start validation with `start_email_validation`. Before returning HTTP 201, Multichannel resolves and persists candidate membership. `selected` and `skipped.duplicate` are exact, supported counts: a non-empty selection returns `status: pending`, while an empty selection returns `status: failed` with `failureCode: validation_scope_empty`. The legacy `strict` option is omitted and deprecated. Retain the returned `validationJobID` and poll `get_validation_results` with roughly ten-second backoff. Continue until the status is terminal: `completed`, `partially_completed`, or `failed`. Inspect the polling response before enrolling contacts; it is authoritative for validation outcomes, terminal counts are authoritative, and a failed run must not be automatically resubmitted.

For enrollment, use `preflight_enrollments` with the completed or partially completed `validationRunId`, inspect the preflight, then use `confirm_enrollment_preflight`. To restrict candidates, provide non-empty `validationStatuses`; omitted or empty statuses mean no status restriction and all run candidates, including unvalidated contacts, are considered. Durable async runs evaluate non-empty statuses against the requested run's persisted results, while legacy completed runs evaluate them against current Salesforge status. A partial run does not automatically select only its successful subset.

Local HTTP MCP testing still proxies the deployed Multichannel API.

## Rollout Dependency

Internal rollout order is binding: deploy the Multichannel async-validation contract before rolling out Forge MCP. Forge MCP must not reintroduce `strict: false` as a rollout workaround.

## Project Structure

```
src/
├── index.ts              # stdio entry point
├── http.ts               # HTTP entry point: resource server setup and listen
├── app.ts                # HTTP routes: /health, resource metadata, /mcp with bearer or header keys
├── server.ts             # MCP server setup, tool registration
├── product-clients.ts    # one upstream client per product key
├── products.ts           # the products this server has tools for
├── tool-list.ts          # leaves redundant schema parts out of the tool list
├── oauth/                # protected resource: token checks, credentials from auth-api, metadata
├── api-client.ts         # HTTP client for upstream APIs
├── client.ts             # legacy client
├── helpers.ts            # shared utilities
└── tools/
    ├── annotations.ts    # title and hint presets every tool uses
    ├── listing.ts        # keeps deep or repeated inputs short in the tool list
    ├── identity.ts       # API key validation
    ├── account.ts        # account credit balances and subscription
    ├── workspaces.ts     # workspace management
    ├── contacts.ts       # contact CRUD
    ├── mailboxes.ts      # mailbox and email operations
    ├── threads.ts        # primebox threads, labels, and LinkedIn replies
    ├── sequences.ts      # sequence lifecycle and lead progress
    ├── subsequences.ts   # subsequence triggers, parents, and members
    ├── nodes.ts          # sequence node management
    ├── branches.ts       # sequence branches
    ├── enrollments.ts    # contact enrollment
    ├── linkedin.ts       # LinkedIn connection and session management
    ├── tags.ts           # workspace tag discovery
    ├── sender-profiles.ts# sender profile management
    ├── meeting-links.ts  # Calendio meeting links of sequences and contacts
    ├── validations.ts    # email validation
    ├── webhooks.ts       # webhook management
    ├── products.ts       # product cards and their translations
    ├── dnc.ts            # do-not-contact lists
    ├── custom-vars.ts    # custom variables
    ├── reference.ts      # action/condition type lookups
    ├── primeforge/       # domain, mailbox, workspace tools
    ├── leadsforge/       # search, enrichment, lookalike, followers, local business tools
    ├── infraforge/       # domain, mailbox, credit tools
    ├── warmforge/        # workspace, mailbox, placement test tools
    ├── mailforge/        # workspace, domain, mailbox tools
    └── calendio/         # workspace, lead link, meeting link, link group, webhook tools
```

## Self-Hosting

If you prefer to run your own instance:

```bash
npm install
npm run build
npm run start:http
```

The server listens on port 3000 by default. API keys are passed as headers per request, not as environment variables. A self-hosted server leaves `OAUTH_ENABLED` unset: it then accepts only the key headers.

## Other environments

The product APIs default to production. A deployment for another environment, such as dev (`mcp-dev.salesforge.ai`), points each one elsewhere:

| Variable | Production default |
| --- | --- |
| `SALESFORGE_API_URL` | `https://api.salesforge.ai/public/v2` |
| `SALESFORGE_MULTICHANNEL_API_URL` | `https://multichannel-api.salesforge.ai/public` |
| `PRIMEFORGE_API_URL` | `https://api.primeforge.ai/public` |
| `LEADSFORGE_API_URL` | `https://api.leadsforge.ai/public/v1` |
| `INFRAFORGE_API_URL` | `https://api.infraforge.ai/public` |
| `WARMFORGE_API_URL` | `https://api.warmforge.ai/public/v1` |
| `MAILFORGE_API_URL` | `https://api.mailforge.ai/public` |
| `CALENDIO_API_URL` | `https://api.calendio.ai/v1` |

`buildspec.yml` builds the dev image from `develop`, and `buildspec-prod.yml` the production one from `main`.

## OAuth (hosted deployment)

With `OAUTH_ENABLED=true` the server is an OAuth protected resource (RFC 9728) whose authorization server is auth-api at `https://auth.salesforge.ai` (MCP authorization spec 2025-11-25). Clients find it through the `401` challenge on `/mcp` and `/.well-known/oauth-protected-resource/mcp`, then register, sign in and get tokens there; this server has no OAuth endpoints and no database of its own.

- **Tokens:** each request's access token is an RFC 9068 JWT, checked here against the issuer's JWKS: issuer, `aud` equal to this server's `/mcp` URL, expiry and type.
- **Product access:** the server asks auth-api's internal credentials route for the API keys of the token's grant (one managed key per product the user connected), caches them for a minute, and uses them for that connection's tool calls. The access token is never sent to the products. A product's `401` on a managed key is reported back to auth-api, which stops handing that key out. A call to a tool of a product outside the grant says the product isn't connected, since apps keep their old tool list after a product is disconnected.
- **Header keys:** `X-*-Key` headers win whenever present, so API-key clients and self-hosted servers work as before.

| Variable | Purpose |
| --- | --- |
| `OAUTH_ENABLED` | `true` serves the protected resource metadata and accepts bearer tokens |
| `PUBLIC_BASE_URL` | Public origin, e.g. `https://mcp.salesforge.ai`; tokens must be for `<PUBLIC_BASE_URL>/mcp` |
| `OAUTH_ISSUER` | The authorization server, e.g. `https://auth.salesforge.ai` |
| `OAUTH_JWKS_URL` | Optional; defaults to `<OAUTH_ISSUER>/.well-known/jwks.json` |
| `OAUTH_CREDENTIALS_URL` | auth-api's base URL for its internal credentials routes, e.g. its in-cluster service |
| `OAUTH_CREDENTIALS_SECRET` | This resource's secret in auth-api's `OAUTH_RESOURCES` |
| `OAUTH_SCOPES` | Optional; the scopes advertised in the challenge and metadata, default `full_access` |

The HTTP endpoint uses stateless MCP POST requests. Standalone SSE streams are not offered: `GET /mcp` (and `HEAD`) returns `405 Method Not Allowed` before allocating an MCP server. Per-request servers and transports are closed after handling, on failures, and when clients disconnect before the response finishes.

### Diagnostic logging

Logging is enabled by default as JSON lines on **stderr**, suitable for container log collection. MCP stdio output remains reserved for protocol messages. HTTP requests, including `/health`, receive a generated `X-Request-Id` response header that correlates their request and upstream API logs.

| Environment variable | Default | Purpose |
|---|---|---|
| `LOG_LEVEL` | `info` | Minimum severity: `debug`, `info`, `warn`, or `error`. Debug adds MCP setup timings and upstream response-header timings. |
| `SLOW_REQUEST_MS` | `3000` | Emit one warning when an HTTP or upstream request remains pending this long. Does not cancel requests or change timeouts. |
| `RUNTIME_LOG_INTERVAL_MS` | `10000` | Interval for HTTP process metrics: active requests, event-loop delay/utilization, CPU, and memory. |

For more detail, run `LOG_LEVEL=debug npm run start:http`. Invalid settings fall back to their defaults. Keep `info` or `debug` enabled during timeout investigations so request starts and process metrics are retained.

- `http.request.started` without a matching `completed` or `aborted` event indicates an unfinished request or a process that stopped before logging completion. `http.request.slow` is emitted while the request is still pending, including during body parsing.
- `upstream.request.slow` identifies a pending product API call; its timing includes reading and parsing the response. The parent `requestId` links it to the HTTP request, and `upstreamRequestId` separates multiple API calls.
- `runtime.metrics` shows whether event-loop delay, CPU, memory, or request counts increased around a timeout. A blocked event loop also delays logging; its stall becomes visible after it resumes.
- If a timed-out health check has no corresponding request-start event, check proxy/load-balancer logs and container restarts too. Requests may not have reached Express, or the process may have been unable to run. Logging alone cannot establish the root cause.

The structured logs omit headers, bodies, query strings, upstream paths, and error messages/stacks to avoid capturing API keys and customer data. Errors include type, code, and HTTP status where available. Existing Node/Express native diagnostics may still appear separately. HTTP routes other than `/health` and `/mcp` are labeled `other`.

## License

MIT

## LinkedIn replies

Use `get_thread` to read the conversation, then call `reply_to_linkedin_thread` with `workspaceId`, `threadId`, the sending LinkedIn `accountId` from the thread's LinkedIn messages, and `message`. LinkedIn-only threads do not require a mailbox ID. The tool calls the existing Salesforge public API and returns the created LinkedIn message.

Optional `attachments` accept `filename`, `contentBase64`, and optional `contentType`. For an attachment-only reply, pass an empty `message` and at least one attachment. The API validates supported file types and size limits.

## Salesforge account and contact management

These tools require the public API additions in [multichannel-api #1068](https://github.com/SalesforgeAI/multichannel-api/pull/1068) and [salesforge-api #2795](https://github.com/SalesforgeAI/salesforge-api/pull/2795) (SF-9461). The matching API changes must be deployed before the tools can be used.

| Tools | Behavior |
| --- | --- |
| `create_sender_profile`, `bulk_create_sender_profiles` | Create profiles with optional existing mailbox IDs and a LinkedIn account ID. Bulk creation accepts 1–100 entries and reports each result independently. |
| `connect_linkedin_account` | Connect LinkedIn; set `skipSenderProfile: true` to skip automatic draft sender-profile creation. |
| `get_linkedin_account`, `submit_linkedin_account_otp` | Check connection state and answer authentication challenges. |
| `delete_contact`, `bulk_delete_contacts` | Delete one contact or up to 1,000 contacts. Bulk deletion ignores IDs outside the workspace. |
| `list_tags` | Discover tag IDs and names with pagination, name search, and optional case sensitivity. |

To attach a standalone LinkedIn account, use `create_sender_profile` with its `linkedinAccountId`. The account must belong to the workspace and must not already be attached to another sender profile.

The existing `delete_sender_profile` tool also deletes its attached LinkedIn account.

## Salesforge mailbox and LinkedIn lifecycle

These tools require [salesforge-api #2836](https://github.com/SalesforgeAI/salesforge-api/pull/2836) and [multichannel-api #1111](https://github.com/SalesforgeAI/multichannel-api/pull/1111) (SF-10349), on top of the SF-9461 API additions above. The matching API changes must be deployed before the tools can be used.

| Tools | Behavior |
| --- | --- |
| `disconnect_linkedin_account`, `reconnect_linkedin_account` | Manage the session while retaining account identity, history, limits, and the sender-profile association. |
| `delete_mailbox` | Remove the mailbox from Salesforge without deleting the email account at its provider. |
| `update_mailbox_connection_settings` | Update SMTP/IMAP settings even while connected. Supply complete `host`, `port`, `username`, and `password` settings for at least one protocol. Omitted protocols remain unchanged. OAuth mailboxes are unsupported. |
| `update_sender_profile` | Attach a standalone LinkedIn account using `updates.linkedinAccountId`. The profile must have no LinkedIn account, or already have that same account. Replacing a different account returns 409. Omitted/null `linkedinAccountId` leaves the association unchanged; omitted `mailboxIds` preserves mailboxes. |

There is no independent LinkedIn deletion tool or email disconnect tool. The existing `delete_sender_profile` tool also deletes its attached LinkedIn account.

## LinkedIn cookie login

This requires [multichannel-api #1350](https://github.com/SalesforgeAI/multichannel-api/pull/1350) (SF-11040). The matching API change must be deployed before cookies can be used.

`connect_linkedin_account` and `reconnect_linkedin_account` also accept `cookies` from a browser logged in to LinkedIn, instead of email and password. The cookies must include `li_at`; `li_a` is used when present (Sales Navigator). No OTP is asked, and the email is read from LinkedIn. Send `userAgent` of the same browser with them. A reconnect with cookies must be logged in to the same LinkedIn account and takes no email or password.

## Salesforge product cards

`update_product`, `delete_product` and `delete_product_translation` require [salesforge-api #3088](https://github.com/SalesforgeAI/salesforge-api/pull/3088) (SF-11385), as do the evaluations and translation IDs in product responses. The matching API change must be deployed before those can be used.

| Tools | Behavior |
| --- | --- |
| `list_products`, `get_product` | Read cards with every language's content, quality evaluation and translation IDs. The entry whose language matches the card's `language` is the main one. |
| `create_product` | Create a card in its main language, with optional translations. Translations take `industry` and `idealCustomerProfile` from the main product when left out. |
| `update_product` | Change only the fields sent. Translations are matched by language: an existing one is updated, a new one is added. The main language can't change. Each language whose scored fields changed is scored again. |
| `delete_product` | Delete a card. Sequences already using it keep running with its last content. |
| `delete_product_translation` | Delete one translation by its `id`. The main language can't be deleted. |

`pain`, `solution`, `costOfInaction` and `proofPoints` are scored and limited to 300 characters each.

## Calendio meeting links in Salesforge

These tools use the Salesforge key, not a Calendio key. The matching Salesforge and Multichannel API changes must be deployed before the tools can be used.

`{{calendio:meeting}}` in a sequence step message becomes each lead's personal Calendio link. Which meeting link that is comes from the sequence's meeting link settings and the Calendio host of each sender.

| Tools | Behavior |
| --- | --- |
| `list_calendio_hosts` | List the workspace's Calendio hosts, round robin teams and their meeting links. The other tools take these IDs. `status` is `ready`, `not_included` (the plan has no Calendio) or `not_set_up`. |
| `get_sequence_meeting_links`, `update_sequence_meeting_links` | Read or set the meeting link a sequence sends. `mode` is `single` (`hostId`, `linkId`), `team` (`teamId`, `linkId`) or `per_host` (`links`, one `{ hostId, linkId }` per sender's host). `null` clears a pick, and an only host, team or active link is then picked automatically. Saving resumes leads that were paused for a missing link. |
| `get_sender_profile`, `create_sender_profile`, `bulk_create_sender_profiles`, `update_sender_profile` | Read or set a sender's Calendio host with `calendioHostId`. On update, a string sets it, `null` clears it, and leaving it out keeps it. |
| `create_contact_meeting_link` | Create a contact's personal link for a meeting link, or return the existing one. Pass `threadId` to label that Primebox thread when a meeting is booked. |
| `list_contact_meetings` | List a contact's meetings, newest first, one per personal link. |
| `reply_to_email`, `reply_to_linkedin_thread` | `{{calendio:meeting}}` in the text is replaced with the contact's personal link for `meetingLinkId`. Without `meetingLinkId` the sender's only active link is used. If no link can be chosen, the reply is refused and nothing is sent. |

`launch_sequence` returns a 400 when a draft is not ready. The error's `data` lists every blocking issue, with the meeting link issues in `data.meetingLinks.issues`. Fix them and call `launch_sequence` again.
