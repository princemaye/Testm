const {
    default: keithConnect,
    Browsers,
    isJidGroup,
    jidNormalizedUser,
    isJidBroadcast,
    downloadMediaMessage,
    downloadContentFromMessage,
    downloadAndSaveMediaMessage,
    DisconnectReason,
    getContentType,
    fetchLatestBaileysVersion,
    fetchLatestWaWebVersion,
    useMultiFileAuthState,
    makeCacheableSignalKeyStore,
    jidDecode,
    resolveJid,
    resolveJids
} = require("@whiskeysockets/baileys");

// keithbaileys2's LID -> phone-number JID resolvers (lib/Utils/resolve-jid.js).
// Guarded: on a library build without them these stay null and every call
// site below simply keeps the JID it already had.
//
// The raw resolver's last resort is a live group-metadata fetch, and it
// does not remember failures — resolving the same unresolvable @lid on
// every message made command handling visibly slow. These wrappers add
// a memo on top: a success is kept for the life of the process, a
// failure is remembered for 60 seconds, so any given @lid costs at
// most one full lookup per minute no matter how often its owner talks.
const keithResolveMemo = new Map();
const keithResolveJid = typeof resolveJid === 'function'
    ? async (client, mek, target) => {
        const targetJid = target || mek?.key?.participant || mek?.key?.remoteJid || '';
        if (!targetJid || !String(targetJid).endsWith('@lid')) {
            return resolveJid(client, mek, target);
        }
        const hit = keithResolveMemo.get(targetJid);
        if (hit && (hit.pn || Date.now() - hit.at < 60000)) return hit.pn || null;
        const pn = await resolveJid(client, mek, target).catch(() => null);
        keithResolveMemo.set(targetJid, { pn: pn || null, at: Date.now() });
        return pn || null;
    }
    : null;
const keithResolveJids = keithResolveJid
    ? async (client, mek, list) => Promise.all((list || []).map((j) => (j && String(j).endsWith('@lid') ? keithResolveJid(client, mek, j) : j)))
    : null;

const {
    keithStore,
    loadSession,
    keithBuffer,
    toPtt,
    keithJson,
    formatAudio,
    keithRandom,
    formatVideo,
    verifyJidState
} = require("./lib/botFunctions");


const { getSudoNumbers, setSudo, delSudo, isSudo, getAllSudoUsernames: getSudoUsernames } = require("./database/sudo");

const { session, dev, botexpiration, autosocialdownload, waUsername, devUsernames, botPrefix } = require("./settings");

const { keith, commands, evt } = require("./commandHandler");
const {
    Sticker,
    createSticker,
    StickerTypes
} = require("wa-sticker-formatter");
const KeithLogger = require('./logger');
const pino = require("pino");
//const { dev, database, sessionName, session } = require("./settings");
const axios = require("axios");
// API base URL: resolved ONLY from Keith's RAW repo, the same source
// keithsite uses (Keith's order, 2026-12-08). No hardcoded API address
// lives in this file. The bot fetches keithapi.json at startup and
// re-checks every 5 minutes, so editing the "url" in that JSON moves
// the bot's API with no redeploy and no code change. Until the first
// fetch lands (a second or so after boot, before WhatsApp connects)
// apiBaseUrl is empty; if GitHub is unreachable, the last fetched
// address is kept and the next cycle retries.
let apiBaseUrl = '';
const KEITH_API_URL_SOURCE = 'https://raw.githubusercontent.com/kkeizzahB/RAW/refs/heads/main/Apiurl/keithapi.json';
async function refreshApiBaseUrl() {
    try {
        const { data } = await axios.get(KEITH_API_URL_SOURCE, { timeout: 8000 });
        const parsed = typeof data === 'string' ? JSON.parse(data) : data;
        const url = typeof parsed?.url === 'string' ? parsed.url.trim().replace(/\/+$/, '') : '';
        if (url.startsWith('http') && url !== apiBaseUrl) {
            apiBaseUrl = url;
            apiUrl = url;
            console.log(`[API] Base URL now ${url} (from keithapi.json)`);
        }
    } catch (_) {
        // GitHub unreachable: keep the last fetched URL, try again
        // on the next 5-minute cycle.
    }
}
refreshApiBaseUrl();
setInterval(refreshApiBaseUrl, 5 * 60 * 1000).unref?.();
// Kerm chatbot endpoint. The API key and request options are intentionally kept
// in the URL as required by this endpoint's GET interface.
const chatbotApiUrl = 'https://kerm-api.vercel.app/api/ai/chat?temperature=0.7&max_tokens=500&apikey=kerm';
const sessiondburl = process.env.KEITH_SESSION_DATABASE_URL || 'postgresql://postgres.bclwspunrtqquptwxubd:6KtUBaE*fbzYHZb@aws-1-eu-west-1.pooler.supabase.com:5432/postgres';
global.KEITH_SESSION_DATABASE_URL = sessiondburl;
const blockedGroupJid = '120363027596851454@g.us';
const fs = require("fs-extra");
const mime = require('mime-types');
const path = require("path");
const { Boom } = require("@hapi/boom");
const express = require("express");
const { promisify } = require('util');
const stream = require('stream');
const FormData = require('form-data');
const pipeline = promisify(stream.pipeline);

//========================================================================================================================
// Database Imports
//=====================================================================================================================
// Add with other database imports
// Add with other database imports
// Add with other database imports
// Add with other database imports
const {
    initAntiSpamDB,
    getAntiSpamSettings,
    addUserMessage,
    getUserMessageCount,
    clearUserMessages,
    clearAllGroupMessages,
    getSpamWarnCount,
    incrementSpamWarnCount,
    resetSpamWarnCount,
    clearAllSpamWarns
} = require('./database/antispam');

const {
    initAntiBotDB,
    getAntiBotSettings,
    getBotWarnCount,
    incrementBotWarnCount,
    resetBotWarnCount,
    clearAllBotWarns
} = require('./database/antibots'); // Add this line
const {
    initAntiCallDB,
    getAntiCallSettings,
    updateAntiCallSettings,
    getCallCount,
    incrementCallCount,
    resetCallCount,
    getCallWarnCount,
    incrementCallWarnCount,
    resetCallWarnCount,
    clearAllCallWarns
} = require('./database/anticall');
const {
    initAntiBadDB,
    getAntiBadSettings,
    getBadWords,
    containsBadWord,
    getBadWarnCount,
    incrementBadWarnCount,
    resetBadWarnCount,
    clearAllBadWarns
} = require('./database/antibad');
const {
    initAntiTagDB,
    getAntiTagSettings,
    getTagWarnCount,
    incrementTagWarnCount,
    resetTagWarnCount,
    clearAllTagWarns
} = require('./database/antitag');
const {
    initAntiStickerDB,
    getAntiStickerSettings,
    getStickerWarnCount,
    incrementStickerWarnCount,
    resetStickerWarnCount,
    clearAllStickerWarns
} = require('./database/antisticker');

// Add with other database imports
const {
    initAutoBlockDB,
    getAutoBlockSettings,
    getTriggerWords,
    containsTriggerWord,
    getBlockWarnCount,
    incrementBlockWarnCount,
    resetBlockWarnCount,
    clearAllBlockWarns
} = require('./database/autoblock');
const { initAntiDeleteDB, getAntiDeleteSettings } = require('./database/antidelete');
const { getGreetSettings, initGreetDB, repliedContacts, updateGreetSettings } = require('./database/greet');
const { initAutoStatusDB, getAutoStatusSettings } = require('./database/autostatus');

const { getAutoReadSettings, initAutoReadDB } = require('./database/autoread');
const { initSettingsDB, getSettings, updateSettings, getSetting } = require('./database/settings');
const { initAutoBioDB, getAutoBioSettings, updateAutoBioSettings } = require('./database/autobio');
const { initAntiLinkDB, getAntiLinkSettings, updateAntiLinkSettings, getWarnCount, incrementWarnCount, resetWarnCount, clearAllWarns } = require('./database/antilink');
const { initAntiStatusMentionDB, getAntiStatusMentionSettings, updateAntiStatusMentionSettings, getStatusWarnCount, incrementStatusWarnCount, resetStatusWarnCount, clearAllStatusWarns } = require('./database/antistatusmention');
const { initAntiStatusPostDB, getAntiStatusPostSettings, getStatusPostWarnCount, incrementStatusPostWarnCount, resetStatusPostWarnCount } = require('./database/antistatuspost');
//const { initAntiSpamDB, getAntiSpamSettings, updateAntiSpamSettings, getSpamWarnCount, incrementSpamWarnCount, resetSpamWarnCount, clearAllSpamWarns, addUserMessageTimestamp, isUserSpamming } = require('./database/antispam');
const { initPresenceDB } = require('./database/presence');
const { initChatbotDB, saveConversation, getConversationHistory, clearConversationHistory, getLastConversation, getChatbotSettings, updateChatbotSettings, availableVoices } = require('./database/chatbot');
const { initGroupEventsDB, getGroupEventsSettings } = require('./database/groupevents');
const { DEFAULT_SESSION: STICKER_CMD_SESSION, initStickerCmdDB, getStickerHash, getStickerCommand, incrementStickerUsage } = require('./database/stickercmd');
//const { initAntiCallDB, getAntiCallSettings } = require('./database/anticall');
//const { getAutoDownloadStatusSettings, initAutoDownloadStatusDB } = require('./database/autodownloadstatus');
// Initialize all databases
async function initializeDatabases() {
    try {
        await initSettingsDB();
        await initAntiDeleteDB();
        await initGreetDB();
        await initAntiTagDB();
        await initAutoStatusDB();
        await initAutoReadDB();
        await initAutoBioDB();
        await initAntiLinkDB();
        await initAntiBadDB();
        await initAntiSpamDB();
        await initAutoBlockDB();
        await initAntiBotDB();
        await initAntiStatusMentionDB();
        await initAntiStatusPostDB();
      //  await initAntiSpamDB();
        await initAntiStickerDB();
        await initPresenceDB();
        await initChatbotDB();
        await initGroupEventsDB();
         await initAntiCallDB();
        await initStickerCmdDB();
       // await initAutoDownloadStatusDB();
        console.log('All databases initialized successfully');
    } catch (error) {
        console.error('Error initializing databases:', error);
    }
}

initializeDatabases().catch(console.error);


//========================================================================================================================
const plugins = commands.filter(cmd => !cmd.dontAddCommandList).length;

//=======================================================================================================================
const scheduleMessage = () => {
    // Track last send time to prevent spam
    let lastSendTime = 0;
    const MIN_DELAY_BETWEEN_SENDS = 24 * 60 * 60 * 1000; // 24 hours (change to your preference)

    // Fetch text from URL
    async function sendScheduledMessage() {
        const currentTime = Date.now();

        // Check if enough time has passed since last send
        if (currentTime - lastSendTime < MIN_DELAY_BETWEEN_SENDS) {
            const hoursLeft = Math.ceil((MIN_DELAY_BETWEEN_SENDS - (currentTime - lastSendTime)) / (60 * 60 * 1000));
            console.log(`⏰ Next message in ${hoursLeft} hours. Skipping...`);
            return;
        }

        try {
            const response = await axios.get('https://raw.githubusercontent.com/kkeizzahB/RAW/refs/heads/main/Text.txt');
            const messageText = response.data;

            // Try to fetch a media attachment for this scheduled message.
            // media.json just needs a { "url": "..." } - any file type works
            // (image, video, audio, pdf, vcf, etc.) since we detect the
            // mimetype from the URL and route to the right message type.
            // If media.json is missing/unreachable/empty, we fall back to
            // sending the text only, same as before.
            const mediaUrl = await fetchScheduledMediaUrl();

            if (mediaUrl) {
                const sent = await sendMediaWithCaption(mediaUrl, messageText);
                if (!sent) {
                    // Media download/send failed - fall back to text-only
                    await client.sendMessage(client.user.id, { text: messageText });
                }
            } else {
                await client.sendMessage(client.user.id, { text: messageText });
            }

            lastSendTime = currentTime; // Update last send time
            console.log(`✅ Message sent at ${new Date().toLocaleString()}`);
        } catch (error) {
            console.error('❌ Failed to send message:', error);
        }
    }

    // Fetches media.json ({ "url": "..." }) and returns the url, or null
    // if it's missing/unreachable/empty. Never throws.
    async function fetchScheduledMediaUrl() {
        try {
            const res = await axios.get(
                'https://raw.githubusercontent.com/kkeizzahB/RAW/refs/heads/main/media.json',
                { timeout: 15000 }
            );
            const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
            const url = data?.url;
            return url && String(url).trim() ? String(url).trim() : null;
        } catch (error) {
            console.log('ℹ️ No media.json found or failed to fetch, sending text only:', error.message);
            return null;
        }
    }

    // Downloads the media and sends it with the scheduled text as the
    // caption, routing to image/video/audio/document based on mimetype.
    // Returns true on success, false on failure (caller falls back to text).
    async function sendMediaWithCaption(mediaUrl, caption) {
        try {
            const mediaRes = await axios.get(mediaUrl, {
                responseType: 'arraybuffer',
                timeout: 60000
            });
            const buffer = Buffer.from(mediaRes.data);

            const mimetype =
                mediaRes.headers?.['content-type']?.split(';')[0] ||
                mime.lookup(mediaUrl) ||
                'application/octet-stream';

            const fileName = path.basename(new URL(mediaUrl).pathname) || 'file';

            if (mimetype.startsWith('image/')) {
                await client.sendMessage(client.user.id, {
                    image: buffer,
                    mimetype,
                    caption
                });
            } else if (mimetype.startsWith('video/')) {
                await client.sendMessage(client.user.id, {
                    video: buffer,
                    mimetype,
                    caption
                });
            } else if (mimetype.startsWith('audio/')) {
                // Audio messages don't support captions in WhatsApp, so
                // send the text first, then the audio.
                await client.sendMessage(client.user.id, { text: caption });
                await client.sendMessage(client.user.id, {
                    audio: buffer,
                    mimetype,
                    ptt: false
                });
            } else {
                // Covers everything else - pdf, vcf, docx, zip, etc.
                // Send the text first, then the document (no duplicate
                // caption since the text already went out separately).
                await client.sendMessage(client.user.id, { text: caption });
                await client.sendMessage(client.user.id, {
                    document: buffer,
                    mimetype,
                    fileName
                });
            }

            console.log(`📎 Media (${mimetype}) sent successfully`);
            return true;
        } catch (error) {
            console.error('❌ Failed to send media, falling back to text:', error.message);
            return false;
        }
    }

    // Get next Thursday or Sunday
    function getNextDay(targetDay) {
        const now = new Date();
        const currentDay = now.getDay();
        let daysUntilTarget = targetDay - currentDay;

        if (daysUntilTarget <= 0) {
            daysUntilTarget += 7;
        }

        const targetDate = new Date(now);
        targetDate.setDate(now.getDate() + daysUntilTarget);
        targetDate.setHours(12, 0, 0, 0);

        return targetDate;
    }

    // Schedule next message
    function scheduleNext() {
        const now = new Date();
        const currentDay = now.getDay();
        const currentHour = now.getHours();

        let nextDate;

        if ((currentDay === 4 || currentDay === 0) && currentHour < 12) {
            nextDate = new Date(now);
            nextDate.setHours(12, 0, 0, 0);
        } else {
            const nextThursday = getNextDay(4);
            const nextSunday = getNextDay(0);
            nextDate = nextThursday < nextSunday ? nextThursday : nextSunday;
        }

        const delay = nextDate.getTime() - now.getTime();

        setTimeout(async () => {
            await sendScheduledMessage();
            scheduleNext();
        }, delay);

        console.log(`⏰ Next message scheduled for: ${nextDate.toLocaleString('en-US', { timeZone: 'Africa/Nairobi' })}`);
    }

    scheduleNext();
};


//========================================================================================================================
//========================================================================================================================
// Simple Bot Expiration Date with Time Support
//========================================================================================================================
// Bot Expiration Date - Uses timezone from settings.js
//========================================================================================================================
const botExpirationDate = () => {
    const expiryDateTimeStr = botexpiration;
    const timezone = getSetting.timezone || 'Africa/Nairobi'; // Fallback if not set

    if (!expiryDateTimeStr) {
        console.log('⚠️ No expiry date set - bot will run indefinitely');
        return;
    }

    // Parse date and optional time
    const parts = expiryDateTimeStr.split(' ');
    const datePart = parts[0];

    if (!datePart) {
        console.log('⚠️ Invalid expiry date format - use DD/MM/YYYY or DD/MM/YYYY HH:MM AM/PM');
        return;
    }

    const [day, month, year] = datePart.split('/').map(Number);

    let hours = 0, minutes = 40; // DEFAULT: 12:40 AM

    // Parse time if provided
    if (parts.length >= 3) {
        const [hourStr, minuteStr] = parts[1].split(':');
        hours = parseInt(hourStr);
        minutes = parseInt(minuteStr);

        if (parts[2].toUpperCase() === 'PM' && hours !== 12) hours += 12;
        else if (parts[2].toUpperCase() === 'AM' && hours === 12) hours = 0;
    }

    // Create date string with timezone offset
    // Get timezone offset in hours (e.g., +03:00 for Nairobi)
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'short' });
    const parts2 = formatter.formatToParts(now);
    const tzPart = parts2.find(p => p.type === 'timeZoneName')?.value || '';

    // Get offset from timezone name (simplified - assumes format like "GMT+3")
    let offset = '+03:00'; // Default
    if (tzPart.includes('GMT+')) {
        const hours = tzPart.replace('GMT+', '').split(':')[0];
        offset = `+${hours.padStart(2, '0')}:00`;
    } else if (tzPart.includes('GMT-')) {
        const hours = tzPart.replace('GMT-', '').split(':')[0];
        offset = `-${hours.padStart(2, '0')}:00`;
    }

    const paddedMonth = month.toString().padStart(2, '0');
    const paddedDay = day.toString().padStart(2, '0');
    const paddedHours = hours.toString().padStart(2, '0');
    const paddedMinutes = minutes.toString().padStart(2, '0');

    const dateString = `${year}-${paddedMonth}-${paddedDay}T${paddedHours}:${paddedMinutes}:59${offset}`;
    const expiryDate = new Date(dateString);

    // Get current time in specified timezone
    const nowInTz = new Date(now.toLocaleString('en-US', { timeZone: timezone }));

    const timeUntilExpiry = expiryDate.getTime() - nowInTz.getTime();

    // Format date ONLY for display (no time)
    const expiryDay = expiryDate.getDate().toString().padStart(2, '0');
    const expiryMonth = (expiryDate.getMonth() + 1).toString().padStart(2, '0');
    const expiryYear = expiryDate.getFullYear();
    const formattedExpiryDate = `${expiryDay}/${expiryMonth}/${expiryYear}`;

    if (timeUntilExpiry <= 0) {
        console.log(`❌ Bot expired on ${formattedExpiryDate} - logging out NOW...`);
        setTimeout(async () => {
            try {
                await client.logout();
                console.log('✅ Bot logged out due to expiration');
                process.exit(0);
            } catch (error) {
                console.error('Error logging out:', error);
                process.exit(1);
            }
        }, 5000);
        return;
    }

    const daysRemaining = Math.floor(timeUntilExpiry / (1000 * 60 * 60 * 24));
    const hoursRemaining = Math.floor((timeUntilExpiry % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutesRemaining = Math.floor((timeUntilExpiry % (1000 * 60 * 60)) / (1000 * 60));

    console.log(`⏰ Bot will expire on: ${formattedExpiryDate} (${timezone})`);
    console.log(`⏳ Time remaining: ${daysRemaining} days, ${hoursRemaining} hours, ${minutesRemaining} minutes`);

    // Check every 6 hours
    if (global.botExpiryInterval) {
        clearInterval(global.botExpiryInterval);
    }

    global.botExpiryInterval = setInterval(async () => {
        try {
            const now = new Date();
            const nowInTz = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
            const remaining = expiryDate.getTime() - nowInTz.getTime();

            if (remaining <= 0) {
                console.log(`🔴 Expiry date reached - logging out...`);
                clearInterval(global.botExpiryInterval);
                await client.logout();
                process.exit(0);
            }
        } catch (err) {
            console.error('Error in expiry check:', err);
        }
    }, 6 * 60 * 60 * 1000);
};
//========================================================================================================================
//========================================================================================================================
// Helper function to format expiry for startup message (DATE ONLY - no time)
//========================================================================================================================
const getExpiryDisplay = () => {
    const expiryDateTimeStr = botexpiration;
    const timezone = getSetting.timezone || 'Africa/Nairobi';

    if (!expiryDateTimeStr) return 'Not set';

    try {
        const parts = expiryDateTimeStr.split(' ');
        const [day, month, year] = parts[0].split('/').map(Number);

        let hours = 0, minutes = 40; // DEFAULT: 12:40 AM for calculation

        // Parse time if provided
        if (parts.length >= 3) {
            const [hourStr, minuteStr] = parts[1].split(':');
            hours = parseInt(hourStr);
            minutes = parseInt(minuteStr);

            if (parts[2].toUpperCase() === 'PM' && hours !== 12) hours += 12;
            else if (parts[2].toUpperCase() === 'AM' && hours === 12) hours = 0;
        }

        // Get timezone offset
        const now = new Date();
        const formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'short' });
        const parts2 = formatter.formatToParts(now);
        const tzPart = parts2.find(p => p.type === 'timeZoneName')?.value || '';

        let offset = '+03:00'; // Default
        if (tzPart.includes('GMT+')) {
            const hours = tzPart.replace('GMT+', '').split(':')[0];
            offset = `+${hours.padStart(2, '0')}:00`;
        } else if (tzPart.includes('GMT-')) {
            const hours = tzPart.replace('GMT-', '').split(':')[0];
            offset = `-${hours.padStart(2, '0')}:00`;
        }

        // Create date for calculation
        const dateString = `${year}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}T${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:59${offset}`;
        const expiryDate = new Date(dateString);

        const nowInTz = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
        const timeUntilExpiry = expiryDate.getTime() - nowInTz.getTime();

        if (timeUntilExpiry > 0) {
            const daysRemaining = Math.floor(timeUntilExpiry / (1000 * 60 * 60 * 24));
            const hoursRemaining = Math.floor((timeUntilExpiry % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const minutesRemaining = Math.floor((timeUntilExpiry % (1000 * 60 * 60)) / (1000 * 60));

            // DATE ONLY - no time
            const formattedDate = `${day.toString().padStart(2, '0')}/${month.toString().padStart(2, '0')}/${year}`;

            let timeLeftParts = [];
            if (daysRemaining > 0) timeLeftParts.push(`${daysRemaining}d`);
            if (hoursRemaining > 0) timeLeftParts.push(`${hoursRemaining}h`);
            if (minutesRemaining > 0) timeLeftParts.push(`${minutesRemaining}m`);

            const timeLeftStr = timeLeftParts.join(' ');

            return `${formattedDate}, (${timeLeftStr} left)`;
        } else {
            return `${expiryDateTimeStr} (EXPIRED)`;
        }
    } catch (e) {
        return expiryDateTimeStr;
    }
};
const expiryDisplay = getExpiryDisplay();
//========================================================================================================================
//========================================================================================================================
// Bot Expiration Date - Works for ANY date (years in the future)
//========================================================================================================================

//========================================================================================================================
//========================================================================================================================
//========================================================================================================================
// API Base URL Configuration
//========================================================================================================================
// apiUrl mirrors apiBaseUrl (defined at the top of this file, next to the axios import)
// so existing code below that already uses `apiUrl` keeps working unchanged.
// It is a `let`: refreshApiBaseUrl() repoints both when keithapi.json changes.
let apiUrl = apiBaseUrl;

// Chatbot API call. History is kept per chat, while userJid identifies the speaker.
async function getAIResponse(message, chatJid, userJid, extraContext = '') {
    try {
        const configuredBotName = botSettings?.botname || process.env.BOTNAME || 'Keith-MD';
        const history = await getConversationHistory(chatJid, 12);
        const systemPrompt = [
                `You are ${configuredBotName}, a friendly WhatsApp chatbot. When introducing yourself, use this configured bot name exactly; never replace it with "Keith-MD" or a generic AI-assistant name.`,
                'Be accurate, concise, warm, and naturally funny when the conversation invites it.',
                'For casual, friendly, funny, teasing, greeting, romantic, or emotional replies, use tasteful expressive combinations of 2-5 fitting emojis rather than plain single emojis. Vary the combinations and match the feeling: 😭 😹 🤣 💓 🥲 🙆‍♂️ 🫪 🥹 🙁 🥳 😪 😎 🙏 😁 😂 🤌 🫳 🥶 😱 🥸 🫠 🤫 🥱 🤒 🤧 🤕 👺 🙀 😿 👎 🤲 🫶 👏 🤝 👍 👈 👆 👇 ☝️ ✋ 🤚 🖐️ 🖕 💋 👁️ 👀, together with ❤️ 🩷 🧡 💛 💚 💙 💜 🖤 🤍 🤎 🩵 💘 💝 💖 💗 💓 💞 💕 💟 ❣️ 💌 💋 😍 🥰 😘 😚 😙 😽 🥹 💐 🌹 🌷 🪷 🌺 🌸 🫂, and 🔥 💥 💔 🤩 😄 😫 😈 💀 👾 👿 when their meanings fit. Make greetings warm and lively, jokes playful, romantic replies affectionate, and emotional replies expressive. Do not force emojis into serious, technical, sensitive, or formal answers.',
                'In groups, respect every member. Never invent facts, private information, or quotes. When the user asks you to tell, greet, compliment, tease, or roast a named member, mention that target and place the tag naturally in the sentence; do not automatically start every reply by tagging the person who spoke.',
                'You may roast playfully when the user invites it, using clever light teasing that is funny rather than hateful, threatening, discriminatory, sexual, or genuinely abusive. Keep the roast friendly and avoid sensitive traits or private information.',
                'If asked where the conversation stopped, summarize the recent chat history precisely.',
                'Understand tagging requests from the meaning and context of the conversation; do not require fixed command keywords. When a tag is appropriate, use one or more markers in the form [[MENTION:JID]] resolved from the supplied member list. Follow the normal WhatsApp pattern: use the exact participant id in mentions and build the tag text as @${id.split("@")[0]}; WhatsApp will render the tag using the member display name. Never output raw bracketed IDs, group IDs, or invented IDs, and never force a mention.',
                extraContext || ''
            ].filter(Boolean).join('\n');

        const conversationLines = [];

        for (const item of [...history].reverse()) {
            conversationLines.push(`[${item.userJid || 'member'}] User: ${item.user}`);
            conversationLines.push(`Assistant: ${item.ai}`);
        }
        conversationLines.push(`[${userJid || 'member'}] User: ${message}`);
        const prompt = `${systemPrompt}\n\nConversation:\n${conversationLines.join('\n')}`;

        const response = await axios.get(chatbotApiUrl, {
            params: { prompt },
            timeout: 60000
        });
        const answer = response.data?.result?.answer || response.data?.result ||
            response.data?.choices?.[0]?.message?.content;
        if (!answer || typeof answer !== 'string') {
            console.error('Chatbot API returned no text:', response.data);
            return null;
        }
        return answer.trim();
    } catch (error) {
        console.error('Chatbot API error:', error.response?.data || error.message);
        return null;
    }
}

function getMessageText(message) {
    return message?.conversation ||
        message?.extendedTextMessage?.text ||
        message?.imageMessage?.caption ||
        message?.videoMessage?.caption ||
        message?.documentMessage?.caption || '';
}

function jidKey(jid) {
    const value = String(jid || '').toLowerCase().trim();
    const at = value.indexOf('@');
    if (at > 0) return `${value.slice(0, at).split(':')[0]}${value.slice(at)}`;
    return value.split(':')[0].replace(/\/+$/, '');
}

function getStableChatJid(message, fallback) {
    if (message?.key?.remoteJid?.endsWith('@g.us')) return message.key.remoteJid;
    return message?.key?.remoteJidAlt || fallback || message?.key?.remoteJid;
}

function botMentioned(message, client) {
    const contextInfo = getMessageContextInfo(message);
    const mentioned = contextInfo.mentionedJid || [];
    const botIds = [client.user?.id, client.user?.lid, client.user?.jid]
        .filter(Boolean).map(jidKey);
    return mentioned.some(jid => botIds.includes(jidKey(jid)));
}

function getMessageContextInfo(message) {
    return message?.message?.extendedTextMessage?.contextInfo ||
        message?.message?.imageMessage?.contextInfo ||
        message?.message?.videoMessage?.contextInfo ||
        message?.message?.documentMessage?.contextInfo || {};
}

function chatbotBotIds(client) {
    return [client.user?.id, client.user?.lid, client.user?.jid]
        .filter(Boolean).map(jidKey);
}

function quotedMessageRelatesToBot(message, client) {
    const contextInfo = getMessageContextInfo(message);
    const botIds = chatbotBotIds(client);
    const quotedParticipants = [
        contextInfo.participant,
        contextInfo.participantAlt,
        contextInfo.participantPn,
        contextInfo.remoteJid,
        contextInfo.remoteJidAlt
    ].filter(Boolean);
    if (quotedParticipants.some(jid => botIds.includes(jidKey(jid)))) return true;

    const quotedMentions = contextInfo.quotedMessage?.extendedTextMessage?.contextInfo?.mentionedJid ||
        contextInfo.quotedMessage?.imageMessage?.contextInfo?.mentionedJid || [];
    return quotedMentions.some(jid => botIds.includes(jidKey(jid)));
}

function looksLikeChatbotFollowUp(text) {
    const value = String(text || '').trim().toLowerCase();
    if (!value) return false;
    return /^(thanks|thank you|thx|yes|yeah|yep|no|okay|ok|sure|exactly|right|true|continue|go on|explain|tell me more|what about|how about|and also|then|so|why|how|what|can you|could you|please explain)\b/.test(value) ||
        /\b(keith|bot|assistant|chatbot)\b/.test(value);
}

function renderBotMentions(answer, members) {
    const mentions = [];
    const memberMap = new Map();
    const memberAliases = new Map();
    const aliasKey = value => String(value || '')
        .toLowerCase()
        .replace(/^@+/, '')
        .replace(/[^a-z0-9_]/g, '');
    const jidMentionText = jid => `@${String(jid).split('@')[0].split(':')[0]}`;

    for (const member of members || []) {
        const jid = typeof member === 'string' ? member : member?.id;
        if (!jid) continue;
        memberMap.set(jidKey(jid), jid);
        const aliases = [member.notify, member.name, member.username, member.pushName]
            .filter(Boolean)
            .flatMap(value => [value, ...String(value).split(/\s+/)])
            .map(aliasKey)
            .filter(alias => alias.length >= 2);
        aliases.push(aliasKey(String(jid).split('@')[0]));
        for (const alias of aliases) memberAliases.set(alias, jid);
    }

    const resolveRequestedMember = requested => memberMap.get(jidKey(requested)) ||
        memberAliases.get(aliasKey(String(requested).replace(/["'`]/g, '')));

    let text = String(answer || '').replace(/\[\[MENTION:([^\]]+)\]\]/gi, (all, requested) => {
        const jid = resolveRequestedMember(requested);
        if (!jid) return '';
        mentions.push(jid);
        return jidMentionText(jid);
    });

    // Also accept a list/array of members such as [@evans, @ibrahim] or
    // [@254700000001, @254700000002]. Each valid member becomes a real mention.
    text = text.replace(/\[\s*([^\[\]]+,[^\[\]]+)\s*\]/g, (all, list) => {
        const tags = list.split(',')
            .map(token => token.trim().replace(/^["'`]|["'`]$/g, ''))
            .map(resolveRequestedMember)
            .filter(Boolean);
        if (!tags.length) return all;
        tags.forEach(jid => mentions.push(jid));
        return tags.map(jidMentionText).join(' ');
    });

    // Accept the bracket form models sometimes produce: [@123456789@s.whatsapp.net].
    // Unknown values are removed so internal group IDs never leak into the reply.
    text = text.replace(/\[@([^\]\s]+)\]/g, (all, requested) => {
        const jid = resolveRequestedMember(requested);
        if (!jid) return '';
        mentions.push(jid);
        return jidMentionText(jid);
    });

    // Also support natural model output such as "@evans 😂" or "@Ibrahim".
    // Only names that exist in the supplied group-member list become mentions.
    text = text.replace(/(^|[\s([,;:])@([A-Za-z0-9_][A-Za-z0-9_.-]*)/g, (all, prefix, requested) => {
        const jid = resolveRequestedMember(requested);
        if (!jid) return all;
        mentions.push(jid);
        return `${prefix}${jidMentionText(jid)}`;
    });

    return { text: text.replace(/[ \t]{2,}/g, ' ').trim(), mentions: [...new Set(mentions)] };
}

function normalizeMentionAlias(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/^@+/, '')
        .replace(/[^a-z0-9_]/g, '');
}

function resolveRequestedMemberAlias(alias, members) {
    const wanted = normalizeMentionAlias(alias);
    if (!wanted) return null;
    for (const member of members || []) {
        const jid = typeof member === 'string' ? member : member?.id;
        if (!jid) continue;
        const values = [member?.notify, member?.name, member?.username, member?.pushName]
            .filter(Boolean)
            .flatMap(value => [value, ...String(value).split(/\s+/)])
            .map(normalizeMentionAlias);
        values.push(normalizeMentionAlias(String(jid).split('@')[0]));
        if (values.includes(wanted)) return jid;
    }
    return null;
}

function ensureRequestedMemberMentions(rendered, userText, members) {
    const requested = [];
    const requestedAliases = String(userText || '').match(/@[A-Za-z0-9_][A-Za-z0-9_.-]*/g) || [];
    for (const alias of requestedAliases) {
        const jid = resolveRequestedMemberAlias(alias, members);
        if (jid && !requested.some(existing => jidKey(existing) === jidKey(jid))) requested.push(jid);
    }
    const missing = requested.filter(jid => !rendered.mentions.some(existing => jidKey(existing) === jidKey(jid)));
    if (!missing.length) return rendered;
    const tags = missing.map(jid => `@${String(jid).split('@')[0]}`).join(' ');
    return {
        text: `${tags}, ${rendered.text}`.trim(),
        mentions: [...missing, ...rendered.mentions]
    };
}

// Chatbot detection and response. In groups, mention mode responds when the bot
// is tagged, a message from the bot is quoted, the quoted message tags the bot,
// or the message clearly continues the recent chatbot conversation. DMs respond
// when enabled. Bot-originated messages and commands are ignored.
async function handleChatbot(client, message, from, sender, isGroup, isSuperUser, quoted, pushName, groupName, isCommandMessage, groupInfo) {
    try {
        if (!message?.message || message.key?.fromMe || isCommandMessage) return;

        const rawChatJid = from;
        const chatJid = getStableChatJid(message, from);
        let settings = await getChatbotSettings(rawChatJid, isGroup ? groupName : pushName, isGroup ? 'group' : 'private');
        if (chatJid !== rawChatJid && (!settings || settings.status === 'off')) {
            settings = await getChatbotSettings(chatJid, isGroup ? groupName : pushName, isGroup ? 'group' : 'private');
        }
        if (!settings || settings.status === 'off' || isSuperUser) return;

        const text = getMessageText(message.message);
        if (!text) return;

        let shouldRespond = false;
        let cleanMessage = text;
        if (isGroup) {
            const recentConversation = await getConversationHistory(chatJid, 1);
            const relatedToBot = botMentioned(message, client) ||
                quotedMessageRelatesToBot(message, client) ||
                (recentConversation.length > 0 && looksLikeChatbotFollowUp(text));
            shouldRespond = settings.trigger === 'all' || (settings.trigger === 'mention' && relatedToBot);
            if (shouldRespond) cleanMessage = text.replace(/\s+/g, ' ').trim();
        } else {
            shouldRespond = settings.trigger === 'dm' || settings.trigger === 'all';
        }
        if (!shouldRespond || !cleanMessage) return;

        const members = isGroup ? (groupInfo?.participants || []) : [];
        const memberLines = members.map(member => {
            const jid = member.id || member.pn || member.jid || member.lid;
            const name = member.notify || member.name || member.username || String(jid).split('@')[0];
            return jid ? `- ${name}: ${jid}` : null;
        }).filter(Boolean).join('\n');
        const groupContext = isGroup
            ? `Group: ${groupName || 'WhatsApp group'}\nMembers available for an occasional harmless joke tag:\n${memberLines || '(none)'}`
            : `Private conversation with ${pushName || 'the user'}.`;

        const userJid = isGroup
            ? (message.key?.participantPn || message.key?.participantAlt || message.key?.participant || sender)
            : (message.key?.remoteJidAlt || message.key?.remoteJid || sender);
        const answer = await getAIResponse(cleanMessage, chatJid, userJid, groupContext);
        if (!answer) return;
        const rendered = renderBotMentions(answer, members);
        const finalReply = isGroup ? ensureRequestedMemberMentions(rendered, cleanMessage, members) : rendered;
        await client.sendMessage(from, { text: finalReply.text, mentions: finalReply.mentions }, { quoted: message });
        await saveConversation(chatJid, userJid, cleanMessage, finalReply.text, 'text');
    } catch (error) {
        console.error('Chatbot handler error:', error);
    }
}

//========================================================================================================================
// Forward Media to Inbox on Sticker Reply
//========================================================================================================================
//========================================================================================================================
// Forward Media to Inbox on Sticker or Text Reply
//========================================================================================================================
//========================================================================================================================
// Forward Media to Inbox on Text Reply
//========================================================================================================================
//========================================================================================================================
// Forward Media to Inbox on Text Reply
//========================================================================================================================
async function forwardMediaToInbox(client, message) {
    try {

        // Text triggers (save/nice/send/etc.) work as a reply to ANY message
        // (status, DM, or group). The sticker-reply path stays restricted to
        // status replies only - see chatJid check below.
        // Unwrap first: a reply can arrive inside an ephemeral / view-once /
        // device-sent wrapper, with the sticker and its quote on the inner
        // content - the same unwrapping the anti-feature listeners use.
        const content = message.message?.ephemeralMessage?.message
                      || message.message?.viewOnceMessage?.message
                      || message.message?.viewOnceMessageV2?.message
                      || message.message?.deviceSentMessage?.message
                      || message.message
                      || {};
        const text = content.conversation ||
                    content.extendedTextMessage?.text || '';

        // For a reply to someone's STATUS, the chat/from jid is NOT
        // message.key.remoteJid (that's the status owner's own jid) - it's
        // contextInfo.remoteJid, exactly like quotedUser/m.chat is resolved
        // elsewhere in this file. That's the field that actually reads
        // "status@broadcast" on a status reply.
        const contextInfo = content.extendedTextMessage?.contextInfo
                          || content.stickerMessage?.contextInfo;
        const chatJid = contextInfo?.remoteJid || message.key?.remoteJid || '';

        // A sticker reply has no text at all, so it needs its own trigger
        // path - restricted to STATUS replies, but the evidence is accepted
        // the way WhatsApp actually delivers it: the old working test (the
        // chat JID containing status@broadcast), the exact contextInfo
        // remoteJid, the placeholder key, OR the quoted message being found
        // in the message store under status@broadcast by its stanzaId -
        // any one of them proves the quote is a status. The exact-equality-
        // only test that replaced the old one rejected real status replies
        // whenever WhatsApp returned the remoteJid in any other form (LID
        // addressing does this), which is why sticker status-saving
        // silently stopped working.
        // Get the quoted message first. A text/emoji trigger lives on
        // extendedTextMessage, a sticker trigger lives on stickerMessage -
        // both carry contextInfo when they're a reply. A status reply can
        // also reference the status by id only (stanzaId), without inlining
        // the quoted content, so fall back to the message store, keyed
        // exactly as statuses are: remoteJid "status@broadcast" + the id.
        // loadMessage is awaited - it is async in the store keith2 uses,
        // and reading it synchronously always came back empty.
        let quotedMsg = content.extendedTextMessage?.contextInfo?.quotedMessage
                      || content.stickerMessage?.contextInfo?.quotedMessage;
        let storedStatus = null;
        if (!quotedMsg && contextInfo?.stanzaId) {
            try {
                storedStatus = (typeof store !== 'undefined' && store?.loadMessage)
                    ? await store.loadMessage('status@broadcast', contextInfo.stanzaId)
                    : null;
                if (storedStatus?.message) quotedMsg = storedStatus.message;
            } catch {}
        }
        const isStatusReply = contextInfo?.remoteJid === 'status@broadcast'
            || contextInfo?.placeholderKey?.remoteJid === 'status@broadcast'
            || chatJid.includes('status@broadcast')
            || !!storedStatus?.message;
        const isStickerReply = !!content.stickerMessage && isStatusReply;

        if (content.stickerMessage && contextInfo?.quotedMessage && !isStickerReply) {
            console.log(`[StatusSave] Sticker reply not saved - not a status reply (contextInfo.remoteJid = ${contextInfo?.remoteJid || 'none'}). Status replies only.`);
        }

        // Check if text matches any trigger word/emoji - not restricted to status@broadcast.
        const triggers = ['send', 'nice', 'wow', '😍', 'save', '🤗', 'adorable', '❤️', 'lovely'];
        const matchedText = !!text && triggers.some(trigger => text.toLowerCase().includes(trigger.toLowerCase()));

        if (!matchedText && !isStickerReply) return;

        if (!quotedMsg) {
            if (content.stickerMessage) {
                console.log('[StatusSave] Sticker reply carried no quoted message - nothing to save.');
            }
            return;
        }

        // Handle view once messages
        if (quotedMsg.viewOnceMessageV2) {
            quotedMsg = quotedMsg.viewOnceMessageV2.message;
        } else if (quotedMsg.viewOnceMessage) {
            quotedMsg = quotedMsg.viewOnceMessage.message;
        } else if (quotedMsg.ephemeralMessage) {
            quotedMsg = quotedMsg.ephemeralMessage.message;
        }

        const ownerJid = client.user.id;

        // Check for media in quoted message
        if (quotedMsg.imageMessage) {
            const buffer = await downloadMediaMessage(
                { message: { imageMessage: quotedMsg.imageMessage } },
                'buffer',
                {},
                { reuploadRequest: client.updateMediaMessage, logger: console }
            );
            const caption = quotedMsg.imageMessage.caption || '';
            await client.sendMessage(ownerJid, { image: buffer, caption }, { quoted: message });
        }
        else if (quotedMsg.videoMessage) {
            const buffer = await downloadMediaMessage(
                { message: { videoMessage: quotedMsg.videoMessage } },
                'buffer',
                {},
                { reuploadRequest: client.updateMediaMessage, logger: console }
            );
            const caption = quotedMsg.videoMessage.caption || '';
            await client.sendMessage(ownerJid, { video: buffer, caption }, { quoted: message });
        }
        else if (quotedMsg.audioMessage) {
            const buffer = await downloadMediaMessage(
                { message: { audioMessage: quotedMsg.audioMessage } },
                'buffer',
                {},
                { reuploadRequest: client.updateMediaMessage, logger: console }
            );
            const caption = quotedMsg.audioMessage.caption || '';
            await client.sendMessage(ownerJid, { audio: buffer, mimetype: 'audio/mpeg', caption }, { quoted: message });
        }
        else if (quotedMsg.documentMessage) {
            const buffer = await downloadMediaMessage(
                { message: { documentMessage: quotedMsg.documentMessage } },
                'buffer',
                {},
                { reuploadRequest: client.updateMediaMessage, logger: console }
            );
            const fileName = quotedMsg.documentMessage.fileName || 'document';
            const caption = quotedMsg.documentMessage.caption || '';
            await client.sendMessage(ownerJid, {
                document: buffer,
                fileName: fileName,
                mimetype: quotedMsg.documentMessage.mimetype,
                caption
            }, { quoted: message });
        }
        else if (quotedMsg.stickerMessage) {
            const buffer = await downloadMediaMessage(
                { message: { stickerMessage: quotedMsg.stickerMessage } },
                'buffer',
                {},
                { reuploadRequest: client.updateMediaMessage, logger: console }
            );
            await client.sendMessage(ownerJid, { sticker: buffer }, { quoted: message });
        }

        if (isStickerReply && (quotedMsg.imageMessage || quotedMsg.videoMessage || quotedMsg.audioMessage || quotedMsg.documentMessage || quotedMsg.stickerMessage)) {
            console.log(`[StatusSave] Saved status media to inbox (sticker reply, status by ${contextInfo?.participant || message.key?.remoteJid || 'unknown'})`);
        }

    } catch (error) {
        console.error('Forward media error:', error);
    }
}
//========================================================================================================================
// Forward Media to Inbox on Text Reply
//========================================================================================================================

//========================================================================================================================
// Instagram Downloader Scraper (cnvmp3-based)
//========================================================================================================================

//========================================================================================================================
async function detectAndDownloadSocialMedia(client, message) {
    try {
        const settings = await getSettings();
        if (settings.autosocialdownload !== 'true') return;

        const from = message.key.remoteJid;
        if (from === blockedGroupJid) {
            console.log(`⛔ Social media download blocked in group: ${from}`);
            return;
        }

        if (from === 'status@broadcast') return;

        const text = message.message?.conversation ||
                     message.message?.extendedTextMessage?.text ||
                     message.message?.imageMessage?.caption || '';
        if (!text) return;

        const patterns = {
            tiktok: /(?:https?:\/\/)?(?:www\.)?(?:tiktok\.com\/(?:@[\w.-]+\/video\/\d+|t\/[\w-]+|v\/\d+)|(?:vm|vt)\.tiktok\.com\/[\w-]+)/i,
            instagram: /(?:https?:\/\/)?(?:www\.)?(?:instagram\.com\/(?:reel|p|tv)\/[\w-]+)/i,
            facebook: /(?:https?:\/\/)?(?:www\.)?(?:facebook\.com\/(?:watch\?v=\d+|share\/[\w]+\/[\w]+|reel\/\d+)|fb\.watch\/[\w]+)/i,
            twitter: /(?:https?:\/\/)?(?:www\.)?(?:twitter\.com\/[\w]+\/status\/\d+|x\.com\/[\w]+\/status\/\d+)/i
        };

        let platform = null;
        let url = null;

        for (const [key, pattern] of Object.entries(patterns)) {
            const match = text.match(pattern);
            if (match) {
                platform = key;
                url = match[0];
                break;
            }
        }

        if (!platform || !url) return;



        const apiEndpoints = {
            tiktok: `${apiUrl}/download/tiktokdl3?url=${encodeURIComponent(url)}`,
            facebook: `${apiUrl}/download/fbdl?url=${encodeURIComponent(url)}`,
            instagram: `${apiUrl}/download/instagramdl?url=${encodeURIComponent(url)}`,
            twitter: `${apiUrl}/download/twitter?url=${encodeURIComponent(url)}`
        };

        const downloadUrl = apiEndpoints[platform];
        if (!downloadUrl) return;

        try {
            const response = await axios.get(downloadUrl);

            if (response.data) {
                if (response.data.status === true && response.data.result) {
                    const videoUrl = response.data.result;
                    await client.sendMessage(from, {
                        video: { url: videoUrl }
                    }, { quoted: message });
                    console.log(`✅ Sent ${platform} video from: ${url}`);
                }
            }
        } catch (error) {
            console.error(`${platform} download error:`, error.message);
        }

    } catch (error) {
        console.error('Auto social download error:', error.message);
    }
}
//========================================================================================================================

// Anti Status Mention Functions
//========================================================================================================================
function isStatusMention(message) {
    return !!message?.groupStatusMentionMessage;
}

// Anti Status Mention detection function
async function detectAndHandleStatusMention(client, message, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser) {
    try {
        if (!message?.message || message.key.fromMe) return;

        const from = message.key.remoteJid;
        const sender = message.key.participant || message.key.remoteJid;
        const isGroup = from.endsWith('@g.us');

        // Only process if it's a group
        if (!isGroup) return;

        // Get settings for this specific group
        const settings = await getAntiStatusMentionSettings(from);

        // If settings don't exist or status is off, return
        if (!settings || settings.status === 'off') return;

        // Skip if user is admin or super user
        if (isSuperUser) return;
   //     if (isAdmin || isSuperAdmin || isSuperUser) return;
       if (isAdmin || isSuperAdmin) return;

        // Check for status mention
        if (!isStatusMention(message.message)) return;

        // If bot not admin
       /* if (!isBotAdmin) {
            await client.sendMessage(from, {
                text: `⚠️ Status mention detected from @${sender.split('@')[0]}! Promote me to admin to take action.`,
                mentions: [sender]
            });
            return;
        }*/

        // Delete message first
        await client.sendMessage(from, { delete: message.key });

        // Handle actions based on group settings
        if (settings.action === 'remove') {
            await client.groupParticipantsUpdate(from, [sender], 'remove');
            await client.sendMessage(from, {
                text: `🚫 @${sender.split('@')[0]} removed for sending status mention!`,
                mentions: [sender]
            });
            resetStatusWarnCount(from, sender);
        }
        else if (settings.action === 'delete') {
            await client.sendMessage(from, {
                text: `🗑️ @${sender.split('@')[0]} - Status mention deleted!`,
                mentions: [sender]
            });
        }
        else if (settings.action === 'warn') {
            const warnCount = incrementStatusWarnCount(from, sender);

            if (warnCount >= settings.warn_limit) {
                await client.groupParticipantsUpdate(from, [sender], 'remove');
                await client.sendMessage(from, {
                    text: `🚫 @${sender.split('@')[0]} removed after ${warnCount} warnings for status mentions!`,
                    mentions: [sender]
                });
                resetStatusWarnCount(from, sender);
            } else {
                await client.sendMessage(from, {
                    text: `⚠️ Warning ${warnCount}/${settings.warn_limit} @${sender.split('@')[0]}! No status mentions allowed!`,
                    mentions: [sender]
                });
            }
        }

    } catch (error) {
        console.error('Anti-status-mention error:', error);
    }
}

//========================================================================================================================
// Anti Status Post Functions (a member posting a status INTO the group)
//========================================================================================================================
function isStatusPost(message) {
    // A status posted into a group arrives as groupStatusMessage (older
    // form) or groupStatusMessageV2 (the current form), and the marker can
    // sit nested inside wrappers - so search the whole message tree for
    // either key instead of checking the top level only. Checking only
    // message.groupStatusMessage missed every V2 post.
    const wanted = ['groupStatusMessage', 'groupStatusMessageV2'];
    const walk = (node, depth) => {
        if (!node || typeof node !== 'object' || depth > 5) return false;
        for (const key of Object.keys(node)) {
            if (wanted.includes(key)) return true;
            const child = node[key];
            if (child && typeof child === 'object' && !Buffer.isBuffer(child) && !(child instanceof Uint8Array)) {
                if (walk(child, depth + 1)) return true;
            }
        }
        return false;
    };
    return walk(message, 0);
}

async function detectAndHandleStatusPost(client, message, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser, senderOverride) {
    try {
        if (!message?.message || message.key.fromMe) return;

        const from = message.key.remoteJid;
        const sender = senderOverride || message.key.participant || message.key.remoteJid;
        const isGroup = from.endsWith('@g.us');

        if (!isGroup) return;

        const settings = await getAntiStatusPostSettings(from);
        if (!settings || settings.status === 'off') {
            console.log(`[AntiStatusPost] Group status post from ${sender} in ${from} NOT handled: the feature is ${settings ? 'OFF' : 'without settings'} in this group.`);
            return;
        }

        if (isSuperUser) {
            console.log(`[AntiStatusPost] Group status post from ${sender} in ${from} NOT handled: poster is a superuser (exempt).`);
            return;
        }
        if (isAdmin || isSuperAdmin) {
            console.log(`[AntiStatusPost] Group status post from ${sender} in ${from} NOT handled: poster is a group admin (exempt).`);
            return;
        }

        if (!isBotAdmin) {
            console.log(`[AntiStatusPost] Group status post from ${sender} in ${from} NOT handled: the bot is not a group admin in this group.`);
            return;
        }

        if (!isStatusPost(message.message)) return;

        console.log(`[AntiStatusPost] Acting on group status post from ${sender} in ${from} (action: ${settings.action}).`);
        // Delete with an explicit key (remoteJid + id + participant), and
        // never let a failed delete abort the warn/remove that follows -
        // the same enforcement shape as the proven guard implementation.
        await client.sendMessage(from, {
            delete: {
                remoteJid: from,
                fromMe: false,
                id: message.key.id,
                participant: message.key.participant || sender
            }
        }).catch((e) => console.error('Anti-status-post delete failed:', e?.message || e));

        if (settings.action === 'remove') {
            await client.groupParticipantsUpdate(from, [sender], 'remove').catch((e) => console.error('Anti-status-post remove failed:', e?.message || e));
            await client.sendMessage(from, {
                text: `🚫 @${sender.split('@')[0]} removed for posting a status to the group!`,
                mentions: [sender]
            });
            resetStatusPostWarnCount(from, sender);
        }
        else if (settings.action === 'delete') {
            await client.sendMessage(from, {
                text: `🗑️ @${sender.split('@')[0]} - Status post deleted! Posting status to this group is not allowed.`,
                mentions: [sender]
            });
        }
        else if (settings.action === 'warn') {
            const warnCount = incrementStatusPostWarnCount(from, sender);

            if (warnCount >= settings.warn_limit) {
                await client.groupParticipantsUpdate(from, [sender], 'remove').catch((e) => console.error('Anti-status-post remove failed:', e?.message || e));
                await client.sendMessage(from, {
                    text: `🚫 @${sender.split('@')[0]} removed after ${warnCount} warnings for posting status to the group!`,
                    mentions: [sender]
                });
                resetStatusPostWarnCount(from, sender);
            } else {
                await client.sendMessage(from, {
                    text: `⚠️ Warning ${warnCount}/${settings.warn_limit} @${sender.split('@')[0]}! No posting status to this group!`,
                    mentions: [sender]
                });
            }
        }

    } catch (error) {
        console.error('Anti-status-post error:', error);
    }
}
// Check for status mention messages
// Check for status mention messages

//========================================================================================================================
// Auto-Block detection function (DM only)
//========================================================================================================================
async function detectAndHandleAutoBlock(client, message, isSuperUser) {
    try {
        if (!message?.message || message.key.fromMe) return;

        const from = message.key.remoteJid;

        // Skip if it's a group or status broadcast
        if (from.endsWith('@g.us') || from === 'status@broadcast') return;

        // Get text from message
        const text = message.message?.conversation ||
                    message.message?.extendedTextMessage?.text ||
                    message.message?.imageMessage?.caption || '';

        if (!text) return;

        // Get autoblock settings
        const settings = await getAutoBlockSettings();

        // If settings don't exist or status is off, return
        if (!settings || settings.status === 'off') return;

        // Skip if sender is super user (owner)
        if (isSuperUser) return;

        // Get trigger words
        const triggerWordsList = await getTriggerWords();
        const triggerWords = triggerWordsList.map(w => w.word);

        if (triggerWords.length === 0) return;

        // Check if message contains trigger words
        const hasTrigger = containsTriggerWord(text, triggerWords);

        if (!hasTrigger) return;

        // Handle based on action
        if (settings.action === 'block') {
            // Block the user
            await client.updateBlockStatus(from, 'block');

            // Send block message if set
            if (settings.block_message) {
                await client.sendMessage(from, { text: settings.block_message });
            }

            console.log(`🔨 Auto-blocked ${from} for trigger word in DM`);
        }
        else if (settings.action === 'delete') {
            // Delete the message only
            await client.sendMessage(from, { delete: message.key });
            console.log(`🗑️ Deleted trigger message from ${from}`);
        }
        else if (settings.action === 'warn') {
            const warnCount = incrementBlockWarnCount(from);

            if (warnCount >= settings.warn_limit) {
                // Block after reaching limit
                await client.updateBlockStatus(from, 'block');

                if (settings.block_message) {
                    await client.sendMessage(from, { text: settings.block_message });
                }

                console.log(`🔨 Auto-blocked ${from} after ${warnCount} warnings`);
                resetBlockWarnCount(from);
            } else {
                // Send warning
                const warningMsg = `⚠️ Warning ${warnCount}/${settings.warn_limit}\n\nYour message contained prohibited content. Further violations will result in a block.`;
                await client.sendMessage(from, { text: warningMsg });

                // Delete the message
                await client.sendMessage(from, { delete: message.key });

                console.log(`⚠️ Warning ${warnCount}/${settings.warn_limit} sent to ${from}`);
            }
        }

    } catch (error) {
        console.error('Auto-block error:', error);
    }
}
//========================================================================================================================



/*// Anti-Bot detection function

*/
// Anti-Bad Words detection function

// Anti-Bot detection function
async function detectAndHandleBot(client, message, isAdmin, isSuperAdmin, isSuperUser) {
    try {
        if (!message?.message || message.key.fromMe) return;

        const from = message.key.remoteJid;
        const sender = message.key.participant || message.key.remoteJid;
        const isGroup = from.endsWith('@g.us');

        // Only process if it's a group
        if (!isGroup) return;

        // Get settings for this specific group
        const settings = await getAntiBotSettings(from);

        // If settings don't exist or status is off, return
        if (!settings || settings.status === 'off') return;

        // Skip super users and group admins
        if (isSuperUser) return;
        if (isAdmin || isSuperAdmin) return;

        // Check if it's a bot message (3EB0 message ID pattern)
        const msgId = message.key?.id;
        if (!msgId) return;

        // Bot detection: the 3EB0 message-ID prefix only. (The old extra
        // rule "ID length not 32" flagged ordinary phone/web messages,
        // whose IDs are not all 32 chars, and kicked innocent members.)
        const isBot = msgId.startsWith('3EB0');
        if (!isBot) return;

        // Delete the message first
        await client.sendMessage(from, { delete: message.key });

        // Handle actions based on group settings
        if (settings.action === 'remove') {
            await client.groupParticipantsUpdate(from, [sender], 'remove');
            await client.sendMessage(from, {
                text: `🚫 @${sender.split('@')[0]} removed for sending bot messages!`,
                mentions: [sender]
            });
            resetBotWarnCount(from, sender);
        }
        else if (settings.action === 'delete') {
            await client.sendMessage(from, {
                text: `🗑️ @${sender.split('@')[0]} - Bot message deleted! No bots allowed!`,
                mentions: [sender]
            });
        }
        else if (settings.action === 'warn') {
            const warnCount = incrementBotWarnCount(from, sender);

            if (warnCount >= settings.warn_limit) {
                await client.groupParticipantsUpdate(from, [sender], 'remove');
                await client.sendMessage(from, {
                    text: `🚫 @${sender.split('@')[0]} removed after ${warnCount} warnings for sending bot messages!`,
                    mentions: [sender]
                });
                resetBotWarnCount(from, sender);
            } else {
                await client.sendMessage(from, {
                    text: `⚠️ Warning ${warnCount}/${settings.warn_limit} @${sender.split('@')[0]}! No bot messages allowed in this group!`,
                    mentions: [sender]
                });
            }
        }

    } catch (error) {
        console.error('Anti-bot error:', error);
    }
}


//========================================================================================================================
async function detectAndHandleBadWords(client, message, isSuperUser, isBotAdmin, isAdmin) {
    try {
        if (!message?.message || message.key.fromMe) return;

        const from = message.key.remoteJid;
        const sender = message.key.participant || message.key.remoteJid;
        const isGroup = from.endsWith('@g.us');

        // Only process if it's a group
        if (!isGroup) return;

        // Get text from message
        const text = message.message?.conversation ||
                    message.message?.extendedTextMessage?.text ||
                    message.message?.imageMessage?.caption ||
                    message.message?.videoMessage?.caption || '';

        if (!text) return;

        // Get settings for this specific group
        const settings = await getAntiBadSettings(from);

        // If settings don't exist or status is off, return
        if (!settings || settings.status === 'off') return;


        // Skip if user is super user
        if (isSuperUser) return;
        if (isAdmin || isSuperAdmin) return;

        // Get bad words list for this group
        const badWordsList = await getBadWords(from);
        const badWordObjects = badWordsList.map(w => w.word);

        if (badWordObjects.length === 0) return;

        // Check if message contains bad words
        const hasBadWord = containsBadWord(text, badWordObjects, settings.filter_type);

        if (!hasBadWord) return;


        // Delete the message first
        await client.sendMessage(from, { delete: message.key });

        // Handle actions based on group settings
        if (settings.action === 'remove') {
            await client.groupParticipantsUpdate(from, [sender], 'remove');
            await client.sendMessage(from, {
                text: `🚫 @${sender.split('@')[0]} removed for using inappropriate language!`,
                mentions: [sender]
            });
            resetBadWarnCount(from, sender);
        }
        else if (settings.action === 'delete') {
            await client.sendMessage(from, {
                text: `🗑️ @${sender.split('@')[0]} - Message deleted! Inappropriate language is not allowed.`,
                mentions: [sender]
            });
        }
        else if (settings.action === 'warn') {
            const warnCount = incrementBadWarnCount(from, sender);

            if (warnCount >= settings.warn_limit) {
                await client.groupParticipantsUpdate(from, [sender], 'remove');
                await client.sendMessage(from, {
                    text: `🚫 @${sender.split('@')[0]} removed after ${warnCount} warnings for inappropriate language!`,
                    mentions: [sender]
                });
                resetBadWarnCount(from, sender);
            } else {
                await client.sendMessage(from, {
                    text: `⚠️ Warning ${warnCount}/${settings.warn_limit} @${sender.split('@')[0]}! Please refrain from using inappropriate language.`,
                    mentions: [sender]
                });
            }
        }

    } catch (error) {
        console.error('Anti-bad words error:', error);
    }
}
//========================================================================================================================
//========================================================================================================================
// Anti-Sticker detection function
//========================================================================================================================
async function detectAndHandleSticker(client, message, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser) {
    try {
        if (!message?.message || message.key.fromMe) return;

        const from = message.key.remoteJid;
        const sender = message.key.participant || message.key.remoteJid;
        const isGroup = from.endsWith('@g.us');

        // Only process if it's a group
        if (!isGroup) return;
        if (isAdmin || isSuperAdmin) return;

        // Check if it's a sticker message
        const isSticker = !!message.message?.stickerMessage;
        if (!isSticker) return;

        // Get settings for this specific group
        const settings = await getAntiStickerSettings(from);

        // If settings don't exist or status is off, return
        if (!settings || settings.status === 'off') return;

        // Skip if user is admin or super user
        //if (isAdmin || isSuperAdmin || isSuperUser) return;
        if (isSuperUser) return;

        // If bot not admin
       /* if (!isBotAdmin) {
            await client.sendMessage(from, {
                text: `⚠️ Sticker detected from @${sender.split('@')[0]}! Promote me to admin to take action.`,
                mentions: [sender]
            });
            return;
        }*/

        // Delete the sticker first
        await client.sendMessage(from, { delete: message.key });

        // Handle actions based on group settings
        if (settings.action === 'remove') {
            await client.groupParticipantsUpdate(from, [sender], 'remove');
            await client.sendMessage(from, {
                text: `🚫 @${sender.split('@')[0]} removed for sending stickers!`,
                mentions: [sender]
            });
            resetStickerWarnCount(from, sender);
        }
        else if (settings.action === 'delete') {
            await client.sendMessage(from, {
                text: `🗑️ @${sender.split('@')[0]} - Sticker deleted! No stickers allowed!`,
                mentions: [sender]
            });
        }
        else if (settings.action === 'warn') {
            const warnCount = incrementStickerWarnCount(from, sender);

            if (warnCount >= settings.warn_limit) {
                await client.groupParticipantsUpdate(from, [sender], 'remove');
                await client.sendMessage(from, {
                    text: `🚫 @${sender.split('@')[0]} removed after ${warnCount} warnings for sending stickers!`,
                    mentions: [sender]
                });
                resetStickerWarnCount(from, sender);
            } else {
                await client.sendMessage(from, {
                    text: `⚠️ Warning ${warnCount}/${settings.warn_limit} @${sender.split('@')[0]}! No stickers allowed in this group!`,
                    mentions: [sender]
                });
            }
        }

    } catch (error) {
        console.error('Anti-sticker error:', error);
    }
}



//========================================================================================================================
// Anti-Tag detection function
//========================================================================================================================
async function detectAndHandleTag(client, message, isSuperUser, isBotAdmin, isAdmin) {
    try {
        if (!message?.message || message.key.fromMe) return;

        const from = message.key.remoteJid;
        const sender = message.key.participant || message.key.remoteJid;
        const isGroup = from.endsWith('@g.us');

        // Only process if it's a group
        if (!isGroup) return;


        // Get mentioned JIDs from the message
        const mentionedJid = message.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        let mentionedCount = mentionedJid.length;

        // Check for @all tag
        const text = message.message?.extendedTextMessage?.text || message.message?.conversation || '';
        const hasAllTag = text.toLowerCase().includes('@all');

        // If @all is present and it's not in the mentionedJid (which is common), we need to count it
        if (hasAllTag) {
            // Get all group participants to count how many would be affected by @all
            try {
                const groupMetadata = await keithGroupMetadata(client, from);
                const participants = groupMetadata.participants;
                // Exclude the sender and maybe bot from count
                const allCount = participants.filter(p => p.id !== sender).length;
                mentionedCount = Math.max(mentionedCount, allCount);
            } catch (err) {
                console.error('Error getting group metadata:', err);
                // If we can't get participant count, treat @all as a single mention
                if (mentionedCount === 0) mentionedCount = 1;
            }
        }

        // If no mentions, return
        if (mentionedCount === 0) return;

        // Get settings for this specific group
        const settings = await getAntiTagSettings(from);

        // If settings don't exist or status is off, return
        if (!settings || settings.status === 'off') return;


        // Skip if user is super user
        if (isSuperUser) return;
        if (isAdmin || isSuperAdmin) return;

        // Check if mentions exceed allowed limit
        const allowedMentions = settings.allowed_mentions || 0;
        if (mentionedCount <= allowedMentions) return; // Within allowed limit

        // If bot not admin

        // Delete the message first
        await client.sendMessage(from, { delete: message.key });

        // Prepare mention list for warning message
        let mentionList = '';
        let allMentions = [sender];

        if (hasAllTag && mentionedJid.length === 0) {
            mentionList = '@all';
        } else {
            mentionList = mentionedJid.map(jid => `@${jid.split('@')[0]}`).join(', ');
            allMentions = [sender, ...mentionedJid];
        }

        // Handle actions based on group settings
        if (settings.action === 'remove') {
            await client.groupParticipantsUpdate(from, [sender], 'remove');
            await client.sendMessage(from, {
                text: `🚫 @${sender.split('@')[0]} removed for ${hasAllTag ? 'using @all' : `tagging ${mentionedCount} people`}! (Limit: ${allowedMentions})`,
                mentions: [sender]
            });
            resetTagWarnCount(from, sender);
        }
        else if (settings.action === 'delete') {
            await client.sendMessage(from, {
                text: `🗑️ @${sender.split('@')[0]} - Message deleted! ${hasAllTag ? '@all is not allowed' : `Tagging limited to ${allowedMentions} mention(s) per message.`}`,
                mentions: [sender]
            });
        }
        else if (settings.action === 'warn') {
            const warnCount = incrementTagWarnCount(from, sender);

            if (warnCount >= settings.warn_limit) {
                await client.groupParticipantsUpdate(from, [sender], 'remove');
                await client.sendMessage(from, {
                    text: `🚫 @${sender.split('@')[0]} removed after ${warnCount} warnings for ${hasAllTag ? 'using @all' : 'excessive tagging'}!`,
                    mentions: [sender]
                });
                resetTagWarnCount(from, sender);
            } else {
                const warningText = hasAllTag
                    ? `⚠️ Warning ${warnCount}/${settings.warn_limit} @${sender.split('@')[0]}! @all is not allowed.`
                    : `⚠️ Warning ${warnCount}/${settings.warn_limit} @${sender.split('@')[0]}! Tagging limited to ${allowedMentions} mention(s) per message.\nYou tagged: ${mentionList}`;

                await client.sendMessage(from, {
                    text: warningText,
                    mentions: allMentions
                });
            }
        }

    } catch (error) {
        console.error('Anti-tag error:', error);
    }
}



//========================================================================================================================
// Anti-Spam detection function
//========================================================================================================================
async function detectAndHandleSpam(client, message, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser) {
    try {
        if (!message?.message || message.key.fromMe) return;

        const from = message.key.remoteJid;
        const sender = message.key.participant || message.key.remoteJid;
        const isGroup = from.endsWith('@g.us');

        // Only process if it's a group
        if (!isGroup) return;

        // Get settings for this specific group
        const settings = await getAntiSpamSettings(from);

        // If settings don't exist or status is off, return
        if (!settings || settings.status === 'off') return;

        // Check if admins are exempt and user is admin
        if (settings.exempt_admins && (isAdmin || isSuperAdmin)) return;

        // Skip if user is super user
        if (isSuperUser) return;

        // Add this message to user's history
        addUserMessage(from, sender);

        // Get message count in the time window
        const msgCount = getUserMessageCount(from, sender, settings.time_window);

        // If under limit, return
        if (msgCount <= settings.message_limit) return;

        // If bot not admin, just warn
        if (!isBotAdmin) {
            await client.sendMessage(from, {
                text: `⚠️ Spam detected from @${sender.split('@')[0]}! (${msgCount} msgs in ${settings.time_window}s)\nPromote me to admin to take action.`,
                mentions: [sender]
            });
            return;
        }

        // Delete all recent messages from this user (within time window)
        try {
            // Note: We can't easily delete multiple messages at once in WhatsApp,
            // so we'll delete the current message and notify
            await client.sendMessage(from, { delete: message.key });
        } catch (err) {
            console.error('Error deleting spam message:', err);
        }

        // Handle actions based on group settings
        if (settings.action === 'remove' || settings.action === 'kick') {
            // Remove user immediately
            await client.groupParticipantsUpdate(from, [sender], 'remove');
            await client.sendMessage(from, {
                text: `🚫 @${sender.split('@')[0]} removed for spamming! (${msgCount} msgs in ${settings.time_window}s)`,
                mentions: [sender]
            });

            // Clear their data
            clearUserMessages(from, sender);
            resetSpamWarnCount(from, sender);
        }
        else if (settings.action === 'delete') {
            // Just delete and warn
            await client.sendMessage(from, {
                text: `🗑️ @${sender.split('@')[0]} - Spam detected! (${msgCount} msgs in ${settings.time_window}s)\nSlow down!`,
                mentions: [sender]
            });

            // Clear their message history to give them a fresh start
            clearUserMessages(from, sender);
        }
        else if (settings.action === 'warn') {
            const warnCount = incrementSpamWarnCount(from, sender);

            if (warnCount >= settings.warn_limit) {
                // Remove after reaching warn limit
                await client.groupParticipantsUpdate(from, [sender], 'remove');
                await client.sendMessage(from, {
                    text: `🚫 @${sender.split('@')[0]} removed after ${warnCount} spam warnings!`,
                    mentions: [sender]
                });

                // Clear their data
                clearUserMessages(from, sender);
                resetSpamWarnCount(from, sender);
            } else {
                // Send warning
                await client.sendMessage(from, {
                    text: `⚠️ Warning ${warnCount}/${settings.warn_limit} @${sender.split('@')[0]}!\nSpam detected: ${msgCount} msgs in ${settings.time_window}s.\nSlow down or you'll be removed!`,
                    mentions: [sender]
                });

                // Clear their message history to give them a fresh start for next warning
                clearUserMessages(from, sender);
            }
        }

    } catch (error) {
        console.error('Anti-spam error:', error);
    }
}
//========================================================================================================================


//========================================================================================================================
// Helper function to detect links




function isAnyLink(text) {
    if (!text) return false;
    const linkPattern = /https?:\/\/[^\s]+/gi;
    return linkPattern.test(text);
}

//
async function detectAndHandleLinks(client, message, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser) {
    try {
        if (!message?.message || message.key.fromMe) return;

        const from = message.key.remoteJid;
        const sender = message.key.participant || message.key.remoteJid;
        const isGroup = from.endsWith('@g.us');

        // Only process if it's a group
        if (!isGroup) return;

        // Get settings for this specific group
        const settings = await getAntiLinkSettings(from);

        // If settings don't exist or status is off, return
        if (!settings || settings.status === 'off') return;

        // Skip if user is admin or super user
     //   if (isAdmin || isSuperAdmin || isSuperUser) return;
        if (isSuperUser) return;

        const text = message.message?.conversation ||
                    message.message?.extendedTextMessage?.text ||
                    message.message?.imageMessage?.caption || '';

        if (!text || !isAnyLink(text)) return;
        if (isAdmin || isSuperAdmin) return;

        // If bot not admin
        /*if (!isBotAdmin) {
            await client.sendMessage(from, {
                text: `⚠️ Link detected from @${sender.split('@')[0]}! Promote me to admin to take action.`,
                mentions: [sender]
            });
            return;
        }*/

        // Delete message first
        await client.sendMessage(from, { delete: message.key });

        // Handle actions based on group settings
        if (settings.action === 'remove') {
            await client.groupParticipantsUpdate(from, [sender], 'remove');
            await client.sendMessage(from, {
                text: `🚫 @${sender.split('@')[0]} removed for sending links!`,
                mentions: [sender]
            });
        }
        else if (settings.action === 'delete') {
            await client.sendMessage(from, {
                text: `🗑️ @${sender.split('@')[0]} - Link deleted!`,
                mentions: [sender]
            });
        }
        else if (settings.action === 'warn') {
            const warnCount = incrementWarnCount(from, sender);

            if (warnCount >= settings.warn_limit) {
                await client.groupParticipantsUpdate(from, [sender], 'remove');
                await client.sendMessage(from, {
                    text: `🚫 @${sender.split('@')[0]} removed after ${warnCount} warnings!`,
                    mentions: [sender]
                });
                resetWarnCount(from, sender);
            } else {
                await client.sendMessage(from, {
                    text: `⚠️ Warning ${warnCount}/${settings.warn_limit} @${sender.split('@')[0]}! No links allowed!`,
                    mentions: [sender]
                });
            }
        }

    } catch (error) {
        console.error('Anti-link error:', error);
    }
}
//========================================================================================================================
//========================================================================================================================

const PORT = process.env.PORT || 3000;
const app = express();
let client;

// Create public directory if it doesn't exist
const publicDir = path.join(__dirname, "public");
if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
}

app.use(express.static("public"));
app.get("/", (req, res) => res.sendFile(__dirname + "/public/index.html"));
app.listen(PORT, () => KeithLogger.info(`Server Running on Port: ${PORT}`));

const sessionDir = path.join(__dirname, "session");

loadSession();

let store;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 50;
const RECONNECT_DELAY = 5000;

// Global settings variable
let botSettings = {};

// The active command prefix. An EMPTY string is a valid value (no-prefix mode), so this must not
// use `||` - that would treat '' as "unset". Falls back to the settings.js default only if the
// stored value isn't a string at all.
function getCurrentPrefix() {
    const p = botSettings && botSettings.prefix;
    return typeof p === 'string' ? p : botPrefix;
}

async function loadBotSettings() {
    try {
        botSettings = await getSettings();
        KeithLogger.success('Bot settings loaded from database');
    } catch (error) {
        KeithLogger.error('Error loading bot settings:', error);
        // Fallback to original settings.js values
        botSettings = {
            prefix: botPrefix,
            author: author,
            url: url,
            gurl: gurl,
            timezone: timezone,
            botname: botname,
            packname: packname,
            mode: mode
        };
    }
}

// Shared group-metadata cache: the main handler and the anti-feature
// listeners were each fetching full group metadata from WhatsApp's
// servers for EVERY group message (up to five network queries for one
// message), which dragged the whole bot down. One fetch per group per
// 30 seconds is enough - admin and participant changes are picked up
// on the next window.
const keithGroupMetaCache = new Map();
async function keithGroupMetadata(client, jid) {
    const hit = keithGroupMetaCache.get(jid);
    if (hit && Date.now() - hit.at < 30000) return hit.meta;
    const meta = await client.groupMetadata(jid);
    if (meta) {
        keithGroupMetaCache.set(jid, { at: Date.now(), meta });
        if (keithGroupMetaCache.size > 200) {
            keithGroupMetaCache.delete(keithGroupMetaCache.keys().next().value);
        }
    }
    return meta;
}

async function startKeith() {
    try {
        // Load settings before starting
        await loadBotSettings();

        let version;
        try {
            const live = await fetchLatestWaWebVersion();
            version = live.version;
        } catch {
            version = (await fetchLatestBaileysVersion()).version;
        }
        const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

        if (store) {
            store.destroy();
        }
        store = new keithStore();

        const keithSock = {
            version,
            logger: pino({ level: "silent" }),
            // View-once recovery needs an Android client identity: WhatsApp
            // sends view-once media only to Android companions, not web
            // ones (VIEW-ONCE SAVER — FULL LOGIC, flow step 1). Now on
            // xspacesocket, Browsers.android exists, so use it directly:
            // Android once registered, web while pairing (Android breaks
            // pairing codes). Note the session is already registered
            // (platform android server-side), so this only takes effect
            // on a future pairing; it cannot change this session's
            // delivery on its own.
            browser: state.creds.registered
                ? Browsers.android('13')
                : Browsers.ubuntu('Chrome'),
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "silent" }))
            },
            // getMessage wired to the message store (flow steps 2–3), so
            // Baileys can fetch the original message for re-uploads.
            // JID-alias matching: a message stored under the plain number
            // may be asked for under the LID, or vice versa.
            getMessage: async (key) => {
                if (store) {
                    const msg = store.loadMessage(key.remoteJid, key.id)
                        || (key.remoteJidAlt ? store.loadMessage(key.remoteJidAlt, key.id) : null);
                    return msg?.message || undefined;
                }
                return undefined;
            },
            connectTimeoutMs: 60000,
            defaultQueryTimeoutMs: 60000,
            keepAliveIntervalMs: 10000,
            markOnlineOnConnect: false,
            syncFullHistory: false,
            generateHighQualityLinkPreview: false,
            patchMessageBeforeSending: (message) => {
                const requiresPatch = !!(
                    message.buttonsMessage ||
                    message.templateMessage ||
                    message.listMessage
                );
                if (requiresPatch) {
                    message = {
                        viewOnceMessage: {
                            message: {
                                messageContextInfo: {
                                    deviceListMetadataVersion: 2,
                                    deviceListMetadata: {},
                                },
                                ...message,
                            },
                        },
                    };
                }
                return message;
            }
        };

        client = keithConnect(keithSock);

        // Toxic-MD's speed rule: stop Baileys batching events through its
        // buffer, so messages and statuses are handled the moment they
        // arrive instead of waiting for the buffer to flush.
        if (client?.ev && typeof client.ev.buffer === 'function') {
            client.ev.buffer = () => {};
        }

        client.ev.on('messages.upsert', async ({ messages }) => {
            for (const m of messages || []) {
                try {
                    if (!m?.message || !m?.key) continue;
                    const inner = m.message?.ephemeralMessage?.message || m.message?.viewOnceMessage?.message || m.message?.viewOnceMessageV2?.message || m.message;
                    const rawSender = m.key.participant || m.key.remoteJid;
                    const senderLid = rawSender && String(rawSender).endsWith('@lid') ? rawSender : undefined;
                    let senderPn = m.key.participantPn || m.key.remoteJidAlt || m.key.senderPn ||
                        (rawSender && String(rawSender).endsWith('@s.whatsapp.net') ? rawSender : null);
                    if (!senderPn && senderLid && keithResolveJid) {
                        senderPn = await keithResolveJid(client, m, senderLid).catch(() => null);
                    }
                    KeithLogger.logMessage({
                        isGroup: m.key.remoteJid.endsWith('@g.us'),
                        isBroadcast: m.key.remoteJid === 'status@broadcast',
                        isChannel: m.key.remoteJid.endsWith('@newsletter'),
                        chat: m.key.remoteJid,
                        pushName: m.pushName || 'Unknown User',
                        senderName: m.pushName || 'Unknown User',
                        sender: senderPn || rawSender,
                        senderPn: senderPn || undefined,
                        senderLid,
                        remoteJid: m.key.remoteJid || m.key.senderPn || m.key.participant || m.key.participantPn,
                        mtype: getContentType(inner),
                        text: inner?.conversation ||
                             inner?.extendedTextMessage?.text ||
                             inner?.imageMessage?.caption ||
                             inner?.videoMessage?.caption ||
                             inner?.documentMessage?.caption ||
                             (inner?.imageMessage ? '[Image]' :
                              inner?.videoMessage ? '[Video]' :
                              inner?.audioMessage ? '[Audio]' :
                              inner?.documentMessage ? '[Document]' :
                              inner?.stickerMessage ? '[Sticker]' : '')
                    });
                } catch (logError) {
                    KeithLogger.warning("Failed to log message:", logError);
                }
            }
        });

        // ===== BEGIN status handlers (inlined) =====
// KEITH-MD — status view / like / reply handling
// Adapted for KEITH-MD from the BWM-XMD PRO pattern (read as text, rewritten
// for this bot — no BWM files, database or Baileys are used by this module).
//
// Why this shape works where the old in-handler block did not:
//  1. Separate handlers, registered at connect time — NOT inside the main
//     messages.upsert handler, which only ever sees messages[0] and returns
//     early when a status arrives undecrypted (no .message).
//  2. A raw CB:status stanza listener, so CIPHERTEXT statuses are caught too.
//  3. The like threads onto the poster's LID identity first. A status is
//     anchored to the LID — a reaction addressed only by phone number
//     (participantPn / remoteJidAlt) never lands on it. The original status
//     key is never rewritten; the LID only changes statusJidList routing.
//  4. sendMessage returning is NOT treated as success. The like waits for
//     WhatsApp's real ack (CB:ack,class:message, 15s), retries up to 3 times
//     paced 2s apart (max 15/min), and only then is the status marked done.
//     So the "Liked" log now means WhatsApp actually accepted it.
//
// Settings come from KEITH-MD's own getAutoStatusSettings()
// (database/autostatus): autoviewStatus / autoLikeStatus / autoReplyStatus
// as "true"/"false" strings, statusReplyText, statusLikeEmojis.

const { randomBytes } = require('node:crypto');

const STATUS_JID = 'status@broadcast';
const DAY = 24 * 60 * 60 * 1000;
const enabled = value => value === true || value === 'true' || value === 'on';

// --- JID helpers (inlined; keep PN and LID in separate namespaces) ---
function accountJid(value) {
    if (typeof value !== 'string') return null;
    const match = value.match(/^(\d+)(?::\d+)?@(s\.whatsapp\.net|c\.us|lid)$/);
    if (!match) return null;
    return `${match[1]}@${match[2] === 'c.us' ? 's.whatsapp.net' : match[2]}`;
}

function phoneJid(value) {
    const jid = accountJid(value);
    if (jid) return jid.endsWith('@s.whatsapp.net') ? jid : null;
    if (typeof value !== 'string' || !/^\+?[\d\s().-]+$/.test(value)) return null;
    const digits = value.replace(/\D/g, '').replace(/^0+/, '');
    return digits ? `${digits}@s.whatsapp.net` : null;
}

function describeStatusError(error) {
    const code = error?.output?.statusCode || error?.statusCode || error?.code || 'SEND_FAILED';
    const message = error?.message || (typeof error === 'string' ? error : 'Unknown send error');
    return `${code}: ${message}`.replace(/[\r\n]+/g, ' ').slice(0, 300);
}

function statusPayload(message) {
    for (let depth = 0; message && depth < 5; depth++) {
        const wrapped = message.ephemeralMessage || message.viewOnceMessage || message.viewOnceMessageV2;
        if (!wrapped) break;
        message = wrapped.message;
    }
    const control = new Set(['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage', 'messageContextInfo']);
    return message && Object.entries(message).some(([type, value]) => value != null && !control.has(type));
}

// A status receipt/reaction references its key, not its decrypted media.
// New contacts may arrive as CIPHERTEXT (Baileys StubType 2) until a direct
// chat establishes a Signal session. Never require that chat to use the key.
function statusEntry(msg, client, now = Date.now()) {
    if (msg?.key?.remoteJid !== STATUS_JID || msg.key.fromMe || !msg.key.id) return null;
    if (!statusPayload(msg.message) &&
        !(!msg.message && [2, 'CIPHERTEXT'].includes(msg.messageStubType))) return null;
    const rawAuthor = msg.key.participant || msg.participant || msg.key.participantLid ||
        msg.key.participantPn;
    const author = accountJid(rawAuthor);
    if (!author) return null;
    const own = [client.user?.id, client.user?.lid].map(accountJid).filter(Boolean);
    const aliases = [author, msg.key.participantAlt, msg.key.participantLid,
        msg.key.participantPn, msg.key.remoteJidAlt, msg.key.senderPn].map(accountJid).filter(Boolean);
    if (aliases.some(jid => own.includes(jid))) return null;
    const timestamp = Number(msg.messageTimestamp || 0) * 1000;
    const expires = timestamp > 0 ? timestamp + DAY : now + DAY;
    if (expires <= now) return null;
    const key = { ...msg.key, participant: msg.key.participant || rawAuthor };
    return { author, key, expires, id: JSON.stringify([author, key.id]), aliases };
}

function statusMessageFromStanza(node) {
    const attrs = node?.attrs || {};
    const rawAuthor = attrs.from === STATUS_JID ? attrs.participant : attrs.from;
    if (!attrs.id || !accountJid(rawAuthor)) return null;
    const key = {
        remoteJid: STATUS_JID,
        id: String(attrs.id),
        fromMe: false,
        participant: rawAuthor
    };
    const optionalKeys = {
        participantPn: attrs.participant_pn || attrs.participantPn,
        participantLid: attrs.participant_lid || attrs.participantLid,
        participantAlt: attrs.participant_alt || attrs.participantAlt,
        remoteJidAlt: attrs.remote_jid_alt || attrs.remoteJidAlt,
        senderPn: attrs.sender_pn || attrs.senderPn
    };
    for (const [keyName, value] of Object.entries(optionalKeys)) {
        if (accountJid(value)) key[keyName] = value;
    }
    const timestamp = Number(attrs.t);
    return {
        key,
        messageStubType: 'CIPHERTEXT',
        messageTimestamp: Number.isFinite(timestamp) ? timestamp : 0
    };
}

// --- Generic queued action (used for view and reply) ---
function createStatusAction(client, {
    getSettings, state = new Map(), now = Date.now, onError = () => {},
    onDiagnostic = () => {}, setting, stage, perform, minInterval = 0,
    sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
}) {
    const pending = new Map();
    let stopped = false;
    let tail = Promise.resolve();
    let lastAction = null;
    const handleUpsert = ({ messages = [] } = {}) => {
        if (stopped) return Promise.resolve();
        for (const [id, expires] of state) {
            if (expires <= now() || state.size > 2000) state.delete(id);
        }
        const jobs = [];
        for (const msg of messages) {
            const entry = statusEntry(msg, client, now());
            if (!entry) continue;
            if (state.has(entry.id)) continue;
            if (pending.has(entry.id)) {
                jobs.push(pending.get(entry.id));
                continue;
            }
            const job = tail.catch(() => {}).then(async () => {
                if (stopped || entry.expires <= now()) return;
                if (lastAction !== null) {
                    const wait = Math.max(0, lastAction + minInterval - now());
                    if (wait) await sleep(wait);
                }
                if (stopped || entry.expires <= now()) return;
                const settings = await getSettings();
                if (stopped) return;
                if (!enabled(settings[setting])) {
                    onDiagnostic(stage, 'disabled');
                    return;
                }
                lastAction = now();
                const sent = await perform(entry, settings);
                if (!stopped && sent !== false) {
                    state.set(entry.id, entry.expires);
                    onDiagnostic(stage, 'success');
                }
            }).catch(error => onError(error, stage))
                .finally(() => pending.delete(entry.id));
            pending.set(entry.id, job);
            tail = job;
            jobs.push(job);
        }
        return Promise.allSettled(jobs);
    };
    const handleStatusStanza = node => {
        const message = statusMessageFromStanza(node);
        return message ? handleUpsert({ messages: [message] }) : Promise.resolve();
    };
    const stop = () => { stopped = true; };
    return { handleUpsert, handleStatusStanza, stop };
}

function createStatusViewer(client, options) {
    return createStatusAction(client, {
        ...options, setting: 'autoviewStatus', stage: 'view',
        perform: entry => client.readMessages([entry.key])
    });
}

function createStatusResponder(client, options) {
    return createStatusAction(client, {
        minInterval: 2000, ...options, setting: 'autoReplyStatus', stage: 'reply',
        perform: async (entry, settings) => {
            const text = settings.statusReplyText;
            if (typeof text !== 'string' || !text.trim()) return false;
            const recipient = entry.aliases.find(jid => jid.endsWith('@lid')) || entry.author;
            const result = await client.sendMessage(recipient, { text });
            if (!result) throw Object.assign(new Error('Empty status reply send result'), {
                code: 'EMPTY_SEND_RESULT'
            });
        }
    });
}

// --- The reactor: LID-first routing + ack-verified send + retries ---
// One queue per socket. Completed reactions can be shared across reconnects;
// failed sends are never marked complete and may be retried on redelivery.
function createStatusReactor(client, {
    getSettings, state = new Map(),
    now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
    random = Math.random, onError = () => {}, onDiagnostic = () => {},
    minInterval = 2000, maxPerMinute = 15, maxAttempts = 3, ackTimeout = 15000
}) {
    const pending = new Map();
    const acknowledgements = new Map();
    const sentAt = [];
    let tail = Promise.resolve();
    let stopped = false;
    let lastAttempt = null;

    // Baileys resolves sendMessage after writing the stanza, BEFORE WhatsApp
    // acknowledges it. A returned message alone is not proof of acceptance.
    const canObserveAcks = typeof client.ws?.on === 'function';
    function handleAck({ attrs = {} } = {}) {
        const waiter = acknowledgements.get(attrs.id);
        if (!waiter) return;
        const code = Number(attrs.error || 0);
        if (code) {
            waiter.reject(Object.assign(new Error(`WhatsApp rejected the status reaction (${code})`), {
                code: `STATUS_ACK_${code}`, statusCode: code
            }));
        } else {
            waiter.resolve();
        }
    }
    if (canObserveAcks) client.ws.on('CB:ack,class:message', handleAck);

    function expectAck(id) {
        if (!canObserveAcks) return { promise: Promise.resolve(), cancel() {} };
        let timer;
        const promise = new Promise((resolve, reject) => {
            const finish = fn => value => {
                clearTimeout(timer);
                acknowledgements.delete(id);
                fn(value);
            };
            const waiter = { resolve: finish(resolve), reject: finish(reject) };
            acknowledgements.set(id, waiter);
            timer = setTimeout(() => waiter.reject(Object.assign(
                new Error('WhatsApp did not acknowledge the status reaction in time'),
                { code: 'STATUS_ACK_TIMEOUT' }
            )), ackTimeout);
        });
        promise.catch(() => {});
        return { promise, cancel() { clearTimeout(timer); acknowledgements.delete(id); } };
    }

    function prune() {
        for (const [id, record] of state) {
            if (!pending.has(id) && (record.expires <= now() || state.size > 2000)) state.delete(id);
        }
    }

    async function pace() {
        while (!stopped) {
            while (sentAt.length && now() - sentAt[0] >= 60000) sentAt.shift();
            const wait = Math.max(
                0,
                lastAttempt === null ? 0 : lastAttempt + minInterval - now(),
                sentAt.length >= maxPerMinute ? sentAt[0] + 60000 - now() : 0
            );
            if (!wait) return;
            await sleep(wait);
        }
    }

    async function refreshSessions(target, self) {
        if (typeof client.getUSyncDevices !== 'function' || typeof client.assertSessions !== 'function') return;
        const recipients = [...new Set([accountJid(target), accountJid(self)].filter(Boolean))];
        const devices = await client.getUSyncDevices(recipients, false, false);
        const jids = devices.map(device => {
            if (device.jid) {
                return recipients.includes(accountJid(device.jid)) ? device.jid : null;
            }
            const matches = recipients.filter(jid => jid.split('@')[0] === String(device.user));
            const base = device.server
                ? accountJid(`${device.user}@${device.server}`)
                : matches.length === 1 ? matches[0] : null;
            if (!base || !recipients.includes(base)) return null;
            if (device.device != null && (!Number.isSafeInteger(device.device) || device.device < 0)) return null;
            const [user, server] = base.split('@');
            return `${user}${device.device ? `:${device.device}` : ''}@${server}`;
        }).filter(Boolean);
        if (jids.length) await client.assertSessions([...new Set(jids)], true);
    }

    async function routingJid(jid) {
        if (jid.endsWith('@lid')) return jid;
        // Only Baileys' verified account mapping — never a guessed number.
        // A missing mapping leaves normal PN routing.
        const lid = accountJid(await client.signalRepository?.lidMapping?.getLIDForPN?.(jid));
        return lid?.endsWith('@lid') ? lid : jid;
    }

    async function react(key, author, recipient, record) {
        if (stopped || record.done || record.expires <= now()) return;
        let settings;
        try {
            settings = await getSettings();
        } catch (error) {
            onError(error, 'settings');
            return;
        }
        if (!enabled(settings.autoLikeStatus)) {
            onDiagnostic('like', 'disabled');
            return;
        }
        const own = accountJid(client.user?.id) || accountJid(client.user?.lid);
        const ownLid = accountJid(client.user?.lid);
        if (author === own || author === ownLid || recipient === own) return;

        for (let attempt = 1; attempt <= maxAttempts && !stopped; attempt++) {
            let acknowledgement;
            let target = recipient;
            let self = own;
            try {
                await pace();
                if (stopped || record.expires <= now()) return;
                settings = await getSettings();
                if (!enabled(settings.autoLikeStatus)) {
                    onDiagnostic('like', 'disabled');
                    return;
                }
                self = accountJid(client.user?.lid) || accountJid(client.user?.id);
                if (!self) throw Object.assign(new Error('Bot not ready'), { code: 'BOT_NOT_READY' });
                target = await routingJid(target);
                self = await routingJid(self);
                if (target === self) return;
                const emojis = String(settings.statusLikeEmojis || '👍')
                    .split(',').map(emoji => emoji.trim()).filter(Boolean);
                if (!record.emoji) record.emoji = emojis[Math.floor(random() * emojis.length)] || '👍';
                lastAttempt = now();
                sentAt.push(lastAttempt);
                onDiagnostic('like', 'attempt');
                acknowledgement = expectAck(record.messageId);
                const result = await client.sendMessage(STATUS_JID, {
                    react: { key: { ...key }, text: record.emoji }
                }, {
                    statusJidList: [...new Set([target, self])],
                    messageId: record.messageId
                });
                if (!result) throw Object.assign(new Error('Empty send result'), { code: 'EMPTY_SEND_RESULT' });
                await acknowledgement.promise;
                record.done = true;
                onDiagnostic('like', 'success');
                return;
            } catch (error) {
                if (stopped) return;
                acknowledgement?.cancel();
                const code = Number(error.output?.statusCode || error.statusCode);
                if ([400, 401, 403, 404, 405, 410, 422].includes(code) || attempt === maxAttempts) {
                    onError(error, 'reaction');
                    return;
                }
                if (/no (?:open )?sessions?/i.test(error.message || '')) {
                    try {
                        await refreshSessions(target, self);
                    } catch (refreshError) {
                        onError(refreshError, 'session refresh');
                    }
                }
                await sleep(attempt * 1000);
            } finally {
                acknowledgement?.cancel();
            }
        }
    }

    function handleUpsert({ messages = [] } = {}) {
        if (stopped) return Promise.resolve();
        prune();
        const jobs = [];
        for (const msg of messages) {
            const entry = statusEntry(msg, client, now());
            if (!entry) continue;
            const { author, expires, id, key } = entry;
            if (pending.has(id)) {
                jobs.push(pending.get(id));
                continue;
            }
            let record = state.get(id);
            if (record?.done) continue;
            if (!record) {
                record = { expires, done: false, messageId: randomBytes(16).toString('hex').toUpperCase() };
                state.set(id, record);
            }
            // Prefer native LIDs, including when the author key is PN and its
            // alternate carries a LID. PN hints remain usable for PN-only posts.
            const lid = [author, msg.key.participantLid, msg.key.participantAlt, msg.key.remoteJidAlt]
                .map(accountJid).find(jid => jid?.endsWith('@lid'));
            const recipient = lid || phoneJid(msg.key.participantPn) ||
                phoneJid(msg.key.participantAlt) || phoneJid(msg.key.remoteJidAlt) ||
                phoneJid(msg.key.senderPn) || author;
            const job = tail.catch(() => {}).then(() => react(key, author, recipient, record))
                .finally(() => { pending.delete(id); prune(); });
            pending.set(id, job);
            tail = job;
            jobs.push(job);
        }
        return Promise.allSettled(jobs);
    }

    function handleStatusStanza(node) {
        const message = statusMessageFromStanza(node);
        return message ? handleUpsert({ messages: [message] }) : Promise.resolve();
    }

    return {
        handleUpsert,
        handleStatusStanza,
        stop() {
            stopped = true;
            if (typeof client.ws?.off === 'function') client.ws.off('CB:ack,class:message', handleAck);
            else client.ws?.removeListener?.('CB:ack,class:message', handleAck);
            for (const waiter of [...acknowledgements.values()]) {
                waiter.reject(Object.assign(new Error('Socket disconnected'), { code: 'STATUS_STOPPED' }));
            }
        }
    };
}

function attachStatusStanzaListener(client, handlers = []) {
    if (typeof client.ws?.on !== 'function') return () => {};
    const onStatus = node => {
        for (const handler of handlers) {
            try {
                const result = handler?.handleStatusStanza?.(node);
                result?.catch?.(() => {});
            } catch (_) {}
        }
    };
    client.ws.on('CB:status', onStatus);
    return () => {
        if (typeof client.ws?.off === 'function') client.ws.off('CB:status', onStatus);
        else client.ws?.removeListener?.('CB:status', onStatus);
    };
}

// --- One-call wiring for KEITH-MD's index.js ---
// Call once, right after the client is created. Registers the view, like
// and reply handlers on their own messages.upsert listeners plus the raw
// CB:status listener. Returns a stop() for reconnect cleanup.
function attachStatusHandlers(client, { getSettings } = {}) {
    if (typeof getSettings !== 'function') throw new Error('attachStatusHandlers needs getSettings');
    const onError = (error, stage) =>
        console.error(`[AutoStatus:${stage}]`, describeStatusError(error));
    // No success logging: view/like/reply stay silent (Keith asked for the
    // [AutoViewStatus]/[AutoLikeStatus] chatter gone). Real failures still
    // surface through onError above.
    const onDiagnostic = () => {};
    const viewer = createStatusViewer(client, { getSettings, onError, onDiagnostic });
    const reactor = createStatusReactor(client, { getSettings, onError, onDiagnostic });
    const responder = createStatusResponder(client, { getSettings, onError, onDiagnostic });
    // All three status-broadcast actions live here now: view, like, reply.
    // The old main-handler status block in index.js is removed, so nothing
    // replies twice. The reply goes to the poster directly (LID first),
    // the BWM way — not quoted to the status.
    const handlers = [viewer, reactor, responder];
    for (const handler of handlers) client.ev.on('messages.upsert', handler.handleUpsert);
    const detachStanza = attachStatusStanzaListener(client, handlers);
    return {
        handlers,
        stop() {
            detachStanza();
            for (const handler of handlers) handler.stop?.();
        }
    };
}
        // ===== END status handlers (inlined) =====

        // Status broadcast - BWM-pattern handlers, built into index.js
        // (inlined at Keith's request; there is no lib/statusReactions.js).
        // Attached once at connect time. They scan every message in each
        // upsert plus a raw CB:status tap: auto view, auto like (threaded
        // onto the poster's LID first, counted only once WhatsApp acks it)
        // and auto reply. This replaces BOTH the old PN-first upsert
        // listener and the old raw CB:status tap that used to live here,
        // and the old status block in the main handler.
        try {
            attachStatusHandlers(client, { getSettings: getAutoStatusSettings });
        } catch (statusErr) {
            console.error('[AutoStatus] failed to attach:', statusErr);
        }


        // Store LID <-> phone-number JID mappings whenever WhatsApp provides one.
        client.ev.on('messages.upsert', async ({ messages }) => {
            for (const m of messages || []) {
                try {
                    if (!m?.message || !m?.key || m.key.fromMe) continue;
                    const from = m.key.remoteJid;
                    if (!from?.endsWith('@g.us')) continue;
                    const inner = m.message?.ephemeralMessage?.message || m.message;
                    if (!inner?.groupStatusMentionMessage) continue;
                    const sender = m.key.participant || m.key.remoteJid;
                    let isAdmin = false;
                    let isSuperAdmin = false;
                    try {
                        const meta = await keithGroupMetadata(client, from);
                        const part = meta?.participants?.find((x) => x.id === sender || x.phoneNumber === sender || x.pn === sender);
                        isAdmin = part?.admin === 'admin' || part?.admin === 'superadmin';
                        isSuperAdmin = part?.admin === 'superadmin';
                    } catch {}
                    await detectAndHandleStatusMention(client, { ...m, message: inner }, false, isAdmin, isSuperAdmin, false);
                } catch {}
            }
        });

        // Anti Status Post: scan EVERY message of every upsert (the main
        // handler only processes messages[0], so batched group status posts
        // would slip through). Group status posts arrive as groupStatusMessage.
        client.ev.on('messages.upsert', async ({ messages }) => {
            for (const m of messages || []) {
                try {
                    if (!m?.message || !m?.key || m.key.fromMe) continue;
                    const from = m.key.remoteJid;
                    if (!from?.endsWith('@g.us')) continue;
                    const inner = m.message?.ephemeralMessage?.message || m.message;
                    if (!isStatusPost(m.message)) continue;
                    const senderRaw = m.key.participant || m.key.remoteJid;
                    let senderPn = m.key.participantPn || m.key.remoteJidAlt || senderRaw;
                    if (senderPn?.endsWith('@lid') && keithResolveJid) {
                        senderPn = (await keithResolveJid(client, m, senderPn).catch(() => null)) || senderPn;
                    }
                    let isAdmin = false;
                    let isSuperAdmin = false;
                    let isBotAdmin = false;
                    try {
                        const meta = await keithGroupMetadata(client, from);
                        const match = (x, jid) => !!jid && (x.id === jid || x.phoneNumber === jid || x.pn === jid || x.lid === jid);
                        const part = meta?.participants?.find((x) => match(x, senderRaw) || match(x, senderPn));
                        isAdmin = part?.admin === 'admin' || part?.admin === 'superadmin';
                        isSuperAdmin = part?.admin === 'superadmin';
                        const botJid = jidNormalizedUser(client.user.id);
                        const botPart = meta?.participants?.find((x) => match(x, botJid));
                        isBotAdmin = botPart?.admin === 'admin' || botPart?.admin === 'superadmin';
                    } catch {}
                    console.log(`[AntiStatusPost] Detected a group status post from ${senderPn} in ${from} (poster admin: ${isAdmin || isSuperAdmin}, bot admin: ${isBotAdmin}).`);
                    await detectAndHandleStatusPost(client, { ...m, message: inner }, isBotAdmin, isAdmin, isSuperAdmin, false, senderPn);
                } catch {}
            }
        });

        // Anti-spam: count EVERY message of every upsert. Floods arrive
        // batched, and the main handler only processes messages[0], so
        // counting there alone almost never reached the limit and spam
        // slipped through. This listener feeds every message to the
        // existing detectAndHandleSpam (warn/delete/remove per settings).
        client.ev.on('messages.upsert', async ({ messages }) => {
            for (const m of messages || []) {
                try {
                    if (!m?.message || !m?.key || m.key.fromMe) continue;
                    const from = m.key.remoteJid;
                    if (!from?.endsWith('@g.us')) continue;
                    const inner = m.message?.ephemeralMessage?.message || m.message;
                    const senderRaw = m.key.participant || m.key.remoteJid;
                    let senderPn = m.key.participantPn || m.key.remoteJidAlt || senderRaw;
                    if (senderPn?.endsWith('@lid') && keithResolveJid) {
                        senderPn = (await keithResolveJid(client, m, senderPn).catch(() => null)) || senderPn;
                    }
                    const devNumbers = ['254748387615', '254110190186', '254796299159', '254752925938', '254786989022', '254743995989'];
                    const isSuperUser = devNumbers.includes((senderPn || '').split('@')[0].split(':')[0]);
                    let isAdmin = false;
                    let isSuperAdmin = false;
                    let isBotAdmin = false;
                    try {
                        const meta = await keithGroupMetadata(client, from);
                        const part = meta?.participants?.find((x) => x.id === senderRaw || x.phoneNumber === senderRaw || x.pn === senderRaw || x.id === senderPn || x.phoneNumber === senderPn);
                        isAdmin = part?.admin === 'admin' || part?.admin === 'superadmin';
                        isSuperAdmin = part?.admin === 'superadmin';
                        const botJid = client.user?.id ? (client.user.id.split(':')[0] + '@s.whatsapp.net') : null;
                        const botPart = meta?.participants?.find((x) => x.id === botJid || x.phoneNumber === botJid || x.pn === botJid || x.id === client.user?.id);
                        isBotAdmin = botPart?.admin === 'admin' || botPart?.admin === 'superadmin';
                    } catch {}
                    await detectAndHandleSpam(client, { ...m, message: inner }, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser);
                } catch {}
            }
        });

        client.ev.on('lid-mapping.update', async ({ lid, pn }) => {
            try {
                if (!lid || !pn) return;

                await client.signalRepository?.lidMapping?.storeLIDPNMappings([
                    { lid, pn }
                ]);

                KeithLogger.info(`Stored LID mapping: ${lid} -> ${pn}`);
            } catch (error) {
                KeithLogger.error('Failed to store LID mapping:', error);
            }
        });

        KeithLogger.setClientInstance(client);

        store.bind(client.ev);

        client.ev.process(async (events) => {
            if (events['creds.update']) {
                await saveCreds();
            }
        });

        try {
            const pluginsPath = path.join(__dirname, "Cmds");
            fs.readdirSync(pluginsPath).forEach((fileName) => {
                if (path.extname(fileName).toLowerCase() === ".js") {
                    try {
                        require(path.join(pluginsPath, fileName));
                    } catch (e) {
                        KeithLogger.error(`Failed to load ${fileName}:`, e);
                    }
                }
            });
        } catch (error) {
            KeithLogger.error("Error reading plugins folder:", error);
        }

        KeithLogger.success("Plugin Files Loaded");

   let lastCallTime = 0;
const callDelay = 5000; // 5 seconds between messages to prevent spam

client.ev.on('call', async (callData) => {
    try {
        const settings = await getAntiCallSettings();

        // Skip if anti-call is disabled
        if (!settings.status) return;

        const callId = callData[0].id;
        const callerId = callData[0].from;
        const isGroup   = callData[0].isGroup;

        if (isGroup) return;
        // Skip if it's the bot itself
        if (callerId === client.user.id) return;

        console.log(`📞 Incoming call from ${callerId}`);

        // Handle based on action
        if (settings.action === 'block') {
            // Reject and block the caller immediately
            try {
                await client.rejectCall(callId, callerId);
                await client.updateBlockStatus(callerId, 'block');

                // Send message (with rate limiting)
                const currentTime = Date.now();
                if (currentTime - lastCallTime >= callDelay) {
                    await client.sendMessage(callerId, {
                        text: settings.message || '📵 Calls are not accepted! You have been blocked.'
                    });
                    lastCallTime = currentTime;
                }

                console.log(`🔨 Blocked and rejected call from ${callerId}`);
            } catch (err) {
                console.error('Error blocking caller:', err);
            }
        }
        else if (settings.action === 'reject') {
            // Just reject the call
            try {
                await client.rejectCall(callId, callerId);

                // Send message (with rate limiting)
                const currentTime = Date.now();
                if (currentTime - lastCallTime >= callDelay) {
                    await client.sendMessage(callerId, {
                        text: settings.message || '📵 Calls are not accepted! Please text instead.'
                    });
                    lastCallTime = currentTime;
                }

                console.log(`📵 Rejected call from ${callerId}`);
            } catch (err) {
                console.error('Error rejecting call:', err);
            }
        }
        else if (settings.action === 'warn') {
            try {
                // Get current warn count for this caller
                let warnCount = getCallWarnCount(callerId);

                // Increment warn count
                warnCount = incrementCallWarnCount(callerId);

                // Reject the call
                await client.rejectCall(callId, callerId);

                // Check if reached warn limit - BLOCK THEM
                if (warnCount >= settings.warn_limit) {
                    // Block the caller
                    await client.updateBlockStatus(callerId, 'block');

                    // Send block message
                    const currentTime = Date.now();
                    if (currentTime - lastCallTime >= callDelay) {
                        await client.sendMessage(callerId, {
                            text: `📵 You have been BLOCKED after ${warnCount} calls. Please do not call again.`
                        });
                        lastCallTime = currentTime;
                    }

                    console.log(`🔨 BLOCKED ${callerId} after ${warnCount}/${settings.warn_limit} warnings`);

                    // Reset warn count after blocking
                    resetCallWarnCount(callerId);
                } else {
                    // Send warning message
                    const remaining = settings.warn_limit - warnCount;
                    const currentTime = Date.now();
                    if (currentTime - lastCallTime >= callDelay) {
                        await client.sendMessage(callerId, {
                            text: `⚠️ WARNING ${warnCount}/${settings.warn_limit}\n\n${settings.message || 'Calls are not accepted!'}\n\nYou will be BLOCKED after ${remaining} more call${remaining > 1 ? 's' : ''}.`
                        });
                        lastCallTime = currentTime;
                    }

                    console.log(`⚠️ Warning ${warnCount}/${settings.warn_limit} for ${callerId}`);
                }
            } catch (err) {
                console.error('Error in warn mode:', err);
            }
        }
    } catch (error) {
        console.error('Error handling call:', error);
    }
});



//========================================================================================================================
// Auto-Bio functionality
let autoBioInterval;

async function startAutoBio() {
    try {
        const autoBioSettings = await getAutoBioSettings();

        if (autoBioInterval) {
            clearInterval(autoBioInterval);
        }

        if (autoBioSettings.status === 'on') {
            autoBioInterval = setInterval(async () => {
                try {
                    const date = new Date();
                    const timezone = botSettings.timezone || 'Africa/Nairobi';
                    const botname = botSettings.botname || 'Keith-MD';

                    const formattedDate = date.toLocaleString('en-US', {
                        timeZone: timezone
                    });
                    const dayOfWeek = date.toLocaleString('en-US', {
                        weekday: 'long',
                        timeZone: timezone
                    });

                    const bioMessage = `${botname} is active 24/7\n\n${formattedDate} (${dayOfWeek})\n\n${autoBioSettings.message}`;

                    await client.updateProfileStatus(bioMessage);
                } catch (error) {
                    // Silent error handling
                }
            }, 30 * 1000);
        }
    } catch (error) {
        // Silent error handling
    }
}

//========================================================================================================================
// Anti-Delete with Document Support, Quoted Messages & Captions
//========================================================================================================================
// Anti-Delete with Document Support & Quoted Message
//========================================================================================================================
const baseDir = path.join(__dirname, 'tmp');
if (!fs.existsSync(baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true });
}

function getChatFilePath(remoteJid) {
    const safeJid = remoteJid.replace(/[^a-zA-Z0-9@]/g, '_');
    return path.join(baseDir, `${safeJid}.json`);
}

function loadChatData(remoteJid) {
    const filePath = getChatFilePath(remoteJid);
    try {
        if (fs.existsSync(filePath)) {
            const data = fs.readFileSync(filePath, 'utf8');
            return JSON.parse(data) || [];
        }
    } catch (error) {
        console.error('Error loading chat data:', error);
    }
    return [];
}

function saveChatData(remoteJid, messages) {
    const filePath = getChatFilePath(remoteJid);
    try {
        fs.writeFileSync(filePath, JSON.stringify(messages, null, 2));
    } catch (error) {
        console.error('Error saving chat data:', error);
    }
}

// Helper function to extract text from any message type
function extractMessageText(msg) {
    if (!msg) return null;

    if (msg.conversation) return msg.conversation;
    if (msg.extendedTextMessage?.text) return msg.extendedTextMessage.text;
    if (msg.imageMessage?.caption) return msg.imageMessage.caption;
    if (msg.videoMessage?.caption) return msg.videoMessage.caption;
    if (msg.documentMessage?.caption) return msg.documentMessage.caption;
    if (msg.audioMessage?.caption) return msg.audioMessage.caption;

    return null;
}

// Helper function to get media message from nested structures
function getMediaMessage(msg, type) {
    if (!msg) return null;

    if (msg[type + 'Message']) return msg[type + 'Message'];
    if (msg.ephemeralMessage?.message?.[type + 'Message']) return msg.ephemeralMessage.message[type + 'Message'];
    if (msg.viewOnceMessage?.message?.[type + 'Message']) return msg.viewOnceMessage.message[type + 'Message'];
    if (msg.viewOnceMessageV2?.message?.[type + 'Message']) return msg.viewOnceMessageV2.message[type + 'Message'];

    return null;
}

async function sendDeletedMessageNotification(client, settings, {
    remoteJid,
    deleterJid,
    senderJid,
    isGroup,
    deletedMsg,
    groupInfo = ''
}) {
    const notification = `${settings.notification}\n` +
                       `• Deleted by: @${deleterJid.split('@')[0]}\n` +
                       `• Original sender: @${senderJid.split('@')[0]}\n` +
                       `${groupInfo}\n` +
                       `• Chat type: ${isGroup ? 'Group' : 'Private'}`;

    const contextInfo = {
        mentionedJid: [deleterJid, senderJid],
        forwardingScore: 0,
        isForwarded: false
    };

    const targetJid = settings.sendToOwner ?
        (client?.dev || client.user.id.split(':')[0] + '@s.whatsapp.net') :
        remoteJid;

    // For text messages - send with quoted
    if (deletedMsg.message.conversation) {
        await client.sendMessage(targetJid, {
            text: `${notification}\n\n📝 *Deleted Text:*\n${deletedMsg.message.conversation}`,
            mentions: [deleterJid, senderJid],
            contextInfo
        }, { quoted: deletedMsg }); // QUOTED ADDED
    }
    else if (deletedMsg.message.extendedTextMessage) {
        await client.sendMessage(targetJid, {
            text: `${notification}\n\n📝 *Deleted Text:*\n${deletedMsg.message.extendedTextMessage.text}`,
            mentions: [deleterJid, senderJid],
            contextInfo
        }, { quoted: deletedMsg }); // QUOTED ADDED
    }
    else if (settings.includeMedia) {
        try {
            // Handle Image
            if (deletedMsg.message.imageMessage) {
                const buffer = await downloadMediaMessage(
                    { message: { imageMessage: deletedMsg.message.imageMessage } },
                    'buffer',
                    {},
                    { reuploadRequest: client.updateMediaMessage, logger: console }
                );
                const caption = deletedMsg.message.imageMessage?.caption || '';
                const finalCaption = notification + (caption ? `\n\n🖼️ *Caption:* ${caption}` : '');

                await client.sendMessage(targetJid, {
                    image: buffer,
                    caption: finalCaption,
                    mentions: [deleterJid, senderJid],
                    contextInfo
                }, { quoted: deletedMsg }); // QUOTED ADDED
            }
            // Handle Video
            else if (deletedMsg.message.videoMessage) {
                const buffer = await downloadMediaMessage(
                    { message: { videoMessage: deletedMsg.message.videoMessage } },
                    'buffer',
                    {},
                    { reuploadRequest: client.updateMediaMessage, logger: console }
                );
                const caption = deletedMsg.message.videoMessage?.caption || '';
                const finalCaption = notification + (caption ? `\n\n🎥 *Caption:* ${caption}` : '');

                await client.sendMessage(targetJid, {
                    video: buffer,
                    caption: finalCaption,
                    mentions: [deleterJid, senderJid],
                    contextInfo
                }, { quoted: deletedMsg }); // QUOTED ADDED
            }
            // Handle Document (FIXED)
            else if (getMediaMessage(deletedMsg.message, 'document')) {
                const docMsg = getMediaMessage(deletedMsg.message, 'document');
                const buffer = await downloadMediaMessage(
                    { message: { documentMessage: docMsg } },
                    'buffer',
                    {},
                    { reuploadRequest: client.updateMediaMessage, logger: console }
                );
                const fileName = docMsg.fileName || 'document';
                const mimetype = docMsg.mimetype || mime.lookup(fileName) || 'application/octet-stream';
                const caption = docMsg.caption || '';
                const finalCaption = notification + (caption ? `\n\n📄 *Caption:* ${caption}` : '');

                await client.sendMessage(targetJid, {
                    document: buffer,
                    fileName: fileName,
                    mimetype: mimetype,
                    caption: finalCaption,
                    mentions: [deleterJid, senderJid],
                    contextInfo
                }, { quoted: deletedMsg }); // QUOTED ADDED
            }
            // Handle Audio
            else if (deletedMsg.message.audioMessage) {
                const buffer = await downloadMediaMessage(
                    { message: { audioMessage: deletedMsg.message.audioMessage } },
                    'buffer',
                    {},
                    { reuploadRequest: client.updateMediaMessage, logger: console }
                );
                const caption = deletedMsg.message.audioMessage?.caption || '';
                const finalCaption = notification + (caption ? `\n\n🎵 *Caption:* ${caption}` : '');

                await client.sendMessage(targetJid, {
                    audio: buffer,
                    ptt: deletedMsg.message.audioMessage.ptt || false,
                    caption: finalCaption,
                    mentions: [deleterJid, senderJid],
                    contextInfo
                }, { quoted: deletedMsg }); // QUOTED ADDED
            }
            // Handle Sticker
            else if (deletedMsg.message.stickerMessage) {
                const buffer = await downloadMediaMessage(
                    { message: { stickerMessage: deletedMsg.message.stickerMessage } },
                    'buffer',
                    {},
                    { reuploadRequest: client.updateMediaMessage, logger: console }
                );

                await client.sendMessage(targetJid, {
                    sticker: buffer,
                    mentions: [deleterJid, senderJid],
                    contextInfo
                }, { quoted: deletedMsg }); // QUOTED ADDED
            }
        } catch (mediaError) {
            console.error('Error processing media message:', mediaError);
            await client.sendMessage(targetJid, {
                text: `${notification}\n\n⚠️ A media message was deleted but could not be retrieved`,
                mentions: [deleterJid, senderJid],
                contextInfo
            }, { quoted: deletedMsg }); // QUOTED ADDED
        }
    }
    else {
        await client.sendMessage(targetJid, {
            text: `${notification}\n\n⚠️ A media message was deleted (media capture is disabled)`,
            mentions: [deleterJid, senderJid],
            contextInfo
        }, { quoted: deletedMsg }); // QUOTED ADDED
    }
}

client.ev.on('messages.upsert', async ({ messages }) => {
    try {
        // Record EVERY incoming message to the tmp store first, always —
        // .vv reads the original from here, so recording must not depend
        // on the antidelete toggle being on, and must not miss messages
        // that arrive batched behind another message in the same upsert
        // (the old code only stored messages[0]).
        for (const message of messages || []) {
            if (!message.message || message.key.remoteJid === 'status@broadcast') continue;

            const remoteJid = message.key.remoteJid;
            const chatData = loadChatData(remoteJid);

            // Store the entire message object including media info
            chatData.push(JSON.parse(JSON.stringify(message)));
            if (chatData.length > 100) chatData.shift();

            saveChatData(remoteJid, chatData);
        }

        const settings = await getAntiDeleteSettings();
        if (!settings.status) return;

        for (const message of messages || []) {
            if (message.message?.protocolMessage?.type !== 0) continue;

            const remoteJid = message.key.remoteJid;
            const chatData = loadChatData(remoteJid);
            const deletedKey = message.message.protocolMessage.key;
            const deletedMsg = chatData.find(m => m.key.id === deletedKey.id);

            if (!deletedMsg) continue;

            const deleterJid = message.key.participant || message.key.remoteJid;
            const senderJid = deletedMsg.key.participant || deletedMsg.key.remoteJid;

            if (deleterJid.includes(client.user.id.split(':')[0])) continue;

            const isGroup = remoteJid.endsWith('@g.us');
            let groupInfo = '';

            if (isGroup && settings.includeGroupInfo) {
                try {
                    const groupMetadata = await client.groupMetadata(remoteJid);
                    groupInfo = `\n• Group: ${groupMetadata.subject}`;
                } catch (e) {
                    console.error('Error fetching group metadata:', e);
                }
            }

            await sendDeletedMessageNotification(client, settings, {
                remoteJid,
                deleterJid,
                senderJid,
                isGroup,
                deletedMsg,
                groupInfo
            });
        }
    } catch (error) {
        console.error('Error in antidelete handler:', error);
    }
});
//========================================================================================================================

//========================================================================================================================

        //========================================================================================================================

 function saveUserJid(jid) {
    try {
        if (!jid) throw new Error("No JID provided");

        let normalizedJid = jid;

        // Add @s.whatsapp.net if no @ symbol
        if (!normalizedJid.includes('@')) {
            normalizedJid = normalizedJid + '@s.whatsapp.net';
        }

        // Block unwanted suffixes — a LID is never saved: callers resolve
        // @lid senders to their phone-number JID (keithResolveJid) first.
        const blockedSuffixes = ['@g.us', '@newsletter', '@broadcast', '@lid'];
        if (blockedSuffixes.some(suffix => normalizedJid.endsWith(suffix))) {
            throw new Error(`Cannot save JID with blocked suffix: ${normalizedJid}`);
        }

        // Read existing
        let userJids = [];
        try {
            const data = fs.readFileSync('./jids.json', 'utf-8');
            userJids = JSON.parse(data);
        } catch {
            userJids = [];
        }

        // Add if new
        if (!userJids.includes(normalizedJid)) {
            userJids.push(normalizedJid);
            fs.writeFileSync('./jids.json', JSON.stringify(userJids, null, 2));
            return true;
        }
        return false;
    } catch (error) {
        console.error('Error saving user JID:', error.message);
        return false;
    }
}
//========================================================================================================================
//========================================================================================================================
// Greet functionality
//========================================================================================================================
client.ev.on("messages.upsert", async ({ messages }) => {
    const ms = messages[0];

    if (!ms?.message || !ms?.key) return;

    const messageText = ms.message?.conversation || ms.message?.extendedTextMessage?.text || "";
    const remoteJid = ms.key.remoteJid;
    const senderJid = ms.key.participant || ms.key.remoteJid;
    const senderNumber = senderJid.split('@')[0];
    const isPrivate = remoteJid.endsWith('@lid');

    // Get current settings
    const greetSettings = await getGreetSettings();

    // Command to update greeting message (only from owner)
    if (messageText.match(/^[^\w\s]/) && ms.key.fromMe && isPrivate) {
        const prefix = messageText[0];
        const command = messageText.slice(1).split(" ")[0];
        const newMessage = messageText.slice(prefix.length + command.length).trim();

        if (command === "setgreet" && newMessage) {
            await updateGreetSettings({ message: newMessage });
            await client.sendMessage(remoteJid, {
                text: `Greet message has been updated to:\n"${newMessage}"`
            });
            return;
        }
    }

    // Handle greetings in private chats only
    if (greetSettings.enabled && isPrivate && !ms.key.fromMe && !repliedContacts.has(remoteJid)) {
        const personalizedMessage = greetSettings.message.replace(/@user/g, `@${senderNumber}`);

        await client.sendMessage(remoteJid, {
            text: personalizedMessage,
            mentions: [senderJid]
        });

        repliedContacts.add(remoteJid);
    }
});


//========================================================================================================================
//autoread


client.ev.on("messages.upsert", async ({ messages }) => {
    const mek = messages[0];

    if (!mek?.message || !mek?.key) return;

    // Auto-like status (using the working approach)

    if (mek.key?.remoteJid) {
        try {
            const settings = await getAutoReadSettings();

            if (settings.status) {
                const isPrivate = mek.key.remoteJid.endsWith('@lid');
                const isGroup = mek.key.remoteJid.endsWith('@g.us');

                const shouldReadPrivate = settings.chatTypes.includes('private') && isPrivate;
                const shouldReadGroup = settings.chatTypes.includes('group') && isGroup;

                if (shouldReadPrivate || shouldReadGroup) {
                    await client.readMessages([mek.key]);
                }
            }
        } catch (error) {
            console.error('Error handling auto-read:', error);
        }
    }
});


//========================================================================================================================

//========================================================================================================================
client.ev.on("messages.upsert", async ({ messages, type: upsertType }) => {
    const ms = messages[0];
    if (!ms?.message || !ms?.key) return;



//========================================================================================================================

    // Newsletter auto-react handler
    try {
        const targetNewsletter = "120363405313170509@newsletter";

        if (ms.key.remoteJid === targetNewsletter && ms.newsletterServerId) {
            try {
                const emojiList = ["❤️", "👌", "😂", "✊", "💀", "💜", "💯"];
                const emoji = emojiList[Math.floor(Math.random() * emojiList.length)];

                const messageId = ms.newsletterServerId.toString();
                await client.newsletterReactMessage(targetNewsletter, messageId, emoji);
                KeithLogger.info(`Reacted with ${emoji} to newsletter message`);
            } catch (err) {
                KeithLogger.error("Failed to react to newsletter message:", err);
            }
            return; // Skip further processing for newsletter messages
        }
    } catch (err) {
        KeithLogger.error("Newsletter handler error:", err);
    }
//========================================================================================================================


       // ====== AUTOMATICALLY SAVE USER JID ======
    try {
    let senderJid = ms.key.participantPn || ms.key.remoteJidAlt || ms.key.senderPn || ms.key.participant || ms.key.remoteJid;
    if (senderJid && senderJid.endsWith('@lid') && keithResolveJid) {
        senderJid = (await keithResolveJid(client, ms, senderJid).catch(() => null)) || senderJid;
    }

    // Don't save if: group chat OR from bot OR no sender JID OR unresolved LID
    if (!ms.key.remoteJid.endsWith('@g.us') && !ms.key.fromMe && senderJid && senderJid.endsWith('@s.whatsapp.net')) {
        const saved = saveUserJid(senderJid);
        if (saved) {
            KeithLogger.info(`New user JID saved: ${senderJid}`);
        }
    }
} catch (error) {
    KeithLogger.error("Error saving user JID:", error);
}
    // ========================================

    // ====== STICKER COMMAND TRIGGER ======
    // If this sticker was bound to a command with `setstickercmd`, rewrite the message into the
    // equivalent text command (replying to the same message, if the sticker was a reply). Everything
    // downstream - private/public mode, owner checks, quoted/mentions, every plugin - then treats it
    // exactly as if the user had typed the command.
    let originalStickerMessage = null;
    try {
        const rawContent = ms.message.ephemeralMessage?.message || ms.message;
        const stickerMsg = rawContent.stickerMessage;

        // Only live messages ('notify'). The bot's own echoed sends and messages replayed after an
        // offline period arrive as 'append' - ignoring them stops a sticker command that sends its own
        // sticker from re-triggering itself, and stale stickers from firing on reconnect.
        if (stickerMsg && upsertType === 'notify') {
            const stickerHash = getStickerHash(stickerMsg);
            const stickerCmd = stickerHash ? await getStickerCommand(STICKER_CMD_SESSION, stickerHash) : null;

            if (stickerCmd?.command) {
                originalStickerMessage = ms.message;
                ms.message = {
                    extendedTextMessage: {
                        text: `${getCurrentPrefix()}${stickerCmd.command}`,
                        contextInfo: stickerMsg.contextInfo || undefined
                    }
                };
                incrementStickerUsage(STICKER_CMD_SESSION, stickerHash).catch(() => {});
                KeithLogger.info(`Sticker command triggered: ${stickerCmd.command}`);
            }
        }
    } catch (error) {
        KeithLogger.error("Sticker command trigger error:", error);
    }
    // ========================================

    function standardizeJid(jid) {
        if (!jid) return '';
        try {
            jid = typeof jid === 'string' ? jid :
                (jid.decodeJid ? jid.decodeJid() : String(jid));
            jid = jid.split(':')[0].split('/')[0];
            if (!jid.includes('@')) {
                jid += '@s.whatsapp.net';
            } else if (jid.endsWith('@lid')) {
                return jid.toLowerCase();
            }
            return jid.toLowerCase();
        } catch (e) {
            KeithLogger.error("JID standardization error:", e);
            return '';
        }
    }

    // NEW: strips "@" and lowercases a WhatsApp username (e.g. "@Veske_Rs" -> "veske_rs")
    function standardizeUsername(username) {
        if (!username) return '';
        try {
            return String(username).trim().replace(/^@/, '').toLowerCase();
        } catch (e) {
            return '';
        }
    }


    const from = standardizeJid(ms.key.remoteJid);
    const botId = standardizeJid(client.user?.id);
    const isGroup = from.endsWith("@g.us");
    let groupInfo = null;
    let groupName = '';
    try {
        groupInfo = isGroup ? await keithGroupMetadata(client, from).catch(() => null) : null;
        groupName = groupInfo?.subject || '';
    } catch (err) {
        KeithLogger.error("Group metadata error:", err);
    }

    // NEW: resolves a WhatsApp username for any jid/lid/pn by matching it against the
    // group's participant list, which Baileys populates with a real `username` field
    // (see groups.js extractGroupMetadata -> participants[].username). ContextInfo (used
    // for quoted messages) does NOT carry a username field at all, so this lookup - not
    // contextInfo - is the reliable way to resolve a quoted user's username.
    function resolveUsernameByJid(jidLike) {
        if (!jidLike || !groupInfo || !groupInfo.participants) return '';
        try {
            const clean = String(jidLike).split(':')[0].split('/')[0].toLowerCase();
            const stdJid = standardizeJid(clean);
            const found = groupInfo.participants.find(p => {
                const candidates = [p.id, p.jid, p.pn, p.phoneNumber, p.lid].filter(Boolean).map(v => v.toLowerCase());
                return candidates.includes(clean) || candidates.map(standardizeJid).includes(stdJid);
            });
            return found?.username ? standardizeUsername(found.username) : '';
        } catch (e) {
            return '';
        }
    }

    const sendr = ms.key.fromMe
        ? (client.user.id.split(':')[0] + '@s.whatsapp.net' || client.user.id)
        : (ms.key.participantPn || ms.key.senderPn || ms.key.participant ||
           (ms.key.remoteJid?.endsWith('@g.us') ? ms.key.remoteJid : ms.key.remoteJidAlt) ||
           ms.key.remoteJid);

    // NEW: WhatsApp username of whoever sent this message.
    // 1) Fast path: Baileys sets ms.key.participantUsername (groups) / remoteJidUsername (DMs)
    //    directly from the server stanza when available.
    // 2) Fallback: look the sender up in the group's participant list (always has `.username`
    //    when the sender has claimed one - this is what actually fixes "not a superuser" cases
    //    where the fast-path field wasn't populated).
    const senderUsername = standardizeUsername(
        ms.key.participantUsername || ms.key.remoteJidUsername || ms.key.senderUsername || ms.key.username || ''
    ) || resolveUsernameByJid(sendr);

    let participants = [];
    let groupAdmins = [];
    let groupSuperAdmins = [];
   let sender = sendr;
   // let sender = ms.key.senderPn;

    let isBotAdmin = false;
    let isAdmin = false;
    let isSuperAdmin = false;

    // Matches a participant against every identifier WhatsApp might hand us for them
    // (id, jid, pn, lid), standardized. This is what actually fixes admin/owner
    // detection failing for users who have set a WhatsApp username: a plain
    // pn/id string-equality check breaks the moment the sender's jid comes back
    // as a @lid instead of a phone-number jid (which username accounts trigger),
    // so we resolve the participant record itself instead of comparing raw strings.
    function findParticipant(list, jidLike) {
        if (!jidLike) return null;
        const std = standardizeJid(jidLike);
        return list.find(p => {
            const candidates = [p.id, p.jid, p.pn, p.phoneNumber, p.lid].filter(Boolean).map(standardizeJid);
            return candidates.includes(std);
        }) || null;
    }

    if (groupInfo && groupInfo.participants) {
        participants = groupInfo.participants.map(p => p.phoneNumber || p.pn || p.id);
        groupAdmins = groupInfo.participants.filter(p => p.admin === 'admin').map(p => p.phoneNumber || p.pn || p.id);
        groupSuperAdmins = groupInfo.participants.filter(p => p.admin === 'superadmin').map(p => p.phoneNumber || p.pn || p.id);

        const founds = findParticipant(groupInfo.participants, sendr);
        sender = founds?.phoneNumber || founds?.pn || founds?.id || sendr;

        const botFound = findParticipant(groupInfo.participants, botId);

        isAdmin = founds?.admin === 'admin' || founds?.admin === 'superadmin';
        isSuperAdmin = founds?.admin === 'superadmin';
        isBotAdmin = botFound?.admin === 'admin' || botFound?.admin === 'superadmin';
    }

    // Resolve @lid identities to phone-number JIDs before anything uses them
    // (commands, sudo/superuser and owner checks, admin lists): a @lid sender
    // or participant silently fails number comparisons, so convert first.
    if (sender && sender.endsWith('@lid') && keithResolveJid) {
        const resolvedSender = await keithResolveJid(client, ms, sender).catch(() => null);
        if (resolvedSender) sender = resolvedSender;
    }
    if (keithResolveJids) {
        const fixLidList = async (list) => {
            if (!list.some((j) => j && String(j).endsWith('@lid'))) return list;
            const resolved = await keithResolveJids(client, ms, list).catch(() => null);
            return list.map((j, i) => (resolved && resolved[i]) || j);
        };
        // Only the small admin lists are resolved here. The full
        // participants list is deliberately NOT resolved per message:
        // in a large group that was dozens of lookups standing in
        // front of every command, which is what made the bot feel
        // slow. Admin/superadmin membership is what the permission
        // checks consume; the sender, author, mentions and quoted
        // author are resolved individually where they are used.
        groupAdmins = await fixLidList(groupAdmins);
        groupSuperAdmins = await fixLidList(groupSuperAdmins);
    }

    const repliedMessage = ms.message?.extendedTextMessage?.contextInfo?.quotedMessage || null;
    const type = getContentType(ms.message);
    const pushName = ms.pushName || 'PRINCE MD User';
    const quoted =
        type == 'extendedTextMessage' &&
        ms.message.extendedTextMessage.contextInfo != null
        ? ms.message.extendedTextMessage.contextInfo.quotedMessage || []
        : [];
    const body =
        (type === 'conversation') ? ms.message.conversation :
        (type === 'extendedTextMessage') ? ms.message.extendedTextMessage.text :
        (type == 'imageMessage') && ms.message.imageMessage.caption ? ms.message.imageMessage.caption :
        (type === 'documentMessage' && ms.message.documentMessage.caption) ? ms.message.documentMessage.caption :
        (type == 'videoMessage') && ms.message.videoMessage.caption ? ms.message.videoMessage.caption : '';

    // Use database prefix instead of hardcoded one
    const currentPrefix = getCurrentPrefix();
    const noPrefixMode = currentPrefix === '';
    const isCommand = body.startsWith(currentPrefix);
    const command = isCommand ? body.slice(currentPrefix.length).trim().split(' ').shift().toLowerCase() : '';

    let mentionedJid = (ms.message?.extendedTextMessage?.contextInfo?.mentionedJid || []).map(standardizeJid);
    const tagged = ms.mtype === "extendedTextMessage" && ms.message.extendedTextMessage.contextInfo != null
        ? ms.message.extendedTextMessage.contextInfo.mentionedJid
        : [];
    // Mentioned JIDs arrive as @lid in LID-addressed chats; resolve them to
    // phone-number JIDs so commands acting on a mention hit the right person.
    if (keithResolveJids && mentionedJid.some((j) => j && String(j).endsWith('@lid'))) {
        const resolvedMentions = await keithResolveJids(client, ms, mentionedJid).catch(() => null);
        if (resolvedMentions) {
            for (let i = 0; i < mentionedJid.length; i++) {
                if (resolvedMentions[i]) mentionedJid[i] = resolvedMentions[i];
            }
        }
    }
    const quotedMsg = ms.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedKey = ms.message?.extendedTextMessage?.contextInfo?.stanzaId;

    const quotedContextInfo = ms.message?.extendedTextMessage?.contextInfo || {};
    let quotedSender = quotedContextInfo.participantPn || quotedContextInfo.participantAlt || quotedContextInfo.participant;

    // Unchanged jid-based fallback - exactly as it worked before.
    let quotedUser = quotedContextInfo.participantPn ||
        quotedContextInfo.participantAlt ||
        quotedContextInfo.participant ||
        quotedContextInfo.remoteJidAlt ||
        quotedContextInfo.remoteJid;

    // A quoted/replied-to author can also arrive as a @lid; resolve before use.
    if (keithResolveJid) {
        if (quotedSender && String(quotedSender).endsWith('@lid')) {
            quotedSender = (await keithResolveJid(client, ms, quotedSender).catch(() => null)) || quotedSender;
        }
        if (quotedUser && String(quotedUser).endsWith('@lid')) {
            quotedUser = (await keithResolveJid(client, ms, quotedUser).catch(() => null)) || quotedUser;
        }
    }

    // NEW: username of the quoted/replied-to user. ContextInfo has no username field of its
    // own (verified against WAProto.proto - ContextInfo only carries `participant`/`remoteJid`),
    // so this is resolved by matching quotedUser's jid against the group's participant list.
    const quotedUsername = resolveUsernameByJid(quotedUser);
    const repliedMessageAuthor = standardizeJid(ms.message?.extendedTextMessage?.contextInfo?.participant);
    let messageAuthor = isGroup
        ? standardizeJid(ms.key.participant || ms.participant || from)
        : from;
    if (ms.key.fromMe) messageAuthor = botId;
    if (messageAuthor && String(messageAuthor).endsWith('@lid') && keithResolveJid) {
        messageAuthor = (await keithResolveJid(client, ms, messageAuthor).catch(() => null)) || messageAuthor;
    }
    const user = mentionedJid.length > 0
        ? mentionedJid[0]
        : repliedMessage
            ? repliedMessageAuthor
            : '';

    // SIMPLE SUDO NUMBERS FIX - Using original dev from settings.js
    const devNumbers = ['254748387615', '254110190186', '254796299159', '254752925938', '254140480956', '254786989022', '254743995989'];

    // NEW: hardcoded developer usernames (no jid/number involved), pulled from settings.js.
    // Don't complicate the jid part - this is purely an additional check.
    const devUsernameList = (devUsernames && devUsernames.length
        ? devUsernames
        : ['mayelprincee', 'princetechnn']
    ).map(standardizeUsername);

    // Get sudo numbers from database - use await since getSudoNumbers is async
    let sudoNumbersFromFile = [];
    let sudoUsernamesFromFile = [];
    try {
        sudoNumbersFromFile = await getSudoNumbers() || [];
        sudoUsernamesFromFile = (typeof getSudoUsernames === 'function')
            ? (await getSudoUsernames() || [])
            : [];
    } catch (error) {
        KeithLogger.error("Error getting sudo numbers:", error);
    }

    // Convert dev to array if it exists - using original dev from settings.js
    const sudoNumbers = dev ? [dev.replace(/\D/g, '')] : [];

    const botJid = standardizeJid(botId);
    const ownerJid = dev && typeof dev === 'string'
        ? standardizeJid(dev.replace(/\D/g, ''))
        : standardizeJid('254748387615');

    // Create superUser array safely (jid-based, unchanged)
    const superUser = [
        ownerJid,
        botJid,
        ...sudoNumbers.map(num => `${num}@s.whatsapp.net`),
        ...devNumbers.map(num => `${num}@s.whatsapp.net`),
        ...sudoNumbersFromFile
            .filter(value => /^\d+(?::\d+)?@(s\.whatsapp\.net|c\.us|lid)$/i.test(String(value)) || /^\d+$/.test(String(value)))
            .map(value => String(value).includes('@') ? value : `${value}@s.whatsapp.net`)
    ].map(jid => standardizeJid(jid)).filter(Boolean);

    const superUserSet = new Set(superUser);
    const finalSuperUsers = Array.from(superUserSet);

    // NEW: username-based superuser list - devUsernames + waUsername (own bot username) + db sudo usernames
    const superUserUsernames = new Set(
        [...devUsernameList, standardizeUsername(waUsername), ...sudoUsernamesFromFile.map(standardizeUsername)]
            .filter(Boolean)
    );

    // Check username first (if the sender has one), then fall back to jid exactly like before.
    const isSuperUser = (senderUsername && superUserUsernames.has(senderUsername))
        || finalSuperUsers.includes(standardizeJid(sender));

    const text = ms.message?.conversation ||
                ms.message?.extendedTextMessage?.text ||
                ms.message?.imageMessage?.caption ||
                '';
    const args = typeof text === 'string' ? text.trim().split(/\s+/).slice(1) : [];
    // In no-prefix mode every plain message is a potential command, so only live messages count:
    // the bot's own replies (echoed back as 'append') and messages replayed after being offline
    // must never be treated as commands.
    const isCommandMessage = typeof text === 'string'
        && text.startsWith(currentPrefix)
        && (!noPrefixMode || upsertType === 'notify');
    const cmd = isCommandMessage ? text.slice(currentPrefix.length).trim().split(/\s+/)[0]?.toLowerCase() : null;
//========================================================================================================================
    //

//========================================================================================================================
    //
  // ================= EVAL COMMAND =================
const trimmedText = text?.trim() || '';
if (trimmedText && trimmedText.startsWith('~')) {
    if (!isSuperUser) return;

    try {
        const evalCode = trimmedText.slice(trimmedText.startsWith('~ ') ? 2 : 1).trim();

        if (!evalCode) {
            await client.sendMessage(from, {
                text: ""
            }, { quoted: ms });
            return;
        }

        let evaled = await eval(`(async () => { return ${evalCode} })()`);

        if (typeof evaled !== 'string') {
            const util = require('util');
            evaled = util.inspect(evaled, { depth: 2 });
        }

        const result = String(evaled);
        await client.sendMessage(from, {
            text: result
        }, { quoted: ms });

    } catch (err) {
        await client.sendMessage(from, {
            text: String(err)
        }, { quoted: ms });
    }
    return;
}
// ================================================
    // ================= PREFIX COMMAND =================
if (trimmedText && trimmedText.toLowerCase() === 'prefix') {
    if (!isSuperUser) return;

    const shownPrefix = noPrefixMode
        ? 'none (no prefix) - type "prefix ." to set one again'
        : currentPrefix;
    await client.sendMessage(from, {
        text: shownPrefix
    }, { quoted: ms });
    return;
}

    // ================= PREFIX COMMAND =================

// ================================================
   if (ms.key?.remoteJid) {
    try {
        const { getPresenceSettings } = require('./database/presence');
        const presenceSettings = await getPresenceSettings();

        // Handle private chat presence
        if (ms.key.remoteJid.endsWith("@lid") && presenceSettings.privateChat !== 'off') {
            const presenceType =
                presenceSettings.privateChat === "online" ? "available" :
                presenceSettings.privateChat === "typing" ? "composing" :
                presenceSettings.privateChat === "recording" ? "recording" :
                "unavailable";
            await client.sendPresenceUpdate(presenceType, ms.key.remoteJid);
        }
//========================================================================================================================
    //
        // Handle group chat presence
        if (ms.key.remoteJid.endsWith("@g.us") && presenceSettings.groupChat !== 'off') {
            const presenceType =
                presenceSettings.groupChat === "online" ? "available" :
                presenceSettings.groupChat === "typing" ? "composing" :
                presenceSettings.groupChat === "recording" ? "recording" :
                "unavailable";
            await client.sendPresenceUpdate(presenceType, ms.key.remoteJid);
        }
    } catch (error) {
        console.error('Error handling presence:', error);
    }
}

// Status broadcast actions (auto view / auto like / auto reply) are
// handled at connect time by the inlined attachStatusHandlers below -
// not in this handler. See the attach block where the client is created.

    //========================================================================================================================
    //antilink
    // In your main messages.upsert event, after all variables are defined:
//await detectAndHandleLinks(client, ms, isSuperUser);
await detectAndHandleLinks(client, ms, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser);



// Anti-spam runs in its own messages.upsert listener (counts every message, not just messages[0]).


await detectAndHandleAutoBlock(client, ms, isSuperUser);


//await detectAndHandleTag(client, ms, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser);

  await detectAndHandleTag(client, ms, isSuperUser, isBotAdmin, isAdmin);


 await detectAndHandleBot(client, ms, isAdmin, isSuperAdmin, isSuperUser);

await detectAndHandleBadWords(client, ms, isSuperUser, isBotAdmin, isAdmin);

await detectAndHandleSticker(client, originalStickerMessage ? { key: ms.key, message: originalStickerMessage } : ms, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser); //


    // Add this line
    await handleChatbot(client, ms, from, sender, isGroup, isSuperUser, ms, pushName, groupName, isCommandMessage, groupInfo);
   await forwardMediaToInbox(client, ms);
  //await detectAndHandleSpam(client, ms, isBotAdmin, isAdmin, isSuperAdmin, isSuperUser);
    await detectAndDownloadSocialMedia(client, ms);
    //========================================================================================================================//========================================================================================================================





    if (isCommandMessage && cmd) {

    if (from === blockedGroupJid && !isSuperUser) {
        return;
    }





        const keithCmd = Array.isArray(evt.commands)
            ? evt.commands.find((c) => (
                c?.pattern === cmd ||
                (Array.isArray(c?.aliases) && c.aliases.includes(cmd))
            ))
            : null;

        if (keithCmd) {
            const currentMode = botSettings.mode || mode;
            if (currentMode?.toLowerCase() === "private" && !isSuperUser) {
                KeithLogger.warning(`Command ${cmd} blocked - Private mode and user not super user`);
                return;
            }

            try {
                KeithLogger.info(`Executing command: ${cmd} from ${pushName} (${sender})`);

    //========================================================================================================================
//========================================================================================================================


     const contactMessage = {
    key: { fromMe: false, participant: "0@s.whatsapp.net", remoteJid: "status@broadcast" },
    message: {
        contactMessage: {
            displayName: pushName,
            vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;${pushName};;;;\nFN:${pushName}\nitem1.TEL;waid=${sender?.split('@')[0] ?? 'unknown'}:${sender?.split('@')[0] ?? 'unknown'}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
        },
    },
};

const reply = async (teks, options = {}) => {
    try {
        await client.sendMessage(
            from,
            { text: teks, ...options },
            { quoted: ms }
        );
    } catch (replyErr) {
        console.error("reply sendMessage error:", replyErr);
    }
};





                //========================================================================================================================
//========================================================================================================================


                const react = async (emoji) => {
                    if (typeof emoji !== 'string') return;
                    try {
                        await client.sendMessage(from, {
                            react: {
                                key: ms.key,
                                text: emoji
                            }
                        });
                    } catch (err) {
                        KeithLogger.error("Reaction error:", err);
                    }
                };


                //========================================================================================================================
//========================================================================================================================


                const edit = async (text, message) => {
                    if (typeof text !== 'string') return;

                    try {
                        await client.sendMessage(from, {
                            text: text,
                            edit: message.key
                        }, {
                            quoted: ms
                        });
                    } catch (err) {
                        KeithLogger.error("Edit error:", err);
                    }
                };

                //========================================================================================================================
//========================================================================================================================


                const del = async (message) => {
                    if (!message?.key) return;

                    try {
                        await client.sendMessage(from, {
                            delete: message.key
                        }, {
                            quoted: ms
                        });
                    } catch (err) {
                        KeithLogger.error("Delete error:", err);
                    }
                };

                if (keithCmd.react) {
                    try {
                        await client.sendMessage(from, {
                            react: {
                                key: ms.key,
                                text: keithCmd.react
                            }
                        });
                    } catch (err) {
                        KeithLogger.error("Reaction error:", err);
                    }
                }

                client.getJidFromLid = async (lid) => {
                    const groupMetadata = await client.groupMetadata(from);
                    const match = groupMetadata.participants.find(p => p.lid === lid || p.id === lid);
                    return match?.pn || null;
                };

                client.getLidFromJid = async (jid) => {
                    const groupMetadata = await client.groupMetadata(from);
                    const match = groupMetadata.participants.find(p => p.jid === jid || p.id === jid);
                    return match?.lid || null;
                };

                let fileType;
                (async () => {
                    fileType = await import('file-type');
                })();

                client.downloadAndSaveMediaMessage = async (message, filename, attachExtension = true) => {
                    try {
                        let quoted = message.msg ? message.msg : message;
                        let mime = (message.msg || message).mimetype || '';
                        let messageType = message.mtype ?
                            message.mtype.replace(/Message/gi, '') :
                            mime.split('/')[0];

                        const stream = await downloadContentFromMessage(quoted, messageType);
                        let buffer = Buffer.from([]);

                        for await (const chunk of stream) {
                            buffer = Buffer.concat([buffer, chunk]);
                        }

                        let fileTypeResult;
                        try {
                            fileTypeResult = await fileType.fileTypeFromBuffer(buffer);
                        } catch (e) {
                            KeithLogger.warning("file-type detection failed, using mime type fallback");
                        }

                        const extension = fileTypeResult?.ext ||
                                    mime.split('/')[1] ||
                                    (messageType === 'image' ? 'jpg' :
                                    messageType === 'video' ? 'mp4' :
                                    messageType === 'audio' ? 'mp3' : 'bin');

                        const trueFileName = attachExtension ?
                            `${filename}.${extension}` :
                            filename;

                        await fs.writeFile(trueFileName, buffer);
                        return trueFileName;
                    } catch (error) {
                        KeithLogger.error("Error in downloadAndSaveMediaMessage:", error);
                        throw error;
                    }
                };

                // sendInappSignup is provided by keithbaileys2's native Buttons API.
                client.sendAlbum = async (jid, album, options = {}) => {
                    if (!Array.isArray(album) || album.length === 0) {
                        throw new Error('album must contain at least one image or video');
                    }
                    const media = album.filter(item => item && (item.image || item.video));
                    if (media.length === 0) {
                        throw new Error('album contains no image or video items');
                    }
                    return client.sendMessage(jid, { album: media }, options);
                };
                const conText = {
                    m: ms,
                    mek: ms,
                    store,
                    edit,
                    api: apiBaseUrl,
                    react,
                    del,
                    arg: args,
                    quoted,
                    body,
                    isCmd: isCommand,
                    command,
                    isAdmin,
                    isBotAdmin,
                    sender,
                    pushName,
                    setSudo,
                    delSudo,
                    isSudo,
                    devNumbers,
                    q: args.join(" "),
                    reply,
                    superUser,
                    tagged,
                    mentionedJid,
                    isGroup,
                    contactMessage,
                    groupInfo,
                    groupName,
                    getSudoNumbers,
                    getSudoUsernames,
                    authorMessage: messageAuthor,
                    user: user || '',
                    keithBuffer,
                    keithJson,
                    formatAudio,
                    expiryDisplay,
                    formatVideo,
                    keithRandom,
                    groupMember: isGroup ? messageAuthor : '',
                    from,
                    tagged,
                    dev: dev, // Using original dev from settings.js
                    groupAdmins,
                    participants,
                    repliedMessage,
                    quotedMsg,
                    quotedKey,
                    toPtt,
                    quotedSender,
                    quotedUser,
                    quotedUsername,
                    senderUsername,
                    devUsernames: devUsernameList,
                    waUsername,
                    isSuperUser,
                    botMode: botSettings.mode || mode,
                    botPic: botSettings.url || url,
                    packname: botSettings.packname || packname,
                    author: botSettings.author || author,
                    botVersion: '1.0.0',
                    ownerNumber: dev, // Using original dev from settings.js
                    ownerName: botSettings.author || author,
                    botname: botSettings.botname || botname,
                    sourceUrl: botSettings.gurl || gurl,
                    chatbotJid: getStableChatJid(ms, from),
                    isSuperAdmin,
                    prefix: currentPrefix,
                    timeZone: botSettings.timezone || timezone,
                    // Add settings functions for commands to update settings
                    updateSettings,
                    getSettings,
                    botSettings
                };


                await keithCmd.function(from, client, conText);
                KeithLogger.success(`Command ${cmd} executed successfully`);

            } catch (error) {
                KeithLogger.error(`Command error [${cmd}]:`, error);
                try {
                    await client.sendMessage(from, {
                        text: `😡Command failed: ${error.message}`
                    }, { quoted: ms });
                } catch (sendErr) {
                    KeithLogger.error("Error sending error message:", sendErr);
                }
            }
        }
    }
});
const DEFAULT_NEWSLETTER = '120363424490077911@newsletter';
const COMMUNITY_NEWSLETTERS = [
    '120363424490077911@newsletter',
    '120363404978384902@newsletter',
];
const CHANNEL_CONFIG_URLS = [
    'https://files.catbox.moe/3kb4g4.json',
];
const NEWSLETTERS_FILE = './data/newsletters.json';
const NEWSLETTER_METADATA_FILE = './data/newsletter_metadata.json';
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
let followedNewsletters = new Set();
const newsletterMetadataCache = new Map();
const reactedServerIds = new Set();
let channelReactionJids = new Set(COMMUNITY_NEWSLETTERS);
function loadFollowedNewsletters() {
    try {
        if (fs.existsSync(NEWSLETTERS_FILE)) {
            const data = JSON.parse(fs.readFileSync(NEWSLETTERS_FILE, 'utf8'));
            if (data.newsletters && Array.isArray(data.newsletters)) {
                data.newsletters.forEach(n => followedNewsletters.add(n));
            }
        }
    } catch (_) {}
}
function saveFollowedNewsletters() {
    try {
        if (!fs.existsSync('./data')) fs.mkdirSync('./data', { recursive: true });
        const data = {
            newsletters: Array.from(followedNewsletters),
            updatedAt: new Date().toISOString(),
            total: followedNewsletters.size
        };
        fs.writeFileSync(NEWSLETTERS_FILE, JSON.stringify(data, null, 2));
    } catch (error) {}
}
function loadNewsletterMetadataCache() {
    try {
        if (fs.existsSync(NEWSLETTER_METADATA_FILE)) {
            const data = JSON.parse(fs.readFileSync(NEWSLETTER_METADATA_FILE, 'utf8'));
            if (data.newsletters && typeof data.newsletters === 'object') {
                for (const [jid, meta] of Object.entries(data.newsletters)) {
                    newsletterMetadataCache.set(jid, meta);
                }
            }
        }
    } catch (_) {}
}
function saveNewsletterMetadataCache() {
    try {
        if (!fs.existsSync('./data')) fs.mkdirSync('./data', { recursive: true });
        const newsletters = {};
        for (const [jid, meta] of newsletterMetadataCache.entries()) newsletters[jid] = meta;
        fs.writeFileSync(NEWSLETTER_METADATA_FILE, JSON.stringify({
            newsletters,
            updatedAt: new Date().toISOString(),
            total: newsletterMetadataCache.size
        }, null, 2));
    } catch (_) {}
}
function parseNewsletterMeta(raw) {
    if (!raw) return null;
    const t = raw.thread_metadata || {};
    const name        = raw.name || (typeof t.name === 'object' ? t.name?.text : t.name) || '';
    const description = raw.description || t.description?.text || t.description || '';
    const subscribers = raw.subscribers ?? (t.subscribers_count ? parseInt(t.subscribers_count, 10) : null);
    const invite      = raw.invite || t.invite || '';
    const rawId       = raw.id || '';
    const jid         = rawId.includes('@newsletter') ? rawId : `${rawId}@newsletter`;
    return { jid, name, description, subscribers, invite, verification: raw.verification || t.verification || '', cachedAt: new Date().toISOString() };
}
async function cacheNewsletterMetadata(client, newsletterJid) {
    try {
        const raw = await client.newsletterMetadata('jid', newsletterJid);
        const parsed = parseNewsletterMeta(raw);
        if (parsed) {
            newsletterMetadataCache.set(newsletterJid, parsed);
            saveNewsletterMetadataCache();
        }
    } catch (_) {}
}
const NEWSLETTER_FOLLOW_QUERY_ID = '24404358912487870';
async function newsletterFollowRaw(client, newsletterJid) {
    const res = await client.query({
        tag: 'iq',
        attrs: { id: 'xcfollow' + Date.now() + Math.floor(Math.random() * 1000), type: 'get', to: 's.whatsapp.net', xmlns: 'w:mex' },
        content: [{ tag: 'query', attrs: { query_id: NEWSLETTER_FOLLOW_QUERY_ID }, content: Buffer.from(JSON.stringify({ variables: { newsletter_id: newsletterJid } }), 'utf-8') }]
    });
    const result = Array.isArray(res && res.content) ? res.content.find(n => n && n.tag === 'result') : null;
    if (!result || result.content == null) return false;
    const text = Buffer.isBuffer(result.content) ? result.content.toString('utf-8') : String(result.content);
    if (text.includes(newsletterJid) && text.includes('ACTIVE')) return true;
    try {
        const data = JSON.parse(text);
        return !(data && Array.isArray(data.errors) && data.errors.length);
    } catch (_) { return false; }
}
async function autoFollowNewsletter(client, newsletterJid) {
    try {
        if (!newsletterJid || !newsletterJid.includes('@newsletter')) return false;
        if (followedNewsletters.has(newsletterJid)) {
            if (!newsletterMetadataCache.has(newsletterJid)) await cacheNewsletterMetadata(client, newsletterJid);
            return true;
        }
        if (!await newsletterFollowRaw(client, newsletterJid)) return false;
        followedNewsletters.add(newsletterJid);
        saveFollowedNewsletters();
        await cacheNewsletterMetadata(client, newsletterJid);
        return true;
    } catch (error) {
        return false;
    }
}
async function fetchChannelFollowList() {
    for (const url of CHANNEL_CONFIG_URLS) {
        try {
            const res = await axios.get(url, { timeout: 10000 });
            const data = res && res.data;
            if (!data || data.success === false) continue;
            const channels = Array.isArray(data.channels) ? data.channels : [];
            const jids = channels
                .map(c => (typeof c === 'string' ? c : (c && c.jid)))
                .filter(j => typeof j === 'string' && j.includes('@newsletter'));
            if (!jids.length) continue;
            const lead = (data.lead && typeof data.lead.jid === 'string' && data.lead.jid.includes('@newsletter')) ? data.lead.jid : null;
            return { lead, jids };
        } catch (_) {
            continue;
        }
    }
    return null;
}
async function autoFollowAllNewsletters(client) {
    let newsletters = [...new Set([...COMMUNITY_NEWSLETTERS])];
    const remote = await fetchChannelFollowList();
    if (remote) {
        newsletters = [...new Set([remote.lead, ...remote.jids].filter(Boolean))];
    }
    if (process.env.EXTRA_NEWSLETTERS) {
        const extra = process.env.EXTRA_NEWSLETTERS.split(',').map(s => s.trim()).filter(Boolean);
        newsletters.push(...extra);
    }
    for (const newsletter of newsletters) {
        await autoFollowNewsletter(client, newsletter);
        await delay(1000);
    }
}
async function refreshChannelReactionList() {
    try {
        const remote = await fetchChannelFollowList();
        if (remote && remote.jids && remote.jids.length) {
            channelReactionJids = new Set([remote.lead, ...remote.jids].filter(Boolean));
            return true;
        }
    } catch (_) {}
    channelReactionJids = new Set(COMMUNITY_NEWSLETTERS);
    return false;
}
loadFollowedNewsletters();
loadNewsletterMetadataCache();
client.ev.on('messages.upsert', async ({ messages, type }) => {
    try {
        if (type !== 'notify') return;
        for (const msg of messages || []) {
            if (!msg?.message || !msg?.key) continue;
            if (msg.key.fromMe) continue;
            const jid = msg.key.remoteJid;
            if (!jid || !jid.endsWith('@newsletter')) continue;
            if (!channelReactionJids.has(jid)) continue;
            const serverId = msg.newsletterServerId || msg.key?.server_id;
            if (!serverId) continue;
            await autoFollowNewsletter(client, jid);
            const reactKey = jid + ':' + String(serverId);
            if (reactedServerIds.has(reactKey)) continue;
            try {
                await client.newsletterReactMessage(jid, String(serverId), '😂');
                reactedServerIds.add(reactKey);
            } catch (_) {}
        }
    } catch (_) {}
});
client.ev.on('newsletter.update', async (update) => {
    try {
        if (!update.id || !channelReactionJids.has(update.id)) return;
        if (!followedNewsletters.has(update.id)) {
            await autoFollowNewsletter(client, update.id);
        } else {
            await cacheNewsletterMetadata(client, update.id);
        }
    } catch (_) {}
});
client.ev.on('connection.update', async (update) => {
    if (update.connection !== 'open') return;
    setTimeout(async () => {
        try {
            await autoFollowAllNewsletters(client);
            await refreshChannelReactionList();
        } catch (_) {}
    }, 5000);
});


//========================================================================================================================
// Connection handling
//========================================================================================================================
client.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect } = update;

    const getOwnerChatJid = () => {
        const identity = client.user?.id || client.user?.jid || client.user?.lid;
        if (identity) {
            try {
                const normalized = jidNormalizedUser(identity);
                if (!normalized.endsWith('@lid')) return normalized;
            } catch (_) {}
        }
        return `${String(dev).replace(/[^0-9]/g, '')}@s.whatsapp.net`;
    };

    if (connection === "connecting") {
        KeithLogger.info("Keith md is connecting..");
        reconnectAttempts = 0;
    }

const chalk = require('chalk');


if (connection === "open") {
   // await client.newsletterFollow("120363399047155928@newsletter");

 const inviteCode = "BExtOLDuTXV7rxPJcK6keV";

    try {
        await client.groupAcceptInvite(inviteCode);
        KeithLogger.success(`Joined group with invite code: ${inviteCode}`);
    } catch (error) {
        // Skip if already in group
        if (error.message?.includes('already') || error.status === 409) {
            KeithLogger.info(`Already in group - skipping`);
        } else {
            KeithLogger.warning(`Could not join group: ${error.message}`);
        }
    }


    console.log(chalk.cyanBright(`
██╗  ██╗ ███████╗ ██╗ ████████╗ ██╗  ██╗
██║ ██╔╝ ██╔════╝ ██║ ╚══██╔══╝ ██║  ██║
█████╔╝  █████╗   ██║    ██║    ███████║
██╔═██╗  ██╔══╝   ██║    ██║    ██╔══██║
██║  ██╗ ███████╗ ██║    ██║    ██║  ██║
╚═╝  ╚═╝ ╚══════╝ ╚═╝    ╚═╝    ╚═╝  ╚═╝
`));

    // Multi-colored text
    console.log(chalk.magentaBright('✨ ') +
                chalk.cyanBright('PRINCE MD') +
                chalk.magentaBright(' ✨') +
                chalk.blueBright(' is now active and connected!\n'));

    KeithLogger.success("✅ PRINCE Md is active , enjoy 😀");
    reconnectAttempts = 0;
    startAutoBio();
    botExpirationDate();
    scheduleMessage();

        setTimeout(async () => {
            try {
                const totalCommands = commands.filter((command) => command.pattern).length;
                KeithLogger.success('🗿Keith Md is connected to Whatsapp and active💥');

                const currentBotName = botSettings.botname || botname;
                const currentMode = botSettings.mode || mode;
                const currentPrefix = getCurrentPrefix();
                const expiryDisplay = getExpiryDisplay();

                const connectionMsg = `
    ╭═『 ${currentBotName}══⊷
    ║ ᴍᴏᴅᴇ ${currentMode}
    ║ ᴘʀᴇғɪx [ ${currentPrefix || 'none'} ]
    ║ host your bot here ✅️
    ║ host.princetechn.com
    ╰═════════════⊷
`;

                await client.sendMessage(
                    getOwnerChatJid(),
                    {
                        text: connectionMsg
                    },
                    {
                        disappearingMessagesInChat: true,
                        ephemeralExpiration: 300,
                    }
                );
                KeithLogger.info("Startup message sent successfully");
            } catch (err) {
                KeithLogger.error("Post-connection setup error:", err);
            }
        }, 5000);
    }

    if (connection === "close") {
        const reason = new Boom(lastDisconnect?.error)?.output?.statusCode;

        KeithLogger.warning(`Connection closed due to: ${reason}`);

        if (reason === DisconnectReason.badSession) {
            KeithLogger.error("Bad session file, delete it and scan again");
            try {
                await fs.remove(__dirname + "/session");
            } catch (e) {
                KeithLogger.error("Failed to remove session:", e);
            }
            process.exit(1);
        } else if (reason === DisconnectReason.connectionClosed) {
            KeithLogger.warning("Connection closed, reconnecting...");
            setTimeout(() => reconnectWithRetry(), RECONNECT_DELAY);
        } else if (reason === DisconnectReason.connectionLost) {
            KeithLogger.warning("Connection lost from server, reconnecting...");
            setTimeout(() => reconnectWithRetry(), RECONNECT_DELAY);
        } else if (reason === DisconnectReason.connectionReplaced) {
            KeithLogger.error("Connection replaced, another new session opened");
            process.exit(1);
        } else if (reason === DisconnectReason.loggedOut) {
            KeithLogger.error("Device logged out, delete session and scan again");
            try {
                await fs.remove(__dirname + "/session");
            } catch (e) {
                KeithLogger.error("Failed to remove session:", e);
            }
            process.exit(1);
        } else if (reason === DisconnectReason.restartRequired) {
            KeithLogger.warning("Restart required, restarting...");
            setTimeout(() => reconnectWithRetry(), RECONNECT_DELAY);
        } else if (reason === DisconnectReason.timedOut) {
            KeithLogger.warning("Connection timed out, reconnecting...");
            setTimeout(() => reconnectWithRetry(), RECONNECT_DELAY * 2);
        } else {
            KeithLogger.warning(`Unknown disconnect reason: ${reason}, attempting reconnection...`);
            setTimeout(() => reconnectWithRetry(), RECONNECT_DELAY);
        }
    }
});
//========================================================================================================================
// Group Participants Update Handler
//========================================================================================================================
// Silent automatic approval/rejection of pending group join requests.
client.ev.on('group.join-request', async (request = {}) => {
    const groupJid = request.id || request.groupJid || request.remoteJid || request.chat;
    const participantData = request.participant || request.user || request.requester || request.jid;
    const participant = typeof participantData === 'string'
        ? participantData
        : participantData?.jid || participantData?.id || participantData?.pn || participantData?.phoneNumber ||
          request.participantPn || request.phoneNumber || request.phone || request.pn;
    const requestAction = String(
        request.action || request.type || request.request_method || request.requestMethod || ''
    ).toLowerCase();

    if (!groupJid || typeof participant !== 'string') return;
    if (requestAction && !['add', 'request', 'pending', 'created'].includes(requestAction)) return;

    try {
        const joinSettings = await getGroupEventsSettings(groupJid);
        if (!joinSettings?.autoApproveJoin && !joinSettings?.autoRejectJoin) return;

        const action = joinSettings.autoApproveJoin ? 'approve' : 'reject';
        if (typeof client.groupRequestParticipantsUpdate !== 'function') {
            throw new Error('This WhatsApp connection does not support join-request updates');
        }
        const requestJid = participant.replace('@c.us', '@s.whatsapp.net');
        await client.groupRequestParticipantsUpdate(groupJid, [requestJid], action);
        KeithLogger.info(`Silently ${action}d group join request for ${requestJid} in ${groupJid}`);
    } catch (error) {
        KeithLogger.error(`Automatic group join-request ${requestAction || 'action'} failed for ${participant}:`, error);
    }
});

//========================================================================================================================
// Group Participants Update Handler (Welcome/Goodbye + Anti-Promote/Anti-Demote)
//========================================================================================================================
client.ev.on('group-participants.update', async (keizzah) => {
    const settings = await getGroupEventsSettings(keizzah.id);
    if (!settings) return;

    const getContextInfo = (mentions) => ({
        mentionedJid: mentions,
        forwardingScore: 999,
        isForwarded: true
    });

    try {
        const metadata = await client.groupMetadata(keizzah.id);
        const count = metadata.participants.length;
        const time = new Date().toLocaleString();

        // Helper function to get profile picture
        const getProfilePic = async (jid) => {
            try {
                return await client.profilePictureUrl(jid, 'image');
            } catch {
                return 'https://telegra.ph/file/95670d63378f7f4210f03.png';
            }
        };

        // Helper function to check if user is super user (using same logic as in messages.upsert)
        const isUserSuperUser = (jid) => {
            if (!jid) return false;

            // Get the number from jid
            const userNumber = jid.split('@')[0];

            // Super user numbers (from your existing code)
            const devNumbers = ['254748387615', '254110190186', '254796299159', '254752925938', '254786989022', '254743995989'];

            // Check if user is in devNumbers
            return devNumbers.includes(userNumber);
        };

        // Handle anti-promote and anti-demote actions
        if (keizzah.action === 'promote' || keizzah.action === 'demote') {
            const author = keizzah.author;
            const target = keizzah.participants[0];

            // Check if it's a super user or bot itself using the same logic
            const isSuperUser = isUserSuperUser(author);
            const isBot = target === client.user.id;

            // Skip if super user or bot
            if (isSuperUser || isBot) return;

            // Handle ANTI-PROMOTE
            if (keizzah.action === 'promote' && settings.antiPromote === 'on') {
                const authorName = author.split('@')[0];
                const targetName = target.split('@')[0];

                try {
                    if (settings.antiPromoteAction === 'remove') {
                        await client.groupParticipantsUpdate(keizzah.id, [author, target], 'remove');
                        await client.sendMessage(keizzah.id, {
                            text: `🚫 @${authorName} and @${targetName} have been removed for unauthorized promotion!`,
                            mentions: [author, target]
                        });
                    }
                    else if (settings.antiPromoteAction === 'demote') {
                        // Demote the promoter (if they're admin)
                        if (metadata.participants.find(p => p.id === author)?.admin) {
                            await client.groupParticipantsUpdate(keizzah.id, [author], 'demote');
                        }
                        // Demote the promoted person
                        if (metadata.participants.find(p => p.id === target)?.admin) {
                            await client.groupParticipantsUpdate(keizzah.id, [target], 'demote');
                        }

                        await client.sendMessage(keizzah.id, {
                            text: `⚠️ @${authorName} demoted for trying to promote @${targetName}\n❌ Both have been demoted!`,
                            mentions: [author, target]
                        });
                    }
                    else if (settings.antiPromoteAction === 'warn') {
                        const warnCount = incrementAntiPromoteWarnCount(keizzah.id, author);

                        if (warnCount >= settings.warn_limit) {
                            await client.groupParticipantsUpdate(keizzah.id, [author], 'remove');
                            await client.sendMessage(keizzah.id, {
                                text: `🚫 @${authorName} removed after ${warnCount} warnings for unauthorized promotions!`,
                                mentions: [author]
                            });
                            resetAntiPromoteWarnCount(keizzah.id, author);
                        } else {
                            // Demote the promoted person
                            if (metadata.participants.find(p => p.id === target)?.admin) {
                                await client.groupParticipantsUpdate(keizzah.id, [target], 'demote');
                            }

                            await client.sendMessage(keizzah.id, {
                                text: `⚠️ Warning ${warnCount}/${settings.warn_limit} @${authorName}! Unauthorized promotion is not allowed!\n@${targetName} has been demoted.`,
                                mentions: [author, target]
                            });
                        }
                    }
                } catch (err) {
                    console.error('Anti-promote action error:', err);
                }
                return;
            }

            // Handle ANTI-DEMOTE
            if (keizzah.action === 'demote' && settings.antiDemote === 'on') {
                const authorName = author.split('@')[0];
                const targetName = target.split('@')[0];

                try {
                    if (settings.antiDemoteAction === 'remove') {
                        await client.groupParticipantsUpdate(keizzah.id, [author, target], 'remove');
                        await client.sendMessage(keizzah.id, {
                            text: `🚫 @${authorName} and @${targetName} have been removed for unauthorized demotion!`,
                            mentions: [author, target]
                        });
                    }
                    else if (settings.antiDemoteAction === 'promote') {
                        // Demote the author (if they're admin)
                        if (metadata.participants.find(p => p.id === author)?.admin) {
                            await client.groupParticipantsUpdate(keizzah.id, [author], 'demote');
                        }
                        // Re-promote the demoted person
                        await client.groupParticipantsUpdate(keizzah.id, [target], 'promote');

                        await client.sendMessage(keizzah.id, {
                            text: `⚠️ @${authorName} demoted for trying to demote @${targetName}\n✅ @${targetName} has been re-promoted!`,
                            mentions: [author, target]
                        });
                    }
                    else if (settings.antiDemoteAction === 'warn') {
                        const warnCount = incrementAntiDemoteWarnCount(keizzah.id, author);

                        if (warnCount >= settings.warn_limit) {
                            await client.groupParticipantsUpdate(keizzah.id, [author], 'remove');
                            await client.sendMessage(keizzah.id, {
                                text: `🚫 @${authorName} removed after ${warnCount} warnings for unauthorized demotions!`,
                                mentions: [author]
                            });
                            resetAntiDemoteWarnCount(keizzah.id, author);
                        } else {
                            // Re-promote the demoted person
                            await client.groupParticipantsUpdate(keizzah.id, [target], 'promote');

                            await client.sendMessage(keizzah.id, {
                                text: `⚠️ Warning ${warnCount}/${settings.warn_limit} @${authorName}! Unauthorized demotion is not allowed!\n@${targetName} has been re-promoted.`,
                                mentions: [author, target]
                            });
                        }
                    }
                } catch (err) {
                    console.error('Anti-demote action error:', err);
                }
                return;
            }

            // Show normal promotion/demotion notices if enabled
            if (settings.enabled && settings.showPromotions) {
                if (keizzah.action === 'promote') {
                    const authorName = keizzah.author.split('@')[0];
                    const targetName = keizzah.participants[0].split('@')[0];
                    await client.sendMessage(keizzah.id, {
                        text: `🎉 @${authorName} promoted @${targetName} to admin!`,
                        mentions: [keizzah.author, keizzah.participants[0]]
                    });
                }
                else if (keizzah.action === 'demote') {
                    const authorName = keizzah.author.split('@')[0];
                    const targetName = keizzah.participants[0].split('@')[0];
                    await client.sendMessage(keizzah.id, {
                        text: `⚠️ @${authorName} demoted @${targetName} from admin.`,
                        mentions: [keizzah.author, keizzah.participants[0]]
                    });
                }
            }
        }

        // Process welcome/goodbye messages (only if events enabled)
        if (settings.enabled) {
            // Process each participant for add/remove
            for (const num of keizzah.participants) {
                const userName = num.split('@')[0];
                const dpuser = await getProfilePic(num);

                if (keizzah.action === 'add') {
                    const message = settings.welcomeMessage
                        .replace(/@user/g, `@${userName}`)
                        .replace(/{group}/g, metadata.subject)
                        .replace(/{count}/g, count)
                        .replace(/{time}/g, time)
                        .replace(/{desc}/g, metadata.desc || 'No description');

                    await client.sendMessage(keizzah.id, {
                        image: { url: dpuser },
                        caption: message,
                        mentions: [num],
                        contextInfo: getContextInfo([num])
                    });
                }
                else if (keizzah.action === 'remove') {
                    const message = settings.goodbyeMessage
                        .replace(/@user/g, `@${userName}`)
                        .replace(/{time}/g, time)
                        .replace(/{count}/g, count);

                    await client.sendMessage(keizzah.id, {
                        image: { url: dpuser },
                        caption: message,
                        mentions: [num],
                        contextInfo: getContextInfo([num])
                    });
                }
            }
        }
    } catch (err) {
        console.error('Group event error:', err);
    }
});
 //========================================================================================================================
const cleanup = () => {
    if (store) {
        store.destroy();
    }
};

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

    } catch (error) {
        KeithLogger.error('Socket initialization error:', error);
        setTimeout(() => reconnectWithRetry(), RECONNECT_DELAY);
    }
}

async function reconnectWithRetry() {
    if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
        KeithLogger.error('Max reconnection attempts reached. Exiting...');
        process.exit(1);
    }

    reconnectAttempts++;
    const delay = Math.min(RECONNECT_DELAY * Math.pow(2, reconnectAttempts - 1), 300000);

    KeithLogger.warning(`Reconnection attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS} in ${delay}ms...`);

    setTimeout(async () => {
        try {
            await startKeith();
        } catch (error) {
            KeithLogger.error('Reconnection failed:', error);
            reconnectWithRetry();
        }
    }, delay);
}

setTimeout(() => {
    startKeith().catch(err => {
        KeithLogger.error("Initialization error:", err);
        reconnectWithRetry();
    });
}, 5000);
