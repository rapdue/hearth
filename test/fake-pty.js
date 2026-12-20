// Scripted stand-in for node-pty: the second adapter at the PTY seam.
function createFakePty() {
  const spawned = [];
  function spawn(file, args, opts) {
    const dataCbs = [], exitCbs = [];
    const term = {
      file, args, opts,
      written: [], resizes: [], killed: false,
      onData(cb) { dataCbs.push(cb); },
      onExit(cb) { exitCbs.push(cb); },
      write(d) { term.written.push(d); },
      resize(c, r) { term.resizes.push([c, r]); },
      kill() { term.killed = true; },
      // test controls
      emitData(d) { dataCbs.forEach(cb => cb(d)); },
      emitExit(exitCode = 0) { exitCbs.forEach(cb => cb({ exitCode })); },
    };
    spawned.push(term);
    return term;
  }
  return { spawn, spawned };
}

function createListener() {
  const events = [];
  return {
    events,
    init: m => events.push({ type: 'init', ...m }),
    data: d => events.push({ type: 'data', data: d }),
    exit: code => events.push({ type: 'exit', code }),
    resize: m => events.push({ type: 'resize', ...m }),
  };
}

module.exports = { createFakePty, createListener };
