# CLAUDE.md

Cron scripts that send Hebcal's Shabbat and Yahrzeit email. See
[README.md](README.md) for the scripts, configuration and commands.

## Database login

The database user is `hebcal_app`, set with `hebcal.mysql.{user,password,tls}`
in `/etc/hebcal-dot-com.ini`. Keep `hebcal.mysql.tls=skip-verify`: without TLS,
mysql2 fails with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` whenever the server does not
have the login cached. See "MySQL accounts" in hebcal-devops' `CLAUDE.md`.
