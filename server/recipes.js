import fs from 'node:fs'
import path from 'node:path'
import { api } from './blizzard.js'
import { config } from './config.js'

const iconFile = path.join(config.dataDir, 'icons.json')
const detailFile = path.join(config.dataDir, 'recipe-details.json')
const load = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return {} } }
const icons = load(iconFile)     // { "r:1380": url, "p:171": url }
const details = load(detailFile) // { 1380: {...tooltip} }
const save = (f, o) => { fs.mkdirSync(config.dataDir, { recursive: true }); fs.writeFileSync(f, JSON.stringify(o)) }

export const iconOf = (kind, id) => icons[`${kind}:${id}`] || null
export const warmState = { running: false, done: 0, total: 0 }

const S = { ns: 'static' }
const mediaIcon = (m) => m?.assets?.find((a) => a.key === 'icon')?.value || ''

// Précharge les icônes (recettes + métiers) en tâche de fond, avec cache disque
export async function warmIcons(recipeIds, professionIds) {
  if (warmState.running || config.mock) return
  const todo = [
    ...professionIds.map((id) => ['p', id, `/data/wow/media/profession/${id}`]),
    ...recipeIds.map((id) => ['r', id, `/data/wow/media/recipe/${id}`]),
  ].filter(([k, id]) => !(`${k}:${id}` in icons))
  if (!todo.length) { Object.assign(warmState, { running: true, done: 0, total: 0 }); try { await upgradeGeneric(recipeIds); save(iconFile, icons) } finally { warmState.running = false } return }
  Object.assign(warmState, { running: true, done: 0, total: todo.length })
  let i = 0
  const worker = async () => {
    while (i < todo.length) {
      const [k, id, url] = todo[i++]
      try { icons[`${k}:${id}`] = mediaIcon(await api(url, S)) } catch { /* retenté plus tard */ }
      if (++warmState.done % 250 === 0) save(iconFile, icons)
    }
  }
  try {
    await Promise.all(Array.from({ length: 8 }, worker))
    await upgradeGeneric(recipeIds)
  } finally {
    save(iconFile, icons)
    warmState.running = false
  }
}

// L'icône de recette est souvent une icône générique partagée : on la remplace par celle de l'objet fabriqué
async function upgradeGeneric(recipeIds) {
  const count = {}
  for (const id of recipeIds) { const v = icons[`r:${id}`]; if (v) count[v] = (count[v] || 0) + 1 }
  const todo = recipeIds.filter((id) => count[icons[`r:${id}`]] >= 30 && !icons[`u:${id}`])
  warmState.total += todo.length
  let i = 0
  const worker = async () => {
    while (i < todo.length) {
      const id = todo[i++]
      try {
        const r = await api(`/data/wow/recipe/${id}`, S)
        const item = r?.crafted_item?.id
        if (item) { const ic = await itemIcon(item); if (ic) icons[`r:${id}`] = ic }
        icons[`u:${id}`] = 1
      } catch { /* retenté plus tard */ }
      if (++warmState.done % 250 === 0) save(iconFile, icons)
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
}

export const QUALITY = { POOR: '#9d9d9d', COMMON: '#ffffff', UNCOMMON: '#1eff00', RARE: '#0070dd', EPIC: '#a335ee', LEGENDARY: '#ff8000', ARTIFACT: '#e6cc80' }
const money = (v) => {
  const d = v?.display_strings
  if (!d) return null
  return [d.gold !== '0' && d.gold && `${d.gold} or`, d.silver !== '0' && d.silver && `${d.silver} arg`, d.copper !== '0' && d.copper && `${d.copper} cuiv`].filter(Boolean).join(' ')
}

export async function itemIcon(id) {
  const k = `i:${id}`
  if (!(k in icons)) { try { icons[k] = mediaIcon(await api(`/data/wow/media/item/${id}`, S)) } catch { return null } }
  return icons[k] || null
}

// Niveau d'objet (absent des objets équipés) : lu dans les données statiques, mis en cache
export async function itemLevel(id) {
  const k = `l:${id}`
  if (!(k in icons)) { try { icons[k] = (await api(`/data/wow/item/${id}`, S))?.level || 0 } catch { return null } }
  return icons[k] || null
}

// Lignes d'infobulle d'un objet. `pv` = preview_item (objet statique) ou objet équipé (même forme)
export function itemLines(pv, level) {
  const L = []
  const push = (text, cls = '', right = '') => text && L.push({ text, cls, right })
  if (!pv) return L
  push(pv.binding?.name)
  const equip = pv.inventory_type?.type && pv.inventory_type.type !== 'NON_EQUIP'
  if (equip) push(pv.inventory_type.name, '', pv.item_subclass?.name)
  else if (pv.item_subclass?.name) push(pv.item_class?.name, 'mut', pv.item_subclass.name)
  push(pv.armor?.display?.display_string || (pv.armor?.value ? `${pv.armor.value} d'armure` : ''))
  push(pv.weapon?.damage?.display_string, '', pv.weapon?.attack_speed?.display_string)
  push(pv.weapon?.dps?.display_string)
  for (const st of pv.stats || []) push(st.display?.display_string || `${st.value > 0 ? '+' : ''}${st.value} ${st.type?.name}`, st.is_negated ? 'neg' : 'stat')
  for (const e of pv.enchantments || []) push(e.display_string, 'stat')
  push(pv.durability?.display_string)
  push(pv.requirements?.level?.display_string)
  for (const sp of pv.spells || []) push(sp.description, 'spell')
  push(pv.description, 'desc')
  const lv = typeof level === 'object' ? level?.value : level
  push(lv ? `Niveau d'objet ${lv}` : '', 'mut')
  push(money(pv.sell_price) && `Prix de vente : ${money(pv.sell_price)}`, 'mut')
  return L
}

// Infobulle d'une recette : objet fabriqué (stats, sorts…) + composants
export async function recipeDetail(id) {
  if (details[id]) return details[id]
  const r = await api(`/data/wow/recipe/${id}`, S)
  if (!r) return null
  const out = { id: Number(id), name: r.name, icon: iconOf('r', id), lines: [], reagents: [], qty: r.crafted_quantity?.value || r.crafted_quantity?.minimum_value || null }
  if (r.crafted_item?.id) {
    const it = await api(`/data/wow/item/${r.crafted_item.id}`, S).catch(() => null)
    const pv = it?.preview_item
    if (it) {
      out.icon = (await itemIcon(it.id)) || out.icon
      out.color = QUALITY[it.quality?.type] || '#fff'
      out.name = it.name
      out.lines = itemLines(pv, it.level)
    }
  }
  out.reagents = await Promise.all((r.reagents || []).map(async (x) => ({ name: x.reagent?.name, qty: x.quantity, icon: x.reagent?.id ? await itemIcon(x.reagent.id) : null })))
  details[id] = out
  save(detailFile, details)
  save(iconFile, icons)
  return out
}
