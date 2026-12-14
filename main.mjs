import * as fs from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Words of up to 12 letters pack into exact integer keys:
// key = OFF[len] + base26(word) + 1 (below 2^53) for up to 11 letters,
// plus the 12th letter held beside the key for 12-letter words.
const OFF = [0, 0, 26, 702, 18278, 475254, 12356630, 321272406, 8353082582,
  217180147158, 5646683826130, 146813779479510, 3817154266467286];

function decodeKey(key, len, k2) {
  const baseLen = len < 12 ? len : 11;
  let val = key - 1 - OFF[baseLen];
  const tmp = [];
  for (let j = 0; j < baseLen; j++) {
    const d = val % 26;
    tmp.push(d + 97);
    val = (val - d) / 26;
  }
  let s = '';
  for (let j = baseLen - 1; j >= 0; j--) s += String.fromCharCode(tmp[j]);
  if (len === 12) s += String.fromCharCode(k2 + 96);
  return s;
}

// Table for words longer than 12 letters: 32-bit hash + length,
// always verified by full byte comparison before counting a hit.
function makeLongTable(n) {
  let slots = 4096;
  while (slots * 8 < n && slots < 262144) slots <<= 1;
  return {
    mask: slots - 1,
    hash: new Int32Array(slots),
    start: new Uint32Array(slots),
    len: new Uint32Array(slots),
    count: new Uint32Array(slots),
    distinct: [],
  };
}

function countLong(lt, b, buf, start, i, n) {
  let h = 2166136261 | 0;
  for (let j = start; j < i; j++) h = Math.imul(h ^ b[j], 2654435761);
  let len = i - start;
  while (i < n) {
    const c = b[i];
    if (c < 97 || c > 122) break;
    h = Math.imul(h ^ c, 2654435761);
    len++;
    i++;
  }
  const mask = lt.mask;
  const lCount = lt.count;
  const lLen = lt.len;
  const lHash = lt.hash;
  const lStart = lt.start;
  let idx = (h ^ (h >>> 13)) & mask;
  for (;;) {
    const lc = lCount[idx];
    if (lc === 0) {
      lHash[idx] = h;
      lStart[idx] = start;
      lLen[idx] = len;
      lCount[idx] = 1;
      lt.distinct.push(idx);
      return i;
    }
    if (lLen[idx] === len && lHash[idx] === h) {
      const s0 = lStart[idx];
      let eq = true;
      if (len < 1024) {
        for (let j = len - 1; j >= 0; j--) {
          if (b[s0 + j] !== b[start + j]) { eq = false; break; }
        }
      } else {
        eq = buf.compare(buf, s0, s0 + len, start, start + len) === 0;
      }
      if (eq) {
        lCount[idx] = lc + 1;
        return i;
      }
    }
    idx = (idx + 1) & mask;
  }
}

function countWords(b, buf) {
  const n = b.length;
  const direct = new Uint32Array(18279);
  const directFirst = new Uint8Array(18279);
  const dDirect = [];
  let slots = 8192;
  while (slots * 6 < n && slots < 524288) slots <<= 1;
  let mask = slots - 1;
  let shift = 32 - Math.log2(slots);
  let keys = new Float64Array(slots);
  let counts = new Uint32Array(slots);
  let firsts = new Uint8Array(slots);
  let lens = new Uint8Array(slots);
  let keys2 = new Uint8Array(slots);
  const dSlots = [];
  let lt = null;
  let i = 0;
  while (i < n) {
    let c = b[i];
    while (c < 97 || c > 122) {
      i++;
      if (i >= n) break;
      c = b[i];
    }
    if (i >= n) break;
    const start = i;
    let val = 0;
    let len = 0;
    let k2 = 0;
    while (len < 11) {
      val = val * 26 + (c - 97);
      len++;
      i++;
      c = b[i];
      if (!(c >= 97 && c <= 122)) break;
    }
    if (len === 11 && c >= 97 && c <= 122) {
      // 12th letter: pack it beside the 11-letter key; a 13th means long.
      k2 = c - 96;
      len = 12;
      i++;
      c = b[i];
      if (c >= 97 && c <= 122) {
        if (lt === null) lt = makeLongTable(n);
        i = countLong(lt, b, buf, start, i, n);
        continue;
      }
    }
    const key = OFF[len < 12 ? len : 11] + val + 1;
    if (len <= 3) {
      const nc = direct[key] + 1;
      direct[key] = nc;
      if (nc === 1) { dDirect.push(key); directFirst[key] = b[start] - 97; }
      continue;
    }
    let idx = (Math.imul((key | 0) ^ Math.imul(k2 + 1, 2246822519), 2654435761) >>> shift) & mask;
    for (;;) {
      const k = keys[idx];
      if (k === 0) {
        keys[idx] = key;
        keys2[idx] = k2;
        counts[idx] = 1;
        firsts[idx] = b[start] - 97;
        lens[idx] = len;
        dSlots.push(idx);
        if (dSlots.length * 10 > slots * 9) {
          const nSlots = slots << 1;
          const nMask = nSlots - 1;
          const nKeys = new Float64Array(nSlots);
          const nCounts = new Uint32Array(nSlots);
          const nFirsts = new Uint8Array(nSlots);
          const nLens = new Uint8Array(nSlots);
          const nKeys2 = new Uint8Array(nSlots);
          const nShift = 32 - Math.log2(nSlots);
          for (let t = 0; t < dSlots.length; t++) {
            const o = dSlots[t];
            const kk = keys[o];
            let p = (Math.imul((kk | 0) ^ Math.imul(keys2[o] + 1, 2246822519), 2654435761) >>> nShift) & nMask;
            while (nKeys[p] !== 0) p = (p + 1) & nMask;
            nKeys[p] = kk;
            nKeys2[p] = keys2[o];
            nCounts[p] = counts[o];
            nFirsts[p] = firsts[o];
            nLens[p] = lens[o];
            dSlots[t] = p;
          }
          slots = nSlots; mask = nMask; shift = nShift;
          keys = nKeys; counts = nCounts; firsts = nFirsts; lens = nLens; keys2 = nKeys2;
        }
        break;
      }
      if (k === key && keys2[idx] === k2) {
        counts[idx] = counts[idx] + 1;
        break;
      }
      idx = (idx + 1) & mask;
    }
  }
  return { direct, directFirst, dDirect, keys, keys2, counts, firsts, lens, dSlots, lt };
}

const POW26 = [1, 26, 676, 17576, 456976, 11881376, 308915776, 8031810176,
  208827064576, 5429503678976, 141167095653376];

function packedDigit(val, len, j) {
  const p = POW26[len - 1 - j];
  let q = Math.floor(val / p);
  const r = val - q * p;
  if (r >= p) q++;
  else if (r < 0) q--;
  return q % 26;
}

// Lexicographic (byte-order) comparison of two packed keys with known lengths.
function cmpPacked(keyA, lenA, k2A, keyB, lenB, k2B) {
  if (keyA === keyB && k2A === k2B) return 0;
  const baseA = lenA < 12 ? lenA : 11;
  const baseB = lenB < 12 ? lenB : 11;
  const valA = keyA - 1 - OFF[baseA];
  const valB = keyB - 1 - OFF[baseB];
  const m = lenA < lenB ? lenA : lenB;
  for (let j = 0; j < m; j++) {
    const da = j < 11 ? packedDigit(valA, baseA, j) : k2A - 1;
    const db = j < 11 ? packedDigit(valB, baseB, j) : k2B - 1;
    if (da !== db) return da < db ? -1 : 1;
  }
  return lenA < lenB ? -1 : 1;
}

// Compare a packed key (kind 0, a=key, b=len, k2=12th letter) or a long word (kind 1, a=start, b=len).
function cmpCand(b, kindA, aA, bA, k2A, kindB, aB, bB, k2B) {
  if (kindA === 0 && kindB === 0) return cmpPacked(aA, bA, k2A, aB, bB, k2B);
  if (kindA === 1 && kindB === 1) {
    const m = bA < bB ? bA : bB;
    for (let j = 0; j < m; j++) {
      const ca = b[aA + j];
      const cb = b[aB + j];
      if (ca !== cb) return ca < cb ? -1 : 1;
    }
    return bA === bB ? 0 : (bA < bB ? -1 : 1);
  }
  if (kindA === 0) {
    const baseP = bA < 12 ? bA : 11;
    const valP = aA - 1 - OFF[baseP];
    const m = bA < bB ? bA : bB;
    for (let j = 0; j < m; j++) {
      const da = j < 11 ? packedDigit(valP, baseP, j) : k2A - 1;
      const db = b[aB + j] - 97;
      if (da !== db) return da < db ? -1 : 1;
    }
    return bA === bB ? 0 : (bA < bB ? -1 : 1);
  }
  return -cmpCand(b, kindB, aB, bB, k2B, kindA, aA, bA, k2A);
}

function selectTop(buf, r) {
  const { direct, directFirst, dDirect, keys, keys2, counts, firsts, lens, dSlots, lt } = r;
  const ltDistinct = lt === null ? [] : lt.distinct;
  const distinctTotal = dDirect.length + dSlots.length + ltDistinct.length;
  if (distinctTotal === 0) return '';
  let maxCount = 0;
  for (let t = 0; t < dDirect.length; t++) {
    const c = direct[dDirect[t]];
    if (c > maxCount) maxCount = c;
  }
  for (let t = 0; t < dSlots.length; t++) {
    const c = counts[dSlots[t]];
    if (c > maxCount) maxCount = c;
  }
  for (let t = 0; t < ltDistinct.length; t++) {
    const c = lt.count[ltDistinct[t]];
    if (c > maxCount) maxCount = c;
  }
  let threshold = 1;
  let above = 0;
  if (distinctTotal > 10) {
    const hist = new Uint32Array(maxCount + 1);
    for (let t = 0; t < dDirect.length; t++) hist[direct[dDirect[t]]]++;
    for (let t = 0; t < dSlots.length; t++) hist[counts[dSlots[t]]]++;
    for (let t = 0; t < ltDistinct.length; t++) hist[lt.count[ltDistinct[t]]]++;
    let cum = 0;
    for (let c = maxCount; c >= 1; c--) {
      cum += hist[c];
      if (cum >= 10) { threshold = c; above = cum - hist[c]; break; }
    }
  }
  const finalists = [];
  if (distinctTotal <= 10) {
    for (let t = 0; t < dDirect.length; t++) {
      const key = dDirect[t];
      finalists.push([decodeKey(key, key < 27 ? 1 : (key < 703 ? 2 : 3), 0), direct[key]]);
    }
    for (let t = 0; t < dSlots.length; t++) {
      const s = dSlots[t];
      finalists.push([decodeKey(keys[s], lens[s], keys2[s]), counts[s]]);
    }
    for (let t = 0; t < ltDistinct.length; t++) {
      const s = ltDistinct[t];
      finalists.push([buf.toString('latin1', lt.start[s], lt.start[s] + lt.len[s]), lt.count[s]]);
    }
  } else {
    const takeFromTied = 10 - above;
    // Bucket tied candidates by first letter to find the cutoff letter;
    // only its bucket needs full lexicographic comparisons.
    const buckets = new Uint32Array(26);
    for (let t = 0; t < dDirect.length; t++) {
      const key = dDirect[t];
      const c = direct[key];
      if (c > threshold) finalists.push([decodeKey(key, key < 27 ? 1 : (key < 703 ? 2 : 3), 0), c]);
      else if (c === threshold) buckets[directFirst[key]]++;
    }
    for (let t = 0; t < dSlots.length; t++) {
      const s = dSlots[t];
      const c = counts[s];
      if (c > threshold) finalists.push([decodeKey(keys[s], lens[s], keys2[s]), c]);
      else if (c === threshold) buckets[firsts[s]]++;
    }
    for (let t = 0; t < ltDistinct.length; t++) {
      const s = ltDistinct[t];
      const c = lt.count[s];
      if (c > threshold) finalists.push([buf.toString('latin1', lt.start[s], lt.start[s] + lt.len[s]), c]);
      else if (c === threshold) buckets[buf[lt.start[s]] - 97]++;
    }
    let cutoff = 25;
    let cum = 0;
    for (let L = 0; L < 26; L++) {
      if (cum + buckets[L] >= takeFromTied) {
        cutoff = L;
        break;
      }
      cum += buckets[L];
    }
    // Smallest words at the threshold count, kept sorted ascending.
    const bk = [];
    const ba = [];
    const bb = [];
    const bk2 = [];
    const considerTied = (kind, a, b2, k2) => {
      let p = bk.length;
      if (p === takeFromTied) {
        if (cmpCand(buf, kind, a, b2, k2, bk[p - 1], ba[p - 1], bb[p - 1], bk2[p - 1]) >= 0) return;
        p--;
      }
      while (p > 0 && cmpCand(buf, kind, a, b2, k2, bk[p - 1], ba[p - 1], bb[p - 1], bk2[p - 1]) < 0) p--;
      bk.splice(p, 0, kind);
      ba.splice(p, 0, a);
      bb.splice(p, 0, b2);
      bk2.splice(p, 0, k2);
      if (bk.length > takeFromTied) {
        bk.length = takeFromTied;
        ba.length = takeFromTied;
        bb.length = takeFromTied;
        bk2.length = takeFromTied;
      }
    };
    // Candidates past the cutoff letter cannot reach the smallest
    // takeFromTied: at least that many tied words start with a smaller letter.
    for (let t = 0; t < dDirect.length; t++) {
      const key = dDirect[t];
      if (direct[key] !== threshold || directFirst[key] > cutoff) continue;
      considerTied(0, key, key < 27 ? 1 : (key < 703 ? 2 : 3), 0);
    }
    for (let t = 0; t < dSlots.length; t++) {
      const s = dSlots[t];
      if (counts[s] !== threshold || firsts[s] > cutoff) continue;
      considerTied(0, keys[s], lens[s], keys2[s]);
    }
    for (let t = 0; t < ltDistinct.length; t++) {
      const s = ltDistinct[t];
      if (lt.count[s] !== threshold || buf[lt.start[s]] - 97 > cutoff) continue;
      considerTied(1, lt.start[s], lt.len[s], 0);
    }
    for (let t = 0; t < bk.length; t++) {
      finalists.push([bk[t] === 0 ? decodeKey(ba[t], bb[t], bk2[t]) : buf.toString('latin1', ba[t], ba[t] + bb[t]), threshold]);
    }
  }
  finalists.sort((a, b2) => (b2[1] - a[1]) || (a[0] < b2[0] ? -1 : a[0] > b2[0] ? 1 : 0));
  let out = '';
  for (let t = 0; t < finalists.length; t++) out += finalists[t][0] + ' ' + finalists[t][1] + '\n';
  return out;
}

function main() {
  const names = fs.readdirSync(inDir);
  let name = '';
  for (let i = 0; i < names.length; i++) {
    if (names[i].endsWith('.in')) { name = names[i]; break; }
  }
  if (name === '') name = names[0];
  const id = name.endsWith('.in') ? name.slice(0, -3) : name;
  const buf = fs.readFileSync(inDir + '/' + name);
  const r = countWords(buf, buf);
  const out = selectTop(buf, r);
  try { fs.mkdirSync(outDir, { recursive: true }); } catch (e) { /* dir exists */ }
  fs.writeFileSync(outDir + '/' + id + '.out', out);
}

main();
