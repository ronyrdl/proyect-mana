const { parentPort } = require("node:worker_threads");
const { scryptSync } = require("node:crypto");
parentPort.on("message", ({ password, salt }) => {
    parentPort.postMessage(scryptSync(password, salt, 64));
});
