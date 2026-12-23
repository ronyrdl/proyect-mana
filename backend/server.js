const { createServer } = require("node:http");
const { createApp } = require("./app");
const { readConfig } = require("./config");
const { openDatabase } = require("./infrastructure/database");

async function start(config = readConfig()) {
    const storage = await openDatabase(config);
    let server;
    try {
        const app = createApp(storage, config);
        server = createServer(app);
        server.on("shutdown", app.locals.closeStreams);
        if (app.locals.stopMonitoring) server.once("close", app.locals.stopMonitoring);
    } catch (error) {
        await storage.orm.close(true);
        throw error;
    }
    const closeDatabase = async () => {
        server.off("close", closeDatabase);
        await storage.orm.close(true);
    };
    server.once("close", closeDatabase);
    server.once("error", error => {
        if (!server.listening) closeDatabase();
        console.error(error.message);
        process.exitCode = 1;
    });
    server.once("listening", () => {
        console.log(`Moke disponible en http://${config.host}:${server.address().port}`);
    });
    return server.listen(config.port, config.host);
}

if (require.main === module) {
    start().then(server => {
        for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => {
            server.close();
            server.emit("shutdown");
        });
    }).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { start };
