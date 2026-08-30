import { api } from './api';
import i18n from '../i18n';
import type { ClassRosterEntry, HardWordAggregate, TeacherClass } from '../types/api';

export function getTeacherClasses() {
  return api.get<{ classes: TeacherClass[] }>('/api/teacher/classes');
}

export function getClassRoster(classId: number) {
  return api.get<{ roster: ClassRosterEntry[] }>(`/api/teacher/classes/${classId}/roster`);
}

export function getClassHardWords(classId: number) {
  return api.get<{ hardWords: HardWordAggregate[] }>(`/api/teacher/classes/${classId}/hard-words?lang=${i18n.language}`);
}
