import type { VideoScript } from '@/lib/video-schema';
import {
  buildCinematicHyperFramesHtml,
  escapeHtml as escapeHtmlRaw,
} from '@/lib/hyperframes-html.mjs';

export function escapeHtml(input: string): string {
  return escapeHtmlRaw(input);
}

/**
 * Generates a cinematic 1920x1080@30fps HyperFrames HTML composition with
 * varied scene layouts, word-by-word title reveals, progressive step animations,
 * KaTeX rendering, ambient geometric motion, and synced kinetic captions.
 */
export function buildHyperFramesHtml(
  script: VideoScript,
  opts?: { audioFiles?: Array<string | null> },
): string {
  return buildCinematicHyperFramesHtml(script, opts);
}

let crcTable: Uint32Array | null = null;

function getCrcTable(): Uint32Array {
  if (crcTable) {
    return crcTable;
  }
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  crcTable = table;
  return table;
}

function crc32(bytes: Uint8Array): number {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = table[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Creates an uncompressed (PKZIP store-mode, method 0) archive in memory with
 * CRC32 checksums and UTF-8 filenames (`0x0800` flag). Zero external dependencies;
 * works identically in Node and browser runtimes.
 */
export function createZipBytes(
  files: Array<{ name: string; content: string | Uint8Array }>,
): Uint8Array {
  const encoder = new TextEncoder();

  interface PreparedEntry {
    nameBytes: Uint8Array;
    dataBytes: Uint8Array;
    crc: number;
    localHeaderOffset: number;
  }

  const entries: PreparedEntry[] = [];
  let localSectionSize = 0;
  let centralSectionSize = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes =
      typeof file.content === 'string'
        ? encoder.encode(file.content)
        : file.content;
    const entry: PreparedEntry = {
      nameBytes,
      dataBytes,
      crc: crc32(dataBytes),
      localHeaderOffset: localSectionSize,
    };
    entries.push(entry);
    localSectionSize += 30 + nameBytes.length + dataBytes.length;
    centralSectionSize += 46 + nameBytes.length;
  }

  const totalSize = localSectionSize + centralSectionSize + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  // Fixed DOS timestamp (2026-01-01 00:00:00) for deterministic archives
  const dosTime = 0x0000;
  const dosDate = 0x5c21;
  const utf8Flag = 0x0800;

  let offset = 0;
  for (const entry of entries) {
    view.setUint32(offset, 0x04034b50, true); // Local file header signature
    view.setUint16(offset + 4, 20, true); // Version needed
    view.setUint16(offset + 6, utf8Flag, true);
    view.setUint16(offset + 8, 0, true); // Compression: store
    view.setUint16(offset + 10, dosTime, true);
    view.setUint16(offset + 12, dosDate, true);
    view.setUint32(offset + 14, entry.crc, true);
    view.setUint32(offset + 18, entry.dataBytes.length, true);
    view.setUint32(offset + 22, entry.dataBytes.length, true);
    view.setUint16(offset + 26, entry.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    offset += 30;
    out.set(entry.nameBytes, offset);
    offset += entry.nameBytes.length;
    out.set(entry.dataBytes, offset);
    offset += entry.dataBytes.length;
  }

  const centralDirectoryOffset = offset;
  for (const entry of entries) {
    view.setUint32(offset, 0x02014b50, true); // Central directory header signature
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, utf8Flag, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, dosTime, true);
    view.setUint16(offset + 14, dosDate, true);
    view.setUint32(offset + 16, entry.crc, true);
    view.setUint32(offset + 20, entry.dataBytes.length, true);
    view.setUint32(offset + 24, entry.dataBytes.length, true);
    view.setUint16(offset + 28, entry.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, entry.localHeaderOffset, true);
    offset += 46;
    out.set(entry.nameBytes, offset);
    offset += entry.nameBytes.length;
  }

  // End of central directory record (EOCD)
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, entries.length, true);
  view.setUint16(offset + 10, entries.length, true);
  view.setUint32(offset + 12, centralSectionSize, true);
  view.setUint32(offset + 16, centralDirectoryOffset, true);
  view.setUint16(offset + 20, 0, true);

  return out;
}
