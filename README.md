# sohan-cluster

[![CI](https://github.com/roarceus/roarceus.github.io/actions/workflows/ci.yml/badge.svg)](https://github.com/roarceus/roarceus.github.io/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/roarceus/roarceus.github.io/badge)](https://scorecard.dev/viewer/?uri=github.com/roarceus/roarceus.github.io)

My portfolio, built as a Kubernetes cluster you can explore. I'm **Sohan Patil**, a software engineer in
DevOps, cloud, and full stack. It's drawn as a harbor at dusk: my jobs and schools are the nodes, as islands, and
my projects are the pods, as containers.

**Live:** https://sohanpatil.dev/

![The cluster as a harbor at dusk: a lighthouse island for the control plane, islands for the nodes with their project pods as containers, an orange ship, a raft with a red plunger that says Don't press, and three small groups of buttons below, with the prompt on the left](docs/assets/screenshot-dashboard.png)

## Features

- **3D harbor:** click an island, container, or flag to see its details, or drag to look around. Browsers
  that can't run it get a flat map of the same harbor.
- **Take the helm:** steer the ship around the bay, with sound if you turn it on, and find what's out there.
- **Terminal:** `kubectl`-style commands with suggestions, history, and errors that read like the real ones.
- **Inside a pod:** `kubectl exec` into a project to read its ConfigMap, Secret, Service, and Events.
- **A small game:** delete, scale, and break pods, then watch the cluster heal. Four badges and a few easter eggs.
- **Plain view:** the whole portfolio on [one simple page](https://sohanpatil.dev/plain/), with no typing needed.
- **Updates:** short posts with an RSS feed, and a share card for every project and post.
- **Accessible:** works by keyboard, with reduced motion, and from 320px to 2560px wide.
- **Private:** no cookies, and [a short page](https://sohanpatil.dev/privacy/) on what gets counted.

Try `kubectl get nodes`, `kubectl describe pod asktrace`, or `kubectl chaos start`.

## Tech stack

- **Site:** Astro (static), React islands, nanostores, TypeScript, Tailwind CSS
- **3D:** three.js, loaded only when it's needed
- **Tests:** Vitest, Playwright on Chromium, Firefox, and WebKit, axe, Lighthouse CI
- **Delivery:** GitHub Actions, release-please, Renovate, GitHub Pages

## How it works

Typed commands, clicks, chips, and links all run through one function. Its result goes to small stores,
and the terminal, the panel, and the map read from them.

```mermaid
flowchart LR
  input["Typed commands, clicks,<br/>chips, links"] --> run["Parser and<br/>command registry"]
  content[("Content<br/>YAML + Markdown")] --> run
  run --> stores["Stores"]
  stores --> terminal["Terminal"]
  stores --> panel["Detail panel"]
  stores --> map["3D scene or 2D map"]
```

More diagrams: [`docs/architecture.md`](docs/architecture.md).

## Getting started

You need the Node version in [`.nvmrc`](.nvmrc) and pnpm.

```sh
pnpm install    # also installs the git hooks
pnpm dev        # http://localhost:4321
pnpm check      # most of what CI runs
```

Every script, feature flags, and Windows notes: [local setup](docs/runbooks/local-setup.md).

## CI/CD and releases

```mermaid
flowchart LR
  pr["Pull request"] --> ci["Checks and<br/>live preview"]
  ci -->|squash merge| main["main"]
  main --> rp["Release PR"]
  rp -->|merge| deploy["Tag and deploy"] --> smoke["Smoke tests<br/>on production"]
```

Every pull request gets a live preview. Merging to `main` doesn't change the site: only merging the release
PR deploys it. Runbooks: [releasing](docs/runbooks/releasing.md) and
[rolling back](docs/runbooks/rolling-back.md).

## Docs

- [Status](docs/STATUS.md): where the project is and what's next
- [Spec](docs/SPEC.md) and [decisions](docs/adr/): what I'm building, and why
- [Runbooks](docs/runbooks/) and the [content guide](docs/content-guide.md): how to do things
- [Changelog](CHANGELOG.md)

## Contributing

This is my personal portfolio, so I don't take contributions ([`CONTRIBUTING.md`](CONTRIBUTING.md)). To report a
vulnerability, see [`SECURITY.md`](SECURITY.md).

## Copyright

Copyright (c) 2026 Sohan Patil. All rights reserved. You're welcome to read the code, but please don't copy, change,
or republish the site, its code, or its content (text, images, and resume). The libraries and fonts it uses keep
their own licenses.
