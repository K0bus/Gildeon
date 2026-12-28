import { config } from './config.js'

let token = null
let tokenExp = 0

async function getToken() {
  if (token && Date.now() < tokenExp - 60_000) return token
  const res = await fetch('https://oauth.battle.net/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  })
  if (!res.ok) throw new Error(`OAuth Blizzard refusé (${res.status}) — vérifie CLIENT_ID/SECRET`)
  const j = await res.json()
  token = j.access_token
  tokenExp = Date.now() + j.expires_in * 1000
  return token
}

// GET sur l'API (namespace profile-forever-{region}). Renvoie null sur 404.
export async function api(pathname, { retries = 3, ns = 'profile' } = {}) {
  const url = `https://${config.region}.api.blizzard.com${pathname}${pathname.includes('?') ? '&' : '?'}namespace=${ns}-forever-${config.region}&locale=fr_FR`
  for (let i = 0; i <= retries; i++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${await getToken()}` } })
    if (res.status === 404) return null
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)))
      continue
    }
    if (res.status === 401) { token = null; continue }
    if (!res.ok) throw new Error(`Blizzard ${res.status} sur ${pathname}`)
    return res.json()
  }
  throw new Error(`Blizzard indisponible sur ${pathname}`)
}
