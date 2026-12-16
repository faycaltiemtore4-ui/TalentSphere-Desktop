// Pure-JS, zero-dependency .xlsx (OOXML ZIP) & CSV/TSV reader/writer
// Compatible with React Native (Hermes), Web, and Node without vulnerable `xlsx` package.

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes) {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += B64_CHARS[(triple >> 18) & 63];
    out += B64_CHARS[(triple >> 12) & 63];
    out += i + 1 < len ? B64_CHARS[(triple >> 6) & 63] : '=';
    out += i + 2 < len ? B64_CHARS[triple & 63] : '=';
  }
  return out;
}

export function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;
  const out = new Uint8Array(((len * 3) >> 2) - pad);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const c1 = B64_CHARS.indexOf(clean[i]);
    const c2 = B64_CHARS.indexOf(clean[i + 1]);
    const c3 = clean[i + 2] === '=' ? 0 : B64_CHARS.indexOf(clean[i + 2]);
    const c4 = clean[i + 3] === '=' ? 0 : B64_CHARS.indexOf(clean[i + 3]);
    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (p < out.length) out[p++] = (triple >> 16) & 0xff;
    if (p < out.length) out[p++] = (triple >> 8) & 0xff;
    if (p < out.length) out[p++] = triple & 0xff;
  }
  return out;
}

function utf8Encode(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const s = unescape(encodeURIComponent(String(str)));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function utf8Decode(bytes) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  try {
    return decodeURIComponent(escape(s));
  } catch {
    return s;
  }
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function u16LE(v) {
  return [v & 0xff, (v >>> 8) & 0xff];
}

function u32LE(v) {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}

function readU16LE(b, o) {
  return b[o] | (b[o + 1] << 8);
}

function readU32LE(b, o) {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

function createZipStore(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = utf8Encode(entry.name);
    const data = entry.data instanceof Uint8Array ? entry.data : utf8Encode(entry.data);
    const crc = crc32(data);
    const size = data.length;

    const localHeader = new Uint8Array([
      ...u32LE(0x04034b50),
      ...u16LE(20),
      ...u16LE(0x0800), // UTF-8 filename flag
      ...u16LE(0), // STORE
      ...u16LE(0),
      ...u16LE(0),
      ...u32LE(crc),
      ...u32LE(size),
      ...u32LE(size),
      ...u16LE(nameBytes.length),
      ...u16LE(0),
      ...nameBytes,
    ]);

    localChunks.push(localHeader, data);

    const centralHeader = new Uint8Array([
      ...u32LE(0x02014b50),
      ...u16LE(20),
      ...u16LE(20),
      ...u16LE(0x0800),
      ...u16LE(0),
      ...u16LE(0),
      ...u16LE(0),
      ...u32LE(crc),
      ...u32LE(size),
      ...u32LE(size),
      ...u16LE(nameBytes.length),
      ...u16LE(0),
      ...u16LE(0),
      ...u16LE(0),
      ...u16LE(0),
      ...u32LE(0),
      ...u32LE(offset),
      ...nameBytes,
    ]);
    centralChunks.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const c of centralChunks) centralSize += c.length;

  const eocd = new Uint8Array([
    ...u32LE(0x06054b50),
    ...u16LE(0),
    ...u16LE(0),
    ...u16LE(entries.length),
    ...u16LE(entries.length),
    ...u32LE(centralSize),
    ...u32LE(offset),
    ...u16LE(0),
  ]);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of localChunks) {
    out.set(c, pos);
    pos += c.length;
  }
  for (const c of centralChunks) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(eocd, pos);
  return out;
}

function escapeXml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

function unescapeXml(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

function colLetter(colIdx) {
  let n = colIdx + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function colIndexFromRef(ref) {
  const m = String(ref || '').match(/^([A-Z]+)\d+$/i);
  if (!m) return -1;
  const letters = m[1].toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

function buildWorksheetXml(rows = [], colWidths = []) {
  const colsXml =
    colWidths.length > 0
      ? `<cols>${colWidths
          .map(
            (w, idx) =>
              `<col min="${idx + 1}" max="${idx + 1}" width="${Math.min(44, Math.max(10, w))}" customWidth="1"/>`
          )
          .join('')}</cols>`
      : '';

  const rowsXml = rows
    .map((row, rIdx) => {
      const cells = (Array.isArray(row) ? row : [])
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rIdx + 1}`;
          const styleAttr = rIdx === 0 ? ' s="1"' : '';
          if (val === null || val === undefined || val === '') {
            return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t></t></is></c>`;
          }
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
          }
          if (typeof val === 'boolean') {
            return `<c r="${ref}"${styleAttr} t="b"><v>${val ? 1 : 0}</v></c>`;
          }
          const txt = String(val);
          const spacePreserve = /^\s|\s$/.test(txt) ? ' xml:space="preserve"' : '';
          return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t${spacePreserve}>${escapeXml(txt)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cells}</row>`;
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>'
  );
}

export function buildXlsxBase64(sheets = []) {
  const safeSheets = (sheets.length ? sheets : [{ name: 'Rapport', rows: [] }]).map((sh, idx) => ({
    name:
      String(sh?.name || `Feuille_${idx + 1}`)
        .replace(/[\\/*?:[\]]/g, ' ')
        .trim()
        .slice(0, 31) || `Feuille_${idx + 1}`,
    rows: Array.isArray(sh?.rows) ? sh.rows : [],
    colWidths: Array.isArray(sh?.colWidths) ? sh.colWidths : [],
  }));

  const sheetOverrides = safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheetOverrides +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${safeSheets
      .map(
        (sh, i) =>
          `<sheet name="${escapeXml(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
      )
      .join('')}</sheets>` +
    '</workbook>';

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    safeSheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      )
      .join('') +
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF1E6FEB"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

  const entries = [
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    { name: 'xl/styles.xml', data: stylesXml },
    ...safeSheets.map((sh, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: buildWorksheetXml(sh.rows, sh.colWidths),
    })),
  ];

  return bytesToBase64(createZipStore(entries));
}

// --- Minimal RFC-1951 DEFLATE decompressor for reading compressed .xlsx entries ---
const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function buildHuffman(lengths) {
  let maxLen = 0;
  for (let i = 0; i < lengths.length; i++) if (lengths[i] > maxLen) maxLen = lengths[i];
  if (maxLen === 0) return { maxLen: 0, table: new Int32Array(0) };
  const counts = new Int32Array(maxLen + 1);
  for (let i = 0; i < lengths.length; i++) if (lengths[i]) counts[lengths[i]]++;
  const nextCode = new Int32Array(maxLen + 1);
  let code = 0;
  for (let bits = 1; bits <= maxLen; bits++) {
    code = (code + counts[bits - 1]) << 1;
    nextCode[bits] = code;
  }
  const table = new Int32Array(1 << maxLen).fill(-1);
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (!len) continue;
    const c = nextCode[len]++;
    let rev = 0;
    for (let b = 0; b < len; b++) rev = (rev << 1) | ((c >> b) & 1);
    const step = 1 << len;
    const packed = (len << 16) | sym;
    for (let idx = rev; idx < table.length; idx += step) {
      table[idx] = packed;
    }
  }
  return { maxLen, table };
}

const FIXED_LIT = (() => {
  const l = new Uint8Array(288);
  for (let i = 0; i <= 143; i++) l[i] = 8;
  for (let i = 144; i <= 255; i++) l[i] = 9;
  for (let i = 256; i <= 279; i++) l[i] = 7;
  for (let i = 280; i <= 287; i++) l[i] = 8;
  return buildHuffman(l);
})();

const FIXED_DIST = (() => {
  const l = new Uint8Array(32).fill(5);
  return buildHuffman(l);
})();

function inflateRaw(src) {
  let bitPos = 0;
  const totalBits = src.length * 8;

  const ensureBits = (n) => {
    if (bitPos + n > totalBits) throw new Error('Flux compressé tronqué');
  };

  const readBits = (n) => {
    ensureBits(n);
    let val = 0;
    for (let i = 0; i < n; i++) {
      const byteIdx = bitPos >> 3;
      const bitIdx = bitPos & 7;
      val |= ((src[byteIdx] >> bitIdx) & 1) << i;
      bitPos++;
    }
    return val;
  };

  const decodeSym = (huff) => {
    const mask = (1 << huff.maxLen) - 1;
    let peek = 0;
    for (let i = 0; i < huff.maxLen; i++) {
      const bp = bitPos + i;
      if (bp >= totalBits) break;
      peek |= ((src[bp >> 3] >> (bp & 7)) & 1) << i;
    }
    const packed = huff.table[peek & mask];
    if (packed < 0) throw new Error('Table Huffman invalide');
    const len = packed >>> 16;
    bitPos += len;
    return packed & 0xffff;
  };

  const out = [];
  let bfinal = 0;
  while (!bfinal) {
    bfinal = readBits(1);
    const btype = readBits(2);
    if (btype === 0) {
      bitPos = (bitPos + 7) & ~7;
      const bytePos = bitPos >> 3;
      const len = readU16LE(src, bytePos);
      const nlen = readU16LE(src, bytePos + 2);
      if ((len ^ 0xffff) !== nlen) throw new Error('Bloc DEFLATE non valide');
      const start = bytePos + 4;
      for (let i = 0; i < len; i++) out.push(src[start + i]);
      bitPos = (start + len) * 8;
    } else if (btype === 1 || btype === 2) {
      let litHuff = FIXED_LIT;
      let distHuff = FIXED_DIST;
      if (btype === 2) {
        const hlit = readBits(5) + 257;
        const hdist = readBits(5) + 1;
        const hclen = readBits(4) + 4;
        const clLens = new Uint8Array(19);
        for (let i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = readBits(3);
        const clHuff = buildHuffman(clLens);
        const lens = new Uint8Array(hlit + hdist);
        let idx = 0;
        while (idx < lens.length) {
          const sym = decodeSym(clHuff);
          if (sym < 16) {
            lens[idx++] = sym;
          } else {
            let repeat = 0;
            let val = 0;
            if (sym === 16) {
              val = idx > 0 ? lens[idx - 1] : 0;
              repeat = 3 + readBits(2);
            } else if (sym === 17) {
              repeat = 3 + readBits(3);
            } else {
              repeat = 11 + readBits(7);
            }
            for (let r = 0; r < repeat && idx < lens.length; r++) lens[idx++] = val;
          }
        }
        litHuff = buildHuffman(lens.subarray(0, hlit));
        distHuff = buildHuffman(lens.subarray(hlit));
      }
      while (true) {
        const sym = decodeSym(litHuff);
        if (sym === 256) break;
        if (sym < 256) {
          out.push(sym);
        } else {
          const lIdx = sym - 257;
          const length = LEN_BASE[lIdx] + readBits(LEN_EXTRA[lIdx]);
          const dIdx = decodeSym(distHuff);
          const dist = DIST_BASE[dIdx] + readBits(DIST_EXTRA[dIdx]);
          for (let i = 0; i < length; i++) {
            out.push(out[out.length - dist]);
          }
        }
      }
    } else {
      throw new Error('Type DEFLATE inconnu');
    }
  }
  return new Uint8Array(out);
}

function readZipFiles(zipBytes) {
  let eocdOffset = -1;
  for (let i = zipBytes.length - 22; i >= Math.max(0, zipBytes.length - 65557); i--) {
    if (readU32LE(zipBytes, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Archive .xlsx invalide');

  const totalEntries = readU16LE(zipBytes, eocdOffset + 10);
  let cdOffset = readU32LE(zipBytes, eocdOffset + 16);
  const files = {};

  for (let i = 0; i < totalEntries; i++) {
    if (readU32LE(zipBytes, cdOffset) !== 0x02014b50) break;
    const method = readU16LE(zipBytes, cdOffset + 10);
    const compSize = readU32LE(zipBytes, cdOffset + 20);
    const nameLen = readU16LE(zipBytes, cdOffset + 28);
    const extraLen = readU16LE(zipBytes, cdOffset + 30);
    const commentLen = readU16LE(zipBytes, cdOffset + 32);
    const localOff = readU32LE(zipBytes, cdOffset + 42);
    const name = utf8Decode(zipBytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));

    const lfNameLen = readU16LE(zipBytes, localOff + 26);
    const lfExtraLen = readU16LE(zipBytes, localOff + 28);
    const dataStart = localOff + 30 + lfNameLen + lfExtraLen;
    const compData = zipBytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      files[name] = compData;
    } else if (method === 8) {
      files[name] = inflateRaw(compData);
    }

    cdOffset += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function parseSharedStrings(xmlText) {
  if (!xmlText) return [];
  const out = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRegex.exec(xmlText)) !== null) {
    const inner = m[1];
    const tParts = [];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRegex.exec(inner)) !== null) {
      tParts.push(unescapeXml(tm[1]));
    }
    out.push(tParts.join(''));
  }
  return out;
}

function parseWorksheetMatrix(xmlText, sharedStrings = []) {
  const matrix = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRegex.exec(xmlText)) !== null) {
    const rowArr = [];
    let autoCol = 0;
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cellRegex.exec(rm[1])) !== null) {
      const attrs = cm[1] || '';
      const body = cm[2] || '';
      const refMatch = attrs.match(/\br="([^"]+)"/);
      const typeMatch = attrs.match(/\bt="([^"]+)"/);
      const colIdx = refMatch ? colIndexFromRef(refMatch[1]) : autoCol;
      const targetIdx = colIdx >= 0 ? colIdx : autoCol;
      autoCol = targetIdx + 1;

      const t = typeMatch ? typeMatch[1] : '';
      let val = '';
      if (t === 'inlineStr') {
        const tParts = [];
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm;
        while ((tm = tRegex.exec(body)) !== null) tParts.push(unescapeXml(tm[1]));
        val = tParts.join('');
      } else {
        const vMatch = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const rawV = vMatch ? unescapeXml(vMatch[1]) : '';
        if (t === 's') {
          const sIdx = Number(rawV);
          val = Number.isInteger(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length ? sharedStrings[sIdx] : '';
        } else if (t === 'b') {
          val = rawV === '1' || rawV === 'true';
        } else if (t === 'str' || t === 'e') {
          val = rawV;
        } else if (rawV !== '' && !Number.isNaN(Number(rawV))) {
          val = Number(rawV);
        } else {
          val = rawV;
        }
      }
      rowArr[targetIdx] = val;
    }
    matrix.push(rowArr);
  }
  return matrix;
}

export function parseXlsxBase64(b64) {
  const bytes = base64ToBytes(b64);
  const files = readZipFiles(bytes);
  const sharedStrings = files['xl/sharedStrings.xml']
    ? parseSharedStrings(utf8Decode(files['xl/sharedStrings.xml']))
    : [];

  const relMap = {};
  if (files['xl/_rels/workbook.xml.rels']) {
    const relsXml = utf8Decode(files['xl/_rels/workbook.xml.rels']);
    const relRegex = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
    let m;
    while ((m = relRegex.exec(relsXml)) !== null) {
      let target = m[2].replace(/^\//, '');
      if (!target.startsWith('xl/')) target = `xl/${target}`;
      relMap[m[1]] = target;
    }
  }

  const sheetNames = [];
  const sheets = {};
  if (files['xl/workbook.xml']) {
    const wbXml = utf8Decode(files['xl/workbook.xml']);
    const shRegex = /<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g;
    let m;
    while ((m = shRegex.exec(wbXml)) !== null) {
      const name = unescapeXml(m[1]);
      const target = relMap[m[2]];
      if (target && files[target]) {
        sheetNames.push(name);
        sheets[name] = parseWorksheetMatrix(utf8Decode(files[target]), sharedStrings);
      }
    }
  }

  if (sheetNames.length === 0) {
    const fallbackKey = Object.keys(files).find((k) => k.startsWith('xl/worksheets/sheet'));
    if (fallbackKey) {
      sheetNames.push('Sheet1');
      sheets.Sheet1 = parseWorksheetMatrix(utf8Decode(files[fallbackKey]), sharedStrings);
    }
  }

  return { sheetNames, sheets };
}

export function excelSerialToIsoDate(serial) {
  if (typeof serial !== 'number' || !Number.isFinite(serial)) return '';
  const utcDays = Math.floor(serial - 25569);
  const dt = new Date(utcDays * 86400 * 1000);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

export function parseDelimitedText(rawText) {
  const txt = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!txt) return [];
  const firstLine = txt.split(/\r?\n/)[0] || '';
  let delimiter = ',';
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  if (tabCount >= semiCount && tabCount >= commaCount && tabCount > 0) delimiter = '\t';
  else if (semiCount >= commaCount && semiCount > 0) delimiter = ';';

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (inQuotes) {
      if (ch === '"' && txt[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && txt[i + 1] === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  rows.push(row);
  return rows;
}
