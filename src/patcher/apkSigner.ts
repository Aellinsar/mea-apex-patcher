import type { SigningKeyMaterial } from './types';
import { buildAlignedZip, type ZipWriteItem } from './zipCodec';

const UTF8_ENCODER = new TextEncoder();
const ASCII_ENCODER = new TextEncoder();

const OID_SHA256_WITH_RSA = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b];
const OID_RSA_ENCRYPTION = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01];
const OID_SHA256 = [0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01];
const OID_COMMON_NAME = [0x55, 0x04, 0x03];
const OID_PKCS7_SIGNED_DATA = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02];
const OID_PKCS7_DATA = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x01];

const APK_SIG_BLOCK_V2_ID = 0x7109871a;
const VERITY_PADDING_BLOCK_ID = 0x42726577;
const SIG_ALG_RSA_PKCS1_SHA256 = 0x0103;
const CHUNK_SIZE_1MB = 1048576;

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto SubtleCrypto is unavailable in this environment.');
  }
  return subtle;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  if (u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength && u8.buffer instanceof ArrayBuffer) {
    return u8.buffer;
  }
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return copy.buffer;
}

export async function sha256Bytes(data: Uint8Array): Promise<Uint8Array> {
  const digest = await getSubtle().digest('SHA-256', toArrayBuffer(data));
  return new Uint8Array(digest);
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function derLen(n: number): Uint8Array {
  if (n < 128) return new Uint8Array([n]);
  const bytes: number[] = [];
  let v = n;
  while (v > 0) {
    bytes.unshift(v & 0xff);
    v >>= 8;
  }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function derTag(tag: number, body: Uint8Array): Uint8Array {
  return concatBytes([new Uint8Array([tag]), derLen(body.length), body]);
}

const derSeq = (...parts: Uint8Array[]) => derTag(0x30, concatBytes(parts));
const derSet = (...parts: Uint8Array[]) => derTag(0x31, concatBytes(parts));
const derOid = (bytes: number[]) => derTag(0x06, new Uint8Array(bytes));
const derOctet = (buf: Uint8Array) => derTag(0x04, buf);
const derNull = () => new Uint8Array([0x05, 0x00]);

function derInt(buf: Uint8Array): Uint8Array {
  let start = 0;
  while (start + 1 < buf.length && buf[start] === 0 && (buf[start + 1] & 0x80) === 0) {
    start++;
  }
  const sliced = buf.subarray(start);
  if (sliced.length === 0) {
    return derTag(0x02, new Uint8Array([0x00]));
  }
  if ((sliced[0] & 0x80) !== 0) {
    return derTag(0x02, concatBytes([new Uint8Array([0x00]), sliced]));
  }
  return derTag(0x02, sliced);
}

const derBitString = (buf: Uint8Array) => derTag(0x03, concatBytes([new Uint8Array([0x00]), buf]));
const derUtf8 = (s: string) => derTag(0x0c, UTF8_ENCODER.encode(s));
const derUtcTime = (s: string) => derTag(0x17, ASCII_ENCODER.encode(s));
const derGenTime = (s: string) => derTag(0x18, ASCII_ENCODER.encode(s));

function wrapManifestLine(line: string): string {
  const buf = UTF8_ENCODER.encode(line);
  if (buf.length <= 70) return line + '\r\n';
  const parts: string[] = [];
  let pos = 0;
  let first = true;
  const decoder = new TextDecoder('utf-8');
  while (pos < buf.length) {
    const max = first ? 70 : 69;
    let end = Math.min(pos + max, buf.length);
    while (end < buf.length && (buf[end] & 0xc0) === 0x80) {
      end--;
    }
    parts.push((first ? '' : ' ') + decoder.decode(buf.subarray(pos, end)) + '\r\n');
    pos = end;
    first = false;
  }
  return parts.join('');
}

function buildRdn(commonName: string): Uint8Array {
  return derSeq(derSet(derSeq(derOid(OID_COMMON_NAME), derUtf8(commonName))));
}

/**
 * Generate a fresh local RSA-2048 signing keypair and self-signed X.509 certificate.
 */
export async function generateSigningKey(commonName = 'MEA APEX Patcher'): Promise<SigningKeyMaterial> {
  const subtle = getSubtle();
  const kp = await subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );

  const pkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', kp.privateKey));
  const spki = new Uint8Array(await subtle.exportKey('spki', kp.publicKey));
  const serial = new Uint8Array(8);
  globalThis.crypto.getRandomValues(serial);
  serial[0] = (serial[0] & 0x7f) | 0x01;

  const notBefore = '260101000000Z';
  const notAfter = '20560101000000Z';
  const rdn = buildRdn(commonName);
  const sigAlgSha256Rsa = derSeq(derOid(OID_SHA256_WITH_RSA), derNull());

  const tbs = derSeq(
    derTag(0xa0, derInt(new Uint8Array([0x02]))),
    derInt(serial),
    sigAlgSha256Rsa,
    rdn,
    derSeq(derUtcTime(notBefore), derGenTime(notAfter)),
    rdn,
    spki,
  );

  const certSig = new Uint8Array(
    await subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, toArrayBuffer(tbs)),
  );
  const certDer = derSeq(tbs, sigAlgSha256Rsa, derBitString(certSig));

  const certSha256Hex = bytesToHex(await sha256Bytes(certDer));
  const spkiSha256Hex = bytesToHex(await sha256Bytes(spki));

  return {
    version: 1,
    commonName,
    serialHex: bytesToHex(serial),
    notBefore,
    notAfter,
    pkcs8Base64: bytesToBase64(pkcs8),
    spkiBase64: bytesToBase64(spki),
    certDerBase64: bytesToBase64(certDer),
    certSha256Hex,
    spkiSha256Hex,
  };
}

export function validateSigningKeyMaterial(raw: unknown): SigningKeyMaterial | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    obj.version !== 1 ||
    typeof obj.commonName !== 'string' ||
    typeof obj.serialHex !== 'string' ||
    !/^[0-9a-f]{2,40}$/i.test(obj.serialHex) ||
    typeof obj.notBefore !== 'string' ||
    typeof obj.notAfter !== 'string' ||
    typeof obj.pkcs8Base64 !== 'string' ||
    typeof obj.spkiBase64 !== 'string' ||
    typeof obj.certDerBase64 !== 'string' ||
    typeof obj.certSha256Hex !== 'string' ||
    typeof obj.spkiSha256Hex !== 'string'
  ) {
    return null;
  }
  return obj as unknown as SigningKeyMaterial;
}

/**
 * Cryptographically verify an imported SigningKeyMaterial JSON payload via WebCrypto
 * (validates PKCS#8 private key, SPKI public key, test signature, and X.509 cert SHA-256).
 */
export async function verifySigningKeyMaterial(raw: unknown): Promise<SigningKeyMaterial> {
  const parsed = validateSigningKeyMaterial(raw);
  if (!parsed) {
    throw new Error('Selected file is not a valid APEX HQ signing key (.json).');
  }

  let pkcs8: Uint8Array;
  let spki: Uint8Array;
  let certDer: Uint8Array;
  try {
    pkcs8 = base64ToBytes(parsed.pkcs8Base64);
    spki = base64ToBytes(parsed.spkiBase64);
    certDer = base64ToBytes(parsed.certDerBase64);
  } catch {
    throw new Error('Signing key file contains corrupted Base64 key data.');
  }

  const subtle = getSubtle();
  let privKey: CryptoKey;
  let pubKey: CryptoKey;
  try {
    privKey = await subtle.importKey(
      'pkcs8',
      toArrayBuffer(pkcs8),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    pubKey = await subtle.importKey(
      'spki',
      toArrayBuffer(spki),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
  } catch {
    throw new Error('Signing key file contains an invalid RSA-2048 keypair.');
  }

  const probe = UTF8_ENCODER.encode('mea-apex-key-check');
  const sig = await subtle.sign('RSASSA-PKCS1-v1_5', privKey, toArrayBuffer(probe));
  const ok = await subtle.verify('RSASSA-PKCS1-v1_5', pubKey, sig, toArrayBuffer(probe));
  if (!ok) {
    throw new Error('Signing key file private and public keys do not match.');
  }

  const actualCertSha = bytesToHex(await sha256Bytes(certDer));
  const actualSpkiSha = bytesToHex(await sha256Bytes(spki));
  if (
    actualCertSha !== parsed.certSha256Hex.toLowerCase() ||
    actualSpkiSha !== parsed.spkiSha256Hex.toLowerCase()
  ) {
    throw new Error('Signing key certificate checksum does not match file metadata.');
  }

  return {
    version: 1,
    commonName: parsed.commonName,
    serialHex: parsed.serialHex.toLowerCase(),
    notBefore: parsed.notBefore,
    notAfter: parsed.notAfter,
    pkcs8Base64: parsed.pkcs8Base64,
    spkiBase64: parsed.spkiBase64,
    certDerBase64: parsed.certDerBase64,
    certSha256Hex: actualCertSha,
    spkiSha256Hex: actualSpkiSha,
  };
}

export interface SignableZipItem {
  item: ZipWriteItem;
  uncompressedSha256Base64: string;
}

function u32le(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n >>> 0, true);
  return b;
}

function u64le(n: number | bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(n), true);
  return b;
}

function lenPref(b: Uint8Array): Uint8Array {
  return concatBytes([u32le(b.length), b]);
}

async function computeV2MerkleRoot(sections: Uint8Array[]): Promise<Uint8Array> {
  const chunkDigests: Uint8Array[] = [];
  for (const sec of sections) {
    for (let pos = 0; pos < sec.length; pos += CHUNK_SIZE_1MB) {
      const chunk = sec.subarray(pos, Math.min(pos + CHUNK_SIZE_1MB, sec.length));
      const prefixed = new Uint8Array(5 + chunk.length);
      prefixed[0] = 0xa5;
      new DataView(prefixed.buffer).setUint32(1, chunk.length >>> 0, true);
      prefixed.set(chunk, 5);
      chunkDigests.push(await sha256Bytes(prefixed));
    }
  }

  const topHdr = new Uint8Array(5);
  topHdr[0] = 0x5a;
  new DataView(topHdr.buffer).setUint32(1, chunkDigests.length >>> 0, true);
  return sha256Bytes(concatBytes([topHdr, ...chunkDigests]));
}

/**
 * Sign an APK archive using APK Signature Scheme v1 (JAR) + v2 (APK Sig Block 42).
 * Maintains 4-byte zipalign on uncompressed entries even after inserting the v2 block.
 */
export async function signApkV1AndV2(
  signables: SignableZipItem[],
  keyMaterial: SigningKeyMaterial,
  onPhase?: (phase: 'signing-v1' | 'signing-v2') => void,
): Promise<Uint8Array> {
  const subtle = getSubtle();
  const pkcs8 = base64ToBytes(keyMaterial.pkcs8Base64);
  const spki = base64ToBytes(keyMaterial.spkiBase64);
  const certDer = base64ToBytes(keyMaterial.certDerBase64);
  const serial = hexToBytes(keyMaterial.serialHex);

  const privateKey = await subtle.importKey(
    'pkcs8',
    toArrayBuffer(pkcs8),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  onPhase?.('signing-v1');

  const mfParts: string[] = ['Manifest-Version: 1.0\r\nCreated-By: 1.0 (MEA APEX Patcher)\r\n\r\n'];
  const entrySections: Array<{ name: string; secBytes: Uint8Array }> = [];

  for (const s of signables) {
    const name = s.item.name;
    const secStr = `${wrapManifestLine(`Name: ${name}`)}SHA-256-Digest: ${s.uncompressedSha256Base64}\r\n\r\n`;
    mfParts.push(secStr);
    entrySections.push({ name, secBytes: UTF8_ENCODER.encode(secStr) });
  }

  const mfBytes = UTF8_ENCODER.encode(mfParts.join(''));
  const mfDigestB64 = bytesToBase64(await sha256Bytes(mfBytes));

  const sfParts: string[] = [
    `Signature-Version: 1.0\r\nCreated-By: 1.0 (MEA APEX Patcher)\r\nSHA-256-Digest-Manifest: ${mfDigestB64}\r\nX-Android-APK-Signed: 2\r\n\r\n`,
  ];

  const batchSize = 64;
  for (let i = 0; i < entrySections.length; i += batchSize) {
    const slice = entrySections.slice(i, i + batchSize);
    const digests = await Promise.all(slice.map((e) => sha256Bytes(e.secBytes)));
    for (let j = 0; j < slice.length; j++) {
      sfParts.push(
        `${wrapManifestLine(`Name: ${slice[j].name}`)}SHA-256-Digest: ${bytesToBase64(digests[j])}\r\n\r\n`,
      );
    }
  }

  const sfBytes = UTF8_ENCODER.encode(sfParts.join(''));
  const sfSig = new Uint8Array(
    await subtle.sign('RSASSA-PKCS1-v1_5', privateKey, toArrayBuffer(sfBytes)),
  );

  const rdn = buildRdn(keyMaterial.commonName);
  const digestAlgSha256 = derSeq(derOid(OID_SHA256), derNull());
  const signerInfo = derSeq(
    derInt(new Uint8Array([0x01])),
    derSeq(rdn, derInt(serial)),
    digestAlgSha256,
    derSeq(derOid(OID_RSA_ENCRYPTION), derNull()),
    derOctet(sfSig),
  );
  const signedDataPkcs7 = derSeq(
    derInt(new Uint8Array([0x01])),
    derSet(digestAlgSha256),
    derSeq(derOid(OID_PKCS7_DATA)),
    derTag(0xa0, certDer),
    derSet(signerInfo),
  );
  const certRsaBytes = derSeq(derOid(OID_PKCS7_SIGNED_DATA), derTag(0xa0, signedDataPkcs7));

  onPhase?.('signing-v2');

  const allItems: ZipWriteItem[] = [
    ...signables.map((s) => s.item),
    { kind: 'data', name: 'META-INF/MANIFEST.MF', data: mfBytes, method: 8 },
    { kind: 'data', name: 'META-INF/CERT.SF', data: sfBytes, method: 8 },
    { kind: 'data', name: 'META-INF/CERT.RSA', data: certRsaBytes, method: 8 },
  ];

  const { zipBytes, cdOffset, eocdOffset } = buildAlignedZip(allItems);

  const section1 = zipBytes.subarray(0, cdOffset);
  const section3 = zipBytes.subarray(cdOffset, eocdOffset);
  const section4ForDigest = new Uint8Array(zipBytes.subarray(eocdOffset));
  new DataView(section4ForDigest.buffer, section4ForDigest.byteOffset, section4ForDigest.byteLength).setUint32(
    16,
    cdOffset >>> 0,
    true,
  );

  const contentDigest = await computeV2MerkleRoot([section1, section3, section4ForDigest]);

  const signedDataV2 = concatBytes([
    lenPref(lenPref(concatBytes([u32le(SIG_ALG_RSA_PKCS1_SHA256), lenPref(contentDigest)]))),
    lenPref(lenPref(certDer)),
    lenPref(new Uint8Array(0)),
  ]);

  const v2SigBytes = new Uint8Array(
    await subtle.sign('RSASSA-PKCS1-v1_5', privateKey, toArrayBuffer(signedDataV2)),
  );

  const signerBlock = lenPref(
    concatBytes([
      lenPref(signedDataV2),
      lenPref(lenPref(concatBytes([u32le(SIG_ALG_RSA_PKCS1_SHA256), lenPref(v2SigBytes)]))),
      lenPref(spki),
    ]),
  );
  const v2SchemeValue = lenPref(signerBlock);
  const v2Pair = concatBytes([
    u64le(4 + v2SchemeValue.length),
    u32le(APK_SIG_BLOCK_V2_ID),
    v2SchemeValue,
  ]);

  const pairs: Uint8Array[] = [v2Pair];
  const unpaddedTotal = 8 + v2Pair.length + 8 + 16;
  const rem = unpaddedTotal % 4096;
  if (rem !== 0) {
    let neededPad = 4096 - rem;
    if (neededPad < 12) neededPad += 4096;
    const padZeroBytes = new Uint8Array(neededPad - 12);
    pairs.push(concatBytes([u64le(4 + padZeroBytes.length), u32le(VERITY_PADDING_BLOCK_ID), padZeroBytes]));
  }

  const pairsBytes = concatBytes(pairs);
  const sizeOfBlockWithoutLeadingSize = pairsBytes.length + 8 + 16;
  const apkSigBlock = concatBytes([
    u64le(sizeOfBlockWithoutLeadingSize),
    pairsBytes,
    u64le(sizeOfBlockWithoutLeadingSize),
    ASCII_ENCODER.encode('APK Sig Block 42'),
  ]);

  const finalEocd = new Uint8Array(zipBytes.subarray(eocdOffset));
  new DataView(finalEocd.buffer, finalEocd.byteOffset, finalEocd.byteLength).setUint32(
    16,
    (cdOffset + apkSigBlock.length) >>> 0,
    true,
  );

  return concatBytes([section1, apkSigBlock, section3, finalEocd]);
}
