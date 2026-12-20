'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {reconcile, classify} = require('./match.js');

const run = (p, s) => reconcile('parcel,from,to\n' + p, 'scan,time\n' + s);

// A deliberately independent oracle. Enumerate permutations without matching algorithms.
function permutations(available) {
  if (!available.length) return [[]];
  return available.flatMap(v => permutations(available.filter(x => x !== v)).map(rest => [v, ...rest]));
}

function verifyShortage(edges, witness, row, col) {
  const {parcels, scans} = witness;
  assert.ok(parcels.length > scans.length);
  assert.equal(new Set(parcels).size, parcels.length);
  if (row !== undefined) assert.ok(parcels.includes(row));
  const union = new Set();
  for (const p of parcels) {
    for (const s of edges[p]) if (p !== row || s !== col) union.add(s);
  }
  assert.deepEqual([...union].sort((a,b) => a-b), scans);
}

function verifyVerdict(edges, orders, {base, checks, conflict}) {
  const solutions = orders.filter(plan => plan.every((s,p) => edges[p].includes(s)));
  if (!solutions.length) {
    assert.equal(base, undefined);
    assert.equal(checks, undefined);
    verifyShortage(edges, conflict);
    return;
  }
  assert.equal(conflict, undefined);
  assert.equal(base.length, edges.length);
  assert.ok(solutions.some(m => m.every((s,p) => s === base[p])));
  assert.equal(checks.length, edges.length);
  for (const p of edges.keys()) {
    const forced = solutions.every(m => m[p] === base[p]);
    const {proof, alternative} = checks[p];
    if (forced) {
      assert.equal(alternative, undefined);
      verifyShortage(edges, proof, p, base[p]);
    } else {
      assert.equal(proof, undefined);
      assert.equal(alternative.length, edges.length);
      assert.notEqual(alternative[p], base[p]);
      assert.ok(solutions.some(m => m.every((s,r) => s === alternative[r])));
    }
  }
}

test('all 66,066 bipartite graphs of sizes 1 through 4, including every proof', () => {
  let count = 0;
  for (let n = 1; n <= 4; n++) {
    const ids = Array.from({length: n}, (_, i) => i);
    const permutationsOfScans = permutations(ids);
    for (let mask = 0; mask < 2 ** (n*n); mask++) {
      const edges = ids.map(p => ids.filter(s => (mask & (1 << (p*n + s))) !== 0));
      verifyVerdict(edges, permutationsOfScans, classify(edges));
      count++;
    }
  }
  assert.equal(count, 66066);
});

test('every row and column has multiple options, yet one pair is forced', () => {
  const p = ['Box-A,09:00,09:09','Box-B,09:00,09:06','Box-C,09:00,09:06',
             'Box-D,09:09,09:19','Box-E,09:09,09:19'];
  const s = ['S1,09:02','S2,09:05','S3,09:09','S4,09:13','S5,09:19'];
  for (const order of [p, [...p].reverse()]) {
    for (const events of [s, [...s].reverse()]) {
      const r = run(order.join('\n'), events.join('\n'));
      assert.ok(r.edges.every(row => row.length >= 2));
      assert.ok(r.scans.every((_, i) => r.edges.filter(row => row.includes(i)).length >= 2));
      assert.deepEqual(r.checks.flatMap((x, i) =>
        x.proof ? [[r.parcels[i].id, r.scans[r.base[i]].id]] : []), [['Box-A','S3']]);
    }
  }
});

test('equal times remain distinct, ID case matters, both endpoints are inclusive', () => {
  const r = run('Q,00:00,00:00\nq,00:00,00:01\nK,12:02,23:59','x,00:00\nX,00:00\nw,23:59');
  assert.ok(r.checks[0].alternative && r.checks[1].alternative && r.checks[2].proof);
  assert.equal(r.base[2], 2);
});

test('a shortage can hide behind a plausible match on every row', () => {
  const r = run('A,10:00,10:30\nB,10:00,10:30\nC,10:30,11:00','X,10:10\nY,10:40\nZ,10:50');
  assert.ok(r.edges.every(row => row.length > 0));
  assert.deepEqual(r.conflict, {parcels:[0,1], scans:[0]});
  assert.equal(r.base, undefined);
  assert.deepEqual(run('A,10:00,10:01','X,11:00').conflict.scans, []);
});

test('accept BOM and CRLF in either strict CSV file', () => {
  const r = reconcile('\uFEFFparcel,from,to\r\nX-7,14:59,15:00\r\n','\uFEFFscan,time\r\n__proto__,14:59\r\n');
  assert.deepEqual(r.base,[0]);
});

test('bad fields, empty input and unsupported CSV dialects fail closed', () => {
  const p = 'A,10:00,11:00', s = 'x,10:10';
  for (const t of ['', '1:02', '24:00', '00:60', '10:01:00', ' 10:00', '１０:００', '01:33\r']) {
    assert.throws(() => run(p, 'x,' + t));
    assert.throws(() => run('A,' + t + ',23:59', s));
  }
  for (const invalid of [null, undefined, 120, [], '', 'wrong', 'parcel,from,to\n']) {
    assert.throws(() => reconcile(invalid, 'scan,time\n' + s));
  }
  for (const id of ['', ' ', 'a b', 'é', '"box"', 'A'.repeat(25), '<img>', 'A,B', 'x\0']) {
    assert.throws(() => run(id + ',09:00,11:00', s));
  }
  assert.throws(() => run('A,23:00,01:00',s), /same day/);
  assert.throws(() => run(p+'\n',s+'\n\n'));
  assert.throws(() => run(p,s+',tail'));
  assert.throws(() => run(p+'\n'+p,s), /Duplicate/);
  assert.throws(() => run(p,s+'\n'+s), /Duplicate/);
  assert.throws(() => run(p,s+'\ny,10:12'), /row counts/);
});

test('largest dense batch, row and character limits', () => {
  const p = Array.from({length:96}, (_,i) => i+',00:00,23:59').join('\n');
  const s = Array.from({length:96}, (_,i) => i+',10:00').join('\n');
  const r = run(p,s);
  assert.equal(new Set(r.base).size,96);
  assert.ok(r.checks.every((x,i) => x.alternative[i] !== r.base[i]));
  assert.throws(() => run(p+'\nlast,00:00,23:59',s), /96/);
  assert.throws(() => run(p,'Z'.repeat(1_000_000)), /16,384/);
});

test('CSV to verdict across all 5,832 three-box inputs using three distinct clock values', () => {
  // Use minute indices for the expected answers, independently of the CSV parser.
  const clock = ['00:00', '10:09', '23:59'];
  const windows = [[0,0], [0,1], [0,2], [1,1], [1,2], [2,2]];
  const triples = values => values.flatMap(a => values.flatMap(b => values.map(c => [a,b,c])));
  const events = triples([0,1,2]);
  const orders = permutations([0,1,2]);
  let batches = 0;
  for (const boxes of triples(windows)) {
    const p = boxes.map(([lo,hi], i) => 'P'+i+','+clock[lo]+','+clock[hi]).join('\n');
    for (const times of events) {
      const s = times.map((t,i) => 'S'+i+','+clock[t]).join('\n');
      const expected = boxes.map(([lo,hi]) => [0,1,2].filter(j => lo <= times[j] && times[j] <= hi));
      const result = run(p, s);
      assert.deepEqual(result.edges, expected);
      verifyVerdict(expected, orders, result);
      batches++;
    }
  }
  assert.equal(batches, 5832);
});

test('96 parcels need a full reroute, then one minute makes the batch impossible', () => {
  const ids = Array.from({length:96}, (_,i) => i);
  const clock = i => new Date(i * 60000).toISOString().slice(11,16);
  const scans = ids.map(i => 'S'+i+','+clock(i)).join('\n');
  // The final parcel takes S0, so all 95 earlier parcels must move one step.
  const windows = ids.slice(0,-1).map(i => 'P'+i+','+clock(i)+','+clock(i+1));
  const batch = () => run([...windows,'Last,00:00,00:00'].join('\n'), scans);
  const r = batch();
  assert.deepEqual(r.base, [...ids.slice(1),0]);
  assert.equal(r.checks.length,96);
  r.checks.forEach(({proof},i) => verifyShortage(r.edges, proof, i, r.base[i]));

  // Close the last flexible window one minute earlier. Now nobody can use S95.
  windows[94] = 'P94,01:34,01:34';
  const blocked = batch();
  assert.equal(blocked.base, undefined);
  assert.equal(blocked.checks, undefined);
  assert.deepEqual(blocked.conflict, {parcels:ids, scans:ids.slice(0,-1)});
});

test('enforce both sheet limits and reject corrupted records on either side', () => {
  const id = 'a'.repeat(24);
  const p = id+',12:00,12:00';
  const s = id+',12:00';
  assert.deepEqual(run(p,s).base, [0]);
  assert.throws(() => run(p,'b'+s), /short ID/);
  assert.throws(() => run('x'.repeat(1_000_000),s), /16,384/);
  assert.throws(() => run(p, Array.from({length:97}, (_,i) => i+',10:00').join('\n')), /96/);
  for (const suffix of ['\u200B','\u0000','\t',' ', '\n\n']) {
    assert.throws(() => run(p+suffix,s), /HH:MM|short ID/);
    assert.throws(() => run(p,s+suffix), /HH:MM|short ID/);
  }
});
