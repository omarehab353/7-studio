// Vercel serves public/ directly. Keep the same URLs as the local Express app.
const { copyFileSync, mkdirSync, readdirSync } = require('node:fs')

for (const dir of ['js', 'assets']) {
  mkdirSync('public/' + dir, { recursive: true })
  for (const name of readdirSync(dir)) {
    if (!/^[\w-]+\.(js|jpg|woff2)$|^[\w-]+-license\.txt$/.test(name)) continue
    copyFileSync(dir + '/' + name, 'public/' + dir + '/' + name)
  }
}
