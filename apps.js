'use strict';

// Lets Teddy work in other apps: see which buttons and fields a window has, press them, write in them, and change things like
// the volume. apps.ps1 does it. What he may do where, and when he has to ask you first, is in hands.js.

const { startHelper } = require('./helper');

const PATIENCE = 30_000;      // how long one job may take, and a bit more for every step in it

// The helper starts the first time he needs it.
function openApps() {
  let helper = null;
  let finish = null;                  // gives the answer to whoever waits for it
  let line = Promise.resolve();       // one job at a time

  const work = job => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      helper?.stop();                 // it hangs, so the next job gets a new one
      helper = null;
      finish({ problem: 'That took too long. Look in the app again before you go on.' });
    }, PATIENCE + 5000 * (job.steps?.length ?? 0));
    finish = answer => {
      clearTimeout(timer);
      finish = null;
      if (answer.problem) reject(new Error(answer.problem));
      else resolve(answer);
    };
    helper ??= startHelper('apps', { TEDDY_PID: `${process.pid}` }, answer => finish?.(answer), () => {
      helper = null;
      finish?.({ problem: 'Windows doesn\'t let me work in other apps right now.' });
    });
    helper.send(JSON.stringify(job));
  });

  function close() {
    helper?.stop();
    helper = null;
    finish?.({ problem: 'They stopped you.' });
  }

  return {
    // signal: tells that nobody waits for it anymore.
    ask(job, signal) {
      const answer = line.then(() => {
        if (signal?.aborted) throw new Error('They stopped you.');
        return work(job);
      });
      line = answer.catch(() => {});
      return answer;
    },
    // Stops right away, also halfway through the steps.
    stop() { if (finish) close(); },
    close,
  };
}

module.exports = { openApps };
