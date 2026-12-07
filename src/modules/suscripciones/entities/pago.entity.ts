import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Suscripcion } from './suscripcion.entity';

export enum EstadoPago {
  PAGADO = 'PAGADO',
}

@Entity('pago')
@Index('IDX_pago_suscripcion', ['suscripcionId'])
export class Pago {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'suscripcion_id', type: 'uuid' })
  suscripcionId: string;

  @ManyToOne(() => Suscripcion, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'suscripcion_id' })
  suscripcion: Suscripcion;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  monto: string;

  @Column({ type: 'varchar', length: 3, default: 'BOB' })
  moneda: string;

  @Column({ type: 'varchar', length: 20 })
  estado: EstadoPago;

  @Column({ name: 'metodo_pago', type: 'varchar', length: 30 })
  metodoPago: string;

  @Column({ name: 'ultimos_cuatro', type: 'varchar', length: 4 })
  ultimosCuatro: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  referencia: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
