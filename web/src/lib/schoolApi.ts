import { api } from './api';
import type {
  ClassRosterEntry,
  GeneratedCredential,
  SchoolCreatedStudent,
  SchoolGroup,
  SchoolOverview,
  SchoolSettings,
  SchoolStudent,
  SchoolStudentsPage,
  SchoolTeacher,
} from '../types/api';

// The administrator panel's whole data layer — docs/admin-panel-spec.md §3.
// Every path is /api/school/*; the server scopes each one to the calling
// admin's own schoolId, so nothing here ever sends a school id.

// Note on envelopes: these two list endpoints return a **bare array**, unlike
// every other list in this codebase (`{ roster: [...] }`, `{ classes: [...] }`)
// and unlike the object-wrapped `/students`. That is what the spec writes and
// what routes/school.ts implements, so it is matched here rather than
// smoothed over — the inconsistency is the server's, and hiding it in the
// client would only make the next reader doubt the wrong file.

// --- §3.1 Statistics ---

export function getSchoolOverview() {
  return api.get<SchoolOverview>('/api/school/overview');
}

// --- §3.2 Teachers ---

export async function getSchoolTeachers() {
  return (await api.get<{ teachers: SchoolTeacher[] }>('/api/school/teachers')).teachers;
}

export function createSchoolTeacher(data: { fullName: string; username: string; password: string }) {
  return api.post<SchoolTeacher>('/api/school/teachers', data);
}

export function updateSchoolTeacher(id: number, data: { fullName?: string; password?: string }) {
  return api.patch<SchoolTeacher>(`/api/school/teachers/${id}`, data);
}

/** 409 when the teacher still owns a group — reassign those first. */
export function deleteSchoolTeacher(id: number) {
  return api.del(`/api/school/teachers/${id}`);
}

// --- §3.3 Groups ---

export async function getSchoolGroups() {
  return (await api.get<{ groups: SchoolGroup[] }>('/api/school/groups')).groups;
}

/** 409 GROUP_EXISTS when (grade, letter, groupNumber) is already taken. */
export function createSchoolGroup(data: { grade: string; letter: string; groupNumber: number; teacherId: number }) {
  return api.post<SchoolGroup>('/api/school/groups', data);
}

/** Reassignment only — a group's identity is immutable (§3.3). */
export function reassignSchoolGroup(id: number, teacherId: number) {
  return api.patch<SchoolGroup>(`/api/school/groups/${id}`, { teacherId });
}

/** 409 when the group still has members. */
export function deleteSchoolGroup(id: number) {
  return api.del(`/api/school/groups/${id}`);
}

export function getSchoolGroupRoster(groupId: number) {
  return api.get<{ roster: ClassRosterEntry[] }>(`/api/school/groups/${groupId}/roster`);
}

// --- §3.4 Students ---

export interface StudentQuery {
  groupId?: number;
  grade?: string;
  q?: string;
  limit: number;
  offset: number;
}

export function getSchoolStudents(query: StudentQuery) {
  const params = new URLSearchParams();
  if (query.groupId !== undefined) params.set('groupId', String(query.groupId));
  if (query.grade) params.set('grade', query.grade);
  if (query.q) params.set('q', query.q);
  params.set('limit', String(query.limit));
  params.set('offset', String(query.offset));
  return api.get<SchoolStudentsPage>(`/api/school/students?${params.toString()}`);
}

/** The response carries the generated username + password once. */
export function createSchoolStudent(data: { fullName: string; groupId: number }) {
  return api.post<SchoolCreatedStudent>('/api/school/students', data);
}

/** All-or-nothing; the server caps `fullNames` at BULK_STUDENT_LIMIT. */
export function createSchoolStudentsBulk(data: { groupId: number; fullNames: string[] }) {
  return api.post<{ created: GeneratedCredential[] }>('/api/school/students/bulk', data);
}

export function updateSchoolStudent(id: number, data: { fullName?: string; password?: string; groupId?: number }) {
  return api.patch<SchoolStudent>(`/api/school/students/${id}`, data);
}

export function deleteSchoolStudent(id: number) {
  return api.del(`/api/school/students/${id}`);
}

// --- §3.5 Settings ---

export function getSchoolSettings() {
  return api.get<SchoolSettings>('/api/school/settings');
}

/** The admin's own account only — school/district/region are platform-owned. */
export function updateSchoolSettings(data: { fullName?: string; password?: string }) {
  return api.patch<SchoolSettings>('/api/school/settings', data);
}
