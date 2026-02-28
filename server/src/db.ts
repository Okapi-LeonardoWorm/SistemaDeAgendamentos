import Database from 'better-sqlite3';
import path from 'node:path';

const dbPath = path.resolve(process.cwd(), 'data.sqlite');

export const db = new Database(dbPath);

db.pragma('foreign_keys = ON');

function ensurePatientsSchema() {
  const columns = db
    .prepare("PRAGMA table_info('patients')")
    .all() as Array<{ name: string; notnull: number }>;

  if (columns.length === 0) {
    return;
  }

  const cpfColumn = columns.find((column) => column.name === 'cpf');
  const needsMigration = cpfColumn?.notnull === 1;

  if (!needsMigration) {
    return;
  }

  const migrate = db.transaction(() => {
    db.exec(`
      CREATE TABLE patients_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT,
        birth_date TEXT,
        cpf TEXT,
        rg TEXT,
        sex TEXT CHECK (sex IN ('masculino', 'feminino', 'outro')) DEFAULT 'outro',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT INTO patients_new (id, name, phone, birth_date, cpf, rg, sex, created_at)
      SELECT
        id,
        name,
        NULLIF(phone, ''),
        NULLIF(birth_date, ''),
        NULLIF(cpf, ''),
        NULLIF(rg, ''),
        COALESCE(NULLIF(sex, ''), 'outro'),
        created_at
      FROM patients;

      DROP TABLE patients;
      ALTER TABLE patients_new RENAME TO patients;
    `);
  });

  migrate();
}

db.exec(`
  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    birth_date TEXT,
    cpf TEXT,
    rg TEXT,
    sex TEXT CHECK (sex IN ('masculino', 'feminino', 'outro')) DEFAULT 'outro',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL,
    appointment_at TEXT NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (patient_id) REFERENCES patients(id)
  );

  CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL,
    visit_type TEXT NOT NULL CHECK (visit_type IN ('scheduled', 'walkin')),
    attended_at TEXT NOT NULL,
    scheduled_appointment_id INTEGER,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (patient_id) REFERENCES patients(id),
    FOREIGN KEY (scheduled_appointment_id) REFERENCES appointments(id)
  );

  CREATE INDEX IF NOT EXISTS idx_patients_sex ON patients(sex);
  CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(name);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_cpf_unique
    ON patients(cpf)
    WHERE cpf IS NOT NULL AND cpf <> '';
  CREATE INDEX IF NOT EXISTS idx_appointments_datetime ON appointments(appointment_at);
  CREATE INDEX IF NOT EXISTS idx_appointments_patient_id ON appointments(patient_id);
  CREATE INDEX IF NOT EXISTS idx_visits_datetime ON visits(attended_at);
  CREATE INDEX IF NOT EXISTS idx_visits_scheduled_appointment_id ON visits(scheduled_appointment_id);
`);

ensurePatientsSchema();
