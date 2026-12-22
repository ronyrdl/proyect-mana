const { createServer } = require("node:http");
const { createApp } = require("./app");
const { readConfig } = require("./config");
const { openDatabase } = require("./infrastructure/database");

async function start(config = readConfig()) {
    const storage = await openDatabase(config);
    let server;
    try {
        server = createServer(createApp(storage, config));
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
        for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => server.close());
    }).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { start };
