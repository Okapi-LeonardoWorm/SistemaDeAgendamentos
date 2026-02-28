import { db } from '../db';

type PatientForSeed = {
  id: number;
  birthDate: string | null;
};

const RANGE_START = '2016-01-01';
const RANGE_END = '2026-03-15';
const MIN_PER_DAY = 2;
const MAX_PER_DAY = 120;

function randomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateTime(date: Date) {
  const datePart = formatDate(date);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${datePart}T${hours}:${minutes}:00`;
}

function parseIsoDate(isoDate: string) {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function addYears(date: Date, years: number) {
  const result = new Date(date);
  result.setFullYear(result.getFullYear() + years);
  return result;
}

function isWeekday(date: Date) {
  const day = date.getDay();
  return day >= 1 && day <= 5;
}

function buildBusinessDateTime(day: Date) {
  const useMorning = Math.random() < 0.5;

  const startMinute = useMorning ? 8 * 60 : 14 * 60;
  const endMinuteExclusive = useMorning ? 13 * 60 : 18 * 60;
  const minuteOfDay = randomInt(startMinute, endMinuteExclusive - 1);

  const hours = Math.floor(minuteOfDay / 60);
  const minutes = minuteOfDay % 60;

  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes, 0, 0);
}

function getPatientsForSeed(): Array<{ id: number; minimumAppointmentDate: Date }> {
  const rows = db
    .prepare('SELECT id, birth_date AS birthDate FROM patients')
    .all() as PatientForSeed[];

  return rows
    .filter((row) => !!row.birthDate)
    .map((row) => {
      const birthDate = parseIsoDate(row.birthDate as string);
      return {
        id: row.id,
        minimumAppointmentDate: addYears(birthDate, 1),
      };
    })
    .filter((row) => !Number.isNaN(row.minimumAppointmentDate.getTime()));
}

function main() {
  const startDate = parseIsoDate(RANGE_START);
  const endDate = parseIsoDate(RANGE_END);
  const allPatients = getPatientsForSeed();

  if (allPatients.length === 0) {
    throw new Error('Nenhum paciente com data de nascimento válida encontrado para gerar agendamentos.');
  }

  const insertAppointment = db.prepare(
    `INSERT INTO appointments (patient_id, appointment_at, notes)
     VALUES (@patientId, @appointmentAt, @notes)`
  );

  let totalDays = 0;
  let businessDays = 0;
  let daysWithoutEligiblePatients = 0;
  let insertedAppointments = 0;

  const tx = db.transaction(() => {
    for (let day = new Date(startDate); day <= endDate; day.setDate(day.getDate() + 1)) {
      totalDays += 1;

      if (!isWeekday(day)) {
        continue;
      }

      businessDays += 1;

      const eligiblePatients = allPatients.filter((patient) => patient.minimumAppointmentDate <= day);

      if (eligiblePatients.length === 0) {
        daysWithoutEligiblePatients += 1;
        continue;
      }

      const appointmentsToday = randomInt(MIN_PER_DAY, MAX_PER_DAY);

      for (let index = 0; index < appointmentsToday; index += 1) {
        const selectedPatient = eligiblePatients[randomInt(0, eligiblePatients.length - 1)];
        const appointmentAt = formatDateTime(buildBusinessDateTime(day));

        insertAppointment.run({
          patientId: selectedPatient.id,
          appointmentAt,
          notes: 'Agendamento gerado automaticamente',
        });

        insertedAppointments += 1;
      }
    }
  });

  tx();

  console.log('Geração de agendamentos concluída.');
  console.log(`Período: ${RANGE_START} até ${RANGE_END}`);
  console.log(`Dias no intervalo: ${totalDays}`);
  console.log(`Dias úteis considerados: ${businessDays}`);
  console.log(`Dias úteis sem pacientes elegíveis: ${daysWithoutEligiblePatients}`);
  console.log(`Agendamentos inseridos: ${insertedAppointments}`);
}

main();
