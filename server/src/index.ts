import Fastify from 'fastify';
import cors from '@fastify/cors';
import dayjs from 'dayjs';
import { db } from './db';
import {
  createAppointmentSchema,
  createPatientSchema,
  createVisitFromAppointmentSchema,
  createWalkinVisitSchema,
  sexSchema,
} from './schemas';

const app = Fastify({ logger: true });

app.register(cors, { origin: true });

app.get('/health', async () => ({ ok: true }));

app.get('/patients', async (request) => {
  const query = request.query as { search?: string; limit?: string; offset?: string };
  const search = query.search?.trim();

  const parsedLimit = Number(query.limit ?? 20);
  const parsedOffset = Number(query.offset ?? 0);

  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 200) : 20;
  const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0;

  const whereSql = search ? 'WHERE name LIKE @term OR cpf LIKE @term OR phone LIKE @term OR rg LIKE @term' : '';
  const params = search ? { term: `%${search}%`, limit, offset } : { limit, offset };

  const total = db
    .prepare(`SELECT COUNT(*) AS total FROM patients ${whereSql}`)
    .get(search ? { term: `%${search}%` } : {}) as { total: number };

  const items = db
    .prepare(
      `SELECT id, name,
              COALESCE(phone, '') AS phone,
              COALESCE(birth_date, '') AS birthDate,
              COALESCE(cpf, '') AS cpf,
              COALESCE(rg, '') AS rg,
              COALESCE(sex, 'outro') AS sex
       FROM patients
       ${whereSql}
       ORDER BY name
       LIMIT @limit OFFSET @offset`
    )
    .all(params);

  return {
    items,
    total: total.total,
    limit,
    offset,
  };
});

app.post('/patients', async (request, reply) => {
  const parsed = createPatientSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Dados inválidos', issues: parsed.error.issues });
  }

  try {
    const normalizedData = {
      name: parsed.data.name.trim(),
      phone: parsed.data.phone?.trim() || null,
      birthDate: parsed.data.birthDate?.trim() || null,
      cpf: parsed.data.cpf?.trim() || null,
      rg: parsed.data.rg?.trim() || null,
      sex: parsed.data.sex ?? 'outro',
    };

    const insert = db.prepare(
      `INSERT INTO patients (name, phone, birth_date, cpf, rg, sex)
       VALUES (@name, @phone, @birthDate, @cpf, @rg, @sex)`
    );

    const result = insert.run(normalizedData);
    return reply.status(201).send({ id: result.lastInsertRowid });
  } catch (error) {
    if (error instanceof Error && error.message.includes('idx_patients_cpf_unique')) {
      return reply.status(409).send({ message: 'CPF já cadastrado', error });
    }
    return reply.status(500).send({ message: 'Erro ao cadastrar paciente', error });
  }
});

app.put('/patients/:id', async (request, reply) => {
  const params = request.params as { id: string };
  const patientId = Number(params.id);

  if (!Number.isInteger(patientId) || patientId <= 0) {
    return reply.status(400).send({ message: 'ID inválido' });
  }

  const parsed = createPatientSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Dados inválidos', issues: parsed.error.issues });
  }

  const existing = db.prepare('SELECT id FROM patients WHERE id = ?').get(patientId);
  if (!existing) {
    return reply.status(404).send({ message: 'Paciente não encontrado' });
  }

  const normalizedData = {
    id: patientId,
    name: parsed.data.name.trim(),
    phone: parsed.data.phone?.trim() || null,
    birthDate: parsed.data.birthDate?.trim() || null,
    cpf: parsed.data.cpf?.trim() || null,
    rg: parsed.data.rg?.trim() || null,
    sex: parsed.data.sex ?? 'outro',
  };

  try {
    db.prepare(
      `UPDATE patients
       SET name = @name,
           phone = @phone,
           birth_date = @birthDate,
           cpf = @cpf,
           rg = @rg,
           sex = @sex
       WHERE id = @id`
    ).run(normalizedData);

    return reply.status(200).send({ id: patientId });
  } catch (error) {
    if (error instanceof Error && error.message.includes('idx_patients_cpf_unique')) {
      return reply.status(409).send({ message: 'CPF já cadastrado', error });
    }
    return reply.status(500).send({ message: 'Erro ao atualizar paciente', error });
  }
});

app.get('/appointments', async (request) => {
  const query = request.query as { from?: string; to?: string; patientId?: string; limit?: string; offset?: string };

  const parsedLimit = Number(query.limit ?? 20);
  const parsedOffset = Number(query.offset ?? 0);

  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 200) : 20;
  const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0;

  const where: string[] = [];
  const params: Record<string, unknown> = {};

  if (query.from) {
    where.push('a.appointment_at >= @from');
    params.from = query.from;
  }

  if (query.to) {
    where.push('a.appointment_at <= @to');
    params.to = query.to;
  }

  if (query.patientId) {
    where.push('a.patient_id = @patientId');
    params.patientId = Number(query.patientId);
  }

  const baseConditions = ['NOT EXISTS (SELECT 1 FROM visits v WHERE v.scheduled_appointment_id = a.id)'];
  const conditions = [...baseConditions, ...where];
  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const total = db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM appointments a
       ${whereSql}`
    )
    .get(params) as { total: number };

  const items = db
    .prepare(
      `SELECT a.id, a.patient_id AS patientId, a.appointment_at AS appointmentAt, a.notes,
              p.name AS patientName, p.sex
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       ${whereSql}
       ORDER BY a.appointment_at
       LIMIT @limit OFFSET @offset`
    )
    .all({ ...params, limit, offset });

  return {
    items,
    total: total.total,
    limit,
    offset,
  };
});

app.post('/appointments', async (request, reply) => {
  const parsed = createAppointmentSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Dados inválidos', issues: parsed.error.issues });
  }

  const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(parsed.data.patientId);
  if (!patient) {
    return reply.status(404).send({ message: 'Paciente não encontrado' });
  }

  const result = db
    .prepare(
      `INSERT INTO appointments (patient_id, appointment_at, notes)
       VALUES (@patientId, @appointmentAt, @notes)`
    )
    .run(parsed.data);

  return reply.status(201).send({ id: result.lastInsertRowid });
});

app.post('/visits/walkin', async (request, reply) => {
  const parsed = createWalkinVisitSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Dados inválidos', issues: parsed.error.issues });
  }

  const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(parsed.data.patientId);
  if (!patient) {
    return reply.status(404).send({ message: 'Paciente não encontrado' });
  }

  const attendedAt = parsed.data.attendedAt ?? new Date().toISOString();

  const result = db
    .prepare(
      `INSERT INTO visits (patient_id, visit_type, attended_at, notes)
       VALUES (@patientId, 'walkin', @attendedAt, @notes)`
    )
    .run({
      patientId: parsed.data.patientId,
      attendedAt,
      notes: parsed.data.notes,
    });

  return reply.status(201).send({ id: result.lastInsertRowid });
});

app.post('/visits/from-appointment', async (request, reply) => {
  const parsed = createVisitFromAppointmentSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ message: 'Dados inválidos', issues: parsed.error.issues });
  }

  const appointment = db
    .prepare('SELECT id, patient_id AS patientId FROM appointments WHERE id = ?')
    .get(parsed.data.appointmentId) as { id: number; patientId: number } | undefined;

  if (!appointment) {
    return reply.status(404).send({ message: 'Agendamento não encontrado' });
  }

  const attendedAt = parsed.data.attendedAt ?? new Date().toISOString();

  const transaction = db.transaction(() => {
    const visitResult = db
      .prepare(
        `INSERT INTO visits (patient_id, visit_type, attended_at, scheduled_appointment_id, notes)
         VALUES (@patientId, 'scheduled', @attendedAt, @appointmentId, @notes)`
      )
      .run({
        patientId: appointment.patientId,
        appointmentId: appointment.id,
        attendedAt,
        notes: parsed.data.notes,
      });

    return visitResult.lastInsertRowid;
  });

  const id = transaction();
  return reply.status(201).send({ id });
});

app.get('/dashboard', async (request, reply) => {
  const query = request.query as { from?: string; to?: string; sex?: string };

  if (!query.from || !query.to) {
    return reply.status(400).send({ message: 'Parâmetros from e to são obrigatórios' });
  }

  const sex = query.sex && query.sex !== 'all' ? sexSchema.safeParse(query.sex) : { success: true };
  if (!sex.success) {
    return reply.status(400).send({ message: 'Sexo inválido' });
  }

  const from = dayjs(query.from).startOf('day').toISOString();
  const to = dayjs(query.to).endOf('day').toISOString();

  const sexFilter = query.sex && query.sex !== 'all' ? 'AND p.sex = @sex' : '';
  const params = query.sex && query.sex !== 'all' ? { from, to, sex: query.sex } : { from, to };

  const total = db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM visits v
       JOIN patients p ON p.id = v.patient_id
       WHERE v.attended_at BETWEEN @from AND @to
       ${sexFilter}`
    )
    .get(params) as { total: number };

  const peakHours = db
    .prepare(
      `SELECT strftime('%H:00', v.attended_at) AS hourSlot, COUNT(*) AS count
       FROM visits v
       JOIN patients p ON p.id = v.patient_id
       WHERE v.attended_at BETWEEN @from AND @to
       ${sexFilter}
       GROUP BY strftime('%H', v.attended_at)
       ORDER BY count DESC, hourSlot ASC
       LIMIT 5`
    )
    .all(params);

  return {
    totalVisits: total.total,
    peakHours,
  };
});

const PORT = Number(process.env.PORT ?? 3333);
const HOST = process.env.HOST ?? '0.0.0.0';

app.listen({ port: PORT, host: HOST }).then(() => {
  app.log.info(`API disponível em http://${HOST}:${PORT}`);
});
