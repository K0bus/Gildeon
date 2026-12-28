<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'

const tab = ref('roster')
const info = ref({ guild: null, status: {} })
const members = ref([])
const stats = ref({ professions: [] })
const professions = ref([])
const detail = ref(null)
const recFilter = ref('')
const recMode = ref('all') // all | known | missing
const openRec = ref(new Set())
const filter = ref('')
const profFilter = ref('')
const sortKey = ref('name')
const sortAsc = ref(true)
const q = ref('')
const mode = ref('profession')
const results = ref([])
const playersList = ref([])
const sheetSlug = ref(null)
const rf = ref(''), classF = ref(''), rankF = ref(''), profF2 = ref(''), rsort = ref('level')
const showRecipes = ref({})

const CLASS_COLORS = [[/guerri/i, '#C79C6E'], [/paladin/i, '#F58CBA'], [/chasse/i, '#ABD473'], [/voleu/i, '#FFF569'], [/pr[êe]tre/i, '#FFFFFF'], [/cham/i, '#2f8cff'], [/mage/i, '#69CCF0'], [/d[ée]moniste/i, '#9482C9'], [/druide/i, '#FF7D0A']]
const classColor = (c) => CLASS_COLORS.find(([re]) => re.test(c || ''))?.[1] || '#d8c9a8'
const rankName = (r) => (r === 0 ? 'Maître de guilde' : `Rang ${r}`)
const SLOTS_L = [['HEAD', 'Tête'], ['NECK', 'Cou'], ['SHOULDER', 'Épaules'], ['BACK', 'Dos'], ['CHEST', 'Torse'], ['SHIRT', 'Chemise'], ['TABARD', 'Tabard'], ['WRIST', 'Poignets']]
const SLOTS_R = [['HANDS', 'Mains'], ['WAIST', 'Taille'], ['LEGS', 'Jambes'], ['FEET', 'Pieds'], ['FINGER_1', 'Anneau'], ['FINGER_2', 'Anneau'], ['TRINKET_1', 'Bijou'], ['TRINKET_2', 'Bijou']]
const isTwoHanded = (it) => !!it && (it.invType === 'TWOHWEAPON' || (it.lines || []).some((l) => /^(deux mains|two-hand)/i.test(l.text || '')))
// Rangée du bas : une arme à deux mains occupe une grande case à la place de la main gauche
function bottomSlots(m) {
  const main = gear(m, 'MAIN_HAND')
  const row = isTwoHanded(main) ? [['MAIN_HAND', 'Deux mains']] : [['MAIN_HAND', 'Main droite'], ['OFF_HAND', 'Main gauche']]
  row.push(['RANGED', 'À distance'])
  if (gear(m, 'AMMO')) row.push(['AMMO', 'Munitions'])
  return row
}

const get = (u) => fetch(u).then((r) => r.json())
async function load() {
  info.value = await get('/api/guild')
  members.value = await get('/api/members')
  stats.value = await get('/api/stats')
  professions.value = await get('/api/professions')
  playersList.value = await get('/api/players')
  if (detail.value) openProfession(detail.value.id, true)
}
// --- infobulle recette ---
const tip = ref(null)
const tipStyle = ref({})
const tipCache = new Map()
let hoverId = null
function place(e) {
  const w = 340, pad = 16
  let x = e.clientX + pad
  if (x + w > innerWidth) x = e.clientX - w - pad
  // en bas d'écran : l'infobulle s'ouvre vers le haut
  tipStyle.value = innerHeight - e.clientY < 430 && e.clientY > 200
    ? { left: x + 'px', bottom: Math.max(8, innerHeight - e.clientY + pad) + 'px' }
    : { left: x + 'px', top: e.clientY + pad + 'px' }
}
async function enter(r, e) {
  hoverId = r.id; place(e)
  if (!tipCache.has(r.id)) {
    tip.value = { loading: true, name: r.name, icon: r.icon }
    const d = await fetch('/api/recipe/' + r.id).then((x) => (x.ok ? x.json() : null)).catch(() => null)
    tipCache.set(r.id, d || { name: r.name, icon: r.icon, lines: [], reagents: [] })
  }
  if (hoverId === r.id) tip.value = tipCache.get(r.id)
}
function showGear(it, e) {
  hoverId = 'g' + it.id; place(e)
  tip.value = { name: it.name, icon: it.icon, color: it.color, lines: it.lines || [], reagents: [] }
}
function leave() { hoverId = null; tip.value = null }
let iconPoll
function pollIcons() {
  clearInterval(iconPoll)
  iconPoll = setInterval(async () => {
    if (!detail.value || !detail.value.iconsPending) return clearInterval(iconPoll)
    detail.value = await get(`/api/professions/${detail.value.id}`)
  }, 4000)
}
let timer
onMounted(() => { load(); timer = setInterval(async () => { info.value = await get('/api/guild') }, 4000) })
onUnmounted(() => { clearInterval(timer); clearInterval(iconPoll) })

async function openProfession(id, keep = false) {
  detail.value = await get(`/api/professions/${id}`)
  if (detail.value.iconsPending) pollIcons()
  if (!keep) { recFilter.value = ''; recMode.value = 'all'; openRec.value = new Set(); window.scrollTo(0, 0) }
}
function toggle(id) { const s = new Set(openRec.value); s.has(id) ? s.delete(id) : s.add(id); openRec.value = s }

const cats = computed(() => {
  if (!detail.value) return []
  const f = recFilter.value.toLowerCase()
  return detail.value.categories
    .map((c) => ({
      name: c.name,
      all: c.recipes.length,
      recipes: c.recipes.filter((r) => (!f || r.name.toLowerCase().includes(f)) && (recMode.value === 'all' || (recMode.value === 'known') === r.have.length > 0)),
    }))
    .filter((c) => c.recipes.length)
})
const missingOf = (r) => detail.value.members.filter((_, i) => !r.have.includes(i))
const knownTotal = computed(() => detail.value ? detail.value.categories.reduce((n, c) => n + c.recipes.filter((r) => r.have.length).length, 0) : 0)
const recTotal = computed(() => detail.value ? detail.value.categories.reduce((n, c) => n + c.recipes.length, 0) : 0)

async function scan() {
  const key = localStorage.scanKey
  const r = await fetch('/api/scan', { method: 'POST', headers: key ? { 'x-scan-key': key } : {} })
  if (r.status === 401) { const k = prompt('Clé de scan ?'); if (k) { localStorage.scanKey = k; return scan() } return }
  const poll = setInterval(async () => { info.value = await get('/api/guild'); if (!info.value.status.running) { clearInterval(poll); load() } }, 1500)
}
async function search() {
  if (!q.value.trim()) return (results.value = [])
  results.value = await get(`/api/search/${mode.value}?q=${encodeURIComponent(q.value)}`)
}

const bySlug = computed(() => Object.fromEntries(members.value.map((m) => [m.slug, m])))
const profIcon = computed(() => Object.fromEntries(professions.value.map((p) => [p.id, p.icon])))
const sheet = computed(() => bySlug.value[sheetSlug.value] || null)
const gear = (m, slot) => m?.equipment?.find((e) => e.slot === slot)
const playerName = (slug) => { const g = playersList.value.find((x) => x.characters.includes(slug)); return g?.name || null }
const playerGroup = (slug) => playersList.value.find((x) => x.characters.includes(slug))
const classes = computed(() => [...new Set(members.value.map((m) => m.class).filter(Boolean))].sort())
const ranks = computed(() => [...new Set(members.value.map((m) => m.rank))].sort((a, b) => a - b))
const roster = computed(() => {
  const f = rf.value.toLowerCase()
  const r = members.value.filter((m) =>
    (!f || m.name.toLowerCase().includes(f) || (playerName(m.slug) || '').toLowerCase().includes(f)) &&
    (!classF.value || m.class === classF.value) &&
    (rankF.value === '' || m.rank === Number(rankF.value)) &&
    (!profF2.value || m.professions.some((p) => p.name === profF2.value)))
  const k = rsort.value
  const val = (m) => (k === 'name' ? m.name : k === 'rank' ? m.rank : k === 'ilvl' ? m.ilvl ?? -1 : m.level ?? 0)
  return [...r].sort((a, b) => (k === 'name' || k === 'rank' ? (val(a) > val(b) ? 1 : -1) : val(b) - val(a)) || a.name.localeCompare(b.name))
})
const grouped = computed(() => playersList.value.filter((g) => g.name))
const solos = computed(() => playersList.value.filter((g) => !g.name).map((g) => bySlug.value[g.characters[0]]).filter(Boolean))
function openSheet(slug) { sheetSlug.value = slug; tip.value = null }
function openProfFromSheet(id) { sheetSlug.value = null; tab.value = 'professions'; openProfession(id) }
async function assign(slug, name) {
  const key = localStorage.scanKey
  const r = await fetch('/api/players', { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-scan-key': key } : {}) }, body: JSON.stringify({ slug, player: name }) })
  if (r.status === 401) { const k = prompt('Clé de scan ?'); if (k) { localStorage.scanKey = k; return assign(slug, name) } return }
  playersList.value = await r.json()
}
const playerInput = ref('')
const onKey = (e) => { if (e.key === 'Escape') sheetSlug.value = null }
onMounted(() => addEventListener('keydown', onKey))
onUnmounted(() => removeEventListener('keydown', onKey))
const allProfs = computed(() => [...new Set(members.value.flatMap((m) => m.professions.map((p) => p.name)))].sort())
const rows = computed(() => {
  const f = filter.value.toLowerCase()
  let r = members.value.filter((m) => (!f || m.name.toLowerCase().includes(f)) && (!profFilter.value || m.professions.some((p) => p.name === profFilter.value)))
  const k = sortKey.value
  return [...r].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (sortAsc.value ? 1 : -1))
})
function sort(k) { sortAsc.value = sortKey.value === k ? !sortAsc.value : true; sortKey.value = k }
const maxCount = computed(() => Math.max(1, ...stats.value.professions.map((p) => p.count)))
const when = computed(() => info.value.scannedAt ? new Date(info.value.scannedAt).toLocaleString('fr-FR') : 'jamais')
const prim = computed(() => professions.value.filter((p) => p.kind === 'primary'))
const sec = computed(() => professions.value.filter((p) => p.kind !== 'primary'))
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)
</script>

<template>
  <div class="wrap">
    <header>
      <div>
        <div class="brand">Gildéon</div>
        <h1>⚒ {{ info.guild?.name || 'Gildéon' }}</h1>
        <div class="mut">{{ members.length }} membres · dernier scan : {{ when }}<span v-if="info.mock"> · MODE DÉMO</span></div>
      </div>
      <div class="row" style="margin:0">
        <span v-if="info.status.running" class="mut">Scan {{ info.status.done }}/{{ info.status.total }}…</span>
        <span v-else-if="info.status.error" class="err">{{ info.status.error }}</span>
        <button class="pri" :disabled="info.status.running" @click="scan">Scanner</button>
      </div>
    </header>
    <nav>
      <button :class="{ on: tab === 'roster' }" @click="tab = 'roster'">Roster</button>
      <button :class="{ on: tab === 'players' }" @click="tab = 'players'">Joueurs</button>
      <button :class="{ on: tab === 'professions' }" @click="tab = 'professions'">Métiers</button>
      <button :class="{ on: tab === 'search' }" @click="tab = 'search'">Recherche</button>
      <button :class="{ on: tab === 'stats' }" @click="tab = 'stats'">Stats</button>
    </nav>

    <!-- MÉTIERS : liste -->
    <div v-if="tab === 'professions' && !detail" class="page">
      <div class="sec">Métiers principaux</div>
      <div class="grid">
        <div v-for="(p, i) in prim" :key="p.id" :style="{ '--i': i }" class="card pcard" @click="openProfession(p.id)">
          <h3 class="ph"><img v-if="p.icon" :src="p.icon" class="ico" />{{ p.name }}</h3>
          <div class="mut">{{ p.members }} membre{{ p.members > 1 ? 's' : '' }} · skill moy. {{ p.avg }}</div>
          <div class="bar"><i :style="{ width: pct(p.known, p.total) + '%' }"></i></div>
          <div class="mut">{{ p.known }} / {{ p.total }} recettes connues</div>
        </div>
      </div>
      <div class="sec">Métiers secondaires</div>
      <div class="grid">
        <div v-for="(p, i) in sec" :key="p.id" :style="{ '--i': i + 2 }" class="card pcard" @click="openProfession(p.id)">
          <h3 class="ph"><img v-if="p.icon" :src="p.icon" class="ico" />{{ p.name }}</h3>
          <div class="mut">{{ p.members }} membre{{ p.members > 1 ? 's' : '' }} · skill moy. {{ p.avg }}</div>
          <div class="bar"><i :style="{ width: pct(p.known, p.total) + '%' }"></i></div>
          <div class="mut">{{ p.known }} / {{ p.total }} recettes connues</div>
        </div>
      </div>
    </div>

    <!-- MÉTIERS : détail -->
    <div v-if="tab === 'professions' && detail" class="detail">
      <button class="back" @click="detail = null">← Tous les métiers</button>
      <div class="card">
        <h2 class="ph"><img v-if="detail.icon" :src="detail.icon" class="ico big" />{{ detail.name }}</h2>
        <div class="mut" style="margin-bottom:8px">{{ knownTotal }} / {{ recTotal }} recettes connues par la guilde · {{ detail.members.length }} membre(s)</div>
        <div>
          <span v-for="m in detail.members" :key="m.name" class="tag" :class="{ max: m.max && m.skill >= m.max }">{{ m.name }} <span class="sk">{{ m.skill }}/{{ m.max }}</span></span>
        </div>
      </div>
      <div class="row" style="margin-top:14px">
        <input v-model="recFilter" placeholder="Chercher une recette…" />
        <button :class="{ on: recMode === 'all' }" @click="recMode = 'all'">Toutes</button>
        <button :class="{ on: recMode === 'known' }" @click="recMode = 'known'">Connues</button>
        <button :class="{ on: recMode === 'missing' }" @click="recMode = 'missing'">Que personne n'a</button>
      </div>
      <div v-for="(c, ci) in cats" :key="c.name" class="cat card" :style="{ animationDelay: Math.min(ci, 8) * 50 + 'ms' }">
        <h3><span>{{ c.name }}</span><span class="mut">{{ c.recipes.length }}</span></h3>
        <div v-for="r in c.recipes" :key="r.id" class="rec">
          <div @click="toggle(r.id)" @mouseenter="enter(r, $event)" @mousemove="place" @mouseleave="leave">
            <img v-if="r.icon" :src="r.icon" class="ico" loading="lazy" /><span v-else class="ico empty"></span>
            <span class="dot" :class="{ ok: r.have.length }"></span>
            <span class="n">{{ r.name }}</span>
            <span class="c"><span class="pill">{{ r.have.length }}/{{ detail.members.length }}</span></span>
          </div>
          <div v-if="openRec.has(r.id)" class="who">
            <div><b>L'ont</b><span v-for="i in r.have" :key="i" class="tag ok">{{ detail.members[i].name }}</span><span v-if="!r.have.length" class="mut">personne</span></div>
            <div><b>Ne l'ont pas</b><span v-for="m in missingOf(r)" :key="m.name" class="tag no">{{ m.name }}</span><span v-if="!missingOf(r).length" class="mut">tout le monde l'a</span></div>
          </div>
        </div>
      </div>
      <div v-if="!cats.length" class="card mut" style="margin-top:14px">Aucune recette.</div>
    </div>

    <!-- FICHE PERSONNAGE -->
    <div v-if="sheet" class="overlay" @click.self="sheetSlug = null">
      <div class="sheet card" :style="{ '--cc': classColor(sheet.class) }">
        <button class="x" @click="sheetSlug = null">✕</button>
        <div class="sgrid">
          <div class="sl">
            <div class="portrait"><img v-if="sheet.portrait || sheet.avatar" :src="sheet.portrait || sheet.avatar" /><span v-else>{{ sheet.name[0] }}</span></div>
            <h2 :style="{ color: classColor(sheet.class) }">{{ sheet.name }}</h2>
            <div class="mut">Niveau {{ sheet.level }} · {{ sheet.race }} {{ sheet.class }}</div>
            <div style="margin:8px 0"><span class="pill">{{ rankName(sheet.rank) }}</span><span v-if="sheet.ilvl" class="pill ilvl">ilvl moyen {{ sheet.ilvl }}</span><span v-if="sheet.faction" class="pill">{{ sheet.faction }}</span></div>

            <div class="sec">Joueur</div>
            <div v-if="playerGroup(sheet.slug)?.name" class="mut small" style="margin-bottom:6px">
              👤 {{ playerGroup(sheet.slug).name }}<span v-if="playerGroup(sheet.slug).auto"> (suggéré)</span> —
              <template v-for="s in playerGroup(sheet.slug).characters.filter((x) => x !== sheet.slug)" :key="s"><a href="#" @click.prevent="openSheet(s)">{{ bySlug[s]?.name }}</a>{{ ' ' }}</template>
            </div>
            <div class="row" style="margin:0">
              <input v-model="playerInput" list="plist" placeholder="Nom du joueur…" style="max-width:200px" @keyup.enter="assign(sheet.slug, playerInput)" />
              <datalist id="plist"><option v-for="g in grouped" :key="g.name" :value="g.name" /></datalist>
              <button @click="assign(sheet.slug, playerInput)">Assigner</button>
              <button v-if="playerGroup(sheet.slug)?.name" @click="assign(sheet.slug, '')">Retirer</button>
            </div>

            <div class="sec">Métiers</div>
            <div v-for="p in sheet.professions" :key="p.id" class="sprof">
              <div class="ph"><img :src="profIcon[p.id]" class="ico sm" /><a href="#" @click.prevent="openProfFromSheet(p.id)">{{ p.name }}</a><span class="mut small" style="margin-left:auto">{{ p.skill }}/{{ p.max }} · {{ p.recipes.length }} recettes</span></div>
              <div class="bar"><i :style="{ width: pct(p.skill, p.max) + '%' }"></i></div>
              <button v-if="p.recipes.length" class="lnk" @click="showRecipes[p.id + sheet.slug] = !showRecipes[p.id + sheet.slug]">{{ showRecipes[p.id + sheet.slug] ? 'Masquer' : 'Voir' }} les recettes</button>
              <div v-if="showRecipes[p.id + sheet.slug]" class="who"><span v-for="r in p.recipes" :key="r.id" class="tag">{{ r.name }}</span></div>
            </div>
            <div v-if="!sheet.professions.length" class="mut">Aucun métier.</div>
          </div>

          <div class="sr">
            <div class="sec">Équipement</div>
            <div v-if="!sheet.equipment?.length" class="mut">Équipement indisponible (scan à relancer).</div>
            <div v-else class="paper">
              <div v-for="col in [SLOTS_L, SLOTS_R]" :key="col[0][0]" class="pcol">
                <div v-for="[slot, label] in col" :key="slot" class="slot" :class="{ empty: !gear(sheet, slot) }" @mouseenter="gear(sheet, slot) && showGear(gear(sheet, slot), $event)" @mousemove="place" @mouseleave="leave">
                  <template v-if="gear(sheet, slot)">
                    <img :src="gear(sheet, slot).icon" class="ico" :style="{ boxShadow: '0 0 0 2px ' + gear(sheet, slot).color + '99' }" />
                    <div><div class="gn" :style="{ color: gear(sheet, slot).color }">{{ gear(sheet, slot).name }}</div><div class="mut small">{{ label }}<span v-if="gear(sheet, slot).level"> · {{ gear(sheet, slot).level }}</span></div></div>
                  </template>
                  <template v-else><span class="ico empty"></span><div class="mut small">{{ label }}</div></template>
                </div>
              </div>
            </div>
            <div class="paper b3" v-if="sheet.equipment?.length">
              <div v-for="[slot, label] in bottomSlots(sheet)" :key="slot" class="slot" :class="{ empty: !gear(sheet, slot), wide: slot === 'MAIN_HAND' && isTwoHanded(gear(sheet, slot)) }" @mouseenter="gear(sheet, slot) && showGear(gear(sheet, slot), $event)" @mousemove="place" @mouseleave="leave">
                <template v-if="gear(sheet, slot)">
                  <img :src="gear(sheet, slot).icon" class="ico" :style="{ boxShadow: '0 0 0 2px ' + gear(sheet, slot).color + '99' }" />
                  <div><div class="gn" :style="{ color: gear(sheet, slot).color }">{{ gear(sheet, slot).name }}</div><div class="mut small">{{ label }}<span v-if="gear(sheet, slot).level"> · {{ gear(sheet, slot).level }}</span></div></div>
                </template>
                <template v-else><span class="ico empty"></span><div class="mut small">{{ label }}</div></template>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- INFOBULLE -->
    <div v-if="tip" class="tip" :style="tipStyle">
      <div class="tip-h"><img v-if="tip.icon" :src="tip.icon" class="ico big" /><b :style="{ color: tip.color || '#fff' }">{{ tip.name }}</b></div>
      <div v-if="tip.loading" class="mut">Chargement…</div>
      <template v-else>
        <div v-for="(l, i) in tip.lines" :key="i" class="tl" :class="l.cls"><span>{{ l.text }}</span><span v-if="l.right">{{ l.right }}</span></div>
        <div v-if="tip.reagents.length" class="tr">
          <div class="mut">Composants{{ tip.qty > 1 ? ` (donne ${tip.qty})` : '' }}</div>
          <div v-for="g in tip.reagents" :key="g.name" class="rg"><img v-if="g.icon" :src="g.icon" class="ico sm" /><span>{{ g.qty }}× {{ g.name }}</span></div>
        </div>
        <div v-if="!tip.lines.length && !tip.reagents.length" class="mut">Pas de détails.</div>
      </template>
    </div>

    <!-- ROSTER -->
    <div v-if="tab === 'roster'" class="page">
      <div class="card" style="margin-bottom:14px">
        <div class="row" style="margin:0">
          <input v-model="rf" placeholder="Nom de personnage ou de joueur…" />
          <select v-model="classF"><option value="">Toutes classes</option><option v-for="c in classes" :key="c">{{ c }}</option></select>
          <select v-model="rankF"><option value="">Tous rangs</option><option v-for="r in ranks" :key="r" :value="r">{{ rankName(r) }}</option></select>
          <select v-model="profF2"><option value="">Tous métiers</option><option v-for="p in allProfs" :key="p">{{ p }}</option></select>
          <select v-model="rsort"><option value="level">Tri : niveau</option><option v-if="members.some((m) => m.ilvl)" value="ilvl">Tri : objets</option><option value="name">Tri : nom</option><option value="rank">Tri : rang</option></select>
          <span class="mut">{{ roster.length }} / {{ members.length }}</span>
        </div>
      </div>
      <div class="grid chars">
        <div v-for="(m, i) in roster" :key="m.slug" class="card pcard char" :style="{ '--i': Math.min(i, 14), '--cc': classColor(m.class) }" @click="openSheet(m.slug)">
          <div class="av"><img v-if="m.avatar" :src="m.avatar" loading="lazy" /><span v-else>{{ m.name[0] }}</span></div>
          <div class="ci">
            <div class="cn">{{ m.name }}</div>
            <div class="mut small">Niv. {{ m.level }} <span :style="{ color: classColor(m.class) }">{{ m.class }}</span><span v-if="m.race"> · {{ m.race }}</span></div>
            <div class="small"><span class="pill">{{ rankName(m.rank) }}</span><span v-if="m.ilvl" class="pill ilvl">ilvl {{ m.ilvl }}</span></div>
            <div class="pico"><img v-for="p in m.professions.filter((x) => x.kind === 'primary')" :key="p.id" :src="profIcon[p.id]" :title="p.name + ' ' + p.skill" class="ico sm" /></div>
            <div v-if="playerName(m.slug)" class="small mut">👤 {{ playerName(m.slug) }}</div>
          </div>
        </div>
      </div>
      <div v-if="!roster.length" class="card mut">Aucun personnage.</div>
    </div>

    <!-- JOUEURS -->
    <div v-if="tab === 'players'" class="page">
      <p class="mut">Les personnages qui partagent un nom de famille sont regroupés automatiquement (suggestion). Tu peux corriger à la main depuis la fiche d'un personnage.</p>
      <div class="grid players">
        <div v-for="(g, i) in grouped" :key="g.name" class="card pcard" :style="{ '--i': Math.min(i, 14) }">
          <h3>👤 {{ g.name }} <span v-if="g.auto" class="pill">suggéré</span></h3>
          <div class="mut small">{{ g.characters.length }} personnage(s)</div>
          <div class="chips">
            <div v-for="slug in g.characters" :key="slug" class="chip" @click="openSheet(slug)" :style="{ '--cc': classColor(bySlug[slug]?.class) }">
              <div class="av sm"><img v-if="bySlug[slug]?.avatar" :src="bySlug[slug].avatar" /><span v-else>{{ bySlug[slug]?.name[0] }}</span></div>
              <div><div class="cn">{{ bySlug[slug]?.name }}</div><div class="mut small">{{ bySlug[slug]?.level }} · {{ bySlug[slug]?.class }}</div></div>
            </div>
          </div>
          <div class="pico"><template v-for="slug in g.characters" :key="slug"><img v-for="p in bySlug[slug]?.professions.filter((x) => x.kind === 'primary')" :key="slug + p.id" :src="profIcon[p.id]" :title="bySlug[slug].name + ' · ' + p.name" class="ico sm" /></template></div>
        </div>
      </div>
      <div class="sec">Personnages seuls ({{ solos.length }})</div>
      <div class="card"><span v-for="m in solos" :key="m.slug" class="tag clk" :style="{ color: classColor(m.class) }" @click="openSheet(m.slug)">{{ m.name }}</span></div>
    </div>

    <!-- RECHERCHE -->
    <div v-if="tab === 'search'" class="card page">
      <div class="row">
        <button :class="{ on: mode === 'profession' }" @click="mode = 'profession'; search()">Par métier</button>
        <button :class="{ on: mode === 'recipe' }" @click="mode = 'recipe'; search()">Par recette</button>
        <input v-model="q" @input="search" :placeholder="mode === 'profession' ? 'Ex : forge' : 'Ex : potion de mana'" />
      </div>
      <table v-if="results.length">
        <tbody v-if="mode === 'profession'"><tr v-for="r in results" :key="r.name"><td>{{ r.name }}</td><td class="mut">{{ r.class }}</td><td>{{ r.profession }}</td><td>{{ r.skill }}/{{ r.max }}</td></tr></tbody>
        <tbody v-else><tr v-for="(r, i) in results" :key="i"><td>{{ r.recipe }}</td><td>{{ r.member }}</td><td class="mut">{{ r.profession }}</td></tr></tbody>
      </table>
      <div v-else-if="q" class="mut">Aucun résultat.</div>
    </div>

    <!-- STATS -->
    <div v-if="tab === 'stats'" class="card page">
      <p class="mut">{{ stats.withoutProfession }} membre(s) sans métier principal.</p>
      <table>
        <thead><tr><th>Métier</th><th>Membres</th><th></th><th>Skill moyen</th><th>Au max</th></tr></thead>
        <tbody>
          <tr v-for="p in stats.professions" :key="p.name">
            <td>{{ p.name }}</td><td>{{ p.count }}</td>
            <td style="width:35%"><div class="bar"><i :style="{ width: (p.count / maxCount * 100) + '%' }"></i></div></td>
            <td>{{ p.avg }}</td><td>{{ p.maxed }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
