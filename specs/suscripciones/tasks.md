# Tareas

- [x] Documentar el flujo exclusivo por pago.
- [x] Retirar la asignación administrativa.
- [x] Retirar la suscripción automática del registro.
- [x] Migrar suscripciones existentes sin pago.
- [x] Actualizar el panel administrativo.
- [x] Actualizar los mensajes del móvil.
- [x] Ejecutar pruebas, lint y compilación.

## Normalización de pagos

- [x] Quitar relaciones redundantes de la entidad y de la creación del pago.
- [x] Crear migración con validación previa y reversión que reconstruya las claves.
- [x] Verificar pagos existentes, consultas mediante suscripción y reversión en un esquema aislado.
- [x] Ejecutar pruebas, lint y build; aplicar en la base remota usada solo por el backend local.

Validación del 2026-12-07: build y lint correctos. Cuatro pruebas de integración PostgreSQL aprobadas en un esquema temporal: preservación del pago, consultas mediante suscripción, reversión, rechazo de inconsistencias y nuevo pago sin reiniciar el consumo. Suite unitaria: 218 pruebas aprobadas y una falla ajena a suscripciones en `agente.service.spec.ts`, que espera la frase `sitio web de SmartPet` en un prompt que actualmente usa otra redacción.

Aplicada únicamente `NormalizePaymentSubscription1795110000000` a `taller_project`, confirmada por el usuario como base remota del backend local. Se verificaron dentro de la misma transacción el conteo y una huella de todos los campos históricos del pago: los dos pagos existentes se conservaron. No se ejecutaron otras migraciones pendientes.

