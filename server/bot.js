import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, EmbedBuilder } from 'discord.js'
import { config } from './config.js'
import { getState, getStatus, scan, byProfession, byRecipe, stats, onScanEvents } from './scan.js'
import { dungeons, roles, board, boardList, inactives } from './insights.js'
import { getEvents } from './history.js'

const opt = (name, desc) => (o) => o.setName(name).setDescription(desc).setRequired(true)
const commands = [
  new SlashCommandBuilder().setName('metier').setDescription('Qui a ce métier ?').addStringOption(opt('nom', 'Ex : forge')),
  new SlashCommandBuilder().setName('recette').setDescription('Qui connaît cette recette ?').addStringOption(opt('nom', 'Nom (partiel) de la recette')),
  new SlashCommandBuilder().setName('membre').setDescription('Métiers d\'un membre').addStringOption(opt('nom', 'Nom du personnage')),
  new SlashCommandBuilder().setName('stats').setDescription('Statistiques des métiers de la guilde'),
  new SlashCommandBuilder().setName('donjon').setDescription('Qui a vaincu ce boss / terminé ce donjon ?').addStringOption(opt('nom', 'Nom (partiel) du donjon ou du boss')),
  new SlashCommandBuilder().setName('classement').setDescription('Classements amusants de la guilde').addStringOption((o) => o.setName('theme').setDescription('Thème').setRequired(true).addChoices(...boardList().slice(0, 25).map((b) => ({ name: `${b.emoji} ${b.label}`, value: b.id })))),
  new SlashCommandBuilder().setName('compo').setDescription('Tanks, soigneurs et DPS de la guilde'),
  new SlashCommandBuilder().setName('activite').setDescription('Derniers évènements de la guilde'),
  new SlashCommandBuilder().setName('inactifs').setDescription('Membres sans connexion récente').addIntegerOption((o) => o.setName('jours').setDescription('Nombre de jours (défaut 14)').setMinValue(1).setMaxValue(365)),
  new SlashCommandBuilder().setName('scan').setDescription('Relancer le scan de la guilde'),
].map((c) => c.toJSON())

const ICON = { level: '⬆️', item: '🎁', boss: '🐉', ach: '🏆', rep: '🤝', skill: '⚒️', join: '👋', leave: '🚪' }
const cut = (lines, max = 3900) => { let s = ''; let n = 0; for (const l of lines) { if ((s + l).length > max) break; s += l + '\n'; n++ } return s + (n < lines.length ? `… +${lines.length - n}` : '') }
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export async function startBot() {
  const { token, clientId, guildId } = config.discord
  const rest = new REST().setToken(token)
  await rest.put(guildId ? Routes.applicationGuildCommands(clientId, guildId) : Routes.applicationCommands(clientId), { body: commands })
  const client = new Client({ intents: [GatewayIntentBits.Guilds] })
  client.on('interactionCreate', async (i) => {
    if (!i.isChatInputCommand()) return
    const emb = new EmbedBuilder().setColor(0xffb100)
    const q = i.options.getString('nom')
    if (i.commandName === 'donjon') {
      const n = norm(q)
      const d = dungeons()
      const hit = d.dungeons.filter((x) => norm(x.name).includes(n) || x.bosses.some((b) => norm(b.name).includes(n)))
      const lines = hit.flatMap((x) => [`**${x.name}** — ${x.pct} % des boss`, ...x.bosses.filter((b) => norm(x.name).includes(n) || norm(b.name).includes(n)).map((b) => `• ${b.name} : ${b.have.length}/${d.members.length} — ${b.have.slice(0, 8).map((k) => d.members[k].name.split(' ')[0]).join(', ')}${b.have.length > 8 ? '…' : ''}`)])
      emb.setTitle(`Donjon : ${q}`).setDescription(lines.length ? cut(lines) : 'Aucun donjon ou boss trouvé (seuls les boss déjà vaincus par un membre sont connus).')
    } else if (i.commandName === 'classement') {
      const b = board(i.options.getString('theme'), 10)
      emb.setTitle(`${b.emoji} ${b.label}`).setDescription(cut(b.top.map((x, k) => `${['🥇', '🥈', '🥉'][k] || `**${k + 1}.**`} ${x.name} — **${x.value}**`)) || 'Pas de données.')
    } else if (i.commandName === 'compo') {
      const r = roles()
      emb.setTitle('Composition de la guilde').setDescription(cut([`🛡️ Tanks : **${r.counts.tank}** · 💚 Soigneurs : **${r.counts.heal}** · ⚔️ DPS : **${r.counts.dps}** · ❔ ${r.counts.unknown}`, '', ...Object.entries(r.byClass).map(([c, v]) => `**${c}** — 🛡️${v.tank} 💚${v.heal} ⚔️${v.dps}`)]))
    } else if (i.commandName === 'activite') {
      const ev = getEvents(15)
      emb.setTitle('Activité récente').setDescription(ev.length ? cut(ev.map((e) => `${ICON[e.type] || '•'} **${e.who}** ${e.text} — <t:${Math.floor(e.t / 1000)}:R>`)) : 'Rien pour le moment.')
    } else if (i.commandName === 'inactifs') {
      const j = i.options.getInteger('jours') || 14
      const r = inactives(j)
      emb.setTitle(`Inactifs depuis ${j} jours (${r.length})`).setDescription(r.length ? cut(r.map((x) => `💤 **${x.name}** (niv. ${x.level}) — ${x.days} j`)) : 'Tout le monde est passé récemment.')
    } else if (i.commandName === 'metier') {
      const r = byProfession(q)
      emb.setTitle(`Métier : ${q} (${r.length})`).setDescription(r.length ? cut(r.map((x) => `**${x.name}** — ${x.profession} ${x.skill}/${x.max}`)) : 'Personne.')
    } else if (i.commandName === 'recette') {
      const r = byRecipe(q)
      emb.setTitle(`Recette : ${q} (${r.length})`).setDescription(r.length ? cut(r.map((x) => `**${x.member}** — ${x.recipe} (${x.profession})`)) : 'Aucun résultat (recettes connues non exposées pour certains membres ?).')
    } else if (i.commandName === 'membre') {
      const m = getState().members.filter((x) => norm(x.name).includes(norm(q))).slice(0, 5)
      emb.setTitle(`Membre : ${q}`).setDescription(m.length ? m.map((x) => `**${x.name}** (${x.class ?? '?'} ${x.level ?? ''})\n` + (x.professions.map((p) => `• ${p.name} ${p.skill}/${p.max}`).join('\n') || '_aucun métier_')).join('\n\n') : 'Introuvable.')
    } else if (i.commandName === 'stats') {
      const s = stats()
      emb.setTitle('Métiers de la guilde').setDescription(cut([`${s.members} membres — ${s.withoutProfession} sans métier principal`, '', ...s.professions.map((p) => `**${p.name}** : ${p.count} (moy. ${p.avg}, max ${p.maxed})`)]))
    } else if (i.commandName === 'scan') {
      if (getStatus().running) return i.reply({ content: 'Scan déjà en cours.', ephemeral: true })
      scan()
      return i.reply('Scan lancé 🔄')
    }
    const t = getState().scannedAt
    if (t) emb.setFooter({ text: `Dernier scan : ${new Date(t).toLocaleString('fr-FR')}` })
    await i.reply({ embeds: [emb] })
  })
  client.once('ready', () => console.log(`Bot Discord connecté : ${client.user.tag}`))
  // notifications automatiques (facultatives) : DISCORD_CHANNEL_ID
  if (config.discord.channelId) {
    onScanEvents(async (events) => {
      const worth = events.filter((e) => (e.type === 'level' && e.level % 10 === 0) || (e.type === 'item' && e.quality !== 'RARE') || (e.type === 'boss' && e.first) || (e.type === 'rep' && e.tier >= 7) || e.type === 'join' || e.type === 'leave')
      if (!worth.length) return
      const ch = await client.channels.fetch(config.discord.channelId).catch(() => null)
      if (!ch?.send) return
      const emb = new EmbedBuilder().setColor(0xffb100).setTitle('Du nouveau dans la guilde').setDescription(cut(worth.slice(0, 15).map((e) => `${ICON[e.type] || '•'} **${e.who}** ${e.text}`)))
      await ch.send({ embeds: [emb] }).catch((e) => console.warn('notif Discord:', e.message))
    })
  }
  await client.login(token)
}
