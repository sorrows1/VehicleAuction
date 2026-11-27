import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message });
    return;
  }
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    const field = issue.path.join('.');
    res.status(400).json({ message: [field, issue.message].filter(Boolean).join(' — ') });
    return;
  }
  if (error.type === 'entity.too.large') {
    res.status(413).json({ message: 'The request is too large.' });
    return;
  }
  if (error.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'Send a valid JSON body.' });
    return;
  }
  console.error(error instanceof Error ? error.stack : 'Unknown API error.');
  res.status(500).json({ message: 'Something went wrong. Try again.' });
};
