# Content review

Everything in `src/content/` that was a guess, outdated, conflicting, vague, or missing a number. Content
came from the old site (`roarceus/portfolio`, `public/data/sections/*.json`), SPEC §6 "Current facts", and
my answers (2026-11-25). Nothing is invented: unknowns stay `TODO(sohan)` or are listed here.

**How to answer:** reply in chat or edit this file. Answers land in a `fix(content)` PR and get ticked here.

## Open

Nothing. Two unknowns stay as they are: the end months of Meeting Notes and Travel Website.

## Answered (2026-12-16)

- [x] **Older project dates:** Kounsellor 2020-08, Book Review System 2020-11, Analog Clock and Maps Clone
      2020-12, Meeting Notes (React) 2024-06, each a single month taken from its repo's first upload. Meeting
      Notes and Travel Website started in 2024-03. All keep their nodes, so those two and the late 2020
      projects stay on `mumbai` though the Bachelor's ended in 2020-10.
- [x] **Capgemini project dates:** both OCT projects ran for the whole role, 2021-05 to 2023-10.
- [x] **Project names:** "AWS infrastructure for a web app" is now "AWS infrastructure automation with
      Terraform", close to the resume's title. Every other name and every slug stays.
- [x] **MasterControl migration numbers:** the site keeps its own (about 55 services, 63 repos, 100+ merged
      PRs); the resume counts 60+ repos.
- [x] **Phone number:** fine in the resume PDF, never on the site.

Each project has one display name (prose, project pages, the plain view) and one slug (its URL
`/projects/<slug>/` and its name in `kubectl get pods`). Changing a slug changes the project's URL.

| Display name                                 | Slug                       | Node              |
| -------------------------------------------- | -------------------------- | ----------------- |
| AI migration agent framework                 | `ai-migration-agents`      | mastercontrol     |
| Deployment gating bot                        | `deployment-gating-bot`    | mastercontrol     |
| OCT imaging dashboard                        | `oct-imaging-dashboard`    | capgemini         |
| OCT data API                                 | `oct-data-api`             | capgemini         |
| askTRACE                                     | `asktrace`                 | northeastern      |
| AWS infrastructure automation with Terraform | `aws-iaas`                 | northeastern      |
| HuskyHub                                     | `huskyhub`                 | northeastern      |
| Grade Calculator                             | `neu-grade-calculator`     | northeastern      |
| SafeHaven                                    | `safehaven`                | northeastern      |
| This portfolio                               | `roarceus-github-io`       | personal          |
| Book Review System                           | `book-review-system`       | mumbai            |
| Meeting Notes (React)                        | `meeting-notes-react`      | personal          |
| Credit Management System                     | `credit-management-system` | sparks-foundation |
| Analog Clock                                 | `analog-clock`             | mumbai            |
| Kounsellor                                   | `kounsellor`               | mumbai            |
| Maps Clone                                   | `google-maps-clone`        | mumbai            |
| Meeting Notes                                | `meeting-notes`            | mumbai            |
| Travel Website                               | `travel-website`           | mumbai            |

The MasterControl names stay generic (answered 2026-11-26).

## Answered (2026-11-25)

- [x] Northeastern: Jan 2024 to Apr 2026, Master of Science in Information Systems. Bachelor of
      Engineering in Computer Engineering, University of Mumbai.
- [x] MasterControl: Salt Lake City, UT (remote). Capgemini: Mumbai, India.
- [x] The Sparks Foundation: kept as a role and node, remote (Mumbai).
- [x] TA: Jan 2026 to Apr 2026.
- [x] Bay Area move: the update post was removed (location is in the profile).
- [x] The two MasterControl tools: full write-ups with numbers, under their public names "Deployment
      gating bot" and "AI migration agent framework". Internal names stay out of public content.
- [x] SafeHaven stays featured.
- [x] MasterControl numbers: 60+ repos (deploy gate), about 55 services and 100+ merged PRs (agents).
      Deploy time saved was never tracked, so it's left out.
- [x] Capgemini: no team size or user counts available; added who used it and the terabytes of data.
- [x] askTRACE: two-person team, 13 repos, demo video linked, org link confirmed. The teammate stays unnamed.
- [x] AWS project: CSYE 6225, solo, three repos; the org link resolves (`tf-aws-infra`, `webapp`,
      `serverless`).
- [x] Grade Calculator Jan to Apr 2025; HuskyHub Jan to Apr 2024.
- [x] Skill levels (1 to 5) set for the 21 skills I rated; the rest show no bar.
- [x] Title kept, written without the middle dot. Tagline shortened to cover backend too: "I build backend
      services, CI/CD pipelines, and Kubernetes tooling." Location shown as "San Francisco Bay Area".

## Conflicts resolved by current facts (FYI)

- Old bio said "TypeScript, Python and Go"; now "TypeScript and Python", with Java only on the projects that used it.
- Old location Boston, MA, is now the San Francisco Bay Area. Old "currently pursuing a Master's" is now graduated.
- MasterControl "DevOps Intern" (old update) is now "DevOps Engineer (Co-op)".
- Old capabilities blurbs, "fun facts", spoken languages, testimonials, phone, Instagram, and the 2020
  Coursera certificates are dropped (answers A2 to A5).
- The CKA is listed as issued (December 2026, linked to Credly) and the CKAD as in progress.
