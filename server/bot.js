import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, EmbedBuilder } from 'discord.js'
import { config } from './config.js'
import { getState, getStatus, scan, byProfession, byRecipe, stats } from './scan.js'

const opt = (name, desc) => (o) => o.setName(name).setDescription(desc).setRequired(true)
const commands = [
  new SlashCommandBuilder().setName('metier').setDescription('Qui a ce métier ?').addStringOption(opt('nom', 'Ex : forge')),
  new SlashCommandBuilder().setName('recette').setDescription('Qui connaît cette recette ?').addStringOption(opt('nom', 'Nom (partiel) de la recette')),
  new SlashCommandBuilder().setName('membre').setDescription('Métiers d\'un membre').addStringOption(opt('nom', 'Nom du personnage')),
  new SlashCommandBuilder().setName('stats').setDescription('Statistiques des métiers de la guilde'),
  new SlashCommandBuilder().setName('scan').setDescription('Relancer le scan de la guilde'),
].map((c) => c.toJSON())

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
    if (i.commandName === 'metier') {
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
  await client.login(token)
}
