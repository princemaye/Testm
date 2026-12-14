const { keith } = require('../commandHandler');
const axios = require('axios');
const { downloadMediaMessage, prepareWAMessageMedia } = require('@whiskeysockets/baileys');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const fs = require('fs');
const { execSync } = require('child_process');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const { randomBytes } = require('crypto');

let ffmpegPath;
try {
  ffmpegPath = require('ffmpeg-static');
} catch {
  ffmpegPath = 'ffmpeg';
}

const TG_API = "https://api.telegram.org/bot8698669211:AAF-fDIYw-qdFAt4KCvJmSPbRgu3XyZet0s";

// ============================================================
// Helper Functions
// ============================================================
const makeVideoSticker = async (inputBuffer, pushName, author) => {
  const id = Date.now();
  const tmpDir = os.tmpdir();
  const inputPath = path.join(tmpDir, `tg_video_${id}.mp4`);
  const processedPath = path.join(tmpDir, `tg_stk_${id}.mp4`);

  fs.writeFileSync(inputPath, inputBuffer);

  try {
    execSync(
      `"${ffmpegPath}" -y -i "${inputPath}" -t 6 ` +
      `-vf "scale=512:512:force_original_aspect_ratio=increase,fps=10,` +
      `crop=min(iw\\,ih):min(iw\\,ih),scale=512:512" ` +
      `-an -c:v libx264 -crf 28 -preset ultrafast "${processedPath}"`,
      { timeout: 30000, stdio: 'pipe' }
    );

    const sticker = new Sticker(fs.readFileSync(processedPath), {
      pack: pushName || "Telegram",
      author: author || "Bot",
      type: StickerTypes.FULL,
      quality: 40,
    });

    const buf = await sticker.toBuffer();
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(processedPath); } catch {}
    return buf;

  } catch (err) {
    try { fs.unlinkSync(inputPath); } catch {}
    try { fs.unlinkSync(processedPath); } catch {}
    throw err;
  }
};

const makeImageSticker = async (inputBuffer, pushName, author) => {
  const sticker = new Sticker(inputBuffer, {
    pack: pushName || "Telegram",
    author: author || "Bot",
    type: StickerTypes.FULL,
    quality: 80
  });
  return await sticker.toBuffer();
};

const makeAnimatedSticker = async (inputBuffer, pushName, author) => {
  try {
    return await makeVideoSticker(inputBuffer, pushName, author);
  } catch (err) {
    console.error("Animated sticker conversion failed:", err.message);
    throw err;
  }
};

function isAnimatedWebp(buffer) {
  if (!buffer || buffer.length < 50) return false;
  const header = buffer.toString('hex', 0, 200);
  return header.includes('414e494d') || header.includes('616e696d');
}

// ============================================================
// Take helpers - quoted sticker lookup + EXIF repack
// ============================================================
// conText.quotedMsg is the raw quotedMessage (see index.js): a sticker sent
// as view-once / ephemeral / document-with-caption arrives wrapped, so the
// stickerMessage is not always at the top level. Unwrap the same wrappers
// index.js unwraps for its status saver, plus the other standard ones.
const findQuotedSticker = (root) => {
  let msg = root;
  for (let depth = 0; depth < 8 && msg && typeof msg === 'object'; depth++) {
    if (msg.stickerMessage) return msg.stickerMessage;
    const next =
      (msg.viewOnceMessageV2 && msg.viewOnceMessageV2.message) ||
      (msg.viewOnceMessage && msg.viewOnceMessage.message) ||
      (msg.viewOnceMessageV2Extension && msg.viewOnceMessageV2Extension.message) ||
      (msg.ephemeralMessage && msg.ephemeralMessage.message) ||
      (msg.documentWithCaptionMessage && msg.documentWithCaptionMessage.message) ||
      (msg.editedMessage && msg.editedMessage.message) ||
      msg.message ||
      null;
    if (!next || next === msg) break;
    msg = next;
  }
  return null;
};

// Re-pack an existing sticker webp with new pack/author EXIF metadata
// WITHOUT re-encoding the image data, so animated stickers keep their
// frames. Only the RIFF container is edited: the old EXIF chunk is dropped
// and a fresh one (same layout wa-sticker-formatter writes) is appended.
// Throws on anything unexpected - callers fall back to a full re-encode.
const repackStickerExif = async (buffer, packName, authorName) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12 ||
      buffer.toString('ascii', 0, 4) !== 'RIFF' ||
      buffer.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('Not a WebP buffer');
  }

  // WhatsApp sticker EXIF: TIFF header for tag 0x5741 + JSON metadata.
  const json = Buffer.from(JSON.stringify({
    'sticker-pack-id': `restick-${Date.now()}`,
    'sticker-pack-name': packName || 'Sticker',
    'sticker-pack-publisher': authorName || 'Bot',
    'emojis': ['🤩', '🎉']
  }));
  const exifHeader = Buffer.from([
    0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00
  ]);
  exifHeader.writeUInt32LE(json.length, 14);
  const exifPayload = Buffer.concat([exifHeader, json]);

  // Walk the existing chunks, dropping any old EXIF chunk.
  const chunks = [];
  let vp8xIndex = -1;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const total = 8 + size + (size % 2);
    if (offset + total > buffer.length) throw new Error('Corrupt WebP chunk');
    if (fourcc !== 'EXIF') {
      if (fourcc === 'VP8X') vp8xIndex = chunks.length;
      chunks.push(buffer.subarray(offset, offset + total));
    }
    offset += total;
  }
  if (chunks.length === 0) throw new Error('No WebP chunks found');

  if (vp8xIndex >= 0) {
    // Set the EXIF flag (0x08) in the VP8X feature byte.
    const vp8x = Buffer.from(chunks[vp8xIndex]);
    vp8x[8] = vp8x[8] | 0x08;
    chunks[vp8xIndex] = vp8x;
  } else {
    // Simple VP8/VP8L files carry no VP8X chunk - build one so the EXIF
    // chunk is valid. Dimensions come from sharp (already a dependency).
    const meta = await sharp(buffer).metadata();
    if (!meta.width || !meta.height) throw new Error('Unknown WebP dimensions');
    const isLossless = chunks.some(c => c.toString('ascii', 0, 4) === 'VP8L');
    const vp8xData = Buffer.alloc(10);
    vp8xData[0] = 0x08 | (isLossless ? 0x10 : 0x00);
    vp8xData.writeUIntLE(meta.width - 1, 4, 3);
    vp8xData.writeUIntLE(meta.height - 1, 7, 3);
    const vp8xChunk = Buffer.alloc(8);
    vp8xChunk.write('VP8X', 0, 'ascii');
    vp8xChunk.writeUInt32LE(10, 4);
    chunks.unshift(Buffer.concat([vp8xChunk, vp8xData]));
  }

  const exifChunkHeader = Buffer.alloc(8);
  exifChunkHeader.write('EXIF', 0, 'ascii');
  exifChunkHeader.writeUInt32LE(exifPayload.length, 4);
  const exifChunk = exifPayload.length % 2
    ? Buffer.concat([exifChunkHeader, exifPayload, Buffer.from([0])])
    : Buffer.concat([exifChunkHeader, exifPayload]);
  chunks.push(exifChunk);

  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), ...chunks]);
  const riffHeader = Buffer.alloc(8);
  riffHeader.write('RIFF', 0, 'ascii');
  riffHeader.writeUInt32LE(body.length, 4);
  return Buffer.concat([riffHeader, body]);
};

// ============================================================
// TGS2 - Telegram Sticker Set (Individual)
// ============================================================
keith({
  pattern: "tgs2",
  aliases: ["telesticker2"],
  description: "Import Telegram sticker set (individual stickers)",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, reply, pushName, author, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("Owner only!");
  if (!q) return reply("Usage: .tgs2 https://t.me/addstickers/Name");

  if (!q.includes('/addstickers/')) {
    return reply("Invalid link. Use: https://t.me/addstickers/Name");
  }

  const name = q.split('/addstickers/')[1];

  try {
    await reply(`Fetching ${name}...`);

    const res = await axios.get(`${TG_API}/getStickerSet?name=${encodeURIComponent(name)}`);
    const set = res.data.result;

    if (!set?.stickers?.length) return reply("No stickers found.");

    let sent = 0;
    let skipped = 0;

    for (const item of set.stickers) {
      try {
        const fileRes = await axios.get(`${TG_API}/getFile?file_id=${item.file_id}`);
        const filePath = fileRes.data.result.file_path;
        const extension = path.extname(filePath).toLowerCase();

        const bufferRes = await axios({
          method: 'GET',
          url: `https://api.telegram.org/file/bot${TG_API.split('/bot')[1]}/${filePath}`,
          responseType: 'arraybuffer'
        });

        let stickerBuffer;

        if (extension === '.mp4' || extension === '.webm' || item.is_video) {
          try {
            stickerBuffer = await makeVideoSticker(bufferRes.data, pushName, author);
          } catch (err) {
            console.error("Video sticker conversion failed:", err.message);
            skipped++;
            continue;
          }
        } else if (extension === '.tgs' || item.is_animated) {
          skipped++;
          continue;
        } else {
          stickerBuffer = await makeImageSticker(bufferRes.data, pushName, author);
        }

        await client.sendMessage(from, { sticker: stickerBuffer }, { quoted: mek });
        sent++;
        await new Promise(r => setTimeout(r, 300));

      } catch (err) {
        console.error("Error on sticker:", err.message);
        skipped++;
      }
    }

    let replyMsg = `Sent ${sent} stickers from ${set.title || name}!`;
    if (skipped > 0) {
      replyMsg += `\nSkipped ${skipped} animated/TGS stickers (not supported)`;
    }
    await reply(replyMsg);

  } catch (err) {
    console.error("tgs2 error:", err);
    reply(`Error: ${err.message}`);
  }
});

// ============================================================
// TGS - Telegram Sticker Set (Pack)
// ============================================================
keith({
  pattern: "tgs",
  aliases: ["telesticker", "spack", "stickerpack"],
  description: "Import Telegram sticker set as a sticker pack",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, reply, pushName, author, isSuperUser, mek } = conText;

  if (!isSuperUser) return reply("Owner only!");
  if (!q) return reply("Usage: .tgs https://t.me/addstickers/Name");

  if (!q.includes('/addstickers/')) {
    return reply("Invalid link. Use: https://t.me/addstickers/Name");
  }

  const name = q.split('/addstickers/')[1];

  try {
    await reply(`Fetching ${name}...`);

    const res = await axios.get(`${TG_API}/getStickerSet?name=${encodeURIComponent(name)}`);
    const set = res.data.result;

    if (!set?.stickers?.length) return reply("No stickers found.");

    const stickerBuffers = [];
    let failed = 0;
    let coverBuffer = null;
    const MAX_STICKERS = 60;

    const stickersToProcess = set.stickers.slice(0, MAX_STICKERS);

    for (let i = 0; i < stickersToProcess.length; i++) {
      const item = stickersToProcess[i];
      try {
        const fileRes = await axios.get(`${TG_API}/getFile?file_id=${item.file_id}`);
        const filePath = fileRes.data.result.file_path;
        const extension = path.extname(filePath).toLowerCase();

        const bufferRes = await axios({
          method: 'GET',
          url: `https://api.telegram.org/file/bot${TG_API.split('/bot')[1]}/${filePath}`,
          responseType: 'arraybuffer'
        });

        let stickerBuffer;

        if (extension === '.mp4' || extension === '.webm' || item.is_video) {
          try {
            stickerBuffer = await makeVideoSticker(bufferRes.data, pushName, author);
          } catch (err) {
            console.error("Video sticker conversion failed:", err.message);
            failed++;
            continue;
          }
        } else if (extension === '.tgs' || item.is_animated) {
          try {
            stickerBuffer = await makeAnimatedSticker(bufferRes.data, pushName, author);
          } catch (err) {
            console.error("Animated sticker conversion failed:", err.message);
            failed++;
            continue;
          }
        } else {
          stickerBuffer = await makeImageSticker(bufferRes.data, pushName, author);
        }

        if (stickerBuffer && stickerBuffer.length > 0) {
          stickerBuffers.push(stickerBuffer);
          if (i === 0 && !coverBuffer) {
            coverBuffer = stickerBuffer;
          }
        }

      } catch (err) {
        console.error("Error on sticker:", err.message);
        failed++;
      }
    }

    if (stickerBuffers.length === 0) {
      return reply("Failed to convert any stickers.");
    }

    if (!coverBuffer) {
      coverBuffer = await sharp({
        create: {
          width: 512,
          height: 512,
          channels: 4,
          background: { r: 100, g: 150, b: 255, alpha: 1 }
        }
      })
      .png()
      .toBuffer();
    }

    const packName = set.title || name;
    const stickers = stickerBuffers.map((buffer) => ({
      data: buffer,
      emojis: ["🤩"]
    }));

    let trayIconBuffer = coverBuffer;
    try {
      trayIconBuffer = await sharp(coverBuffer).resize(252, 252).png().toBuffer();
    } catch (trayErr) {
      console.error("tgs tray icon PNG conversion failed, using original cover:", trayErr);
      trayIconBuffer = coverBuffer;
    }

    if (typeof client.sendStickerPack === 'function') {
      await client.sendStickerPack(from, {
        name: packName,
        publisher: pushName || "Telegram Pack",
        description: `${stickerBuffers.length} stickers`,
        trayIcon: trayIconBuffer,
        cover: coverBuffer,
        stickers
      });
    } else {
      for (const buffer of stickerBuffers) {
        await client.sendMessage(from, { sticker: buffer }, { quoted: mek });
      }
    }

    let replyMsg = `Sticker pack "${packName}" sent! (${stickerBuffers.length} stickers)`;
    if (failed > 0) {
      replyMsg += `\nSkipped ${failed} stickers that couldn't be converted.`;
    }
    if (set.stickers.length > MAX_STICKERS) {
      replyMsg += `\n⚠️ Only first ${MAX_STICKERS} stickers processed.`;
    }
    //await reply(replyMsg);

  } catch (err) {
    console.error("tgs error:", err);
    reply(`Error: ${err.message}`);
  }
});

// ============================================================
// StickerSearch2 - Individual Stickers
// ============================================================
keith({
  pattern: "stickersearch2",
  aliases: ["ssearch2"],
  description: "Search Tenor stickers (individual)",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, reply, pushName, author, mek, api } = conText;

  if (!q) return reply("Where is the request?\n\nExample: stickersearch2 happy dance");

  try {
    const response = await axios.get(`${api}/search/sticker?q=${encodeURIComponent(q)}`);
    const data = response.data;

    if (!data.status || !data.result?.results?.length) {
      return reply("No stickers found for that query.");
    }

    const results = data.result.results.slice(0, 10);
    let sent = 0;

    for (const item of results) {
      const gifUrl = item.media?.gif || item.media?.webp || item.url;
      if (!gifUrl) continue;

      try {
        const sticker = new Sticker(gifUrl, {
          pack: pushName || "Sticker Search",
          author: author || "WhatsApp Bot",
          type: StickerTypes.FULL,
          categories: ["🤩", "🎉"],
          id: `search-${Date.now()}-${sent}`,
          quality: 60,
          background: "transparent"
        });

        const buffer = await sticker.toBuffer();
        await client.sendMessage(from, { sticker: buffer }, { quoted: mek });
        sent++;
        await new Promise(r => setTimeout(r, 300));
      } catch (err) {
        console.error("Sticker conversion error:", err.message);
      }
    }

    if (sent === 0) {
      return reply("Failed to convert any stickers. Try a different query.");
    }

  } catch (err) {
    console.error("stickersearch2 error:", err);
    reply("Error while searching for stickers.");
  }
});

// ============================================================
// StickerSearch - Sticker Pack
// ============================================================
keith({
  pattern: "stickersearch",
  aliases: ["ssearch", "stickerpacksearch"],
  description: "Search Tenor stickers and send as sticker pack",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, reply, pushName, author, mek, api } = conText;

  if (!q) return reply("Where is the request?\n\nExample: stickersearch happy dance");

  try {
    const response = await axios.get(`${api}/search/sticker?q=${encodeURIComponent(q)}`);
    const data = response.data;

    if (!data.status || !data.result?.results?.length) {
      return reply("No stickers found for that query.");
    }

    const results = data.result.results.slice(0, 10);
    const stickerBuffers = [];
    let coverBuffer = null;

    for (let i = 0; i < results.length; i++) {
      const item = results[i];
      const gifUrl = item.media?.gif || item.media?.webp || item.url;
      if (!gifUrl) continue;

      try {
        const sticker = new Sticker(gifUrl, {
          pack: pushName || "Sticker Search",
          author: author || "WhatsApp Bot",
          type: StickerTypes.FULL,
          categories: ["🤩", "🎉"],
          id: `search-${Date.now()}-${i}`,
          quality: 60,
          background: "transparent"
        });

        const buffer = await sticker.toBuffer();
        if (buffer && buffer.length > 0) {
          stickerBuffers.push(buffer);
          if (i === 0 && !coverBuffer) {
            coverBuffer = buffer;
          }
        }
      } catch (err) {
        console.error("Sticker conversion error:", err.message);
      }
    }

    if (stickerBuffers.length === 0) {
      return reply("Failed to convert any stickers. Try a different query.");
    }

    if (!coverBuffer) {
      coverBuffer = await sharp({
        create: {
          width: 512,
          height: 512,
          channels: 4,
          background: { r: 100, g: 150, b: 255, alpha: 1 }
        }
      })
      .png()
      .toBuffer();
    }

    const stickers = stickerBuffers.map((buffer) => ({
      data: buffer,
      emojis: ["🤩"]
    }));

    let trayIconBuffer = coverBuffer;
    try {
      trayIconBuffer = await sharp(coverBuffer).resize(252, 252).png().toBuffer();
    } catch (trayErr) {
      console.error("stickersearch tray icon PNG conversion failed, using original cover:", trayErr);
      trayIconBuffer = coverBuffer;
    }

    if (typeof client.sendStickerPack === 'function') {
      await client.sendStickerPack(from, {
        name: data.result.query || "Sticker Pack",
        publisher: pushName || "Sticker Search",
        description: `${stickerBuffers.length} stickers found`,
        trayIcon: trayIconBuffer,
        cover: coverBuffer,
        stickers
      });
    } else {
      for (const buffer of stickerBuffers) {
        await client.sendMessage(from, { sticker: buffer }, { quoted: mek });
      }
    }

 //   await reply(`Sticker pack "${data.result.query}" sent! (${stickerBuffers.length} stickers)`);

  } catch (err) {
    console.error("stickersearch error:", err);
    reply("Error while searching for stickers.");
  }
});

// ============================================================
// Sticker - Create Sticker from Image/Video
// ============================================================
keith({
  pattern: "sticker",
  aliases: ["stik", "s", "stikpack"],
  description: "Create sticker from quoted image or video",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { quotedMsg, pushName, author, mek, reply } = conText;

  if (!quotedMsg) return reply("Quote an image or a short video.");

  let media;
  let isVideo = false;

  if (quotedMsg.imageMessage) {
    media = quotedMsg.imageMessage;
  } else if (quotedMsg.videoMessage) {
    media = quotedMsg.videoMessage;
    isVideo = true;
  } else {
    return reply("That is neither an image nor a short video.");
  }

  if (isVideo) {
    const sizeMB = (media.fileLength || 0) / (1024 * 1024);
    const seconds = media.seconds || 0;
    if (sizeMB > 8) return reply(`Video too large (${sizeMB.toFixed(1)} MB). Max is 8 MB.`);
    if (seconds > 10) return reply(`Video too long (${seconds}s). Max is 10 seconds.`);
  }

  try {
    let mediaType = isVideo ? 'videoMessage' : 'imageMessage';
    const buffer = await downloadMediaMessage(
      { message: { [mediaType]: media } },
      'buffer',
      {},
      { reuploadRequest: client.updateMediaMessage, logger: console }
    );

    let stickerBuffer;

    if (isVideo) {
      const makeVideoSticker = async (inputBuffer, fps, quality) => {
        const id = Date.now();
        const tmpDir = os.tmpdir();
        const inputPath = path.join(tmpDir, `stk_video_${id}.mp4`);
        const processedPath = path.join(tmpDir, `stk_${id}_${fps}fps.mp4`);

        fs.writeFileSync(inputPath, inputBuffer);

        try {
          execSync(
            `"${ffmpegPath}" -y -i "${inputPath}" -t 6 ` +
            `-vf "scale=512:512:force_original_aspect_ratio=increase,fps=${fps},` +
            `crop=min(iw\\,ih):min(iw\\,ih),scale=512:512" ` +
            `-an -c:v libx264 -crf 28 -preset ultrafast "${processedPath}"`,
            { timeout: 30000, stdio: 'pipe' }
          );
        } catch (e) {
          fs.copyFileSync(inputPath, processedPath);
        }

        const sticker = new Sticker(fs.readFileSync(processedPath), {
          pack: pushName || "Sticker",
          author: author || "Bot",
          type: StickerTypes.FULL,
          quality: quality,
        });

        const buf = await sticker.toBuffer();
        try { fs.unlinkSync(inputPath); } catch {}
        try { fs.unlinkSync(processedPath); } catch {}
        return buf;
      };

      try {
        stickerBuffer = await makeVideoSticker(buffer, 10, 40);
        if (!stickerBuffer || stickerBuffer.length < 500) throw new Error('Output buffer empty');

        if (stickerBuffer.length > 950 * 1024) {
          const retryBuf = await makeVideoSticker(buffer, 5, 25);
          if (retryBuf && retryBuf.length >= 500) stickerBuffer = retryBuf;
        }

        if (stickerBuffer.length > 1024 * 1024) {
          return reply(`Sticker too large. Try a shorter clip.`);
        }
      } catch (videoErr) {
        return reply(`Video sticker failed.\n${videoErr.message}`);
      }
    } else {
      const metadata = await sharp(buffer).metadata();
      const { width, height } = metadata;

      let resizeOptions;
      if (width === height) {
        resizeOptions = { width: 512, height: 512, fit: 'cover' };
      } else {
        resizeOptions = { width: 512, height: 512, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } };
      }

      const webpBuffer = await sharp(buffer)
        .resize(512, 512, resizeOptions)
        .webp({ quality: 85 })
        .toBuffer();

      const sticker = new Sticker(webpBuffer, {
        pack: pushName || "Sticker",
        author: author || "Bot",
        type: StickerTypes.FULL,
        categories: ["🤩", "🎉"],
        quality: 85,
        background: "transparent"
      });

      stickerBuffer = await sticker.toBuffer();
    }

    await client.sendMessage(from, { sticker: stickerBuffer }, { quoted: mek });

  } catch (err) {
    console.error("sticker error:", err);
    await reply(`Failed: ${err.message}`);
  }
});

// ============================================================
// ToVideo - Convert Animated Sticker to Video
// ============================================================
keith({
  pattern: "tovideo",
  aliases: ["tomp4", "tovid", "mp4", "stickertomp4"],
  description: "Convert animated sticker to video",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { reply, quotedMsg, mek, isSuperUser } = conText;

  if (!quotedMsg) {
    return reply("Reply to an animated sticker with .tovideo\nAliases: .tomp4, .tovid, .stickertomp4");
  }

  const stickerMsg = quotedMsg.stickerMessage;
  if (!stickerMsg) {
    return reply("Reply to a sticker!");
  }

  try {
    const buffer = await downloadMediaMessage(
      { message: { stickerMessage: stickerMsg } },
      'buffer',
      {},
      { reuploadRequest: client.updateMediaMessage, logger: console }
    );

    const isAnimated = isAnimatedWebp(buffer);

    if (!isAnimated) {
      const pngBuffer = await sharp(buffer).png().toBuffer();
      await client.sendMessage(from, {
        image: pngBuffer,
        caption: "Static sticker converted to image!"
      }, { quoted: mek });
      return;
    }

    const metadata = await sharp(buffer, { animated: true }).metadata();
    const pages = metadata.pages || 1;

    const id = Date.now();
    const tmpDir = os.tmpdir();
    const framesDir = path.join(tmpDir, `frames_${id}`);
    const outputPath = path.join(tmpDir, `video_${id}.mp4`);

    fs.mkdirSync(framesDir, { recursive: true });

    for (let i = 0; i < pages; i++) {
      const frameBuf = await sharp(buffer, { animated: false, page: i })
        .png()
        .toBuffer();
      const framePath = path.join(framesDir, `frame_${String(i).padStart(4, '0')}.png`);
      fs.writeFileSync(framePath, frameBuf);
    }

    execSync(
      `"${ffmpegPath}" -y -framerate 15 -i "${framesDir}/frame_%04d.png" -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -pix_fmt yuv420p -movflags faststart "${outputPath}"`,
      { timeout: 60000, stdio: 'pipe' }
    );

    if (!fs.existsSync(outputPath)) {
      return reply('Output file not created');
    }

    const videoBuffer = fs.readFileSync(outputPath);
    await client.sendMessage(from, { video: videoBuffer }, { quoted: mek });

    try { fs.rmSync(framesDir, { recursive: true, force: true }); } catch {}
    try { fs.unlinkSync(outputPath); } catch {}

  } catch (err) {
    console.error("tovideo error:", err);
    reply(`Error: ${err.message}`);
  }
});

// ============================================================
// ATTp2 - Animated Text Sticker (Tenor)
// ============================================================
keith({
  pattern: "attp2",
  aliases: ["textgif", "tenorsticker"],
  description: "Create animated text sticker using Tenor API",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, mek, reply, pushName, author } = conText;

  if (!q) {
    return reply(`ATTp2 - Tenor Animated Text Sticker

Usage: .attp2 text | style
Styles: neon, rainbow, fire, ice, shadow
Example: .attp2 keith | neon`);
  }

  let text = q;
  let style = "258698638";

  if (q.includes('|')) {
    const parts = q.split('|');
    text = parts[0].trim();
    const styleName = parts[1].trim().toLowerCase();

    const styleMap = {
      neon: "258698638",
      rainbow: "258698639",
      fire: "258698640",
      ice: "258698641",
      shadow: "258698642"
    };

    style = styleMap[styleName] || "258698638";
  }

  const encodedText = encodeURIComponent(text);
  const apiUrl = `https://tenor.googleapis.com/v2/render_dynamic_text?client_key=waffles&key=AIzaSyCbDgY_wZO9guZMktW6MnOGo-nKVFXqaUE&%24alt=proto&text=${encodedText}&id=${style}`;

  try {
    const response = await axios.get(apiUrl, {
      responseType: 'arraybuffer',
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.data || response.data.byteLength < 500) {
      return reply("Failed to generate animated sticker! Try different text.");
    }

    const sticker = new Sticker(response.data, {
      pack: pushName || "ATTp2 Pack",
      author: author || "WhatsApp Bot",
      type: StickerTypes.FULL,
      categories: ["✨", "📝", "🎨"],
      id: `attp2-${Date.now()}`,
      quality: 90,
      background: "#FFFFFF"
    });

    const stickerBuffer = await sticker.toBuffer();

    await client.sendMessage(from, {
      sticker: stickerBuffer
    }, { quoted: mek });

  } catch (err) {
    console.error("attp2 error:", err);

    let errorMsg = "Failed to generate animated sticker!";

    if (err.code === 'ECONNABORTED') {
      errorMsg = "Request timeout! Please try again with shorter text.";
    } else if (err.response?.status === 403) {
      errorMsg = "API key expired or invalid! Please use another method.";
    } else if (err.response?.status === 404) {
      errorMsg = "Style not found! Using default style.";
    }

    await reply(errorMsg);
  }
});
/*
// ============================================================
// BratVideo - Text to Brat Style Video Sticker
// ============================================================
keith({
  pattern: "bratvideo",
  aliases: ["bratvid", "brat"],
  description: "Convert text to Brat style video sticker",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, mek, reply, pushName, author } = conText;

  if (!q) {
    return reply(`Brat Video Sticker

Usage: .bratvideo text | color
Example: .bratvideo keith | red`);
  }

  let text = q;
  let color = "";

  if (q.includes('|')) {
    const parts = q.split('|');
    text = parts[0].trim();
    color = parts[1].trim();
  }

  const formattedText = text.replace(/ /g, '+');
  let apiUrl = `https://api.deline.web.id/maker/bratvid?text=${encodeURIComponent(formattedText)}`;

  if (color) {
    apiUrl += `&color=${encodeURIComponent(color)}`;
  }

  try {
    const response = await axios.get(apiUrl, {
      responseType: 'arraybuffer',
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.data || response.data.byteLength < 500) {
      return reply("Failed to generate Brat sticker! Try different text.");
    }

    const sticker = new Sticker(response.data, {
      pack: pushName || "Brat Pack",
      author: author || "WhatsApp Bot",
      type: StickerTypes.FULL,
      categories: ["🎬", "✨", "💚"],
      id: `brat-${Date.now()}`,
      quality: 90,
      background: "#000000"
    });

    const stickerBuffer = await sticker.toBuffer();

    await client.sendMessage(from, {
      sticker: stickerBuffer
    }, { quoted: mek });

  } catch (err) {
    console.error("bratvideo error:", err);
    await reply("Failed to generate Brat sticker! Please try again.");
  }
});
*/
// ============================================================
// ATTp - Any Text To Sticker
// ============================================================
keith({
  pattern: "attp",
  aliases: ["texttosticker", "txtsticker"],
  description: "Convert text to animated sticker (ATTp)",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, mek, reply, pushName, author } = conText;

  if (!q) {
    return reply(`ATTp - Any Text To Sticker

Usage: .attp text
Example: .attp Hello World`);
  }

  const encodedText = encodeURIComponent(q);
  const apiUrl = `https://api.deline.web.id/maker/attp?text=${encodedText}`;

  try {
    const response = await axios.get(apiUrl, {
      responseType: 'arraybuffer',
      timeout: 30000
    });

    if (!response.data || response.data.byteLength < 100) {
      return reply("Failed to generate sticker! Try different text.");
    }

    const sticker = new Sticker(response.data, {
      pack: pushName || "ATTp Pack",
      author: author || "WhatsApp Bot",
      type: StickerTypes.FULL,
      categories: ["✨", "📝", "🎨"],
      id: `attp-${Date.now()}`,
      quality: 85,
      background: "#FFFFFF"
    });

    const stickerBuffer = await sticker.toBuffer();

    await client.sendMessage(from, {
      sticker: stickerBuffer
    }, { quoted: mek });

  } catch (err) {
    console.error("attp error:", err);
    await reply("Failed to generate sticker! Please try again.");
  }
});

// ============================================================
// Egif - Emoji to Animated Sticker
// ============================================================
keith({
  pattern: "egif",
  aliases: ["emojisticker", "emojigif", "emosticker"],
  description: "Convert emoji to animated sticker (GIF)",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, mek, reply, pushName, author } = conText;

  if (!q) {
    return reply("Provide an emoji!\nExample: .egif 😂");
  }

  const emojiMatch = q.match(/([\p{Emoji_Presentation}|\p{Extended_Pictographic}])/u);
  if (!emojiMatch) {
    return reply("Please provide a valid emoji!");
  }

  const emoji = emojiMatch[0];
  const emojiCode = emoji.codePointAt(0).toString(16);
  const gifUrl = `https://fonts.gstatic.com/s/e/notoemoji/latest/${emojiCode}/512.gif`;

  try {
    const response = await axios.get(gifUrl, {
      responseType: 'arraybuffer'
    });

    if (!response.data) {
      return reply("Failed to fetch emoji GIF!");
    }

    const sticker = new Sticker(response.data, {
      pack: pushName || "Emoji Sticker",
      author: author || "WhatsApp Bot",
      type: StickerTypes.FULL,
      categories: ["✨", "🎨"],
      id: `emoji-${emojiCode}`,
      quality: 80,
      background: "transparent"
    });

    const stickerBuffer = await sticker.toBuffer();

    await client.sendMessage(from, {
      sticker: stickerBuffer
    }, { quoted: mek });

  } catch (err) {
    console.error("egif error:", err);
    await reply(`Error: ${err.message}`);
  }
});
/*
// ============================================================
// QC - Quote Sticker
// ============================================================
keith({
  pattern: "qc",
  aliases: ["quotemaker", "quotesticker"],
  category: "Sticker",
  description: "Generate a quote sticker (reply to a message or provide text)",
  filename: __filename
}, async (from, client, conText) => {
  const { mek, q, sender, reply, author, pushName, quoted, quotedUser, quotedMsg } = conText;

  let quoteText = q;
  let targetUser = sender;
  let displayName = pushName || sender.split('@')[0];

  if (quotedMsg && quotedUser) {
    targetUser = quotedUser;
    displayName = pushName;

    try {
      const contact = await client.getContact(targetUser);
      displayName = contact.pushname || contact.verifiedName || contact.name || targetUser.split('@')[0];
    } catch {
      displayName = targetUser.split('@')[0];
    }

    if (!quoteText && quotedMsg.text) {
      quoteText = quotedMsg.text;
    } else if (!quoteText && quotedMsg.caption) {
      quoteText = quotedMsg.caption;
    }

    if (!quoteText) {
      quoteText = "Quote Sticker";
    }
  }

  if (!quoteText && q) {
    quoteText = q;
  }

  if (!quoteText) {
    return reply("Usage:\n• .qc <text>\n• Reply to a message with .qc");
  }

  let ppUrl;
  try {
    ppUrl = await client.profilePictureUrl(targetUser, 'image');
  } catch (err) {
    return reply("Could not fetch profile picture. Make sure they have a profile picture set.");
  }

  const obj = {
    type: 'quote',
    format: 'png',
    backgroundColor: '#0B141A',
    width: 512,
    height: 768,
    scale: 2,
    messages: [{
      entities: [],
      avatar: true,
      from: {
        id: 1,
        name: pushName,
        photo: { url: ppUrl }
      },
      text: quoteText,
      replyMessage: {}
    }],
    style: {
      backgroundColor: '#0B141A',
      textColor: '#E9EDEF',
      nameColor: '#00A884',
      messageColor: '#E9EDEF',
      linkColor: '#53BDEB',
      replyColor: '#8696A0',
      bubble: {
        backgroundColor: '#202C33',
        borderRadius: 16,
        padding: 12
      }
    }
  };

  try {
    const response = await axios.post('https://bot.lyo.su/quote/generate', obj, {
      headers: { 'Content-Type': 'application/json' }
    });

    const buffer = Buffer.from(response.data.result.image, 'base64');

    const sticker = new Sticker(buffer, {
      pack: pushName || "Quote Maker",
      type: StickerTypes.FULL,
      categories: ["💬", "✨"],
      quality: 70,
      background: "transparent"
    });

    const stickerBuffer = await sticker.toBuffer();
    await client.sendMessage(from, { sticker: stickerBuffer }, { quoted: mek });

  } catch (err) {
    console.error("QC Sticker error:", err);
    await reply("Failed to generate quote sticker. Please try again later.");
  }
});
*/
// ============================================================
// EmoMix - Mix Two Emojis
// ============================================================
keith({
  pattern: "emomix",
  aliases: ["emojimix", "emix"],
  description: "Mix two emojis into a custom sticker",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, mek, reply, pushName, author } = conText;

  if (!q) {
    return reply("Provide two emojis separated by +\nExample: .emomix 😹+😹");
  }

  try {
    const res = await axios.get(`https://levanter.onrender.com/emix?q=${encodeURIComponent(q)}`);
    const data = res.data;

    if (!data.status || !data.result) {
      return reply("Failed to generate emoji mix.");
    }

    const sticker = new Sticker(data.result, {
      pack: pushName || "EmojiMix",
      type: StickerTypes.FULL,
      categories: ["✨", "🔥"],
      id: "emomix-001",
      quality: 70,
      background: "transparent"
    });

    const buffer = await sticker.toBuffer();
    await client.sendMessage(from, { sticker: buffer }, { quoted: mek });

  } catch (err) {
    console.error("emomix error:", err);
    await reply("Error generating emoji mix: " + err.message);
  }
});
/*
// ============================================================
// Brat - Brat Style Sticker
// ============================================================
const namedColors = {
  black: "000000", white: "ffffff", red: "ff0000", blue: "0000ff", green: "00ff00",
  yellow: "ffff00", pink: "ffc0cb", purple: "800080", orange: "ffa500", gray: "808080",
  darkblue: "00008b", lightblue: "87ceeb", gold: "ffd700", silver: "c0c0c0", brown: "8b4513",
  cyan: "00ffff", turquoise: "40e0d0", magenta: "ff00ff", olive: "808000", navy: "000080",
  lavender: "e6e6fa", cream: "fdf5e6", transparent: "00000000"
};

const BASE_IMAGE = "https://akunv53-brat.hf.space/maker/brat";
const makeURL = (txt, bg, color) =>
  `${BASE_IMAGE}?text=${encodeURIComponent(txt)}&background=%23${bg}&color=%23${color}`;

async function createSticker(url, pushName, author, quality) {
  return (new Sticker(url, {
    type: 'full',
    pack: pushName,
    author: author,
    quality
  })).toBuffer();
}

keith({
  pattern: "brat",
  aliases: ["bratsticker", "brattext", "bratgen"],
  description: "Generate brat sticker",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { q, reply, mek, pushName, author } = conText;
  if (!q) return reply("Usage: .brat Hello |background,textColor\nExample: .brat Hey |black,white");

  let [textPart, colorPart] = q.split("|");
  const realText = textPart.trim() || " ";
  let bg = "000000";
  let color = "ffffff";

  if (colorPart) {
    const colors = colorPart.split(",").map(c => c.trim().toLowerCase());
    if (colors[0]) bg = namedColors[colors[0]] || colors[0].replace("#", "");
    if (colors[1]) color = namedColors[colors[1]] || colors[1].replace("#", "");
  }

  try {
    const { data } = await axios.get(makeURL(realText, bg, color));
    if (!data.image_url) throw new Error("API did not return a valid image_url");

    const sticker = await createSticker(data.image_url, pushName, author, 50);
    await client.sendMessage(from, { sticker }, { quoted: mek });
  } catch (err) {
    reply(`Failed: ${err.message}`);
  }
});
*/
// ============================================================
// Take - Restick Sticker
// ============================================================
keith({
  pattern: "take",
  aliases: ["restick", "grabsticker"],
  description: "Quote a sticker and resend it with your packname and author",
  category: "Sticker",
  filename: __filename
}, async (from, client, conText) => {
  const { quotedMsg, quoted, pushName, author, mek, reply, quotedKey, quotedSender } = conText;

  const stickerMsg = findQuotedSticker(quotedMsg) || findQuotedSticker(quoted);

  if (!stickerMsg) {
    return reply("Quote a sticker to restick.");
  }

  try {
    // Download the original sticker file as a buffer. downloadMediaMessage
    // needs a WAMessage shape - rebuild one from the quoted parts the same
    // way the saudio command does.
    const waMsg = {
      key: {
        remoteJid: from,
        id: quotedKey || `take-${Date.now()}`,
        fromMe: false,
        participant: (quotedSender && quotedSender !== from) ? quotedSender : undefined
      },
      message: { stickerMessage: stickerMsg }
    };
    const srcBuffer = await downloadMediaMessage(
      waMsg,
      'buffer',
      {},
      { reuploadRequest: client.updateMediaMessage, logger: console }
    );

    if (!srcBuffer || srcBuffer.length === 0) {
      throw new Error("Failed to download the quoted sticker.");
    }

    // Audio stickers (see the saudio command) carry their sound as a nested
    // audioMessage inside the stickerMessage. If it survived decoding,
    // restick through the same audioStickerMessage relay saudio uses so the
    // sound is kept; otherwise fall through to a normal restick below.
    if (stickerMsg.audioMessage) {
      try {
        let audioStickerBuffer = srcBuffer;
        try {
          audioStickerBuffer = await repackStickerExif(srcBuffer, pushName, author);
        } catch (repackErr) {
          console.error("take audio repack failed, using original sticker:", repackErr.message);
        }

        const preparedSticker = await prepareWAMessageMedia(
          { sticker: audioStickerBuffer, isAnimated: true },
          { upload: client.waUploadToServer }
        );
        preparedSticker.stickerMessage.isAnimated = true;
        preparedSticker.stickerMessage.audioMessage = stickerMsg.audioMessage;

        await client.relayMessage(from, {
          audioStickerMessage: { message: preparedSticker },
          messageContextInfo: { messageSecret: randomBytes(32) }
        }, {});
        return;
      } catch (audioErr) {
        console.error("take audio sticker failed, resticking without audio:", audioErr.message);
      }
    }

    // Normal restick: re-pack the ORIGINAL webp with fresh pack/author EXIF
    // so animated stickers keep their animation. Only if the repack is not
    // possible do we fall back to a full wa-sticker-formatter re-encode.
    let outBuffer = null;
    try {
      outBuffer = await repackStickerExif(srcBuffer, pushName, author);
    } catch (repackErr) {
      console.error("take repack failed, re-encoding instead:", repackErr.message);
    }

    if (!outBuffer) {
      const sticker = new Sticker(srcBuffer, {
        pack: pushName,
        author: author || "Bot",
        type: StickerTypes.FULL,
        categories: ["🤩", "🎉"],
        id: "restick-123",
        quality: 70,
        background: "transparent"
      });
      outBuffer = await sticker.toBuffer();
    }

    await client.sendMessage(from, { sticker: outBuffer }, { quoted: mek });
  } catch (err) {
    console.error("take error:", err);
    await reply("Failed to restick the quoted sticker.");
  }
});


// ── Folded in from Cmds/Saudio.js (2026-12-01 reorganization into Keith's file list) ──
const { proto } = require('@whiskeysockets/baileys');
const { execFile } = require('child_process');
const { promisify } = require('util');
const fsExtra = require('fs-extra');

const run = promisify(execFile);

// ── PROTO PATCH (Robust version) ──
if (!proto.Message.__audioStickerPatched) {
  const originalEncode = proto.Message.encode;

  proto.Message.encode = function (message, writer, ...args) {
    if (!message || !message.audioStickerMessage) {
      return originalEncode.call(this, message, writer, ...args);
    }

    const asm = message.audioStickerMessage;
    const clone = { ...message };
    delete clone.audioStickerMessage;

    if (asm.message && asm.message.stickerMessage) {
       clone.stickerMessage = asm.message.stickerMessage;
    }

    const w = originalEncode.call(this, clone, writer, ...args);

    if (proto.FutureProofMessage && proto.FutureProofMessage.encode) {
      proto.FutureProofMessage.encode(asm, w.uint32(1074).fork()).ldelim();
    }

    return w;
  };

  proto.Message.__audioStickerPatched = true;
}

// ── FIELD 26 PATCH (added 2026-11-27, saudio test) ──
// xspacesocket 1.3.3's WAProto has NO StickerMessage.audioMessage field
// (and no AudioStickerMessage type / FutureProofMessage export), so the
// generated encoder silently drops the nested audio set below and the
// wrapper branch of the patch above is a no-op. Without this, the sticker
// goes out SILENT while the command still replies "Audio sticker sent!".
// Hand-write field 26 (tag 210) after the generated encode — same pattern
// the wallpaper command uses for field 30.
if (!proto.Message.StickerMessage.__saudioField26Patched) {
  const origStickerEncode = proto.Message.StickerMessage.encode;
  proto.Message.StickerMessage.encode = function (message, writer, ...args) {
    const w = origStickerEncode.call(this, message, writer, ...args);
    if (message && message.audioMessage && proto.Message.AudioMessage) {
      proto.Message.AudioMessage.encode(message.audioMessage, w.uint32(210).fork()).ldelim();
    }
    return w;
  };
  proto.Message.StickerMessage.__saudioField26Patched = true;
}

// ── HELPERS ──
async function toBuffer(client, quotedMsg, from, quotedKey, quotedSender) {
  // FIX (2026-11-27): downloadMediaMessage needs a full WAMessage — it reads
  // message.message. The pasted code passed the inner videoMessage, which
  // throws Boom 'No message present' on every call. Rebuild a minimal
  // WAMessage from the quoted parts conText carries.
  const waMsg = {
    key: { remoteJid: from, id: quotedKey || `saudio-${Date.now()}`, fromMe: false, participant: (quotedSender && quotedSender !== from) ? quotedSender : undefined },
    message: quotedMsg
  };
  return await downloadMediaMessage(waMsg, 'buffer', {}, { reuploadRequest: client.updateMediaMessage });
}

async function videoToWebp(buffer) {
  const tmpDir = os.tmpdir();
  const id = Date.now();
  const inPath = path.join(tmpDir, `saudio_in_${id}.mp4`);
  const outPath = path.join(tmpDir, `saudio_out_${id}.webp`);

  await fsExtra.writeFile(inPath, buffer);

  const ffmpegCmd = `ffmpeg -y -i "${inPath}" -t 10 -an -vf "fps=8,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000" -c:v libwebp -lossless 0 -compression_level 6 -q:v 40 -loop 0 "${outPath}"`;

  try {
    await run('sh', ['-c', ffmpegCmd]);
    return await fsExtra.readFile(outPath);
  } finally {
    fsExtra.unlink(inPath).catch(() => {});
    fsExtra.unlink(outPath).catch(() => {});
  }
}

async function audioToOgg(buffer, ext) {
  const tmpDir = os.tmpdir();
  const id = Date.now();
  const inPath = path.join(tmpDir, `saudio_in_${id}.${ext}`);
  const outPath = path.join(tmpDir, `saudio_out_${id}.ogg`);

  await fsExtra.writeFile(inPath, buffer);

  const ffmpegCmd = `ffmpeg -y -i "${inPath}" -vn -map 0:a:0 -t 10 -c:a libopus -b:a 32k -vbr on -ac 1 -ar 48000 -f ogg "${outPath}"`;

  try {
    await run('sh', ['-c', ffmpegCmd]);
    return await fsExtra.readFile(outPath);
  } finally {
    fsExtra.unlink(inPath).catch(() => {});
    fsExtra.unlink(outPath).catch(() => {});
  }
}

// ── COMMAND ──
keith({
  pattern: 'saudio',
  aliases: ['audiosticker', 'stikeraudio'],
  category: 'Sticker',
  description: 'Create an audio sticker from a video',
  filename: __filename
}, async (from, client, conText) => {
  const { mek, reply, quotedMsg, quotedKey, quotedSender } = conText;

  if (!quotedMsg || !quotedMsg.videoMessage) {
    return reply('📌 Reply to a *video* (max 10s) to create an audio sticker.');
  }

  try {
    await reply('⏳ Processing...');

    const videoBuf = await toBuffer(client, quotedMsg, from, quotedKey, quotedSender);

    // 1. Build Sticker
    const stickerBuffer = await videoToWebp(videoBuf);

    // 2. Build Audio from the same video
    const ogg = await audioToOgg(videoBuf, 'mp4');
    const preparedAudio = await prepareWAMessageMedia(
      { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true },
      { upload: client.waUploadToServer }
    );

    const audioMessage = preparedAudio.audioMessage;
    audioMessage.seconds = 10;
    audioMessage.ptt = true;
    audioMessage.mimetype = 'audio/ogg; codecs=opus';

    // 3. Prepare the Sticker Message
    const preparedSticker = await prepareWAMessageMedia(
      { sticker: stickerBuffer, isAnimated: true },
      { upload: client.waUploadToServer }
    );
    preparedSticker.stickerMessage.isAnimated = true;
    preparedSticker.stickerMessage.audioMessage = audioMessage;

    // 4. Send as AudioStickerMessage
    const payload = {
      audioStickerMessage: { message: preparedSticker },
      messageContextInfo: { messageSecret: randomBytes(32) },
    };

    try {
      await client.relayMessage(from, payload, {});
      await reply('✅ Audio sticker sent!');
    } catch (e) {
      // FALLBACK: If the device doesn't support audioStickerMessage, send as normal sticker
      console.error('AudioSticker failed, falling back to normal sticker:', e.message);
      await client.sendMessage(from, { sticker: stickerBuffer }, { quoted: mek });
      await reply('⚠️ Audio sticker not supported on this device. Sent a normal sticker instead.');
    }

  } catch (err) {
    console.error('saudio error:', err);
    await reply(`❌ Error: ${err.message}`);
  }
});
