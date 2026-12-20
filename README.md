# Parcel Check

**Discipline · Precision**

A dock scanner lost the parcel IDs. You still have the scan times and the time window for each parcel. Which links can you recover with certainty?

Open `index.html` in a modern browser. Keep `match.js` beside it. All examples use synthetic data. There are no packages to install, no API calls and no server.

## Try the five-box example

Select **Overlapping**. Every box has at least two possible scans based on its own clock window. Every scan fits at least two boxes. Yet Box-A must take S3. Boxes B and C need both of the earlier scans, so A cannot take either one.

Select **Box-B** to see two complete assignments that disagree about its scan. Select **Conflict** to see two parcels competing for one scan. The page withholds all assignments when the batch is impossible.

## Verify and build

Use Node.js 22. The test suite runs with one command in this directory.

```sh
node --test match.test.js
```

To make a standalone local copy, redirect the output of the build script to a new file.

```sh
node build.cjs > Parcel-Check.html
```

## Input contract

Paste two unquoted CSV blocks into the editor. Use the exact headers below, 1 to 96 records in each block, and at most 16,384 UTF-16 code units per block. LF, CRLF and a leading byte order mark are accepted. Omit blank lines and whitespace inside fields.

```csv
parcel,from,to
Box-A,09:00,09:09
Box-B,09:00,09:06
Box-C,09:00,09:06
```

```csv
scan,time
S1,09:02
S2,09:05
S3,09:09
```

IDs must be unique within each block and match `[A-Za-z0-9_-]{1,24}`. Case matters. Times must be 24-hour HH:MM on the same day and common clock. Both window endpoints count. Two scans at the same minute remain distinct if they have different IDs.

The model assumes one scan per parcel and one parcel per scan. It cannot detect a missing scan replaced by a duplicate with a new ID. Split overnight windows, multiple docks and clock changes into valid batches only if that assumption still holds. Otherwise leave them for manual review.

## Why the result holds

Each parcel has an edge to every scan inside its window. The solver assigns scans one parcel at a time. If a scan is taken, it tries to reroute its owner. A failed search leaves the existing assignments untouched. The visited parcels then outnumber the scans they can reach. This shortage proves that there is no complete assignment.

Starting from one complete assignment, the solver temporarily forbids one chosen pair and frees its scan. It tries to place the displaced parcel again. Success gives a second assignment that disagrees on that row. Failure gives a shortage under the ban, proving that every complete assignment needs that pair. This check repeats independently for each row.

With n parcels, each search visits at most n squared edges. At most 2n searches take cubic time in the worst case. The graph and the saved witnesses use quadratic space. The 96-row cap keeps the browser work bounded.

## Test coverage and AI use

The tests enumerate every assignment for all 66,066 square binary graphs with one to four parcels and the same number of scans. They check each verdict, including the alternative assignments and the sets that prove a shortage.

A second check starts with CSV. It tries all 5,832 three-parcel batches whose window endpoints and scan times come from 00:00, 10:09 and 23:59. The test computes the expected candidates from numeric indices before comparing them with the parsed results. These batches can produce the same graphs as the first check.

At the 96-parcel limit, one test forces 95 parcels to change scans to accommodate the last parcel. Closing one window a minute earlier makes the whole batch impossible. Other tests cover a dense batch, reordered rows, tied times, malformed records, duplicate IDs and input limits. Exhaustive graph coverage stops at size four.

OpenAI Codex proposed the reconstruction problem, wrote the solver, interface, build script, tests and these notes, and ran the checks with synthetic data. AI plays no role at runtime.
