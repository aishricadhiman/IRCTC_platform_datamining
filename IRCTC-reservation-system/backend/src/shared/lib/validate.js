import { HttpError } from './errors.js';

// Parses input with a zod schema and converts failures into a 422 response
// whose details list every invalid field, so forms can highlight them.
export function parse(schema, input) {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
  const message = details[0]?.message ?? 'Invalid request';
  throw new HttpError(422, 'VALIDATION_ERROR', message, details);
}
