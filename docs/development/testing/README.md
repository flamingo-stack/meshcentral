
# Testing

This document covers how automated tests are organized and run in the `flamingo-stack/meshcentral` repository: a fork of MeshCentral that adds OpenFrame-specific multi-tenant behavior on top of the upstream single-tenant server. Testing here is deliberately narrow in scope: it exists to pin down the fork's own changes (tenant isolation in `db.js`, and view-only watcher sockets in the desktop multiplexor), not to provide general coverage of the whole MeshCentral codebase.

## Test Structure and Organization

All tests live under the `test/` directory at the repository root:

| File | Purpose |
|---|---|
| `test/tenant-isolation.test.js` | Pins the multi-tenant database isolation behavior in `db.js` — that tenant-scoped reads, writes, cleanup and config-file lookups never cross the `domain` boundary on the shared MongoDB database. |
| `test/desktop-multiplex-viewers.test.js` | Pins the behavior of view-only "watcher" sockets admitted to a running remote-desktop session by `meshdesktopmultiplex.js` — no mesh login, view-only, cannot start or steer a session, and dropped once the writer's reconnect grace period elapses. |
| `test/run-tests.sh` | Shell script that provisions a throwaway MongoDB replica set and runs the test suite inside the built `meshcentral` container image. |

There is also a legacy, unrelated script at `agents/testsuite.js`, which is a standalone manual smoke-test for the Windows/Linux agent runtime (`SHA256Stream`, `SimpleDataStore`, filesystem operations). It is not part of the `node --test` suite invoked by CI and is not run by `test/run-tests.sh`; it is executed manually with `node agents/testsuite.js` if ever needed.

### Why Tests Run Against a Real MongoDB, Not Mocks

Both `*.test.js` files under `test/` use Node's built-in test runner (`node:test` and `node:assert`), and both talk to a real, ephemeral MongoDB replica set rather than a mocked datastore. The comment at the top of `test/tenant-isolation.test.js` makes the reasoning explicit:

> They run against a real MongoDB replica set rather than a mock: what is being tested is the shape of the queries themselves, so a mock would only assert that the code calls the mock.

Since `db.js` requires a changeStream-capable MongoDB (a replica set, matching production), and `mongodb` is not a `package.json` dependency of this repository (the driver ships inside the built container image's `node_modules` instead), the test files resolve the module path through environment variables rather than relative imports:

- `MC_SRC` — the MeshCentral source directory to `require()` from (`db.js`, `common.js`, `meshrelay.js`, `meshdesktopmultiplex.js`). Defaults to the repository root when unset.
- `MC_TEST_MONGO_URL` — the MongoDB connection string used by `tenant-isolation.test.js`. Defaults to `mongodb://localhost:27017/meshcentral_test?replicaSet=rs0`.

`desktop-multiplex-viewers.test.js` does not need a datastore at all — it drives `meshdesktopmultiplex.js` and `meshrelay.js` directly with fake WebSocket objects and a fake "parent" server shim, so it can run standalone with no external services.

### Fakes and Shims Used by the Suite

Rather than mocking the module under test, both files build minimal fakes around it:

- `makeParent()` in `test/desktop-multiplex-viewers.test.js` constructs an in-memory stand-in for the MeshCentral server object (`parent`), including `desktoprelays`, `users`, `meshes`, a fake `db.Get`, and a fake `parent.parent.DispatchEvent` that records emitted events for assertions.
- `fakeWs()` builds a WebSocket-shaped object with `send`, `close`, and `on`, recording everything sent to it in a `sent` array so assertions can inspect exactly which binary commands were relayed.
- `parentShim(domain)` in `test/tenant-isolation.test.js` builds the same kind of shim but for `db.js`, wiring in `args`, `config.domains`, and a `common` module reference so `db.js` can be driven exactly as `plugins/migrate.js` drives it standalone.

This pattern — small hand-written fakes instead of a mocking framework — keeps the tests close to the actual request/response shapes the server code produces and consumes.

## Running Tests

### Full Suite via `test/run-tests.sh` (Recommended, CI-Equivalent)

The canonical way to run the suite is the shell script `test/run-tests.sh`, which reproduces what CI does: it starts a disposable MongoDB replica set in Docker, then runs the test files inside the `meshcentral` container image (so the correct `node_modules`, including the `mongodb` driver, are available) with this checkout mounted read-only.

```bash
test/run-tests.sh [image]
```

If no image argument is given, it defaults to `ghcr.io/flamingo-stack/meshcentral/meshcentral:latest`. Internally the script:

1. Creates a Docker network (`mc-test-net`) and starts a MongoDB container (`mc-test-mongo`) configured as a single-node replica set (`--replSet rs0`).
2. Waits for MongoDB to come up, then runs `rs.initiate(...)` and polls until the node reports itself as writable primary.
3. Runs the test files inside the target image, mounting the repository at `/src` read-only and setting:
   - `NODE_PATH=/opt/meshcentral/meshcentral/node_modules` — so `require('mongodb')` resolves from the image.
   - `MC_SRC=/src` — so the test files `require()` the mounted source instead of any copy baked into the image.
   - `MC_TEST_MONGO_URL=mongodb://mc-test-mongo:27017/meshcentral_test?replicaSet=rs0`
4. Executes `node --test --test-force-exit --test-timeout=60000 /src/test/*.test.js` inside the container.
5. Tears down the Mongo container and network on exit (`trap cleanup EXIT`), whether the run succeeded or failed.

This is the same invocation used by the `test_isolation` job in `.github/workflows/test.yml` on every pull request targeting `master`.

### Running `desktop-multiplex-viewers.test.js` Directly

Because it needs no datastore, this file can be run without Docker or `test/run-tests.sh`, directly on a machine with Node.js and the repository's own dependencies installed:

```bash
node --test test/desktop-multiplex-viewers.test.js
```

This is explicitly noted in the file's own header comment. It is the fastest feedback loop while iterating on multiplexor/relay logic.

### Running `tenant-isolation.test.js` Directly

This file needs a running, replica-set-enabled MongoDB instance and the `mongodb` npm driver available on the module path, neither of which this repository provides on its own. To run it outside the container flow, start a replica-set MongoDB yourself, point `MC_TEST_MONGO_URL` at it, ensure `mongodb` is resolvable (for example by running from inside the built image or a `node_modules` that has it installed), and then invoke:

```bash
node --test test/tenant-isolation.test.js
```

In practice, `test/run-tests.sh` is the supported path for this file because it already handles the MongoDB replica set and the driver dependency.

### Where Tests Run in CI

`.github/workflows/test.yml` runs on every pull request against `master` and on `merge_group` events. Its `test_isolation` job:

- Runs after the `test` job (which builds and pushes the `meshcentral` image under a `test-<sha>` tag), so the isolation tests execute against this branch's own built image rather than whatever `:latest` happens to be.
- Falls back to the `:latest` tag with `docker manifest inspect` when no per-commit image was built (for example, a change that doesn't touch the Docker build context).
- Invokes `test/run-tests.sh "$image"` directly.

The job runs with `if: always() && !cancelled()`, and its result feeds into the `all-checks` job, which fails the pull request if `test_isolation` (or `test`, or `test_helm`) fails or is cancelled.

There is also a `test_helm` job in the same workflow that lints and unit-tests the Helm chart under `charts/meshcentral` with `helm template` and the `helm-unittest` plugin, and a Trivy image scan step gated on pull-request changes to Dockerfile-relevant paths. These are chart/image checks, not part of the Node.js test suite, but they run in the same workflow and also gate merges.

> **Note:** `.github/workflows/test.yml` builds and pushes a `test-<sha>`-tagged image for pull requests, which `test/run-tests.sh` then pulls. Running the suite locally against an image you have not built yourself will use whatever tag you pass as the script's argument (default `:latest`).

## Writing New Tests

New test files belong in `test/` and should follow the conventions already established by the two existing files:

1. **Use Node's built-in test runner.** Both existing files `require('node:test')` and `require('node:assert')` — no third-party test framework (Jest, Mocha, etc.) is part of this repository's dependency set (see `package.json`, which lists no `devDependencies`). New tests should do the same, using `test('description', fn)` blocks.

2. **Resolve the source tree via `MC_SRC`.** Reference the module under test like this, so the same test file works both locally and inside the container-mounted layout used by `test/run-tests.sh`:

```javascript
const path = require('path');
const MESH_DIR = process.env.MC_SRC || path.join(__dirname, '..');
const db = require(path.join(MESH_DIR, 'db.js'));
```

3. **Prefer small hand-written fakes over a mocking library.** Follow the `makeParent()` / `fakeWs()` / `parentShim()` pattern: build the smallest object shape the code under test actually touches, and record what was sent/dispatched/written into plain arrays or objects you can assert against afterward. This keeps the test readable and keeps it from asserting against a mock's own behavior instead of the real module's.

4. **State clearly whether the new test needs external services.** If it needs MongoDB (or anything else `test/run-tests.sh` provisions), document that at the top of the file the way `tenant-isolation.test.js` does, and route it into `test/run-tests.sh`'s `node --test ... /src/test/*.test.js` invocation — any file matching `test/*.test.js` is automatically picked up since the script globs that pattern. If it needs nothing external, say so explicitly (as `desktop-multiplex-viewers.test.js` does) so contributors know they can run it directly with `node --test`.

5. **Reset test timers and in-memory state explicitly.** `desktop-multiplex-viewers.test.js` uses `t.mock.timers.enable({ apis: ['setTimeout'] })` and `t.mock.timers.tick(...)` (Node's built-in timer mocking, available on the test context `t`) to deterministically exercise time-based behavior such as the multiplexor's reconnect grace period, rather than relying on real `setTimeout` delays.

6. **Clean up any database state you create.** `tenant-isolation.test.js`'s `freshDatabase()` helper deletes all documents from the relevant collections (`meshcentral`, `serverstats`, `events`, `power`, `smbios`) before seeding fixtures, and every test closes its MongoDB client in a `finally` block. New tests touching the database should follow the same seed-then-clean pattern so tests do not depend on execution order or leak state between runs.

7. **Name test files `*.test.js` under `test/`.** This matches both the glob `test/run-tests.sh` uses (`/src/test/*.test.js`) and the `changes.yaml` path filters that decide whether CI needs to rebuild the `meshcentral` image for a given pull request.

### Example: Minimal New Test Skeleton

```javascript
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const MESH_DIR = process.env.MC_SRC || path.join(__dirname, '..');
const common = require(path.join(MESH_DIR, 'common.js'));

test('describes the behavior being pinned', () => {
    // Build the smallest fake shape the code under test needs, exercise it,
    // then assert on recorded state rather than on a mock's call log.
    assert.ok(common);
});
```

## Coverage Requirements

There is no code-coverage tool, threshold, or `devDependencies` entry configured in this repository's `package.json` — no `nyc`, `c8`, or similar package is present. Test completeness here is enforced by **behavioral pinning**, not by a percentage target: each existing test file states in its header comment exactly which fork-specific behavior it exists to protect (tenant isolation guarantees in `db.js`; view-only watcher semantics in `meshdesktopmultiplex.js`), and new tests are expected to follow that same model — document the specific behavior being locked down, then assert it from end to end against real dependencies (a real MongoDB replica set, real socket-shaped fakes) rather than against mocked internals.

In CI, the enforcement mechanism is the `all-checks` job in `.github/workflows/test.yml`: it fails the pull request if `test_isolation` (which runs the full `node --test` suite via `test/run-tests.sh`), `test` (the per-component image build and Trivy scan), or `test_helm` (the Helm chart lint/unit-test) report `failure` or `cancelled`. A pull request whose changes are confined to files the `test_isolation` job doesn't depend on may still run it — the job's `if: always() && !cancelled()` means it is not skipped by the `changes` path-filter the way the `test` and `test_helm` jobs are.

Given the fork's narrow testing focus, contributors modifying `db.js` (tenant/domain scoping) or `meshdesktopmultiplex.js` / `meshrelay.js` (desktop relay and watcher handling) should expect — and are expected to add — a corresponding test in `test/tenant-isolation.test.js` or `test/desktop-multiplex-viewers.test.js` respectively, since these are the two files where automated regression protection currently exists in this repository.

For broader setup and environment context referenced throughout this document, see the [development environment setup](../setup/environment.md) and [local development](../setup/local-development.md) guides, and the [development overview](../README.md) for how testing fits into the overall contribution flow.
