'use strict';

// Each row is one parcel. Each column is one logged scan at the same dock.
const MAX_ROWS = 96;
const MAX_CHARS = 16384;

function readSheet(text, header) {
  if (typeof text !== 'string' || text.length > MAX_CHARS)
    throw new Error('Use plain CSV text up to 16,384 characters per sheet.');
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  if (lines.shift() !== header) throw new Error('Expected header: ' + header);
  if (!lines.length || lines.length > MAX_ROWS) throw new Error('Use 1 to 96 data rows per sheet.');
  const parcels = header === 'parcel,from,to';
  const seen = new Set();
  return lines.map((line, i) => {
    const label = (parcels ? 'Parcels' : 'Scans') + ', line ' + (i + 2) + '. ';
    const [id, ...times] = line.split(',');
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(id)) throw new Error(label + 'Use a short ID with letters, digits, _ or -.');
    if (seen.has(id)) throw new Error(label + 'Duplicate ID ' + id + '.');
    seen.add(id);
    if (times.length !== (parcels ? 2 : 1) || !times.every(v => /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(v)))
      throw new Error(label + 'Check the number of fields and use 24-hour HH:MM.');
    if (parcels && times[0] > times[1]) throw new Error(label + 'The window must close on the same day.');
    return parcels ? {id, start: times[0], end: times[1]} : {id, time: times[0]};
  });
}

// Try to give a free parcel a scan. If that scan is busy, reroute its owner.
// Changes propagate back only along a successful path. A failed branch is read-only.
function extend(edges, owners, root, forbidden = -1) {
  const parcels = new Set();
  const scans = new Set();
  function visit(p) {
    parcels.add(p);
    for (const s of edges[p]) {
      if ((p === root && s === forbidden) || scans.has(s)) continue;
      scans.add(s);
      if (owners[s] === -1 || visit(owners[s])) {
        owners[s] = p;
        return true;
      }
    }
    return false;
  }
  if (visit(root)) return null;
  // All reached scans are held by reached parcels, plus the root has no scan.
  // These sets witness that the parcels outnumber their available scans.
  return {parcels: [...parcels].sort((a,b) => a-b), scans: [...scans].sort((a,b) => a-b)};
}

function byParcel(owners) {
  const scans = Array(owners.length);
  owners.forEach((p, s) => { scans[p] = s; });
  return scans;
}

// The internal graph is square. Its neighbors are distinct, zero-based scan indices.
function classify(edges) {
  const owners = Array(edges.length).fill(-1);
  for (let p = 0; p < edges.length; p++) {
    const conflict = extend(edges, owners, p);
    if (conflict) return {conflict};
  }
  const base = byParcel(owners);
  const checks = base.map((s, p) => {
    // Remove just this pair. Finding another complete match proves ambiguity.
    const other = owners.slice();
    other[s] = -1;
    const proof = extend(edges, other, p, s);
    return proof ? {proof} : {alternative: byParcel(other)};
  });
  return {base, checks};
}

function reconcile(parcelText, scanText) {
  const parcels = readSheet(parcelText, 'parcel,from,to');
  const scans = readSheet(scanText, 'scan,time');
  if (parcels.length !== scans.length)
    throw new Error('Different row counts. This check requires exactly one scan per parcel.');
  // Fixed-width 24-hour clock strings sort chronologically within one day.
  const edges = parcels.map(({start, end}) => {
    const row = [];
    scans.forEach(({time}, s) => { if (start <= time && time <= end) row.push(s); });
    return row;
  });
  return {parcels, scans, edges, ...classify(edges)};
}

if (typeof module !== 'undefined') module.exports = {reconcile, classify};
