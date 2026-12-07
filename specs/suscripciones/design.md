# Diseño

## Rutas

- `GET /planes`, `POST /planes`, `PATCH /planes/:id`: gestión administrativa de planes.
- `GET /suscripciones/usuarios/:usuarioId`: consulta administrativa.
- `GET /pagos/planes`: planes disponibles para el ciudadano.
- `POST /pagos`: registra el pago del ciudadano y activa el plan por 30 días.

Se retira `PUT /suscripciones/usuarios/:usuarioId`.

## Persistencia

- `pago.suscripcion_id` demuestra el pago que originó una suscripción superior al plan Gratis.
- `pago` no contiene `usuario_id` ni `plan_id`: esas relaciones se consultan mediante `pago.suscripcion.usuario` y `pago.suscripcion.plan`.
- Se conserva la relación muchos a uno con suscripción y se agrega un índice en `pago.suscripcion_id` para sus consultas.
- Una nueva migración transaccional bloquea escrituras brevemente, comprueba que los pagos existentes coincidan con su suscripción y elimina únicamente las dos claves redundantes y sus FK. Si encuentra discrepancias, aborta sin modificar el esquema.
- La reversión agrega las columnas, las rellena mediante la suscripción y restaura sus restricciones originales. Se mantiene `ON DELETE RESTRICT` en la FK de pago a suscripción.
- Se conservan las entradas y respuestas HTTP actuales. Vigencia de 30 días y consumo mensual por usuario mantienen su comportamiento.
- Se elimina `suscripcion.asignada_por` porque no existe asignación administrativa.
- Una migración cancela suscripciones activas asignadas manualmente por administradores y conserva las gratuitas automáticas.

