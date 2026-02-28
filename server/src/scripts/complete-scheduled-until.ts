import { db } from '../db';

const CUTOFF_DATE = '2026-02-26';
const CUTOFF_END = `${CUTOFF_DATE}T23:59:59`;

type AppointmentToComplete = {
  id: number;
  patientId: number;
  appointmentAt: string;
  notes: string | null;
};

function main() {
  const appointments = db
    .prepare(
      `SELECT a.id,
              a.patient_id AS patientId,
              a.appointment_at AS appointmentAt,
              a.notes
       FROM appointments a
       WHERE a.appointment_at <= @cutoffEnd
         AND NOT EXISTS (
           SELECT 1
           FROM visits v
           WHERE v.scheduled_appointment_id = a.id
         )`
    )
    .all({ cutoffEnd: CUTOFF_END }) as AppointmentToComplete[];

  if (appointments.length === 0) {
    console.log(`Nenhum agendamento pendente encontrado até ${CUTOFF_DATE}.`);
    return;
  }

  const insertVisit = db.prepare(
    `INSERT INTO visits (patient_id, visit_type, attended_at, scheduled_appointment_id, notes)
     VALUES (@patientId, 'scheduled', @attendedAt, @appointmentId, @notes)`
  );

  let completed = 0;

  const tx = db.transaction(() => {
    for (const appointment of appointments) {
      insertVisit.run({
        patientId: appointment.patientId,
        attendedAt: appointment.appointmentAt,
        appointmentId: appointment.id,
        notes: appointment.notes,
      });

      completed += 1;
    }
  });

  tx();

  console.log('Conciliação de agendamentos concluída.');
  console.log(`Data limite: ${CUTOFF_DATE}`);
  console.log(`Agendamentos concluídos: ${completed}`);
}

main();
