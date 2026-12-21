// Aggregate checks only. No rows or connection details are logged.
async function check() {
  const client = new (require('pg').Client)({
    connectionString: require('../database/connection.cjs')(),
    connectionTimeoutMillis: 10000,
    query_timeout: 15000,
  })
  try {
    await client.connect()
    await client.query('BEGIN READ ONLY')
    const result = await verify(client)
    await client.query('COMMIT')
    for (const [name, ok] of Object.entries(result.rows[0])) {
      console.log(name, ok ? 'PASS' : 'FAIL')
      if (!ok) process.exitCode = 1
    }
  } finally {
    await client.end()
  }
}
function verify(client) {
  return client.query(`
 WITH repo AS (SELECT payload AS p FROM studio.repository WHERE id=1),
 users AS (SELECT jsonb_array_elements(p->'users') AS x FROM repo),
 refs AS (SELECT jsonb_array_elements(p->'deletedRefs') AS x FROM repo),
 shops AS (SELECT jsonb_array_elements(p->'shops') AS x FROM repo),
 branches AS (SELECT jsonb_array_elements(p->'branches') AS x FROM repo),
 staff AS (SELECT jsonb_array_elements(p->'barbers') AS x FROM repo),
 services AS (SELECT jsonb_array_elements(p->'services') AS x FROM repo),
 bookings AS (SELECT jsonb_array_elements(p->'bookings') AS x FROM repo),
 times AS (SELECT x->>'barber' AS barber, (x->>'date')::date + (x->>'time')::integer * interval '1 minute' AS start_at, (x->>'duration')::integer * interval '1 minute' AS duration FROM bookings WHERE x->>'status'<>'2'),
 gifts AS (SELECT jsonb_array_elements(p->'rewardLinks') AS x FROM repo),
 links AS (SELECT * FROM gifts UNION ALL SELECT jsonb_array_elements(p->'discountRewards') FROM repo),
 entries AS (SELECT jsonb_array_elements(p->'adjustments') AS x FROM repo)
 SELECT
 EXISTS(SELECT 1 FROM repo) AS repository,
 NOT EXISTS(SELECT 1 FROM users GROUP BY lower(x->>'email') HAVING count(*)>1) AS unique_accounts,
 NOT EXISTS(SELECT 1 FROM shops s WHERE NOT EXISTS(SELECT 1 FROM users u WHERE u.x->>'id'=s.x->>'owner' AND u.x->>'role'='business_owner')) AS ownership,
 NOT EXISTS(SELECT 1 FROM branches b WHERE NOT EXISTS(SELECT 1 FROM shops s WHERE s.x->>'id'=b.x->>'shop')) AS branches,
 NOT EXISTS(SELECT 1 FROM bookings b WHERE
 NOT EXISTS(SELECT 1 FROM users u WHERE u.x->>'id'=b.x->>'user' AND u.x->>'role'='customer') AND NOT EXISTS(SELECT 1 FROM refs r WHERE r.x->>'id'=b.x->>'user')
 OR NOT EXISTS(SELECT 1 FROM staff p JOIN branches l ON l.x->>'id'=p.x->>'branch' JOIN services s ON s.x->>'shop'=l.x->>'shop'
 WHERE p.x->>'id'=b.x->>'barber' AND l.x->>'id'=b.x->>'branch' AND s.x->>'id'=b.x->>'service' AND l.x->>'shop'=b.x->>'shop')) AS booking_references,
 NOT EXISTS(SELECT 1 FROM (SELECT start_at,lag(start_at+duration) OVER(PARTITION BY barber ORDER BY start_at) AS prior_end FROM times) a WHERE prior_end>start_at) AS no_overlaps,
 NOT EXISTS(SELECT 1 FROM gifts l WHERE (SELECT count(*) FROM entries e WHERE e.x->>'link'=l.x->>'id') <> CASE WHEN l.x ? 'claimedAt' THEN 1 ELSE 0 END) AS single_claims,
 NOT EXISTS(SELECT 1 FROM links WHERE x ? 'discountCode' GROUP BY x->>'discountCode' HAVING count(*)>1) AS unique_codes,
 NOT EXISTS(SELECT 1 FROM bookings b WHERE b.x ? 'discountCode' AND (
 (b.x->>'price')::numeric+(b.x->>'discount')::numeric<>(b.x->>'originalPrice')::numeric
 OR (b.x->>'price')::numeric<0 OR NOT EXISTS(SELECT 1 FROM links l WHERE l.x->>'discountCode'=b.x->>'discountCode'
 AND l.x->>'user'=b.x->>'user' AND l.x ? 'claimedAt' AND (b.x->>'status'='2' OR l.x->>'booking'=b.x->>'id')))) AS discount_bookings
 `)
}
module.exports = verify
if (require.main === module)
  check().catch(() => {
    console.error('Integrity verification unavailable')
    process.exitCode = 1
  })
