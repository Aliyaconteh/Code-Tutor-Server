import { supabase, supabaseAdmin, supabaseAuth } from '../config/supabase.js';
import { AppError, asyncHandler } from '../middleware/errorMiddleware.js';

// Registration, login, and password-reset requests are handled entirely by
// the Supabase Auth client SDK on the frontend (supabase.auth.signUp /
// signInWithPassword / resetPasswordForEmail) — this server never sees those
// passwords. These endpoints only cover what Supabase Auth doesn't do for us:
// reading/updating the app-specific profile row and changing a password
// from inside an already-authenticated session.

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

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const { error: signInError } = await supabaseAuth.auth.signInWithPassword({
    email: req.user.email,
    password: currentPassword,
  });

  if (signInError) {
    throw new AppError('Current password is incorrect', 401);
  }

  const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
    req.user.id,
    { password: newPassword }
  );

  if (updateError) {
    throw new AppError('Failed to change password', 500);
  }

  res.json({
    success: true,
    message: 'Password changed successfully',
  });
});
