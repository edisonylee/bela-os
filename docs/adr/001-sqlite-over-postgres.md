# ADR 001: SQLite over PostgreSQL

## Status
Accepted

## Context
Bela OS is a personal health tracker that ingests body composition scan data (InBody results). The data access pattern is:
- **Write frequency**: ~1 scan per month (low write volume)
- **Read pattern**: Sequential reads for history, analytics, and body model computation
- **Users**: Single user (personal health data)
- **Deployment**: Single-container deployment on Fly.io

## Decision
Use SQLite (via `better-sqlite3`) instead of PostgreSQL.

## Rationale

**SQLite is the correct choice because:**
1. **Data volume**: Even over 10 years, this produces ~120 rows. PostgreSQL's shared-memory architecture and connection pooling are designed for concurrent multi-user workloads — they add operational overhead with zero benefit at this scale.
2. **Read performance**: `better-sqlite3` is synchronous and runs queries in-process with zero network latency. For the read-heavy dashboard pattern (load history → compute analytics → render), this is measurably faster than a network-attached database.
3. **Operational simplicity**: No separate database process, no connection string management, no pg_dump backups. The entire database is a single file that can be copied with `cp`.
4. **Deployment**: Fly.io persistent volumes give the SQLite file durable storage. No need for a managed Postgres addon ($7+/month) or a separate database service.
5. **Testing**: Tests create an ephemeral `:memory:` or temp-file database with no setup. No test containers, no CI database service.

## When to migrate to PostgreSQL
- Multiple concurrent users writing simultaneously (SQLite's write lock becomes a bottleneck)
- Need for database replication (read replicas, failover)
- Row-level security or multi-tenant access control
- Full-text search beyond what SQLite FTS5 provides
- The data model requires `JSONB` operators, array columns, or other Postgres-specific features

## Consequences
- Database is a single file — easy to backup, but no built-in replication
- Write concurrency is limited to one writer at a time (acceptable for single-user)
- `better-sqlite3` is a native addon — requires `node-gyp` compatible build environment (handled by the Node.js Docker image)
