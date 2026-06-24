/* Auth — Authentication Management (Supabase) */

const Auth = {
  currentUser: null,

  // Sign Up with Email
  async signUp(name, email, password) {
    try {
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: { name }
        }
      });
      if (error) return { data: null, error };
      this.currentUser = data.user;
      return { data, error: null };
    } catch (error) {
      console.error('Sign up error:', error);
      return { data: null, error };
    }
  },

  // Sign In with Email
  async signIn(email, password) {
    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) return { data: null, error };
      this.currentUser = data.user;
      return { data, error: null };
    } catch (error) {
      console.error('Sign in error:', error);
      return { data: null, error };
    }
  },

  // Sign In with Google
  async signInWithGoogle() {
    try {
      const { data, error } = await supabaseClient.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + window.location.pathname
        }
      });
      return { data, error };
    } catch (error) {
      console.error('Google sign in error:', error);
      return { data: null, error };
    }
  },

  // Sign In with Kakao
  async signInWithKakao() {
    try {
      const { data, error } = await supabaseClient.auth.signInWithOAuth({
        provider: 'kakao',
        options: {
          redirectTo: window.location.origin + window.location.pathname
        }
      });
      return { data, error };
    } catch (error) {
      console.error('Kakao sign in error:', error);
      return { data: null, error };
    }
  },

  // Sign Out
  async signOut() {
    try {
      const { error } = await supabaseClient.auth.signOut();
      this.currentUser = null;
      return { error };
    } catch (error) {
      console.error('Sign out error:', error);
      return { error };
    }
  },

  // Get Current User (cached)
  getUser() {
    return this.currentUser;
  },

  // On Auth State Change
  onAuthChange(callback) {
    supabaseClient.auth.onAuthStateChange((event, session) => {
      this.currentUser = session?.user ?? null;
      callback(event, session);
    });
  },

  // Get User Profile
  async getProfile(userId) {
    try {
      const { data, error } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      return { data, error };
    } catch (error) {
      console.error('Get profile error:', error);
      return { data: null, error };
    }
  },

  // Check if user is currently logged in
  isLoggedIn() {
    return !!this.currentUser;
  },

  // Get current session from Supabase
  async getSession() {
    try {
      const { data: { session }, error } = await supabaseClient.auth.getSession();
      return { session, error };
    } catch (error) {
      console.error('Get session error:', error);
      return { session: null, error };
    }
  },

  // Update User Profile
  async updateProfile(userId, profile) {
    try {
      const { data, error } = await supabaseClient
        .from('profiles')
        .update(profile)
        .eq('id', userId)
        .select()
        .single();
      return { data, error };
    } catch (error) {
      console.error('Update profile error:', error);
      return { data: null, error };
    }
  }
};
