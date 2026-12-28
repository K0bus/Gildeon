import fs from 'node:fs'
import path from 'node:path'
import { config } from './config.js'

const file = path.join(config.dataDir, 'history.json')
let events = []
try { events = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {}
const MAX = 500

export const getEvents = (limit = 100) => events.slice(0, limit)

const GOOD = new Set(['RARE', 'EPIC', 'LEGENDARY'])
const SKIP_SLOTS = new Set(['SHIRT', 'TABARD', 'AMMO'])

// Compare deux scans et produit les évènements (premier scan ou donnée absente : rien, pour éviter le bruit)
export function diffScans(prev, next, now = Date.now()) {
  const out = []
  if (!prev?.length) return out
  const before = new Map(prev.map((m) => [m.slug, m]))
  const after = new Map(next.map((m) => [m.slug, m]))
  const ev = (type, m, text, extra = {}) => out.push({ t: now, type, slug: m.slug, who: m.name, cls: m.class, text, ...extra })

  for (const m of next) {
    const p = before.get(m.slug)
    if (!p) { ev('join', m, 'a rejoint la guilde'); continue }
    if (p.level != null && m.level > p.level) ev('level', m, `est passé niveau ${m.level}`, { level: m.level })

    const pe = new Map((p.equipment || []).map((e) => [e.slot, e]))
    if ((p.equipment || []).length >= 5 && (m.equipment || []).length >= 5)
      for (const e of m.equipment) {
        if (SKIP_SLOTS.has(e.slot) || !GOOD.has(e.quality)) continue
        const old = pe.get(e.slot)
        if (old && old.id !== e.id) ev('item', m, `a équipé ${e.name}`, { item: e.name, quality: e.quality, color: e.color, icon: e.icon })
      }

    for (const pr of m.professions || []) {
      const old = (p.professions || []).find((x) => x.id === pr.id)
      if (old && pr.max && pr.skill >= pr.max && old.skill < pr.max) ev('skill', m, `a atteint ${pr.skill} en ${pr.name}`)
    }

    const a = p.progress, b = m.progress
    if (!a || !b) continue
    const oldBoss = new Map((a.bosses || []).map((x) => [x.d + '|' + x.b, x.k]))
    for (const x of b.bosses || []) {
      const k = oldBoss.get(x.d + '|' + x.b) || 0
      if (x.k > k) ev('boss', m, k ? `a de nouveau vaincu ${x.b} (${x.d})` : `a vaincu ${x.b} pour la première fois (${x.d})`, { first: !k })
    }
    const oldAch = new Set((a.ach?.ids || []).map((x) => x[0]))
    if (a.ach && b.ach) for (const [id, name] of b.ach.ids) if (!oldAch.has(id)) ev('ach', m, `a obtenu le succès « ${name} »`)
    const oldRep = new Map((a.reps || []).map((x) => [x.n, x.t]))
    for (const r of b.reps || []) {
      const t = oldRep.get(r.n)
      if (t != null && r.t > t && r.t >= 4) ev('rep', m, `est ${r.tn?.toLowerCase()} auprès de ${r.n}`, { tier: r.t })
    }
  }
  for (const p of prev) if (!after.has(p.slug)) ev('leave', p, 'a quitté la guilde')
  return out
}

export function record(list) {
  if (!list.length) return
  events = [...[...list].reverse(), ...events].slice(0, MAX)
  fs.mkdirSync(config.dataDir, { recursive: true })
  fs.writeFileSync(file, JSON.stringify(events))
}
