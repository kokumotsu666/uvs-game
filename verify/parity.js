'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

function browser(html) {
  const el = {dataset:{}, classList:{toggle(){}}, querySelector:()=>el, querySelectorAll:()=>[]};
  el.firstElementChild = el;
  const ctx = vm.createContext({document:{body:el, querySelector:()=>el}, addEventListener(){}, console});
  ctx.window = ctx;
  for (const [, src, inline] of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    const code = src ? read(src) : inline;
    vm.runInContext(code, ctx, {filename: src || 'f2783df-inline.js'});
    if (src === 'js/ui.js' || (!src && code.includes('const FINAL_PROFILES='))) break;
  }
  return vm.runInContext('({setupGame,runGame,get G(){return G},Replay,Solver,FINAL_PROFILES,FINAL_DECKS})', ctx);
}

function pcGame(dir) {
  const load = name => require(path.join(dir, name));
  const engine = load('engine');
  load('cards_extra')(engine);
  const decks = load('decks_fixed')(engine);
  const {profs} = load('v114_state.json');
  const profiles = Object.fromEntries(Object.keys(decks).map(k =>
    [k, {...engine.cpuProfile({deckKey:k}), ...profs[k], name:k}]));
  return {setupGame:engine.setupGame, runGame:engine.runGame, get G(){return engine.G},
    Replay:load('replay'), Solver:load('solver'), FINAL_DECKS:decks, FINAL_PROFILES:profiles};
}

async function play(game, decks, first, seed) {
  const next = game.Replay.mulberry32(seed);
  let calls = 0;
  const ends = [];
  const record = {ops:[], onOp(){ends.push(calls)}};
  const ctls = decks.map((_, seat) => game.Replay.makeRecorder(
    game.Solver.makeSolver({profiles:game.FINAL_PROFILES, sampleFix:true}), record, seat));
  game.setupGame({decks, first, deckSize:30, ai:[true,true], ctls, rng(){calls++; return next()}});
  await game.runGame();
  assert.ok(game.G.over, game.G.log.at(-1)?.s);
  return JSON.stringify({ops:record.ops, ends, calls, log:game.G.log, over:game.G.over});
}

async function main() {
  const pc = process.argv[2];
  const reference = pc ? pcGame(path.resolve(pc)) : browser(execFileSync('git',
    ['show', 'f2783df:index.html'], {cwd:root, encoding:'utf8'}));
  const split = browser(read('index.html'));
  const node = require('../js');
  const keys = Object.keys(reference.FINAL_DECKS);
  assert.equal(keys.length, 5);
  assert.deepEqual(Object.keys(node.FINAL_DECKS), keys);
  for (const game of [split,node]) for (const key of keys) {
    const plain = value => JSON.parse(JSON.stringify(value));
    assert.deepEqual(plain(game.FINAL_DECKS[key].list), plain(reference.FINAL_DECKS[key].list));
    assert.deepEqual(plain(game.FINAL_PROFILES[key]), plain(reference.FINAL_PROFILES[key]));
  }
  let total = 0, vmMatches = 0, nodeMatches = 0;
  for (const [i, a] of keys.entries()) for (const b of keys.slice(i+1)) {
    for (const first of [0,1]) for (const seed of [7,77,9100]) {
      const args = [[a,b], first, seed];
      const expected = await play(reference, ...args);
      const vmOk = expected === await play(split, ...args);
      const nodeOk = expected === await play(node, ...args);
      if (!vmOk || !nodeOk) console.error(...args, {vmOk,nodeOk});
      vmMatches += vmOk;
      nodeMatches += nodeOk;
      total++;
    }
  }
  console.log({total, vmMatches, nodeMatches});
  if (total !== vmMatches || total !== nodeMatches) process.exitCode = 1;
}
main().catch(e => {console.error(e); process.exitCode = 1});
