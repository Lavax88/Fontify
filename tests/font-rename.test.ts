import { describe, it, expect } from 'vitest';
import { rewriteFontNameTableToRoboto } from '../src/font/rename';

function calcChecksum(bytes: Uint8Array): number {
  const paddedLen = (bytes.byteLength + 3) & ~3;
  let sum = 0;
  for (let i = 0; i < paddedLen; i += 4) {
    const b0 = i < bytes.byteLength ? bytes[i] : 0;
    const b1 = i + 1 < bytes.byteLength ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.byteLength ? bytes[i + 2] : 0;
    const b3 = i + 3 < bytes.byteLength ? bytes[i + 3] : 0;
    sum = (sum + (((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

function encodeUtf16Be(str: string): Uint8Array {
  const out = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[i * 2] = (code >> 8) & 0xff;
    out[i * 2 + 1] = code & 0xff;
  }
  return out;
}

function encodeAscii(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i);
  return out;
}

function buildMinimalSfnt(nameEntries: Array<{ pid: number; eid: number; lid: number; nid: number; value: string }>, extraTableData?: Uint8Array): ArrayBuffer {
  const storageChunks: Uint8Array[] = nameEntries.map(e =>
    e.pid === 1 ? encodeAscii(e.value) : encodeUtf16Be(e.value)
  );
  const storageLen = storageChunks.reduce((acc, c) => acc + c.byteLength, 0);
  const nameHeaderLen = 6 + nameEntries.length * 12;
  const nameTable = new Uint8Array(nameHeaderLen + storageLen);
  const nameView = new DataView(nameTable.buffer);
  nameView.setUint16(0, 0, false);
  nameView.setUint16(2, nameEntries.length, false);
  nameView.setUint16(4, nameHeaderLen, false);
  let cursor = 0;
  for (let i = 0; i < nameEntries.length; i++) {
    const e = nameEntries[i];
    const chunk = storageChunks[i];
    nameView.setUint16(6 + i * 12, e.pid, false);
    nameView.setUint16(6 + i * 12 + 2, e.eid, false);
    nameView.setUint16(6 + i * 12 + 4, e.lid, false);
    nameView.setUint16(6 + i * 12 + 6, e.nid, false);
    nameView.setUint16(6 + i * 12 + 8, chunk.byteLength, false);
    nameView.setUint16(6 + i * 12 + 10, cursor, false);
    nameTable.set(chunk, nameHeaderLen + cursor);
    cursor += chunk.byteLength;
  }

  const headTable = new Uint8Array(54);
  const tables: Array<{ tag: string; data: Uint8Array }> = [
    { tag: 'head', data: headTable },
    { tag: 'name', data: nameTable },
  ];
  if (extraTableData) {
    tables.push({ tag: 'fvar', data: extraTableData });
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

  const bodyLen = tables.reduce((acc, t) => acc + ((t.data.byteLength + 3) & ~3), 0);
  const out = new ArrayBuffer(12 + tables.length * 16 + bodyLen);
  const outBytes = new Uint8Array(out);
  const view = new DataView(out);
  view.setUint32(0, 0x00010000, false);
  view.setUint16(4, tables.length, false);

  let off = 12 + tables.length * 16;
  let headOff = 0;
  for (let i = 0; i < tables.length; i++) {
    const t = tables[i];
    if (t.tag === 'head') headOff = off;
    const cs = calcChecksum(t.data);
    for (let k = 0; k < 4; k++) outBytes[12 + i * 16 + k] = t.tag.charCodeAt(k);
    view.setUint32(12 + i * 16 + 4, cs, false);
    view.setUint32(12 + i * 16 + 8, off, false);
    view.setUint32(12 + i * 16 + 12, t.data.byteLength, false);
    outBytes.set(t.data, off);
    off += (t.data.byteLength + 3) & ~3;
  }
  const adj = (0xb1b0afba - calcChecksum(outBytes)) >>> 0;
  view.setUint32(headOff + 8, adj, false);
  return out;
}

function readNameRecords(buf: ArrayBuffer): Map<string, string> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  const nt = view.getUint16(4, false);
  let nameOff = 0;
  let nameLen = 0;
  for (let i = 0; i < nt; i++) {
    const tag = String.fromCharCode(bytes[12 + i * 16], bytes[12 + i * 16 + 1], bytes[12 + i * 16 + 2], bytes[12 + i * 16 + 3]);
    if (tag === 'name') {
      nameOff = view.getUint32(12 + i * 16 + 8, false);
      nameLen = view.getUint32(12 + i * 16 + 12, false);
    }
  }
  const nameBytes = bytes.subarray(nameOff, nameOff + nameLen);
  const nv = new DataView(nameBytes.buffer, nameBytes.byteOffset, nameBytes.byteLength);
  const count = nv.getUint16(2, false);
  const strOff = nv.getUint16(4, false);
  const result = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    const pid = nv.getUint16(6 + i * 12, false);
    const nid = nv.getUint16(6 + i * 12 + 6, false);
    const len = nv.getUint16(6 + i * 12 + 8, false);
    const off = nv.getUint16(6 + i * 12 + 10, false);
    const slice = nameBytes.subarray(strOff + off, strOff + off + len);
    let val = '';
    if (pid === 1) {
      val = String.fromCharCode(...slice);
    } else {
      for (let j = 0; j < slice.length; j += 2) {
        val += String.fromCharCode((slice[j] << 8) | slice[j + 1]);
      }
    }
    result.set(`${pid}:${nid}`, val);
  }
  return result;
}

describe('rewriteFontNameTableToRoboto', () => {
  it('rewrites family, full, PostScript, and typographic names to Roboto while preserving other tables and SFNT checksums', () => {
    const fakeFvar = new Uint8Array([0x00, 0x01, 0x00, 0x00, 0xde, 0xad, 0xbe, 0xef]);
    const input = buildMinimalSfnt(
      [
        { pid: 3, eid: 1, lid: 0x0409, nid: 1, value: 'Outfit Thin' },
        { pid: 3, eid: 1, lid: 0x0409, nid: 2, value: 'Regular' },
        { pid: 3, eid: 1, lid: 0x0409, nid: 4, value: 'Outfit Thin Regular' },
        { pid: 3, eid: 1, lid: 0x0409, nid: 6, value: 'OutfitThin-Regular' },
        { pid: 3, eid: 1, lid: 0x0409, nid: 16, value: 'Outfit' },
        { pid: 3, eid: 1, lid: 0x0409, nid: 17, value: 'Thin' },
        { pid: 3, eid: 1, lid: 0x0409, nid: 0, value: 'Copyright Outfit' },
        { pid: 1, eid: 0, lid: 0, nid: 1, value: 'Outfit Thin' },
        { pid: 1, eid: 0, lid: 0, nid: 6, value: 'OutfitThin-Regular' },
      ],
      fakeFvar
    );

    const output = rewriteFontNameTableToRoboto(input);
    const names = readNameRecords(output);

    expect(names.get('3:1')).toBe('Roboto');
    expect(names.get('3:2')).toBe('Regular');
    expect(names.get('3:4')).toBe('Roboto');
    expect(names.get('3:6')).toBe('Roboto-Regular');
    expect(names.get('3:16')).toBe('Roboto');
    expect(names.get('3:17')).toBe('Regular');
    expect(names.get('3:0')).toBe('Copyright Outfit');
    expect(names.get('1:1')).toBe('Roboto');
    expect(names.get('1:6')).toBe('Roboto-Regular');

    // Whole-font SFNT checksum must equal 0xB1B0AFBA
    expect(calcChecksum(new Uint8Array(output))).toBe(0xb1b0afba);

    // Non-name table ('fvar') must be preserved byte-for-byte
    const outBytes = new Uint8Array(output);
    const outView = new DataView(output);
    const numTables = outView.getUint16(4, false);
    let fvarSlice: Uint8Array | null = null;
    for (let i = 0; i < numTables; i++) {
      const tag = String.fromCharCode(outBytes[12 + i * 16], outBytes[12 + i * 16 + 1], outBytes[12 + i * 16 + 2], outBytes[12 + i * 16 + 3]);
      if (tag === 'fvar') {
        const off = outView.getUint32(12 + i * 16 + 8, false);
        const len = outView.getUint32(12 + i * 16 + 12, false);
        fvarSlice = outBytes.subarray(off, off + len);
      }
    }
    expect(fvarSlice).toEqual(fakeFvar);
  });

  it('returns the original buffer untouched for non-SFNT data', () => {
    const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]).buffer;
    expect(rewriteFontNameTableToRoboto(junk)).toBe(junk);
  });
});
