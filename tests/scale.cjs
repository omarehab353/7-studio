// Standalone, local-only PostgreSQL prototype. No connection string or production migration.
const { PGlite } = require('../.cache/recovery-tools/node_modules/@electric-sql/pglite')
const assert = require('node:assert/strict')
;(async () => {
  const db = new PGlite()
  try {
    await db.exec(
      "create table fixture as select i id,i%5000 customer, (i%97) barber,date '2025-01-01'+(i%730) visit_date,0 status from generate_series(1,20000)i",
    )
    for (const name of ['heap', 'indexed', 'monthly']) {
      const partition = name === 'monthly'
      await db.exec(
        'create table ' +
          name +
          ' (like fixture,primary key(id' +
          (partition ? ',visit_date' : '') +
          '))' +
          (partition ? ' partition by range(visit_date)' : ''),
      )
      if (partition)
        for (let i = 0; i < 24; i++) {
          const month = (j) => new Date(Date.UTC(2025, j, 1)).toISOString().slice(0, 10)
          await db.exec(
            'create table p' +
              i +
              " partition of monthly for values from ('" +
              month(i) +
              "') to ('" +
              month(i + 1) +
              "')",
          )
        }
      if (name !== 'heap')
        await db.exec(
          'create index on ' +
            name +
            '(customer,visit_date desc,id);create index on ' +
            name +
            '(barber,visit_date)',
        )
      const t = performance.now()
      await db.exec('insert into ' + name + ' select * from fixture')
      const insert = performance.now() - t
      await db.exec('analyze ' + name)
      console.log(
        name,
        'insert 20k ms',
        Math.round(insert),
        'index bytes',
        (
          await db.query(
            "select sum(pg_indexes_size(oid)) total from pg_class where relname='" +
              name +
              "' or oid in(select inhrelid from pg_inherits where inhparent='" +
              name +
              "'::regclass)",
          )
        ).rows[0].total,
      )
      for (const [kind, stmt] of Object.entries({
        history: 'select id from ' + name + ' where customer=$1 order by visit_date desc,id limit 30',
        week:
          'select id from ' +
          name +
          " where barber=$1 and visit_date between '2025-02-10' and '2025-02-16'",
        update: 'update ' + name + ' set status=1 where id=$1',
      })) {
        const plan = (await db.query('explain (analyze,format json) ' + stmt, [3])).rows[0][
          'QUERY PLAN'
        ][0].Plan
        const nodes = []
        function walk(p) {
          nodes.push(p)
          ;(p.Plans || []).forEach(walk)
        }
        walk(plan)
        const times = []
        for (let i = 0; i < 55; i++) {
          const start = performance.now()
          const r = await db.query(stmt, [1 + i])
          if (i >= 5) times.push(performance.now() - start)
          if (kind === 'history') assert.equal(r.rows.length, 4)
        }
        times.sort((a, b) => a - b)
        console.log(
          kind,
          'p50,p95',
          times[25].toFixed(3),
          times[47].toFixed(3),
          'plans',
          [...new Set(nodes.map((x) => x['Node Type']))].join('/'),
          'relations',
          nodes.filter((x) => x['Relation Name']).length,
          'filtered',
          nodes.reduce((n, p) => n + (p['Rows Removed by Filter'] || 0), 0),
        )
      }
    }
  } finally {
    await db.close()
  }
})().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
