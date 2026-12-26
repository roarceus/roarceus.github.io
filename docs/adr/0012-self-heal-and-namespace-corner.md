# 0012. Self-heal and the namespace corner leave the concept

- **Status:** accepted; amended by [0014](0014-the-harbor-is-the-design.md) (the namespace moves into the crumbs)
- **Date:** 2026-12-13
- **Deciders:** Sohan Patil

## Context

ADR 0007 makes `docs/concepts/cluster-3d-concept.html` the design: where we differ from it, we
write down why. Stage 7 changes two things the concept shows (design `plans/stage-7-design.md` §2,
§5 Task 1; issues #256 and #260):

- **The Self-heal chip (#256).** The concept's chip runs a fixed `kubectl delete pod safehaven`. It
  takes a healthy pod down and lets the controller bring it back, so it heals nothing, and it ignores
  the pod Break something (`chaos start`) crashed. Break and heal should be a pair.
- **The corner's namespace (#260).** The concept's corner says `sohan-cluster namespace: career`, a
  namespace that holds nothing: `get pods -n career` finds no resources, and there was no
  `get namespaces` to show what exists. Nodes are cluster-scoped in Kubernetes, so no namespace
  describes them either.

## Decision

- **Self-heal** runs one fixed, real command, `kubectl delete pods --field-selector=status.phase=Failed`.
  It heals every pod the game marks failing (replicas included) and leaves healthy pods alone; with
  nothing failing it prints kubectl's `No resources found in projects namespace.` and changes nothing.
  The chip stays static, so the server-rendered chip never goes stale. Real Kubernetes reports a
  CrashLoopBackOff pod's phase as `Running`; I accept that stretch. Built in Task 2 (#256). The chip
  shows kubectl's short name, `delete po`, since `pods` made the ten chips 5px too wide for one row at
  1920 (my call, 2026-12-14); typing `pods` works too. One failing pod heals exactly as
  `delete pod <it>` does, lines included; several print a `deleted` line each, then one summary line
  per pod and `the controller recreated them: self-healing`.
- **The corner** says `sohan-cluster namespace: projects`, where the pods are. While a node is
  selected it says only `sohan-cluster`, and while a control plane component is selected,
  `namespace: kube-system`; anything else (a pod, a certificate, the about view) keeps `projects`. `kubectl get namespaces` lists what a real cluster has (`default`,
  `kube-node-lease`, `kube-public`, `kube-system`, `projects`), and only the two that hold pods link
  to `get pods -n <name>`. Phones show my name in the corner, as before. Built with #260.

- **Since 2026-12-25 (#359)** the Self-heal button isn't always on the page: it shows beside the helm only while a pod
  fails, when it has something to do. Its command is the same.

## Alternatives considered

- **Keep the concept's chip:** a demo of self-healing that breaks a healthy pod reads as the wrong
  fix after `chaos start`, and the hint `chaos start` prints already names a real fix.
- **A chip that names the failing pods:** always accurate, but its command changes with the game, so
  the server-rendered chip goes stale. It stays the fallback if the field selector reads wrong on the
  preview.
- **Keep `namespace: career` and add a `career` namespace:** it would need pods to hold, and the
  projects already live in `projects` in every command, manifest, and error.
- **Name no namespace at all:** loses the concept's look of a real kubectl context, and the corner is
  where a visitor learns where the pods are.

## Consequences

- The concept and the site differ in one chip and one corner line; the inventory and e2e tests follow
  the site, and this ADR is the record ADR 0007 asks for.
- The corner follows the selection (`$selection`), so it changes with every `describe` and every click
  on the map, in 2D and 3D alike.
- A visitor can now check every namespace the site names: `get ns`, `describe namespace`, and
  `get pods -n <name>` agree.
