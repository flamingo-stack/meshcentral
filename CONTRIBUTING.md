
# Contributing to MeshCentral

Thank you for your interest in contributing to [flamingo-stack/meshcentral](https://github.com/flamingo-stack/meshcentral). This repository is a fork-and-sync service repository: it tracks upstream `Ylianst/MeshCentral` while layering Flamingo-specific delivery, plugins (for example `plugins/openframe.js`), and CI. These guidelines describe how to make a change here, how review and merge work, and the conventions the automated code reviewer enforces.

Before you make a change, it helps to understand how this repository fits the wider system: it is registered in the organization's graph as a **service** that publishes the `meshcentral` npm package (version `1.1.57`) and is delivered as a container image and a Helm chart. No downstream consumers of the npm package are currently recorded, and coverage of that graph is partial — read that as "none currently recorded," not as proof nothing depends on it.

## Table of Contents

- [How Work Is Tracked](#how-work-is-tracked)
- [Setting Up a Development Environment](#setting-up-a-development-environment)
- [Development Workflow](#development-workflow)
- [Code Style and Conventions](#code-style-and-conventions)
- [Running and Writing Tests](#running-and-writing-tests)
- [Reporting Security Issues](#reporting-security-issues)
- [Where to Find More Documentation](#where-to-find-more-documentation)

## How Work Is Tracked

This project does **not** use GitHub Issues or GitHub Discussions. Work, questions, and proposals are coordinated on the OpenMSP Slack community instead:

- OpenMSP: https://www.openmsp.ai/
- Slack invite: https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA

Pull requests on [https://github.com/flamingo-stack/meshcentral/pulls](https://github.com/flamingo-stack/meshcentral/pulls) remain the unit of code change and code review; only issue/discussion tracking is off-platform. Since there is no linked issue to provide context, your PR description is the only context reviewers and the automated reviewer have — be explicit about what changed and why.

## Setting Up a Development Environment

Full setup instructions — required tooling, editor configuration, and environment details — live in the development docs rather than here:

- [Development Environment Setup](./docs/development/setup/environment.md) covers required tools (Node.js `>=16.0.0`, npm, git), recommended VS Code configuration, and environment-sensitive values used during local debugging.
- [Local Development](./docs/development/setup/local-development.md) covers cloning, installing dependencies, running the server (`node meshcentral.js`), hot-reload options, and debug configurations.
- [Architecture Overview](./docs/development/architecture/README.md) explains how the core service, the embedded noVNC browser client, and the RDP protocol stack fit together — useful orientation before you change anything.

Follow those documents rather than duplicating the steps here; they are kept current with the actual tooling in this repository.

## Development Workflow

### Branches

- Work branches off the repository's default branch (`master`) and is proposed back through a pull request targeting `master`.
- The automated upstream-sync workflow (`.github/workflows/sync-upstream.yml`) uses the reserved branch name `sync/upstream-master` on a weekly schedule to merge `Ylianst/MeshCentral@master` into this fork. Do not reuse that branch name for manual work.
- Documentation pipeline runs use branches prefixed `code-documentation/`; automated fix branches use `ai-fix/`; the setup workflow uses `setup/`. Avoid these prefixes for human-authored feature branches so automation and manual work stay distinguishable in the branch list.
- Pick a branch name that describes the change's scope (the component or area touched), since this repository does not use an issue tracker to link against.

### Commit Messages

This repository does not enforce a single commit-message template through code rules, but the following practices keep history useful across a repository that merges from an external upstream:

- Write a short, imperative summary line (for example "Fix path traversal check in device file download", not "Fixed" or "Fixing").
- Keep the summary focused on one change; use the commit body for context the summary line cannot carry (why the change is needed, what alternative was considered).
- When a commit is purely mechanical (regenerating `public/scripts/*-min.js` through the translate pipeline, or a merge from the sync workflow), say so explicitly rather than leaving it unexplained — minified files are build artifacts, and a reviewer needs to know a diff in them was pipeline-generated, not hand-edited.
- Because there is no issue tracker, do not reference issue numbers; instead reference the relevant module or area (for example "plugins/openframe.js: ...") so the change is discoverable by path.
- Merge commits produced by `.github/workflows/sync-upstream.yml` are machine-authored (`flamingo-sync-bot`) and titled "Sync from Fork" — leave their format as-is rather than rewriting them when resolving conflicts.

### Opening a Pull Request

1. Push your branch and open a PR against `master` at [https://github.com/flamingo-stack/meshcentral/pulls](https://github.com/flamingo-stack/meshcentral/pulls).
2. Describe the change's purpose and scope in the PR description — it is the only context available since there is no linked issue.
3. CI runs automatically on `pull_request` events (`opened`, `synchronize`, `reopened`, `ready_for_release`) via `.github/workflows/test.yml`. The `changes` job (`.github/workflows/changes.yaml`) detects which paths changed and drives a matrix: a `meshcentral` image build/test, a Trivy container scan on PRs, a tenant-isolation test (`test/run-tests.sh`), and a Helm chart lint/unittest pass when `charts/**` is touched. All of these roll up into the required `All Checks` job.
4. A merge queue (`merge_group`) is also wired into `.github/workflows/test.yml`; if your repository enforces merge queues, expect the same checks to run again on the queued merge (without the Trivy image scan, which runs once on the PR leg only).
5. Code review is automated as **🦩 Flamingo Code Review** (`.github/workflows/flamingo-code-review.yml`). A pull request gets a review **invitation** comment when it is opened or marked ready for review; review itself does not start until you ask for it:
   - Check the invitation's checkbox in the summary comment, or
   - Comment `@flamingo-review` on the PR for an incremental pass against the diff since the last review, or
   - Comment `@flamingo-review full` to re-review the whole cumulative diff, or
   - Apply the `flamingo-review` label for an on-demand pass (it is consumed/removed automatically once the review starts).
   - Applying `flamingo-review-always` subscribes the PR to a review on every subsequent push, for higher-risk branches.
6. Address findings from both the deterministic checks (`All Checks`) and the code review pass before requesting merge. CODEOWNERS (`.github/CODEOWNERS`) currently routes changes to `.github/CODEOWNERS` itself to `@flamingo-stack/devops-engineers`; broader ownership follows last-match-wins order if additional entries are added.
7. Once checks are green and review comments are resolved, the PR can be merged. Releases are cut separately by `.github/workflows/release.yml`, which runs on pushes to `master` (and manual dispatch) to build and publish the `ghcr.io/flamingo-stack/meshcentral/meshcentral` image and the `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral` chart, and to cut a GitHub Release.

```mermaid
flowchart LR
    Branch["Feature Branch"] --> PR["Pull Request to master"]
    PR --> Checks["Test Workflow (All Checks)"]
    PR --> Review["Flamingo Code Review"]
    Checks --> Merge{Ready To Merge?}
    Review --> Merge
    Merge -->|Yes| Master["master Branch"]
    Master --> Release["Release Workflow"]
    Release --> Image["ghcr.io Container Image"]
    Release --> Chart["OCI Helm Chart"]
```

### A Note on the Upstream Fork

Because this repository syncs from `Ylianst/MeshCentral`, prefer making changes in Flamingo-specific areas (delivery/CI under `.github/workflows/`, `charts/meshcentral`, plugins such as `plugins/openframe.js`) where possible, to minimize merge conflicts with the weekly `sync-upstream` pull request. If you must change shared upstream files, expect the next sync to require manual conflict resolution, flagged by the sync workflow when it cannot auto-merge.

## Code Style and Conventions

MeshCentral's server-side JavaScript predates many modern conventions, and the organization's automated reviewer enforces the patterns that are already consistent across the codebase. **Match the surrounding file's style rather than introducing a new one.**

### General Server-Side JavaScript (`*.js`, `amt/*.js`, `plugins/*.js`)

- **File header.** Every server-side module begins with jshint directives (for example `/*jshint node: true */`, `/*jshint strict: false */`) and a `"use strict";` declaration, with the jshint `esversion` set to 6 or higher.
- **Module shape.** New server-side modules follow the factory function pattern: a named `Create*` function builds a local `var obj = {}` (or `const obj = {}`), attaches methods to it, and returns `obj`. Do not export classes or bare object literals for modules that integrate with the MeshCentral parent/db/WebSocket lifecycle.
- **WebSocket sends.** Every `ws.send(...)` call must be individually wrapped in `try { ... } catch (ex) { }`. A WebSocket can close between the check and the send; an unwrapped send throws an unhandled exception.
- **WebSocket message handlers.** Parse the incoming buffer/string with `JSON.parse` inside a try/catch that returns on failure, validate `command.action` with `common.validateString(command.action, minLen, maxLen)` **before** the dispatch switch, then dispatch via `switch (command.action)`. Always include a `default` case that logs the unknown action (and its source/user context) rather than dropping it silently.
- **Path safety.** Any filesystem path derived from user input (query parameters, WebSocket command arguments, and similar) must be explicitly checked for `'..'` before it reaches `path.join()` or any `fs` call — check first, then join, never the reverse.
- **Multi-tenant isolation.** Code paths in `plugins/*.js` or `db.js` that resolve a node or device by id in a multi-tenant deployment must derive the pod's tenant domain with `deriveTenantDomain(config.domains)` and reject a cross-tenant id with HTTP `404`, never `403` — a `403` would let the response act as an oracle revealing that the id exists in another tenant.
- **Plugin HTTP responses.** Plugin route handlers (`plugins/*.js`) must not inline `res.set('Access-Control-Allow-*', ...)` or `res.status(N).json({ error: ... })`. Use the module-local `corsHeaders(res)` and `sendError(res, status, message)` helpers instead, and have CORS preflight `OPTIONS` routes call `corsHeaders` then `res.sendStatus(204)`.

### Agent and Module JavaScript (`modules/**/*.js`, `samples/**/*.js`, `agents/**`)

- **CommonJS only.** Use `require()` and `module.exports`; ES6 `import`/`export` is forbidden because this code runs under the Duktape (ES5.1-compatible) runtime embedded in the agent.
- **Inline `require()`.** In `modules/**/*.js`, call `require()` inline inside the function body where the dependency is used, not hoisted to module-level variables — the Duktape module loader may not have modules available at parse time.
- **Brace style.** JavaScript in `modules/**/*.js` and `samples/**/*.js` uses Allman style (opening brace on its own line) for functions, `if`/`else`, `for`, `try`/`catch`, and object literals passed as arguments.
- **License header.** C and JavaScript files under `meshcore/**`, `microstack/**`, `microscript/**`, `modules/**`, `samples/**`, and `meshreset/**` must begin with the Apache License 2.0 block comment (Intel Corporation copyright line, `http://www.apache.org/licenses/LICENSE-2.0`). Vendored third-party files (`openssl/`, `lib-jpeg-turbo/`, `openssl-1.1.1f/`) are exempt.
- **Platform-specific stubs.** A module implementing Windows-only (or otherwise platform-specific) functionality must guard its exports, with a `not_supported`-style stub covering every function name on unsupported platforms. Every exported function name must appear in both branches.
- **Child process output.** When using `child_process.execFile`, accumulate `stdout`/`stderr` into a `.str` property via a `data` listener rather than reading the stream only in the `exit` handler.

### RDP Subtree (`rdp/**/*.js`)

Custom error types extend `Error` with `util.inherits`, not ES6 `class ... extends Error`. The constructor must call `Error.captureStackTrace(this)` first, then set `this.message` and `this.code`, then call `require('util').inherits(ErrorName, Error)` immediately after the constructor.

### Generated and Minified Files

Files matching `public/scripts/*-min.js` (and bundles such as `public/scripts/xterm*.js`) are build artifacts produced by the translation pipeline (`translate/translate.js`, invoked as `node translate.js minifyall`, as seen in the `build` job of `.github/workflows/release.yml`). **Never hand-edit a `-min.js` file.** Change the corresponding non-minified source under `public/scripts/` (or the relevant view), then regenerate the minified output through that pipeline. A pull request that touches a `-min.js` file without a matching source change will be flagged.

### Imports

Any import a change adds must resolve — to a local file, a declared `package.json` dependency, or a symbol another managed repository publishes. An import that resolves nowhere is a phantom module that will fail at build or runtime. If you are about to add an import, prefer verifying it resolves before opening the PR.

### Single Source of Truth

Each constant, label, threshold, parser, formatter, or computed value should have exactly one owner in the codebase. If you find yourself about to retype a vocabulary list, re-implement a helper that already exists elsewhere in the repository, or recompute a figure another module already derives, import or call the existing owner instead of duplicating it — and if the existing owner does not fit the new need, change the owner rather than forking it.

## Running and Writing Tests

Full test documentation — structure, invocation, and conventions for new tests — lives in [Testing](./docs/development/testing/README.md). In summary:

- All tests live under `test/` at the repository root and use Node's built-in test runner (`node:test`, `node:assert`) — no third-party test framework is part of this repository's dependency set.
- `test/tenant-isolation.test.js` pins multi-tenant database isolation behavior in `db.js` against a real, ephemeral MongoDB replica set.
- `test/desktop-multiplex-viewers.test.js` pins view-only "watcher" socket behavior in `meshdesktopmultiplex.js` using hand-written fakes, with no external services required.
- The canonical way to run the suite is `test/run-tests.sh`, which provisions a disposable MongoDB replica set in Docker and runs the test files inside the built `meshcentral` container image. This is the same invocation used by the `test_isolation` job in `.github/workflows/test.yml` on every pull request targeting `master`.
- `desktop-multiplex-viewers.test.js` can also be run directly with `node --test test/desktop-multiplex-viewers.test.js` since it needs no datastore.
- New test files belong in `test/*.test.js`, should resolve the module under test via the `MC_SRC` environment variable (so the same file works locally and inside the container-mounted layout), should prefer small hand-written fakes over a mocking library, and should clean up any database state they create.
- There is no code-coverage tool or threshold configured; completeness is enforced by behavioral pinning — contributors modifying `db.js` or `meshdesktopmultiplex.js`/`meshrelay.js` are expected to add or update a corresponding test.

Review [Testing](./docs/development/testing/README.md) before writing a new test, and see [Security](./docs/development/security/README.md) for the security-relevant review rules (`MESHCENT-001` through `MESHCENT-010`) your change may need to satisfy.

### Review Checklist

Before requesting review, and while reviewing someone else's change, check the following — these mirror the active rules enforced by the automated reviewer on this repository:

**Correctness and Safety**
- Every `ws.send(...)` call is wrapped in its own `try/catch`.
- Any filesystem path built from user input is checked for `'..'` **before** `path.join()` or any `fs` call.
- Multi-tenant lookups in `plugins/*.js` / `db.js` use `deriveTenantDomain()` and return `404` (never `403`) for a cross-tenant id.
- WebSocket message handlers validate `command.action` with `common.validateString(...)` before the dispatch `switch`, and the `switch` has a `default` case that logs the unknown action.
- New server-side modules follow the `Create*` factory-function pattern (`var obj = {}` ... `return obj`), not a class or bare object literal.

**Style and Structure**
- Server-side `.js` files carry the jshint header and `"use strict";`.
- `modules/**/*.js` and `samples/**/*.js` use CommonJS `require()`/`module.exports` only, with `require()` calls inline at point of use, and Allman brace style.
- New first-party files under `meshcore/**`, `microstack/**`, `microscript/**`, `modules/**`, `samples/**`, `meshreset/**` carry the Apache 2.0 license header (unless they are vendored third-party code).
- Custom error types under `rdp/**` use `util.inherits` plus `Error.captureStackTrace(this)`, not `class ... extends Error`.
- Platform-specific agent modules export a `not_supported`-style stub covering every function name on unsupported platforms.
- No hand-edits to `public/scripts/*-min.js` or other generated bundles — changes went through the translate/minify pipeline instead.
- Plugin HTTP handlers use the shared `corsHeaders()`/`sendError()` helpers rather than inlining headers or status/error JSON.

**Imports and Duplication**
- Every new import resolves — to a local file, a `package.json` dependency, or a symbol published by another managed repository.
- No constant, vocabulary list, parser, formatter, or computed value is retyped or reimplemented where an existing owner already provides it; if the existing owner is a poor fit, it is changed rather than duplicated.

**CI and Delivery**
- The `All Checks` job in `.github/workflows/test.yml` is green (image build/test, Trivy scan where applicable, tenant isolation test, Helm chart test when `charts/**` changed).
- If the change touches `charts/meshcentral` or its `values.yaml`, the chart's reference to `ghcr.io/flamingo-stack/meshcentral/meshcentral` stays consistent with the image the release workflow publishes.
- If the change affects translations, the relevant `translate/translate.js` steps (`extractall`, `minifyall`, `translateall`) were considered, since the release build runs them automatically.

**Scope Hygiene for the Fork**
- The change is scoped to minimize conflicts with the weekly upstream sync where practical, and any unavoidable conflict with shared upstream files is called out in the PR description.

## Reporting Security Issues

Do not open a pull request or public discussion for a security problem. Security reporting, scope, and disclosure expectations are documented in [SECURITY.md](./SECURITY.md) — read it before reporting a suspected vulnerability in this repository or any other repository in the flamingo-stack organization.

## Where to Find More Documentation

- [Development Documentation Index](./docs/development/README.md) — the entry point for environment setup, architecture, testing, security, and contribution docs.
- [Environment Setup](./docs/development/setup/environment.md) and [Local Development](./docs/development/setup/local-development.md) — day-to-day development workflow.
- [Architecture Overview](./docs/development/architecture/README.md) — how the service, embedded noVNC client, and RDP protocol stack fit together.
- [Security](./docs/development/security/README.md) — security-relevant patterns and the active review rules enforced on this repository.
- [Getting Started](./docs/getting-started/introduction.md), [Prerequisites](./docs/getting-started/prerequisites.md), and [Quick Start](./docs/getting-started/quick-start.md) — if you have not yet installed or run MeshCentral at all.
- How-to guides: [Install and Configure a MeshCentral Server](./docs/getting-started/how-to/install-and-configure-a-meshcentral-server.md), [Deploy MeshCentral Using Docker](./docs/getting-started/how-to/deploy-meshcentral-using-docker.md), [Deploy MeshCentral Using the Helm Chart](./docs/getting-started/how-to/deploy-meshcentral-using-the-helm-chart.md), [Install the MeshCentral Agent on a Device](./docs/getting-started/how-to/install-the-meshcentral-agent-on-a-device.md), and [Manage a MeshCentral Server Using Meshctrl](./docs/getting-started/how-to/manage-a-meshcentral-server-using-meshctrl.md).

For anything not covered by the documents above, ask on the OpenMSP Slack community rather than filing a GitHub issue.
