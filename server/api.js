import fs from 'node:fs'
import path from 'node:path'
import { config } from './config.js'
import { recipeDetail } from './recipes.js'
import { dungeons, roles, reputations, leaderboards, gearReport, inactives } from './insights.js'
import { getEvents } from './history.js'
import { getState, getStatus, scan, byProfession, byRecipe, stats, professionList, professionDetail, players, setPlayer } from './scan.js'

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon' }
const json = (res, data, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)) }

export async function handler(req, res) {
  const url = new URL(req.url, 'http://x')
  const p = url.pathname
  if (p.startsWith('/api/')) {
    if (p === '/api/guild') { const s = getState(); return json(res, { guild: s.guild, scannedAt: s.scannedAt, mock: config.mock, status: getStatus() }) }
    if (p === '/api/members') return json(res, getState().members)
    if (p === '/api/search/profession') return json(res, byProfession(url.searchParams.get('q') || ''))
    if (p === '/api/search/recipe') return json(res, byRecipe(url.searchParams.get('q') || ''))
    if (p === '/api/players' && req.method === 'GET') return json(res, players())
    if (p === '/api/players' && req.method === 'POST') {
      if (config.scanKey && req.headers['x-scan-key'] !== config.scanKey) return json(res, { error: 'clé invalide' }, 401)
      let body = ''; for await (const c of req) body += c
      try { const { slug, player } = JSON.parse(body); setPlayer(String(slug), String(player || '').trim().slice(0, 40)) } catch { return json(res, { error: 'bad request' }, 400) }
      return json(res, players())
    }
    if (p === '/api/professions') return json(res, professionList())
    const pm = p.match(/^\/api\/professions\/(\d+)$/)
    if (pm) { const d = professionDetail(pm[1]); return d ? json(res, d) : json(res, { error: 'not found' }, 404) }
    const rm = p.match(/^\/api\/recipe\/(\d+)$/)
    if (rm) { const d = await recipeDetail(rm[1]).catch(() => null); return d ? json(res, d) : json(res, { error: 'not found' }, 404) }
    if (p === '/api/dungeons') return json(res, dungeons())
    if (p === '/api/roles') return json(res, roles())
    if (p === '/api/reputations') return json(res, reputations())
    if (p === '/api/leaderboards') return json(res, leaderboards(Number(url.searchParams.get('n')) || 10))
    if (p === '/api/gear') return json(res, gearReport())
    if (p === '/api/inactive') return json(res, inactives(Number(url.searchParams.get('days')) || 14))
    if (p === '/api/activity') return json(res, getEvents(Math.min(Number(url.searchParams.get('n')) || 100, 500)))
    if (p === '/api/stats') return json(res, stats())
    if (p === '/api/status') return json(res, getStatus())
    if (p === '/api/scan' && req.method === 'POST') {
      if (config.scanKey && req.headers['x-scan-key'] !== config.scanKey) return json(res, { error: 'clé invalide' }, 401)
      scan()
      return json(res, { started: true }, 202)
    }
    return json(res, { error: 'not found' }, 404)
  }
  // statique (build Vue), fallback SPA
  let f = path.join(config.webDist, path.normalize(p).replace(/^(\.\.[/\\])+/, ''))
  if (!f.startsWith(config.webDist)) { res.writeHead(403); return res.end() }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(config.webDist, 'index.html')
  if (!fs.existsSync(f)) { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Front non construit : lance `npm run build`.') }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
}
