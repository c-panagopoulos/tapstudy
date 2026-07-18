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

export default pool