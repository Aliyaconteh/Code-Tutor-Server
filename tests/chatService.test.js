import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGenerateContent } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
}));

vi.mock('../src/config/index.js', () => ({
  config: { ai: { geminiApiKey: 'test-gemini-key' } },
}));

vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: vi.fn().mockImplementation(function () {
    return { getGenerativeModel: () => ({ generateContent: mockGenerateContent }) };
  }),
}));

const { chatService } = await import('../src/services/chatService.js');

const analysis = {
  language: 'Python',
  framework: null,
  paradigm: 'Procedural',
  summary: 'A script that prints numbers.',
  complexity_time: 'O(n)',
  complexity_space: 'O(1)',
  original_code: 'for i in range(10): print(i)',
};

beforeEach(() => {
  vi.clearAllMocks();
});

// Report Table 6.1: "Chat — 'Explain the time complexity of this function'
// — AI responds with a contextually relevant answer — Pass"
describe('chatService.sendMessage', () => {
  it('builds a prompt that includes the analysis context and the question, and returns the AI reply', async () => {
    mockGenerateContent.mockResolvedValue({ response: { text: () => 'It runs in O(n) time because of the single loop.' } });

    const result = await chatService.sendMessage(analysis, 'Explain the time complexity of this function');

    expect(result).toEqual({
      message: 'It runs in O(n) time because of the single loop.',
      model: 'gemini-flash-latest',
      provider: 'gemini',
    });

    const promptSent = mockGenerateContent.mock.calls[0][0];
    expect(promptSent).toContain('Python');
    expect(promptSent).toContain('A script that prints numbers.');
    expect(promptSent).toContain('Explain the time complexity of this function');
  });

  it('falls back to the next Gemini model when the first one fails', async () => {
    mockGenerateContent
      .mockRejectedValueOnce(new Error('gemini-flash-latest overloaded'))
      .mockResolvedValueOnce({ response: { text: () => 'Fallback answer.' } });

    const result = await chatService.sendMessage(analysis, 'Why is this slow?');

    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ message: 'Fallback answer.', model: 'gemini-3.5-flash' });
  });

  it('throws a graceful, user-facing error when every model fails', async () => {
    mockGenerateContent.mockRejectedValue(new Error('service unavailable'));

    await expect(chatService.sendMessage(analysis, 'Why is this slow?')).rejects.toThrow(
      'Unable to generate AI response'
    );
  });

  it('fills in sensible defaults when analysis fields are missing', async () => {
    mockGenerateContent.mockResolvedValue({ response: { text: () => 'ok' } });

    await chatService.sendMessage({}, 'A question with no analysis context');

    const promptSent = mockGenerateContent.mock.calls[0][0];
    expect(promptSent).toContain('Unknown');
    expect(promptSent).toContain('None detected');
    expect(promptSent).toContain('No summary available');
  });
});
