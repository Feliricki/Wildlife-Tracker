import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { describeLoadError } from './load-errors';

const http = (status: number) => new HttpErrorResponse({ status });

describe('describeLoadError', () => {
  it('tells an unreachable server from a refusal, and only suggests retrying what may work', () => {
    expect(describeLoadError(http(0), 'The studies')).toMatchObject({ retryable: true, message: expect.stringContaining('could not be reached') });
    expect(describeLoadError(http(403), 'The animals')).toMatchObject({ retryable: false, message: expect.stringContaining("don't have access") });
    expect(describeLoadError(http(401), 'The animals').message).toContain('not logged in');
    expect(describeLoadError(http(404), 'The animals').retryable).toBe(false);
  });

  it('explains throttling, timeouts and server faults', () => {
    expect(describeLoadError(http(429), 'X').message).toContain('too many requests');
    expect(describeLoadError(http(504), 'X').message).toContain('too long');
    expect(describeLoadError(http(502), 'X').message).toContain('error 502');
  });

  it('falls back to a general message for anything else', () => {
    expect(describeLoadError(new Error('boom'), 'The studies')).toMatchObject({ retryable: true, message: expect.stringContaining('The studies could not be loaded') });
  });
});
