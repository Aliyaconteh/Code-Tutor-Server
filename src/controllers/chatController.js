import { validationResult } from 'express-validator';
import { supabase } from '../config/supabase.js';
import { chatService } from '../services/chatService.js';
import { AppError, asyncHandler } from '../middleware/errorMiddleware.js';

export const sendMessage = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new AppError('Validation failed', 400);
  }
  
  const { analysisId, message, provider } = req.body;
  const userId = req.user.id;
  
  if (!message || message.trim().length === 0) {
    throw new AppError('Message is required', 400);
  }
  
  const { data: analysis, error: analysisError } = await supabase
    .from('analyses')
    .select('*')
    .eq('id', analysisId)
    .eq('user_id', userId)
    .single();
  
  if (analysisError || !analysis) {
    throw new AppError('Analysis not found', 404);
  }
  
  const aiResponse = await chatService.sendMessage(analysis, message, provider);
  
  const { data: chat, error: chatError } = await supabase
    .from('chats')
    .insert({
      analysis_id: analysisId,
      user_message: message,
      ai_response: aiResponse,
    })
    .select('*')
    .single();
  
  if (chatError) {
    throw new AppError('Failed to save chat message', 500);
  }
  
  await supabase.rpc('increment_counter', { row_id: userId, column_name: 'total_ai_requests' });
  
  res.json({
    success: true,
    data: { chat },
  });
});

export const getChatHistory = asyncHandler(async (req, res) => {
  const { analysisId } = req.params;
  
  const { data: analysis, error: analysisError } = await supabase
    .from('analyses')
    .select('id')
    .eq('id', analysisId)
    .eq('user_id', req.user.id)
    .single();
  
  if (analysisError || !analysis) {
    throw new AppError('Analysis not found', 404);
  }
  
  const { data: chats, error } = await supabase
    .from('chats')
    .select('*')
    .eq('analysis_id', analysisId)
    .order('created_at', { ascending: true });
  
  if (error) {
    throw new AppError('Failed to fetch chat history', 500);
  }
  
  res.json({
    success: true,
    data: { chats: chats || [] },
  });
});

export const deleteChatHistory = asyncHandler(async (req, res) => {
  const { analysisId } = req.params;
  
  const { data: analysis, error: analysisError } = await supabase
    .from('analyses')
    .select('id')
    .eq('id', analysisId)
    .eq('user_id', req.user.id)
    .single();
  
  if (analysisError || !analysis) {
    throw new AppError('Analysis not found', 404);
  }
  
  const { error } = await supabase
    .from('chats')
    .delete()
    .eq('analysis_id', analysisId);
  
  if (error) {
    throw new AppError('Failed to delete chat history', 500);
  }
  
  res.json({
    success: true,
    message: 'Chat history deleted successfully',
  });
});