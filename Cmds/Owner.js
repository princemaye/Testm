

const { keith } = require('../commandHandler');
const { S_WHATSAPP_NET, downloadMediaMessage, downloadContentFromMessage } = require('@whiskeysockets/baileys');
const path = require('path');
const Jimp = require('jimp');
const moment = require('moment-timezone');
const fs = require('fs/promises');
const { exec } = require("child_process");
//const {  } = require('@whiskeysockets/baileys');

//const { keith } = require('../commandHandler');
const axios = require('axios');
const util = require('util');

const { sendInteractiveMessage } = require('gifted-btns');
//========================================================================================================================

const DURATIONS = {
  1: { seconds: 86400, label: '1 day' },
  2: { seconds: 604800, label: '7 days' },
  3: { seconds: 2592000, label: '30 days' }
};

const numberOf = (jid) => String(jid || '').split('@')[0].split(':')[0];

function getRepliedKey({ mek, client, from, store }) {
  const ctx = mek?.message?.extendedTextMessage?.contextInfo;
  const stanzaId = ctx?.stanzaId;
  if (!stanzaId || !ctx?.quotedMessage) return null;

  let key = null;
  try { key = store?.loadMessage?.(from, stanzaId)?.key || null; } catch {}

  if (!key) {
    const botNumbers = [client.user?.id, client.user?.lid].filter(Boolean).map(numberOf);
    const fromMe = botNumbers.includes(numberOf(ctx.participant));
    key = { remoteJid: from, fromMe, id: stanzaId };
    if (!fromMe && ctx.participant) key.participant = ctx.participant;
  }
  return key;
}

function pinGuards(conText) {
  const { isGroup, isAdmin, isBotAdmin, isSuperUser } = conText;

  if (isGroup) {
    if (!isAdmin && !isSuperUser) return "❌ Only group admins can do that!";
    if (!isBotAdmin) return "This bot is not an admin";
  }

  return null;
}

keith({
  pattern: "pin",
  aliases: ["pinmsg", "pinmessage"],
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, q, reply, store, prefix } = conText;

  const problem = pinGuards(conText);
  if (problem) return reply(problem);

  const key = getRepliedKey({ mek, client, from, store });
  if (!key) return reply("❌ Reply to a message to pin it!");

  const choice = (q || '').trim().split(/\s+/)[0];
  if (!choice) {
    return reply(
      `⏱️ Specify the duration!\n\n*Options:*\n` +
      `• ${prefix}pin 1 = 1 day\n` +
      `• ${prefix}pin 2 = 7 days\n` +
      `• ${prefix}pin 3 = 30 days`
    );
  }

  const selected = DURATIONS[choice];
  if (!selected) return reply("❌ Invalid option! Use 1, 2, or 3 only.");

  try {
    await client.sendMessage(from, { pin: key, type: 1, time: selected.seconds });
    return reply(`📌 Message pinned for ${selected.label}!`);
  } catch (e) {
    console.error('[Pin] Error:', e);
    return reply(`❌ ${e.message}\n\nFailed to pin the message.`);
  }
});

keith({
  pattern: "unpin",
  aliases: ["unpinmsg", "unpinmessage"],
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, reply, store } = conText;

  const problem = pinGuards(conText);
  if (problem) return reply(problem);

  const key = getRepliedKey({ mek, client, from, store });
  if (!key) return reply("❌ Reply to the pinned message to unpin it!");

  try {
    await client.sendMessage(from, { pin: key, type: 2 });
    return reply("📍 Message unpinned!");
  } catch (e) {
    console.error('[Unpin] Error:', e);
    return reply(`❌ ${e.message}\n\nFailed to unpin the message.`);
  }
});//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================

// Debug helper - shows exactly what identity info Baileys gave us for the sender / quoted
// user, so username-based sudo checks can be verified against real data instead of guesswork.
keith({
  pattern: "whoami",
  aliases: ["myid", "debugid"],
  category: "Owner",
  description: "Debug: show sender/quoted jid + username info",
  filename: __filename
}, async (from, client, conText) => {
  const { reply, isSuperUser, sender, senderUsername, quotedUser, quotedUsername, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  const lines = [
    "*🔎 Identity Debug*",
    "",
    `sender jid: ${sender || '(none)'}`,
    `senderUsername: ${senderUsername || '(none resolved)'}`,
    "",
    `quotedUser jid: ${quotedUser || '(no quoted message)'}`,
    `quotedUsername: ${quotedUsername || '(none resolved)'}`,
    "",
    `key.participantUsername: ${mek?.key?.participantUsername || '(undefined)'}`,
    `key.remoteJidUsername: ${mek?.key?.remoteJidUsername || '(undefined)'}`
  ];

  await reply(lines.join("\n"));
});
//========================================================================================================================

keith({
  pattern: "mygroups",
  aliases: ["groups", "botgroups", "glist"],
  category: "Owner",
  description: "List all groups the bot is in (interactive)",
  filename: __filename
}, async (from, client, { reply, isSuperUser }) => {
  if (!isSuperUser) return reply("❌ Owner Only Command!");

  try {
    const allGroups = await client.groupFetchAllParticipating();
    const groupList = Object.values(allGroups);

    if (!groupList.length) return reply("⚠️ Bot is not in any groups.");

    // Build interactive rows including JID
    const rows = groupList.map(g => ({
      header: "📛",
      title: g.subject || "Unnamed Group",
      description: `👥 Members: ${g.participants?.length || 0}\n🆔 JID: ${g.id}`,
      id: `group_${g.id}`
    }));

    await sendInteractiveMessage(client, from, {
      text: `*📋 My Groups*\n\nBot is in ${groupList.length} groups.\nSelect one to view metadata:`,
      interactiveButtons: [
        {
          name: 'single_select',
          buttonParamsJson: JSON.stringify({
            title: 'Groups',
            sections: [
              {
                title: 'Available Groups',
                rows
              }
            ]
          })
        }
      ]
    });

  } catch (err) {
    console.error("mygroups error:", err);
    reply("❌ Error while accessing bot groups.\n\n" + err.message);
  }
});
//========================================================================================================================


keith({
  pattern: "pp",
  aliases: ["setpp", "setprofile"],
  category: "Owner",
  description: "Set profile picture"
},
async (from, client, conText) => {
  const { reply, quoted, isSuperUser } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  const quotedImg = quoted?.imageMessage || quoted?.message?.imageMessage;
  if (!quotedImg) return reply("📸 Reply to an image to set as profile picture.");

  try {
    const filePath = await client.downloadAndSaveMediaMessage(quotedImg);
    await client.updateProfilePicture(client.user.id, { url: filePath });
    await reply(" Profile picture updated successfully!");
  } catch (err) {
    console.error("pp error:", err);
    reply(`Failed: ${err.message}`);
  }
});
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
keith({
  pattern: "createcall",
  aliases: ["videocall", "createcallink"],
  category: "Owner",
  description: "Create WhatsApp video call link"
}, async (from, client, conText) => {
  const { reply, mek, isSuperUser } = conText;

  if (!isSuperUser) return reply("❌ Owner only!");

  try {
    const token = await client.createCallLink('video');
    if (!token) return reply("❌ Failed to create call link.");

    const link = `https://call.whatsapp.com/video/${token}`;
    await client.sendMessage(from, { text: link, linkPreview: true }, { quoted: mek });

  } catch (err) {
    await reply(`❌ ${err.message}`);
  }
});

//========================================================================================================================
//========================================================================================================================



keith({
  pattern: "disappearing",
  aliases: ["updatedisappearing", "ephemeral"],
  category: "Privacy",
  description: "Update your WhatsApp default disappearing messages duration"
},
async (from, client, conText) => {
  const { q, reply, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  if (!q) {
    return reply("📌 Usage: .disappearing <0|86400|604800|7776000>\n\nValues:\n0 = Remove\n86400 = 24h\n604800 = 7d\n7776000 = 90d");
  }

  const value = parseInt(q.trim(), 10);
  const validValues = [0, 86400, 604800, 7776000];

  if (!validValues.includes(value)) {
    return reply("❌ Invalid value.\nAvailable options: 0, 86400, 604800, 7776000");
  }

  try {
    await client.updateDefaultDisappearingMode(value);

    // Map seconds to human-readable label
    const labels = {
      0: "Removed (No disappearing messages)",
      86400: "24 hours",
      604800: "7 days",
      7776000: "90 days"
    };

    await client.sendMessage(from, {
      text: `✅ Default disappearing messages updated to: *${labels[value]}*`
    }, { quoted: mek });
  } catch (err) {
    console.error("disappearing error:", err);
    reply(`❌ Error updating disappearing messages.\n${err.message}`);
  }
});
//========================================================================================================================
//========================================================================================================================


keith({
  pattern: "groupprivacy",
  aliases: ["updategroupprivacy"],
  category: "Privacy",
  description: "Update your WhatsApp Group Add privacy setting"
},
async (from, client, conText) => {
  const { q, reply, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  if (!q) {
    return reply("📌 Usage: .groupprivacy <all|contacts|contact_blacklist>");
  }

  const value = q.trim().toLowerCase();
  const validValues = ["all", "contacts", "contact_blacklist"];

  if (!validValues.includes(value)) {
    return reply(`❌ Invalid value.\nAvailable options: ${validValues.join(", ")}`);
  }

  try {
    await client.updateGroupsAddPrivacy(value);

    await client.sendMessage(from, {
      text: `✅ Group Add privacy updated to: *${value}*`
    }, { quoted: mek });
  } catch (err) {
    console.error("groupprivacy error:", err);
    reply(`❌ Error updating Group Add privacy.\n${err.message}`);
  }
});

//========================================================================================================================
//========================================================================================================================

keith({
  pattern: "readreceipts",
  aliases: ["updatereadreceipts"],
  category: "Privacy",
  description: "Update your WhatsApp Read Receipts privacy setting"
},
async (from, client, conText) => {
  const { q, reply, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  if (!q) {
    return reply("📌 Usage: .readreceipts <all|none>");
  }

  const value = q.trim().toLowerCase();
  const validValues = ["all", "none"];

  if (!validValues.includes(value)) {
    return reply(`❌ Invalid value.\nAvailable options: ${validValues.join(", ")}`);
  }

  try {
    await client.updateReadReceiptsPrivacy(value);

    await client.sendMessage(from, {
      text: `✅ Read Receipts privacy updated to: *${value}*`
    }, { quoted: mek });
  } catch (err) {
    console.error("readreceipts privacy error:", err);
    reply(`❌ Error updating Read Receipts privacy.\n${err.message}`);
  }
});

//========================================================================================================================
//========================================================================================================================

keith({
  pattern: "statusprivacy",
  aliases: ["updatestatusprivacy"],
  category: "Privacy",
  description: "Update your WhatsApp Status privacy setting"
},
async (from, client, conText) => {
  const { q, reply, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  if (!q) {
    return reply("📌 Usage: .statusprivacy <all|contacts|contact_blacklist|none>");
  }

  const value = q.trim().toLowerCase();
  const validValues = ["all", "contacts", "contact_blacklist", "none"];

  if (!validValues.includes(value)) {
    return reply(`❌ Invalid value.\nAvailable options: ${validValues.join(", ")}`);
  }

  try {
    await client.updateStatusPrivacy(value);

    await client.sendMessage(from, {
      text: `✅ Status privacy updated to: *${value}*`
    }, { quoted: mek });
  } catch (err) {
    console.error("statusprivacy error:", err);
    reply(`❌ Error updating Status privacy.\n${err.message}`);
  }
});

//========================================================================================================================
//========================================================================================================================


keith({
  pattern: "profileprivacy",
  aliases: ["updateprofileprivacy"],
  category: "Privacy",
  description: "Update your WhatsApp Profile Picture privacy setting"
},
async (from, client, conText) => {
  const { q, reply, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  if (!q) {
    return reply("📌 Usage: .profileprivacy <all|contacts|contact_blacklist|none>");
  }

  const value = q.trim().toLowerCase();
  const validValues = ["all", "contacts", "contact_blacklist", "none"];

  if (!validValues.includes(value)) {
    return reply(`❌ Invalid value.\nAvailable options: ${validValues.join(", ")}`);
  }

  try {
    await client.updateProfilePicturePrivacy(value);

    await client.sendMessage(from, {
      text: `✅ Profile Picture privacy updated to: *${value}*`
    }, { quoted: mek });
  } catch (err) {
    console.error("profileprivacy error:", err);
    reply(`❌ Error updating Profile Picture privacy.\n${err.message}`);
  }
});

//========================================================================================================================
//========================================================================================================================

keith({
  pattern: "updateonline",
  aliases: ["online"],
  category: "Privacy",
  description: "Update your WhatsApp Online privacy setting"
},
async (from, client, conText) => {
  const { q, reply, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  if (!q) {
    return reply("📌 Usage: .online <all|match_last_seen>");
  }

  const value = q.trim().toLowerCase();
  const validValues = ["all", "match_last_seen"];

  if (!validValues.includes(value)) {
    return reply(`❌ Invalid value.\nAvailable options: ${validValues.join(", ")}`);
  }

  try {
    await client.updateOnlinePrivacy(value);

    await client.sendMessage(from, {
      text: `✅ Online privacy updated to: *${value}*`
    }, { quoted: mek });
  } catch (err) {
    console.error("online privacy error:", err);
    reply(`❌ Error updating Online privacy.\n${err.message}`);
  }
});

//========================================================================================================================
//========================================================================================================================

keith({
  pattern: "lastseen",
  aliases: ["updatelastseen"],
  category: "Privacy",
  description: "Update your WhatsApp Last Seen privacy setting"
},
async (from, client, conText) => {
  const { q, reply, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  if (!q) {
    return reply("📌 Usage: .lastseen <all|contacts|contact_blacklist|none>");
  }

  const value = q.trim().toLowerCase();
  const validValues = ["all", "contacts", "contact_blacklist", "none"];

  if (!validValues.includes(value)) {
    return reply(`❌ Invalid value.\nAvailable options: ${validValues.join(", ")}`);
  }

  try {
    await client.updateLastSeenPrivacy(value);

    await client.sendMessage(from, {
      text: `✅ Last Seen privacy updated to: *${value}*`
    }, { quoted: mek });
  } catch (err) {
    console.error("lastseen error:", err);
    reply(`❌ Error updating Last Seen privacy.\n${err.message}`);
  }
});
//========================================================================================================================


keith({
  pattern: "privacy",
  aliases: ["fetchprivacy", "ownersettings"],
  category: "Privacy",
  description: "Show your WhatsApp privacy settings"
},
async (from, client, conText) => {
  const { reply, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  try {
    const settings = await client.fetchPrivacySettings(true);

    if (!settings) {
      return reply("❌ Failed to fetch privacy settings.");
    }

    // Build caption with Unicode box styling
    let caption = `╭━━━━━━━━━━━━━━━╮\n`;
    caption += `│ 🔒 *Privacy Settings*\n`;
    caption += `├━━━━━━━━━━━━━━━┤\n`;
    caption += `│ 📞 Call Add: ${settings.calladd}\n`;
    caption += `│ 🛡️ Defense: ${settings.defense}\n`;
    caption += `│ 👥 Group Add: ${settings.groupadd}\n`;
    caption += `│ 💬 Messages: ${settings.messages}\n`;
    caption += `│ 🌐 Online: ${settings.online}\n`;
    caption += `│ ⏳ Last Seen: ${settings.last}\n`;
    caption += `│ 🖼️ Profile: ${settings.profile}\n`;
    caption += `│ 👁️ Read Receipts: ${settings.readreceipts}\n`;
    caption += `│ 📢 Status: ${settings.status}\n`;
    caption += `│ 🎭 Stickers: ${settings.stickers}\n`;
    caption += `╰━━━━━━━━━━━━━━━╯`;

    await client.sendMessage(from, { text: caption }, { quoted: mek });

  } catch (err) {
    console.error("privacy error:", err);
    reply(`❌ Error fetching privacy settings.\n${err.message}`);
  }
});
//========================================================================================================================

keith({
  pattern: "blocklist",
  category: "Privacy",
  aliases: ["listblock", "blacklist"],
  description: "Show list of blocked members and allow unblock by reply"
},
async (from, client, conText) => {
  const { reply, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  try {
    const blocked = await client.fetchBlocklist();

    if (!blocked || blocked.length === 0) {
      return reply("✅ You have not blocked any members.");
    }

    // Build message with @tags
    let message = `🚫 You have blocked ${blocked.length} members:\n\n`;
    message += blocked.map((jid, i) => `${i + 1}. @${jid.split('@')[0]}`).join("\n");
    message += `\n📌 Reply with the number to unblock that member.`;

    const sent = await client.sendMessage(from, {
      text: message,
      mentions: blocked
    }, { quoted: mek });

    const messageId = sent.key.id;

    // Listen for reply with number
    client.ev.on("messages.upsert", async (update) => {
      const msg = update.messages[0];
      if (!msg.message) return;

      const responseText = msg.message.conversation || msg.message.extendedTextMessage?.text;
      const isReply = msg.message.extendedTextMessage?.contextInfo?.stanzaId === messageId;
      const chatId = msg.key.remoteJid;

      if (!isReply) return;

      const num = parseInt(responseText.trim(), 10);
      if (isNaN(num) || num < 1 || num > blocked.length) {
        return client.sendMessage(chatId, {
          text: `❌ Invalid number. Reply with a number between 1 and ${blocked.length}.`,
        }, { quoted: msg });
      }

      try {
        const jidToUnblock = blocked[num - 1];
        await client.updateBlockStatus(jidToUnblock, "unblock");

        await client.sendMessage(chatId, {
          text: `✅ Unblocked @${jidToUnblock.split('@')[0]}`,
          mentions: [jidToUnblock],
        }, { quoted: msg });
      } catch (err) {
        console.error("Unblock error:", err);
        await client.sendMessage(chatId, {
          text: `❌ Failed to unblock.\nError: ${err.message}`,
        }, { quoted: msg });
      }
    });

  } catch (err) {
    console.error("blocklist error:", err);
    reply(`❌ Failed to fetch blocklist.\nError: ${err.message}`);
  }
});
//========================================================================================================================


keith({
  pattern: "rpp",
  aliases: ["removepic", "deletepp", "clearpp"],
  category: "Owner",
  description: "Remove your own profile picture"
},
async (from, client, conText) => {
  const { reply, isSuperUser } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  try {
    // ✅ Proper IQ node for removal: include <picture> with empty content
    const iqNode = {
      tag: "iq",
      attrs: {
        to: S_WHATSAPP_NET,
        type: "set",
        xmlns: "w:profile:picture"
      },
      content: [
        {
          tag: "picture",
          attrs: { type: "image" },
          content: [] // empty signals removal
        }
      ]
    };

    await client.query(iqNode);
    reply("🗑️ Profile picture removed successfully!");
  } catch (err) {
    console.error("rpp error:", err);
    reply(`❌ Failed to remove profile picture.\nError: ${err.message}`);
  }
});
//========================================================================================================================
keith({
  pattern: "setgpp",
  aliases: ["gcpic", "groupfullpp", "gupdateprofile", "gfullpp"],
  category: "group",
  description: "Set group profile picture (raw upload, no resizing)"
},
async (from, client, conText) => {
  const { reply, quoted, isSuperUser, isGroup } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");
  if (!isGroup) return reply("❌ This command can only be used in a group!");

  let tempFilePath;
  try {
    const quotedImg = quoted?.imageMessage || quoted?.message?.imageMessage;
    if (!quotedImg) return reply("📸 Quote an image to set as group profile picture.");

    // Download quoted image directly
    tempFilePath = await client.downloadAndSaveMediaMessage(quotedImg, 'temp_media');

    // Get group metadata
    const metadata = await client.groupMetadata(from);
    const groupId = metadata.id;

    // ✅ Upload image as-is (no resizing)
    if (client.updateProfilePicture) {
      await client.updateProfilePicture(groupId, { url: tempFilePath });
      await fs.unlink(tempFilePath);
      return reply("✅ Group profile picture updated successfully");
    }

    reply("❌ updateProfilePicture method not available in this Baileys version.");

  } catch (err) {
    console.error("gpp error:", err);
    if (tempFilePath) await fs.unlink(tempFilePath).catch(() => {});
    reply(`❌ Failed to update group profile picture.\nError: ${err.message}`);
  }
});

//========================================================================================================================


keith({
  pattern: "logout",
  aliases: ["exit"],
  category: "Owner",
  description: "Log the bot out of WhatsApp"
},
async (from, client, conText) => {
  const { isSuperUser } = conText;

  if (!isSuperUser) return;

  await client.logout();
});
//========================================================================================================================

keith({
  pattern: "eval",
  description: "Evaluate JavaScript code",
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  const {
    m, mek, edit, react, del, arg, quoted, isCmd, command,
    isAdmin, isBotAdmin, sender, pushName, setSudo, delSudo,
    isSudo, devNumbers, q, reply, superUser, tagged, mentionedJid,
    isGroup, groupInfo, groupName, getSudoNumbers, authorMessage,
    user, keithBuffer, keithJson, formatAudio, formatVideo,
    keithRandom, groupMember, dev, groupAdmins, participants,
    repliedMessage, quotedMsg, contactMessage, quotedKey, quotedSender, quotedUser,
    isSuperUser, api, botMode, botPic, packname, author, botVersion,
    ownerNumber, ownerName, botname, sourceUrl, isSuperAdmin,
    prefix, timeZone, getExpiryDisplay, expiryDisplay, updateSettings, getSettings, botSettings
  } = conText;
//  if (!isSuperUser) return reply("❌ Superuser only command.");

  try {
    const isAsync = q.includes('await') || q.includes('async');

    let evaled;
    if (isAsync) {
      evaled = await eval(`(async () => {
        try {
          return ${q.includes('return') ? q : `(${q})`}
        } catch (e) {
          return "❌ Async Eval Error: " + e.message;
        }
      })()`);
    } else {
      evaled = eval(q);
    }

    if (typeof evaled !== 'string') {
      evaled = util.inspect(evaled, { depth: 1 });
    }

    // Use reply instead of client.sendMessage
    await reply(evaled);

  } catch (error) {
    console.error("Eval Error:", error);
    await reply(`❌ Error: ${error.message}`);
  }
});
//========================================================================================================================
/*const fs = require("fs");
const { keith } = require("../commandHandler");

keith({
  pattern: "toviewonce",
  aliases: ["tovo", "tovv"],
  description: "Send quoted media (image/video/audio) as view-once message",
  category: "Utility",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, quoted, quotedMsg, reply } = conText;

  if (!quotedMsg) {
    return reply("❌ Reply to an image, video, or audio message to make it view-once.");
  }

  try {
    if (quoted?.imageMessage) {
      const caption = quoted.imageMessage.caption || "";
      const filePath = await client.downloadAndSaveMediaMessage(quoted.imageMessage);
      await client.sendMessage(
        from,
        { image: { url: filePath }, caption, viewOnce: true },
        { quoted: mek }
      );
      try { fs.unlinkSync(filePath); } catch {}
    }

    if (quoted?.videoMessage) {
      const caption = quoted.videoMessage.caption || "";
      const filePath = await client.downloadAndSaveMediaMessage(quoted.videoMessage);
      await client.sendMessage(
        from,
        { video: { url: filePath }, caption, viewOnce: true },
        { quoted: mek }
      );
      try { fs.unlinkSync(filePath); } catch {}
    }

    if (quoted?.audioMessage) {
      const filePath = await client.downloadAndSaveMediaMessage(quoted.audioMessage);
      await client.sendMessage(
        from,
        {
          audio: { url: filePath },
          mimetype: "audio/mpeg",
          ptt: true,
          viewOnce: true   // flag added here
        },
        { quoted: mek }
      );
      try { fs.unlinkSync(filePath); } catch {}
    }
  } catch (err) {
    console.error("toviewonce command error:", err);
    reply("❌ Couldn't send the media. Try again.");
  }
});*/
//=====================================my===================================================================================

//========================================================================================================================


keith({
  pattern: "fetch",
  aliases: ["get", "curl"],
  description: "Fetch and display content from a URL",
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  const { q, reply, mek } = conText;
  if (!q) return reply("❌ Provide a valid URL to fetch.");

  try {
    const response = await axios.get(q, { responseType: 'arraybuffer' });
    const contentType = response.headers['content-type'];

    if (!contentType) return reply("❌ Server did not return a content-type.");
    console.log("Content-Type:", contentType);

    const buffer = Buffer.from(response.data);
    const filename = q.split('/').pop() || "file";

    if (contentType.includes('application/json')) {
      const json = JSON.parse(buffer.toString());
      return reply("```json\n" + JSON.stringify(json, null, 2).slice(0, 4000) + "\n```");
    }

    if (contentType.includes('text/html')) {
      const html = buffer.toString();
      return reply(html.slice(0, 4000));
    }

    if (contentType.includes('image')) {
      return client.sendMessage(from, { image: buffer, caption: q }, { quoted: mek });
    }

    if (contentType.includes('video')) {
      return client.sendMessage(from, { video: buffer, caption: q }, { quoted: mek });
    }

    if (contentType.includes('audio')) {
      return client.sendMessage(from, {
        audio: buffer,
        mimetype: "audio/mpeg",
        fileName: filename
      }, { quoted: mek });
    }

    if (contentType.includes('application/pdf')) {
      return client.sendMessage(from, {
        document: buffer,
        mimetype: "application/pdf",
        fileName: filename
      }, { quoted: mek });
    }

    if (contentType.includes('application')) {
      return client.sendMessage(from, {
        document: buffer,
        mimetype: contentType,
        fileName: filename
      }, { quoted: mek });
    }

    if (contentType.includes('text/')) {
      return reply(buffer.toString().slice(0, 4000));
    }

    return reply("❌ Unsupported or unknown content type.");
  } catch (err) {
    console.error("fetch error:", err);
    return reply("❌ Failed to fetch the URL.");
  }
});
//========================================================================================================================


keith({
  pattern: "shell",
  aliases: ["sh", "exec"],
  description: "Execute shell commands",
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  const { q, reply, isSuperUser } = conText;
  if (!isSuperUser) return reply("❌ Superuser only command.");
  if (!q) return reply("❌ No command provided. Please provide a valid shell command.");

  try {
    exec(q, (err, stdout, stderr) => {
      if (err) return reply(`❌ Error: ${err.message}`);
      if (stderr) return reply(`⚠️ stderr: ${stderr}`);
      if (stdout) return reply(stdout);
    });
  } catch (error) {
    await reply("❌ An error occurred while running the shell command:\n" + error);
  }
});
//========================================================================================================================
//const { keith } = require('../commandHandler');

keith({
  pattern: "chunk",
  aliases: ["details", "det", "ret"],
  description: "Displays raw quoted message in JSON format",
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  const { reply, react, quotedMsg, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("❌ Superuser only command.");
  if (!quotedMsg) return reply("❌ Please reply to a message to inspect it.");

  try {
    const json = JSON.stringify(quotedMsg, null, 2);
    const chunks = json.match(/[\s\S]{1,100000}/g) || [];

    for (const chunk of chunks) {
      const formatted = "```json\n" + chunk + "\n```";
      await client.sendMessage(from, { text: formatted }, { quoted: mek });
      //await react("✅");
    }
  } catch (err) {
    console.error("Error dumping message:", err);
  }
});
//========================================================================================================================


// From Owner.js

/*keith({
  pattern: "save",
  aliases: ["savestatus", "statussave"],
  description: "Retrieve quoted media (image, video, audio)",
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, quoted, quotedMsg, reply } = conText;

  if (!quotedMsg) return reply("📌 Reply to a status message to save.");

  try {
    if (quoted?.imageMessage) {
      const caption = quoted.imageMessage.caption || "";
      const buffer = await downloadMediaMessage(
        { message: { imageMessage: quoted.imageMessage } },
        'buffer',
        {},
        { reuploadRequest: client.updateMediaMessage, logger: console }
      );
      await client.sendMessage(from, { image: buffer, caption }, { quoted: mek });
    }

    if (quoted?.videoMessage) {
      const caption = quoted.videoMessage.caption || "";
      const buffer = await downloadMediaMessage(
        { message: { videoMessage: quoted.videoMessage } },
        'buffer',
        {},
        { reuploadRequest: client.updateMediaMessage, logger: console }
      );
      await client.sendMessage(from, { video: buffer, caption }, { quoted: mek });
    }

    if (quoted?.audioMessage) {
      const buffer = await downloadMediaMessage(
        { message: { audioMessage: quoted.audioMessage } },
        'buffer',
        {},
        { reuploadRequest: client.updateMediaMessage, logger: console }
      );
      await client.sendMessage(from, { audio: buffer, mimetype: 'audio/mpeg' }, { quoted: mek });
    }

  } catch (err) {
    console.error("save command error:", err);
    reply("❌ Failed to retrieve media. Try again.");
  }
});*/
//========================================================================================================================
//========================================================================================================================

keith({
  pattern: "save",
  aliases: ["savestatus", "statussave"],
  description: "Retrieve quoted media (image, video, audio) including group status",
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, quoted, quotedMsg, reply } = conText;

  if (!quotedMsg) return reply("📌 Reply to a status message to save.");

  try {
    // Check for direct media messages
    if (quoted?.imageMessage) {
      const caption = quoted.imageMessage.caption || "";
      const buffer = await downloadMediaMessage(
        { message: { imageMessage: quoted.imageMessage } },
        'buffer',
        {},
        { reuploadRequest: client.updateMediaMessage, logger: console }
      );
      await client.sendMessage(from, { image: buffer, caption }, { quoted: mek });
      return;
    }

    if (quoted?.videoMessage) {
      const caption = quoted.videoMessage.caption || "";
      const buffer = await downloadMediaMessage(
        { message: { videoMessage: quoted.videoMessage } },
        'buffer',
        {},
        { reuploadRequest: client.updateMediaMessage, logger: console }
      );
      await client.sendMessage(from, { video: buffer, caption }, { quoted: mek });
      return;
    }

    if (quoted?.audioMessage) {
      const buffer = await downloadMediaMessage(
        { message: { audioMessage: quoted.audioMessage } },
        'buffer',
        {},
        { reuploadRequest: client.updateMediaMessage, logger: console }
      );
      await client.sendMessage(from, { audio: buffer, mimetype: 'audio/mpeg' }, { quoted: mek });
      return;
    }

    // Check for groupStatusMessageV2 (status messages with media)
    if (quoted?.groupStatusMessageV2?.message) {
      const statusMsg = quoted.groupStatusMessageV2.message;

      // Check for video in status
      if (statusMsg.videoMessage) {
        const caption = statusMsg.videoMessage.caption || "";
        const buffer = await downloadMediaMessage(
          { message: { videoMessage: statusMsg.videoMessage } },
          'buffer',
          {},
          { reuploadRequest: client.updateMediaMessage, logger: console }
        );
        await client.sendMessage(from, { video: buffer, caption }, { quoted: mek });
        return;
      }

      // Check for image in status
      if (statusMsg.imageMessage) {
        const caption = statusMsg.imageMessage.caption || "";
        const buffer = await downloadMediaMessage(
          { message: { imageMessage: statusMsg.imageMessage } },
          'buffer',
          {},
          { reuploadRequest: client.updateMediaMessage, logger: console }
        );
        await client.sendMessage(from, { image: buffer, caption }, { quoted: mek });
        return;
      }

      // Check for audio in status
      if (statusMsg.audioMessage) {
        const buffer = await downloadMediaMessage(
          { message: { audioMessage: statusMsg.audioMessage } },
          'buffer',
          {},
          { reuploadRequest: client.updateMediaMessage, logger: console }
        );
        await client.sendMessage(from, { audio: buffer, mimetype: 'audio/mpeg' }, { quoted: mek });
        return;
      }

      // Check for document in status
      if (statusMsg.documentMessage) {
        const buffer = await downloadMediaMessage(
          { message: { documentMessage: statusMsg.documentMessage } },
          'buffer',
          {},
          { reuploadRequest: client.updateMediaMessage, logger: console }
        );
        await client.sendMessage(from, {
          document: buffer,
          fileName: statusMsg.documentMessage.fileName || 'document',
          mimetype: statusMsg.documentMessage.mimetype
        }, { quoted: mek });
        return;
      }
    }

    // Check for nested message in status (some versions wrap it differently)
    if (quoted?.groupStatusMessageV2?.message?.message) {
      const innerMsg = quoted.groupStatusMessageV2.message.message;

      if (innerMsg.videoMessage) {
        const caption = innerMsg.videoMessage.caption || "";
        const buffer = await downloadMediaMessage(
          { message: { videoMessage: innerMsg.videoMessage } },
          'buffer',
          {},
          { reuploadRequest: client.updateMediaMessage, logger: console }
        );
        await client.sendMessage(from, { video: buffer, caption }, { quoted: mek });
        return;
      }

      if (innerMsg.imageMessage) {
        const caption = innerMsg.imageMessage.caption || "";
        const buffer = await downloadMediaMessage(
          { message: { imageMessage: innerMsg.imageMessage } },
          'buffer',
          {},
          { reuploadRequest: client.updateMediaMessage, logger: console }
        );
        await client.sendMessage(from, { image: buffer, caption }, { quoted: mek });
        return;
      }

      if (innerMsg.audioMessage) {
        const buffer = await downloadMediaMessage(
          { message: { audioMessage: innerMsg.audioMessage } },
          'buffer',
          {},
          { reuploadRequest: client.updateMediaMessage, logger: console }
        );
        await client.sendMessage(from, { audio: buffer, mimetype: 'audio/mpeg' }, { quoted: mek });
        return;
      }
    }

    // If no media found
    reply("❌ No media found in the quoted message.");

  } catch (err) {
    console.error("save command error:", err);
    reply("❌ Failed to retrieve media. Try again.");
  }
});
//========================================================================================================================
//========================================================================================================================

//========================================================================================================================
// View-once retrieve helpers (.vv / .vv2) — the FULL flow from the
// "VIEW-ONCE SAVER — FULL LOGIC" reference, adapted to Keith's code:
//  1. ANDROID IDENTITY — index.js connects with browser
//     ['Android', 'ANDROID_PHONE', '13'] (this fork has no
//     Browsers.android; the tuple is the equivalent). WhatsApp sends
//     view-once media only to Android companions.
//  2. MESSAGE STORE — every incoming message is remembered (in-memory
//     keithStore, wired to the socket's getMessage, plus the tmp disk
//     store), so .vv can find the original later.
//  3. WIRING — getMessage is wired to the store (index.js), so Baileys
//     can fetch the original for re-uploads.
//  4. THE COMMAND — unwrap up to 6 layers, try the stored original
//     (memory store, then disk store) before the quoted copy, download
//     with reupload + stream fallback, and report detailed diagnostics
//     (which source, mediaKey yes/NO, directPath yes/NO, download
//     errors) privately to the invoker on failure.
//  • peel ephemeral + viewOnce V1/V2/V2Extension + documentWithCaption +
//    lottieStickerMessage wrappers (an animated sticker arrives wrapped in
//    lottieStickerMessage; without that peel the type has no url and no
//    download type, so the download always fails)
//  • re-upload first when the media has a mediaKey but no url/directPath
//    (downloadMediaMessage throws before it can re-upload in that case),
//    then downloadMediaMessage, then downloadContentFromMessage
//  • sticker errors go privately to the invoker, silent in the chat
//    (Keith's "owner" in set.env is the author's number, so the DM goes
//    to the person who ran the command, not the owner)
//  • .vv sends back in the chat, .vv2 sends privately to the invoker —
//    NEVER to the owner DM (that is the author's number)
//========================================================================================================================
const VV_MEDIA_TYPES = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
  stickerMessage: 'sticker',
  documentMessage: 'document'
};

// Unwrap a message down to its media/text container, up to 6 layers
// (doc flow step 4).
// Returns { inner, innerType, mediaMsg, isViewOnce, text } or null.
function vvUnwrap(msg) {
  if (!msg) return null;
  let m = msg;
  let isViewOnce = false;
  let guard = 0;
  while (m && guard++ < 6) {
    const vo = m.viewOnceMessage?.message
      || m.viewOnceMessageV2?.message
      || m.viewOnceMessageV2Extension?.message;
    if (vo) { isViewOnce = true; m = vo; continue; }
    const wrap = m.ephemeralMessage?.message || m.documentWithCaptionMessage?.message;
    if (wrap) { m = wrap; continue; }
    break;
  }
  if (!m) return null;
  if (m.lottieStickerMessage?.message) m = m.lottieStickerMessage.message;
  const skipKeys = ['messageContextInfo', 'senderKeyDistributionMessage', 'protocolMessage'];
  const innerType = Object.keys(m).find((k) => !skipKeys.includes(k));
  if (!innerType) return null;
  const mediaMsg = m[innerType];
  if (mediaMsg?.viewOnce) isViewOnce = true;
  const text = mediaMsg?.text || m.conversation || null;
  return { inner: m, innerType, mediaMsg, isViewOnce, text };
}

// Original message as it arrived (with url/directPath), from the
// antidelete tmp store. Same safeJid transform as index.js. Also tries
// the alternate JID file (LID vs plain number) when given one.
async function vvLoadOriginal(from, stanzaId, altJid) {
  if (!from || !stanzaId) return null;
  const jids = [from, altJid].filter(Boolean);
  for (const jid of jids) {
    try {
      const safeJid = String(jid).replace(/[^a-zA-Z0-9@]/g, '_');
      const filePath = path.join(__dirname, '..', 'tmp', `${safeJid}.json`);
      const chatData = JSON.parse(await fs.readFile(filePath, 'utf8'));
      if (!Array.isArray(chatData)) continue;
      const entry = chatData.find((m) => m?.key?.id === stanzaId);
      if (entry?.message) return entry.message;
    } catch { /* try the next JID */ }
  }
  return null;
}

// Download the resolved media. Re-upload first when there is a mediaKey
// but no url/directPath; downloadMediaMessage with the reupload hook;
// fall back to the downloadContentFromMessage stream.
// Returns { buffer } on success, { error } (human-readable) on failure.
async function vvDownload(client, from, stanzaId, participant, remoteJidAlt, target) {
  const { innerType, mediaMsg } = target;
  const mediaType = VV_MEDIA_TYPES[innerType];
  if (!mediaType || !mediaMsg) return { error: 'no media in message' };
  const fullMsg = {
    key: {
      remoteJid: from,
      id: stanzaId,
      participant: participant || undefined,
      ...(remoteJidAlt ? { remoteJidAlt } : {}),
      fromMe: false
    },
    message: { [innerType]: mediaMsg }
  };
  if (!mediaMsg.url && !mediaMsg.directPath && mediaMsg.mediaKey) {
    try { await client.updateMediaMessage(fullMsg); } catch {}
  }
  let lastError = null;
  try {
    const buffer = await downloadMediaMessage(
      fullMsg, 'buffer', {},
      { reuploadRequest: client.updateMediaMessage, logger: console }
    );
    if (buffer?.length) return { buffer };
    lastError = 'downloadMediaMessage returned empty';
  } catch (e) { lastError = `downloadMediaMessage: ${e?.message || e}`; }
  try {
    const stream = await downloadContentFromMessage(mediaMsg, mediaType);
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);
    if (buffer?.length) return { buffer };
    lastError = `${lastError ? lastError + ' | ' : ''}stream returned empty`;
  } catch (e) { lastError = `${lastError ? lastError + ' | ' : ''}stream: ${e?.message || e}`; }
  return { error: lastError || 'download failed' };
}

// Shared retrieve for .vv (dest 'chat') and .vv2 (dest 'private').
// Plain media still works as before; view-once media/text now works too.
// Sources are tried in order — memory store, disk store, quoted copy —
// with one diagnostics line per source (doc flow step 4). On failure the
// full diagnostics go privately to the invoker, never to the owner DM.
async function vvRetrieve(from, client, conText, dest) {
  const { mek, quotedMsg, quotedKey, quotedSender, reply, sender, store } = conText;
  const toPrivate = dest === 'private';
  const targetJid = toPrivate ? sender : from;
  const cmdName = toPrivate ? 'vv2' : 'vv';
  const remoteJidAlt = mek?.key?.remoteJidAlt || null;

  if (!quotedMsg) return reply("📌 Reply to a media message to retrieve it.");

  const chatError = async (text) => { try { await reply(text); } catch {} };
  const privateError = async (text) => { try { await client.sendMessage(sender, { text }, { quoted: mek }); } catch {} };
  // Sticker errors stay out of the chat — privately to the invoker only.
  const reportError = async (text, isSticker) => {
    if (isSticker) await privateError(text);
    else await chatError(text);
  };
  // Detailed diagnostics, privately to the invoker (the doc's DM notes,
  // adapted: Keith's owner is the author, so they go to the invoker).
  const vvDiagnose = async (notes) => {
    try {
      await client.sendMessage(sender, {
        text: `🔎 .${cmdName} failed\n💬 Chat: ${String(from).split('@')[0]}\n\n🔎 Details:\n${notes.join('\n') || '(none)'}\n\n💡 Reply to the view-once BEFORE opening it on your phone — once opened, WhatsApp may delete the file.`
      }, { quoted: mek });
    } catch {}
  };

  // Sources in order: in-memory store (via conText.store), disk store,
  // quoted copy. Sticker fallback: WhatsApp strips the view-once wrapper
  // and the viewOnce flag from the quoted copy of a view-once sticker, so
  // a sticker (or any media) that still carries url/directPath/mediaKey
  // is accepted even without the flag.
  const vvNotes = [];
  const sources = [];
  try {
    const memMsg = store?.loadMessage?.(from, quotedKey)
      || (remoteJidAlt ? store?.loadMessage?.(remoteJidAlt, quotedKey) : null);
    if (memMsg?.message) sources.push(['memory store', memMsg.message]);
  } catch (err) { console.error('vv memory store error:', err); }
  try {
    const diskMsg = await vvLoadOriginal(from, quotedKey, remoteJidAlt);
    if (diskMsg) sources.push(['disk store', diskMsg]);
  } catch (err) { console.error('vv disk store error:', err); }
  sources.push(['quoted copy', quotedMsg]);

  let target = null;
  let buffer = null;
  for (const [label, source] of sources) {
    const u = vvUnwrap(source);
    if (!u) { vvNotes.push(`${label}: could not unwrap`); continue; }
    if (!VV_MEDIA_TYPES[u.innerType] && !u.text) { vvNotes.push(`${label}: no photo/video/voice inside`); continue; }
    if (VV_MEDIA_TYPES[u.innerType]) {
      vvNotes.push(`${label}: ${VV_MEDIA_TYPES[u.innerType]}${u.isViewOnce ? ' (view-once)' : ''}, mediaKey ${u.mediaMsg?.mediaKey ? 'yes' : 'NO'}, directPath ${u.mediaMsg?.directPath ? 'yes' : 'NO'}`);
    } else {
      vvNotes.push(`${label}: text${u.isViewOnce ? ' (view-once)' : ''}`);
    }
    // Text-only: reveal it, no download needed.
    if (!VV_MEDIA_TYPES[u.innerType]) {
      if (u.text) { target = u; break; }
      continue;
    }
    // Remember the first media target even if its download fails, so a
    // download failure reports "Could not download" (not "No media
    // found") — there WAS media, it just could not be fetched.
    if (!target) target = u;
    const res = await vvDownload(client, from, quotedKey, quotedSender, remoteJidAlt, u);
    if (res.buffer?.length) { target = u; buffer = res.buffer; break; }
    vvNotes.push(`${label} download error: ${res.error}`);
  }

  if (!target) {
    await vvDiagnose(vvNotes);
    return chatError("❌ No media found in the quoted message. Reply to an image, video, audio, sticker, document or view-once message.");
  }

  // View-once text (or plain text): reveal it.
  if (!VV_MEDIA_TYPES[target.innerType]) {
    if (target.text) {
      try {
        if (toPrivate) await client.sendMessage(sender, { text: target.text }, { quoted: mek });
        else await reply(target.text);
      } catch (err) {
        console.error("vv text send error:", err);
        await chatError("❌ Failed to send the text. Try again.");
      }
      return;
    }
    await vvDiagnose(vvNotes);
    return chatError("❌ No media found in the quoted message. Reply to an image, video, audio, sticker, document or view-once message.");
  }

  const { innerType, mediaMsg } = target;
  const isSticker = innerType === 'stickerMessage';

  if (!buffer?.length) {
    await vvDiagnose(vvNotes);
    return reportError("❌ Could not download the media. It may have been opened already, or WhatsApp withheld the download link from this device. Send a fresh view-once and try again right away.", isSticker);
  }

  try {
    const caption = mediaMsg.caption || "";
    if (innerType === 'imageMessage') {
      await client.sendMessage(targetJid, { image: buffer, caption }, { quoted: mek });
    } else if (innerType === 'videoMessage') {
      await client.sendMessage(targetJid, { video: buffer, caption }, { quoted: mek });
    } else if (innerType === 'audioMessage') {
      await client.sendMessage(targetJid, { audio: buffer, mimetype: mediaMsg.mimetype || 'audio/mpeg', ptt: mediaMsg.ptt || false }, { quoted: mek });
    } else if (innerType === 'stickerMessage') {
      await client.sendMessage(targetJid, { sticker: buffer }, { quoted: mek });
    } else if (innerType === 'documentMessage') {
      await client.sendMessage(targetJid, { document: buffer, fileName: mediaMsg.fileName || 'document', mimetype: mediaMsg.mimetype || 'application/octet-stream', caption }, { quoted: mek });
    }
  } catch (err) {
    console.error("vv send error:", err);
    return reportError("❌ Failed to send the media. Try again.", isSticker);
  }
}

keith({
  pattern: "vv2",
  aliases: ["amazing", "lovely", "beautiful", "😍", "😘"],
  description: "Retrieve quoted view-once media and send privately to sender",
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  await vvRetrieve(from, client, conText, 'private');
});

//========================================================================================================================

keith({
  pattern: "vv",
  aliases: ["wow", "retrieve"],
  description: "Retrieve quoted view-once media (image, video, audio, sticker, document)",
  category: "Owner",
  filename: __filename
}, async (from, client, conText) => {
  await vvRetrieve(from, client, conText, 'chat');
});
//========================================================================================================================

//========================================================================================================================



keith({
  pattern: "profile",
  aliases: ["getpp"],
  category: "Owner",
  description: "Get someone's full profile info",
  filename: __filename
}, async (from, client, conText) => {
  const { reply, quoted, quotedUser, quotedMsg, q, isGroup, timeZone, mek, isSuperUser } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  let target;

  // Case 1: quoted user
  if (quotedMsg && quotedUser) {
    target = quotedUser;
    if (isGroup && !target.endsWith('@s.whatsapp.net')) {
      try {
        const jid = await client.getJidFromLid(target);
        if (jid) target = jid;
      } catch {}
    }
  }

  // Case 2: direct number in args
  if (!target && q) {
    const possibleNumber = q.trim().split(/\s+/).find(part => /^\d+$/.test(part));
    if (!possibleNumber || possibleNumber.length < 5) {
      return reply("❌ Please provide a valid phone number (at least 5 digits).");
    }
    target = `${possibleNumber}@s.whatsapp.net`;
  }

  if (!target) {
    return reply("📛 Reply to a user or provide a phone number.\nExample: .profile 254748387615");
  }

  let statusText = "Not Found";
  let setAt = "Not Available";

  try {
    let ppUrl;
    try {
      ppUrl = await client.profilePictureUrl(target, 'image');
    } catch {
      ppUrl = "https://telegra.ph/file/9521e9ee2fdbd0d6f4f1c.jpg";
    }

    try {
      const status = await client.fetchStatus(target);
      if (status?.length && status[0]?.status) {
        statusText = status[0].status.status || "Not Found";
        setAt = status[0].status.setAt || "Not Available";
      }
    } catch {}

    let formatted = "Not Available";
    if (setAt !== "Not Available") {
      try {
        formatted = moment(setAt).tz(timeZone).format('dddd, MMMM Do YYYY, h:mm A z');
      } catch {}
    }

    const number = target.replace(/@s\.whatsapp\.net$/, "");

    await client.sendMessage(from, {
      image: { url: ppUrl },
      caption: `*👤 User Profile*\n\n` +
               `*• Name:* @${number}\n` +
               `*• Number:* ${number}\n` +
               `*• About:* ${statusText}\n` +
               `*• Last Updated:* ${formatted}`,
      mentions: [target]
    }, { quoted: mek });

  } catch (err) {
    console.error("profile error:", err);
    reply(`❌ Failed to fetch profile info.\nError: ${err.message}`);
  }
});
//========================================================================================================================


keith({
  pattern: "fullpp",
  aliases: ["setfullpp"],
  category: "Owner",
  description: "Set full profile picture without cropping"
},
async (from, client, conText) => {
  const { reply, quoted, isSuperUser } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  let tempFilePath;

  try {
    const quotedImg = quoted?.imageMessage || quoted?.message?.imageMessage;
    if (!quotedImg) return reply("📸 Quote an image to set as profile picture.");

    tempFilePath = await client.downloadAndSaveMediaMessage(quotedImg, 'temp_media');

    const image = await Jimp.read(tempFilePath);
    const resized = await image.scaleToFit(720, 720);
    const buffer = await resized.getBufferAsync(Jimp.MIME_JPEG);

    const iqNode = {
      tag: "iq",
      attrs: { to: S_WHATSAPP_NET, type: "set", xmlns: "w:profile:picture" },
      content: [{ tag: "picture", attrs: { type: "image" }, content: buffer }]
    };

    await client.query(iqNode);
    await fs.unlink(tempFilePath);
    reply("✅ Profile picture updated successfully (full image).");

  } catch (err) {
    console.error("fullpp error:", err);
    if (tempFilePath) await fs.unlink(tempFilePath).catch(() => {});
    reply(`❌ Failed to update profile picture.\nError: ${err.message}`);
  }
});
//========================================================================================================================


keith({
  pattern: "block",
  aliases: ["ban", "blacklist"],
  category: "Owner",
  description: "Block a user by tag, mention, quoted message, or phone number",
  filename: __filename
}, async (from, client, { reply, q, quotedUser, quotedMsg, mentionedJid, isSuperUser }) => {
  if (!isSuperUser) return reply("❌ Owner Only Command!");

  let target;

  // Case 1: quoted user
  if (quotedMsg && quotedUser) {
    target = quotedUser;
  }
  // Case 2: mentioned user
  else if (mentionedJid?.length) {
    target = mentionedJid[0];
  }
  // Case 3: direct number in args
  else if (q) {
    const possibleNumber = q.trim().split(/\s+/).find(part => /^\d+$/.test(part));
    if (possibleNumber && possibleNumber.length >= 5) {
      target = `${possibleNumber}@s.whatsapp.net`;
    }
  }

  if (!target) {
    return reply("⚠️ Reply, tag, mention, or provide a phone number to block.\nExample: .block 254748387615");
  }

  try {
    const number = target.split('@')[0];
    await client.updateBlockStatus(target, 'block');
    reply(`🚫 @${number} has been blocked.`);
  } catch (err) {
    console.error("block error:", err);
    reply("❌ Failed to block user. Please try again.");
  }
});

//========================================================================================================================

keith({
  pattern: "jid",
  category: "Owner",
  description: "Get User/Group JID"
},
async (from, client, conText) => {
  const { q, mek, reply, isGroup, isSuperUser, quotedUser } = conText;

  if (!isSuperUser) return reply("❌ Owner Only Command!");

  try {
    let result;

    if (quotedUser) {
      if (quotedUser.startsWith('@') && quotedUser.includes('@lid')) {
        result = quotedUser.replace('@', '') + '@lid';
      } else {
        result = quotedUser;
      }
    } else if (isGroup) {
      result = from;
    } else {
      result = from || mek.key.remoteJid;
    }

    let finalResult = result;
    if (result && result.includes('@lid')) {
      finalResult = await client.getJidFromLid(result);
    }

    reply(`${finalResult}`);

  } catch (error) {
    console.error("jid error:", error);
    reply(`❌ Error: ${error.message}`);
  }
});
//========================================================================================================================



//========================================================================================================================


keith({
  pattern: "setsudo",
  aliases: ['sudo', 'sudoadd', 'addsudo'],
  category: "Owner",
  description: "Sets User as Sudo",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, reply, isSuperUser, quotedUser, quotedUsername, quotedMsg, q, setSudo } = conText;

  if (!isSuperUser) {
    return reply("❌ Owner Only Command!");
  }

  let targetNumber;
  let targetUsername;

  // Case 1: quoted user - check username first, fall back to jid exactly like before
  if (quotedMsg && (quotedUsername || quotedUser)) {
    if (quotedUsername) {
      targetUsername = quotedUsername;
    }

    if (quotedUser) {
      let result = quotedUser;
      if (quotedUser.startsWith('@') && quotedUser.includes('@lid')) {
        result = quotedUser.replace('@', '') + '@lid';
      }
      let finalResult = result;
      if (result.includes('@lid')) {
        try {
          finalResult = await client.getJidFromLid(result);
        } catch {
          finalResult = null;
        }
      }
      if (finalResult && !finalResult.endsWith('@lid')) {
        targetNumber = finalResult.split("@")[0];
      }
    }
  }

  // Case 2: direct number or @username in args
  if (!targetNumber && !targetUsername && q) {
    const parts = q.trim().split(/\s+/);
    const possibleUsername = parts.find(part => part.startsWith('@') && !/^\d+$/.test(part.slice(1)));
    const possibleNumber = parts.find(part => /^\d+$/.test(part));

    if (possibleUsername) targetUsername = possibleUsername.replace('@', '').toLowerCase();
    if (possibleNumber && possibleNumber.length >= 5) targetNumber = possibleNumber;

    if (!targetNumber && !targetUsername) {
      return reply("❌ Please provide a valid phone number (at least 5 digits) or @username.");
    }
  }

  if (!targetNumber && !targetUsername) {
    return reply("❌ Please reply to a user or provide a phone number/username.\nExample: .setsudo 254748387615\nExample: .setsudo @veske_rs");
  }

  // A username alone with no known jid still needs a jid to satisfy the DB - if we truly
  // only have a username, store it as both jid and username so lookups by username work.
  const jidToStore = targetNumber || targetUsername;

  try {
    const added = await setSudo(jidToStore, targetUsername);
    const label = targetUsername ? `@${targetUsername}` : `@${targetNumber}`;
    const msg = added
      ? `✅ Added ${label} to sudo list.`
      : `⚠️ ${label} is already in sudo list.`;

    await client.sendMessage(from, {
      text: msg,
      mentions: quotedUser ? [quotedUser] : []
    }, { quoted: mek });

  } catch (error) {
    console.error("setsudo error:", error);
    await reply(`❌ Error: ${error.message}`);
  }
});

//========================================================================================================================


// Delete sudo
keith({
  pattern: "delsudo",
  aliases: ['removesudo'],
  category: "Owner",
  description: "Deletes User as Sudo",
  filename: __filename
}, async (from, client, { mek, reply, isSuperUser, quotedUser, quotedUsername, quotedMsg, q, delSudo }) => {
  if (!isSuperUser) {
    return reply("❌ Owner Only Command!");
  }

  let targetIdentifier;
  let targetLabel;

  // Case 1: quoted user - check username first, fall back to jid exactly like before
  if (quotedMsg && (quotedUsername || quotedUser)) {
    if (quotedUsername) {
      targetIdentifier = quotedUsername;
      targetLabel = quotedUsername;
    } else {
      let result = quotedUser;
      if (quotedUser.startsWith('@') && quotedUser.includes('@lid')) {
        result = quotedUser.replace('@', '') + '@lid';
      }
      let finalResult = result;
      if (result.includes('@lid')) {
        finalResult = await client.getJidFromLid(result);
      }
      targetIdentifier = finalResult.split("@")[0];
      targetLabel = targetIdentifier;
    }
  }

  // Case 2: direct number or @username in args
  if (!targetIdentifier && q) {
    const parts = q.trim().split(/\s+/);
    const possibleUsername = parts.find(part => part.startsWith('@') && !/^\d+$/.test(part.slice(1)));
    const possibleNumber = parts.find(part => /^\d+$/.test(part));

    if (possibleUsername) {
      targetIdentifier = possibleUsername.replace('@', '').toLowerCase();
      targetLabel = targetIdentifier;
    } else if (possibleNumber && possibleNumber.length >= 5) {
      targetIdentifier = possibleNumber;
      targetLabel = possibleNumber;
    }
  }

  if (!targetIdentifier) {
    return reply("❌ Please reply to a user or provide a phone number/username.\nExample: .delsudo 254748387615\nExample: .delsudo @veske_rs");
  }

  try {
    const removed = await delSudo(targetIdentifier);
    const msg = removed
      ? `❌ Removed @${targetLabel} from sudo list.`
      : `⚠️ @${targetLabel} is not in the sudo list.`;

    await client.sendMessage(from, {
      text: msg,
      mentions: quotedUser ? [quotedUser] : []
    }, { quoted: mek });

  } catch (error) {
    console.error("delsudo error:", error);
    await reply(`❌ Error: ${error.message}`);
  }
});
//========================================================================================================================

// Check sudo
keith({
  pattern: "issudo",
  aliases: ['checksudo'],
  category: "Owner",
  description: "Check if user is sudo",
  filename: __filename
}, async (from, client, { mek, reply, isSuperUser, quotedUser, quotedUsername, quotedMsg, q, isSudo }) => {
  if (!isSuperUser) {
    return reply("❌ Owner Only Command!");
  }

  let targetIdentifier;
  let targetLabel;

  // Case 1: quoted user - check username first, fall back to jid exactly like before
  if (quotedMsg && (quotedUsername || quotedUser)) {
    if (quotedUsername) {
      targetIdentifier = quotedUsername;
      targetLabel = quotedUsername;
    } else {
      let result = quotedUser;
      if (quotedUser.startsWith('@') && quotedUser.includes('@lid')) {
        result = quotedUser.replace('@', '') + '@lid';
      }
      let finalResult = result;
      if (result.includes('@lid')) {
        finalResult = await client.getJidFromLid(result);
      }
      targetIdentifier = finalResult.split("@")[0];
      targetLabel = targetIdentifier;
    }
  }

  // Case 2: direct number or @username in args
  if (!targetIdentifier && q) {
    const parts = q.trim().split(/\s+/);
    const possibleUsername = parts.find(part => part.startsWith('@') && !/^\d+$/.test(part.slice(1)));
    const possibleNumber = parts.find(part => /^\d+$/.test(part));

    if (possibleUsername) {
      targetIdentifier = possibleUsername.replace('@', '').toLowerCase();
      targetLabel = targetIdentifier;
    } else if (possibleNumber && possibleNumber.length >= 5) {
      targetIdentifier = possibleNumber;
      targetLabel = possibleNumber;
    }
  }

  if (!targetIdentifier) {
    return reply("❌ Please reply to a user or provide a phone number/username.\nExample: .issudo 254748387615\nExample: .issudo @veske_rs");
  }

  try {
    const isUserSudo = await isSudo(targetIdentifier);
    const msg = isUserSudo
      ? `✅ @${targetLabel} is a sudo user.`
      : `❌ @${targetLabel} is not a sudo user.`;

    await client.sendMessage(from, {
      text: msg,
      mentions: quotedUser ? [quotedUser] : []
    }, { quoted: mek });

  } catch (error) {
    console.error("issudo error:", error);
    await reply(`❌ Error: ${error.message}`);
  }
});
//========================================================================================================================
keith({
  pattern: "getsudo",
  aliases: ['getsudos', 'listsudo', 'listsudos'],
  //react: "👑",
  category: "Owner",
  description: "Get All Sudo Users",
}, async (from, client, conText) => {
  const { mek, reply, react, isSuperUser, getSudoNumbers, getSudoUsernames, dev, devNumbers, devUsernames } = conText;

  try {
    if (!isSuperUser) {
      await react("❌");
      return reply("❌ Owner Only Command!");
    }

    // Get sudo numbers/usernames from database
    const sudoFromDB = await getSudoNumbers() || [];
    const sudoUsernamesFromDB = (typeof getSudoUsernames === 'function')
      ? (await getSudoUsernames() || [])
      : [];

    // Current dev from settings
    const currentDev = dev ? [dev.replace(/\D/g, '')] : [];

    // Combine all sudo users
    const allSudos = [...new Set([...sudoFromDB, ...devNumbers, ...currentDev])];
    const allSudoUsernames = [...new Set([...sudoUsernamesFromDB, ...(devUsernames || [])])];

    if (!allSudos.length && !allSudoUsernames.length) {
      return reply("⚠️ No sudo users found.");
    }

    let msg = "*👑 ALL SUDO USERS*\n\n";

    // Database sudo users
    if (sudoFromDB.length > 0) {
      msg += `*Database Sudo Users (${sudoFromDB.length}):*\n`;
      sudoFromDB.forEach((num, i) => {
        msg += `${i + 1}. wa.me/${num}\n`;
      });
      msg += '\n';
    }

    // Sudo usernames (db + hardcoded devUsernames)
    if (allSudoUsernames.length > 0) {
      msg += `*Sudo Usernames (${allSudoUsernames.length}):*\n`;
      allSudoUsernames.forEach((uname, i) => {
        msg += `${i + 1}. @${uname}\n`;
      });
      msg += '\n';
    }

    // Hardcoded dev numbers from context
    if (devNumbers && devNumbers.length > 0) {
      msg += `*Hardcoded Dev Numbers (${devNumbers.length}):*\n`;
      devNumbers.forEach((num, i) => {
        msg += `${i + 1}. wa.me/${num}\n`;
      });
      msg += '\n';
    }

    // Current dev from settings
    if (currentDev.length > 0) {
      msg += `*Current Dev (${currentDev.length}):*\n`;
      currentDev.forEach((num, i) => {
        msg += `${i + 1}. wa.me/${num}\n`;
      });
      msg += '\n';
    }

    msg += `*Total Sudo Users: ${allSudos.length + allSudoUsernames.length}*`;

    await reply(msg);
    await react("✅");

  } catch (error) {
    console.error("getsudo error:", error);
    await react("❌");
    await reply(`❌ Error: ${error.message}`);
  }
});


// ── Folded in from Cmds/Chat.js (2026-12-01 reorganization into Keith's file list) ──

function ownerOnly(conText) {
  if (conText.isSuperUser) return null;
  return '❌ Owner only command.';
}

function lastMessages(store, jid) {
  const messages = store?.messages?.get?.(jid);
  if (!messages?.values) return undefined;
  const all = Array.from(messages.values())
    .filter(message => message?.key?.id && message?.key?.remoteJid && message?.messageTimestamp);
  if (!all.length) return undefined;

  // The app-state serializer expects the newest complete message as the last
  // item in the range. Store insertion order is not stable after history sync,
  // so never use Array#slice(-1) here.
  all.sort((a, b) => {
    const at = Number(a.messageTimestamp) || 0;
    const bt = Number(b.messageTimestamp) || 0;
    return at - bt;
  });
  return [all[all.length - 1]];
}

async function modifyChat({ from, client, conText, action, success, failure }) {
  const problem = ownerOnly(conText);
  if (problem) return conText.reply(problem);

  const { reply, store } = conText;
  const recent = lastMessages(store, from);
  try {
    if (typeof client[action.method] === 'function') {
      await client[action.method](from, ...action.args(recent));
    } else {
      await client.chatModify(action.mod(recent), from);
    }
    return reply(success);
  } catch (error) {
    console.error(`[${action.method}] error:`, error?.stack || error?.message || error);
    return reply(`${failure}\n${String(error?.message || error).slice(0, 160)}`);
  }
}

keith({
  pattern: 'clearchat',
  aliases: ['wipe', 'clearview'],
  description: 'Clear this chat from the bot view',
  category: 'Owner',
  filename: __filename
}, async (from, client, conText) => modifyChat({
  from,
  client,
  conText,
  action: {
    method: 'clearChat',
    args: (recent) => [recent],
    mod: (recent) => ({ clear: true, lastMessages: recent })
  },
  success: '✅ Chat cleared from my view.',
  failure: '❌ Could not clear this chat.'
}));

keith({
  pattern: 'archive',
  aliases: ['archivechat'],
  description: 'Archive this chat',
  category: 'Owner',
  filename: __filename
}, async (from, client, conText) => {
  if (from.endsWith('@broadcast') || from.endsWith('@newsletter')) {
    return conText.reply('❌ This type of chat cannot be archived.');
  }
  return modifyChat({
    from,
    client,
    conText,
    action: {
      method: 'archiveChat',
      args: (recent) => [true, recent],
      mod: (recent) => ({ archive: true, lastMessages: recent })
    },
    success: '✅ Chat archived.',
    failure: '❌ Could not archive this chat.'
  });
});

keith({
  pattern: 'unarchive',
  aliases: ['unarchivechat'],
  description: 'Unarchive this chat',
  category: 'Owner',
  filename: __filename
}, async (from, client, conText) => modifyChat({
  from,
  client,
  conText,
  action: {
    method: 'archiveChat',
    args: () => [false],
    mod: () => ({ archive: false })
  },
  success: '✅ Chat unarchived.',
  failure: '❌ Could not unarchive this chat.'
}));

async function setChatPin(from, client, conText, pin) {
  const problem = ownerOnly(conText);
  if (problem) return conText.reply(problem);
  try {
    if (typeof client.pinChat === 'function') {
      await client.pinChat(from, pin);
    } else {
      await client.chatModify({ pin }, from);
    }
    return conText.reply(pin ? '📌 Chat pinned to the top.' : '✅ Chat unpinned.');
  } catch (error) {
    console.error(`[${pin ? 'pinChat' : 'unpinChat'}] error:`, error?.stack || error?.message || error);
    return conText.reply(`❌ Could not ${pin ? 'pin' : 'unpin'} this chat.\n${String(error?.message || error).slice(0, 160)}`);
  }
}

keith({
  pattern: 'pinchat',
  aliases: ['pinthischat'],
  description: 'Pin this chat to the top of the chat list',
  category: 'Owner',
  filename: __filename
}, async (from, client, conText) => setChatPin(from, client, conText, true));

keith({
  pattern: 'unpinchat',
  aliases: ['unpinthischat'],
  description: 'Unpin this chat from the top of the chat list',
  category: 'Owner',
  filename: __filename
}, async (from, client, conText) => setChatPin(from, client, conText, false));


// ── Folded in from Cmds/ChatManage.js (2026-12-01 reorganization into Keith's file list) ──

// Chat management commands for the bot account's own chat list.
// All use keithbaileys2's chatModify helpers (app-state patches), so the
// change shows on the bot's WhatsApp exactly like doing it by hand.
// Owner (superuser) only. Target = the current chat, or a JID passed as text.

function targetChat(from, q) {
    const jidMatch = q?.match(/(\d{6,}(-\d+)?@g\.us|\d{6,}@(s\.whatsapp\.net|lid))/);
    return jidMatch ? jidMatch[0] : from;
}

function lastMessagesOf(mek) {
    return mek ? [{ key: mek.key, messageTimestamp: mek.messageTimestamp }] : undefined;
}

keith({
    pattern: "clearchat",
    aliases: ["clear"],
    category: "Owner",
    description: "Clear all messages in this chat (bot account side)",
    filename: __filename
}, async (from, client, conText) => {
    const { q, mek, reply, isSuperUser } = conText;
    if (!isSuperUser) return reply("❌ Owner Only Command!");
    try {
        const jid = targetChat(from, q);
        await client.clearChat(jid, lastMessagesOf(mek));
        return reply(`✅ Chat cleared: ${jid}`);
    } catch (error) {
        console.error('clearchat error:', error);
        return reply(`❌ Failed: ${error.message}`);
    }
});

keith({
    pattern: "archivechat",
    aliases: ["archive"],
    category: "Owner",
    description: "Archive this chat (use 'off' to unarchive)",
    filename: __filename
}, async (from, client, conText) => {
    const { q, mek, reply, isSuperUser } = conText;
    if (!isSuperUser) return reply("❌ Owner Only Command!");
    try {
        const jid = targetChat(from, q);
        const unarchive = /\boff\b/i.test(q || '');
        await client.archiveChat(jid, !unarchive, lastMessagesOf(mek));
        return reply(unarchive ? `✅ Chat unarchived: ${jid}` : `✅ Chat archived: ${jid}`);
    } catch (error) {
        console.error('archivechat error:', error);
        return reply(`❌ Failed: ${error.message}`);
    }
});

keith({
    pattern: "pinchat",
    aliases: ["pin"],
    category: "Owner",
    description: "Pin this chat (use 'off' to unpin)",
    filename: __filename
}, async (from, client, conText) => {
    const { q, reply, isSuperUser } = conText;
    if (!isSuperUser) return reply("❌ Owner Only Command!");
    try {
        const jid = targetChat(from, q);
        const unpin = /\boff\b/i.test(q || '');
        await client.pinChat(jid, !unpin);
        return reply(unpin ? `✅ Chat unpinned: ${jid}` : `📌 Chat pinned: ${jid}`);
    } catch (error) {
        console.error('pinchat error:', error);
        return reply(`❌ Failed: ${error.message}`);
    }
});

keith({
    pattern: "mutechat",
    aliases: ["mute"],
    category: "Owner",
    description: "Mute this chat: .mutechat (8 hours), .mutechat <hours>, or .mutechat always",
    filename: __filename
}, async (from, client, conText) => {
    const { q, reply, isSuperUser } = conText;
    if (!isSuperUser) return reply("❌ Owner Only Command!");
    try {
        const jid = targetChat(from, q);
        const arg = (q || '').replace(jid, '').trim().toLowerCase();
        let muteEnd;
        let label;
        if (arg === 'always') {
            muteEnd = Date.now() + 10 * 365 * 24 * 60 * 60 * 1000;
            label = 'always';
        } else {
            const hours = parseFloat(arg) || 8;
            if (hours <= 0 || hours > 24 * 365) return reply("❌ Hours must be between 1 and 8760, or use 'always'.");
            muteEnd = Date.now() + hours * 60 * 60 * 1000;
            label = `${hours} hour${hours === 1 ? '' : 's'}`;
        }
        await client.chatModify({ mute: muteEnd }, jid);
        return reply(`🔇 Chat muted (${label}): ${jid}`);
    } catch (error) {
        console.error('mutechat error:', error);
        return reply(`❌ Failed: ${error.message}`);
    }
});

keith({
    pattern: "unmutechat",
    aliases: ["unmute"],
    category: "Owner",
    description: "Unmute this chat",
    filename: __filename
}, async (from, client, conText) => {
    const { q, reply, isSuperUser } = conText;
    if (!isSuperUser) return reply("❌ Owner Only Command!");
    try {
        const jid = targetChat(from, q);
        await client.chatModify({ mute: null }, jid);
        return reply(`🔊 Chat unmuted: ${jid}`);
    } catch (error) {
        console.error('unmutechat error:', error);
        return reply(`❌ Failed: ${error.message}`);
    }
});


// ── Folded in from Cmds/StatusMention.js (2026-12-01 reorganization into Keith's file list) ──
const {
  generateWAMessageFromContent,
  jidNormalizedUser,
  isJidGroup,
  isPnUser,
  isLidUser,
  delay
} = require('@whiskeysockets/baileys');

const isUserJid = (jid) => isPnUser(jid) || isLidUser(jid);
const { randomBytes } = require('crypto');

async function sendStatusMentions(client, content, jids) {
  const userJid = jidNormalizedUser(client.user.id);
  const allUsers = new Set([userJid]);

  for (const id of jids) {
    if (isJidGroup(id)) {
      const metadata = await client.groupMetadata(id).catch(() => null);
      if (metadata?.participants) {
        for (const p of metadata.participants) {
          allUsers.add(jidNormalizedUser(p.phoneNumber || p.pn || p.id));
        }
      }
    } else if (isUserJid(id)) {
      allUsers.add(jidNormalizedUser(id));
    }
  }

  const randomColor = () => '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');
  const isMedia = !!(content.image || content.video || content.audio);
  const isAudio = !!content.audio;
  const messageContent = { ...content };

  if (isMedia && !isAudio) {
    if (messageContent.text) {
      messageContent.caption = messageContent.text;
      delete messageContent.text;
    }
    delete messageContent.ptt;
    delete messageContent.font;
    delete messageContent.backgroundColor;
    delete messageContent.textColor;
  }
  if (isAudio) {
    delete messageContent.text;
    delete messageContent.caption;
    delete messageContent.font;
    delete messageContent.textColor;
  }

  const sendOptions = {
    statusJidList: Array.from(allUsers),
    additionalNodes: [{
      tag: 'meta',
      attrs: {},
      content: [{
        tag: 'mentioned_users',
        attrs: {},
        content: jids.map((jid) => ({ tag: 'to', attrs: { jid: jidNormalizedUser(jid) } }))
      }]
    }]
  };
  if (!isMedia) {
    sendOptions.font = content.font ?? Math.floor(Math.random() * 9);
    sendOptions.backgroundColor = content.backgroundColor || randomColor();
  }
  if (isAudio) {
    messageContent.ptt = typeof content.ptt === 'boolean' ? content.ptt : true;
    sendOptions.backgroundColor = content.backgroundColor || randomColor();
  }

  const msg = await client.sendMessage('status@broadcast', messageContent, sendOptions);
  if (!msg?.key) throw new Error('status post failed');

  for (const id of jids) {
    const normalizedId = jidNormalizedUser(id);
    const isPrivate = isUserJid(normalizedId);
    const type = isPrivate ? 'statusMentionMessage' : 'groupStatusMentionMessage';
    const mentionContent = {
      [type]: {
        message: {
          protocolMessage: {
            key: msg.key,
            type: 25
          }
        }
      },
      messageContextInfo: { messageSecret: randomBytes(32) }
    };
    const mentionMsg = generateWAMessageFromContent(normalizedId, mentionContent, { userJid: client.user.id });
    await client.relayMessage(normalizedId, mentionMsg.message, {
      messageId: mentionMsg.key.id,
      additionalNodes: [{
        tag: 'meta',
        attrs: isPrivate ? { is_status_mention: 'true' } : { is_group_status_mention: 'true' }
      }]
    });
    await delay(2000);
  }

  return msg;
}

keith({
  pattern: "statusmention",
  aliases: ["smention", "mentionstatus"],
  category: "Status",
  description: "Post a status that mentions a group (or a user)",
  filename: __filename
}, async (from, client, conText) => {
  const { q, mek, reply, isSuperUser, isGroup, quotedMsg } = conText;
  if (!isSuperUser) return reply("❌ Owner Only Command!");

  try {
    let targetJid = isGroup ? from : null;
    let caption = q?.trim() || '';

    const linkMatch = caption.match(/https:\/\/chat\.whatsapp\.com\/\S+/);
    if (linkMatch) {
      const code = new URL(linkMatch[0]).pathname.replace(/^\/+/, '');
      const info = await client.groupGetInviteInfo(code);
      if (!info?.id) return reply("❌ Could not resolve that group invite link.");
      targetJid = info.id;
      caption = caption.replace(linkMatch[0], '').trim();
    } else {
      const jidMatch = caption.match(/\d{6,}(-\d+)?@g\.us/);
      if (jidMatch) {
        targetJid = jidMatch[0];
        caption = caption.replace(jidMatch[0], '').trim();
      }
    }

    if (!targetJid) {
      return reply("📌 Use this inside a group, or pass a group JID / invite link.\nReply to a photo or video, or just type text for a text status.");
    }

    const mediaMsg = quotedMsg?.imageMessage ? quotedMsg
      : quotedMsg?.videoMessage ? quotedMsg
      : mek.message?.imageMessage ? mek.message
      : mek.message?.videoMessage ? mek.message
      : null;

    let content;
    if (mediaMsg?.imageMessage || mediaMsg?.videoMessage) {
      const type = mediaMsg.imageMessage ? 'imageMessage' : 'videoMessage';
      const buffer = await downloadMediaMessage(
        { message: { [type]: mediaMsg[type] } },
        'buffer',
        {},
        { reuploadRequest: client.updateMediaMessage, logger: console }
      );
      content = mediaMsg.imageMessage
        ? { image: buffer, caption: caption || mediaMsg.imageMessage.caption || '' }
        : { video: buffer, caption: caption || mediaMsg.videoMessage.caption || '' };
    } else if (caption) {
      content = { text: caption };
    } else {
      return reply("📌 Reply to a photo or video, or provide text for the status.");
    }

    await sendStatusMentions(client, content, [targetJid]);
    return reply("✅ Status posted with the group mentioned.");
  } catch (error) {
    console.error('statusmention error:', error);
    return reply(`❌ Failed: ${error.message}`);
  }
});


// ── Folded in from Cmds/Wallpaper.js (2026-12-01 reorganization into Keith's file list) ──
// Cmds/Wallpaper.js
// KEITH-MD - Shared chat wallpaper (custom background image)
// Ported from our ALICIAH AI bot (commands/settings/wallpaper.js + lib/chatThemes.js).
//
//   +wallpaper — reply to an image with this
//
// The image is uploaded as a 'chat-wallpaper-image' (HKDF info
// "Chat Wallpaper", upload path /mms/image) and then sent as a
// chatThemeSetting (type-34 protocol message). Delivery is the
// library's own relayMessage (see themeSend below): keithbaileys2's
// getMediaType returns 'chat_theme' for these messages, and
// relayMessage performs the full fan-out -- group sender-key
// distribution included -- that a hand-built sendNode cannot.
// Nothing is patched on disk: an earlier
// version rewrote messages-send.js in node_modules at load and then
// refused to send whenever it had "just patched", which trapped the
// theme command in a restart loop on hosts that reinstall
// node_modules. That disk patch is gone entirely.
// keithbaileys2 has no chatThemeSetting in its proto, so
// ProtocolMessage.encode is patched at runtime (in memory only) to
// hand-write field 30 (tag 242) after the normal encode.
//
// WhatsApp's own rule (not a bot gate): in a group where only admins
// can edit group info, the server drops the theme unless the bot is
// an admin. The command checks that and says so instead of claiming
// success. Ordering the bot is superuser-only, same gate as the other
// Owner commands (isSuperUser).

const baileys = require('@whiskeysockets/baileys');
const { proto } = baileys;
const fsSync = require('fs');

// ── Proto patch (field 30, tag 242) ──────────────────────────────
function patchProto(p) {
    const M = p && p.Message;
    if (!M || M.__keithThemePatched) return;
    const PM = M.ProtocolMessage;
    if (PM) {
        if (PM.Type && PM.Type.CHAT_THEME_SETTING == null) {
            PM.Type.CHAT_THEME_SETTING = 34;
            PM.Type[34] = 'CHAT_THEME_SETTING';
        }
        if (typeof PM.encode === 'function') {
            const prevPMEncode = PM.encode;
            PM.encode = function (message, writer) {
                const cts = message && message.chatThemeSetting;
                if (cts && Object.prototype.hasOwnProperty.call(message, 'chatThemeSetting')) delete message.chatThemeSetting;
                const w = prevPMEncode.call(this, message, writer);
                if (cts) {
                    message.chatThemeSetting = cts;
                    const sub = w.uint32(242).fork();
                    if (cts.settingTimestampMs != null) sub.uint32(8).int64(cts.settingTimestampMs);
                    if (cts.clearTheme) sub.uint32(16).bool(true);
                    if (cts.colorSchemeId) sub.uint32(26).string(cts.colorSchemeId);
                    if (cts.solidColor) {
                        const sc = sub.uint32(90).fork();
                        if (cts.solidColor.backgroundLightArgb != null) sc.uint32(13).fixed32(cts.solidColor.backgroundLightArgb >>> 0);
                        if (cts.solidColor.backgroundDarkArgb != null) sc.uint32(21).fixed32(cts.solidColor.backgroundDarkArgb >>> 0);
                        if (cts.solidColor.isDoodleEnabled != null) sc.uint32(24).bool(!!cts.solidColor.isDoodleEnabled);
                        sc.ldelim();
                    }
                    if (cts.customImage) {
                        const ci = sub.uint32(106).fork();
                        if (cts.customImage.directPath) ci.uint32(10).string(cts.customImage.directPath);
                        if (cts.customImage.mediaKey) ci.uint32(18).bytes(cts.customImage.mediaKey);
                        if (cts.customImage.fileEncSha256) ci.uint32(26).bytes(cts.customImage.fileEncSha256);
                        if (cts.customImage.fileSha256) ci.uint32(34).bytes(cts.customImage.fileSha256);
                        if (cts.customImage.dimLevel != null) ci.uint32(45).float(cts.customImage.dimLevel);
                        ci.ldelim();
                    }
                    sub.ldelim();
                }
                return w;
            };
        }
        if (typeof PM.fromObject === 'function') {
            const prevPMFromObj = PM.fromObject;
            PM.fromObject = function (object) {
                const msg = prevPMFromObj.call(this, object);
                if (object && object.chatThemeSetting) msg.chatThemeSetting = object.chatThemeSetting;
                return msg;
            };
        }
    }
    M.__keithThemePatched = true;
}

function ensurePatched() { try { patchProto(proto); } catch {} }

// ── Wallpaper mappings fix (HKDF + upload path) ───────────────────
function wallpaperFixMappings() {
    try {
        const _hk = baileys.MEDIA_HKDF_KEY_MAPPING;
        const _pm = baileys.MEDIA_PATH_MAP;
        if (_hk && _hk['chat-wallpaper-image'] == null) _hk['chat-wallpaper-image'] = 'Chat Wallpaper';
        if (_pm && _pm['chat-wallpaper-image'] == null) _pm['chat-wallpaper-image'] = '/mms/image';
    } catch {}
}

// ── Direct theme send (keithbaileys2, no disk patch needed) ─────
// keithbaileys2's base socket (lib/Socket/socket.js) returns
// signalRepository and sendNode, and every socket layer spreads that
// object upward, so both are available on the bot's client; its Utils
// (re-exported at the top level) provide generateMessageIDV2 and
// writeRandomPadMax16. A group theme can therefore be delivered
// exactly the way messages-send relays any group message: encode the
// type-34 protocol message (patchProto hand-writes the
// chatThemeSetting field 242 inside the protocolMessage field-98
// wrapper), pad it, sender-key encrypt it for the group, and sendNode
// it with mediatype 'chat_theme'. Returns true on success, false when
// the APIs are unavailable (the missing piece is logged, so a failure
// is diagnosable instead of silent). Sender-key ('skmsg') encryption
// is a group mechanism, so this only applies to group JIDs.
async function themeSendDirect(sock, jid, setting) {
    if (!jid || !String(jid).endsWith('@g.us')) return false;
    const sr = sock && sock.signalRepository;
    if (!sr || typeof sr.encryptGroupMessage !== 'function') { console.error('themeSendDirect unavailable: signalRepository.encryptGroupMessage missing'); return false; }
    if (typeof sock.sendNode !== 'function') { console.error('themeSendDirect unavailable: sendNode missing'); return false; }
    if (typeof baileys.generateMessageIDV2 !== 'function') { console.error('themeSendDirect unavailable: generateMessageIDV2 missing'); return false; }
    if (typeof baileys.writeRandomPadMax16 !== 'function') { console.error('themeSendDirect unavailable: writeRandomPadMax16 missing'); return false; }
    if (!proto || !proto.Message || typeof proto.Message.encode !== 'function') { console.error('themeSendDirect unavailable: proto.Message.encode missing'); return false; }

    ensurePatched();
    const fullSetting = Object.assign({ settingTimestampMs: Date.now() }, setting);
    const msgBytes = proto.Message.encode({
        protocolMessage: { type: 34, chatThemeSetting: fullSetting }
    }).finish();
    const data = baileys.writeRandomPadMax16(msgBytes);

    const creds = (sock.authState && sock.authState.creds) || {};
    const mePn = creds.me && creds.me.id;
    const meLid = creds.me && creds.me.lid;
    let addressingMode = 'lid';
    try {
        if (typeof sock.groupMetadata === 'function') {
            const meta = await sock.groupMetadata(jid);
            if (meta && meta.addressingMode) addressingMode = meta.addressingMode;
        }
    } catch {}
    const meId = addressingMode === 'lid' && meLid ? meLid : mePn;
    if (!meId) { console.error('themeSendDirect unavailable: no own id (me.id / me.lid) on the connection'); return false; }

    const { ciphertext } = await sr.encryptGroupMessage({ group: jid, data, meId });
    if (!ciphertext) return false;

    await sock.sendNode({
        tag: 'message',
        attrs: {
            to: jid,
            id: baileys.generateMessageIDV2(meId),
            type: 'media',
            addressing_mode: addressingMode
        },
        content: [{
            tag: 'enc',
            attrs: { v: '2', type: 'skmsg', mediatype: 'chat_theme' },
            content: ciphertext
        }]
    });
    return true;
}

// themeSendDirect1to1 -- the 1:1 counterpart of themeSendDirect.
// A private chat has no sender key, so the theme is encrypted per
// device exactly the way relayMessage fans out a 1:1 message --
// devices of the peer and of our own account (own devices get the
// deviceSentMessage-wrapped copy), sessions asserted first -- with
// ONE difference: the enc nodes are stamped mediatype 'chat_theme'
// through createParticipantNodes' extraAttrs, which is the marker
// that makes the receiving phone apply the setting instead of
// filing it as an ordinary message. relayMessage itself can never
// stamp it: its getMediaType only knows ordinary content types and
// returns '' for a protocol message. Returns true on success, false
// when the APIs are unavailable (the missing piece is logged).
async function themeSendDirect1to1(sock, jid, setting) {
    if (!jid || String(jid).endsWith('@g.us') || String(jid) === 'status@broadcast') return false;
    const sr = sock && sock.signalRepository;
    if (!sr || typeof sr.encryptMessage !== 'function') { console.error('themeSendDirect1to1 unavailable: signalRepository.encryptMessage missing'); return false; }
    if (typeof sock.sendNode !== 'function') { console.error('themeSendDirect1to1 unavailable: sendNode missing'); return false; }
    if (typeof sock.getUSyncDevices !== 'function') { console.error('themeSendDirect1to1 unavailable: getUSyncDevices missing'); return false; }
    if (typeof sock.assertSessions !== 'function') { console.error('themeSendDirect1to1 unavailable: assertSessions missing'); return false; }
    if (typeof sock.createParticipantNodes !== 'function') { console.error('themeSendDirect1to1 unavailable: createParticipantNodes missing'); return false; }
    if (typeof baileys.generateMessageIDV2 !== 'function') { console.error('themeSendDirect1to1 unavailable: generateMessageIDV2 missing'); return false; }
    if (typeof baileys.jidDecode !== 'function' || typeof baileys.jidEncode !== 'function') { console.error('themeSendDirect1to1 unavailable: jid helpers missing'); return false; }
    if (!proto || !proto.Message || typeof proto.Message.encode !== 'function') { console.error('themeSendDirect1to1 unavailable: proto.Message.encode missing'); return false; }

    ensurePatched();
    const message = {
        protocolMessage: { type: 34, chatThemeSetting: Object.assign({ settingTimestampMs: Date.now() }, setting) }
    };

    const creds = (sock.authState && sock.authState.creds) || {};
    const meId = creds.me && creds.me.id;
    const meLid = creds.me && creds.me.lid;
    if (!meId) { console.error('themeSendDirect1to1 unavailable: no own id (me.id) on the connection'); return false; }

    const isLid = String(jid).endsWith('@lid');
    const senderIdentity = isLid && meLid
        ? baileys.jidEncode(baileys.jidDecode(meLid).user, 'lid')
        : baileys.jidEncode(baileys.jidDecode(meId).user, 's.whatsapp.net');

    const devices = await sock.getUSyncDevices([senderIdentity, jid], true, false);
    const mePnUser = baileys.jidDecode(meId).user;
    const meLidUser = meLid ? baileys.jidDecode(meLid).user : null;
    const meRecipients = [];
    const otherRecipients = [];
    for (const d of devices || []) {
        const djid = d && d.jid;
        if (!djid) continue;
        if (djid === meId || (meLid && djid === meLid)) continue; // the exact sending device
        const isMe = d.user === mePnUser || (meLidUser && d.user === meLidUser);
        (isMe ? meRecipients : otherRecipients).push(djid);
    }
    const allRecipients = [...meRecipients, ...otherRecipients];
    if (!allRecipients.length) { console.error('themeSendDirect1to1: no recipient devices found for', jid); return false; }

    await sock.assertSessions(allRecipients);

    const extraAttrs = { mediatype: 'chat_theme' };
    const meMsg = { deviceSentMessage: { destinationJid: jid, message } };
    const [mePart, otherPart] = await Promise.all([
        sock.createParticipantNodes(meRecipients, meMsg, extraAttrs),
        sock.createParticipantNodes(otherRecipients, message, extraAttrs, meMsg)
    ]);
    const participants = [...(mePart.nodes || []), ...(otherPart.nodes || [])];
    if (!participants.length) { console.error('themeSendDirect1to1: encryption produced no participant nodes'); return false; }

    const stanza = {
        tag: 'message',
        attrs: {
            id: baileys.generateMessageIDV2(meId),
            to: jid,
            type: 'media'
        },
        content: [{
            tag: 'participants',
            attrs: {},
            content: participants
        }]
    };
    if ((mePart.shouldIncludeDeviceIdentity || otherPart.shouldIncludeDeviceIdentity)
        && typeof baileys.encodeSignedDeviceIdentity === 'function' && creds.account) {
        stanza.content.push({
            tag: 'device-identity',
            attrs: {},
            content: baileys.encodeSignedDeviceIdentity(creds.account, true)
        });
    }
    await sock.sendNode(stanza);
    return true;
}

// ── Send a theme setting ──────────────────────────────────────────
// Returns 'sent' | 'failed'. Delivery goes through the library's own
// relayMessage — the route every working theme implementation uses
// (the Toxic-MD fork's setChatTheme/setChatThemeColor and the
// custom-baileys themes module both relay this exact message with
// additionalAttributes type 'media'). relayMessage performs the
// full fan-out the hand-built sendNode paths skipped, above all
// handing the group's sender key out to the members' devices:
// without that distribution a group theme stanza is undecryptable
// on the other phones and is silently dropped, while the send
// still reported success. The mediatype 'chat_theme' stamp comes
// from keithbaileys2's getMediaType, which returns 'chat_theme'
// for a protocolMessage carrying a chatThemeSetting (keithbaileys2
// ac33e920, mirroring the fork); the runtime proto patch above
// supplies the chatThemeSetting field the library proto lacks.
// The hand-built themeSendDirect/themeSendDirect1to1 below are no
// longer used. If relayMessage is unavailable or throws, the user
// gets one clear failure message instead of a false success.
async function themeSend(sock, jid, setting, reply) {
    ensurePatched();
    if (!sock || typeof sock.relayMessage !== 'function') {
        if (reply) await reply('❌ Theme could not be delivered — relayMessage is unavailable on this connection, so nothing was applied. Please try again.');
        return 'failed';
    }
    try {
        await sock.relayMessage(
            jid,
            { protocolMessage: { type: 34, chatThemeSetting: Object.assign({ settingTimestampMs: Date.now() }, setting) } },
            { additionalAttributes: { type: 'media' } }
        );
        return 'sent';
    } catch (e) {
        console.error('Theme send failed:', e);
        if (reply) await reply('❌ Theme could not be delivered — the send failed on this connection, so nothing was applied. Please try again.');
        return 'failed';
    }
}

// ── Group admin rule (WhatsApp's own check, not ours) ─────────────
// In a group, WhatsApp discards a type-34 theme message unless the
// sender can edit group info: bot admin, or the group's "Edit group
// info" open to all participants (groupMetadata.restrict === false).
// There is NO bot-admin gate in this command — it runs regardless.
// This only tells the caller when the server is going to drop the
// message, so the command can say so honestly instead of claiming
// success. Fail-open: unknown metadata → allow.
function themeGroupBlocked({ isGroup, isBotAdmin, groupMetadata }) {
    if (!isGroup) return false;
    if (isBotAdmin) return false;
    if (!groupMetadata) return false;
    return groupMetadata.restrict === true;
}

function themeBlockedMessage() {
    return 'WhatsApp will drop this theme in this group — only admins can edit group info here, and the bot is not an admin. Make the bot an admin, or set the group\'s "Edit group info" to all participants, then run the command again. In a 1:1 chat, or a group where everyone can edit info, no admin is needed.';
}

ensurePatched();

// ── Command ───────────────────────────────────────────────────────
keith({
    pattern: "wallpaper",
    aliases: ["wall", "setwallpaper"],
    category: "Owner",
    description: "Set a custom chat wallpaper from a replied image",
    filename: __filename
}, async (from, client, conText) => {
    const { reply, react, isSuperUser, isGroup, isBotAdmin, groupInfo, quotedMsg, prefix } = conText;

    // Same gate as the other Owner commands.
    if (!isSuperUser) return reply("❌ Owner Only Command!");

    try {
        // Peel one ephemeral wrapper (disappearing-message chats).
        const qm = (quotedMsg && quotedMsg.ephemeralMessage && quotedMsg.ephemeralMessage.message) || quotedMsg;

        if (!qm || !qm.imageMessage) {
            return reply(
                '🖼️ *WALLPAPER* — custom background image for everyone in this chat\n\n' +
                `Reply to an image with \`${prefix || '+'}wallpaper\`\n\n` +
                'The image becomes the chat background for everyone in this chat.'
            );
        }

        // WhatsApp's own rule (not a bot gate): in a group where only
        // admins can edit group info, the server drops the theme
        // unless the bot is an admin. Say so before uploading.
        if (themeGroupBlocked({ isGroup, isBotAdmin, groupMetadata: groupInfo })) {
            if (react) await react('❌');
            return reply(themeBlockedMessage());
        }

        // downloadMediaMessage is read off the baileys module object
        // (not destructured) so tests can stub it.
        const buffer = await baileys.downloadMediaMessage(
            { message: { imageMessage: qm.imageMessage } },
            'buffer',
            {},
            { reuploadRequest: client.updateMediaMessage, logger: console }
        );
        if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
            if (react) await react('❌');
            return reply('❌ Could not download that image. Try again.');
        }

        wallpaperFixMappings();
        const enc = await baileys.encryptedStream(buffer, 'chat-wallpaper-image', { logger: console });
        let directPath = null;
        try {
            const up = await client.waUploadToServer(enc.encFilePath, { mediaType: 'chat-wallpaper-image', fileEncSha256B64: enc.fileEncSha256.toString('base64') });
            directPath = up && up.directPath;
        } finally {
            await fsSync.promises.unlink(enc.encFilePath).catch(() => {});
        }
        if (!directPath) {
            if (react) await react('❌');
            return reply('❌ Wallpaper upload failed — the server returned no directPath.');
        }

        const res = await themeSend(client, from, { customImage: { directPath, mediaKey: enc.mediaKey, fileEncSha256: enc.fileEncSha256, fileSha256: enc.fileSha256, dimLevel: 0 } }, reply);
        if (res !== 'sent') return;
        if (react) await react('✅');
        return reply('✅ Wallpaper set for everyone in this chat.');
    } catch (e) {
        console.error('Wallpaper error:', e);
        if (react) await react('❌');
        return reply('❌ Wallpaper failed: ' + (e && e.message ? e.message : String(e)));
    }
});

// ── Solid/scheme theme command ────────────────────────────────────
// Keep this beside wallpaper so both commands use the same type-34 relay
// implementation. WhatsApp expects ARGB integers, while users naturally enter
// CSS-style hex colors.
function colorToArgb(value) {
    const raw = String(value || '').trim().replace(/^#/, '');
    if (!/^(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw)) return undefined;
    const hex = raw.length === 6 ? `ff${raw}` : raw;
    return Number.parseInt(hex, 16) >>> 0;
}

// Named colour presets (hex, without '#'): `.theme pink`,
// `.theme solid pink` and `.theme solid #ff69b4` are equivalent.
const THEME_COLOR_PRESETS = {
    pink: 'ff69b4',
    blue: '1e90ff',
    purple: '9b59b6',
    black: '121212',
    green: '2ecc71',
    red: 'e74c3c',
    yellow: 'f1c40f',
    orange: 'e67e22',
    white: 'f5f6fa',
    grey: '7f8c8d',
    gray: '7f8c8d',
    gold: 'd4af37',
    teal: '008080',
    cyan: '00ffff',
    magenta: 'ff00ff',
    lime: 'a3e635',
    navy: '000080',
    maroon: '800000',
    olive: '808000',
    brown: '8b5a2b'
};

// Accepts a preset colour name or a hex value (with or without '#').
function resolveThemeColor(value) {
    if (value == null) return undefined;
    const key = String(value).trim().toLowerCase().replace(/^#/, '');
    if (Object.prototype.hasOwnProperty.call(THEME_COLOR_PRESETS, key)) {
        return colorToArgb(THEME_COLOR_PRESETS[key]);
    }
    return colorToArgb(value);
}

// ── Official preset themes (CHAT_THEMES) ──────────────────────────
// Keith's settheme snippet (from a Baileys fork that exports
// CHAT_THEMES and client.setChatTheme / setChatThemeColor /
// clearChatTheme): a preset theme changes BOTH the wallpaper and
// the chat/bubble colour together — it is not a solid colour and
// not a photo wallpaper. keithbaileys2 does NOT export CHAT_THEMES
// and has none of those three client methods (verified in its
// lib/index.js, lib/Socket/* on 2026-11-28), so:
//   * if a future Baileys provides them, this command uses them
//     exactly as Keith's snippet does;
//   * on current keithbaileys2, a preset is sent through the
//     existing type-34 themeSend as { colorSchemeId: preset },
//     the same field the `.theme scheme <id>` mode already used.
// The fallback list is Keith's, verbatim.
const CHAT_THEME_PRESETS_FALLBACK = [
    'Default-Blue@Minimal',
    'Default-Blue@Tonal@Minimal',
    'Emerald@Minimal',
    'Emerald@Tonal@Minimal',
    'Pink@Minimal',
    'Red@Minimal',
    'Royal-Blue@Minimal',
    'Tyrian-Purple@Minimal',
    'WhatsApp-Green@Minimal'
];

function getChatThemePresets() {
    try {
        const ct = baileys && baileys.CHAT_THEMES;
        if (Array.isArray(ct) && ct.length) return ct.slice();
    } catch {}
    return CHAT_THEME_PRESETS_FALLBACK.slice();
}

const normalizeThemeName = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function matchChatThemePreset(input) {
    const presets = getChatThemePresets();
    const wanted = normalizeThemeName(input);
    if (!wanted) return null;
    const exact = presets.find((preset) => normalizeThemeName(preset) === wanted);
    if (exact) return exact;
    const starts = presets.filter((preset) => normalizeThemeName(preset).startsWith(wanted));
    if (starts.length === 1) return starts[0];
    const contains = presets.filter((preset) => normalizeThemeName(preset).includes(wanted));
    if (contains.length === 1) return contains[0];
    return starts[0] || contains[0] || null;
}

function themeHelp(prefix) {
    const p = prefix || '.';
    return (
        '🎨 *CHAT THEME* — a colour theme WITH the WhatsApp doodle pattern, for everyone in this chat\n' +
        'This is not wallpaper: wallpaper is a photo/flat background, a theme is the colour + doodle overlay.\n\n' +
        '*Solid colour theme (doodle on by default):*\n' +
        `• \`${p}theme pink\` — a preset colour name, with doodles\n` +
        `• \`${p}theme #ff69b4\` — any hex colour, with doodles\n` +
        `• \`${p}theme solid blue\` — same, with the solid keyword, with doodles\n` +
        `• \`${p}theme solid blue navy\` — light colour + dark-mode colour, with doodles\n` +
        `• \`${p}theme solid blue navy nodoodle\` — flat colour only, no doodles (this is just a coloured wallpaper)\n\n` +
        '*Preset colours:* pink, blue, purple, black, green, red, yellow, orange, white, grey, gold, teal, cyan, magenta, lime, navy, maroon, olive, brown\n\n' +
        '*Official preset themes (wallpaper + bubble colour together):*\n' +
        `• \`${p}theme list\` — show all preset themes, numbered\n` +
        `• \`${p}theme preset 2\` — pick a preset by number\n` +
        `• \`${p}theme preset emerald\` — pick a preset by name\n` +
        `• \`${p}theme emerald\` / \`${p}theme 2\` — same, directly\n\n` +
        '*Other modes:*\n' +
        `• \`${p}theme scheme <id>\` — a WhatsApp colour-scheme id\n` +
        `• \`${p}theme clear\` (or \`${p}theme reset\`) — remove the theme\n\n` +
        '*Apply to another group:* add its JID or invite link, e.g.\n' +
        `• \`${p}theme preset emerald 1234567890@g.us\`\n` +
        `• \`${p}theme solid blue https://chat.whatsapp.com/...\`\n\n` +
        `For a photo background instead, reply to an image with \`${p}wallpaper\`.`
    );
}

keith({
    pattern: 'theme',
    aliases: ['settheme', 'chattheme'],
    category: 'Owner',
    description: 'Set or clear the chat theme',
    filename: __filename
}, async (from, client, conText) => {
    const { reply, react, isSuperUser, isGroup, isBotAdmin, groupInfo, q = '', prefix } = conText;
    if (!isSuperUser) return reply('❌ Owner Only Command!');

    // ── Optional target: another group, by JID or invite link ──
    // Keith's settheme snippet applies a theme to the current chat
    // OR to a group given as <digits>@g.us OR as a
    // chat.whatsapp.com invite link. Without a target, it is `from`.
    let targetJid = from;
    let rawText = String(q).trim();
    const jidMatch = rawText.match(/\d+@g\.us/);
    const linkMatch = rawText.match(/https?:\/\/chat\.whatsapp\.com\/[^\s]+/i);
    if (jidMatch) {
        targetJid = jidMatch[0];
        rawText = rawText.replace(jidMatch[0], '').trim();
    } else if (linkMatch) {
        try {
            if (typeof client.groupGetInviteInfo !== 'function') throw new Error('groupGetInviteInfo unavailable');
            const code = new URL(linkMatch[0]).pathname.replace(/^\/+/, '');
            const info = await client.groupGetInviteInfo(code);
            if (!info || !info.id) throw new Error('no group id in invite info');
            targetJid = info.id;
        } catch {
            if (react) await react('❌');
            return reply("❌ That group link didn't work. Check it and try again.");
        }
        rawText = rawText.replace(linkMatch[0], '').trim();
    }
    const targetNote = targetJid !== from ? `\n🎯 Target: ${targetJid}` : '';

    const args = rawText.split(/\s+/).filter(Boolean);
    let mode = String(args.shift() || 'help').toLowerCase();
    // Direct preset shortcut: `.theme 2`, `.theme Emerald@Minimal`,
    // or a preset name that is NOT also a solid colour name
    // (emerald, royal-blue, …). Colour names (pink, blue, …) keep
    // their existing solid meaning; use `.theme preset pink` to
    // force the Pink@Minimal preset.
    if (mode !== 'help' && mode !== 'list' && mode !== 'preset' && mode !== 'presets' &&
        mode !== 'clear' && mode !== 'reset' && mode !== 'default' &&
        mode !== 'scheme' && mode !== 'colorscheme' &&
        mode !== 'solid' && mode !== 'color' && mode !== 'colour') {
        const presets = getChatThemePresets();
        const byNumber = /^\d+$/.test(mode) ? presets[Number(mode) - 1] : null;
        const byName = !byNumber && resolveThemeColor(mode) === undefined ? matchChatThemePreset([mode, ...args].join(' ')) : null;
        if (byNumber || byName) {
            args.unshift(byNumber || byName);
            mode = 'preset';
        } else {
            args.unshift(mode);
            mode = 'solid';
        }
    }
    let setting;
    let presetName = null;
    let colourSetting = null;
    let successLabel = 'Chat theme updated for everyone in this chat.';

    if (mode === 'help') {
        return reply(themeHelp(prefix));
    } else if (mode === 'list' || mode === 'presets') {
        const presets = getChatThemePresets();
        const list = presets.map((preset, index) => `${index + 1}. ${preset}`).join('\n');
        return reply(
            `🎨 *CHAT THEME PRESETS*\n\n${list}\n\n` +
            `Pick by number: \`${prefix || '.'}theme preset 2\`\n` +
            `Or by name: \`${prefix || '.'}theme preset emerald\`\n` +
            `Colour: \`${prefix || '.'}theme color FF0000\`\n` +
            `Remove: \`${prefix || '.'}theme clear\``
        );
    } else if (mode === 'preset') {
        const presets = getChatThemePresets();
        const wanted = args.join(' ');
        presetName = (/^\d+$/.test(args[0] || '') ? presets[Number(args[0]) - 1] : null) || matchChatThemePreset(wanted);
        if (!presetName) return reply(`❌ Unknown theme. Use \`${prefix || '.'}theme list\` to see them.`);
        setting = { colorSchemeId: presetName };
        successLabel = `Chat theme set to *${presetName}* for everyone in this chat.`;
    } else if (mode === 'clear' || mode === 'reset' || mode === 'default') {
        setting = { clearTheme: true };
        successLabel = 'Chat theme cleared.';
    } else if (mode === 'scheme' || mode === 'colorscheme') {
        if (!args[0]) return reply(themeHelp(prefix));
        setting = { colorSchemeId: args[0] };
    } else if (mode === 'solid' || mode === 'color' || mode === 'colour') {
        const light = resolveThemeColor(args[0]);
        // Doodle is the defining feature of a WhatsApp chat THEME:
        // the colour PLUS the faint doodle pattern overlay.
        // The reference handler (group/theme.ts) defaults
        // isDoodleEnabled to true for every solid colour.
        // Making it opt-in only (previous code) turned `.theme`
        // into a flat coloured wallpaper — no doodles, no theme.
        // Now: doodle ON by default, OFF only on explicit
        // nodoodle / no-doodle / plain.
        const doodleOff = args.some(value => /^(nodoodle|no-doodle|plain)$/i.test(String(value)));
        const colourArgs = args.slice(1).filter(value => !/^(doodle|nodoodle|no-doodle|plain)$/i.test(String(value)));
        const darkArg = colourArgs[0];
        const dark = darkArg !== undefined ? resolveThemeColor(darkArg) : undefined;
        if (light === undefined || (darkArg !== undefined && dark === undefined)) {
            return reply(themeHelp(prefix));
        }
        colourSetting = {
            backgroundLightArgb: light,
            // A single colour must set BOTH backgrounds: WhatsApp
            // applies the light and dark backgrounds independently,
            // so omitting backgroundDarkArgb left dark-mode chats
            // unchanged and `.theme solid blue` looked like a no-op.
            // (The reference handler sets both to the chosen colour.)
            backgroundDarkArgb: dark !== undefined ? dark : light,
            isDoodleEnabled: !doodleOff
        };
        setting = { solidColor: colourSetting };
        successLabel = `Theme colour set${colourSetting.isDoodleEnabled ? ' with doodle' : ''}.`;
    } else {
        return reply(themeHelp(prefix));
    }

    // Native Baileys theme methods, when a Baileys that provides
    // them is in use (Keith's snippet requires them). Current
    // keithbaileys2 has none, so this is skipped there and the
    // type-34 themeSend below is used instead.
    const useNative = (presetName && typeof client.setChatTheme === 'function') ||
        (colourSetting && typeof client.setChatThemeColor === 'function') ||
        (setting && setting.clearTheme && typeof client.clearChatTheme === 'function');

    if (!useNative && targetJid === from && themeGroupBlocked({ isGroup, isBotAdmin, groupMetadata: groupInfo })) {
        if (react) await react('❌');
        return reply(themeBlockedMessage());
    }

    try {
        if (presetName && typeof client.setChatTheme === 'function') {
            await client.setChatTheme(targetJid, presetName);
        } else if (colourSetting && typeof client.setChatThemeColor === 'function') {
            await client.setChatThemeColor(targetJid, colourSetting);
        } else if (setting && setting.clearTheme && typeof client.clearChatTheme === 'function') {
            await client.clearChatTheme(targetJid);
        } else {
            const result = await themeSend(client, targetJid, setting, reply);
            if (result !== 'sent') return;
        }
        if (react) await react('✅');
        return reply(`✅ ${successLabel}${targetNote}`);
    } catch (error) {
        console.error('Theme error:', error);
        if (react) await react('❌');
        return reply('❌ Theme failed: ' + (error?.message || String(error)));
    }
});
