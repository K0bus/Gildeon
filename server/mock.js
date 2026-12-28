// Données simulées pour tester sans clé Blizzard (MOCK=1)
const NAMES = ['Aldrin Voss','Brenna Ashford','Cael Dunmore','Dara Winterfell','Elric Stonehand','Fenna Brightwater','Gorm Ironvein','Hilda Moonsong','Ivar Blackthorn','Jessa Goldleaf','Kael Embershard','Lyra Dawnbreaker']
const CLASSES = ['Guerrier','Mage','Prêtre','Voleur','Chasseur','Paladin','Druide','Démoniste']
const PRIM = ['Forge','Couture','Ingénierie','Alchimie','Enchantement','Travail du cuir','Joaillerie','Herboristerie','Minage','Dépeçage']
const SEC = ['Cuisine','Secourisme','Pêche']
const RECIPES = {
  Forge: ['Épée de lumière','Plastron en mithril','Barre de thorium'],
  Alchimie: ['Potion de mana supérieure','Élixir de force','Flacon de titans'],
  Ingénierie: ['Lunettes d\'ingénieur','Bombe en fer','Gnome-o-matic'],
  Couture: ['Sac en étoffe runique','Robe de mage','Tunique en soie lunaire'],
  Enchantement: ['Arme impie','Bracelets : force','Cape : agilité'],
  Cuisine: ['Ragoût de loup','Dorade grillée'],
}
const DUNG = { 'Mortemines': ['Rhahk\'Zor','Edwin VanCleef'], 'Profondeurs de Rochenoire': ['Seigneur Incendius','Dagran Thaurissan'], 'Scholomance': ['Rattlegore','Sombre maître Gandling'] }
const REPS = ['Hurlevent','Forgefer','Darnassus','Cabestan','Cercle cénarien']
const rnd = (n) => Math.floor(Math.random() * n)
const pick = (a, n) => [...a].sort(() => Math.random() - 0.5).slice(0, n)
export async function mockScan(status) {
  status.total = NAMES.length
  const pid = (n) => 100 + PRIM.concat(SEC).indexOf(n)
  const catalog = { at: Date.now(), professions: Object.fromEntries(PRIM.concat(SEC).map((n) => [pid(n), { id: pid(n), name: n, categories: [{ name: 'Recettes', recipes: (RECIPES[n] || ['Recette A','Recette B']).map((r, k) => ({ id: pid(n) * 100 + k, name: r })) }] }])) }
  const members = NAMES.map((name, i) => {
    const professions = [
      ...pick(PRIM, 1 + (i % 2)).map((n) => ['primary', n]),
      ...pick(SEC, 2).map((n) => ['secondary', n]),
    ].map(([kind, n]) => ({
      id: pid(n), name: n, kind, skill: Math.floor(Math.random() * 300) + 1, max: 300,
      recipes: (RECIPES[n] || ['Recette A','Recette B']).map((r, k) => ({ id: pid(n) * 100 + k, name: r })).filter(() => Math.random() > 0.4),
    }))
    status.done++
    const SPECS = ['Armes','Protection','Sacré','Arcanes','Assassinat','Bêtes','Restauration','Destruction']
    const spec = SPECS[i % SPECS.length]
    const role = spec === 'Protection' ? 'tank' : /Sacr|Restau/.test(spec) ? 'heal' : 'dps'
    const progress = {
      lastLogin: Date.now() - rnd(30) * 864e5, at: Date.now(),
      ach: { n: rnd(60), p: 0, ids: [], recent: [] },
      stats: { 'nombre total de morts': rnd(200), 'poissons peches': rnd(900), 'quetes achevees': rnd(1000), 'bandages utilises': rnd(300), "nombre d'entrees dans des donjons a 5": rnd(60), 'nombre de mdr': rnd(20) },
      bosses: Object.entries(DUNG).flatMap(([d, bs]) => bs.filter(() => Math.random() > 0.35).map((b) => ({ b, d, k: 1 + rnd(4) }))),
      reps: REPS.map((n) => { const t = 3 + rnd(5); return { n, t, tn: ['Neutre','Amical','Honoré','Révéré','Exalté'][t - 3], v: rnd(3000), m: 3000 } }),
      spec: { name: spec, role, points: [{ name: spec, pts: 20 + rnd(20) }] },
    }
    return { slug: name.toLowerCase().replace(' ', '-'), name, level: 20 + ((i * 7) % 41), class: CLASSES[i % CLASSES.length], rank: i % 4, professions, progress }
  })
  return { guild: { name: 'Guilde de démonstration', slug: 'demo', faction: 'Alliance', count: members.length }, members, catalog }
}
