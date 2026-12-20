const { put, get, del } = require('@vercel/blob')
const { randomUUID } = require('node:crypto')
async function verify() {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token) throw Error()
  const path = 'verification/' + randomUUID() + '.webp'
  const bytes = await require('sharp')({
    create: { width: 32, height: 32, channels: 3, background: '#E31B36' },
  })
    .webp()
    .toBuffer()
  const item = await put(path, bytes, {
    token,
    access: 'private',
    addRandomSuffix: false,
    contentType: 'image/webp',
  })
  try {
    const result = await get(item.url, { token, access: 'private', useCache: false })
    const read = Buffer.from(await new Response(result.stream).arrayBuffer())
    if (!bytes.equals(read)) throw Error()
    const publicRead = await fetch(item.url)
    if (![401, 403, 404].includes(publicRead.status)) throw Error()
    console.log('Private WebP upload, retrieval and anonymous denial verified.')
  } finally {
    await del(item.url, { token })
  }
}
verify().catch((e) => {
  console.error('Blob check failed', e.name)
  process.exitCode = 1
})
