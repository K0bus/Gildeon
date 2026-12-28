// Extraction de la progression d'un personnage (succès, statistiques, réputations, talents)
// à partir des réponses brutes de l'API Blizzard Forever.

export const nkey = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’`]/g, "'").trim()
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s)

// « Morts de Edwin VanCleef (Mortemines) » : en français, c'est le nombre de fois où le boss est mort (kills)
const BOSS = /^Morts? (?:de la |de l[’']|du |de |d[’']|des )?(.+?) \((.+)\)$/i

function flatten(cat, out, inBoss = false) {
  const boss = inBoss || cat.name === 'Boss'
  for (const s of cat.statistics || []) out.push({ name: s.name, v: s.quantity, boss })
  for (const sub of cat.sub_categories || []) flatten(sub, out, boss)
}

export function parseStats(st) {
  const flat = []
  for (const c of st?.categories || []) flatten(c, flat)
  const stats = {}, bosses = []
  for (const s of flat) {
    const m = s.boss && s.name.match(BOSS)
    if (m) bosses.push({ b: cap(m[1]), d: cap(m[2]), k: s.v })
    else stats[nkey(s.name)] = s.v
  }
  return { stats, bosses }
}

// Rôle déduit de la spécialisation (les talents Forever n'exposent pas le rôle)
const HEAL = /^(sacr[ée]|discipline|restauration)$/i
const TANK = /^protection$/i
export const roleOf = (spec) => (!spec ? null : TANK.test(spec) ? 'tank' : HEAL.test(spec) ? 'heal' : 'dps')

export function parseSpec(sp) {
  const groups = sp?.specialization_groups || []
  const pts = (g) => (g.specializations || []).map((s) => ({ name: s.specialization?.name, pts: (s.talents || []).reduce((n, t) => n + (t.talent_rank || 0), 0) }))
  const total = (g) => pts(g).reduce((n, x) => n + x.pts, 0)
  const g = groups.find((x) => x.is_active) || [...groups].sort((a, b) => total(b) - total(a))[0]
  if (!g) return null
  const points = pts(g).filter((x) => x.name)
  const main = [...points].sort((a, b) => b.pts - a.pts)[0]
  if (!main || !main.pts) return { name: null, role: null, points }
  return { name: main.name, role: roleOf(main.name), points }
}

export function parseReps(rep) {
  return (rep?.reputations || []).map((r) => ({ n: r.faction?.name, t: r.standing?.tier ?? 0, tn: r.standing?.name, v: r.standing?.value ?? 0, m: r.standing?.max ?? 0 })).filter((r) => r.n)
}

export function parseAch(a) {
  if (!a) return null
  return {
    n: a.total_quantity ?? (a.achievements || []).length,
    p: a.total_points || 0,
    ids: (a.achievements || []).map((x) => [x.achievement?.id, x.achievement?.name]).filter((x) => x[0] != null),
    recent: (a.recent_events || []).slice(0, 8).map((e) => ({ n: e.achievement?.name, t: e.timestamp })),
  }
}

export function buildProgress({ profile, ach, stats, reps, spec }) {
  if (!profile && !ach && !stats && !reps && !spec) return null
  const s = parseStats(stats)
  return { lastLogin: profile?.last_login_timestamp || null, ach: parseAch(ach), stats: s.stats, bosses: s.bosses, reps: parseReps(reps), spec: parseSpec(spec), at: Date.now() }
}
