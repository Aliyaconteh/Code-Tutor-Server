import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSupabase = {
  auth: { getUser: vi.fn() },
  from: vi.fn(),
};

vi.mock('../src/config/supabase.js', () => ({ supabase: mockSupabase }));

const { authenticate, optionalAuth } = await import('../src/middleware/authMiddleware.js');

function mockRes() {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

function selectChain(profile) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: profile, error: null }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// Report Table 6.1: "Invalid login — Incorrect password — System rejects
// request with an appropriate error message — Pass". At the API layer this
// is enforced by rejecting requests with a missing or invalid token.
describe('authenticate middleware', () => {
  it('rejects requests with no Authorization header', async () => {
    const req = { headers: {} };
    const res = mockRes();
    const next = vi.fn();

    await authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects requests bearing a token Supabase cannot verify', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: null, error: new Error('bad token') });
    const req = { headers: { authorization: 'Bearer invalid-token' } };
    const res = mockRes();
    const next = vi.fn();

    await authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('attaches the resolved user and calls next() for a valid token', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({
      data: { user: { id: 'user-1', email: 'a@b.com', created_at: '2026-01-01', user_metadata: {} } },
      error: null,
    });
    mockSupabase.from.mockReturnValue(
      selectChain({ id: 'user-1', name: 'Aliya', email: 'a@b.com', avatar_url: null, created_at: '2026-01-01' })
    );

    const req = { headers: { authorization: 'Bearer valid-token' } };
    const res = mockRes();
    const next = vi.fn();

    await authenticate(req, res, next);

    expect(req.user).toMatchObject({ id: 'user-1', name: 'Aliya' });
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('falls back to auth metadata when no application-level profile row exists yet', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({
      data: {
        user: {
          id: 'user-2',
          email: 'new@b.com',
          created_at: '2026-01-01',
          user_metadata: { name: 'New User' },
        },
      },
      error: null,
    });
    mockSupabase.from.mockReturnValue(selectChain(null));

    const req = { headers: { authorization: 'Bearer valid-token' } };
    const res = mockRes();
    const next = vi.fn();

    await authenticate(req, res, next);

    expect(req.user).toMatchObject({ id: 'user-2', name: 'New User', email: 'new@b.com' });
    expect(next).toHaveBeenCalledOnce();
  });
});

describe('optionalAuth middleware', () => {
  it('proceeds without a user when no Authorization header is present', async () => {
    const req = { headers: {} };
    const res = mockRes();
    const next = vi.fn();

    await optionalAuth(req, res, next);

    expect(req.user).toBeUndefined();
    expect(next).toHaveBeenCalledOnce();
  });

  it('proceeds without a user (rather than failing the request) when token verification throws', async () => {
    mockSupabase.auth.getUser.mockRejectedValue(new Error('network error'));
    const req = { headers: { authorization: 'Bearer whatever' } };
    const res = mockRes();
    const next = vi.fn();

    await optionalAuth(req, res, next);

    expect(req.user).toBeUndefined();
    expect(next).toHaveBeenCalledOnce();
  });
});
