// Publish only the frontend. Express remains the local development server.
const { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } = require('node:fs')

const mode = require('../database/config.cjs').storageMode(process.env, true)
console.log('7 STUDIO deployment mode:', mode)
for (const dir of ['js', 'assets']) {
  mkdirSync('dist/' + dir, { recursive: true })
  for (const name of readdirSync(dir)) {
    if (!/^[\w-]+\.(js|jpg|woff2)$|^[\w-]+-license\.txt$/.test(name)) continue
    copyFileSync(dir + '/' + name, 'dist/' + dir + '/' + name)
  }
}
copyFileSync('style.css', 'dist/style.css')
copyFileSync('privacy.html', 'dist/privacy.html')
const html = readFileSync('index.html', 'utf8').replace(
  '<head>',
  `<head>
    <meta name="studio-server" content="vercel" />
    <base href="/">
    ${mode === 'cloud' ? '<meta name="studio-api" content="cloud">' : ''}`,
)
async function buildCards() {
  const sharp = require('sharp')
  for (const file of readdirSync('assets').filter((name) => /^\d+\.jpg$/.test(name))) {
    for (const width of [480, 900])
      await sharp('assets/' + file)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 84 })
        .toFile('dist/assets/' + file.replace('.jpg', '-' + width + '.webp'))
  }
  writeFileSync('dist/index.html', html)
}
buildCards().catch(() => {
  console.error('Card build failed')
  process.exitCode = 1
})
