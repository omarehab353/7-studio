// Publish only the frontend. Express remains the local development server.
const { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } = require('node:fs')

for (const dir of ['js', 'assets']) {
  mkdirSync('dist/' + dir, { recursive: true })
  for (const name of readdirSync(dir)) {
    if (!/^[\w-]+\.(js|jpg|woff2)$|^[\w-]+-license\.txt$/.test(name)) continue
    copyFileSync(dir + '/' + name, 'dist/' + dir + '/' + name)
  }
}
copyFileSync('style.css', 'dist/style.css')
const html = readFileSync('index.html', 'utf8').replace(
  '<head>',
  `<head>
    <meta name="studio-server" content="vercel" />
    <base href="/">
    ${process.env.DATABASE_URL ? '<meta name="studio-api" content="enabled">' : ''}`,
)
writeFileSync('dist/index.html', html)
