import { validationResult } from 'express-validator';
import { supabase } from '../config/supabase.js';
import { analysisService } from '../services/analysisService.js';
import { AppError, asyncHandler } from '../middleware/errorMiddleware.js';

export const analyzeCode = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new AppError('Validation failed', 400);
  }
  
  const { code, language, provider } = req.body;
  const userId = req.user.id;
  
  if (!code || code.trim().length === 0) {
    throw new AppError('Code is required', 400);
  }
  
  if (code.length > 50000) {
    throw new AppError('Code exceeds maximum length of 50,000 characters', 400);
  }
  
  const analysis = await analysisService.analyzeCode(code, language, provider, userId);

  await supabase.rpc('increment_counter', { row_id: userId, column_name: 'total_uploads' });
  await supabase.rpc('increment_counter', { row_id: userId, column_name: 'total_ai_requests' });
  await supabase
    .from('user_statistics')
    .update({ last_analysis_at: new Date().toISOString() })
    .eq('user_id', userId);

  res.json({
    success: true,
    message: 'Analysis completed',
    data: analysis,
  });
});

export const uploadFile = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new AppError('No file uploaded', 400);
  }
  
  const fs = await import('fs');
  const fileContent = fs.readFileSync(req.file.path, 'utf-8');
  
  fs.unlinkSync(req.file.path);
  
  const ext = req.file.originalname.split('.').pop().toLowerCase();
  const languageMap = {
    py: 'python',
    js: 'javascript',
    ts: 'typescript',
    java: 'java',
    cpp: 'cpp',
    c: 'c',
    cs: 'csharp',
    php: 'php',
    go: 'go',
    rb: 'ruby',
  };
  
  const language = languageMap[ext] || ext;
  const provider = req.body.provider;
  
  const analysis = await analysisService.analyzeCode(fileContent, language, provider, req.user.id);

  await supabase.rpc('increment_counter', { row_id: req.user.id, column_name: 'total_uploads' });
  await supabase.rpc('increment_counter', { row_id: req.user.id, column_name: 'total_ai_requests' });
  await supabase
    .from('user_statistics')
    .update({ last_analysis_at: new Date().toISOString() })
    .eq('user_id', req.user.id);

  res.json({
    success: true,
    message: 'File analyzed successfully',
    data: analysis,
  });
});

export const getAnalysis = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const { data: analysis, error } = await supabase
    .from('analyses')
    .select('*')
    .eq('id', id)
    .eq('user_id', req.user.id)
    .single();
  
  if (error || !analysis) {
    throw new AppError('Analysis not found', 404);
  }
  
  const { data: chats } = await supabase
    .from('chats')
    .select('*')
    .eq('analysis_id', id)
    .order('created_at', { ascending: true });

  res.json({
    success: true,
    data: {
      // analyzeCode()/uploadFile() return bugs/security/optimizations
      // alongside the *_report DB columns (see analysisService.js) — mirror
      // that shape here so a freshly-analyzed result and one reloaded from
      // history look identical to the frontend.
      analysis: {
        ...analysis,
        bugs: analysis.bugs_report,
        security: analysis.security_report,
        optimizations: analysis.optimization_report,
      },
      chats: chats || [],
    },
  });
});

export const deleteAnalysis = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const { error } = await supabase
    .from('analyses')
    .delete()
    .eq('id', id)
    .eq('user_id', req.user.id);
  
  if (error) {
    throw new AppError('Failed to delete analysis', 500);
  }
  
  res.json({
    success: true,
    message: 'Analysis deleted successfully',
  });
});