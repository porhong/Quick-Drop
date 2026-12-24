import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. See .env.example.");
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    // There are no login links, and the URL fragment holds the pairing secret:
    // the auth client must not try to read it.
    detectSessionInUrl: false,
  },
});
