/**
 * Fontify - SFNT Name Table Rewriter
 * Rewrites a font's SFNT `name` table identity fields to `Roboto` / `Roboto-Regular`
 * so apps that match `/system/fonts/Roboto-Regular.ttf` by its internal family or
 * PostScript name (e.g., ChatGPT chart/K-map renderers) resolve and draw glyphs
 * cleanly using the custom font.
 *
 * Every other SFNT table (`glyf`, `CFF `, `cmap`, `fvar`, `gvar`, `STAT`, `GSUB`,
 * `GPOS`, `OS/2`, `hhea`, `hmtx`, etc.) is preserved byte-for-byte.
 */

const SFNT_TAG_NAME = 'name';
const SFNT_TAG_HEAD = 'head';

const ROBOTO_NAME_OVERRIDES: Record<number, string> = {
  1: 'Roboto',             // Font Family name
  2: 'Regular',            // Font Subfamily name
  3: 'Google:Roboto:2026', // Unique font identifier
  4: 'Roboto',             // Full font name
  6: 'Roboto-Regular',     // PostScript name
  16: 'Roboto',            // Typographic Family name
  17: 'Regular',           // Typographic Subfamily name
};

function isValidSfntSignature(view: DataView): boolean {
  if (view.byteLength < 12) return false;
  const sig = view.getUint32(0, false);
  // TrueType (0x00010000), OpenType/CFF ('OTTO'), Apple TrueType ('true')
  return sig === 0x00010000 || sig === 0x4f54544f || sig === 0x74727565;
}

function readTag(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

function writeTag(bytes: Uint8Array, offset: number, tag: string): void {
  for (let i = 0; i < 4; i++) {
    bytes[offset + i] = tag.charCodeAt(i);
  }
}

function calculateTableChecksum(data: Uint8Array): number {
  const paddedLen = (data.byteLength + 3) & ~3;
  let sum = 0;
  for (let i = 0; i < paddedLen; i += 4) {
    const b0 = i < data.byteLength ? data[i] : 0;
    const b1 = i + 1 < data.byteLength ? data[i + 1] : 0;
    const b2 = i + 2 < data.byteLength ? data[i + 2] : 0;
    const b3 = i + 3 < data.byteLength ? data[i + 3] : 0;
    sum = (sum + (((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

function encodeUtf16Be(str: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(str.length * 2));
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[i * 2] = (code >> 8) & 0xff;
    out[i * 2 + 1] = code & 0xff;
  }
  return out;
}

function encodeAscii(str: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(str.length));
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0x7f;
  }
  return out;
}

function rebuildNameTable(raw: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (raw.byteLength < 6) return null;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const count = view.getUint16(2, false);
  const stringOffset = view.getUint16(4, false);
  const recordsEnd = 6 + count * 12;
  if (recordsEnd > raw.byteLength || stringOffset > raw.byteLength) return null;

  const records: Array<{
    platformID: number;
    encodingID: number;
    languageID: number;
    nameID: number;
    data: Uint8Array<ArrayBuffer>;
  }> = [];

  for (let i = 0; i < count; i++) {
    const recOff = 6 + i * 12;
    const platformID = view.getUint16(recOff, false);
    const encodingID = view.getUint16(recOff + 2, false);
    const languageID = view.getUint16(recOff + 4, false);
    const nameID = view.getUint16(recOff + 6, false);
    const length = view.getUint16(recOff + 8, false);
    const offset = view.getUint16(recOff + 10, false);

    const start = stringOffset + offset;
    const end = start + length;
    if (end > raw.byteLength) return null;

    let entryData = raw.slice(start, end);
    const replacement = ROBOTO_NAME_OVERRIDES[nameID];
    if (replacement !== undefined) {
      if (platformID === 3 || platformID === 0) {
        entryData = encodeUtf16Be(replacement);
      } else if (platformID === 1) {
        entryData = encodeAscii(replacement);
      }
    }

    records.push({ platformID, encodingID, languageID, nameID, data: entryData });
  }

  let totalStorage = 0;
  for (const r of records) {
    totalStorage += r.data.byteLength;
  }

  const headerSize = 6 + records.length * 12;
  const out = new Uint8Array(headerSize + totalStorage);
  const outView = new DataView(out.buffer);
  outView.setUint16(0, 0, false); // format 0
  outView.setUint16(2, records.length, false);
  outView.setUint16(4, headerSize, false);

  let storageCursor = 0;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const recOff = 6 + i * 12;
    outView.setUint16(recOff, r.platformID, false);
    outView.setUint16(recOff + 2, r.encodingID, false);
    outView.setUint16(recOff + 4, r.languageID, false);
    outView.setUint16(recOff + 6, r.nameID, false);
    outView.setUint16(recOff + 8, r.data.byteLength, false);
    outView.setUint16(recOff + 10, storageCursor, false);

    out.set(r.data, headerSize + storageCursor);
    storageCursor += r.data.byteLength;
  }

  return out;
}

/**
 * Returns a copy of `fontBuffer` with its SFNT `name` table identity fields rewritten
 * to `Roboto` / `Roboto-Regular` and SFNT checksums updated.
 * If the buffer is not a valid SFNT font or lacks a `name`/`head` table, returns the
 * original `fontBuffer` unchanged.
 */
export function rewriteFontNameTableToRoboto(fontBuffer: ArrayBuffer): ArrayBuffer {
  if (!fontBuffer || fontBuffer.byteLength < 12) return fontBuffer;

  const srcBytes = new Uint8Array(fontBuffer);
  const srcView = new DataView(fontBuffer);
  if (!isValidSfntSignature(srcView)) return fontBuffer;

  const numTables = srcView.getUint16(4, false);
  const dirEnd = 12 + numTables * 16;
  if (dirEnd > fontBuffer.byteLength) return fontBuffer;

  const tables: Array<{ tag: string; data: Uint8Array }> = [];
  let hasName = false;
  let hasHead = false;

  for (let i = 0; i < numTables; i++) {
    const entryOff = 12 + i * 16;
    const tag = readTag(srcBytes, entryOff);
    const offset = srcView.getUint32(entryOff + 8, false);
    const length = srcView.getUint32(entryOff + 12, false);
    if (offset + length > fontBuffer.byteLength) return fontBuffer;

    let tableData = srcBytes.slice(offset, offset + length);
    if (tag === SFNT_TAG_NAME) {
      const rebuilt = rebuildNameTable(tableData);
      if (!rebuilt) return fontBuffer;
      tableData = rebuilt;
      hasName = true;
    } else if (tag === SFNT_TAG_HEAD) {
      if (tableData.byteLength < 12) return fontBuffer;
      hasHead = true;
    }

    tables.push({ tag, data: tableData });
  }

  if (!hasName || !hasHead) return fontBuffer;

  tables.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

  let bodySize = 0;
  for (const t of tables) {
    bodySize += (t.data.byteLength + 3) & ~3;
  }

  const outBuffer = new ArrayBuffer(12 + tables.length * 16 + bodySize);
  const outBytes = new Uint8Array(outBuffer);
  const outView = new DataView(outBuffer);

  // Preserve original SFNT header (signature + search parameters)
  outBytes.set(srcBytes.subarray(0, 12), 0);

  let dataOffset = 12 + tables.length * 16;
  let headOffset = -1;

  for (let i = 0; i < tables.length; i++) {
    const t = tables[i];
    const entryOff = 12 + i * 16;

    if (t.tag === SFNT_TAG_HEAD) {
      headOffset = dataOffset;
      // Zero checkSumAdjustment before computing head and whole-font checksums
      t.data[8] = 0;
      t.data[9] = 0;
      t.data[10] = 0;
      t.data[11] = 0;
    }

    const checksum = calculateTableChecksum(t.data);
    writeTag(outBytes, entryOff, t.tag);
    outView.setUint32(entryOff + 4, checksum, false);
    outView.setUint32(entryOff + 8, dataOffset, false);
    outView.setUint32(entryOff + 12, t.data.byteLength, false);

    outBytes.set(t.data, dataOffset);
    dataOffset += (t.data.byteLength + 3) & ~3;
  }

  const totalChecksum = calculateTableChecksum(outBytes);
  const checkSumAdjustment = (0xb1b0afba - totalChecksum) >>> 0;
  outView.setUint32(headOffset + 8, checkSumAdjustment, false);

  return outBuffer;
}
