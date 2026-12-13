# Install Bridge / Devin

## Local verification

Use Node 22.13 or newer. Clone the canonical repository, install the locked packages and run the checks. If you already have a checkout, run the last two commands from its root.

```sh
git clone https://github.com/withcoyote/devin-mcp-bridge.git
cd devin-mcp-bridge
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
```

Verification runs on your machine or your own runner. It checks tracked files and SHA-256 hashes, runs the regression tests, builds the Worker, checks the license and notices, tests the bundle over loopback HTTP and runs the [demo](README.md#try-a-handoff-locally). Only the loopback test opens a local port. All provider calls use synthetic fixtures.

For release checks, repeat the install and verification commands under Node 22.13.0 and Node 24. Each run checks the active runtime. The repository has no GitHub Actions workflow.

From a source archive without Git metadata, use `shasum -a 256 -c MANIFEST.sha256`, then run `npm ci --ignore-scripts`, `npm test`, `npm run demo` and `npm run smoke` in that order. The demo builds the Worker used by the smoke test.

When contributing changes, review and stage new files first, run `npm run manifest`, inspect the manifest diff, then run `npm run verify`. The manifest checks consistency with the checkout. It does not authenticate the person who published it.

If you copy the built Worker, keep `dist/LICENSE`, `dist/THIRD_PARTY_NOTICES.txt` and `dist/worker.js.LEGAL.txt` alongside it.

## Before replacing an existing Worker

An adapter configured with only `DEVIN_*` bindings is incompatible with this build. Replacing its code alone can leave `GET /health` returning 200 while `POST /mcp` returns 503. Keep the existing version active until you have verified the policy, Bot token format, routes and rate limiter. Reconcile any uncertain sends first. Changing the handback key format or service principal can cause a retry to queue a second message.

For an installation serving at least one Bot, export **only binding names and types** from the intended Worker as a JSON array. Omit all values and keep the inventory outside the checkout. This synthetic example shows the input shape.

```json
[
  { "name": "BRIDGE_POLICY", "type": "secret_text" },
  { "name": "BRIDGE_CAPY_API_KEY", "type": "secret_text" },
  { "name": "BRIDGE_BOT_ROBIN_SHA256", "type": "secret_text" },
  { "name": "BRIDGE_RATE_LIMIT", "type": "ratelimit" }
]
```

```sh
npm run check:bindings < /path/to/binding-inventory.json
```

The offline check fails if any required binding category is missing or mistyped. It checks for at least one Bot digest binding. It cannot match every Bot to the private policy, validate credentials or establish permissions.

On an isolated candidate, send a JSON `POST /mcp` with body `{}`, no `Origin` and no bearer. Expect 401 and `WWW-Authenticate: Bearer`. A 503 at this step indicates the Worker could not load its configuration. With an authorized Bot, verify that `tools/list` returns exactly the two tools below before directing traffic to the candidate. Keep the previous version and settings available for rollback.

## Configure a new installation

Copy `wrangler.example.jsonc` to an ignored `wrangler.jsonc`. Use a unique Worker name and rate-limit namespace within the account. Build `dist/worker.js` first. Keep previews disabled. Choose an operator-controlled HTTPS ingress that supports server-to-server bearer auth and has a public-edge rate limit. The example does not open a hostname.

Supply these bindings through the operator's secret store, not in the repository or a Bot prompt:

| Binding | Contents |
| --- | --- |
| `BRIDGE_POLICY` | Operator JSON with the shape in `policy.example.json`. Replace all invented IDs and route data. |
| `BRIDGE_CAPY_API_KEY` | A dedicated Capy service key, limited to the explicitly authorized projects and the minimum access needed to read issues and queue messages. Never give it to Devin. |
| `BRIDGE_BOT_<NAME>_SHA256` | One lowercase SHA-256 hex digest per Bot, from a distinct 32-byte random value encoded as unpadded base64url. Give the original token only to that Bot's connector. |
| `BRIDGE_RATE_LIMIT` | The platform rate-limiter binding from the example. Missing or malformed limiter results fail closed. |

The example intentionally sets `revoked` to `true`. Keep it that way until you have verified the destination, selected a short future expiry and stored the digest. Hash the **43-character token string** as UTF-8, without a newline or the `Bearer ` prefix. Hashing the raw random bytes produces a different digest. Set `revoked` to `false` only for the Bot you are enabling.

Clients have stable, unique IDs, unique digest binding names and digest values, individual UTC `expiresAt` times, and a `revoked` switch. Each route maps one project to one distinct captain thread and lists permitted publisher users and issues. Each Bot's `grants` separately gives the project ID, issue-code allowance and `allowProjectHandback` boolean. An issue must be allowed by both the route and the Bot's grant, must not be in `deniedIssues`, and must belong to the project according to Capy. Use uppercase codes. `[]` allows no issues and `"*"` leaves that side of the intersection unrestricted. Keep `allowProjectHandback` false unless the Bot specifically needs to send results without a verified issue. Policy grants access, not assignment. No additional tools are installable through policy.

On the private instance, verify the configured destinations in Capy before connecting any Bot. Attach the instance's HTTPS `/mcp` endpoint as a remote MCP connection in that Bot's existing Devin settings, with `Authorization: Bearer <bot-token>`. If the client cannot supply a per-Bot bearer header, stop. Do not put the token in the URL or reuse a shared credential. Stateless Streamable HTTP MCP is supported by the adapter. A real Devin client installation still needs verification.

## Use the two tools

Set a fresh brief on the issue as a new comment written by its mapped captain or a configured publisher. Use the opening and closing markers shown below.

```text
[External task brief v1]
The limit is 3 attempts. Does attempts > 3 block a fourth try?
[/External task brief v1]
```

Replace a brief with a new marked comment. To withdraw it, publish a new marked comment with `[Withdrawn]` as its entire inner text. Do not edit or delete a previous brief. If the bridge refuses an ambiguous, stale, malformed or unverifiable latest record, publish a fresh one after checking the issue.

Tell the Bot to stop and ask the captain for a fresh brief if a read returns `brief: null` or a brief error. Withdrawal clears the brief on subsequent reads. Sending does not check for an active brief. To block further sends, revoke the Bot in policy and remove its digest binding. Already queued results remain in the inbox.

Ask the Bot separately, in the provider, to read a known issue with `capy_issue_get`. To return work, send `capy_message_send` exactly one of `code` or an explicitly enabled `projectId`, plus the result `text` and a stable `clientKey` for that revision. `threadId`, when present, must match the configured route. `delivery` is always `queue`. For an issue handback, the bridge labels the result with the verified issue code. Retry only the same revision with the same `clientKey`, client ID, service principal and issue or direct-project route. Do not switch selectors during a retry. Give materially revised work a new key.

For `receipt_unconfirmed`, check with the captain before retrying. A retry uses the same key. `queued: true` confirms only the upstream queue receipt. If `deduped` is absent, the upstream service did not report whether this was a repeat. The captain verifies delivery and records acceptance separately.

## First hosted check

A hosted connection remains unverified. For a first test, isolate one temporary Bot, one test project and one synthetic issue. Use a short-lived credential, a single allowed issue code on both the route and the Bot grant and no project-only handback. Avoid production secrets and customer data.

1. Confirm the captain destination independently. Confirm an expired credential gets HTTP 401 and an out-of-scope issue returns `issue_not_permitted`.
2. Publish the example brief. From the authorized Bot, list the two tools and read the issue. Check that an unrelated comment stays private.
3. Send one answer, then repeat the same request with the same revision key. Verify the receipt ID and check the actual captain inbox for exactly one result. Have the captain record a review decision separately.
4. Withdraw the brief and confirm the next read returns `brief: null`. Revoke the Bot, remove its digest and verify that its token now gets HTTP 401.
5. Disconnect the temporary Bot and remove the test route, Worker and service key. Keep only a redacted test record. A failed or ambiguous result needs investigation before wider use.
