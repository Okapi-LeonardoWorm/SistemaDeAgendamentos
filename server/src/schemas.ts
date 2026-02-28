import { z } from 'zod';

export const sexSchema = z.enum(['masculino', 'feminino', 'outro']);

const optionalText = z.preprocess(
  (value) => {
    if (typeof value !== 'string') {
      return value;
    }
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  },
  z.string().optional()
);

const optionalBirthDate = z.preprocess(
  (value) => {
    if (typeof value !== 'string') {
      return value;
    }
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  },
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
);

export const createPatientSchema = z.object({
  name: z.string().trim().min(1),
  phone: optionalText,
  birthDate: optionalBirthDate,
  cpf: optionalText,
  rg: optionalText,
  sex: sexSchema.optional(),
});

export const createAppointmentSchema = z.object({
  patientId: z.number().int().positive(),
  appointmentAt: z.string().min(10),
  notes: z.string().optional(),
});

export const createWalkinVisitSchema = z.object({
  patientId: z.number().int().positive(),
  attendedAt: z.string().optional(),
  notes: z.string().optional(),
});

export const createVisitFromAppointmentSchema = z.object({
  appointmentId: z.number().int().positive(),
  attendedAt: z.string().optional(),
  notes: z.string().optional(),
});
