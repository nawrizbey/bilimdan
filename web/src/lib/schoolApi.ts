import { api } from './api';
import type { ClassRosterEntry, SchoolClassSummary, SchoolOverview, SchoolTeacherSummary } from '../types/api';

export function getSchoolOverview() {
  return api.get<SchoolOverview>('/api/school/overview');
}

export function getSchoolClasses() {
  return api.get<{ classes: SchoolClassSummary[] }>('/api/school/classes');
}

export function getSchoolClassRoster(classId: number) {
  return api.get<{ roster: ClassRosterEntry[] }>(`/api/school/classes/${classId}/roster`);
}

export function getSchoolTeachers() {
  return api.get<{ teachers: SchoolTeacherSummary[] }>('/api/school/teachers');
}

export function registerSchoolTeacher(data: { fullName: string; username: string; password: string }) {
  return api.post<{ id: number; fullName: string; username: string }>('/api/school/register-teacher', data);
}

export function createSchoolGroup(data: { name: string; teacherId: number }) {
  return api.post<{ id: number; name: string; groupNumber: number; joinCode: string }>('/api/school/groups', data);
}

export function registerSchoolStudent(data: { fullName: string; username: string; password: string; grade: string; groupId: number }) {
  return api.post<{ id: number; fullName: string; username: string; groupId: number }>('/api/school/register-student', data);
}
