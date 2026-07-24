import pg from 'pg'
import dotenv from 'dotenv'

dotenv.config({ quiet: true })

const { Pool, types } = pg

const TIMESTAMP_WITHOUT_TZ_OID = 1114
types.setTypeParser(TIMESTAMP_WITHOUT_TZ_OID, (value) => new Date(`${value.replace(' ', 'T')}Z`))

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
})

pool.on('error', (err) => {
  console.error('[pg pool] unexpected error on idle client:', err.message)
})

export default pool
