import { deflateSync, inflateSync } from 'fflate';

const SIG_LOCAL = 0x04034b50;
const SIG_CD = 0x02014b50;
const SIG_EOCD = 0x06054b50;

const UTF8_DECODER = new TextDecoder('utf-8');
const UTF8_ENCODER = new TextEncoder();

export interface ZipEntry {
  name: string;
  nameBytes: Uint8Array;
  versionMadeBy: number;
  versionNeeded: number;
  flags: number;
  method: number;
  modTime: number;
  modDate: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  externalAttrs: number;
  commentBytes: Uint8Array;
  compressedData: Uint8Array;
  localHeaderOffset: number;
  dataOffset: number;
}

export type ZipWriteItem =
  | {
      kind: 'raw';
      name: string;
      nameBytes?: Uint8Array;
      compressedData: Uint8Array;
      method: number;
      crc32: number;
      uncompressedSize: number;
      modTime?: number;
      modDate?: number;
      flags?: number;
      versionMadeBy?: number;
      externalAttrs?: number;
      commentBytes?: Uint8Array;
    }
  | {
      kind: 'data';
      name: string;
      data: Uint8Array;
      method?: 0 | 8;
      level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
      modTime?: number;
      modDate?: number;
      externalAttrs?: number;
    };

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function findEocdOffset(buf: Uint8Array): number {
  const minOffset = Math.max(0, buf.length - 65557);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  for (let off = buf.length - 22; off >= minOffset; off--) {
    if (dv.getUint32(off, true) === SIG_EOCD) {
      const commentLen = dv.getUint16(off + 20, true);
      if (off + 22 + commentLen === buf.length) {
        return off;
      }
    }
  }
  throw new Error('Invalid ZIP: End of Central Directory record not found.');
}

/**
 * Parse a ZIP/APK byte buffer using its Central Directory (safe with data descriptors).
 */
export function parseZip(buf: Uint8Array): ZipEntry[] {
  const eocdOff = findEocdOffset(buf);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const totalEntries = dv.getUint16(eocdOff + 10, true);
  const cdSize = dv.getUint32(eocdOff + 12, true);
  const cdOffset = dv.getUint32(eocdOff + 16, true);

  if (cdOffset + cdSize > eocdOff) {
    throw new Error('Invalid ZIP: Central Directory extends past EOCD.');
  }

  const entries: ZipEntry[] = [];
  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > buf.length || dv.getUint32(pos, true) !== SIG_CD) {
      throw new Error(`Invalid ZIP: bad Central Directory signature at offset ${pos}.`);
    }
    const versionMadeBy = dv.getUint16(pos + 4, true);
    const versionNeeded = dv.getUint16(pos + 6, true);
    const flags = dv.getUint16(pos + 8, true);
    const method = dv.getUint16(pos + 10, true);
    const modTime = dv.getUint16(pos + 12, true);
    const modDate = dv.getUint16(pos + 14, true);
    const entryCrc = dv.getUint32(pos + 16, true);
    const compressedSize = dv.getUint32(pos + 20, true);
    const uncompressedSize = dv.getUint32(pos + 24, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const externalAttrs = dv.getUint32(pos + 38, true);
    const localHeaderOffset = dv.getUint32(pos + 42, true);

    const nameBytes = buf.subarray(pos + 46, pos + 46 + nameLen);
    const name = UTF8_DECODER.decode(nameBytes);
    const commentBytes = buf.subarray(
      pos + 46 + nameLen + extraLen,
      pos + 46 + nameLen + extraLen + commentLen,
    );

    if (dv.getUint32(localHeaderOffset, true) !== SIG_LOCAL) {
      throw new Error(`Invalid ZIP: bad Local File Header for "${name}" at ${localHeaderOffset}.`);
    }
    const localNameLen = dv.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = dv.getUint16(localHeaderOffset + 28, true);
    const dataOffset = localHeaderOffset + 30 + localNameLen + localExtraLen;
    if (dataOffset + compressedSize > cdOffset) {
      throw new Error(`Invalid ZIP: entry "${name}" payload truncated.`);
    }
    const compressedData = buf.subarray(dataOffset, dataOffset + compressedSize);

    entries.push({
      name,
      nameBytes,
      versionMadeBy,
      versionNeeded,
      flags,
      method,
      modTime,
      modDate,
      crc32: entryCrc,
      compressedSize,
      uncompressedSize,
      externalAttrs,
      commentBytes,
      compressedData,
      localHeaderOffset,
      dataOffset,
    });

    pos += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

/**
 * Extract uncompressed bytes for a parsed ZIP entry.
 */
export function inflateEntry(entry: ZipEntry): Uint8Array {
  if (entry.method === 0) {
    return new Uint8Array(entry.compressedData);
  }
  if (entry.method === 8) {
    if (entry.uncompressedSize === 0) {
      return new Uint8Array(0);
    }
    const out = new Uint8Array(entry.uncompressedSize);
    const inflated = inflateSync(entry.compressedData, { out });
    return inflated;
  }
  throw new Error(`Unsupported ZIP compression method ${entry.method} for "${entry.name}".`);
}

interface PreparedZipRecord {
  nameBytes: Uint8Array;
  method: number;
  flags: number;
  modTime: number;
  modDate: number;
  entryCrc: number;
  compressedData: Uint8Array;
  uncompressedSize: number;
  versionMadeBy: number;
  versionNeeded: number;
  externalAttrs: number;
  commentBytes: Uint8Array;
  localExtraLen: number;
  localHeaderOffset: number;
}

/**
 * Build a 4-byte aligned ZIP buffer (`zipalign -p 4` compatible for all STORE entries).
 */
export function buildAlignedZip(items: ZipWriteItem[]): {
  zipBytes: Uint8Array;
  cdOffset: number;
  eocdOffset: number;
} {
  const prepared: PreparedZipRecord[] = [];
  let offset = 0;
  let cdTotalBytes = 0;

  for (const item of items) {
    let nameBytes: Uint8Array;
    let method: number;
    let flags: number;
    let modTime: number;
    let modDate: number;
    let entryCrc: number;
    let compressedData: Uint8Array;
    let uncompressedSize: number;
    let versionMadeBy: number;
    let versionNeeded: number;
    let externalAttrs: number;
    let commentBytes: Uint8Array;

    if (item.kind === 'raw') {
      nameBytes = item.nameBytes ?? UTF8_ENCODER.encode(item.name);
      method = item.method;
      flags = ((item.flags ?? 0x0800) & ~0x0008) | 0x0800;
      modTime = item.modTime ?? 0;
      modDate = item.modDate ?? ((0 << 9) | (1 << 5) | 1);
      entryCrc = item.crc32 >>> 0;
      compressedData = item.compressedData;
      uncompressedSize = item.uncompressedSize >>> 0;
      versionMadeBy = item.versionMadeBy ?? 20;
      versionNeeded = method === 8 ? 20 : 10;
      externalAttrs = item.externalAttrs ?? 0;
      commentBytes = item.commentBytes ?? new Uint8Array(0);
    } else {
      nameBytes = UTF8_ENCODER.encode(item.name);
      const data = item.data;
      method = item.method ?? 8;
      flags = 0x0800;
      modTime = item.modTime ?? 0;
      modDate = item.modDate ?? ((0 << 9) | (1 << 5) | 1);
      entryCrc = crc32(data);
      compressedData = method === 0 ? data : deflateSync(data, { level: item.level ?? 6 });
      uncompressedSize = data.length >>> 0;
      versionMadeBy = 20;
      versionNeeded = method === 8 ? 20 : 10;
      externalAttrs = item.externalAttrs ?? 0;
      commentBytes = new Uint8Array(0);
    }

    let localExtraLen = 0;
    if (method === 0) {
      const bias = (offset + 30 + nameBytes.length) % 4;
      localExtraLen = (4 - bias) % 4;
    }

    const localHeaderOffset = offset;
    offset += 30 + nameBytes.length + localExtraLen + compressedData.length;
    cdTotalBytes += 46 + nameBytes.length + commentBytes.length;

    prepared.push({
      nameBytes,
      method,
      flags,
      modTime,
      modDate,
      entryCrc,
      compressedData,
      uncompressedSize,
      versionMadeBy,
      versionNeeded,
      externalAttrs,
      commentBytes,
      localExtraLen,
      localHeaderOffset,
    });
  }

  const cdOffset = offset;
  const eocdOffset = cdOffset + cdTotalBytes;
  const out = new Uint8Array(eocdOffset + 22);
  const dv = new DataView(out.buffer);

  let cdPos = cdOffset;
  for (const r of prepared) {
    const lfh = r.localHeaderOffset;
    dv.setUint32(lfh, SIG_LOCAL, true);
    dv.setUint16(lfh + 4, r.versionNeeded, true);
    dv.setUint16(lfh + 6, r.flags, true);
    dv.setUint16(lfh + 8, r.method, true);
    dv.setUint16(lfh + 10, r.modTime, true);
    dv.setUint16(lfh + 12, r.modDate, true);
    dv.setUint32(lfh + 14, r.entryCrc, true);
    dv.setUint32(lfh + 18, r.compressedData.length, true);
    dv.setUint32(lfh + 22, r.uncompressedSize, true);
    dv.setUint16(lfh + 26, r.nameBytes.length, true);
    dv.setUint16(lfh + 28, r.localExtraLen, true);
    out.set(r.nameBytes, lfh + 30);
    // Any localExtraLen padding bytes are already 0 in Uint8Array
    out.set(r.compressedData, lfh + 30 + r.nameBytes.length + r.localExtraLen);

    dv.setUint32(cdPos, SIG_CD, true);
    dv.setUint16(cdPos + 4, r.versionMadeBy, true);
    dv.setUint16(cdPos + 6, r.versionNeeded, true);
    dv.setUint16(cdPos + 8, r.flags, true);
    dv.setUint16(cdPos + 10, r.method, true);
    dv.setUint16(cdPos + 12, r.modTime, true);
    dv.setUint16(cdPos + 14, r.modDate, true);
    dv.setUint32(cdPos + 16, r.entryCrc, true);
    dv.setUint32(cdPos + 20, r.compressedData.length, true);
    dv.setUint32(cdPos + 24, r.uncompressedSize, true);
    dv.setUint16(cdPos + 28, r.nameBytes.length, true);
    dv.setUint16(cdPos + 30, 0, true);
    dv.setUint16(cdPos + 32, r.commentBytes.length, true);
    dv.setUint16(cdPos + 34, 0, true);
    dv.setUint16(cdPos + 36, 0, true);
    dv.setUint32(cdPos + 38, r.externalAttrs, true);
    dv.setUint32(cdPos + 42, lfh, true);
    out.set(r.nameBytes, cdPos + 46);
    if (r.commentBytes.length > 0) {
      out.set(r.commentBytes, cdPos + 46 + r.nameBytes.length);
    }
    cdPos += 46 + r.nameBytes.length + r.commentBytes.length;
  }

  dv.setUint32(eocdOffset, SIG_EOCD, true);
  dv.setUint16(eocdOffset + 4, 0, true);
  dv.setUint16(eocdOffset + 6, 0, true);
  dv.setUint16(eocdOffset + 8, prepared.length, true);
  dv.setUint16(eocdOffset + 10, prepared.length, true);
  dv.setUint32(eocdOffset + 12, cdTotalBytes, true);
  dv.setUint32(eocdOffset + 16, cdOffset, true);
  dv.setUint16(eocdOffset + 20, 0, true);

  return { zipBytes: out, cdOffset, eocdOffset };
}
