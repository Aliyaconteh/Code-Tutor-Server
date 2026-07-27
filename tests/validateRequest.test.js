import { describe, it, expect, vi } from 'vitest';
import { validationResult } from 'express-validator';
import { validateRequest, sanitizeInput } from '../src/middleware/validateRequest.js';

vi.mock('express-validator', () => ({
  validationResult: vi.fn(),
}));

function mockRes() {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe('validateRequest', () => {
  it('calls next() when there are no validation errors', () => {
    validationResult.mockReturnValue({ isEmpty: () => true, array: () => [] });
    const next = vi.fn();
    const res = mockRes();

    validateRequest({}, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('returns 400 with the field-level details when validation fails', () => {
    validationResult.mockReturnValue({
      isEmpty: () => false,
      array: () => [{ path: 'email', msg: 'Invalid email', value: 'not-an-email' }],
    });
    const next = vi.fn();
    const res = mockRes();

    validateRequest({}, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        details: [{ field: 'email', message: 'Invalid email', value: 'not-an-email' }],
      })
    );
  });
});

describe('sanitizeInput', () => {
  it('trims strings and strips angle brackets to blunt basic stored-XSS payloads', () => {
    const req = { body: { summary: '  <script>alert(1)</script>  ' }, query: {}, params: {} };
    const next = vi.fn();

    sanitizeInput(req, {}, next);

    expect(req.body.summary).toBe('scriptalert(1)/script');
    expect(next).toHaveBeenCalledOnce();
  });

  it('recurses into nested objects and arrays', () => {
    const req = {
      body: { tags: ['<a>', 'clean'], nested: { note: '<b>bold</b>' } },
      query: {},
      params: {},
    };
    const next = vi.fn();

    sanitizeInput(req, {}, next);

    expect(req.body.tags).toEqual(['a', 'clean']);
    expect(req.body.nested.note).toBe('bbold/b');
    expect(next).toHaveBeenCalledOnce();
  });

  it('leaves non-string, non-object values untouched', () => {
    const req = { body: { count: 5, active: true }, query: {}, params: {} };
    const next = vi.fn();

    sanitizeInput(req, {}, next);

    expect(req.body).toEqual({ count: 5, active: true });
  });
});
