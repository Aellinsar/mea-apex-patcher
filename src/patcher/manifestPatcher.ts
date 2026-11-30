const CHUNK_STRING_POOL = 0x0001;
const CHUNK_XML_TREE = 0x0003;
const CHUNK_XML_RESOURCE_MAP = 0x0180;
const CHUNK_XML_START_NAMESPACE = 0x0100;
const CHUNK_XML_END_NAMESPACE = 0x0101;
const CHUNK_XML_START_ELEMENT = 0x0102;
const CHUNK_XML_END_ELEMENT = 0x0103;
const CHUNK_XML_CDATA = 0x0104;

const TYPE_STRING = 0x03;
const TYPE_FLOAT = 0x04;
const TYPE_INT_DEC = 0x10;
const TYPE_INT_BOOLEAN = 0x12;

const ATTR_NAME = 0x01010003;
const ATTR_ENABLED = 0x0101000e;
const ATTR_EXPORTED = 0x01010010;
const ATTR_SCREEN_ORIENTATION = 0x0101001e;
const ATTR_CONFIG_CHANGES = 0x0101001f;
const ATTR_VALUE = 0x01010024;
const ATTR_SCHEME = 0x01010027;
const ATTR_MIN_SDK_VERSION = 0x0101020c;
const ATTR_VERSION_CODE = 0x0101021b;
const ATTR_VERSION_NAME = 0x0101021c;
const ATTR_TARGET_SDK_VERSION = 0x01010270;
const ATTR_RESIZEABLE = 0x0101028d;
const ATTR_REQUIRED = 0x0101028e;
const ATTR_USES_CLEARTEXT_TRAFFIC = 0x010104ec;
const ATTR_RESIZEABLE_ACTIVITY = 0x010104f6;

const FLOAT_3_0_BITS = 0x40400000;
const MAIN_ACTIVITY_CLASS = 'com.ea.gp.masseffectandromedacompanion.MainActivity';
const INSTABUG_RECEIVER_CLASS = 'com.instabug.library.network.InstabugNetworkReceiver';
const ANALYTICS_RECEIVER_CLASS = 'com.google.android.gms.analytics.AnalyticsReceiver';
const ANALYTICS_SERVICE_CLASS = 'com.google.android.gms.analytics.AnalyticsService';
const CAMPAIGN_RECEIVER_CLASS = 'com.google.android.gms.analytics.CampaignTrackingReceiver';
const DISABLED_COMPONENT_CLASSES = new Set([
  INSTABUG_RECEIVER_CLASS,
  ANALYTICS_RECEIVER_CLASS,
  ANALYTICS_SERVICE_CLASS,
  CAMPAIGN_RECEIVER_CLASS,
]);
const COMPONENT_TAGS = new Set(['activity', 'activity-alias', 'service', 'receiver']);
const UTF16_DECODER = new TextDecoder('utf-16le');

interface ParsedAttr {
  ns: number;
  nameIdx: number;
  rawValue: number;
  dataType: number;
  data: number;
}

export interface ParsedManifestSummary {
  packageName: string;
  versionCode: number;
  versionName: string;
  minSdkVersion: number;
  targetSdkVersion: number;
  usesLibraries: string[];
  hasPostNotifications: boolean;
}

function viewOf(u8: Uint8Array): DataView {
  return new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
}

function concatUint8(parts: Uint8Array[]): Uint8Array {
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

function encodeUtf16Le(str: string): Uint8Array {
  const out = new Uint8Array(str.length * 2);
  const dv = viewOf(out);
  for (let i = 0; i < str.length; i++) {
    dv.setUint16(i * 2, str.charCodeAt(i), true);
  }
  return out;
}

function parseStringPool(chunk: Uint8Array): { strings: string[]; flags: number } {
  const dv = viewOf(chunk);
  const headerSize = dv.getUint16(2, true);
  const strCount = dv.getUint32(8, true);
  const styleCount = dv.getUint32(12, true);
  const flags = dv.getUint32(16, true);
  const strStart = dv.getUint32(20, true);

  if (styleCount !== 0) {
    throw new Error(`manifestPatcher: expected styleCount=0, got ${styleCount}`);
  }
  if ((flags & 0x0100) !== 0) {
    throw new Error('manifestPatcher: UTF-8 string pool is not supported');
  }

  const strings: string[] = [];
  for (let i = 0; i < strCount; i++) {
    const strOff = strStart + dv.getUint32(headerSize + i * 4, true);
    let charLen = dv.getUint16(strOff, true);
    let dataOff = strOff + 2;
    if ((charLen & 0x8000) !== 0) {
      const low = dv.getUint16(strOff + 2, true);
      charLen = ((charLen & 0x7fff) << 16) | low;
      dataOff += 2;
    }
    strings.push(UTF16_DECODER.decode(chunk.subarray(dataOff, dataOff + charLen * 2)));
  }

  return { strings, flags };
}

function buildStringPool(strings: string[], flags: number): Uint8Array {
  const headerSize = 28;
  const offsets = new Uint8Array(strings.length * 4);
  const offDv = viewOf(offsets);
  const dataParts: Uint8Array[] = [];
  let cursor = 0;

  for (let i = 0; i < strings.length; i++) {
    const s = strings[i];
    if (s.length >= 0x8000) {
      throw new Error(`manifestPatcher: string exceeds 32767 chars (${s.length})`);
    }
    offDv.setUint32(i * 4, cursor, true);
    const lenBuf = new Uint8Array(2);
    viewOf(lenBuf).setUint16(0, s.length, true);
    const bodyBuf = encodeUtf16Le(s);
    const nulBuf = new Uint8Array(2);
    dataParts.push(lenBuf, bodyBuf, nulBuf);
    cursor += 2 + bodyBuf.length + 2;
  }

  const padLen = (4 - (cursor % 4)) % 4;
  if (padLen > 0) {
    dataParts.push(new Uint8Array(padLen));
  }

  const dataBuf = concatUint8(dataParts);
  const stringsStart = headerSize + offsets.length;
  const totalSize = stringsStart + dataBuf.length;

  const hdr = new Uint8Array(headerSize);
  const hdrDv = viewOf(hdr);
  hdrDv.setUint16(0, CHUNK_STRING_POOL, true);
  hdrDv.setUint16(2, headerSize, true);
  hdrDv.setUint32(4, totalSize, true);
  hdrDv.setUint32(8, strings.length, true);
  hdrDv.setUint32(12, 0, true);
  hdrDv.setUint32(16, flags & ~0x0100, true);
  hdrDv.setUint32(20, stringsStart, true);
  hdrDv.setUint32(24, 0, true);

  return concatUint8([hdr, offsets, dataBuf]);
}

function buildResourceMap(resIds: number[]): Uint8Array {
  const buf = new Uint8Array(8 + resIds.length * 4);
  const dv = viewOf(buf);
  dv.setUint16(0, CHUNK_XML_RESOURCE_MAP, true);
  dv.setUint16(2, 8, true);
  dv.setUint32(4, buf.length, true);
  for (let i = 0; i < resIds.length; i++) {
    dv.setUint32(8 + i * 4, resIds[i] >>> 0, true);
  }
  return buf;
}

function readElementAttrs(chunk: Uint8Array): ParsedAttr[] {
  const dv = viewOf(chunk);
  const attrStart = dv.getUint16(24, true);
  const attrSize = dv.getUint16(26, true);
  const attrCount = dv.getUint16(28, true);
  const base = dv.getUint16(2, true) + attrStart;
  const attrs: ParsedAttr[] = [];
  for (let k = 0; k < attrCount; k++) {
    const aOff = base + k * attrSize;
    attrs.push({
      ns: dv.getInt32(aOff, true),
      nameIdx: dv.getInt32(aOff + 4, true),
      rawValue: dv.getInt32(aOff + 8, true),
      dataType: dv.getUint8(aOff + 15),
      data: dv.getInt32(aOff + 16, true),
    });
  }
  return attrs;
}

function makeStartElementChunk(params: {
  lineNumber: number;
  comment?: number;
  ns?: number;
  nameIdx: number;
  attrs: ParsedAttr[];
  resIds: number[];
}): Uint8Array {
  const { lineNumber, comment = -1, ns = -1, nameIdx, attrs, resIds } = params;
  const sortedAttrs = attrs
    .map((a) => ({ ...a }))
    .sort((a, b) => {
      const ra = a.nameIdx >= 0 && a.nameIdx < resIds.length ? resIds[a.nameIdx] >>> 0 : 0xffffffff;
      const rb = b.nameIdx >= 0 && b.nameIdx < resIds.length ? resIds[b.nameIdx] >>> 0 : 0xffffffff;
      return ra - rb;
    });

  const attrStart = 20;
  const attrSize = 20;
  const headerSize = 16;
  const extSize = 20;
  const totalSize = headerSize + extSize + sortedAttrs.length * attrSize;
  const buf = new Uint8Array(totalSize);
  const dv = viewOf(buf);

  dv.setUint16(0, CHUNK_XML_START_ELEMENT, true);
  dv.setUint16(2, headerSize, true);
  dv.setUint32(4, totalSize, true);
  dv.setUint32(8, lineNumber >>> 0, true);
  dv.setInt32(12, comment, true);

  dv.setInt32(16, ns, true);
  dv.setInt32(20, nameIdx, true);
  dv.setUint16(24, attrStart, true);
  dv.setUint16(26, attrSize, true);
  dv.setUint16(28, sortedAttrs.length, true);
  dv.setUint16(30, 0, true);
  dv.setUint16(32, 0, true);
  dv.setUint16(34, 0, true);

  for (let i = 0; i < sortedAttrs.length; i++) {
    const a = sortedAttrs[i];
    const off = 36 + i * attrSize;
    dv.setInt32(off, a.ns, true);
    dv.setInt32(off + 4, a.nameIdx, true);
    dv.setInt32(off + 8, a.rawValue, true);
    dv.setUint16(off + 12, 8, true);
    dv.setUint8(off + 14, 0);
    dv.setUint8(off + 15, a.dataType);
    dv.setInt32(off + 16, a.data, true);
  }

  return buf;
}

function makeEndElementChunk(params: {
  lineNumber: number;
  comment?: number;
  ns?: number;
  nameIdx: number;
}): Uint8Array {
  const { lineNumber, comment = -1, ns = -1, nameIdx } = params;
  const buf = new Uint8Array(24);
  const dv = viewOf(buf);
  dv.setUint16(0, CHUNK_XML_END_ELEMENT, true);
  dv.setUint16(2, 16, true);
  dv.setUint32(4, 24, true);
  dv.setUint32(8, lineNumber >>> 0, true);
  dv.setInt32(12, comment, true);
  dv.setInt32(16, ns, true);
  dv.setInt32(20, nameIdx, true);
  return buf;
}

function remapXmlChunkStringRefs(chunk: Uint8Array, threshold: number, delta: number): Uint8Array {
  if (delta === 0) return chunk;
  const out = new Uint8Array(chunk);
  const dv = viewOf(out);
  const type = dv.getUint16(0, true);
  const remap = (ref: number) => (ref >= threshold ? ref + delta : ref);
  const remapI32 = (off: number) => {
    dv.setInt32(off, remap(dv.getInt32(off, true)), true);
  };

  if (
    type === CHUNK_XML_START_NAMESPACE ||
    type === CHUNK_XML_END_NAMESPACE ||
    type === CHUNK_XML_END_ELEMENT
  ) {
    remapI32(12);
    remapI32(16);
    remapI32(20);
  } else if (type === CHUNK_XML_CDATA) {
    remapI32(12);
    remapI32(16);
    if (dv.getUint8(23) === TYPE_STRING) {
      remapI32(24);
    }
  } else if (type === CHUNK_XML_START_ELEMENT) {
    remapI32(12);
    remapI32(16);
    remapI32(20);
    const attrStart = dv.getUint16(24, true);
    const attrSize = dv.getUint16(26, true);
    const attrCount = dv.getUint16(28, true);
    const base = dv.getUint16(2, true) + attrStart;
    for (let i = 0; i < attrCount; i++) {
      const aOff = base + i * attrSize;
      remapI32(aOff);
      remapI32(aOff + 4);
      remapI32(aOff + 8);
      if (dv.getUint8(aOff + 15) === TYPE_STRING) {
        remapI32(aOff + 16);
      }
    }
  }

  return out;
}

function parseAxmlContainers(buf: Uint8Array): {
  strings: string[];
  stringFlags: number;
  resIds: number[];
  xmlChunks: Uint8Array[];
} {
  const dv = viewOf(buf);
  if (buf.length < 8 || dv.getUint16(0, true) !== CHUNK_XML_TREE) {
    throw new Error('manifestPatcher: invalid AXML header');
  }
  let off = dv.getUint16(2, true);
  let stringPool: { strings: string[]; flags: number } | null = null;
  let resIds: number[] | null = null;
  const xmlChunks: Uint8Array[] = [];

  while (off < buf.length) {
    if (off + 8 > buf.length) {
      throw new Error(`manifestPatcher: truncated chunk header at ${off}`);
    }
    const type = dv.getUint16(off, true);
    const size = dv.getUint32(off + 4, true);
    if (size < 8 || off + size > buf.length) {
      throw new Error(`manifestPatcher: corrupt chunk size ${size} at ${off}`);
    }
    const slice = buf.subarray(off, off + size);
    if (type === CHUNK_STRING_POOL) {
      stringPool = parseStringPool(slice);
    } else if (type === CHUNK_XML_RESOURCE_MAP) {
      const sliceDv = viewOf(slice);
      const hdrSize = sliceDv.getUint16(2, true);
      const count = (size - hdrSize) / 4;
      resIds = [];
      for (let i = 0; i < count; i++) {
        resIds.push(sliceDv.getUint32(hdrSize + i * 4, true));
      }
    } else {
      xmlChunks.push(new Uint8Array(slice));
    }
    off += size;
  }

  if (!stringPool || !resIds) {
    throw new Error('manifestPatcher: missing string pool or resource map');
  }

  return {
    strings: stringPool.strings,
    stringFlags: stringPool.flags,
    resIds,
    xmlChunks,
  };
}

/**
 * Inspect key fields from binary AndroidManifest.xml without external tools.
 */
export function readManifestSummary(manifestBuf: Uint8Array): ParsedManifestSummary {
  const { strings, resIds, xmlChunks } = parseAxmlContainers(manifestBuf);
  let packageName = '';
  let versionCode = 0;
  let versionName = '';
  let minSdkVersion = 0;
  let targetSdkVersion = 0;
  const usesLibraries: string[] = [];
  let hasPostNotifications = false;

  const getAttrString = (a: ParsedAttr): string => {
    if (a.dataType === TYPE_STRING && a.data >= 0 && a.data < strings.length) {
      return strings[a.data];
    }
    if (a.rawValue >= 0 && a.rawValue < strings.length) {
      return strings[a.rawValue];
    }
    return '';
  };

  for (const chunk of xmlChunks) {
    const dv = viewOf(chunk);
    if (dv.getUint16(0, true) !== CHUNK_XML_START_ELEMENT) continue;
    const elemName = strings[dv.getInt32(20, true)] ?? '';
    const attrs = readElementAttrs(chunk);

    if (elemName === 'manifest') {
      for (const a of attrs) {
        const attrName = strings[a.nameIdx] ?? '';
        const resId = a.nameIdx >= 0 && a.nameIdx < resIds.length ? resIds[a.nameIdx] : 0;
        if (attrName === 'package') {
          packageName = getAttrString(a);
        } else if (resId === ATTR_VERSION_CODE || attrName === 'versionCode') {
          versionCode = a.data;
        } else if (resId === ATTR_VERSION_NAME || attrName === 'versionName') {
          versionName = getAttrString(a);
        }
      }
    } else if (elemName === 'uses-sdk') {
      for (const a of attrs) {
        const resId = a.nameIdx >= 0 && a.nameIdx < resIds.length ? resIds[a.nameIdx] : 0;
        if (resId === ATTR_MIN_SDK_VERSION) minSdkVersion = a.data;
        if (resId === ATTR_TARGET_SDK_VERSION) targetSdkVersion = a.data;
      }
    } else if (elemName === 'uses-library') {
      for (const a of attrs) {
        const resId = a.nameIdx >= 0 && a.nameIdx < resIds.length ? resIds[a.nameIdx] : 0;
        if (resId === ATTR_NAME) {
          usesLibraries.push(getAttrString(a));
        }
      }
    } else if (elemName === 'uses-permission') {
      for (const a of attrs) {
        const resId = a.nameIdx >= 0 && a.nameIdx < resIds.length ? resIds[a.nameIdx] : 0;
        if (resId === ATTR_NAME && getAttrString(a) === 'android.permission.POST_NOTIFICATIONS') {
          hasPostNotifications = true;
        }
      }
    }
  }

  return {
    packageName,
    versionCode,
    versionName,
    minSdkVersion,
    targetSdkVersion,
    usesLibraries,
    hasPostNotifications,
  };
}

/**
 * Patch binary AndroidManifest.xml (AXML):
 *  - Set android:minSdkVersion = 21 and android:targetSdkVersion = 34 (clears Play Protect legacy SDK block while avoiding API 35 mandatory edge-to-edge inset overlap)
 *  - Declare android.permission.POST_NOTIFICATIONS and <queries> http/https VIEW intents (API 30+ package visibility)
 *  - Set explicit android:exported on all components with <intent-filter> (API 31+ manifest requirement)
 *  - Set android:resizeable="true" on <supports-screens> and android:resizeableActivity="true" on <application>
 *  - Unlock MainActivity static portrait orientation for full-size tablet windows (phones lock in ReactActivity)
 *  - Raise android.max_aspect meta-data from 2.1 to 3.0
 *  - Set android:usesCleartextTraffic="true" on <application>
 *  - Add <uses-library android:name="org.apache.http.legacy" android:required="false" />
 *  - Disable retired InstabugNetworkReceiver and Google Analytics receivers/services
 */
export function patchAndroidManifest(origBuf: Uint8Array): Uint8Array {
  const parsed = parseAxmlContainers(origBuf);
  const strings = [...parsed.strings];
  const oldResCount = parsed.resIds.length;
  const nextResIds = [...parsed.resIds];

  const newAttrDefs: Array<{ name: string; resId: number }> = [];
  if (!nextResIds.includes(ATTR_ENABLED)) {
    newAttrDefs.push({ name: 'enabled', resId: ATTR_ENABLED });
  }
  if (!nextResIds.includes(ATTR_EXPORTED)) {
    newAttrDefs.push({ name: 'exported', resId: ATTR_EXPORTED });
  }
  if (!nextResIds.includes(ATTR_SCHEME)) {
    newAttrDefs.push({ name: 'scheme', resId: ATTR_SCHEME });
  }
  if (!nextResIds.includes(ATTR_RESIZEABLE)) {
    newAttrDefs.push({ name: 'resizeable', resId: ATTR_RESIZEABLE });
  }
  if (!nextResIds.includes(ATTR_REQUIRED)) {
    newAttrDefs.push({ name: 'required', resId: ATTR_REQUIRED });
  }
  if (!nextResIds.includes(ATTR_USES_CLEARTEXT_TRAFFIC)) {
    newAttrDefs.push({ name: 'usesCleartextTraffic', resId: ATTR_USES_CLEARTEXT_TRAFFIC });
  }
  if (!nextResIds.includes(ATTR_RESIZEABLE_ACTIVITY)) {
    newAttrDefs.push({ name: 'resizeableActivity', resId: ATTR_RESIZEABLE_ACTIVITY });
  }

  for (const def of newAttrDefs) {
    if (strings.indexOf(def.name) !== -1) {
      throw new Error(`manifestPatcher: string "${def.name}" already exists outside resource map`);
    }
  }

  const insertCount = newAttrDefs.length;
  for (let i = 0; i < insertCount; i++) {
    strings.splice(oldResCount + i, 0, newAttrDefs[i].name);
    nextResIds.push(newAttrDefs[i].resId);
  }

  const ensureString = (s: string): number => {
    const idx = strings.indexOf(s);
    if (idx !== -1) return idx;
    strings.push(s);
    return strings.length - 1;
  };

  const idxAndroidNs = ensureString('http://schemas.android.com/apk/res/android');
  const idxUsesPermission = ensureString('uses-permission');
  const idxPostNotif = ensureString('android.permission.POST_NOTIFICATIONS');
  const idxQueries = ensureString('queries');
  const idxIntent = ensureString('intent');
  const idxAction = ensureString('action');
  const idxData = ensureString('data');
  const idxViewAction = ensureString('android.intent.action.VIEW');
  const idxHttpsScheme = ensureString('https');
  const idxHttpScheme = ensureString('http');
  const idxUsesLibrary = ensureString('uses-library');
  const idxApacheLegacy = ensureString('org.apache.http.legacy');

  const idxAttrEnabled = nextResIds.indexOf(ATTR_ENABLED);
  const idxAttrExported = nextResIds.indexOf(ATTR_EXPORTED);
  const idxAttrName = nextResIds.indexOf(ATTR_NAME);
  const idxAttrValue = nextResIds.indexOf(ATTR_VALUE);
  const idxAttrScheme = nextResIds.indexOf(ATTR_SCHEME);
  const idxAttrScreenOrientation = nextResIds.indexOf(ATTR_SCREEN_ORIENTATION);
  const idxAttrConfigChanges = nextResIds.indexOf(ATTR_CONFIG_CHANGES);
  const idxAttrResizeable = nextResIds.indexOf(ATTR_RESIZEABLE);
  const idxAttrRequired = nextResIds.indexOf(ATTR_REQUIRED);
  const idxAttrCleartext = nextResIds.indexOf(ATTR_USES_CLEARTEXT_TRAFFIC);
  const idxAttrResizeableActivity = nextResIds.indexOf(ATTR_RESIZEABLE_ACTIVITY);
  if (
    idxAttrEnabled === -1 ||
    idxAttrExported === -1 ||
    idxAttrName === -1 ||
    idxAttrScheme === -1 ||
    idxAttrResizeable === -1 ||
    idxAttrRequired === -1 ||
    idxAttrCleartext === -1 ||
    idxAttrResizeableActivity === -1
  ) {
    throw new Error('manifestPatcher: failed to resolve required resource attribute indices');
  }

  const remappedChunks = parsed.xmlChunks.map((c) =>
    remapXmlChunkStringRefs(c, oldResCount, insertCount),
  );

  // Identify every <activity>, <activity-alias>, <service>, or <receiver> chunk that encloses an <intent-filter>.
  const intentFilteredComponentChunkIndices = new Set<number>();
  const openComponentStack: Array<{ tag: string; chunkIndex: number }> = [];
  for (let i = 0; i < remappedChunks.length; i++) {
    const c = remappedChunks[i];
    const cDv = viewOf(c);
    const cType = cDv.getUint16(0, true);
    if (cType === CHUNK_XML_START_ELEMENT) {
      const tag = strings[cDv.getInt32(20, true)] ?? '';
      if (COMPONENT_TAGS.has(tag)) {
        openComponentStack.push({ tag, chunkIndex: i });
      } else if (tag === 'intent-filter' && openComponentStack.length > 0) {
        intentFilteredComponentChunkIndices.add(
          openComponentStack[openComponentStack.length - 1].chunkIndex,
        );
      }
    } else if (cType === CHUNK_XML_END_ELEMENT) {
      const tag = strings[cDv.getInt32(20, true)] ?? '';
      if (
        COMPONENT_TAGS.has(tag) &&
        openComponentStack.length > 0 &&
        openComponentStack[openComponentStack.length - 1].tag === tag
      ) {
        openComponentStack.pop();
      }
    }
  }

  let patchedMinSdk = false;
  let patchedTargetSdk = false;
  let insertedPostNotif = false;
  let patchedSupportsScreens = false;
  let patchedApplication = false;
  let patchedMainActivity = false;
  let disabledInstabugReceiver = false;

  const outChunks: Uint8Array[] = [];
  for (let chunkIdx = 0; chunkIdx < remappedChunks.length; chunkIdx++) {
    let chunk = remappedChunks[chunkIdx];
    const dv = viewOf(chunk);
    const type = dv.getUint16(0, true);

    if (type === CHUNK_XML_START_ELEMENT) {
      const elemName = strings[dv.getInt32(20, true)] ?? '';

      if (elemName === 'uses-sdk') {
        const attrStart = dv.getUint16(24, true);
        const attrSize = dv.getUint16(26, true);
        const attrCount = dv.getUint16(28, true);
        const base = dv.getUint16(2, true) + attrStart;
        for (let k = 0; k < attrCount; k++) {
          const aOff = base + k * attrSize;
          const attrNameIdx = dv.getInt32(aOff + 4, true);
          const resId = attrNameIdx >= 0 && attrNameIdx < nextResIds.length ? nextResIds[attrNameIdx] : 0;
          if (resId === ATTR_MIN_SDK_VERSION) {
            dv.setUint8(aOff + 15, TYPE_INT_DEC);
            dv.setInt32(aOff + 16, 21, true);
            patchedMinSdk = true;
          } else if (resId === ATTR_TARGET_SDK_VERSION) {
            dv.setUint8(aOff + 15, TYPE_INT_DEC);
            dv.setInt32(aOff + 16, 34, true);
            patchedTargetSdk = true;
          }
        }
        outChunks.push(chunk);
        continue;
      }

      if (elemName === 'supports-screens') {
        const lineNumber = dv.getUint32(8, true);
        const comment = dv.getInt32(12, true);
        const ns = dv.getInt32(16, true);
        const nameIdx = dv.getInt32(20, true);
        const attrs = readElementAttrs(chunk).filter((a) => a.nameIdx !== idxAttrResizeable);
        attrs.push({
          ns: idxAndroidNs,
          nameIdx: idxAttrResizeable,
          rawValue: -1,
          dataType: TYPE_INT_BOOLEAN,
          data: -1,
        });
        chunk = makeStartElementChunk({
          lineNumber,
          comment,
          ns,
          nameIdx,
          attrs,
          resIds: nextResIds,
        });
        outChunks.push(chunk);
        patchedSupportsScreens = true;
        continue;
      }

      if (elemName === 'application') {
        const lineNumber = dv.getUint32(8, true);
        const comment = dv.getInt32(12, true);
        const ns = dv.getInt32(16, true);
        const nameIdx = dv.getInt32(20, true);
        const attrs = readElementAttrs(chunk).filter(
          (a) => a.nameIdx !== idxAttrCleartext && a.nameIdx !== idxAttrResizeableActivity,
        );
        attrs.push(
          {
            ns: idxAndroidNs,
            nameIdx: idxAttrCleartext,
            rawValue: -1,
            dataType: TYPE_INT_BOOLEAN,
            data: -1,
          },
          {
            ns: idxAndroidNs,
            nameIdx: idxAttrResizeableActivity,
            rawValue: -1,
            dataType: TYPE_INT_BOOLEAN,
            data: -1,
          },
        );

        chunk = makeStartElementChunk({
          lineNumber,
          comment,
          ns,
          nameIdx,
          attrs,
          resIds: nextResIds,
        });
        outChunks.push(chunk);

        outChunks.push(
          makeStartElementChunk({
            lineNumber: lineNumber + 1,
            nameIdx: idxUsesLibrary,
            attrs: [
              {
                ns: idxAndroidNs,
                nameIdx: idxAttrName,
                rawValue: idxApacheLegacy,
                dataType: TYPE_STRING,
                data: idxApacheLegacy,
              },
              {
                ns: idxAndroidNs,
                nameIdx: idxAttrRequired,
                rawValue: -1,
                dataType: TYPE_INT_BOOLEAN,
                data: 0,
              },
            ],
            resIds: nextResIds,
          }),
          makeEndElementChunk({
            lineNumber: lineNumber + 1,
            nameIdx: idxUsesLibrary,
          }),
        );
        patchedApplication = true;
        continue;
      }

      if (COMPONENT_TAGS.has(elemName)) {
        const attrs = readElementAttrs(chunk);
        const nameAttr = attrs.find((a) => a.nameIdx === idxAttrName);
        const compClass =
          nameAttr && nameAttr.dataType === TYPE_STRING ? strings[nameAttr.data] : '';
        const hasIntentFilter = intentFilteredComponentChunkIndices.has(chunkIdx);
        const isMainActivity = elemName === 'activity' && compClass === MAIN_ACTIVITY_CLASS;
        const shouldDisable = DISABLED_COMPONENT_CLASSES.has(compClass);
        const hasExportedAttr = attrs.some((a) => a.nameIdx === idxAttrExported);

        if (isMainActivity || shouldDisable || (hasIntentFilter && !hasExportedAttr)) {
          const lineNumber = dv.getUint32(8, true);
          const comment = dv.getInt32(12, true);
          const ns = dv.getInt32(16, true);
          const nameIdx = dv.getInt32(20, true);
          let nextAttrs = [...attrs];

          if (isMainActivity) {
            if (idxAttrScreenOrientation !== -1) {
              nextAttrs = nextAttrs.filter((a) => a.nameIdx !== idxAttrScreenOrientation);
            }
            nextAttrs = nextAttrs.map((a) =>
              idxAttrConfigChanges !== -1 && a.nameIdx === idxAttrConfigChanges
                ? { ...a, data: a.data | 0x0080 | 0x0100 | 0x0400 | 0x0800 }
                : a,
            );
            nextAttrs = nextAttrs.filter((a) => a.nameIdx !== idxAttrExported);
            nextAttrs.push({
              ns: idxAndroidNs,
              nameIdx: idxAttrExported,
              rawValue: -1,
              dataType: TYPE_INT_BOOLEAN,
              data: -1,
            });
            patchedMainActivity = true;
          } else {
            if (shouldDisable) {
              nextAttrs = nextAttrs.filter((a) => a.nameIdx !== idxAttrEnabled);
              nextAttrs.push({
                ns: idxAndroidNs,
                nameIdx: idxAttrEnabled,
                rawValue: -1,
                dataType: TYPE_INT_BOOLEAN,
                data: 0,
              });
              if (compClass === INSTABUG_RECEIVER_CLASS) {
                disabledInstabugReceiver = true;
              }
            }
            if (shouldDisable || (hasIntentFilter && !hasExportedAttr)) {
              nextAttrs = nextAttrs.filter((a) => a.nameIdx !== idxAttrExported);
              nextAttrs.push({
                ns: idxAndroidNs,
                nameIdx: idxAttrExported,
                rawValue: -1,
                dataType: TYPE_INT_BOOLEAN,
                data: 0,
              });
            }
          }

          chunk = makeStartElementChunk({
            lineNumber,
            comment,
            ns,
            nameIdx,
            attrs: nextAttrs,
            resIds: nextResIds,
          });
          outChunks.push(chunk);
          continue;
        }
      }

      if (elemName === 'meta-data' && idxAttrValue !== -1) {
        const attrs = readElementAttrs(chunk);
        const nameAttr = attrs.find((a) => a.nameIdx === idxAttrName);
        const metaName =
          nameAttr && nameAttr.dataType === TYPE_STRING ? strings[nameAttr.data] : '';
        if (metaName === 'android.max_aspect') {
          const lineNumber = dv.getUint32(8, true);
          const comment = dv.getInt32(12, true);
          const ns = dv.getInt32(16, true);
          const nameIdx = dv.getInt32(20, true);
          const nextAttrs = attrs.filter((a) => a.nameIdx !== idxAttrValue);
          nextAttrs.push({
            ns: idxAndroidNs,
            nameIdx: idxAttrValue,
            rawValue: -1,
            dataType: TYPE_FLOAT,
            data: FLOAT_3_0_BITS,
          });
          chunk = makeStartElementChunk({
            lineNumber,
            comment,
            ns,
            nameIdx,
            attrs: nextAttrs,
            resIds: nextResIds,
          });
          outChunks.push(chunk);
          continue;
        }
      }
    }

    outChunks.push(chunk);

    if (type === CHUNK_XML_END_ELEMENT && !insertedPostNotif) {
      const elemName = strings[dv.getInt32(20, true)] ?? '';
      if (elemName === 'uses-sdk') {
        const lineNumber = dv.getUint32(8, true) + 1;
        const makeSchemeQueryIntent = (schemeStrIdx: number): Uint8Array[] => [
          makeStartElementChunk({
            lineNumber,
            nameIdx: idxIntent,
            attrs: [],
            resIds: nextResIds,
          }),
          makeStartElementChunk({
            lineNumber,
            nameIdx: idxAction,
            attrs: [
              {
                ns: idxAndroidNs,
                nameIdx: idxAttrName,
                rawValue: idxViewAction,
                dataType: TYPE_STRING,
                data: idxViewAction,
              },
            ],
            resIds: nextResIds,
          }),
          makeEndElementChunk({
            lineNumber,
            nameIdx: idxAction,
          }),
          makeStartElementChunk({
            lineNumber,
            nameIdx: idxData,
            attrs: [
              {
                ns: idxAndroidNs,
                nameIdx: idxAttrScheme,
                rawValue: schemeStrIdx,
                dataType: TYPE_STRING,
                data: schemeStrIdx,
              },
            ],
            resIds: nextResIds,
          }),
          makeEndElementChunk({
            lineNumber,
            nameIdx: idxData,
          }),
          makeEndElementChunk({
            lineNumber,
            nameIdx: idxIntent,
          }),
        ];

        outChunks.push(
          makeStartElementChunk({
            lineNumber,
            nameIdx: idxUsesPermission,
            attrs: [
              {
                ns: idxAndroidNs,
                nameIdx: idxAttrName,
                rawValue: idxPostNotif,
                dataType: TYPE_STRING,
                data: idxPostNotif,
              },
            ],
            resIds: nextResIds,
          }),
          makeEndElementChunk({
            lineNumber,
            nameIdx: idxUsesPermission,
          }),
          makeStartElementChunk({
            lineNumber,
            nameIdx: idxQueries,
            attrs: [],
            resIds: nextResIds,
          }),
          ...makeSchemeQueryIntent(idxHttpsScheme),
          ...makeSchemeQueryIntent(idxHttpScheme),
          makeEndElementChunk({
            lineNumber,
            nameIdx: idxQueries,
          }),
        );
        insertedPostNotif = true;
      }
    }
  }

  if (!patchedMinSdk) throw new Error('manifestPatcher: minSdkVersion attribute not found');
  if (!patchedTargetSdk) throw new Error('manifestPatcher: targetSdkVersion attribute not found');
  if (!insertedPostNotif) throw new Error('manifestPatcher: </uses-sdk> element not found');
  if (!patchedSupportsScreens) throw new Error('manifestPatcher: <supports-screens> element not found');
  if (!patchedApplication) throw new Error('manifestPatcher: <application> element not found');
  if (!patchedMainActivity) throw new Error(`manifestPatcher: activity "${MAIN_ACTIVITY_CLASS}" not found`);
  if (!disabledInstabugReceiver) {
    throw new Error(`manifestPatcher: receiver "${INSTABUG_RECEIVER_CLASS}" not found`);
  }

  const poolBuf = buildStringPool(strings, parsed.stringFlags);
  const resMapBuf = buildResourceMap(nextResIds);
  const bodyBuf = concatUint8([poolBuf, resMapBuf, ...outChunks]);

  const header = new Uint8Array(8);
  const hdrDv = viewOf(header);
  hdrDv.setUint16(0, CHUNK_XML_TREE, true);
  hdrDv.setUint16(2, 8, true);
  hdrDv.setUint32(4, 8 + bodyBuf.length, true);

  return concatUint8([header, bodyBuf]);
}
