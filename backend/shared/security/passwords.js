const { Worker } = require("node:worker_threads");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { HttpError } = require("../http");

const queue = [];
let workers = 0;
function dispatch() {
    if (!queue.length || workers >= 2) return;
    const worker = new Worker(require.resolve("./password-worker"));
    workers++;
    let current;
    function next() {
        current = queue.shift();
        if (current) worker.postMessage(current.input);
        else worker.terminate();
    }
    worker.on("message", value => {
        current.resolve(Buffer.from(value));
        next();
    });
    worker.on("error", error => current?.reject(error));
    worker.on("exit", () => {
        current?.reject(new Error("Hilo de autenticación detenido."));
        workers--;
        dispatch();
    });
    next();
}
function derive(password, salt) {
    if (queue.length >= 50) throw new HttpError(503, "Intenta de nuevo en unos segundos.");
    return new Promise((resolve, reject) => {
        queue.push({ input: { password, salt }, resolve, reject });
        dispatch();
    });
}
async function matches(password, encoded) {
    const [, salt, hash] = encoded.split("$");
    return timingSafeEqual(await derive(password, salt), Buffer.from(hash, "hex"));
}
async function encode(password) {
    if (typeof password !== "string" || password.trim().length < 8 || password.length > 256)
        throw new HttpError(400, "La contraseña debe tener entre 8 y 256 caracteres.");
    return hashSecret(password);
}
function encodePin(pin) {
    if (typeof pin !== "string" || !/^[0-9]{6,12}$/.test(pin))
        throw new HttpError(400, "El PIN debe tener entre 6 y 12 dígitos.");
    return hashSecret(pin);
}
async function hashSecret(password) {
    const salt = randomBytes(16).toString("hex");
    return 'scrypt$' + salt + '$' + (await derive(password, salt)).toString("hex");
}
module.exports = { matches, encode, encodePin };
