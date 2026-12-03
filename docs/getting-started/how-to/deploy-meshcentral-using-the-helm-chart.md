# How to Deploy MeshCentral Using the Helm Chart

TOOL_RESULT_0ff22761
# How to Deploy MeshCentral Using the Helm Chart

This tutorial shows an operator how to deploy the MeshCentral service to a Kubernetes cluster by installing the published Helm chart that pulls the MeshCentral container image.

## Prerequisites

Before you start, confirm the following:

- You have `kubectl` access to a Kubernetes cluster and can run commands against the cluster you intend to deploy to.
- You have Helm installed on your machine (Helm is the tool used to install OCI-based charts such as this one).
- You can reach the OCI registry `ghcr.io`, since the chart is published there, at `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral`.
- You know (or accept) that the chart pulls the MeshCentral container image from `ghcr.io/flamingo-stack/meshcentral/meshcentral`, as recorded in the chart's `charts/meshcentral/values.yaml`.
- You have reviewed any cluster-specific values you plan to override (for example storage, service type, or ingress settings) before installing, since the material available for this tutorial does not show the full contents of `charts/meshcentral/values.yaml` beyond the image reference.

> The chart source lives in this repository at `charts/meshcentral`, and the repository's release workflow (`.github/workflows/release.yml`) is what packages and pushes both the container image and the chart to GHCR. The material available does not show the detailed structure of the chart's templates, so some configuration steps below are described only at the level the source supports.

## Steps

1. Confirm `kubectl` is pointed at the correct cluster and namespace before installing anything.
2. Log in to the GHCR OCI registry with Helm if your cluster or registry requires authentication to pull charts and images from `ghcr.io`.
3. Install the chart directly from its OCI reference, `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral`, giving the release a name and target namespace.
4. Supply any value overrides your environment needs (for example persistence, ingress, or service exposure) as `--set` flags or a values file when running the install command; the specific override keys available in `charts/meshcentral/values.yaml` are not shown in the material used for this tutorial, so confirm them against the chart before changing defaults.
5. Wait for the MeshCentral pod to start, then check its status with `kubectl get pods` in the namespace you deployed to.
6. Open the MeshCentral web interface at the address exposed by the chart's Service or Ingress (as configured in step 4) to confirm the server responds.

## Expected Result

When the deployment succeeds, the MeshCentral pod reaches a running state in `kubectl get pods`, and the container runs the server's entrypoint command, `node /opt/meshcentral/meshcentral.js --datapath /opt/mesh/meshcentral-data`, as defined in the image built from `docker/Dockerfile`. The MeshCentral web login page becomes reachable at the Service or Ingress address you configured.

## Troubleshooting

The material available for this tutorial does not include sample error output from a Helm install of this chart or from the MeshCentral pod's logs, so specific failure messages cannot be documented here. If the pod does not reach a running state, check `kubectl describe pod` and the pod's logs in your namespace, and verify that your cluster can pull the image `ghcr.io/flamingo-stack/meshcentral/meshcentral` from GHCR.
