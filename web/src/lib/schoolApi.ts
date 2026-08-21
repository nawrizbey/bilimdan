import { api } from './api';
import type { ClassRosterEntry, SchoolClassSummary, SchoolOverview } from '../types/api';

export function getSchoolOverview() {
  return api.get<SchoolOverview>('/api/school/overview');
}

export function getSchoolClasses() {
  return api.get<{ classes: SchoolClassSummary[] }>('/api/school/classes');
}

export function getSchoolClassRoster(classId: number) {
  return api.get<{ roster: ClassRosterEntry[] }>(`/api/school/classes/${classId}/roster`);
}
