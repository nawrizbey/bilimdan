import type { User, Region, District, School } from '@prisma/client';
import { computeLevel } from './level';
import { computeSkillBands, computeSkillProgress } from './skills';
import { streakActiveToday } from './progress';

type UserWithLocation = User & { region: Region; district: District; school: School };

export function serializeUser(user: UserWithLocation) {
  const { level, xpInLevel, xpForNextLevel } = computeLevel(user.xp);
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    grade: user.grade,
    role: user.role,
    region: user.region.name,
    district: user.district.name,
    school: user.school.name,
    xp: user.xp,
    level,
    xpInLevel,
    xpForNextLevel,
    streak: user.streak,
    // Whether today's rollover has already run — `goalDoneToday > 0` is NOT
    // an equivalent check: a call to awardProgress with no `minutes` (e.g. a
    // battle-match XP award) still rolls the streak forward for today while
    // leaving goalDoneToday at 0. See DashboardScreen.tsx's buildWeekDays.
    streakActiveToday: streakActiveToday(user.lastActiveDate),
    goalMin: user.goalMin,
    goalDoneToday: user.goalDoneToday,
    wordsKnownCount: user.wordsKnownCount,
    speakAttemptsCount: user.speakAttemptsCount,
    battleWins: user.battleWins,
    battleLosses: user.battleLosses,
    battleDraws: user.battleDraws,
    skills: computeSkillBands(user),
    skillsProgress: computeSkillProgress(user),
    uiLang: user.uiLang,
    settings: {
      mic: user.micEnabled,
      sfx: user.sfxEnabled,
      head: user.headEnabled,
      notify: user.notifyEnabled,
    },
  };
}
