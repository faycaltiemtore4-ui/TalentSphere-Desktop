// Pure-JS ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level L, Versions 1..9 & 11 — up to 321 UTF-8 bytes)
// Zero external dependencies — ready for React Native / Expo Go.

const VERSION_SPEC = [
  null,
  { size: 21, dataBytes: 19, eccBytes: 7, align: [] },
  { size: 25, dataBytes: 34, eccBytes: 10, align: [6, 18] },
  { size: 29, dataBytes: 55, eccBytes: 15, align: [6, 22] },
  { size: 33, dataBytes: 80, eccBytes: 20, align: [6, 26] },
  { size: 37, dataBytes: 108, eccBytes: 26, align: [6, 30] },
  { size: 41, dataBytes: 136, eccBytes: 18, blocks: 2, align: [6, 34] }, // 2 x (68 + 18)
  { size: 45, dataBytes: 156, eccBytes: 20, blocks: 2, align: [6, 22, 38] }, // 2 x (78 + 20)
  { size: 49, dataBytes: 194, eccBytes: 24, blocks: 2, align: [6, 24, 42] }, // 2 x (97 + 24)
  { size: 53, dataBytes: 232, eccBytes: 30, blocks: 2, align: [6, 26, 46] }, // 2 x (116 + 30)
  null, // skip uneven-block v10 -> jump straight to v11 (324 bytes)
  { size: 61, dataBytes: 324, eccBytes: 20, blocks: 4, align: [6, 30, 54], verNum: 11 }, // 4 x (81 + 20)
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, eccLen) {
  const gen = rsGeneratorPoly(eccLen);
  const res = new Uint8Array(data.length + eccLen);
  res.set(data, 0);
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return Array.from(res.slice(data.length));
}

function encodeUtf8Bytes(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return bytes;
}

function buildCodewords(bytes) {
  let version = 1;
  while (version < VERSION_SPEC.length) {
    const candidate = VERSION_SPEC[version];
    if (candidate) {
      const overheadBytes = version >= 10 ? 3 : 2;
      if (bytes.length + overheadBytes <= candidate.dataBytes) break;
    }
    version += 1;
  }
<<<<<<< HEAD
  if (version >= VERSION_SPEC.length || !VERSION_SPEC[version]) {
=======
  if (version >= VERSION_SPEC.length) {
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
    throw new Error('Contenu trop long pour le QR Code');
  }
  const spec = VERSION_SPEC[version];
  const verNum = spec.verNum || version;
  const charCountBits = verNum >= 10 ? 16 : 8;
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
<<<<<<< HEAD
  pushBits(bytes.length, charCountBits);
=======
  pushBits(bytes.length, 8);
>>>>>>> 16878ac5913ee802df898e417e3615c61007617c
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8);
  }
  const capacityBits = spec.dataBytes * 8;
  const termLen = Math.min(4, capacityBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  const pads = [0xec, 0x11];
  let pi = 0;
  while (data.length < spec.dataBytes) {
    data.push(pads[pi % 2]);
    pi += 1;
  }

  const blocks = spec.blocks || 1;
  const perBlock = spec.dataBytes / blocks;
  const dataBlocks = [];
  const eccBlocks = [];
  for (let b = 0; b < blocks; b += 1) {
    const slice = data.slice(b * perBlock, (b + 1) * perBlock);
    dataBlocks.push(slice);
    eccBlocks.push(rsComputeEcc(slice, spec.eccBytes));
  }

  const finalBytes = [];
  for (let i = 0; i < perBlock; i += 1) {
    for (let b = 0; b < blocks; b += 1) finalBytes.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.eccBytes; i += 1) {
    for (let b = 0; b < blocks; b += 1) finalBytes.push(eccBlocks[b][i]);
  }

  return { version: verNum, spec, finalBytes };
}

function getVersionBits(version) {
  let rem = version << 12;
  const gen = 0b1111100100101;
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >> i) & 1) rem ^= gen << (i - 12);
  }
  return (version << 12) | rem;
}

function makeBaseMatrix(version, spec) {
  const n = spec.size;
  const grid = Array.from({ length: n }, () => new Array(n).fill(null));
  const reserved = Array.from({ length: n }, () => new Array(n).fill(false));

  const setFixed = (r, c, val) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      grid[r][c] = Boolean(val);
      reserved[r][c] = true;
    }
  };

  const drawFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          setFixed(rr, cc, false);
        } else {
          const on =
            r === 0 ||
            r === 6 ||
            c === 0 ||
            c === 6 ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4);
          setFixed(rr, cc, on);
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  if (spec.align.length > 0) {
    for (let i = 0; i < spec.align.length; i += 1) {
      for (let j = 0; j < spec.align.length; j += 1) {
        const ar = spec.align[i];
        const ac = spec.align[j];
        if (reserved[ar][ac]) continue;
        for (let dr = -2; dr <= 2; dr += 1) {
          for (let dc = -2; dc <= 2; dc += 1) {
            const on = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
            setFixed(ar + dr, ac + dc, on);
          }
        }
      }
    }
  }

  for (let i = 8; i < n - 8; i += 1) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  setFixed(4 * version + 9, 8, true);

  // Reserve format info cells
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][n - 1 - i] = true;
    if (i < 7) reserved[n - 1 - i][8] = true;
  }

  // Version info cells for Version >= 7
  if (version >= 7) {
    const vBits = getVersionBits(version);
    for (let i = 0; i < 18; i += 1) {
      const bit = ((vBits >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = n - 11 + (i % 3);
      setFixed(a, b, bit);
      setFixed(b, a, bit);
    }
  }

  return { grid, reserved, n };
}

function getFormatBits(maskIdx) {
  // ECC Level L = 01
  const data = (0b01 << 3) | (maskIdx & 7);
  let rem = data << 10;
  const gen = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= gen << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function applyMaskAndFormat(base, bytes, maskIdx) {
  const n = base.n;
  const mat = base.grid.map((row) => row.slice());
  const res = base.reserved;

  const maskFn = (r, c) => {
    switch (maskIdx) {
      case 0:
        return (r + c) % 2 === 0;
      case 1:
        return r % 2 === 0;
      case 2:
        return c % 3 === 0;
      case 3:
        return (r + c) % 3 === 0;
      case 4:
        return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5:
        return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6:
        return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default:
        return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  let bitIdx = 0;
  const totalBits = bytes.length * 8;
  let dir = -1;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    let row = dir === -1 ? n - 1 : 0;
    while (row >= 0 && row < n) {
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (!res[row][c]) {
          let bit = false;
          if (bitIdx < totalBits) {
            bit = ((bytes[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx += 1;
          }
          mat[row][c] = maskFn(row, c) ? !bit : bit;
        }
      }
      row += dir;
    }
    dir *= -1;
  }

  const fmt = getFormatBits(maskIdx);
  for (let i = 0; i < 15; i += 1) {
    const bit = ((fmt >> i) & 1) === 1;
    if (i < 6) mat[i][8] = bit;
    else if (i < 8) mat[i + 1][8] = bit;
    else mat[n - 15 + i][8] = bit;

    if (i < 8) mat[8][n - 1 - i] = bit;
    else if (i < 9) mat[8][15 - i] = bit;
    else mat[8][14 - i] = bit;
  }

  return mat;
}

function penaltyScore(mat) {
  const n = mat.length;
  let score = 0;
  for (let r = 0; r < n; r += 1) {
    let run = 1;
    for (let c = 1; c < n; c += 1) {
      if (mat[r][c] === mat[r][c - 1]) {
        run += 1;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }
  for (let c = 0; c < n; c += 1) {
    let run = 1;
    for (let r = 1; r < n; r += 1) {
      if (mat[r][c] === mat[r - 1][c]) {
        run += 1;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = mat[r][c];
      if (mat[r][c + 1] === v && mat[r + 1][c] === v && mat[r + 1][c + 1] === v) {
        score += 3;
      }
    }
  }
  return score;
}

export function generateQrMatrix(text) {
  const bytes = encodeUtf8Bytes(String(text || 'TSQR'));
  const { version, spec, finalBytes } = buildCodewords(bytes);
  const base = makeBaseMatrix(version, spec);
  let bestMat = null;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m += 1) {
    const candidate = applyMaskAndFormat(base, finalBytes, m);
    const sc = penaltyScore(candidate);
    if (sc < bestScore) {
      bestScore = sc;
      bestMat = candidate;
    }
  }
  return bestMat;
}
