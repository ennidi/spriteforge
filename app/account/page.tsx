"use client";

import { AuthGate } from "@/components/AuthGate";

export default function AccountPage() {
  return (
    <AuthGate>
      {(user) => (
        <section className="mx-auto max-w-2xl panel p-6">
          <p className="label">Account</p>
          <h1 className="mt-1 text-3xl font-black">Profile</h1>
          <dl className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between gap-4 border-b border-forge-line pb-3">
              <dt className="text-forge-muted">Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-forge-line pb-3">
              <dt className="text-forge-muted">User ID</dt>
              <dd className="text-right text-forge-muted">{user.id}</dd>
            </div>
          </dl>
        </section>
      )}
    </AuthGate>
  );
}
