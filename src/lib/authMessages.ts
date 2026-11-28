/** Turns Supabase's sign-in and sign-up errors into plain messages. */
export function authMessage(error: string): string {
  if (/provider is not enabled/i.test(error)) {
    return "Google sign-in is not turned on for this project yet. Use your email for now.";
  }
  if (/invalid login credentials/i.test(error)) return "Wrong email or password.";
  if (/email not confirmed/i.test(error)) {
    return "Please confirm your email first. Open the link we sent you, then sign in.";
  }
  if (/already registered|already exists/i.test(error)) {
    return "An account with this email already exists. Sign in instead.";
  }
  if (/password should be at least/i.test(error)) {
    return "Use a password with at least 6 characters.";
  }
  if (/different from the old password/i.test(error)) {
    return "Choose a password you have not used before.";
  }
  if (/only request this after/i.test(error)) {
    return "Please wait a minute before asking for another email.";
  }
  if (/rate limit/i.test(error)) {
    return "Too many emails were sent just now. Wait a few minutes and try again.";
  }
  return error;
}
