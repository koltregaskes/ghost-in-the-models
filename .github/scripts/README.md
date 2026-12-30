# Rooms OS ledger alert recorder

Failed watched workflows, missed schedules and stale schedules insert a row into
the existing Rooms OS ledger `public.rooms_os_alert_events`. Rooms OS NOW already
reads that table through `public.rooms_os_alert_feed_v`.

The recorder reads the database URL only from the repository secret name
`ROOMS_OS_DATABASE_URL`. If that secret is absent, delivery fails closed and the
job writes `NOT DELIVERED`. This folder does not add, read or print the secret
value.

TLS uses the Node platform trust store with `rejectUnauthorized: true`.
Connection URL `ssl`, `sslmode`, `sslcert`, `sslkey`, `sslrootcert` and
`uselibpqcompat` options are removed before the URL is passed to pg, so URL
parsing cannot replace this policy.

GitHub Issues stay disabled. These workflows do not open or comment on an Issue.

The schedule watch asks GitHub for the latest scheduled run and the latest
successful run separately. A later burst of push or dispatch runs cannot hide a
healthy schedule.

Offline checks:

```sh
node --test .github/scripts/record-workflow-alert.test.mjs .github/scripts/check-missed-schedules.test.mjs
node --check .github/scripts/record-workflow-alert.mjs
```
