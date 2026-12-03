'use strict';

// Node の計測用入口。各対局で更新される G / P / RNG の getter を保ちます。
const engine = require('./engine');
const rules = require('./rules-v114');
module.exports = Object.assign(Object.create(engine), rules, {
  Solver: require('./solver'),
  Replay: require('./replay'),
});
