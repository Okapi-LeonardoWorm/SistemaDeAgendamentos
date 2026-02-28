import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db';

type MockPerson = {
  nome?: string;
  cpf?: string;
  rg?: string;
  data_nasc?: string;
  sexo?: string;
  celular?: string;
  telefone_fixo?: string;
};

function parseBirthDate(value?: string): string | null {
  if (!value) return null;

  const trimmed = value.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;

  const [, day, month, year] = match;
  return `${year}-${month}-${day}`;
}

function parseSex(value?: string): 'masculino' | 'feminino' | 'outro' {
  if (!value) return 'outro';
  const normalized = value.trim().toLowerCase();
  if (normalized === 'masculino') return 'masculino';
  if (normalized === 'feminino') return 'feminino';
  return 'outro';
}

function parsePhone(person: MockPerson): string | null {
  const phone = person.celular?.trim() || person.telefone_fixo?.trim();
  return phone || null;
}

function parseCpf(value?: string): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, '');
  return digits || null;
}

function parseRg(value?: string): string | null {
  const rg = value?.trim();
  return rg || null;
}

function resolveJsonPath(argPath?: string): string {
  const candidates = [
    argPath,
    path.resolve(process.cwd(), '../MockData-pessoas.json'),
    path.resolve(process.cwd(), 'MockData-pessoas.json'),
    path.resolve(process.cwd(), '../../MockData-pessoas.json'),
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error('Arquivo MockData-pessoas.json não encontrado. Informe o caminho no comando.');
}

function main() {
  const inputPath = resolveJsonPath(process.argv[2]);
  const raw = fs.readFileSync(inputPath, 'utf-8');
  const rows = JSON.parse(raw) as MockPerson[];

  if (!Array.isArray(rows)) {
    throw new Error('O JSON precisa conter um array de pessoas.');
  }

  const insert = db.prepare(
    `INSERT OR IGNORE INTO patients (name, phone, birth_date, cpf, rg, sex)
     VALUES (@name, @phone, @birthDate, @cpf, @rg, @sex)`
  );

  let inserted = 0;
  let skipped = 0;
  let invalid = 0;

  const tx = db.transaction(() => {
    for (const person of rows) {
      const name = person.nome?.trim();

      if (!name) {
        invalid += 1;
        continue;
      }

      const result = insert.run({
        name,
        phone: parsePhone(person),
        birthDate: parseBirthDate(person.data_nasc),
        cpf: parseCpf(person.cpf),
        rg: parseRg(person.rg),
        sex: parseSex(person.sexo),
      });

      if (result.changes > 0) {
        inserted += 1;
      } else {
        skipped += 1;
      }
    }
  });

  tx();

  console.log('Importação concluída.');
  console.log(`Arquivo: ${inputPath}`);
  console.log(`Total no JSON: ${rows.length}`);
  console.log(`Inseridos: ${inserted}`);
  console.log(`Ignorados (duplicados): ${skipped}`);
  console.log(`Inválidos (sem nome): ${invalid}`);
}

main();
