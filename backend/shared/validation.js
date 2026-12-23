const { z } = require("zod");
const { HttpError } = require("./http");

const positiveId = z.string().regex(/^[1-9]\d{0,15}$/).transform(Number).pipe(z.int().positive());
function validate(schema, input, message = "Revisa los parámetros de la consulta.") {
    const result = schema.safeParse(input);
    if (!result.success) throw new HttpError(400, message);
    return result.data;
}
module.exports = { z, positiveId, validate };
