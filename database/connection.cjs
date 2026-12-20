// Pin certificate and host verification for hosted Postgres connections.
module.exports = function connectionString() {
  const url = new URL(process.env.DATABASE_URL)
  url.searchParams.set('sslmode', 'verify-full')
  return url.href
}
