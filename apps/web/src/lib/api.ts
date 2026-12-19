import { cookies } from "next/headers";
import type {
  AchievementView,
  CareerRecords,
  CertificationView,
  EducationView,
  ExperienceView,
  ProjectView,
  SkillView,
} from "./career-types";
import type { JobDetail, JobFeed, JobInbox, JobPreferences } from "./job-types";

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

async function listRecords<T>(path: string, key: string): Promise<T[]> {
  const response = await apiFetch(path);
  if (!response.ok) {
    throw new Error(`${path} failed with ${response.status}`);
  }
  const body = (await response.json()) as Record<string, T[]>;
  return body[key] ?? [];
}

export async function getCareerRecords(): Promise<CareerRecords> {
  const [experiences, projects, skills, educations, certifications, achievements] =
    await Promise.all([
      listRecords<ExperienceView>("/api/v1/experiences", "experiences"),
      listRecords<ProjectView>("/api/v1/projects", "projects"),
      listRecords<SkillView>("/api/v1/skills", "skills"),
      listRecords<EducationView>("/api/v1/educations", "educations"),
      listRecords<CertificationView>("/api/v1/certifications", "certifications"),
      listRecords<AchievementView>("/api/v1/achievements", "achievements"),
    ]);

  return { experiences, projects, skills, educations, certifications, achievements };
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`${path} failed with ${response.status}`);
  return (await response.json()) as T;
}

export function getJobInbox(query: URLSearchParams): Promise<JobInbox> {
  return getJson<JobInbox>(`/api/v1/jobs?${query}`);
}

export async function getJobFeeds(): Promise<JobFeed[]> {
  return (await getJson<{ feeds: JobFeed[] }>("/api/v1/job-feeds")).feeds;
}

export async function getJobPreferences(): Promise<JobPreferences> {
  return (await getJson<{ preferences: JobPreferences }>("/api/v1/job-preferences")).preferences;
}

export async function getJobDetail(id: string): Promise<JobDetail | null> {
  const path = `/api/v1/jobs/${encodeURIComponent(id)}`;
  const response = await apiFetch(path);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${path} failed with ${response.status}`);
  return ((await response.json()) as { job: JobDetail }).job;
}
