# Ecosystem: MeshCentral

> Generated from the repository graph by the flamingo documentation pipeline. Do not edit by hand: it is rebuilt from the manifests and sources on every merge.

## Role

MeshCentral is a **service** (bash, javascript).

## Published artifacts

| Ecosystem | Artifact | Version |
|---|---|---|
| npm | `meshcentral` | 1.1.57 |

## Upstream dependencies

None recorded.

## Downstream consumers

None recorded.

## Delivery chain

| Kind | Env | From | To | Detail | Source |
|---|---|---|---|---|---|
| ci_image | all | `release` | `ghcr.io/flamingo-stack/meshcentral/meshcentral` | step Generate metadata | `.github/workflows/release.yml` |
| ci_chart | all | `release` | `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral` | ./charts/meshcentral | `.github/workflows/release.yml` |
| ci_image | all | `test` | `ghcr.io/flamingo-stack/meshcentral/meshcentral` | step Generate metadata | `.github/workflows/test.yml` |
| chart_image | all | `charts/meshcentral` | `ghcr.io/flamingo-stack/meshcentral/meshcentral` | latest · . | `charts/meshcentral/values.yaml` |

## Graph

```mermaid
flowchart LR
  r_a1c7e6410f8b410783fc4ff2["MeshCentral"]
  class r_a1c7e6410f8b410783fc4ff2 roleService
  classDef roleLibrary stroke-width:2px
  classDef roleService stroke-width:2px
  classDef roleApp stroke-width:2px
  classDef roleInfra stroke-dasharray:4 2
  classDef roleFork stroke-dasharray:2 2
  classDef roleUnknown stroke-dasharray:1 3
  classDef stateStale stroke-dasharray:6 3,stroke-width:3px
  classDef stateMissing stroke-dasharray:2 4,stroke-width:1px
```

## Index state

- Snapshot: `910cf31fc42a` on `master`, indexed 2026-12-02T14:50:10.569+00:00
- Coverage: partial (some repositories have no fresh graph, so an empty consumer list proves nothing about them)
- Not indexed: 1 repository not visible to this repository
