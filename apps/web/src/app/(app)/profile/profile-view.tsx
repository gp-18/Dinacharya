"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";

import { FormError } from "@/components/auth/auth-shell";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { toSettings, useAuthUser, useProfile, useSaveProfile } from "@/lib/api/profile";
import { authMessage, callbackUrl, MIN_PASSWORD, passwordProblem } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/browser";

/** Initials for the avatar: "Parth Gupta" -> "PG", "parth@x.com" -> "P". */
export function initials(name: string, email = ""): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length) return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  return (email[0] ?? "?").toUpperCase();
}

export function ProfileView() {
  const { data: profile, isPending, isError } = useProfile();
  const { data: user } = useAuthUser();

  if (isError) return <p className="card text-sm text-danger">Couldn’t load your profile. Try reloading.</p>;
  if (isPending) return <div className="card h-96 animate-pulse" aria-busy="true" aria-label="Loading profile" />;

  const email = user?.email ?? "";
  const since = new Date(profile.created_at).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  return (
    <>
      <header className="card flex flex-wrap items-center gap-4">
        <span aria-hidden className="grid size-16 place-items-center rounded-full bg-primary font-serif text-3xl text-on-primary">
          {initials(profile.display_name, email)}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="heading text-4xl leading-tight">{profile.display_name || "Your profile"}</h1>
          <p className="text-sm break-words text-ink-2">
            {email}
            {email && " · "}
            Using Dinacharya since {since}
          </p>
        </div>
        <Link href="/settings" className="btn btn-ghost max-sm:w-full">
          <Settings size={16} aria-hidden /> Settings
        </Link>
      </header>

      <div className="grid items-start gap-[18px] lg:grid-cols-2">
        <Section title="Your details" note="Your name shows in the Today greeting.">
          <DetailsForm key={profile.updated_at} />
        </Section>
        <Section title="Email" note="We’ll send a confirmation link to the new address.">
          <EmailForm current={email} />
        </Section>
        <Section title="Password" note="Set or change the password you sign in with.">
          <PasswordForm />
        </Section>
        <Section title="Sessions" note="Sign out here, or everywhere you’re signed in.">
          <SignOutButtons />
        </Section>
      </div>
    </>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="card" aria-label={title}>
      <h2 className="heading text-[25px]">{title}</h2>
      <p className="mb-4 text-[13px] text-muted">{note}</p>
      {children}
    </section>
  );
}

function DetailsForm() {
  const { data: profile } = useProfile();
  const save = useSaveProfile();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [city, setCity] = useState(profile?.city ?? "");
  if (!profile) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      { ...toSettings(profile), display_name: name.trim(), city: city.trim() },
      { onSuccess: () => toast("Saved"), onError: (error) => toast(error.message, "error") },
    );
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
      </Field>
      <Field label="City">
        <input className="field" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} />
      </Field>
      <p className="text-xs text-muted">The sunrise and sunset use the coordinates in Settings.</p>
      <button type="submit" className="btn btn-primary self-end" disabled={save.isPending}>
        Save
      </button>
    </form>
  );
}

function EmailForm({ current }: { current: string }) {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    const { error } = await getSupabase().auth.updateUser(
      { email: email.trim() },
      { emailRedirectTo: callbackUrl(window.location.origin, "/profile") },
    );
    setPending(false);
    if (error) setError(authMessage(error.message));
    else setSent(true);
  };

  if (sent) {
    return (
      <p role="status" className="rounded-[12px] bg-tint-sage px-3 py-2 text-sm text-green-ink">
        Check {email.trim()} (and {current}, if asked) for a link to confirm the change.
      </p>
    );
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="New email">
        <input className="field" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={current} />
      </Field>
      <FormError message={error} />
      <button type="submit" className="btn btn-primary self-end" disabled={pending || !email.trim() || email.trim() === current}>
        Change email
      </button>
    </form>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    setPending(true);
    setError(null);
    const { error } = await getSupabase().auth.updateUser({ password });
    setPending(false);
    if (error) return setError(authMessage(error.message));
    setPassword("");
    setConfirm("");
    toast("Password changed");
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="New password">
        <input className="field" type="password" required minLength={MIN_PASSWORD} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label="Confirm password">
        <input className="field" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <FormError message={error} />
      <button type="submit" className="btn btn-primary self-end" disabled={pending}>
        Change password
      </button>
    </form>
  );
}

function SignOutButtons() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<"local" | "global" | null>(null);
  const signOut = async (scope: "local" | "global") => {
    setPending(scope);
    await getSupabase().auth.signOut({ scope });
    queryClient.clear();
    router.replace("/login");
    router.refresh();
  };
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-ghost" disabled={pending !== null} onClick={() => signOut("local")}>
        <LogOut size={16} aria-hidden /> {pending === "local" ? "Signing out…" : "Sign out"}
      </button>
      <button type="button" className="btn px-3 text-danger hover:bg-tint-peach" disabled={pending !== null} onClick={() => signOut("global")}>
        {pending === "global" ? "Signing out…" : "Sign out everywhere"}
      </button>
    </div>
  );
}
