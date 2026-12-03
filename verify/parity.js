'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

function browser(html, load = read) {
  const el = {dataset:{}, classList:{toggle(){}}, querySelector:()=>el, querySelectorAll:()=>[]};
  el.firstElementChild = el;
  const ctx = vm.createContext({document:{body:el, querySelector:()=>el}, addEventListener(){}, console});
  ctx.window = ctx;
  for (const [, src, inline] of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    const code = src ? load(src) : inline;
    vm.runInContext(code, ctx, {filename: src || 'inline.js'});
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
  const [mode = 'split', arg, target = '4ade621'] = process.argv.slice(2);
  if (!['pc','diff','split'].includes(mode) || (mode === 'pc' && !arg) ||
      process.argv.length > (mode === 'split' ? 5 : 4)) {
    throw Error('Usage: parity.js split [base] [target] | pc <directory> | diff [base]');
  }
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8', maxBuffer:8*1024*1024});
  const at = rev => file => git('show', rev + ':' + file);
  const base = at(arg || 'f2783df');
  const reference = mode === 'pc' ? pcGame(path.resolve(arg)) : browser(base('index.html'), base);
  let dir = root;
  try {
    if (mode === 'split') {
      dir = fs.mkdtempSync(path.join(__dirname,'split-'));
      fs.mkdirSync(path.join(dir,'js'));
      const files = git('ls-tree','-r','--name-only',target,'--','index.html','js').trim().split(/\r?\n/);
      for (const file of files) fs.writeFileSync(path.join(dir,file), at(target)(file));
    }
    const load = file => fs.readFileSync(path.join(dir,file),'utf8');
    await compare(reference, browser(load('index.html'),load), require(path.join(dir,'js')), mode);
  } finally {
    if (dir !== root) fs.rmSync(dir, {recursive:true, force:true});
  }
}

async function compare(reference, split, node, mode) {
  const keys = Object.keys(reference.FINAL_DECKS);
  assert.equal(keys.length, 5);
  assert.deepEqual(Object.keys(node.FINAL_DECKS), keys);
  for (const game of [split,node]) for (const key of keys) {
    const plain = value => JSON.parse(JSON.stringify(value));
    assert.deepEqual(plain(game.FINAL_DECKS[key].list), plain(reference.FINAL_DECKS[key].list));
    assert.deepEqual(plain(game.FINAL_PROFILES[key]), plain(reference.FINAL_PROFILES[key]));
  }
  let total = 0, vmMatches = 0, nodeMatches = 0, winnerChanges = 0;
  for (const [i, a] of keys.entries()) for (const b of keys.slice(i+1)) {
    for (const first of [0,1]) for (const seed of [7,77,9100]) {
      const args = [[a,b], first, seed];
      const expected = await play(reference, ...args);
      const actual = await play(split, ...args);
      const nodeResult = await play(node, ...args);
      assert.ok(actual === nodeResult, `VM/CommonJS mismatch: ${args}`);
      const vmOk = expected === actual;
      const nodeOk = expected === nodeResult;
      winnerChanges += JSON.parse(expected).over.loser !== JSON.parse(actual).over.loser;
      if (mode !== 'diff' && !vmOk) console.error(...args, {vmOk,nodeOk});
      vmMatches += vmOk;
      nodeMatches += nodeOk;
      total++;
    }
  }
  const mismatches = total - vmMatches;
  console.log({mode, total, vmMatches, nodeMatches, mismatches, winnerChanges});
  assert.equal(total, 60);
  assert.equal(mismatches, mode === 'diff' ? 27 : 0);
  assert.equal(winnerChanges, mode === 'diff' ? 5 : 0);
}
main().catch(e => {console.error(e); process.exitCode = 1});
