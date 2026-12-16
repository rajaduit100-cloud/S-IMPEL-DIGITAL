import {
  supabase,
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_ANON_KEY,
  SUPABASE_CLIENT_KEY,
  SUPABASE_TABLE_NAME,
  SUPABASE_STORAGE_BUCKET,
} from './supabase';

export {
  supabase,
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_ANON_KEY,
  SUPABASE_CLIENT_KEY,
  SUPABASE_TABLE_NAME,
  SUPABASE_STORAGE_BUCKET,
};

export async function signOutFromSupabase() {
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.warn('[Supabase Auth] Error signing out:', error.message);
  }
}

export function onAuthStateChange(callback: (event: string, session: any) => void) {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => {
    subscription?.unsubscribe();
  };
}

export default supabase;
