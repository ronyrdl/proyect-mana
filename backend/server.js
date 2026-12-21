const { createServer } = require("node:http");
const { createApp } = require("./app");
const { readConfig } = require("./config");
const { openDatabase } = require("./database");

function start(config = readConfig()) {
    const db = openDatabase(config);
    let server;
    try {
        server = createServer(createApp(db, config));
    } catch (error) {
        db.close();
        throw error;
    }
    const closeDatabase = () => {
        server.off("close", closeDatabase);
        db.close();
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
    const server = start();
    for (const signal of ["SIGINT", "SIGTERM"]) {
        process.once(signal, () => server.close());
    }
}

module.exports = { start };
