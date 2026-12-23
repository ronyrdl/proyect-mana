const { createAuthService } = require("./service");

function createAuth(db, config, em) {
    const service = createAuthService(db, config, em);
    return {
        login: async (req, res) => res.json(await service.login(req.body)),
        change: async (req, res) => res.json(await service.change(req.admin, req.body?.contraseña)),
        async requireAdmin(req, res, next) {
            const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
            req.admin = await service.authenticate(token);
            req.localId = req.admin.restaurante_id;
            next();
        },
        async requirePin(req, res, next) {
            await service.verifyPin(req.admin, req.body?.pin);
            next();
        }
    };
}

module.exports = { createAuth };
