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
    return { slug: name.toLowerCase().replace(' ', '-'), name, level: 20 + ((i * 7) % 41), class: CLASSES[i % CLASSES.length], rank: i % 4, professions }
  })
  return { guild: { name: 'Guilde de démonstration', slug: 'demo', faction: 'Alliance', count: members.length }, members, catalog }
}
