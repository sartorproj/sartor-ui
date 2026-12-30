import createClient from 'openapi-fetch';
import { asRecord, BadRequestError, EndpointUnavailableError, nonEmptyString } from '../api';
import type { components, paths } from './schema';

export type Schemas = components['schemas'];

const origin = () => (typeof location === 'undefined' ? 'http://localhost' : location.origin);

export const v2 = createClient<paths>({
  baseUrl: `${import.meta.env.VITE_API_URL || origin()}/api/v2`,
  // Looked up for every request, so that tests can replace it.
  fetch: (request) => globalThis.fetch(request),
});

/** An error answer of the API v2, or of a proxy before it. */
export class ProblemError extends Error {
  readonly status: number;
  /** As in the specification, for example database_unavailable; undefined when a proxy answered. */
  readonly code?: string;
  readonly choices: string[];

  constructor(message: string, status: number, code?: string, choices: string[] = []) {
    super(message);
    this.name = 'ProblemError';
    this.status = status;
    this.code = code;
    this.choices = choices;
  }
}

export const isProblem = (error: unknown, code: string): error is ProblemError => error instanceof ProblemError && error.code === code;

/** Errors that the same request gets again. */
export const isFinal = (error: unknown) =>
  error instanceof EndpointUnavailableError || error instanceof BadRequestError || (error instanceof ProblemError && error.status < 500);

export const retryUnlessFinal = (failures: number, error: unknown) => !isFinal(error) && failures < 2;

function problemOf(status: number, body: unknown): Error {
  const raw = asRecord(body);
  const code = nonEmptyString(raw.code);
  const detail = nonEmptyString(raw.detail);
  // Without a problem document nobody knows the path: the server is too old for the API v2.
  if (status === 404 && !code) return new EndpointUnavailableError();
  if (!code) return new ProblemError(status === 502 || status === 503 || status === 504 ? `The Sartor server can't be reached (status ${status})` : `The request failed with status ${status}`, status);
  const choices = Array.isArray(raw.choices) ? raw.choices.filter((c): c is string => typeof c === 'string') : [];
  if (status === 400 && choices.length === 0) return new BadRequestError(detail);
  return new ProblemError(detail ?? nonEmptyString(raw.title) ?? `The request failed with status ${status}`, status, code, choices);
}

/** The answer of a request, or an error with the server's message. */
export async function unwrap<T>(request: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  let result;
  try {
    result = await request;
  } catch (error) {
    // Not JSON, although the status says that all is well: another server answers here.
    if (error instanceof SyntaxError) throw new ProblemError('The answer is not one of the Sartor API', 0);
    throw new ProblemError("The Sartor server can't be reached", 0);
  }
  const { data, error, response } = result;
  if (!response.ok) throw problemOf(response.status, error);
  if (!data || typeof data !== 'object') throw new ProblemError('The server sent an empty answer', response.status);
  return data;
}
