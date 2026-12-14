# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/iAm-182/wordfreq-top10-sprint/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/iAm-182/wordfreq-top10-sprint/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
($2 USDC prize pool, top 3 paid).

## What it does

`main.ts` (which loads `main.mjs`) runs once per test: it reads the only
file in the input directory (`/input/<id>.in`, or `$MAKEFUN_INPUT_DIR`),
counts the lowercase `a-z` words in it, and writes the ten most frequent
words to `/output/<id>.out` (or `$MAKEFUN_OUTPUT_DIR`), one per line as
`<word> <count>`, ordered by count descending with ties broken by ascending
byte order. With fewer than ten distinct words it writes all of them.

## How it works

- One pass over the input bytes. Words of up to 12 letters are packed into
  exact integer keys (base-26 value plus a length offset, with the 12th
  letter held beside the key), so counting allocates no string per word
  occurrence. Words of up to 3 letters count in a direct-indexed array;
  longer packed words count in a custom open-addressing hash table.
- Words longer than 12 letters count in a separate hash table keyed by a
  32-bit hash plus length, and every hash hit is verified by comparing the
  full word bytes before counting, so hash collisions can never merge
  distinct words.
- The top 10 are selected without sorting every distinct word: a histogram
  over counts finds the 10th-place threshold, words above it are finalists,
  and the tied group at the threshold is reduced by first-letter buckets
  plus lexicographic comparison of the packed keys. Only finalists are
  decoded back to strings.

Node.js standard library only (`node:fs`); no network, no dependencies.
