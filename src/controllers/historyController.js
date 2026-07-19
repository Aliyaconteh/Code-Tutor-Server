import { supabase } from '../config/supabase.js';
import { AppError, asyncHandler } from '../middleware/errorMiddleware.js';

export const getHistory = asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    language,
    framework,
    sortBy = 'created_at',
    sortOrder = 'desc',
    search,
  } = req.query;
  
  const pageNum = Math.max(1, parseInt(page, 10));
  const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10)));
  const offset = (pageNum - 1) * limitNum;
  
  let query = supabase
    .from('analyses')
    .select('id, language, framework, paradigm, summary, complexity_time, complexity_space, created_at', { count: 'exact' })
    .eq('user_id', req.user.id);
  
  if (language) {
    query = query.ilike('language', `%${language}%`);
  }
  
  if (framework) {
    query = query.ilike('framework', `%${framework}%`);
  }
  
  if (search) {
    query = query.or(`summary.ilike.%${search}%,original_code.ilike.%${search}%`);
  }
  
  const validSortColumns = ['created_at', 'language', 'framework'];
  const sortColumn = validSortColumns.includes(sortBy) ? sortBy : 'created_at';
  const order = sortOrder.toLowerCase() === 'asc' ? { ascending: true } : { ascending: false };
  
  query = query.order(sortColumn, order).range(offset, offset + limitNum - 1);
  
  const { data: analyses, error, count } = await query;
  
  if (error) {
    throw new AppError('Failed to fetch history', 500);
  }
  
  const totalPages = Math.ceil((count || 0) / limitNum);
  
  res.json({
    success: true,
    data: {
      analyses: analyses || [],
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: count || 0,
        totalPages,
        hasNext: pageNum < totalPages,
        hasPrev: pageNum > 1,
      },
    },
  });
});

export const searchHistory = asyncHandler(async (req, res) => {
  const { q, language, framework, limit = 20 } = req.query;
  
  if (!q || q.trim().length < 2) {
    throw new AppError('Search query must be at least 2 characters', 400);
  }
  
  let query = supabase
    .from('analyses')
    .select('id, language, framework, paradigm, summary, complexity_time, complexity_space, created_at')
    .eq('user_id', req.user.id)
    .or(`summary.ilike.%${q}%,original_code.ilike.%${q}%`);
  
  if (language) {
    query = query.ilike('language', `%${language}%`);
  }
  
  if (framework) {
    query = query.ilike('framework', `%${framework}%`);
  }
  
  query = query.order('created_at', { ascending: false }).limit(parseInt(limit, 10));
  
  const { data: analyses, error } = await query;
  
  if (error) {
    throw new AppError('Search failed', 500);
  }
  
  res.json({
    success: true,
    data: { analyses: analyses || [] },
  });
});

export const filterHistory = asyncHandler(async (req, res) => {
  const { language, framework, dateFrom, dateTo, limit = 20 } = req.query;
  
  let query = supabase
    .from('analyses')
    .select('id, language, framework, paradigm, summary, complexity_time, complexity_space, created_at')
    .eq('user_id', req.user.id);
  
  if (language) {
    query = query.ilike('language', `%${language}%`);
  }
  
  if (framework) {
    query = query.ilike('framework', `%${framework}%`);
  }
  
  if (dateFrom) {
    query = query.gte('created_at', new Date(dateFrom).toISOString());
  }
  
  if (dateTo) {
    query = query.lte('created_at', new Date(dateTo).toISOString());
  }
  
  query = query.order('created_at', { ascending: false }).limit(parseInt(limit, 10));
  
  const { data: analyses, error } = await query;
  
  if (error) {
    throw new AppError('Filter failed', 500);
  }
  
  const { data: languages } = await supabase
    .from('analyses')
    .select('language')
    .eq('user_id', req.user.id);
  
  const uniqueLanguages = [...new Set((languages || []).map(l => l.language))];
  
  const { data: frameworks } = await supabase
    .from('analyses')
    .select('framework')
    .eq('user_id', req.user.id);
  
  const uniqueFrameworks = [...new Set((frameworks || []).map(f => f.framework).filter(Boolean))];
  
  res.json({
    success: true,
    data: {
      analyses: analyses || [],
      filters: {
        languages: uniqueLanguages,
        frameworks: uniqueFrameworks,
      },
    },
  });
});

export const getLanguages = asyncHandler(async (req, res) => {
  const { data: languages } = await supabase
    .from('analyses')
    .select('language')
    .eq('user_id', req.user.id);
  
  const languageCounts = (languages || []).reduce((acc, { language }) => {
    acc[language] = (acc[language] || 0) + 1;
    return acc;
  }, {});
  
  res.json({
    success: true,
    data: { languages: languageCounts },
  });
});