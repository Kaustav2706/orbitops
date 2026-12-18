import { z } from 'zod';

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

function isValidDateInput(value: string): boolean {
  if (!ISO_DATE_ONLY_REGEX.test(value) && !ISO_DATETIME_REGEX.test(value)) {
    return false;
  }
  const parsed = new Date(ISO_DATE_ONLY_REGEX.test(value) ? `${value}T00:00:00.000Z` : value);
  return !Number.isNaN(parsed.getTime());
}

export function parseFilterBoundaryDate(value: string, bound: 'start' | 'end'): Date {
  if (ISO_DATE_ONLY_REGEX.test(value)) {
    return new Date(bound === 'start' ? `${value}T00:00:00.000Z` : `${value}T23:59:59.999Z`);
  }
  return new Date(value);
}

const isoDateOrDateTimeSchema = z
  .string()
  .trim()
  .refine(isValidDateInput, 'Must be a valid YYYY-MM-DD date or ISO-8601 datetime with timezone');

export const listAuditEventsQuerySchema = z
  .object({
    action: z.string().trim().min(1).max(100).optional(),
    entityType: z.string().trim().min(1).max(64).optional(),
    entityId: z.string().trim().min(1).max(128).optional(),
    actorId: z.string().uuid('actorId must be a valid UUID').optional(),
    from: isoDateOrDateTimeSchema.optional(),
    to: isoDateOrDateTimeSchema.optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict()
  .refine(
    (data) => {
      if (!data.from || !data.to) return true;
      const start = parseFilterBoundaryDate(data.from, 'start');
      const end = parseFilterBoundaryDate(data.to, 'end');
      return start.getTime() <= end.getTime();
    },
    {
      message: '"from" date must not be later than "to" date',
      path: ['from'],
    },
  );

export type ListAuditEventsQuery = z.infer<typeof listAuditEventsQuerySchema>;
