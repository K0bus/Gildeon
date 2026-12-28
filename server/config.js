import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// mini loader .env (pas de dépendance)
const envFile = path.join(ROOT, '.env')
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2]
  }
}

const e = process.env
export const config = {
  clientId: e.BLIZZARD_CLIENT_ID,
  clientSecret: e.BLIZZARD_CLIENT_SECRET,
  region: (e.REGION || 'eu').toLowerCase(),
  guildSlug: (e.GUILD_SLUG || '').toLowerCase(),
  port: Number(e.PORT || 3000),
  scanIntervalMin: Number(e.SCAN_INTERVAL_MIN ?? 60),
  mock: e.MOCK === '1',
  scanKey: e.SCAN_KEY || '',
  discord: { token: e.DISCORD_TOKEN, clientId: e.DISCORD_CLIENT_ID, guildId: e.DISCORD_GUILD_ID, channelId: e.DISCORD_CHANNEL_ID },
  dataDir: path.join(ROOT, 'data'),
  webDist: path.join(ROOT, 'web', 'dist'),
}
