"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { KeyRound, LogIn, LogOut } from "lucide-react";
import { isSupabaseConfigured, supabase, supabaseConfigIssue } from "@/lib/supabase";
import { StatusNote } from "@/components/StatusNote";

export function AuthGate({ children }: { children: (user: User) => React.ReactNode }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    async function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
      return await Promise.race([
        promise,
        new Promise<T>((_resolve, reject) => {
          window.setTimeout(() => reject(new Error(`${label} timed out. Check the Supabase URL, key, and network connection.`)), 10000);
        })
      ]);
    }

    async function loadUser() {
      try {
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const accessToken = hash.get("access_token");
        const refreshToken = hash.get("refresh_token");
        const authType = hash.get("type");

        if (accessToken && refreshToken) {
          const { error } = await withTimeout(
            supabase!.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken
            }),
            "Completing sign-in"
          );

          window.history.replaceState(null, "", window.location.pathname + window.location.search);

          if (error) {
            setMessage(`Could not complete sign-in: ${error.message}`);
          }

          if (authType === "recovery") {
            setResetMode(true);
          }
        }

        const { data: sessionData } = await withTimeout(supabase!.auth.getSession(), "Loading workspace");
        if (sessionData.session?.user) {
          setUser(sessionData.session.user);
          return;
        }

        const { data, error } = await withTimeout(supabase!.auth.getUser(), "Loading workspace");
        if (error) {
          setMessage(`Could not load account: ${error.message}`);
        }
        setUser(data.user);
      } catch (caught) {
        setMessage(caught instanceof Error ? caught.message : "Could not load workspace.");
      } finally {
        setLoading(false);
      }
    }

    void loadUser();

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        setResetMode(true);
      }
      setUser(session?.user ?? null);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  async function signIn() {
    if (!supabase) return;
    setBusy(true);
    setMessage("");

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    setMessage(error ? `Supabase sign-in failed: ${error.message}` : "");
    setBusy(false);
  }

  async function signUp() {
    if (!supabase) return;
    setBusy(true);
    setMessage("");

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin + "/dashboard" }
    });

    if (error) {
      setMessage(`Could not create account: ${error.message}`);
    } else if (data.session) {
      setUser(data.session.user);
      setMessage("");
    } else {
      setMessage("Account created. If Supabase email confirmation is enabled, confirm the email once, then sign in with this password.");
    }

    setBusy(false);
  }

  async function sendResetLink() {
    if (!supabase) return;
    setBusy(true);
    setMessage("");

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + "/account"
    });

    setMessage(error ? `Could not send reset email: ${error.message}` : "Password reset email sent. Open that link, then set a new password here.");
    setBusy(false);
  }

  async function updatePassword() {
    if (!supabase) return;
    setBusy(true);
    setMessage("");

    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      setMessage(`Could not update password: ${error.message}`);
    } else {
      setResetMode(false);
      setNewPassword("");
      setMessage("Password updated. You are signed in.");
    }

    setBusy(false);
  }

  async function signOut() {
    await supabase?.auth.signOut();
  }

  if (!isSupabaseConfigured) {
    return (
      <StatusNote>
        {supabaseConfigIssue} Update <code>.env.local</code>, then restart the app to enable auth, uploads, and saved projects.
      </StatusNote>
    );
  }

  if (loading) {
    return <StatusNote>Loading workspace...</StatusNote>;
  }

  if (!user) {
    return (
      <section className="mx-auto max-w-lg panel p-6">
        <div className="mb-6">
          <p className="label">Secure workspace</p>
          <h1 className="mt-2 text-2xl font-black">Sign in to SpriteForge</h1>
          <p className="mt-2 text-sm leading-6 text-forge-muted">Use email and password for local testing without repeated magic-link emails.</p>
        </div>
        <div className="space-y-3">
          <input className="field" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="artist@example.com" />
          <input className="field" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password, 6+ characters" />
          <div className="grid gap-2 sm:grid-cols-2">
            <button className="btn btn-primary" onClick={signIn} disabled={!email || password.length < 6 || busy}>
              <LogIn className="h-4 w-4" />
              {busy ? "Working..." : "Sign in"}
            </button>
            <button className="btn" onClick={signUp} disabled={!email || password.length < 6 || busy}>
              Create account
            </button>
          </div>
          <button className="btn w-full" onClick={sendResetLink} disabled={!email || busy}>
            <KeyRound className="h-4 w-4" />
            Forgot password / send reset link
          </button>
        </div>
        {message && <p className="mt-4 text-sm text-forge-muted">{message}</p>}
      </section>
    );
  }

  if (resetMode) {
    return (
      <section className="mx-auto max-w-lg panel p-6">
        <div className="mb-6">
          <p className="label">Password recovery</p>
          <h1 className="mt-2 text-2xl font-black">Set a new password</h1>
          <p className="mt-2 text-sm leading-6 text-forge-muted">Enter a new password for {user.email}.</p>
        </div>
        <div className="space-y-3">
          <input
            className="field"
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="New password, 6+ characters"
          />
          <button className="btn btn-primary w-full" onClick={updatePassword} disabled={newPassword.length < 6 || busy}>
            <KeyRound className="h-4 w-4" />
            {busy ? "Updating..." : "Update password"}
          </button>
        </div>
        {message && <p className="mt-4 text-sm text-forge-muted">{message}</p>}
      </section>
    );
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-4 rounded-md border border-forge-line bg-[#0b1018] px-4 py-3 text-sm text-forge-muted">
        <span>{user.email}</span>
        <button className="btn" onClick={signOut}>
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
      {children(user)}
    </div>
  );
}
