import { config } from '../config/index.js';
import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { supabase } from '../config/supabase.js';

const genAI = config.ai.geminiApiKey ? new GoogleGenerativeAI(config.ai.geminiApiKey) : null;
const openai = config.ai.openaiApiKey ? new OpenAI({ apiKey: config.ai.openaiApiKey }) : null;

const ANALYSIS_PROMPT = `You are an expert code analyzer. Analyze the provided code and return a JSON response with the following structure:

{
  "language": "string",
  "framework": "string|null",
  "paradigm": "string",
  "summary": "string",
  "line_explanations": [
    {"line": number, "code": "string", "explanation": "string"}
  ],
  "time_complexity": "string",
  "space_complexity": "string",
  "bugs": [
    {"line": number, "severity": "low|medium|high|critical", "description": "string", "suggestion": "string"}
  ],
  "security": [
    {"line": number, "severity": "low|medium|high|critical", "type": "string", "description": "string", "recommendation": "string"}
  ],
  "optimizations": [
    {"line": number, "type": "string", "description": "string", "improved_code": "string"}
  ],
  "refactored_code": "string"
}

Guidelines:
- Detect programming language automatically
- Detect framework (React, Django, Spring Boot, Laravel, Express, etc.) or return null
- Identify programming paradigm (OOP, Functional, Procedural, etc.)
- Provide clear, concise summary
- Explain key lines/blocks (not every single line)
- Estimate Big-O time and space complexity
- Find real bugs and security issues
- Provide practical optimizations
- Return a clean, refactored version of the code
- Return ONLY valid JSON, no markdown, no extra text`;

const CHAT_PROMPT = `You are a helpful code tutor. The user has uploaded code and received an analysis. They are now asking follow-up questions. 

Context:
- Language: {language}
- Framework: {framework}
- Summary: {summary}
- Original Code: {originalCode}

Answer the user's question based on this code. Be concise, helpful, and educational. If the question is unrelated to the code, politely redirect.`;

async function callGemini(prompt, model = 'gemini-flash-latest') {
  if (!genAI) throw new Error('Gemini API not configured');
  
  const generativeModel = genAI.getGenerativeModel({ model });
  const result = await generativeModel.generateContent(prompt);
  const response = await result.response;
  return response.text();
}

async function callOpenAI(prompt, model = 'gpt-4o-mini') {
  if (!openai) throw new Error('OpenAI API not configured');
  
  const completion = await openai.chat.completions.create({
    model,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.3,
    max_tokens: 4000,
  });
  
  return completion.choices[0].message.content;
}

export function extractJson(text) {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      return JSON.parse(jsonMatch[0]);
    } catch {
      throw new Error('Failed to parse AI response as JSON');
    }
  }
  throw new Error('No JSON found in AI response');
}

// The AI doesn't always keep to short values for these fields (e.g. a
// "time_complexity" of "O(n) where n is the length of the input array,
// since we iterate once" instead of "O(n)") — clamp to the DB column
// widths so a verbose-but-otherwise-valid response can't crash the save
// with a Postgres "value too long for type character varying" error.
function clamp(value, maxLength) {
  return typeof value === 'string' && value.length > maxLength ? value.slice(0, maxLength) : value;
}

export const analysisService = {
  async analyzeCode(code, languageHint, provider, userId) {
    const aiProvider = provider || config.ai.defaultProvider;
    
    const prompt = `${ANALYSIS_PROMPT}\n\nCode to analyze:\n\`\`\`${languageHint || ''}\n${code}\n\`\`\``;
    
    let responseText;
    let usedProvider = aiProvider;
    
    try {
      if (aiProvider === 'gemini' && genAI) {
        responseText = await callGemini(prompt);
      } else if (aiProvider === 'openai' && openai) {
        responseText = await callOpenAI(prompt);
      } else if (genAI) {
        responseText = await callGemini(prompt);
        usedProvider = 'gemini';
      } else if (openai) {
        responseText = await callOpenAI(prompt);
        usedProvider = 'openai';
      } else {
        throw new Error('No AI provider configured');
      }
    } catch (error) {
      console.error(`AI analysis failed with ${aiProvider}:`, error);
      
      if (aiProvider === 'gemini' && openai) {
        responseText = await callOpenAI(prompt);
        usedProvider = 'openai';
      } else if (aiProvider === 'openai' && genAI) {
        responseText = await callGemini(prompt);
        usedProvider = 'gemini';
      } else {
        throw new Error('All AI providers failed');
      }
    }
    
    const analysis = extractJson(responseText);
    
    const { data: savedAnalysis, error } = await supabase
      .from('analyses')
      .insert({
        user_id: userId,
        language: clamp(analysis.language, 50),
        framework: clamp(analysis.framework, 100),
        paradigm: clamp(analysis.paradigm, 100),
        summary: analysis.summary,
        complexity_time: clamp(analysis.time_complexity, 50),
        complexity_space: clamp(analysis.space_complexity, 50),
        security_report: analysis.security,
        optimization_report: analysis.optimizations,
        refactored_code: analysis.refactored_code,
        original_code: code,
        bugs_report: analysis.bugs,
        line_explanations: analysis.line_explanations,
        ai_provider: usedProvider,
      })
      .select('*')
      .single();
    
    if (error) {
      console.error('Failed to save analysis:', error);
      throw new Error('Failed to save analysis to database');
    }
    
    return {
      ...savedAnalysis,
      line_explanations: analysis.line_explanations,
      bugs: analysis.bugs,
      security: analysis.security,
      optimizations: analysis.optimizations,
    };
  },
  
  async getAnalysisById(id, userId) {
    const { data, error } = await supabase
      .from('analyses')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .single();
    
    if (error || !data) {
      return null;
    }
    
    return data;
  },
};