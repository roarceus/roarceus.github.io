# Runbook: the custom domain

The site is at https://sohanpatil.dev/, served by GitHub Pages
([ADR 0013](../adr/0013-custom-domain.md)). The domain and its DNS are at Namecheap.

## DNS records

| Type  | Host                               | Value                                                                                      |
| ----- | ---------------------------------- | ------------------------------------------------------------------------------------------ |
| A     | `@`                                | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (four records)  |
| AAAA  | `@`                                | `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153` |
| CNAME | `www`                              | `roarceus.github.io`                                                                       |
| TXT   | `_github-pages-challenge-roarceus` | The code from GitHub's domain verification. Keep it.                                       |

Namecheap adds the MX and SPF records for email forwarding itself (Mail Settings: Email Forwarding). Don't
add a wildcard (`*`) record: it lets someone else claim a subdomain. GitHub's
[custom domain docs](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)
have the current addresses.

## Setting it up (or again after a lapse)

1. GitHub, my account's Settings, Pages: add the domain and verify it with the TXT record above.
2. Namecheap, Advanced DNS: delete the parking records (a URL redirect on `@`, a CNAME on `www`), then add
   the records above.
3. Pick a quiet time: from here until the certificate exists, both addresses are down, since the old one
   redirects to the new one. Once `Resolve-DnsName sohanpatil.dev` answers GitHub's addresses: the repo's Settings, Pages, Custom
   domain, `sohanpatil.dev`. GitHub commits `CNAME` to `gh-pages` and requests the certificate.
4. When the certificate is there, turn on **Enforce HTTPS**. It can take up to 24 hours. Browsers open
   `.dev` over HTTPS only, so they show an error until then. If it doesn't come, remove the custom domain in the repo's Pages settings
   to bring the old address back, and check the DNS records.
5. Web3Forms and GoatCounter: if either lists allowed domains, add `sohanpatil.dev`. Send a real message
   from the contact form.
6. Open https://sohanpatil.dev/?count=off once in each of my browsers: the opt-out is kept per address.

## Checking it

```powershell
Resolve-DnsName sohanpatil.dev
gh api repos/roarceus/roarceus.github.io/pages
curl.exe -sIL "roarceus.github.io/plain/?a=1"
curl.exe -sIL https://www.sohanpatil.dev/
```

The second shows `cname`, `https_certificate.state` (`approved`), and `https_enforced`. The last two
redirect (301) and end with a 200 on https://sohanpatil.dev/, with the path kept.

## If it breaks

- **Certificate error:** check the DNS records, then remove the custom domain in the repo's Pages settings
  and add it again, which requests a new certificate.
- **The domain lapsed, or DNS is down:** remove the custom domain in the repo's Pages settings. The site is
  then back at its `github.io` address. Canonical links, share cards, and analytics still name
  `sohanpatil.dev`, and the next release puts `CNAME` back, so treat it as a stopgap.

## Changing the address

Change `site.url` in `src/config/site.ts`. `tests/static/site-address.test.ts` then names
`CNAME`, the workflows, and the link checker. Put the host you are leaving in its `OLD_HOST`, and it names
every other file too. Bump `TEMPLATE_VERSION` in `src/lib/seo/og.ts` and run `pnpm og`, since share cards print the
address.
