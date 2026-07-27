import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSupabase = { from: vi.fn(), rpc: vi.fn() };

vi.mock('../src/config/supabase.js', () => ({ supabase: mockSupabase }));

const { getAnalysis } = await import('../src/controllers/analysisController.js');

function mockRes() {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

function analysesChain(row) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: row, error: row ? null : new Error('not found') }),
  };
}

function chatsChain(rows) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({ data: rows, error: null }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// Regression test: a fresh analysis (analysisService.analyzeCode) returns
// bugs/security/optimizations directly, but the DB stores them under
// bugs_report/security_report/optimization_report. Loading a saved analysis
// from History must expose the same bugs/security/optimizations keys the
// frontend reads, or the Issues/Optimizations tabs render blank.
describe('getAnalysis', () => {
  it('aliases the *_report DB columns to bugs/security/optimizations for the frontend', async () => {
    const dbRow = {
      id: 'analysis-1',
      language: 'python',
      bugs_report: [{ line: 3, severity: 'high', description: 'Off-by-one error' }],
      security_report: [{ line: 7, severity: 'medium', type: 'injection', description: 'Unsanitized input' }],
      optimization_report: [{ type: 'performance', description: 'Use a set instead of a list' }],
      line_explanations: [{ line: 1, code: 'def f():', explanation: 'defines a function' }],
    };
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'analyses') return analysesChain(dbRow);
      if (table === 'chats') return chatsChain([]);
      throw new Error(`unexpected table: ${table}`);
    });

    const req = { params: { id: 'analysis-1' }, user: { id: 'user-1' } };
    const res = mockRes();

    // asyncHandler fires the wrapped promise without returning it, so
    // `await getAnalysis(...)` resolves before the handler actually
    // finishes — poll for the real completion signal instead.
    getAnalysis(req, res, vi.fn());
    await vi.waitFor(() => expect(res.json).toHaveBeenCalled());

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          analysis: expect.objectContaining({
            bugs: dbRow.bugs_report,
            security: dbRow.security_report,
            optimizations: dbRow.optimization_report,
          }),
        }),
      })
    );
  });

  it('returns a 404-style error when the analysis is not found', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'analyses') return analysesChain(null);
      return chatsChain([]);
    });

    const req = { params: { id: 'missing' }, user: { id: 'user-1' } };
    const res = mockRes();
    const next = vi.fn();

    getAnalysis(req, res, next);
    await vi.waitFor(() => expect(next).toHaveBeenCalled());

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
  });
});
