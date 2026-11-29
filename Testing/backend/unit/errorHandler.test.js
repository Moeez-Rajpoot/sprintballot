// Unit tests for middleware/errorHandler.ts
// Whatever goes wrong inside the back end, the answer must always have the same shape:
//   { error: { code, message } }
// and an unexpected crash must never show technical details to the outside.

import { errorHandler } from '../../../backend/src/middleware/errorHandler';
import { HttpError } from '../../../backend/src/errors';

// A tiny pretend "response" that remembers the status and the body that were sent.
function fakeResponse() {
  const response = {
    statusCode: null,
    sentBody: null,
    status(code) {
      response.statusCode = code;
      return response;
    },
    json(body) {
      response.sentBody = body;
      return response;
    },
  };
  return response;
}

describe('errorHandler', () => {
  it('sends the status, code and message of an error we threw on purpose', () => {
    const response = fakeResponse();

    errorHandler(new HttpError(409, 'EMAIL_TAKEN', 'Already used.'), {}, response, () => {});

    expect(response.statusCode).toBe(409);
    expect(response.sentBody).toEqual({ error: { code: 'EMAIL_TAKEN', message: 'Already used.' } });
  });

  it('hides the details of an unexpected crash', () => {
    // A crash that mentions something secret. We silence the log line for this test.
    const response = fakeResponse();
    const secretCrash = new Error('connection to database at 10.0.0.5 with password hunter2 failed');
    const silence = vi.spyOn(console, 'error').mockImplementation(() => {});

    errorHandler(secretCrash, {}, response, () => {});
    silence.mockRestore();

    // The outside only sees a general message
    expect(response.statusCode).toBe(500);
    expect(response.sentBody.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.sentBody)).not.toContain('hunter2');
    expect(JSON.stringify(response.sentBody)).not.toContain('10.0.0.5');
  });
});
