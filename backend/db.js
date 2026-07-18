import pg from 'pg'
import dotenv from 'dotenv'

dotenv.config({ quiet: true })

const { Pool, types } = pg

// `timestamp without time zone` columns (sessions.start_time/end_time,
// the insight/tip caches' updated_at) store UTC-representing digits
// throughout this codebase — every AT TIME ZONE conversion in SQL assumes
// it. But pg's default parser for this type (OID 1114) builds the JS Date
// using the Node process's own local timezone, not UTC. That was harmless
// while the container had no TZ set (local time == UTC), but became a real
// bug once TZ became configurable (see APP_TIMEZONE in index.js): under
// any non-UTC TZ, a stored "20:11:05" gets misread as 20:11:05 *local*
// and shifted by the zone's offset when converted to an absolute instant
// — e.g. a session that just started reads back as having started hours
// ago/in the future. Force UTC parsing here so it's correct regardless of
// the configured TZ.
const TIMESTAMP_WITHOUT_TZ_OID = 1114
types.setTypeParser(TIMESTAMP_WITHOUT_TZ_OID, (value) => new Date(`${value.replace(' ', 'T')}Z`))

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
})

// pg-pool emits 'error' when an already-idle client hits a connection
// problem (Postgres restarting, a dropped network connection) — Node's
// EventEmitter throws and crashes the whole process if nothing is
// listening for that specific event. A crash-prone process defeats the
// purpose of the try/catch and error-handling middleware in index.js, so
// this just logs it — the pool itself recovers by opening a new
// connection on the next query.
pool.on('error', (err) => {
  console.error('[pg pool] unexpected error on idle client:', err.message)
})

export default pool