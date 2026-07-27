import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGenerateContent, mockOpenAICreate, mockSupabase } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
  mockOpenAICreate: vi.fn(),
  mockSupabase: { from: vi.fn() },
}));

// Both providers are "configured" with dummy keys so both fallback branches
// are reachable in tests, independent of whatever is (or isn't) in the local
// .env on the machine running the suite.
vi.mock('../src/config/index.js', () => ({
  config: {
    ai: { geminiApiKey: 'test-gemini-key', openaiApiKey: 'test-openai-key', defaultProvider: 'gemini' },
    nodeEnv: 'test',
  },
}));

vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: vi.fn().mockImplementation(function () {
    return { getGenerativeModel: () => ({ generateContent: mockGenerateContent }) };
  }),
}));

vi.mock('openai', () => ({
  default: vi.fn().mockImplementation(function () {
    return { chat: { completions: { create: mockOpenAICreate } } };
  }),
}));

vi.mock('../src/config/supabase.js', () => ({ supabase: mockSupabase }));

const { analysisService, extractJson } = await import('../src/services/analysisService.js');

function geminiResolves(text) {
  mockGenerateContent.mockResolvedValue({ response: { text: () => text } });
}

function insertResolves(row) {
  mockSupabase.from.mockReturnValue({
    insert: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: row, error: null }),
      }),
    }),
  });
}

// Like insertResolves, but hands back the `insert` spy so a test can assert
// on exactly what payload was sent to Supabase.
function insertResolvesCapturing(row) {
  const insertSpy = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({
      single: vi.fn().mockResolvedValue({ data: row, error: null }),
    }),
  });
  mockSupabase.from.mockReturnValue({ insert: insertSpy });
  return insertSpy;
}

const VALID_ANALYSIS_JSON = JSON.stringify({
  language: 'python',
  framework: null,
  paradigm: 'Procedural',
  summary: 'A simple script.',
  line_explanations: [],
  time_complexity: 'O(n)',
  space_complexity: 'O(1)',
  bugs: [],
  security: [],
  optimizations: [],
  refactored_code: 'print(1)',
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('extractJson', () => {
  it('parses a clean JSON object', () => {
    expect(extractJson('{"a": 1}')).toEqual({ a: 1 });
  });

  it('extracts JSON embedded in surrounding prose/markdown fences', () => {
    const text = '```json\n{"a": 1, "b": "two"}\n```';
    expect(extractJson(text)).toEqual({ a: 1, b: 'two' });
  });

  // Report Table 6.1: "Malformed AI response — Simulated non-JSON response
  // from Gemini — Backend validation rejects response and returns a
  // graceful error — Pass"
  it('throws a descriptive error when the response contains no JSON at all', () => {
    expect(() => extractJson('Sorry, I cannot analyze this right now.')).toThrow(
      'No JSON found in AI response'
    );
  });

  it('throws a descriptive error when the extracted braces are not valid JSON', () => {
    expect(() => extractJson('{not: valid, json}')).toThrow('Failed to parse AI response as JSON');
  });
});

describe('analysisService.analyzeCode', () => {
  it('calls Gemini, parses the response, and persists the analysis', async () => {
    geminiResolves(VALID_ANALYSIS_JSON);
    insertResolves({ id: 'analysis-1', language: 'python', ai_provider: 'gemini' });

    const result = await analysisService.analyzeCode('print(1)', 'python', 'gemini', 'user-1');

    expect(mockGenerateContent).toHaveBeenCalledOnce();
    expect(mockOpenAICreate).not.toHaveBeenCalled();
    expect(result).toMatchObject({ id: 'analysis-1', language: 'python' });
    expect(result.bugs).toEqual([]);
  });

  it('falls back to OpenAI when Gemini fails, and still persists the result', async () => {
    mockGenerateContent.mockRejectedValue(new Error('Gemini overloaded'));
    mockOpenAICreate.mockResolvedValue({
      choices: [{ message: { content: VALID_ANALYSIS_JSON } }],
    });
    insertResolves({ id: 'analysis-2', language: 'python', ai_provider: 'openai' });

    const result = await analysisService.analyzeCode('print(1)', 'python', 'gemini', 'user-1');

    expect(mockGenerateContent).toHaveBeenCalledOnce();
    expect(mockOpenAICreate).toHaveBeenCalledOnce();
    expect(result.ai_provider).toBe('openai');
  });

  // Regression test: a verbose (but validly-JSON) time_complexity like
  // "O(n) where n is the length of the input array, since we iterate over
  // it once" is longer than the analyses.complexity_time VARCHAR(50)
  // column and used to crash the save with a raw Postgres 22001 error
  // ("value too long for type character varying(50)"), turning a
  // successful analysis into a 500. The AI's wording shouldn't be able to
  // break the save.
  it('clamps overly long language/framework/complexity fields to the DB column widths before inserting', async () => {
    const verboseJson = JSON.stringify({
      language: 'python',
      framework: null,
      paradigm: 'A'.repeat(150),
      summary: 'A simple script.',
      line_explanations: [],
      time_complexity: 'O(n) where n is the length of the input array, since we iterate over it once',
      space_complexity: 'O(1), constant extra space regardless of input size because no auxiliary structures are allocated',
      bugs: [],
      security: [],
      optimizations: [],
      refactored_code: 'print(1)',
    });
    geminiResolves(verboseJson);
    const insertSpy = insertResolvesCapturing({ id: 'analysis-3', language: 'python' });

    await analysisService.analyzeCode('print(1)', 'python', 'gemini', 'user-1');

    const payload = insertSpy.mock.calls[0][0];
    expect(payload.complexity_time.length).toBeLessThanOrEqual(50);
    expect(payload.complexity_space.length).toBeLessThanOrEqual(50);
    expect(payload.paradigm.length).toBeLessThanOrEqual(100);
    expect(payload.language).toBe('python');
  });

  it('rejects when the AI response cannot be parsed as JSON, without touching the database', async () => {
    geminiResolves('I cannot help with that request.');

    await expect(
      analysisService.analyzeCode('print(1)', 'python', 'gemini', 'user-1')
    ).rejects.toThrow('No JSON found in AI response');

    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it('surfaces a clear error when persisting the analysis fails', async () => {
    geminiResolves(VALID_ANALYSIS_JSON);
    mockSupabase.from.mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: new Error('db unavailable') }),
        }),
      }),
    });

    await expect(
      analysisService.analyzeCode('print(1)', 'python', 'gemini', 'user-1')
    ).rejects.toThrow('Failed to save analysis to database');
  });
});
