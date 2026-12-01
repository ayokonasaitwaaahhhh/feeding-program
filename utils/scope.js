const { AsyncLocalStorage } = require('async_hooks');
const als = new AsyncLocalStorage();

const run = (store, fn) => als.run(store, fn);
// Ibinabalik ang scope kung teacher ang kasalukuyang user; null kung hindi
const teacherScope = () => {
  const s = als.getStore();
  return s && s.role === 'teacher' ? s : null;
};

module.exports = { run, teacherScope };