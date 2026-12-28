import { getState } from './scan.js'
import { nkey } from './progress.js'

const members = () => getState().members || []
const slim = (m) => ({ slug: m.slug, name: m.name, class: m.class, level: m.level })
const st = (m, key) => m.progress?.stats?.[key] ?? null

// ---------- donjons ----------
export function dungeons() {
  const ms = members().filter((m) => m.progress)
  const map = new Map()
  ms.forEach((m, i) => {
    for (const x of m.progress.bosses || []) {
      const d = map.get(x.d) || map.set(x.d, new Map()).get(x.d)
      const b = d.get(x.b) || d.set(x.b, { name: x.b, have: [], kills: 0 }).get(x.b)
      if (x.k > 0) { b.have.push(i); b.kills += x.k }
    }
  })
  const list = [...map].map(([name, bs]) => {
    const bosses = [...bs.values()].sort((a, b) => b.have.length - a.have.length)
    const pct = ms.length ? Math.round((bosses.reduce((n, b) => n + b.have.length, 0) / (bosses.length * ms.length)) * 100) : 0
    const doers = new Set(bosses.flatMap((b) => b.have))
    return { name, bosses, pct, members: doers.size }
  }).sort((a, b) => b.members - a.members || a.name.localeCompare(b.name))
  return {
    note: 'Seuls les boss vaincus au moins une fois par un membre de la guilde apparaissent.',
    members: ms.map((m) => ({ ...slim(m), e5: st(m, "nombre d'entrees dans des donjons a 5"), e10: st(m, "nombre d'entrees dans des raids a 10"), bosses: (m.progress.bosses || []).filter((x) => x.k > 0).length })),
    dungeons: list,
  }
}

// ---------- composition ----------
export function roles() {
  const out = { counts: { tank: 0, heal: 0, dps: 0, unknown: 0 }, byClass: {}, members: [] }
  for (const m of members()) {
    const sp = m.progress?.spec
    const role = sp?.role || null
    out.counts[role || 'unknown']++
    const c = (out.byClass[m.class || 'Inconnue'] ||= { tank: 0, heal: 0, dps: 0, unknown: 0 })
    c[role || 'unknown']++
    out.members.push({ ...slim(m), spec: sp?.name || null, role, points: (sp?.points || []).map((p) => `${p.name} ${p.pts}`).join(' / ') })
  }
  out.members.sort((a, b) => (a.role || 'z').localeCompare(b.role || 'z') || a.name.localeCompare(b.name))
  return out
}

// ---------- réputations ----------
export function reputations() {
  const f = new Map()
  for (const m of members())
    for (const r of m.progress?.reps || []) {
      const e = f.get(r.n) || f.set(r.n, { name: r.n, members: [] }).get(r.n)
      e.members.push({ ...slim(m), tier: r.t, tierName: r.tn, value: r.v, max: r.m })
    }
  return [...f.values()].map((e) => ({ ...e, members: e.members.sort((a, b) => b.tier - a.tier || b.value - a.value), exalted: e.members.filter((x) => x.tier >= 7).length }))
    .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name))
}

// ---------- classements ----------
const S = (id, emoji, label, key, unit = '') => ({ id, emoji, label, unit, get: (m) => st(m, key) })
const BOARDS = [
  S('morts', '💀', 'Le plus de morts', 'nombre total de morts'),
  S('chutes', '🪂', 'Chutes mortelles', "morts des suites d'une chute"),
  S('noyades', '🌊', 'Noyades', 'morts par noyade'),
  S('mortsdonjon', '🏰', 'Morts en donjon', 'morts dans des donjons a 5'),
  S('victimes', '⚔️', 'Plus de victimes', 'nombre total de victimes'),
  S('quetes', '📜', 'Quêtes achevées', 'quetes achevees'),
  S('quetesjour', '⚡', 'Quêtes par jour', 'nombre moyen de quetes achevees par jour'),
  S('abandons', '🏳️', 'Quêtes abandonnées', 'quetes abandonnees'),
  S('poissons', '🎣', 'Poissons pêchés', 'poissons peches'),
  S('bandages', '🩹', 'Bandages utilisés', 'bandages utilises'),
  S('boissons', '🥤', 'Boissons consommées', 'boissons consommees'),
  S('denrees', '🍖', 'Denrées consommées', 'denrees consommees'),
  S('potions', '🧪', 'Potions de soins', 'potions de soins consommees'),
  S('donjons', '🚪', 'Entrées en donjon', "nombre d'entrees dans des donjons a 5"),
  S('trajets', '🦅', 'Trajets aériens', 'trajets aeriens empruntes'),
  S('foyer', '🏠', 'Pierre de foyer', "nombre d'utilisations de la pierre de foyer"),
  S('mdr', '😂', 'Nombre de MDR', 'nombre de mdr'),
  { id: 'succes', emoji: '🏆', label: 'Succès obtenus', unit: '', get: (m) => m.progress?.ach?.n ?? null },
  { id: 'boss', emoji: '🐉', label: 'Boss de donjon vaincus', unit: '', get: (m) => (m.progress ? (m.progress.bosses || []).filter((x) => x.k > 0).length : null) },
  { id: 'exalte', emoji: '🤝', label: 'Réputations exaltées', unit: '', get: (m) => (m.progress ? (m.progress.reps || []).filter((r) => r.t >= 7).length : null) },
]
export const boardList = () => BOARDS.map(({ id, emoji, label }) => ({ id, emoji, label }))
export function board(id, n = 10) {
  const b = BOARDS.find((x) => x.id === id)
  if (!b) return null
  const top = members().map((m) => ({ ...slim(m), value: b.get(m) })).filter((x) => x.value != null && x.value > 0)
    .sort((a, c) => c.value - a.value).slice(0, n).map((x) => ({ ...x, value: Math.round(x.value * 10) / 10 }))
  return { id: b.id, emoji: b.emoji, label: b.label, top }
}
export const leaderboards = (n = 10) => BOARDS.map((b) => board(b.id, n)).filter((b) => b.top.length)

// ---------- équipement ----------
const EXPECTED = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET', 'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2', 'MAIN_HAND']
const ENCHANTABLE = ['CHEST', 'WRIST', 'HANDS', 'BACK', 'FEET', 'MAIN_HAND']
export function gearReport() {
  return members().filter((m) => m.equipment?.length).map((m) => {
    const eq = m.equipment, have = new Set(eq.map((e) => e.slot))
    const q = (k) => eq.filter((e) => e.quality === k).length
    const dura = eq.map((e) => (e.dura == null ? null : e.dura)).filter((x) => x != null)
    return {
      ...slim(m),
      rare: q('RARE'), epic: q('EPIC') + q('LEGENDARY'),
      empty: EXPECTED.filter((s) => !have.has(s)),
      unenchanted: (m.level ?? 0) >= 40 ? eq.filter((e) => ENCHANTABLE.includes(e.slot) && e.enchanted === false).map((e) => e.slot) : [],
      lowDura: eq.filter((e) => e.dura != null && e.dura < 25).length,
      minDura: dura.length ? Math.min(...dura) : null,
    }
  }).sort((a, b) => b.epic - a.epic || b.rare - a.rare || a.name.localeCompare(b.name))
}

// ---------- inactivité ----------
export function inactives(days = 14) {
  const lim = Date.now() - days * 864e5
  return members().filter((m) => m.progress?.lastLogin).map((m) => ({ ...slim(m), rank: m.rank, lastLogin: m.progress.lastLogin, days: Math.floor((Date.now() - m.progress.lastLogin) / 864e5) }))
    .filter((x) => x.lastLogin < lim).sort((a, b) => a.lastLogin - b.lastLogin)
}
