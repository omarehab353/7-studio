module.exports = async () => {
  process.env.STUDIO_LOCAL_ONLY = '1'
  const server = require('../server.cjs').listen(0, '127.0.0.1')
  await require('node:events').once(server, 'listening')
  return { server, url: 'http://127.0.0.1:' + server.address().port }
}
