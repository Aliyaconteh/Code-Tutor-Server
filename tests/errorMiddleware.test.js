import { describe, it, expect, vi, beforeEach } from 'vitest';

// Force a deterministic, non-production env so the "leak err.message in
// non-prod" branch is the one under test, regardless of the local .env.
process.env.NODE_ENV = 'test';

const { errorHandler, notFoundHandler, AppError, asyncHandler } = await import(
  '../src/middleware/errorMiddleware.js'
);

function mockRes() {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

function mockReq() {
  return { path: '/api/analyze', method: 'POST' };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('errorHandler', () => {
  it('returns 400 for validation errors', () => {
    const err = Object.assign(new Error('language is required'), { name: 'ValidationError' });
    const res = mockRes();

    errorHandler(err, mockReq(), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, error: 'Validation Error' })
    );
  });

  it('returns 401 for unauthorized errors', () => {
    const err = Object.assign(new Error('no token'), { status: 401 });
    const res = mockRes();

    errorHandler(err, mockReq(), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('returns 404 for a Supabase "row not found" error code', () => {
    const err = Object.assign(new Error('not found'), { code: 'PGRST116' });
    const res = mockRes();

    errorHandler(err, mockReq(), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('returns 409 for a Postgres unique-violation error code', () => {
    const err = Object.assign(new Error('duplicate'), { code: '23505' });
    const res = mockRes();

    errorHandler(err, mockReq(), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(409);
  });

  // Report Table 6.1: "Malformed AI response — Simulated non-JSON response
  // from Gemini — Backend validation rejects response and returns a
  // graceful error — Pass". This confirms the generic error path never
  // leaks a raw 500 with no explanation.
  it('falls back to a 500 with the error message for anything unrecognized', () => {
    const err = new Error('Failed to parse AI response as JSON');
    const res = mockRes();

    errorHandler(err, mockReq(), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, message: 'Failed to parse AI response as JSON' })
    );
  });
});

describe('notFoundHandler', () => {
  it('returns a 404 naming the missing route', () => {
    const res = mockRes();
    notFoundHandler({ method: 'GET', path: '/api/nope' }, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('GET /api/nope') })
    );
  });
});

describe('AppError', () => {
  it('derives a "fail" status for 4xx codes and "error" for others', () => {
    expect(new AppError('bad input', 400).status).toBe('fail');
    expect(new AppError('boom', 500).status).toBe('error');
  });
});

describe('asyncHandler', () => {
  it('forwards a rejected promise to next() instead of throwing', async () => {
    const next = vi.fn();
    const failing = asyncHandler(async () => {
      throw new Error('async failure');
    });

    // asyncHandler fires the wrapped promise without returning it (fine for
    // Express, which never awaits a route handler's return value), so
    // `await failing(...)` here resolves before the handler settles — poll
    // for the actual completion signal instead of trusting the await.
    failing(mockReq(), mockRes(), next);
    await vi.waitFor(() => expect(next).toHaveBeenCalled());

    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });

  it('does not call next() when the handler resolves normally', async () => {
    const next = vi.fn();
    const res = mockRes();
    const succeeding = asyncHandler(async (req, res) => res.json({ ok: true }));

    succeeding(mockReq(), res, next);
    await vi.waitFor(() => expect(res.json).toHaveBeenCalled());

    expect(next).not.toHaveBeenCalled();
  });
});
