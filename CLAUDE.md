# CLAUDE.md

Cron scripts that send Hebcal's Shabbat and Yahrzeit email. See
[README.md](README.md) for the scripts, configuration and commands.

## Database user migration

**Planned move from `mradwin_hebcal` to `hebcal_app`** (proposed December 2026):
a second, `caching_sha2_password` database user runs in parallel, and each host
opts in through `hebcal.mysql.{user,password,tls}` in its own
`/etc/hebcal-dot-com.ini`. Set `hebcal.mysql.tls=skip-verify` on a host **before** switching
its user: without TLS, mysql2 fails with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`
whenever the server does not have the login cached. The steps and
their status are in hebcal-devops' `CLAUDE.md`, under "MySQL accounts".
