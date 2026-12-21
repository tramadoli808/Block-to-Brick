import type { RadioStationId } from './types';

export interface ParsedTrackMetadata {
  title: string;
  artist: string;
  album: string;
  genre: string;
  playlistName: string;
  coverDataUrl?: string;
  durationSec: number;
  suggestedStation: RadioStationId;
  source: 'id3v2' | 'id3v1' | 'mp4' | 'flac' | 'ogg' | 'filename';
}

export interface OnlineMetadataResult {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  coverDataUrl?: string;
  durationSec?: number;
}

const AUDIO_EXT_RE = /\.(mp3|wav|ogg|oga|ogx|spx|m4a|m4b|mp4|aac|flac|webm|weba|mka|opus|alac|wma)$/i;
const ZIP_EXT_RE = /\.zip$/i;

export function isSupportedAudioFile(file: { name: string; type?: string }): boolean {
  if (file.type && file.type.startsWith('audio/')) return true;
  return AUDIO_EXT_RE.test(file.name);
}

export function isZipFile(file: { name: string; type?: string }): boolean {
  const t = (file.type ?? '').toLowerCase();
  if (t === 'application/zip' || t === 'application/x-zip-compressed') return true;
  return ZIP_EXT_RE.test(file.name);
}

export function hasAudioMagicBytes(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const v = new DataView(buffer);
  const sig = String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3));
  // Ogg (Opus / Vorbis)
  if (sig === 'OggS') return true;
  // MP3 ID3v2
  if (sig.startsWith('ID3')) return true;
  // FLAC
  if (sig === 'fLaC') return true;
  // RIFF WAVE
  if (sig === 'RIFF' && String.fromCharCode(v.getUint8(8), v.getUint8(9), v.getUint8(10), v.getUint8(11)) === 'WAVE') {
    return true;
  }
  // MP4 / M4A container
  if (String.fromCharCode(v.getUint8(4), v.getUint8(5), v.getUint8(6), v.getUint8(7)) === 'ftyp') {
    return true;
  }
  // WebM / Matroska EBML
  if (
    v.getUint8(0) === 0x1a &&
    v.getUint8(1) === 0x45 &&
    v.getUint8(2) === 0xdf &&
    v.getUint8(3) === 0xa3
  ) {
    return true;
  }
  // Raw MP3 / ADTS AAC frame sync (11 bits set)
  if (v.getUint8(0) === 0xff && (v.getUint8(1) & 0xe0) === 0xe0 && (v.getUint8(1) & 0x06) !== 0x00) {
    return true;
  }
  return false;
}

export function inferAudioMimeType(file: { name: string; type?: string }): string {
  const rawType = (file.type ?? '').trim().toLowerCase();
  if (rawType.startsWith('audio/') && rawType !== 'audio/x-unknown') {
    return file.type!.trim();
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'opus':
      return 'audio/ogg; codecs=opus';
    case 'ogg':
    case 'oga':
    case 'ogx':
    case 'spx':
      return 'audio/ogg';
    case 'flac':
      return 'audio/flac';
    case 'm4a':
    case 'm4b':
    case 'mp4':
      return 'audio/mp4';
    case 'aac':
      return 'audio/aac';
    case 'wav':
      return 'audio/wav';
    case 'webm':
    case 'weba':
      return 'audio/webm';
    case 'mka':
      return 'audio/x-matroska';
    case 'mp3':
    default:
      return 'audio/mpeg';
  }
}

export function sniffContainerMime(buffer: ArrayBuffer, fallback: string): string {
  if (buffer.byteLength >= 4) {
    const view = new DataView(buffer);
    const sig = String.fromCharCode(
      view.getUint8(0),
      view.getUint8(1),
      view.getUint8(2),
      view.getUint8(3)
    );
    // Ogg container (Opus or Vorbis)
    if (sig === 'OggS') {
      const scanLen = Math.min(buffer.byteLength, 128);
      let ascii = '';
      for (let i = 0; i < scanLen; i++) ascii += String.fromCharCode(view.getUint8(i));
      if (ascii.includes('OpusHead')) return 'audio/ogg; codecs=opus';
      return 'audio/ogg';
    }
    // WebM / Matroska EBML header (common for yt-dlp .opus files)
    if (
      view.getUint8(0) === 0x1a &&
      view.getUint8(1) === 0x45 &&
      view.getUint8(2) === 0xdf &&
      view.getUint8(3) === 0xa3
    ) {
      return fallback.includes('opus') ? 'audio/webm; codecs=opus' : 'audio/webm';
    }
  }
  return fallback;
}

function cleanText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanFilenameToMeta(filename: string): { title: string; artist: string } {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const stripped = withoutExt
    .replace(/\[(?:spotify|official|explicit|clean|audio|video|hd|hq|mp3|opus|ogg|aac|m4a|flac|webm|128kbps|160kbps|192kbps|256kbps|320kbps)[^\]]*\]/gi, '')
    .replace(/\((?:official\s*(?:audio|video|music\s*video|lyric\s*video)?|explicit|clean|visualizer|hd|hq|audio|opus|remaster(?:ed)?(?:\s*\d{4})?)\)/gi, '')
    .replace(/^\d{1,3}[\s._-]+/, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const sepMatch = stripped.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (sepMatch) {
    return {
      artist: cleanText(sepMatch[1]),
      title: cleanText(sepMatch[2]),
    };
  }
  return {
    artist: '',
    title: cleanText(stripped) || withoutExt,
  };
}

export function extractFolderPlaylistName(file: File): string {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
  if (!rel.includes('/')) return '';
  const parts = rel.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  return cleanText(parts[parts.length - 2].replace(/_/g, ' '));
}

function readSynchsafeInt(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

function decodeId3Text(bytes: Uint8Array, encoding: number): string {
  try {
    if (encoding === 1) {
      // UTF-16 with BOM
      return cleanText(new TextDecoder('utf-16').decode(bytes));
    }
    if (encoding === 2) {
      return cleanText(new TextDecoder('utf-16be').decode(bytes));
    }
    if (encoding === 3) {
      return cleanText(new TextDecoder('utf-8').decode(bytes));
    }
    return cleanText(new TextDecoder('iso-8859-1').decode(bytes));
  } catch {
    return cleanText(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  }
}

function normalizeId3Genre(raw: string): string {
  const cleaned = cleanText(raw);
  // Strip numeric ID3v1 genre prefix like "(15)Rap" -> "Rap"
  const m = cleaned.match(/^\((\d+)\)\s*(.*)$/);
  if (m && m[2]) return m[2];
  return cleaned;
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const safeMime = mime && mime.startsWith('image/') ? mime : 'image/jpeg';
  return `data:${safeMime};base64,${btoa(binary)}`;
}

async function shrinkImageDataUrl(dataUrl: string, maxDim = 128): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(dataUrl), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(dataUrl);
    };
    img.src = dataUrl;
  });
}

function parseId3v2(buffer: ArrayBuffer): {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  coverBytes?: Uint8Array;
  coverMime?: string;
} | null {
  if (buffer.byteLength < 10) return null;
  const view = new DataView(buffer);
  if (
    view.getUint8(0) !== 0x49 || // I
    view.getUint8(1) !== 0x44 || // D
    view.getUint8(2) !== 0x33    // 3
  ) {
    return null;
  }

  const version = view.getUint8(3);
  if (version < 2 || version > 4) return null;
  const tagSize = readSynchsafeInt(view, 6);
  const limit = Math.min(buffer.byteLength, 10 + tagSize);
  let offset = 10;

  // Skip extended header if present
  const flags = view.getUint8(5);
  if ((flags & 0x40) !== 0 && offset + 4 <= limit) {
    const extSize = version === 4 ? readSynchsafeInt(view, offset) : view.getUint32(offset);
    offset += version === 4 ? extSize : 4 + extSize;
  }

  const result: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    coverBytes?: Uint8Array;
    coverMime?: string;
  } = {};

  while (offset < limit) {
    if (version === 2) {
      if (offset + 6 > limit) break;
      const frameId = String.fromCharCode(
        view.getUint8(offset),
        view.getUint8(offset + 1),
        view.getUint8(offset + 2)
      );
      if (frameId === '\0\0\0') break;
      const size =
        (view.getUint8(offset + 3) << 16) |
        (view.getUint8(offset + 4) << 8) |
        view.getUint8(offset + 5);
      offset += 6;
      if (size <= 0 || offset + size > limit) break;
      const payload = new Uint8Array(buffer, offset, size);
      if (frameId === 'TT2') result.title = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TP1') result.artist = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TAL') result.album = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TCO') result.genre = normalizeId3Genre(decodeId3Text(payload.subarray(1), payload[0]));
      offset += size;
    } else {
      if (offset + 10 > limit) break;
      const frameId = String.fromCharCode(
        view.getUint8(offset),
        view.getUint8(offset + 1),
        view.getUint8(offset + 2),
        view.getUint8(offset + 3)
      );
      if (frameId === '\0\0\0\0' || !/^[A-Z0-9]{4}$/.test(frameId)) break;
      const size = version === 4 ? readSynchsafeInt(view, offset + 4) : view.getUint32(offset + 4);
      offset += 10;
      if (size <= 0 || offset + size > limit) break;
      const payload = new Uint8Array(buffer, offset, size);
      if (frameId === 'TIT2') result.title = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TPE1') result.artist = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TALB') result.album = decodeId3Text(payload.subarray(1), payload[0]);
      else if (frameId === 'TCON') result.genre = normalizeId3Genre(decodeId3Text(payload.subarray(1), payload[0]));
      else if (frameId === 'APIC' && !result.coverBytes && size > 16 && size <= 4_000_000) {
        const encoding = payload[0];
        let p = 1;
        let mimeEnd = p;
        while (mimeEnd < payload.length && payload[mimeEnd] !== 0) mimeEnd++;
        const mime = cleanText(new TextDecoder('iso-8859-1').decode(payload.subarray(p, mimeEnd)));
        p = mimeEnd + 2; // skip null + picture type byte
        // skip description (1 or 2 null bytes depending on encoding)
        if (encoding === 1 || encoding === 2) {
          while (p + 1 < payload.length && !(payload[p] === 0 && payload[p + 1] === 0)) p += 2;
          p += 2;
        } else {
          while (p < payload.length && payload[p] !== 0) p++;
          p += 1;
        }
        if (p < payload.length) {
          result.coverBytes = payload.slice(p);
          result.coverMime = mime || 'image/jpeg';
        }
      }
      offset += size;
    }
  }

  return Object.keys(result).length > 0 ? result : null;
}

function parseId3v1(buffer: ArrayBuffer): {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
} | null {
  if (buffer.byteLength < 128) return null;
  const start = buffer.byteLength - 128;
  const bytes = new Uint8Array(buffer, start, 128);
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2]);
  if (tag !== 'TAG') return null;
  const dec = new TextDecoder('iso-8859-1');
  const title = cleanText(dec.decode(bytes.subarray(3, 33)));
  const artist = cleanText(dec.decode(bytes.subarray(33, 63)));
  const album = cleanText(dec.decode(bytes.subarray(63, 93)));
  const out: { title?: string; artist?: string; album?: string } = {};
  if (title) out.title = title;
  if (artist) out.artist = artist;
  if (album) out.album = album;
  return Object.keys(out).length > 0 ? out : null;
}

function readAscii(view: DataView, offset: number, len: number): string {
  let s = '';
  for (let i = 0; i < len && offset + i < view.byteLength; i++) {
    s += String.fromCharCode(view.getUint8(offset + i));
  }
  return s;
}

function parseMp4Ilst(buffer: ArrayBuffer): {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  coverBytes?: Uint8Array;
  coverMime?: string;
} | null {
  if (buffer.byteLength < 16) return null;
  const view = new DataView(buffer);
  if (readAscii(view, 4, 4) !== 'ftyp') return null;

  const result: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    coverBytes?: Uint8Array;
    coverMime?: string;
  } = {};

  const walk = (start: number, end: number, insideIlst: boolean) => {
    let off = start;
    while (off + 8 <= end) {
      let size = view.getUint32(off);
      const type = readAscii(view, off + 4, 4);
      let headerSize = 8;
      if (size === 0) size = end - off;
      else if (size === 1 && off + 16 <= end) {
        size = Number(view.getBigUint64(off + 8));
        headerSize = 16;
      }
      if (size < headerSize || off + size > end) break;
      const bodyStart = off + headerSize;
      const bodyEnd = off + size;

      if (type === 'moov' || type === 'udta' || type === 'ilst') {
        walk(bodyStart, bodyEnd, type === 'ilst');
      } else if (type === 'meta' && bodyStart + 4 <= bodyEnd) {
        walk(bodyStart + 4, bodyEnd, false);
      } else if (insideIlst && bodyStart + 16 <= bodyEnd) {
        const dataSize = view.getUint32(bodyStart);
        const dataType = readAscii(view, bodyStart + 4, 4);
        if (dataType === 'data' && dataSize >= 16 && bodyStart + dataSize <= bodyEnd) {
          const valFlag = view.getUint32(bodyStart + 8);
          const payload = new Uint8Array(buffer, bodyStart + 16, dataSize - 16);
          const txt = () => cleanText(new TextDecoder('utf-8', { fatal: false }).decode(payload));
          if (type === '\u00a9nam') result.title = txt();
          else if (type === '\u00a9ART') result.artist = txt();
          else if (type === '\u00a9alb') result.album = txt();
          else if (type === '\u00a9gen') result.genre = txt();
          else if (type === 'covr' && !result.coverBytes && payload.byteLength <= 4_000_000) {
            result.coverBytes = payload.slice();
            result.coverMime = valFlag === 14 ? 'image/png' : 'image/jpeg';
          }
        }
      }
      off = bodyEnd;
    }
  };

  walk(0, buffer.byteLength, false);
  return Object.keys(result).length > 0 ? result : null;
}

function parseFlacVorbis(buffer: ArrayBuffer): {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  coverBytes?: Uint8Array;
  coverMime?: string;
} | null {
  if (buffer.byteLength < 8) return null;
  const view = new DataView(buffer);
  if (readAscii(view, 0, 4) !== 'fLaC') return null;
  const result: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    coverBytes?: Uint8Array;
    coverMime?: string;
  } = {};

  let off = 4;
  while (off + 4 <= buffer.byteLength) {
    const header = view.getUint8(off);
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const length =
      (view.getUint8(off + 1) << 16) |
      (view.getUint8(off + 2) << 8) |
      view.getUint8(off + 3);
    off += 4;
    if (off + length > buffer.byteLength) break;

    if (blockType === 4) {
      // VORBIS_COMMENT
      let p = off;
      const vendorLen = view.getUint32(p, true);
      p += 4 + vendorLen;
      if (p + 4 <= off + length) {
        const count = view.getUint32(p, true);
        p += 4;
        const dec = new TextDecoder('utf-8', { fatal: false });
        for (let i = 0; i < count && p + 4 <= off + length; i++) {
          const cLen = view.getUint32(p, true);
          p += 4;
          if (p + cLen > off + length) break;
          const raw = dec.decode(new Uint8Array(buffer, p, cLen));
          p += cLen;
          const eq = raw.indexOf('=');
          if (eq <= 0) continue;
          const k = raw.slice(0, eq).toUpperCase();
          const v = cleanText(raw.slice(eq + 1));
          if (k === 'TITLE') result.title = v;
          else if (k === 'ARTIST') result.artist = v;
          else if (k === 'ALBUM') result.album = v;
          else if (k === 'GENRE') result.genre = v;
        }
      }
    } else if (blockType === 6 && !result.coverBytes && length <= 4_000_000) {
      // PICTURE
      let p = off + 4; // skip pic type
      const mimeLen = view.getUint32(p, false);
      p += 4;
      const mime = readAscii(view, p, mimeLen);
      p += mimeLen;
      const descLen = view.getUint32(p, false);
      p += 4 + descLen + 16; // skip w, h, depth, colors
      if (p + 4 <= off + length) {
        const imgLen = view.getUint32(p, false);
        p += 4;
        if (imgLen > 0 && p + imgLen <= off + length) {
          result.coverBytes = new Uint8Array(buffer, p, imgLen).slice();
          result.coverMime = mime || 'image/jpeg';
        }
      }
    }

    off += length;
    if (isLast) break;
  }

  return Object.keys(result).length > 0 ? result : null;
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const clean = b64.replace(/\s+/g, '');
    if (typeof atob === 'function') {
      const bin = atob(clean);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    const bufCtor = (globalThis as { Buffer?: { from: (s: string, enc: string) => Uint8Array } }).Buffer;
    if (bufCtor) {
      const b = bufCtor.from(clean, 'base64');
      return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    }
    return null;
  } catch {
    return null;
  }
}

function parseFlacPictureBlock(bytes: Uint8Array): { coverBytes: Uint8Array; coverMime: string } | null {
  if (bytes.byteLength < 32 || bytes.byteLength > 4_000_000) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 4; // skip picture type
  const mimeLen = view.getUint32(p, false);
  p += 4;
  if (p + mimeLen + 4 > bytes.byteLength) return null;
  const mime = readAscii(view, p, mimeLen);
  p += mimeLen;
  const descLen = view.getUint32(p, false);
  p += 4 + descLen + 16; // skip description + width, height, depth, colors
  if (p + 4 > bytes.byteLength) return null;
  const imgLen = view.getUint32(p, false);
  p += 4;
  if (imgLen <= 0 || p + imgLen > bytes.byteLength) return null;
  return {
    coverBytes: bytes.slice(p, p + imgLen),
    coverMime: mime || 'image/jpeg',
  };
}

function parseVorbisCommentPayload(
  payload: Uint8Array,
  startOffset: number
): {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  coverBytes?: Uint8Array;
  coverMime?: string;
} | null {
  if (startOffset + 8 > payload.byteLength) return null;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  let p = startOffset;
  const vendorLen = view.getUint32(p, true);
  p += 4 + vendorLen;
  if (p + 4 > payload.byteLength) return null;
  const count = view.getUint32(p, true);
  p += 4;
  const dec = new TextDecoder('utf-8', { fatal: false });
  const result: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    coverBytes?: Uint8Array;
    coverMime?: string;
  } = {};
  let albumArtist = '';

  for (let i = 0; i < count && p + 4 <= payload.byteLength; i++) {
    const cLen = view.getUint32(p, true);
    p += 4;
    if (cLen > payload.byteLength - p) break;
    const raw = dec.decode(payload.subarray(p, p + cLen));
    p += cLen;
    const eq = raw.indexOf('=');
    if (eq <= 0) continue;
    const k = raw.slice(0, eq).toUpperCase();
    const v = raw.slice(eq + 1);
    if (k === 'TITLE') result.title = cleanText(v);
    else if (k === 'ARTIST') result.artist = cleanText(v);
    else if (k === 'ALBUMARTIST') albumArtist = cleanText(v);
    else if (k === 'ALBUM') result.album = cleanText(v);
    else if (k === 'GENRE') result.genre = cleanText(v);
    else if (k === 'METADATA_BLOCK_PICTURE' && !result.coverBytes && v.length <= 5_500_000) {
      const decoded = base64ToBytes(v);
      const pic = decoded ? parseFlacPictureBlock(decoded) : null;
      if (pic) {
        result.coverBytes = pic.coverBytes;
        result.coverMime = pic.coverMime;
      }
    }
  }
  if (!result.artist && albumArtist) result.artist = albumArtist;
  return Object.keys(result).length > 0 ? result : null;
}

export function parseOggMetadata(buffer: ArrayBuffer): {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  coverBytes?: Uint8Array;
  coverMime?: string;
} | null {
  if (buffer.byteLength < 28) return null;
  const view = new DataView(buffer);
  if (readAscii(view, 0, 4) !== 'OggS') return null;

  const bytes = new Uint8Array(buffer);
  let off = 0;
  let pendingChunks: Uint8Array[] = [];
  let pendingBytes = 0;
  let packetCount = 0;
  const maxHeaderPackets = 3;

  const flushPacket = (): {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    coverBytes?: Uint8Array;
    coverMime?: string;
  } | null => {
    if (pendingBytes === 0) return null;
    const pkt = new Uint8Array(pendingBytes);
    let pos = 0;
    for (const c of pendingChunks) {
      pkt.set(c, pos);
      pos += c.byteLength;
    }
    pendingChunks = [];
    pendingBytes = 0;
    packetCount += 1;

    // OpusTags (Opus in Ogg)
    if (
      pkt.byteLength >= 16 &&
      pkt[0] === 0x4f && pkt[1] === 0x70 && pkt[2] === 0x75 && pkt[3] === 0x73 &&
      pkt[4] === 0x54 && pkt[5] === 0x61 && pkt[6] === 0x67 && pkt[7] === 0x73
    ) {
      return parseVorbisCommentPayload(pkt, 8);
    }
    // Vorbis comment header (\x03vorbis)
    if (
      pkt.byteLength >= 15 &&
      pkt[0] === 0x03 &&
      pkt[1] === 0x76 && pkt[2] === 0x6f && pkt[3] === 0x72 &&
      pkt[4] === 0x62 && pkt[5] === 0x69 && pkt[6] === 0x73
    ) {
      return parseVorbisCommentPayload(pkt, 7);
    }
    return null;
  };

  while (off + 27 <= buffer.byteLength && packetCount < maxHeaderPackets) {
    if (readAscii(view, off, 4) !== 'OggS') break;
    const segCount = view.getUint8(off + 26);
    const segTableStart = off + 27;
    if (segTableStart + segCount > buffer.byteLength) break;
    let bodyPos = segTableStart + segCount;
    for (let i = 0; i < segCount; i++) {
      const segLen = view.getUint8(segTableStart + i);
      if (bodyPos + segLen > buffer.byteLength) return null;
      if (segLen > 0) {
        pendingChunks.push(bytes.subarray(bodyPos, bodyPos + segLen));
        pendingBytes += segLen;
        bodyPos += segLen;
        // Guard against runaway oversized header packets
        if (pendingBytes > 5_800_000) return null;
      }
      if (segLen < 255) {
        const parsed = flushPacket();
        if (parsed) return parsed;
        if (packetCount >= maxHeaderPackets) break;
      }
    }
    off = bodyPos;
  }

  return null;
}

const STREET_KW = /\b(rap|hip[\s-]?hop|trap|drill|boom[\s-]?bap|g[\s-]?funk|west[\s-]?coast|east[\s-]?coast|gangsta|grime|philly|atlanta|chicago|compton|bronx|brooklyn|freestyle|cypher|bars|mixtape|banger|street)\b/i;
const NIGHT_KW = /\b(soul|r&b|rnb|neo[\s-]?soul|funk|motown|quiet[\s-]?storm|slow[\s-]?jam|jazz|blues|disco|groove|smooth|midnight|late[\s-]?night|love|ballad|lofi|lo[\s-]?fi|chill|synthwave)\b/i;
const COUNTY_KW = /\b(county|prison|jail|cell|lockdown|dark[\s-]?ambient|ambient|drone|noir|industrial|somber|sad|instrumental)\b/i;

export function classifyStationFromMetadata(
  meta: { genre?: string; playlistName?: string; title?: string; artist?: string; album?: string },
  fallback: RadioStationId = 'custom'
): RadioStationId {
  // Prioritize genre & playlist folder name first (strongest signal for Rap vs Soul playlists)
  const primary = `${meta.genre ?? ''} ${meta.playlistName ?? ''}`.trim();
  if (primary) {
    if (COUNTY_KW.test(primary)) return 'county';
    if (NIGHT_KW.test(primary)) return 'night';
    if (STREET_KW.test(primary)) return 'street';
  }
  const secondary = `${meta.album ?? ''} ${meta.artist ?? ''} ${meta.title ?? ''}`.trim();
  if (secondary) {
    if (COUNTY_KW.test(secondary)) return 'county';
    if (NIGHT_KW.test(secondary)) return 'night';
    if (STREET_KW.test(secondary)) return 'street';
  }
  return fallback;
}

export async function probeAudioDuration(file: Blob): Promise<number> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return 0;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement('audio');
    el.preload = 'metadata';
    const done = (val: number) => {
      el.onloadedmetadata = null;
      el.onerror = null;
      el.src = '';
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(val) && val > 0 ? val : 0);
    };
    const timer = window.setTimeout(() => done(0), 3500);
    el.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(el.duration || 0);
    };
    el.onerror = () => {
      window.clearTimeout(timer);
      done(0);
    };
    el.src = url;
  });
}

export async function parseAudioFileMetadata(
  file: File,
  opts?: { playlistNameOverride?: string; fallbackStation?: RadioStationId }
): Promise<ParsedTrackMetadata> {
  const fromName = cleanFilenameToMeta(file.name);
  const folderPlaylist = extractFolderPlaylistName(file);
  const playlistName = cleanText(opts?.playlistNameOverride ?? '') || folderPlaylist;

  let title = fromName.title;
  let artist = fromName.artist;
  let album = '';
  let genre = '';
  let coverDataUrl: string | undefined;
  let source: ParsedTrackMetadata['source'] = 'filename';

  try {
    // Cap header read safely for ID3/MP4/FLAC while keeping memory low on huge WAV/FLAC files
    const headSize = Math.min(file.size, 6_000_000);
    const headBuf = await file.slice(0, headSize).arrayBuffer();

    const id3v2 = parseId3v2(headBuf);
    if (id3v2) {
      source = 'id3v2';
      if (id3v2.title) title = id3v2.title;
      if (id3v2.artist) artist = id3v2.artist;
      if (id3v2.album) album = id3v2.album;
      if (id3v2.genre) genre = id3v2.genre;
      if (id3v2.coverBytes) {
        coverDataUrl = await shrinkImageDataUrl(bytesToDataUrl(id3v2.coverBytes, id3v2.coverMime || 'image/jpeg'));
      }
    } else {
      const mp4 = parseMp4Ilst(headBuf);
      if (mp4) {
        source = 'mp4';
        if (mp4.title) title = mp4.title;
        if (mp4.artist) artist = mp4.artist;
        if (mp4.album) album = mp4.album;
        if (mp4.genre) genre = mp4.genre;
        if (mp4.coverBytes) {
          coverDataUrl = await shrinkImageDataUrl(bytesToDataUrl(mp4.coverBytes, mp4.coverMime || 'image/jpeg'));
        }
      } else {
        const flac = parseFlacVorbis(headBuf);
        if (flac) {
          source = 'flac';
          if (flac.title) title = flac.title;
          if (flac.artist) artist = flac.artist;
          if (flac.album) album = flac.album;
          if (flac.genre) genre = flac.genre;
          if (flac.coverBytes) {
            coverDataUrl = await shrinkImageDataUrl(bytesToDataUrl(flac.coverBytes, flac.coverMime || 'image/jpeg'));
          }
        } else {
          const ogg = parseOggMetadata(headBuf);
          if (ogg) {
            source = 'ogg';
            if (ogg.title) title = ogg.title;
            if (ogg.artist) artist = ogg.artist;
            if (ogg.album) album = ogg.album;
            if (ogg.genre) genre = ogg.genre;
            if (ogg.coverBytes) {
              coverDataUrl = await shrinkImageDataUrl(bytesToDataUrl(ogg.coverBytes, ogg.coverMime || 'image/jpeg'));
            }
          } else if (file.size >= 128) {
            const tailBuf = await file.slice(file.size - 128).arrayBuffer();
            const v1 = parseId3v1(tailBuf);
            if (v1) {
              source = 'id3v1';
              if (v1.title) title = v1.title;
              if (v1.artist) artist = v1.artist;
              if (v1.album) album = v1.album;
            }
          }
        }
      }
    }
  } catch {
    // Graceful fallback to filename metadata
  }

  const inferredMime = inferAudioMimeType(file);
  const typedBlob =
    file.type && file.type.startsWith('audio/') ? file : file.slice(0, file.size, inferredMime);
  const durationSec = await probeAudioDuration(typedBlob);
  const suggestedStation = classifyStationFromMetadata(
    { genre, playlistName, title, artist, album },
    opts?.fallbackStation ?? 'custom'
  );

  return {
    title: title || file.name,
    artist,
    album,
    genre,
    playlistName,
    coverDataUrl,
    durationSec,
    suggestedStation,
    source,
  };
}

export async function fetchOnlineTrackMetadata(query: {
  title: string;
  artist?: string;
}): Promise<OnlineMetadataResult | null> {
  if (typeof fetch === 'undefined') return null;
  const term = cleanText(`${query.artist ?? ''} ${query.title}`);
  if (term.length < 2) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=1`,
      { signal: controller.signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: Array<{
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        primaryGenreName?: string;
        artworkUrl100?: string;
        trackTimeMillis?: number;
      }>;
    };
    const hit = data.results?.[0];
    if (!hit) return null;
    let coverDataUrl: string | undefined;
    if (hit.artworkUrl100) {
      coverDataUrl = hit.artworkUrl100.replace('100x100bb', '200x200bb');
    }
    return {
      title: hit.trackName ? cleanText(hit.trackName) : undefined,
      artist: hit.artistName ? cleanText(hit.artistName) : undefined,
      album: hit.collectionName ? cleanText(hit.collectionName) : undefined,
      genre: hit.primaryGenreName ? cleanText(hit.primaryGenreName) : undefined,
      coverDataUrl,
      durationSec: hit.trackTimeMillis ? hit.trackTimeMillis / 1000 : undefined,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
