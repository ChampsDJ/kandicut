// Loaded into a test's server before it starts (harness.js): it stops when the test asks. process.exit() can't come in the
// middle of starting a program, which being killed can.
process.on('message', (m) => { if (m?.type === 'stop-the-test') process.exit(0); });
process.channel?.unref(); // it mustn't keep a server running that would have stopped
