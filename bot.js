const { Client, GatewayIntentBits, Partials, Events, EmbedBuilder, PermissionFlagsBits, ChannelType, ButtonBuilder, ButtonStyle, ActionRowBuilder, OverwriteType } = require("discord.js");
const http = require("http");

const PREFIX = "!";
const warnings = new Map();
const openTickets = new Map();

// Keep-alive web server for UptimeRobot
http.createServer((req, res) => {
  res.writeHead(200);
  res.end("Bot is running!");
}).listen(3000, () => {
  console.log("Keep-alive server running on port 3000");
});

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildBans,
    GatewayIntentBits.GuildModeration,
  ],
  partials: [Partials.Channel, Partials.Message],
});

function errorEmbed(msg) {
  return new EmbedBuilder().setColor(0xe74c3c).setDescription(`❌ ${msg}`);
}
function successEmbed(msg) {
  return new EmbedBuilder().setColor(0x2ecc71).setDescription(`✅ ${msg}`);
}
function infoEmbed(title) {
  return new EmbedBuilder().setColor(0x3498db).setTitle(title);
}

async function resolveMember(message, arg) {
  if (!message.guild) return null;
  const id = arg.replace(/[<@!>]/g, "");
  try { return await message.guild.members.fetch(id); } catch { return null; }
}

function resolveRole(message, input) {
  if (!message.guild) return undefined;
  const id = input.replace(/[<@&>]/g, "");
  return message.guild.roles.cache.get(id) ?? message.guild.roles.cache.find(r => r.name.toLowerCase() === input.toLowerCase());
}

function parseDuration(str) {
  const match = str.match(/^(\d+)(s|m|h|d)$/i);
  if (!match) return null;
  const value = parseInt(match[1], 10);
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return value * (multipliers[match[2].toLowerCase()] ?? 0);
}

client.once(Events.ClientReady, (c) => {
  console.log(`Discord bot ready: ${c.user.tag}`);
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.content.startsWith(PREFIX)) return;
  const parts = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const command = parts[0]?.toLowerCase();
  const args = parts.slice(1);

  try {
    if (command === "ban") {
      if (!message.member?.permissions.has(PermissionFlagsBits.BanMembers)) return message.reply({ embeds: [errorEmbed("You don't have permission to ban members.")] });
      if (!args[0]) return message.reply({ embeds: [errorEmbed("Usage: `!ban <user> [reason]`")] });
      const member = await resolveMember(message, args[0]);
      if (!member) return message.reply({ embeds: [errorEmbed("User not found.")] });
      if (!member.bannable) return message.reply({ embeds: [errorEmbed("I cannot ban this user.")] });
      const reason = args.slice(1).join(" ") || "No reason provided";
      await member.ban({ reason });
      await message.reply({ embeds: [successEmbed(`**${member.user.tag}** has been banned.\n**Reason:** ${reason}`)] });

    } else if (command === "unban") {
      if (!message.member?.permissions.has(PermissionFlagsBits.BanMembers)) return message.reply({ embeds: [errorEmbed("You don't have permission to unban members.")] });
      const userId = args[0]?.replace(/[<@!>]/g, "");
      if (!userId) return message.reply({ embeds: [errorEmbed("Usage: `!unban <userId>`")] });
      try {
        const ban = await message.guild.bans.fetch(userId);
        await message.guild.bans.remove(userId);
        await message.reply({ embeds: [successEmbed(`**${ban.user.tag}** has been unbanned.`)] });
      } catch { await message.reply({ embeds: [errorEmbed("No ban found for that user ID.")] }); }

    } else if (command === "kick") {
      if (!message.member?.permissions.has(PermissionFlagsBits.KickMembers)) return message.reply({ embeds: [errorEmbed("You don't have permission to kick members.")] });
      if (!args[0]) return message.reply({ embeds: [errorEmbed("Usage: `!kick <user> [reason]`")] });
      const member = await resolveMember(message, args[0]);
      if (!member) return message.reply({ embeds: [errorEmbed("User not found.")] });
      if (!member.kickable) return message.reply({ embeds: [errorEmbed("I cannot kick this user.")] });
      const reason = args.slice(1).join(" ") || "No reason provided";
      await member.kick(reason);
      await message.reply({ embeds: [successEmbed(`**${member.user.tag}** has been kicked.\n**Reason:** ${reason}`)] });

    } else if (command === "timeout") {
      if (!message.member?.permissions.has(PermissionFlagsBits.ModerateMembers)) return message.reply({ embeds: [errorEmbed("You don't have permission to timeout members.")] });
      if (args.length < 2) return message.reply({ embeds: [errorEmbed("Usage: `!timeout <user> <duration> [reason]`\nExamples: `10m`, `1h`, `2d`")] });
      const member = await resolveMember(message, args[0]);
      if (!member) return message.reply({ embeds: [errorEmbed("User not found.")] });
      if (!member.moderatable) return message.reply({ embeds: [errorEmbed("I cannot timeout this user.")] });
      const ms = parseDuration(args[1]);
      if (!ms) return message.reply({ embeds: [errorEmbed("Invalid duration. Use `10m`, `1h`, `2d` etc.")] });
      const reason = args.slice(2).join(" ") || "No reason provided";
      await member.timeout(ms, reason);
      await message.reply({ embeds: [successEmbed(`**${member.user.tag}** timed out for **${args[1]}**.\n**Reason:** ${reason}`)] });

    } else if (command === "remove-timeout") {
      if (!message.member?.permissions.has(PermissionFlagsBits.ModerateMembers)) return message.reply({ embeds: [errorEmbed("You don't have permission to manage timeouts.")] });
      if (!args[0]) return message.reply({ embeds: [errorEmbed("Usage: `!remove-timeout <user>`")] });
      const member = await resolveMember(message, args[0]);
      if (!member) return message.reply({ embeds: [errorEmbed("User not found.")] });
      await member.timeout(null);
      await message.reply({ embeds: [successEmbed(`Timeout removed from **${member.user.tag}**.`)] });

    } else if (command === "role") {
      if (!message.member?.permissions.has(PermissionFlagsBits.ManageRoles)) return message.reply({ embeds: [errorEmbed("You don't have permission to manage roles.")] });
      if (args.length < 2) return message.reply({ embeds: [errorEmbed("Usage: `!role <user> <role>`")] });
      const member = await resolveMember(message, args[0]);
      if (!member) return message.reply({ embeds: [errorEmbed("User not found.")] });
      const roleName = args.slice(1).join(" ");
      const role = resolveRole(message, roleName);
      if (!role) return message.reply({ embeds: [errorEmbed(`Role \`${roleName}\` not found.`)] });
      await member.roles.add(role);
      await message.reply({ embeds: [successEmbed(`Role **${role.name}** added to **${member.user.tag}**.`)] });

    } else if (command === "remove-role") {
      if (!message.member?.permissions.has(PermissionFlagsBits.ManageRoles)) return message.reply({ embeds: [errorEmbed("You don't have permission to manage roles.")] });
      if (args.length < 2) return message.reply({ embeds: [errorEmbed("Usage: `!remove-role <user> <role>`")] });
      const member = await resolveMember(message, args[0]);
      if (!member) return message.reply({ embeds: [errorEmbed("User not found.")] });
      const roleName = args.slice(1).join(" ");
      const role = resolveRole(message, roleName);
      if (!role) return message.reply({ embeds: [errorEmbed(`Role \`${roleName}\` not found.`)] });
      await member.roles.remove(role);
      await message.reply({ embeds: [successEmbed(`Role **${role.name}** removed from **${member.user.tag}**.`)] });

    } else if (command === "warn") {
      if (!message.member?.permissions.has(PermissionFlagsBits.ModerateMembers)) return message.reply({ embeds: [errorEmbed("You don't have permission to warn members.")] });
      if (!args[0]) return message.reply({ embeds: [errorEmbed("Usage: `!warn <user> [reason]`")] });
      const member = await resolveMember(message, args[0]);
      if (!member) return message.reply({ embeds: [errorEmbed("User not found.")] });
      const reason = args.slice(1).join(" ") || "No reason provided";
      const k = `${message.guild.id}:${member.id}`;
      const list = warnings.get(k) ?? [];
      list.push({ reason, moderatorId: message.author.id, timestamp: new Date() });
      warnings.set(k, list);
      await message.reply({ embeds: [successEmbed(`**${member.user.tag}** has been warned.\n**Reason:** ${reason}\n**Total warnings:** ${list.length}`)] });
      try {
        await member.send({ embeds: [new EmbedBuilder().setColor(0xf39c12).setTitle(`⚠️ Warning in ${message.guild.name}`).setDescription(`You have been warned.\n**Reason:** ${reason}\n**Total warnings:** ${list.length}`).setTimestamp()] });
      } catch {}

    } else if (command === "warn-info") {
      if (!message.member?.permissions.has(PermissionFlagsBits.ModerateMembers)) return message.reply({ embeds: [errorEmbed("You don't have permission to view warnings.")] });
      if (!args[0]) return message.reply({ embeds: [errorEmbed("Usage: `!warn-info <user>`")] });
      const member = await resolveMember(message, args[0]);
      if (!member) return message.reply({ embeds: [errorEmbed("User not found.")] });
      const warns = warnings.get(`${message.guild.id}:${member.id}`) ?? [];
      if (warns.length === 0) return message.reply({ embeds: [infoEmbed(`Warnings for ${member.user.tag}`).setDescription("No warnings on record.")] });
      const embed = infoEmbed(`Warnings for ${member.user.tag} (${warns.length} total)`);
      warns.forEach((w, i) => embed.addFields({ name: `Warning #${i + 1} — ${w.timestamp.toDateString()}`, value: `**Reason:** ${w.reason}\n**By:** <@${w.moderatorId}>` }));
      await message.reply({ embeds: [embed] });

    } else if (command === "ticket") {
      const sub = args[0]?.toLowerCase();
      if (!sub || sub === "create" || sub === "open" || sub === "new") {
        const userId = message.author.id;
        const existing = openTickets.get(`${message.guild.id}:${userId}`);
        if (existing && message.guild.channels.cache.get(existing)) {
          return message.reply({ embeds: [errorEmbed(`You already have an open ticket: <#${existing}>`)] });
        }
        openTickets.delete(`${message.guild.id}:${userId}`);
        const username = message.author.username.toLowerCase().replace(/[^a-z0-9]/g, "");
        let category = message.guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && c.name.toLowerCase() === "tickets");
        if (!category) {
          category = await message.guild.channels.create({ name: "Tickets", type: ChannelType.GuildCategory, permissionOverwrites: [{ id: message.guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel], type: OverwriteType.Role }] });
        }
        const ticketChannel = await message.guild.channels.create({
          name: `ticket-${username}`, type: ChannelType.GuildText, parent: category.id,
          permissionOverwrites: [
            { id: message.guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel], type: OverwriteType.Role },
            { id: userId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory], type: OverwriteType.Member },
          ],
        });
        openTickets.set(`${message.guild.id}:${userId}`, ticketChannel.id);
        const closeBtn = new ButtonBuilder().setCustomId(`close_ticket:${userId}`).setLabel("Close Ticket").setStyle(ButtonStyle.Danger).setEmoji("🔒");
        await ticketChannel.send({
          embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle("🎫 Support Ticket").setDescription(`Hello ${message.author}, welcome to your ticket!\n\nDescribe your issue and a staff member will assist you.\n\nClick **Close Ticket** when resolved.`).setTimestamp().setFooter({ text: `Opened by ${message.author.tag}` })],
          components: [new ActionRowBuilder().addComponents(closeBtn)],
        });
        await message.reply({ embeds: [successEmbed(`Ticket created: <#${ticketChannel.id}>`)] });
      } else if (sub === "close") {
        if (!message.channel.name?.startsWith("ticket-")) return message.reply({ embeds: [errorEmbed("This can only be used inside a ticket channel.")] });
        const hasPerms = message.member?.permissions.has(PermissionFlagsBits.ManageChannels) || message.member?.permissions.has(PermissionFlagsBits.Administrator);
        const entry = [...openTickets.entries()].find(([, id]) => id === message.channel.id);
        const isOwner = entry?.[0].endsWith(`:${message.author.id}`);
        if (!hasPerms && !isOwner) return message.reply({ embeds: [errorEmbed("Only staff or the ticket owner can close this.")] });
        await message.channel.send({ embeds: [new EmbedBuilder().setColor(0xe74c3c).setDescription("🔒 Closing in 5 seconds...").setTimestamp()] });
        if (entry) openTickets.delete(entry[0]);
        setTimeout(() => message.channel.delete("Ticket closed").catch(() => {}), 5000);
      }

    } else if (command === "help") {
      await message.reply({
        embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle("📋 Bot Commands").setDescription("All commands use the `!` prefix.")
          .addFields(
            { name: "🎫 Tickets", value: "`!ticket` — Open a ticket\n`!ticket close` — Close ticket" },
            { name: "🔨 Moderation", value: "`!ban <user> [reason]`\n`!unban <userId>`\n`!kick <user> [reason]`\n`!timeout <user> <duration> [reason]`\n`!remove-timeout <user>`" },
            { name: "🎭 Roles", value: "`!role <user> <role>`\n`!remove-role <user> <role>`" },
            { name: "⚠️ Warnings", value: "`!warn <user> [reason]`\n`!warn-info <user>`" },
            { name: "ℹ️ General", value: "`!help`" },
          ).setTimestamp()]
      });
    }
  } catch (err) {
    console.error("Command error:", err);
    try { await message.reply("An error occurred processing that command."); } catch {}
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton() || !interaction.customId.startsWith("close_ticket:")) return;
  const ownerId = interaction.customId.split(":")[1];
  const member = await interaction.guild?.members.fetch(interaction.user.id).catch(() => null);
  if (!member) return;
  const hasPerms = member.permissions.has(PermissionFlagsBits.ManageChannels) || member.permissions.has(PermissionFlagsBits.Administrator);
  const isOwner = interaction.user.id === ownerId;
  if (!hasPerms && !isOwner) return interaction.reply({ embeds: [errorEmbed("Only staff or the ticket owner can close this.")], ephemeral: true });
  await interaction.reply({ embeds: [new EmbedBuilder().setColor(0xe74c3c).setDescription("🔒 Closing in 5 seconds...").setTimestamp()] });
  const k = `${interaction.guild.id}:${ownerId}`;
  openTickets.delete(k);
  setTimeout(() => interaction.channel?.delete("Ticket closed").catch(() => {}), 5000);
});

client.login(process.env.DISCORD_TOKEN).catch(err => {
  console.error("Failed to login:", err);
  process.exit(1);
});
