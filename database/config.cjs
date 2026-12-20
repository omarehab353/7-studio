// The static build always targets Vercel, even when built on a developer machine.
function storageMode(env, deployment = Boolean(env.VERCEL)) {
  if (env.STUDIO_LOCAL_ONLY) return 'demo'
  if (!env.STUDIO_STORAGE) return deployment ? 'demo' : 'sqlite'
  if (env.STUDIO_STORAGE !== 'cloud') throw Error('Unset STUDIO_STORAGE or choose cloud.')
  for (const name of ['DATABASE_URL', 'BLOB_READ_WRITE_TOKEN']) {
    if (!env[name]?.trim()) throw Error('Cloud storage requires ' + name)
  }
  return 'cloud'
}
module.exports = { storageMode }
