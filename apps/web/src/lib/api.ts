import { cookies } from "next/headers";

/**
 * Server-side API access.
 *
 * The web app never touches the database. Server Components call the Fastify
 * API directly over loopback and forward the session cookie explicitly.
 */
const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

export interface SessionView {
  user: { id: string; email: string };
  workspace: { id: string; name: string; role: "owner" | "admin" | "member" };
}

export interface ProfileView {
  id: string;
  workspaceId: string;
  userId: string;
  fullName: string | null;
  phone: string | null;
  city: string | null;
  country: string;
  headline: string | null;
  summary: string | null;
  currentDesignation: string | null;
  currentCompany: string | null;
  totalExperienceMonths: number | null;
  noticePeriodDays: number | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const store = await cookies();
  const cookie = store
    .getAll()
    .map((entry) => `${entry.name}=${entry.value}`)
    .join("; ");

  const headers = new Headers(init.headers);
  if (cookie.length > 0) headers.set("cookie", cookie);

  return fetch(`${API_INTERNAL_URL}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
}

export async function getSessionView(): Promise<SessionView | null> {
  const response = await apiFetch("/api/v1/session");
  if (!response.ok) return null;
  return (await response.json()) as SessionView;
}

export async function getProfileView(): Promise<ProfileView | null> {
  const response = await apiFetch("/api/v1/profile");
  if (response.status === 401) return null;
  if (!response.ok) {
    throw new Error(`Profile request failed with ${response.status}`);
  }
  const body = (await response.json()) as { profile: ProfileView };
  return body.profile;
}
