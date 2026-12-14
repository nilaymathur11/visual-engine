# Security Policy

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

If you discover a security vulnerability in **VisualEngine**, please report it privately using GitHub's Private Vulnerability Reporting feature:

- Go to **[Security Advisories](https://github.com/nilaymathur11/visual-engine/security/advisories/new)** and submit a new draft advisory.

When reporting a vulnerability, please include:

- A clear description of the vulnerability and its potential impact
- Step-by-step instructions to reproduce the issue (or a minimal proof-of-concept)
- Affected package(s) or app(s) (e.g., `visual-engine`, or an internal package such as `@visualengine/core`)
- Any suggested remediation, if known

We aim to acknowledge reports within **48 hours** and provide a timeline for investigation and patching.

---

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `main` (latest) | Yes |

---

## Security Best Practices for Contributors

- Never commit `.env` files, API keys, database URLs, or `VISUALENGINE_SECRET_KEY` values.
- Use `.env.example` templates for documenting required environment variables.
- Report any accidentally committed secrets immediately so they can be rotated.
