"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, Search, UserRound } from "lucide-react";
import { findAdminUsers } from "@/app/studio/admin/actions";
import { adminDate, adminUserStatus } from "@/lib/admin-presentation";
import type { AdminUser } from "@/server/admin";
import { Button } from "./ui/button";

export function AdminUserDirectory({ initialUsers, initialHasMore }: { initialUsers: AdminUser[]; initialHasMore: boolean }) {
  const [search, setSearch] = useState("");
  const [listedQuery, setListedQuery] = useState("");
  const [results, setResults] = useState({ users: initialUsers, hasMore: initialHasMore, page: 1 });
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function searchDirectory(query: string, page: number) {
    setError("");
    startTransition(async () => {
      try {
        const result = await findAdminUsers(query, page);
        if (!result.ok) { setError(result.error); return; }
        setListedQuery(query.trim());
        setResults({ ...result.value, page });
      } catch {
        setError("The directory could not be loaded. Try again.");
      }
    });
  }

  return <section className="studio-panel">
    <form className="admin-search form-stack" onSubmit={(event) => { event.preventDefault(); searchDirectory(search, 1); }}>
      <label>Search by email or user ID<input type="search" name="q" value={search} onChange={(event) => setSearch(event.target.value)} maxLength={150} /></label>
      <Button type="submit" size="small" disabled={pending}><Search size={16} /> Search</Button>
      {listedQuery && <Button type="button" variant="ghost" size="small" disabled={pending} onClick={() => { setSearch(""); searchDirectory("", 1); }}>Clear search</Button>}
    </form>
    {error && <p className="form-error admin-message" role="alert">{error}</p>}
    <div className="record-list" aria-busy={pending}>
      {results.users.map((account) => <Link className="record-row" href={`/studio/admin/users/${account.id}`} key={account.id}>
        <span className="feature-icon" aria-hidden><UserRound size={18} /></span>
        <span className="record-main"><strong>{account.email || "Account without an email address"}</strong><small>Joined {adminDate(account.created_at)} · {account.credits} credits</small></span>
        {account.administrator && <span className="state-pill">Admin</span>}
        <span className="state-pill">{adminUserStatus(account)}</span><ArrowRight size={16} aria-hidden />
      </Link>)}
      {!results.users.length && <p className="admin-no-results">{listedQuery ? "No users match this search." : "No accounts to display."}</p>}
    </div>
    {(results.page > 1 || results.hasMore) && <div className="panel-actions admin-pagination" aria-label="User directory pages">
      <Button size="small" variant="outline" type="button" disabled={pending || results.page <= 1} onClick={() => searchDirectory(listedQuery, results.page - 1)}><ArrowLeft size={14} /> Previous</Button>
      <span>Page {results.page}</span>
      <Button size="small" variant="outline" type="button" disabled={pending || !results.hasMore} onClick={() => searchDirectory(listedQuery, results.page + 1)}>Next <ArrowRight size={14} /></Button>
    </div>}
  </section>;
}
