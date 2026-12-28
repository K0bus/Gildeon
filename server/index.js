import http from 'node:http'
import { config } from './config.js'
import { handler } from './api.js'
import { scan, getState, warmAll } from './scan.js'

http.createServer((req, res) => handler(req, res).catch((e) => { console.error(e); res.writeHead(500); res.end() }))
  .listen(config.port, () => console.log(`Gildéon → http://localhost:${config.port}${config.mock ? ' (MOCK)' : ''}`))

// premier lancement, ou données d'une ancienne version sans progression : scan immédiat
if (!getState().scannedAt || !getState().members.some((m) => m.progress)) scan(); else warmAll()
if (config.scanIntervalMin > 0) setInterval(scan, config.scanIntervalMin * 60_000).unref()

if (config.discord.token && config.discord.clientId) {
  import('./bot.js').then((m) => m.startBot()).catch((e) => console.error('bot:', e.message))
}
