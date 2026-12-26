# Concept behavior inventory

What [`docs/concepts/cluster-3d-concept.html`](../concepts/cluster-3d-concept.html) does, read from its
script (line numbers in `L123` form). [ADR 0007](../adr/0007-concept-is-the-design.md) makes this the spec.
Strings are exact; `<slug>`, `<node>` and similar are placeholders. Where the concept uses fake values (the
version `v1.3.0`, a contact form that sends nothing), the ADR's exceptions apply. The gap audit
([`concept-gap-audit.md`](concept-gap-audit.md)) compares the site against this file.

Output tones (the class on each terminal line, `L84`): `cmd` muted, `ok` green (`--ok`), `bad` red, `warn`
amber, `more` accent-soft, none = `--text`. Every command first prints its echo
`$ kubectl <words>` in `cmd` (`L458`; `kubectl ` and `k ` are stripped from the input and added back, so
`get nodes` and `k get nodes` work as well as `kubectl get nodes`).

"Request" below means a packet along kubectl (0, 2, 16), apiserver, etcd, apiserver, plus any extra hops
(`L279`). "Home" means the camera glides to the home view (`L293`). "Deselect" clears the selection
(floating label, Step inside, node and pod highlight).

## 1. Commands

Dispatch order matters (`L454` to `L519`): a run first skips the boot, clears the input when it came from
the UI, and pushes the line to history.

| Command (aliases)                                                                                  | Output lines (tone)                                                                                                                                                                                                                                                                      | Effect                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `help`                                                                                             | `about \| get nodes \| get pods \| top skills \| get certificates`; `get achievements \| logs updates \| describe node\|pod <name>`; `exec -it <pod> -- sh   step inside a pod` (ok); `get pods -l skill=<name> \| delete pod \| scale \| chaos start`; `apply -f contact.yaml \| clear` | Prints only. Inside a pod it does not leave the pod.                                                                                                                                                                                         |
| `clear`                                                                                            | none: the output empties                                                                                                                                                                                                                                                                 | Inside a pod it stays inside.                                                                                                                                                                                                                |
| `about`, `cluster-info`                                                                            | `Kubernetes control plane is running at https://roarceus.github.io` (ok); `<profile.tagline>`                                                                                                                                                                                            | Clears the skill filter, deselects, panel: home view, Home. No request packet.                                                                                                                                                               |
| `config ...` (any args)                                                                            | `Switched to context "plain" (the plain view would open here)` (warn)                                                                                                                                                                                                                    | Nothing else in the concept.                                                                                                                                                                                                                 |
| `get nodes`                                                                                        | table `NAME STATUS ROLES PODS`: first row `control-plane Ready control-plane 4`, then each node: name, `Ready` or `Ready,SchedulingDisabled`, the label after `role=` (`work`, `education`, `education,teaching`), pod count                                                             | Request, deselect, panel: experience, Home.                                                                                                                                                                                                  |
| `get pods -l skill=<x>` (also `get projects -l`)                                                   | table `NAME NODE STATUS` of matching pods (node `<none>` if unscheduled), or `No resources found in projects namespace.` (warn)                                                                                                                                                          | Sets the skill filter, deselects, request, Home. Panel: skill view (§3).                                                                                                                                                                     |
| `get pods` (any other flags, `-n projects` too), `get projects`                                    | table `NAME READY STATUS NODE`, READY `1/1` (or `0/1` in CrashLoopBackOff), NODE `<none>` if unscheduled; clones listed too                                                                                                                                                              | Request, clears the filter, deselects, panel: projects, Home.                                                                                                                                                                                |
| `top skills`                                                                                       | table `SKILL LEVEL`, the 12 highest rated: LEVEL is `#` x (level x 2) padded with `.` to 10, then ` <n>/5` (`##########. 5/5` style)                                                                                                                                                     | Request, clears the filter, deselects, panel: skills. No Home.                                                                                                                                                                               |
| `get certificates` (`certs`)                                                                       | table `NAME READY STATUS`, READY `False`                                                                                                                                                                                                                                                 | Request, selects the first certificate (glide, distance 16), panel: certificate list.                                                                                                                                                        |
| `describe certificate <id>`                                                                        | `Name: <id>   Issuer: <issuer>   Status: <status>`                                                                                                                                                                                                                                       | Request, selects it (glide 16), panel: certificate.                                                                                                                                                                                          |
| `get achievements`                                                                                 | table `NAME ORG DATE` (date as in content, `2025-12`)                                                                                                                                                                                                                                    | Request, deselect, panel: achievement list, Home; a gold pulse on each award's node, 350 ms apart.                                                                                                                                           |
| `describe achievement <id>`                                                                        | `<title>, <org>, <Mon YYYY>`                                                                                                                                                                                                                                                             | Selects the org's node (glide 24) with the achievement panel, pulses it; no node: panel only. No request.                                                                                                                                    |
| `logs updates`, `get events` (outside a pod)                                                       | one line per update, newest first: `<YYYY-MM-DD>  <title>`                                                                                                                                                                                                                               | Request, deselect, panel: updates, Home; one pulse per update 300 ms apart, gold on its node or packet-blue at the center.                                                                                                                   |
| `describe node <name>`                                                                             | `Name: <name>   Labels: <role=...>   Pods: <n>` plus `   Taints: SchedulingDisabled` when cordoned                                                                                                                                                                                       | Request with an extra hop to the node's kubelet (not for cordoned nodes), waits for it, then selects (glide 24), panel: node.                                                                                                                |
| `describe pod <component>` (`kube-apiserver`, `etcd`, `kube-scheduler`, `kube-controller-manager`) | `Name: <name>   Namespace: kube-system   Status: Running`                                                                                                                                                                                                                                | Request, waits, selects (glide 19), panel: component.                                                                                                                                                                                        |
| `describe pod <slug>`                                                                              | `Name: <slug>   Node: <node or <none>>   Status: <status>`; `hint: kubectl exec -it <slug> -- sh to step inside` (warn)                                                                                                                                                                  | Request (+ kubelet hop on a Ready node), waits, selects (glide 19), panel: pod (a clone shows its original's panel).                                                                                                                         |
| `apply -f contact.yaml` (any `apply` line containing `contact`)                                    | `opened contact.yaml in the panel`                                                                                                                                                                                                                                                       | Request, deselect, panel: contact form.                                                                                                                                                                                                      |
| `exec -it <slug> -- sh` (also `pod/<slug>`)                                                        | `Defaulted container "main" in pod "<slug>"` (cmd); `you are inside the pod. Click its ConfigMap, Secret, Service, or Events. Esc or "exit" to leave.` (ok)                                                                                                                              | Clears the filter, request (+ kubelet hop), enters the pod (§5). Errors: no such pod `error: pod not found. Try: kubectl exec -it asktrace -- sh` (bad); a clone `error: replicas share the same insides, step into the original pod` (bad). |
| `exit` (inside a pod)                                                                              | `exit`                                                                                                                                                                                                                                                                                   | Leaves the pod (§5). Outside a pod it falls through to the unknown-command error.                                                                                                                                                            |
| `decode <slug>` (inside that pod)                                                                  | echo replaced by `$ kubectl get secret <slug>-story -o jsonpath='{.data.story}' \| base64 -d` (cmd); `decoded the story behind this project` (ok)                                                                                                                                        | Panel: decoded secret. Inside another pod: `Error from server (NotFound): secrets "<slug>-story" not found` (bad). Outside a pod: unknown command.                                                                                           |
| `get configmap` / `get cm` (inside)                                                                | `configmap/<slug>-config  <n> keys`                                                                                                                                                                                                                                                      | Panel: ConfigMap.                                                                                                                                                                                                                            |
| `get secret` (inside)                                                                              | `secret/<slug>-story  Opaque  1 key`; `hint: press Decode to base64 -d it` (warn)                                                                                                                                                                                                        | Panel: Secret (encoded).                                                                                                                                                                                                                     |
| `describe svc` / `get service` (inside)                                                            | `service/<slug>  <n> ports` (n = number of links)                                                                                                                                                                                                                                        | Panel: Service.                                                                                                                                                                                                                              |
| `get events` (inside)                                                                              | `events listed in the panel`                                                                                                                                                                                                                                                             | Panel: Events.                                                                                                                                                                                                                               |
| `describe pod <slug>` / `get pod <slug>` (inside, same pod)                                        | `Name: <slug>   Containers: main   Volumes: <slug>-config, <slug>-story`                                                                                                                                                                                                                 | Panel: container.                                                                                                                                                                                                                            |
| any other command inside a pod                                                                     | as outside                                                                                                                                                                                                                                                                               | Leaves the pod quietly first (no glide), then runs.                                                                                                                                                                                          |
| `delete pod <slug>`                                                                                | first `pod "<slug>" deleted` (warn), `controller-manager: replicaset wants 1, has 0` (cmd); at the end `pod "<slug>" deleted` (warn), `<slug>   Terminating > ContainerCreating > Running` (ok), `the controller recreated it: self-healing` (cmd)                                       | §6. Unscheduled or cordoned: `error: only pods on Ready nodes can be recreated here` (bad).                                                                                                                                                  |
| `chaos ...` (any args; the chip runs `chaos start`)                                                | `chaos: <slug> is in CrashLoopBackOff` (bad); `hint: kubectl rollout restart deploy/<slug>` (warn)                                                                                                                                                                                       | §6.                                                                                                                                                                                                                                          |
| `rollout restart deploy/<slug>` (or bare `<slug>`)                                                 | first `deployment.apps/<slug> restarted` (ok); at the end that line, `<slug>   1/1   Running` (ok), `badge unlocked: survived chaos` (warn)                                                                                                                                              | §6. Not found or unscheduled: `Error from server (NotFound): deployments.apps "<slug>" not found` (bad).                                                                                                                                     |
| `scale deploy/<slug> --replicas=<n>`                                                               | `deployment.apps/<slug> scaled to <n>` (ok)                                                                                                                                                                                                                                              | §6. Bad target or n outside 1..4: `error: try scale deploy/<pod on a Ready node> --replicas=1..4` (bad).                                                                                                                                     |
| anything else                                                                                      | `error: unknown command "<words>"` (bad); `Did you mean this? kubectl <s>` (warn), where s is the first of `get nodes`, `get pods`, `top skills`, `exec -it asktrace -- sh`, `logs updates`, `help` that starts with the verb, else `help`                                               | Nothing else.                                                                                                                                                                                                                                |

Tables (`L441`): each column is padded to its widest cell plus 3 spaces; the header row is in `cmd` tone.

## 2. Chips and buttons

**Chips** (`L522`), two-line `.cbtn` buttons under the input, in this order; line 1 is the label
(Inter 500 12.5px), line 2 is `kubectl <command>` (mono 10.5px, muted). Each runs its command:

| Label             | Command                   |
| ----------------- | ------------------------- |
| About             | `cluster-info`            |
| Experience        | `get nodes`               |
| Projects          | `get pods -n projects`    |
| Skills            | `top skills`              |
| Certifications    | `get certificates`        |
| Achievements      | `get achievements`        |
| Updates           | `logs updates`            |
| Step inside a pod | `exec -it asktrace -- sh` |
| Break something   | `chaos start`             |
| Self-heal         | `delete pod safehaven`    |

**Top bar:** `Plain view` (`.btn`) runs `config use-context plain`; `Contact` (`.btn.primary`) runs
`apply -f contact.yaml`. There is no Resume button.

**Scene:** `Step inside <slug>` (`#dive`, top right) shows only when a pod (not a clone) is selected at the
cluster level and runs `exec -it <slug> -- sh`. `Skip boot` (bottom right) ends the boot and removes itself.

**Panel buttons** (all run commands through the same path as typing):

- Pod view: `Step inside` (primary) `exec -it <slug> -- sh`; `delete pod` `delete pod <slug>`;
  `scale to 3` `scale deploy/<slug> --replicas=3`.
- Skill chips (`.chip`, mono 11px, `skill=<tech lowercased>`) run `get pods -l skill=<tech>`; hover turns
  the border and text `--cfg` green.
- Rows (`.row`, an underlined accent-soft button on the left, a value on the right): pod rows run
  `describe pod <slug>` with the status colored by phase; node rows `describe node <node>`; certificate rows
  `describe certificate <id>`; achievement rows `describe achievement <id>`.
- Skill bars (the skills view) run `get pods -l skill=<name>`.
- Container view: `ConfigMap`, `Secret`, `Service`, `Events` run the inside commands.
- Secret view: `Decode (base64 -d)` (primary) runs `decode <slug>`.
- Service view: `port-forward` per link, a real link (new tab, `noopener noreferrer`).
- Contact form: `kubectl apply` (primary submit).
- Pager: `Previous`, `1 / 2`, `Next` (hidden when there's one page).

## 3. Panel views

Every view starts with an eyebrow (mono 12px, muted) and a title (Inter 600 19px). The panel never
scrolls: blocks are measured into pages (`L328`), and a resize re-pages.

| View             | Eyebrow                              | Title                      | Content                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------- | ------------------------------------ | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| home             | `cluster-info`                       | my name                    | prose `<tagline> <title>, <location>.`; kv `Status` (`Open to work` / `Not looking`), `Nodes` (`<n> Ready, <m> cordoned`), `Pods` (`<n> projects`); prose (12.5px) `Nodes are places I worked and studied. Pods are projects. Click one, or step inside a pod to see its config, secrets, and endpoints.`                                                                                                                               |
| node             | `describe node/<name>`               | the newest entry's org     | kv `Labels`, `Taints` (`SchedulingDisabled (past era)`, cordoned only), `Pods`, `Awards`; per entry: bold title, eyebrow `<Mon YYYY> - <Mon YYYY or now>`, summary, `- <highlight>` lines; eyebrow `awards` then award rows (title, `Mon YYYY`); eyebrow `pods` then pod rows                                                                                                                                                           |
| pod              | `describe pod/<slug>`                | project name               | tagline; kv `Node` (`<none> (unscheduled)`), `Status`, `Started`, `Finished` (`still running` if running); eyebrow `labels`, skill chips; the three buttons                                                                                                                                                                                                                                                                             |
| component        | `describe pod/<name> -n kube-system` | name                       | kv `Namespace kube-system`, `Status Running`, `Node control-plane`; the component's sentence (`L214`)                                                                                                                                                                                                                                                                                                                                   |
| certificate      | `describe certificate/<id>`          | full name                  | kv `Issuer`, `Ready` (`False (in progress)` or `True`), `Status`; prose `Certificates sit on the control plane, the way cert-manager keeps them in a real cluster.`                                                                                                                                                                                                                                                                     |
| certificate list | `get certificates`                   | `Certifications`           | rows: name, status in amber                                                                                                                                                                                                                                                                                                                                                                                                             |
| achievement      | `describe achievement/<id>`          | title                      | kv `Org`, `Date`, `Node` (`-` if none); description                                                                                                                                                                                                                                                                                                                                                                                     |
| achievement list | `get achievements`                   | `Achievements`             | rows: title, `<org>, <Mon YYYY>` muted                                                                                                                                                                                                                                                                                                                                                                                                  |
| skills           | `top skills`                         | `Skills`                   | prose `Click a skill to light up every project that used it.`; per category an eyebrow, then bars: name (110px), an 8px accent bar at level x 20%, `<n>/5` muted                                                                                                                                                                                                                                                                        |
| skill filter     | `get pods -l skill=<x>`              | the skill's name           | kv `Category`, `Level` (`<n>/5` or `not rated`), `Used in` (`<n> projects`); pod rows                                                                                                                                                                                                                                                                                                                                                   |
| projects         | `get pods -n projects`               | `Projects`                 | a pod row per pod (not clones)                                                                                                                                                                                                                                                                                                                                                                                                          |
| experience       | `get nodes`                          | `Experience and education` | per entry: row (title runs `describe node`, start muted), eyebrow `<org>` plus `, cordoned`                                                                                                                                                                                                                                                                                                                                             |
| updates          | `logs updates`                       | `Updates`                  | newest first: eyebrow date, title                                                                                                                                                                                                                                                                                                                                                                                                       |
| contact          | `apply -f contact.yaml`              | `Send a message`           | form `apiVersion: v1`, `kind: ContactMessage`, `spec:`, `name:`, `email:`, `message:` (placeholders `Ada Lovelace`, `ada@example.com`, `Saw your cluster. Let's talk.`), `kubectl apply`; on submit the terminal shows `$ kubectl apply -f contact.yaml` then `error: validation failed: spec.name: required` / `spec.email: invalid` / `spec.message: required` (bad), or `contactmessage.v1/sohan created` (ok) plus a request packet |

## 4. Scene

**Layout and objects** (`L148` to `L262`): nodes at fixed spots (northeastern, mastercontrol, capgemini at
radius 4.2, mumbai 3.2, sparks-foundation 2.6), hex platforms 0.7 tall, a kubelet on the side facing the
center with a dashed line to the control plane (Ready nodes only). The control plane (radius 4.8) holds
apiserver (hex prism), etcd (cylinder), scheduler (octahedron, spins), controller-manager (torus).
Certificates are gold coins on the control-plane rim; achievements are gold cones on their org's node.
Pods are cubes in 12 slots per node, sized by node radius; unscheduled pods float in a row at
(5.2 + 1.5i, 3.2, -4.8 - 0.4i) and bob. Cordoned nodes: 45% opacity, amber dashed edge, no shadows.

**Colors** (`L187`): platform `#1c2533`, selected `#0f2a5c`; edge `#34445e`, selected `#5b8fff`; control plane
`#182033`; components `#2b4f99` (emissive `#0a1a40`, selected `#2a55c8`); Completed `#9aabc3`, Running
`#3fb950`, Creating/Pending `#e3a12f`, Failing/Terminating `#f2554b`; packets `#7aa7ff`; heartbeats
`#3f6e52`; gold `#d9b85c`; cfg `#2fbf8f`; sec `#a594f9`; kubelet `#3a4d6e`; links `#3a475c`; ground
`#0e141d`, grid `#18212f`, background and fog `#0d121a` (fog 48 to 90); pod edges `#0b0f15` at 60%.
Lights: hemisphere `#bcd2ff`/`#0b0f15` 0.7, sun white 0.85 at (-12, 26, 14) with 1024 soft shadows.

**Labels** (`.tag`, mono 11px, 85% background, `--line-2` border): node names (12px); cordoned
`<name>  SchedulingDisabled` (muted, dashed); component short names (accent-soft); `control-plane`;
`unscheduled`; certificates `<CKA|CKAD> <status>` (gold, 10px). Achievements have no label.

**Floating label** (`L315`): only at the cluster level for a selected pod: `pod/<slug>` (accent-soft) and
the phase (phase color), in a `--surface-2` bubble with an accent border and a pointer, 0.7 above the pod.

**Crumbs** (top left, mono 12px): cluster level `sohan-cluster` (bold) `namespace: career`; inside a pod
`sohan-cluster` (button, runs `cluster-info`) `/` `<node>` (button, `describe node <node>`) `/`
`pod/<slug>` (bold) `(exec, Esc to leave)` (muted).

**Filter text** (under the crumbs, `--cfg`): `label selector: skill=<x>  (Esc to clear)`. With a filter,
matching pods glow (`#0f5a3e`) and bob, the rest drop to 12% opacity.

**Legend** (bottom left, mono 11px, muted, 9px squares): `Completed`, `Running`, `Creating`, `Failing`,
`Award, cert`, `request` (`#7aa7ff`).

**Health pill** (top bar): `All pods healthy` (green on `#11301c`), or `<n> pod failing` (red on `#3a1414`)
while any pod is in CrashLoopBackOff.

**Packets and pulses** (`L273`): a 0.22 sphere, 0.42 s per hop along arcs that rise by 2 + 0.12 x
distance. Heartbeats: every 1.8 s one random Ready node's kubelet sends a dark green dot to the apiserver
(0.9 s per hop); none during the boot, inside a pod, or with reduced motion. Pulses: a hex ring that
grows 6x and fades over 1.2 s.

**Camera** (`L168`): FOV 38, home at (-2, 27, 33) looking at (-2, 0, -2); orbit with damping 0.08, no pan,
distance 6 to 60, polar angle up to 1.25 rad. A selection glides 900 ms (ease-out cubic) to the object at
its distance (node 24, pod 19, component 19, certificate 16), keeping the current direction and staying at
least 0.45 x distance above it. Home glides 900 ms.

**Motion per object:** the selected pod lifts 0.5, a hovered pod 0.2; a CrashLoopBackOff pod shakes;
pods scale toward their target (shrink on delete, grow on create).

**Pointer** (`L532`): a press that moves under 5 px is a click; a click on nothing does nothing; a pod,
node, component, certificate, or achievement runs its describe; a second click on the same pod within
350 ms runs `exec`; inside a pod, a resource runs its command. Hover over an object shows a pointer cursor
(else grab). Pressing on the canvas skips the boot.

**Keyboard** (`L527`): Up and Down walk the input's history; Space (focus not in the input) shows the
terminal's next page; Esc leaves a pod (`exit`), else clears the filter, else deselects, shows the home
panel, and glides home (no command runs).

## 5. The pod interior

**Enter** by `exec`, the pod view's `Step inside`, the scene's `Step inside <slug>`, or a double click.
The camera glides 700 ms to the pod at distance 3.2, the cluster hides, the interior appears, and the
camera moves from (0, 3, 4) to (0, 10, 15) over 1100 ms. The panel shows the container view.

**Interior** (`L395`): a hex floor (radius 8, `#121a27`), hex wall edges 6 tall (`#2b3c58`), the container
(a 2.6 box in the pod's phase color, label `container: main`), and four resources with labels, each
joined to the container by a dashed curve with a dot flowing along it (none with reduced motion):

| Resource  | Shape, color, spot                                      | Label (class)                   | Click runs            |
| --------- | ------------------------------------------------------- | ------------------------------- | --------------------- |
| ConfigMap | flat slab, `#2fbf8f`, (-4.6, 0.4, -1.6)                 | `ConfigMap <slug>-config` (cfg) | `get configmap`       |
| Secret    | cube with a padlock, `#a594f9`, (4.4, 0.9, -1.8), turns | `Secret <slug>-story` (sec)     | `get secret`          |
| Service   | torus, `#5b8fff`, (3.4, 1.1, 3.6), spins                | `Service <slug>` (svc)          | `describe svc`        |
| Events    | cylinder, `#8fa1bb`, (-3.6, 0.5, 3.6)                   | `Events` (evt)                  | `get events`          |
| container | the box                                                 | `container: main`               | `describe pod <slug>` |

**Panel views inside:**

- Container: eyebrow `describe pod/<slug>  container main`, title the project name; kv `Image`
  (`<slug>:latest` if running, else `<slug>:<end year>`), `State`, `Purpose` (tagline); prose `Attached to
this pod: a ConfigMap (the stack), a Secret (the story behind it), a Service (where to see it) and its
Events. Click them in the scene.`; buttons `ConfigMap`, `Secret`, `Service`, `Events`.
- ConfigMap: eyebrow `get configmap <slug>-config -o yaml`, title `ConfigMap: the stack`; YAML
  `apiVersion: v1`, `kind: ConfigMap`, `metadata:`, `  name: <slug>-config`, `data:`, then blocks of six
  `  <tech-slug>: "true"` lines; eyebrow `click a key to find it across the cluster`; skill chips.
- Secret: eyebrow `get secret <slug>-story -o yaml`, title `Secret: the story`; YAML `apiVersion: v1`,
  `kind: Secret`, `type: Opaque`, `data:`, `  story: <first 96 base64 characters>...`; `Decode (base64 -d)`.
- Decoded: eyebrow `get secret <slug>-story | base64 -d`, title the project name; the story paragraphs and
  `- <bullet>` lines, each with a 2px `--sec` left rule.
- Service: eyebrow `describe svc <slug>`, title `Service: endpoints`; kv `Type` (`LoadBalancer` with links,
  else `ClusterIP`), `Selector app=<slug>`; per link a row `<name>  443/TCP` and `port-forward`, with the URL
  under it; with none, `ClusterIP only: no public endpoints for this one.`
- Events: eyebrow `get events --for pod/<slug>`, title `Events`; lines `<when>  Normal  <reason>` with a
  message: `Scheduled` (`<Mon YYYY>`, `assigned to <node or no node>`), one `Update` per related update
  (`YYYY-MM`, title), then `Started` (`now`, `still running`) or `Completed` (`<Mon YYYY>`, `project finished`).
  Ours shows `<unknown>` for a month the content doesn't have (#267).

**Leave** by `exit`, Esc, or the `sohan-cluster` and node crumbs (they run their commands). The cluster
comes back with the camera just above the pod, the pod selected, the pod panel shown, and a 900 ms glide
out to distance 19. Any other command leaves quietly first (no glide, no pod panel).

## 6. Game commands

**Delete and rescheduling** (`L500`): prints the first two lines; selects the pod; the pod turns
Terminating (red) and shrinks to 5%; a request; then packets apiserver to controller-manager and back,
apiserver to scheduler and back, apiserver to the node's kubelet, each waiting for the last; the pod grows
back as ContainerCreating (amber), 900 ms later Running (green, even if it was Completed); the panel
refreshes; the final three lines print.

**Chaos and self-heal** (`L506`): picks a random pod on a Ready node that isn't already failing, sets it
to CrashLoopBackOff (red, shaking; the health pill turns `1 pod failing`; `get pods` shows `0/1`), selects
it with a glide, prints the two lines. `rollout restart deploy/<slug>` prints its first line, selects the
pod, Terminating and shrink, a request, then one packet apiserver, controller-manager, apiserver,
scheduler, apiserver, kubelet; grow, ContainerCreating, 800 ms, Running; panel refresh; the final lines,
`badge unlocked: survived chaos` included (it prints for any restart).

**Scale** (`L511`): replicas 1 to 4. Going up, for each new replica a request-then-packet apiserver,
scheduler, apiserver, kubelet, then a clone pod `<slug>-r<i>` appears in the node's next free slot
(stops when the node's 12 slots are full) as ContainerCreating, Running after 700 ms. Going down removes
the newest clones. Then it selects the node (glide 24) with the node panel. Clones show their original's
panel, can't be entered, and get no Step inside button; `get pods` lists them.

**States:** Completed `#9aabc3`, Running `#3fb950`, ContainerCreating and Pending amber, Terminating and
CrashLoopBackOff red (`.st-*` classes, `L79`).

## 7. The boot

On load (`L548`), unless reduced motion is on: the home panel shows at once; the scene rises (control
plane at 0 s, components from 0.3 s, 0.1 s apart, nodes from 0.6 s, 0.22 s apart, pods from 1.4 s plus up
to 0.48 s), each easing up over about 0.6 s; meanwhile the terminal shows `$ kubectl get nodes --watch`
(cmd) and adds one line every 400 ms, keeping the last five: `control-plane`, `node/capgemini`,
`node/mastercontrol`, `node/northeastern` (each `Ready`, ok), `node/mumbai` `Ready,SchedulingDisabled` (ok),
`pods` `<n> scheduled`, `cluster sohan-cluster` `Ready` (ok); names padded to 24. Then it prints
`$ kubectl cluster-info` (cmd), `Kubernetes control plane is running` (ok), `Try a chip below, or
double-click a pod to step inside it`. Skip: the `Skip boot` button, a press on the canvas, or running any
command; the scene then stands at once. A watch that ends by itself lets what still rises finish 8x faster. No heartbeats during the boot. With reduced motion: no
boot, no Skip button, the final three lines at once. (The concept boots on every load.)

## 8. Layout and type

The site differs since #359 (ADR 0014, rule 18): three small groups of buttons, a two-line header, and
`Try Explore below` in the arrival's last line.

- Grid: top bar, then the scene and a 360px aside, then the full-width terminal; nothing scrolls on
  desktop. Top bar padding 10px 16px; brand mono 500 15px with a 20px accent hex mark; name Inter 600 16px.
- Aside: `--surface`, page padding 16px 18px, 10px gaps; pager mono 12px.
- Terminal: `--surface`, padding 10px 16px 12px, 8px gaps; output 120px tall (12.5px/1.6 mono), shows
  the latest result only, paged by `max(3, floor(height / 20) - 1)` lines with
  `-- more (<i>/<n>) -- Space for next page`; prompt `$` (accent-soft) and the input (mono 14px, `--bg`,
  placeholder `kubectl exec -it asktrace -- sh`); the chip bar.
- Below 900px: the page scrolls; one column; scene 58vh; aside min 420px; the title in the top bar hides.
  Below 560px the name and the concept tag hide.
- Type: body Inter 14px/1.5; title 19px; prose 13.5px; eyebrow, kv, rows, crumbs 12px mono; pills 12px;
  labels, chips, legend 11px; chip second line 10.5px; buttons 13px (pager 12px).
- Sizes: `.btn` min 36px, pager 32px, chips 40px, skill chips about 20px, rows and crumbs inline text.
