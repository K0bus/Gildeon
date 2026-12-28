import fs from 'node:fs'
import path from 'node:path'
import { api } from './blizzard.js'
import { config } from './config.js'
import { mockScan } from './mock.js'
import { buildProgress } from './progress.js'
import { diffScans, record } from './history.js'
import { iconOf, warmIcons, warmState, itemIcon, itemLevel, itemLines, QUALITY } from './recipes.js'

const file = path.join(config.dataDir, 'scan.json')
let state = { guild: null, members: [], scannedAt: null }
const namesFile = path.join(config.dataDir, 'names-fr.json')
let names = { profession: {}, recipe: {} }
try { names = JSON.parse(fs.readFileSync(namesFile, 'utf8')) } catch {}

// Traduit métiers/recettes via les données statiques (cache disque, une seule fois par id)
async function localize(members) {
  const todo = []
  for (const m of members) for (const p of m.professions) {
    if (p.id != null && !(p.id in names.profession)) todo.push(['profession', p.id])
    for (const r of p.recipes) if (r.id != null && !(r.id in names.recipe)) todo.push(['recipe', r.id])
  }
  const uniq = [...new Map(todo.map((t) => [t.join(':'), t])).values()]
  await pool(uniq, 8, async ([kind, id]) => {
    try { names[kind][id] = (await api(`/data/wow/${kind}/${id}`, { ns: 'static' }))?.name || null }
    catch { /* réessayé au prochain scan */ }
  })
  fs.mkdirSync(config.dataDir, { recursive: true })
  fs.writeFileSync(namesFile, JSON.stringify(names))
  for (const m of members) for (const p of m.professions) {
    p.name = names.profession[p.id] || p.name
    for (const r of p.recipes) r.name = names.recipe[r.id] || r.name
  }
}

const catFile = path.join(config.dataDir, 'catalog.json')
let catalog = { at: 0, professions: {} }
try { catalog = JSON.parse(fs.readFileSync(catFile, 'utf8')) } catch {}

// Catalogue complet des recettes par métier (données statiques), rafraîchi 1×/semaine
async function buildCatalog() {
  if (Date.now() - catalog.at < 7 * 864e5 && Object.keys(catalog.professions).length) return
  const idx = await api('/data/wow/profession/index', { ns: 'static' })
  const professions = {}
  for (const pr of idx?.professions || []) {
    if (!pr.name) continue
    const p = await api(`/data/wow/profession/${pr.id}`, { ns: 'static' })
    const cats = new Map()
    for (const t of p?.skill_tiers || []) {
      const st = await api(`/data/wow/profession/${pr.id}/skill-tier/${t.id}`, { ns: 'static' })
      for (const c of st?.categories || []) {
        const list = cats.get(c.name) || []
        for (const r of c.recipes || []) list.push({ id: r.id, name: r.name })
        cats.set(c.name, list)
      }
    }
    professions[pr.id] = { id: pr.id, name: pr.name, categories: [...cats].map(([name, recipes]) => ({ name, recipes })) }
  }
  if (Object.keys(professions).length) {
    catalog = { at: Date.now(), professions }
    fs.mkdirSync(config.dataDir, { recursive: true })
    fs.writeFileSync(catFile, JSON.stringify(catalog))
  }
}

const status = { running: false, done: 0, total: 0, error: null }

try { state = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {}

export const getState = () => state
export const getStatus = () => ({ ...status, scannedAt: state.scannedAt, icons: warmState })

export function warmAll() {
  const ps = Object.values(catalog.professions)
  warmIcons(ps.flatMap((p) => p.categories.flatMap((c) => c.recipes.map((r) => r.id))), ps.map((p) => p.id))
}

// « Durabilité 87 / 100 » -> 87 (%)
const duraPct = (txt) => { const m = String(txt || '').match(/(\d+)\s*\/\s*(\d+)/); return m && +m[2] ? Math.round((+m[1] / +m[2]) * 100) : null }

const listeners = []
export const onScanEvents = (fn) => listeners.push(fn)

const avgIlvl = (eq) => {
  // les données statiques de Forever sont incomplètes : on ne calcule la moyenne que si presque tout est connu
  const all = eq.filter((e) => !['SHIRT', 'TABARD'].includes(e.slot))
  const l = all.filter((e) => e.level).map((e) => e.level)
  return l.length && l.length >= all.length * 0.8 ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null
}

// Normalise la réponse /professions (tolérant : les champs Forever ne sont pas documentés)
function parseProfessions(p) {
  if (!p) return []
  const out = []
  for (const [kind, list] of [['primary', p.primaries], ['secondary', p.secondaries]]) {
    for (const entry of list || []) {
      const tiers = entry.tiers || []
      let skill = 0, max = 0
      const recipes = []
      for (const t of tiers) {
        // le palier "principal" = skill le plus haut
        if ((t.skill_points || 0) >= skill) { skill = t.skill_points || 0; max = t.max_skill_points || 0 }
        for (const r of t.known_recipes || []) recipes.push({ id: r.id, name: r.name })
      }
      if (!tiers.length && entry.skill_points != null) { skill = entry.skill_points; max = entry.max_skill_points || 0 }
      out.push({ name: entry.profession?.name, id: entry.profession?.id, kind, skill, max, recipes })
    }
  }
  return out
}

async function pool(items, size, fn) {
  let i = 0
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) { const n = i++; await fn(items[n], n) }
  }))
}

export async function scan() {
  if (status.running) return false
  Object.assign(status, { running: true, done: 0, total: 0, error: null })
  try {
    let next
    if (config.mock) { next = await mockScan(status); catalog = next.catalog; delete next.catalog }
    else {
      if (!config.clientId || !config.clientSecret || !config.guildSlug)
        throw new Error('BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET / GUILD_SLUG manquants dans .env')
      const g = await api(`/data/wow/guild/${encodeURIComponent(config.guildSlug)}`)
      const roster = await api(`/data/wow/guild/${encodeURIComponent(config.guildSlug)}/roster`)
      if (!g || !roster) throw new Error(`Guilde "${config.guildSlug}" introuvable (slug / région ?)`)
      const rows = roster.members || []
      status.total = rows.length
      const members = new Array(rows.length)
      await pool(rows, 8, async (m, idx) => {
        const c = m.character || {}
        const slug = c.slug || `${c.name}-${c.surname}`.toLowerCase().replace(/\s+/g, '-')
        let professions = [], cls = c.playable_class?.name, prof = null
        const safe = (pr) => pr.catch((err) => { console.warn('KO', slug, err.message); return null })
        const base = `/profile/wow/character/${encodeURIComponent(slug)}`
        const [pr, pf, eq, md, ach, sts, rep, spc] = await Promise.all([
          safe(api(`/profile/wow/character/${encodeURIComponent(slug)}`)),
          safe(api(`/profile/wow/character/${encodeURIComponent(slug)}/professions`)),
          safe(api(`/profile/wow/character/${encodeURIComponent(slug)}/equipment`)),
          safe(api(`/profile/wow/character/${encodeURIComponent(slug)}/character-media`)),
          safe(api(`${base}/achievements`)),
          safe(api(`${base}/achievements/statistics`)),
          safe(api(`${base}/reputations`)),
          safe(api(`${base}/specializations`)),
        ])
        prof = pr; cls = pr?.character_class?.name || cls
        professions = parseProfessions(pf)
        const asset = (k) => md?.assets?.find((a) => a.key === k)?.value || null
        const equipment = await Promise.all((eq?.equipped_items || []).map(async (it) => {
          const id = it.item?.id
          const [icon, level] = id ? await Promise.all([itemIcon(id).catch(() => null), itemLevel(id)]) : [null, null]
          return {
            slot: it.slot?.type, slotName: it.slot?.name, invType: it.inventory_type?.type, id, name: it.name,
            quality: it.quality?.type, color: QUALITY[it.quality?.type] || '#fff',
            level, icon, lines: itemLines(it, level),
            enchanted: !!it.enchantments?.length,
            dura: duraPct(it.durability?.display_string),
          }
        }))
        members[idx] = {
          slug,
          name: [c.name, c.surname].filter(Boolean).join(' '),
          level: prof?.level ?? c.level,
          class: cls,
          race: prof?.race?.name,
          faction: prof?.faction?.name,
          gender: prof?.gender?.name,
          rank: m.rank,
          portrait: asset('main-raw') || asset('main-sd-raw'),
          avatar: asset('avatar') || asset('avatar-sd'),
          ilvl: avgIlvl(equipment),
          equipment,
          professions,
          progress: buildProgress({ profile: pr, ach, stats: sts, reps: rep, spec: spc }),
        }
        status.done++
      })
      try { await buildCatalog() } catch (e) { console.warn('catalogue KO', e.message) }
      await localize(members)
      next = { guild: { name: g.name, slug: config.guildSlug, faction: g.faction?.name, count: rows.length }, members }
    }
    warmAll()
    const events = config.mock ? [] : diffScans(state.members, next.members)
    state = { ...next, scannedAt: new Date().toISOString() }
    fs.mkdirSync(config.dataDir, { recursive: true })
    fs.writeFileSync(file, JSON.stringify(state))
    if (events.length) {
      record(events)
      for (const fn of listeners) try { fn(events) } catch (e) { console.warn('notif:', e.message) }
    }
    return true
  } catch (e) {
    status.error = e.message
    console.error('scan:', e.message)
    return false
  } finally {
    status.running = false
  }
}

// ---- requêtes (partagées API + bot) ----
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function byProfession(q) {
  const n = norm(q)
  return state.members
    .map((m) => ({ m, p: m.professions.find((p) => norm(p.name).includes(n)) }))
    .filter((x) => x.p)
    .sort((a, b) => b.p.skill - a.p.skill)
    .map(({ m, p }) => ({ name: m.name, class: m.class, level: m.level, profession: p.name, skill: p.skill, max: p.max }))
}

export function byRecipe(q) {
  const n = norm(q)
  const res = []
  for (const m of state.members)
    for (const p of m.professions)
      for (const r of p.recipes)
        if (norm(r.name).includes(n)) res.push({ member: m.name, profession: p.name, recipe: r.name })
  return res
}

export function stats() {
  const per = {}
  for (const m of state.members)
    for (const p of m.professions) {
      const s = (per[p.name] ||= { name: p.name, kind: p.kind, count: 0, maxed: 0, avg: 0 })
      s.count++; s.avg += p.skill
      if (p.max && p.skill >= p.max) s.maxed++
    }
  const professions = Object.values(per).map((s) => ({ ...s, avg: Math.round(s.avg / s.count) })).sort((a, b) => b.count - a.count)
  return {
    members: state.members.length,
    withoutProfession: state.members.filter((m) => !m.professions.some((p) => p.kind === 'primary')).length,
    professions,
  }
}

export function professionList() {
  const seen = new Map()
  for (const m of state.members) for (const p of m.professions) {
    const e = seen.get(p.id) || { id: p.id, name: p.name, kind: p.kind, members: 0, avg: 0, known: new Set() }
    e.members++; e.avg += p.skill; for (const r of p.recipes) e.known.add(r.id)
    seen.set(p.id, e)
  }
  const ids = new Set([...Object.keys(catalog.professions).map(Number), ...seen.keys()])
  return [...ids].map((id) => {
    const c = catalog.professions[id], e = seen.get(id)
    const all = c ? c.categories.flatMap((x) => x.recipes.map((r) => r.id)) : []
    const total = all.length || e?.known.size || 0
    const known = e ? (all.length ? all.filter((r) => e.known.has(r)).length : e.known.size) : 0
    return { id, icon: iconOf('p', id), name: c?.name || e?.name, kind: e?.kind || 'primary', members: e?.members || 0, avg: e ? Math.round(e.avg / e.members) : 0, total, known }
  }).filter((p) => p.name).sort((a, b) => (a.kind === b.kind ? b.members - a.members : a.kind === 'primary' ? -1 : 1))
}

export function professionDetail(id) {
  id = Number(id)
  const c = catalog.professions[id]
  const holders = state.members.map((m) => ({ m, p: m.professions.find((p) => p.id === id) })).filter((x) => x.p)
    .sort((a, b) => b.p.skill - a.p.skill)
  if (!c && !holders.length) return null
  const members = holders.map(({ m, p }) => ({ name: m.name, class: m.class, level: m.level, skill: p.skill, max: p.max, known: p.recipes.length }))
  const who = new Map() // recipe id -> [index membre]
  const names = new Map()
  holders.forEach(({ p }, i) => p.recipes.forEach((r) => { (who.get(r.id) || who.set(r.id, []).get(r.id)).push(i); names.set(r.id, r.name) }))
  const categories = (c?.categories || []).map((cat) => ({
    name: cat.name,
    recipes: cat.recipes.map((r) => ({ id: r.id, name: r.name, icon: iconOf('r', r.id), have: who.get(r.id) || [] })),
  }))
  const inCat = new Set(categories.flatMap((x) => x.recipes.map((r) => r.id)))
  const extra = [...who.keys()].filter((rid) => !inCat.has(rid)).map((rid) => ({ id: rid, name: names.get(rid), icon: iconOf('r', rid), have: who.get(rid) }))
  if (extra.length) categories.push({ name: 'Autres', recipes: extra })
  return { id, icon: iconOf('p', id), name: c?.name || holders[0]?.p.name, members, categories, iconsPending: warmState.running ? warmState.total - warmState.done : 0 }
}

// ---- joueurs (regroupement de personnages) ----
const playersFile = path.join(config.dataDir, 'players.json')
let manual = {}
try { manual = JSON.parse(fs.readFileSync(playersFile, 'utf8')) } catch {}
const surname = (m) => m.name.split(' ').slice(1).join(' ')

export function setPlayer(slug, player) {
  if (player) manual[slug] = player; else delete manual[slug]
  fs.mkdirSync(config.dataDir, { recursive: true })
  fs.writeFileSync(playersFile, JSON.stringify(manual, null, 1))
}

// Priorité : assignation manuelle > même nom de famille (suggestion) > perso isolé
export function players() {
  const bySurname = {}
  for (const m of state.members) (bySurname[surname(m)] ||= []).push(m)
  const groups = new Map()
  for (const m of state.members) {
    let name = manual[m.slug], auto = false
    if (!name && surname(m) && bySurname[surname(m)].length > 1) { name = `Famille ${surname(m)}`; auto = true }
    const key = name || `solo:${m.slug}`
    const g = groups.get(key) || { name: name || null, auto, characters: [] }
    g.characters.push(m.slug)
    groups.set(key, g)
  }
  return [...groups.values()]
}
export const playerOf = (slug) => players().find((g) => g.characters.includes(slug))
