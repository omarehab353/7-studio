# 7 STUDIO recovery

## Non-destructive Windows drill

Use the original Windows profile and the trusted project checkout. The scheduled task runs at 19:00 local time and needs this computer, the project directory, Vercel CLI and an authenticated CLI session. The backup job keeps the last seven verified archives. Windows DPAPI binds decryption to this profile. Preserve a separately protected system/profile recovery option. Never commit an archive or a recovery directory.

Run in PowerShell from the project root with Node 24, Microsoft Edge and the locked project dependencies installed.

```powershell
Get-ScheduledTaskInfo -TaskName '7 STUDIO verified daily backup'
Get-ChildItem "$env:LOCALAPPDATA\7-STUDIO\Backups" -Filter '*.dpapi.verified' | Sort-Object Name -Descending | Select-Object Name,LastWriteTimeUtc,Length
npm.cmd install --prefix .cache/recovery-tools --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3
node scripts/recovery.cjs
```

The drill selects the latest timestamped verified file and fails closed on corruption. Compare its printed SHA-256 with a trusted inventory if available. DPAPI authentication, gzip decoding, parsed archive version, structural checks, full JSONB round trip and byte comparisons are independent of the filename. If a file fails, retain it for investigation. On a separate recovery workstation under the same restored profile, use a copy of the last known good archive alone in the backup folder. Record the additional recovery gap. Do not remove the scheduled task's copies.

The script runs database/repository.sql on local in-memory PostgreSQL, uses the exact SQL from scripts/check-integrity.cjs and verifies the isolated picture table. It clears authentication state only in the local copy before introducing temporary test identities. The loopback server is gated by a per-run random value. Browser requests outside the drill origin are blocked. The second process creates a separate encrypted synthetic backup with media and discount history. No production credentials are required. Run just the second test with `node scripts/recovery.cjs --synthetic`. Both databases disappear at exit.

## Portable drill on a replacement PC

Keep an independently accessible, reviewed copy of this revision, including the scripts and package lock. The release hash in each manifest identifies HEAD at export. It does not capture uncommitted files. Maintain independent recovery access to the Vercel team and the passphrase vault. Losing both Vercel access and the Windows disk will defeat this plan.

The separate signed-in Windows task runs at 19:25 local. It publishes the newest verified local copy only if under two hours old. Check both Windows task results daily and verify the source time, including after sleep or a CLI login expiry. The offsite task must have access to Node, Git and the Vercel CLI. Use a trusted checkout. The scripts execute under your signed-in account. BACKUP_DAYS sets the requested object lifetime in days, from 1 through 30, default 7. Drill objects use one day. Do not count an incomplete object without an authenticated matching marker. Verify locally using the original profile with `powershell.exe -NoProfile -File scripts/vault.ps1 -Action inventory -Kind snapshot`. No manual pruning is required. Reassess free capacity as the repository and media grow.

On a different trusted Windows PC use Node 24, Edge and a trusted Vercel CLI on PATH. Authenticate interactively to the authorized team. Use a clean checkout without application credentials or production links. The vault and drill projects each have a separate private store connected only to Development. Do not link the checkout to the live application. Keep the independent secret in the vault. The masked prompt creates a temporary profile-bound copy for the drill. Never supply it on a command line or in chat.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd install --prefix .cache/recovery-tools --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3
vercel.cmd login
powershell.exe -NoProfile -File scripts/recovery-key.ps1 -Recover
$work=(New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))).FullName
powershell.exe -NoProfile -File scripts/vault.ps1 -Action fetch -Kind snapshot -Work $work
if ($LASTEXITCODE) { throw 'Fetch failed' }
powershell.exe -NoProfile -File scripts/vault.ps1 -Action restore -Kind snapshot -Work $work
if ($LASTEXITCODE) { throw 'Drill failed' }
```

Use a new directory for each fetch. Repeat both commands with archive for the older copy or synthetic for the fixture while retained. Fetch accepts ciphertext only. Restore authenticates, checks schema and inventory, restores in-memory PostgreSQL and uses an isolated private prefix for referenced images. It checks counts and integrity before adding synthetic actors. A nonzero exit, stale timestamp, unexpected missing object or mismatch blocks cutover. Preserve failed copies. Compare the digest with an independent record and inspect earlier verified versions if necessary. Retry in a new isolated namespace. Browser-only drill identities and all test bookings must never enter the recovered service.

## Real incident procedure

1. Freeze new writes under incident approval. Record the cutoff and preserve the current database, object inventory and deployment reference. Choose the freshest verified source, including Neon history if available. Run the drill first.
2. Provision a new empty PostgreSQL database and separate private Blob store under explicit approval. Keep the app disconnected from production. Use a dedicated secret interface for the recovery project's DATABASE_URL and BLOB_READ_WRITE_TOKEN. Set STUDIO_STORAGE to cloud. Keep external messaging and authentication provider credentials unset during validation.
3. Use an isolated trusted importer. For a portable source, use the snapshot returned by scripts/portable.cjs retrieve with the verified marker, read-only source adapter and independently recovered passphrase in memory. For DPAPI only, use the original Windows identity. The following is the import sequence for an empty approved recovery target only. Run database/repository.sql as its dedicated owner, then use a parameterized update inside a transaction. Refuse an existing populated target. Never use the production environment command for a recovery import.

```js
// Inputs are the verified file path, an isolated pg Client and private recovery storage.
const {data,images} = require('./scripts/backup.cjs').unpack(file)
const {media} = require('./database/store.cjs')
require('./scripts/portable.cjs').quarantine(data)
for (const [id,encoded] of Object.entries(images)) {
  const bytes = Buffer.from(encoded,'base64')
  await media('put',id,bytes)
  if (!(await media('get',id)).equals(bytes)) throw Error('Image mismatch')
}
await client.query('BEGIN')
try {
  const result = await client.query(
    "UPDATE studio.repository SET payload=$1 WHERE id=1 AND payload=$2::jsonb",
    [data,{users:[],shops:[],branches:[],services:[],barbers:[],bookings:[],sessions:[]}])
  if (result.rowCount !== 1) throw Error('Expected fresh repository')
  const check = await require('./scripts/check-integrity.cjs')(client)
  if (!Object.values(check.rows[0]).every(Boolean)) throw Error('Integrity failure')
  await client.query('COMMIT')
} catch (e) {
  await client.query('ROLLBACK')
  throw e
}
```

4. Run `node scripts/check-integrity.cjs` against the isolated target and start the private staging app with `node server.cjs`. Test both roles with dedicated identities. Verify private pictures through the application, calendar availability, original and discounted prices, code ownership and redemption history. Reconcile counts against the drill before adding test data. Do not publish the test accounts.
5. Reconcile changes since the read snapshot using trusted source records, audit events and any surviving history. Compare by stable IDs, including cancellations, transfers, deletions, password changes, loyalty adjustments and consumed codes. Resolve slot conflicts and uncertain payments manually. Keep disputed slots and redemptions unavailable until reviewed. Re-run integrity checks and invalidate sessions and reset tokens again before switching traffic.
6. Only after explicit cutover approval, save the old deployment and environment mapping, switch application storage and database together, and verify read paths before reopening writes. On failure freeze writes, preserve a snapshot of the attempted recovery, reconcile intervening writes and restore the prior known-good deployment and paired stores. Never overwrite either copy during rollback.

The import example is for incident planning. The automated drill performs no hosted import or cutover. Private image bytes cover referenced user, shop and barber objects under pictures/<id>.webp. External photos and unreferenced objects are outside the archive. The current backup stops at 80 MiB of referenced media and retains earlier verified copies. A same-PC backup does not guarantee recovery after PC or Windows profile loss.
