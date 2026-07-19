import { supabase } from '../config/supabase.js';

const createFallbackUser = (supabaseUser) => ({
  id: supabaseUser.id,
  name: supabaseUser.user_metadata?.name || supabaseUser.user_metadata?.full_name || 'User',
  email: supabaseUser.email,
  avatar_url: supabaseUser.user_metadata?.avatar_url || null,
  created_at: supabaseUser.created_at,
});

// Validates the Supabase access token the client sends (issued by
// supabase.auth.signInWithPassword/signUp on the frontend), then attaches
// the matching row from public.users (or a fallback built from the auth
// user's own metadata, in case the profile row hasn't been created yet).
const resolveUser = async (token) => {
  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data?.user) {
    return null;
  }

  const { data: profile } = await supabase
    .from('users')
    .select('id, name, email, avatar_url, created_at')
    .eq('id', data.user.id)
    .maybeSingle();

  return profile || createFallbackUser(data.user);
};

export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
        message: 'No token provided',
      });
    }

    const token = authHeader.split(' ')[1];
    const user = await resolveUser(token);

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid token',
        message: 'Token verification failed',
      });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    return res.status(500).json({
      success: false,
      error: 'Authentication error',
      message: 'Internal server error',
    });
  }
};

export const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.split(' ')[1];
    const user = await resolveUser(token);

    if (user) {
      req.user = user;
    }
    next();
  } catch (error) {
    next();
  }
};
