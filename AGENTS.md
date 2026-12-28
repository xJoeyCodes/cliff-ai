# Cliff engineering workflow

- Inspect Git status before making changes. Preserve existing user work.
- Independently choose meaningful boundaries and make small, logically scoped commits throughout implementation as each coherent unit is complete. Never defer everything to one phase-end commit or create filler commits.
- Run relevant tests or checks before each commit. Use descriptive Conventional Commit messages.
- Stage only relevant files. Never commit credentials, generated secrets or unrelated user changes.
- Never amend, squash, rewrite history or force-push without explicit permission. Do not push or publish without authorization.
- Commit autonomously unless the execution environment requires individual approval.
- Update documentation when architectural decisions change.
- Keep model output untrusted. Require validation and authorized human approval of the exact change before release.
