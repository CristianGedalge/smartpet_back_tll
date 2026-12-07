import { randomUUID } from 'node:crypto';
import { DataSource, QueryRunner } from 'typeorm';
import { databaseConfig } from '../src/config/database.config';
import { PagosSchema1795070000000 } from '../src/migrations/1795070000000-PagosSchema';
import { SuscripcionesSchema1795060000000 } from '../src/migrations/1795060000000-SuscripcionesSchema';
import { SimulatedCardPayment1795100000000 } from '../src/migrations/1795100000000-SimulatedCardPayment';
import { NormalizePaymentSubscription1795110000000 } from '../src/migrations/1795110000000-NormalizePaymentSubscription';
import { Establecimiento } from '../src/modules/establecimientos/entities/establecimiento.entity';
import { Rol } from '../src/modules/roles/entities/rol.entity';
import { Consumo } from '../src/modules/suscripciones/entities/consumo.entity';
import { Pago } from '../src/modules/suscripciones/entities/pago.entity';
import { Plan } from '../src/modules/suscripciones/entities/plan.entity';
import { Suscripcion } from '../src/modules/suscripciones/entities/suscripcion.entity';
import { SuscripcionesService } from '../src/modules/suscripciones/suscripciones.service';
import { Usuario } from '../src/modules/usuarios/entities/usuario.entity';

const integration =
  process.env.SMARTPET_TEST_DATABASE === '1' ? describe : describe.skip;

integration('Normalización de pagos en PostgreSQL', () => {
  const schema = `smartpet_test_${randomUUID().replaceAll('-', '')}`;
  const migration = new NormalizePaymentSubscription1795110000000();
  const userId = randomUUID();
  const otherUserId = randomUUID();
  const subscriptionId = randomUUID();
  const paymentId = randomUUID();
  let db: DataSource;
  let runner: QueryRunner;
  let planId: string;

  beforeAll(async () => {
    const config = databaseConfig();
    db = new DataSource({
      type: 'postgres',
      host: config.host,
      port: config.port,
      username: config.username,
      password: config.password,
      database: config.name,
      schema,
      extra: {
        options: `-c search_path=${schema},public`,
        connectionTimeoutMillis: 7000,
      },
      synchronize: false,
      entities: [
        Pago,
        Suscripcion,
        Plan,
        Consumo,
        Usuario,
        Rol,
        Establecimiento,
      ],
    });
    await db.initialize();
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.query(`CREATE FUNCTION "${schema}".uuid_generate_v4()
      RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$`);
  }, 30000);

  beforeEach(async () => {
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    await runner.query(
      'CREATE TABLE rol (id serial PRIMARY KEY, nombre varchar(30) NOT NULL UNIQUE)',
    );
    await runner.query(`CREATE TABLE usuario (
      id uuid PRIMARY KEY, rol_id integer NOT NULL REFERENCES rol(id),
      nombre varchar(100) NOT NULL, apellido varchar(100) NOT NULL,
      telefono varchar(20), foto_url text, email varchar(150) NOT NULL UNIQUE,
      password_hash varchar(255) NOT NULL, estado boolean NOT NULL DEFAULT true,
      email_verificado boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now())`);
    await runner.query("INSERT INTO rol (nombre) VALUES ('CIUDADANO')");
    await new SuscripcionesSchema1795060000000().up(runner);
    await new PagosSchema1795070000000().up(runner);
    await new SimulatedCardPayment1795100000000().up(runner);
    for (const id of [userId, otherUserId]) {
      await runner.query(
        `INSERT INTO usuario
        (id, rol_id, nombre, apellido, email, password_hash)
        VALUES ($1, 1, 'Prueba', 'Pago', $2, 'not-used')`,
        [id, `${id}@example.test`],
      );
    }
    const plan = await runner.manager.findOneByOrFail(Plan, { nombre: 'Plus' });
    planId = plan.id;
    await runner.query(
      `INSERT INTO suscripcion
      (id, usuario_id, plan_id, estado, inicio, fin)
      VALUES ($1, $2, $3, 'ACTIVA', now(), now() + interval '30 days')`,
      [subscriptionId, userId, planId],
    );
    await runner.query(
      `INSERT INTO pago
      (id, usuario_id, plan_id, suscripcion_id, monto, moneda, estado,
       metodo_pago, ultimos_cuatro, referencia)
      VALUES ($1, $2, $3, $4, 29, 'BOB', 'PAGADO', 'VISA_SIMULADA', '4242', 'LEGACY-TEST')`,
      [paymentId, userId, planId, subscriptionId],
    );
  }, 30000);

  afterEach(async () => {
    if (runner) {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  });

  afterAll(async () => {
    if (db?.isInitialized) {
      try {
        if (/^smartpet_test_[a-f0-9]{32}$/.test(schema)) {
          await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
        }
      } finally {
        await db.destroy();
      }
    }
  });

  it('conserva el pago histórico y recupera usuario y plan mediante la suscripción', async () => {
    const before: unknown = await runner.query(
      `SELECT to_jsonb(p) - 'usuario_id' - 'plan_id' AS datos FROM pago p ORDER BY id`,
    );
    await migration.up(runner);
    expect(
      await runner.query('SELECT to_jsonb(p) AS datos FROM pago p ORDER BY id'),
    ).toEqual(before);
    expect(await runner.hasColumn(`${schema}.pago`, 'usuario_id')).toBe(false);
    expect(await runner.hasColumn(`${schema}.pago`, 'plan_id')).toBe(false);
    const payment = await runner.manager.findOneOrFail(Pago, {
      where: { id: paymentId },
      relations: { suscripcion: { usuario: true, plan: true } },
    });
    expect(payment.suscripcion.usuario.id).toBe(userId);
    expect(payment.suscripcion.plan.id).toBe(planId);
    expect(payment.monto).toBe('29.00');
    const indexes = await runner.query<unknown[]>(
      'SELECT indexname FROM pg_indexes WHERE schemaname=$1 AND indexname=$2',
      [schema, 'IDX_pago_suscripcion'],
    );
    expect(indexes).toHaveLength(1);
    await runner.query('SAVEPOINT orphan_payment');
    await expect(
      runner.query('UPDATE pago SET suscripcion_id=$1', [randomUUID()]),
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
    await runner.query('ROLLBACK TO SAVEPOINT orphan_payment');
  });

  it('reconstruye las columnas al revertir y permite migrar de nuevo', async () => {
    await migration.up(runner);
    await migration.down(runner);
    expect(
      await runner.query(
        'SELECT usuario_id, plan_id, monto FROM pago WHERE id=$1',
        [paymentId],
      ),
    ).toEqual([{ usuario_id: userId, plan_id: planId, monto: '29.00' }]);
    await migration.up(runner);
    expect(await runner.manager.count(Pago)).toBe(1);
  });

  it('rechaza datos contradictorios sin eliminar columnas ni modificar el pago', async () => {
    await runner.query('UPDATE pago SET usuario_id=$1 WHERE id=$2', [
      otherUserId,
      paymentId,
    ]);
    await runner.query('SAVEPOINT mismatched_payment');
    await expect(migration.up(runner)).rejects.toThrow(
      'Payment subscription mismatch',
    );
    await runner.query('ROLLBACK TO SAVEPOINT mismatched_payment');
    expect(await runner.hasColumn(`${schema}.pago`, 'usuario_id')).toBe(true);
    expect(await runner.hasColumn(`${schema}.pago`, 'plan_id')).toBe(true);
    expect(
      await runner.query('SELECT usuario_id FROM pago WHERE id=$1', [
        paymentId,
      ]),
    ).toEqual([{ usuario_id: otherUserId }]);
  });

  it('registra un nuevo pago y conserva el consumo del mes al cambiar de plan', async () => {
    await migration.up(runner);
    const manager = runner.manager;
    const period = `${new Date().toISOString().slice(0, 7)}-01`;
    await manager.save(Consumo, {
      usuarioId: userId,
      periodo: period,
      busquedasFoto: 2,
      mensajesAgente: 3,
    });
    const service = new SuscripcionesService(
      manager.getRepository(Plan),
      manager.getRepository(Suscripcion),
      manager.getRepository(Consumo),
      manager.getRepository(Usuario),
      {
        transaction: (work: (current: typeof manager) => Promise<void>) =>
          work(manager),
      } as DataSource,
    );
    const result = await service.pagar(userId, {
      planId,
      titular: 'Prueba Pago',
      numeroTarjeta: '4242424242424242',
      mesExpiracion: 12,
      anioExpiracion: 2035,
      cvv: '123',
    });
    expect(result.suscripcion.planId).toBe(planId);
    expect(result.suscripcion.busquedasFotoUsadas).toBe(2);
    expect(result.suscripcion.mensajesAgenteUsados).toBe(3);
    expect(await manager.count(Pago)).toBe(2);
    expect(
      await manager.findOneByOrFail(Suscripcion, { id: subscriptionId }),
    ).toMatchObject({ estado: 'CANCELADA' });
    const newPayment = await manager.findOneOrFail(Pago, {
      where: { referencia: result.pago.referencia },
      relations: { suscripcion: { usuario: true, plan: true } },
    });
    expect(newPayment.suscripcion.usuario.id).toBe(userId);
    expect(newPayment.suscripcion.plan.id).toBe(planId);
    expect(newPayment.monto).toBe('29.00');
  });
});
