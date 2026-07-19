import { supabase, supabaseAdmin, supabaseAuth } from '../config/supabase.js';
import { AppError, asyncHandler } from '../middleware/errorMiddleware.js';

export const getDashboard = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  
  const [
    { data: analyses, error: analysesError },
    { data: stats, error: statsError },
    { data: recentAnalyses },
    { data: languageStats },
    { data: aiUsageStats },
  ] = await Promise.all([
    supabase
      .from('analyses')
      .select('id, language, framework, created_at', { count: 'exact' })
      .eq('user_id', userId),
    supabase
      .from('user_statistics')
      .select('*')
      .eq('user_id', userId)
      .single(),
    supabase
      .from('analyses')
      .select('id, language, framework, summary, complexity_time, complexity_space, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('analyses')
      .select('language')
      .eq('user_id', userId),
    supabase
      .from('user_statistics')
      .select('total_ai_requests, favorite_language')
      .eq('user_id', userId)
      .single(),
  ]);
  
  if (analysesError) {
    throw new AppError('Failed to fetch dashboard data', 500);
  }
  
  const languageDistribution = (languageStats || []).reduce((acc, { language }) => {
    acc[language] = (acc[language] || 0) + 1;
    return acc;
  }, {});
  
  const totalAnalyses = analyses?.length || 0;
  const totalAiRequests = stats?.total_ai_requests || 0;
  
  const thisMonth = new Date();
  thisMonth.setDate(1);
  thisMonth.setHours(0, 0, 0, 0);
  
  const { count: thisMonthCount } = await supabase
    .from('analyses')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', thisMonth.toISOString());
  
  const lastMonth = new Date(thisMonth);
  lastMonth.setMonth(lastMonth.getMonth() - 1);
  
  const { count: lastMonthCount } = await supabase
    .from('analyses')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', lastMonth.toISOString())
    .lt('created_at', thisMonth.toISOString());
  
  const monthlyGrowth = lastMonthCount > 0
    ? Math.round(((thisMonthCount || 0) - lastMonthCount) / lastMonthCount * 100)
    : (thisMonthCount || 0) > 0 ? 100 : 0;
  
  res.json({
    success: true,
    data: {
      overview: {
        totalAnalyses,
        totalAiRequests,
        thisMonthAnalyses: thisMonthCount || 0,
        monthlyGrowth,
        favoriteLanguage: stats?.favorite_language || 'N/A',
      },
      recentAnalyses: recentAnalyses || [],
      languageDistribution,
      aiUsage: {
        totalRequests: totalAiRequests,
        averagePerAnalysis: totalAnalyses > 0 ? (totalAiRequests / totalAnalyses).toFixed(1) : 0,
      },
    },
  });
});

export const getProfile = asyncHandler(async (req, res) => {
  const { data: user, error } = await supabase
    .from('users')
    .select('id, name, email, avatar_url, created_at')
    .eq('id', req.user.id)
    .single();
  
  if (error || !user) {
    throw new AppError('User not found', 404);
  }
  
  const { data: stats } = await supabase
    .from('user_statistics')
    .select('*')
    .eq('user_id', user.id)
    .single();
  
  res.json({
    success: true,
    data: { user, statistics: stats },
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const { name, avatar_url } = req.body;
  
  const updates = {};
  if (name) updates.name = name;
  if (avatar_url) updates.avatar_url = avatar_url;
  
  const { data: user, error } = await supabase
    .from('users')
    .update(updates)
    .eq('id', req.user.id)
    .select('id, name, email, avatar_url, created_at')
    .single();
  
  if (error) {
    throw new AppError('Failed to update profile', 500);
  }
  
  res.json({
    success: true,
    message: 'Profile updated successfully',
    data: { user },
  });
});

export const deleteAccount = asyncHandler(async (req, res) => {
  const { password } = req.body;

  const { error: signInError } = await supabaseAuth.auth.signInWithPassword({
    email: req.user.email,
    password,
  });

  if (signInError) {
    throw new AppError('Incorrect password', 401);
  }

  // Deleting the auth.users row cascades to public.users (FK ON DELETE
  // CASCADE), which in turn cascades to user_statistics/analyses/chats.
  const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(req.user.id);

  if (deleteError) {
    throw new AppError('Failed to delete account', 500);
  }

  res.json({
    success: true,
    message: 'Account deleted successfully',
  });
});