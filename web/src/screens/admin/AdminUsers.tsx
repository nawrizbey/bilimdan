import { useEffect, useState } from 'react';
import { adminFetch } from './adminApi';

// Must stay in step with UserRole in server/prisma/schema.prisma — the role
// was renamed director -> administrator on 2026-08-26 and the server rejects
// anything else (PATCH /api/admin/users/:id/role).
type AdminRole = 'student' | 'teacher' | 'administrator';

interface AdminUser {
  id: number;
  username: string;
  fullName: string;
  role: AdminRole;
  xp: number;
  streak: number;
  createdAt: string;
  region: string;
  district: string;
  school: string;
}

const ROLE_BADGE_CLASS: Record<AdminRole, string> = {
  teacher: 'bg-violet-100 text-violet-700',
  administrator: 'bg-sky-100 text-sky-700',
  student: 'bg-slate-100 text-slate-600',
};

export function AdminUsers() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Inlined rather than kept as a `load()` helper: this is the only caller,
  // and state written from inside the promise callbacks (never synchronously
  // in the effect body) is what keeps the extra render pass away. `loading`
  // already starts true.
  useEffect(() => {
    let cancelled = false;
    adminFetch('/users?limit=100')
      .then((data) => {
        if (cancelled) return;
        if (data) setUsers(data.users);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function setRole(user: AdminUser, nextRole: AdminRole) {
    if (nextRole === user.role) return;
    setBusyId(user.id);
    try {
      await adminFetch(`/users/${user.id}/role`, { method: 'PATCH', body: JSON.stringify({ role: nextRole }) });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, role: nextRole } : u)));
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <div className="text-slate-500 text-sm">Loading…</div>;

  return (
    <div>
      <h1 className="text-xl font-bold text-slate-800 mb-4">Users</h1>
      <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm min-w-[720px]">
          <thead>
            <tr className="text-left text-xs font-semibold text-slate-500 border-b border-slate-200">
              <th className="py-2 px-3">Full name</th>
              <th className="py-2 px-3">Username</th>
              <th className="py-2 px-3">School</th>
              <th className="py-2 px-3">XP</th>
              <th className="py-2 px-3">Role</th>
              <th className="py-2 px-3"></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-slate-100 last:border-b-0">
                <td className="py-2 px-3 font-medium text-slate-800">{u.fullName}</td>
                <td className="py-2 px-3 text-slate-500">{u.username}</td>
                <td className="py-2 px-3 text-slate-500">{u.school}</td>
                <td className="py-2 px-3 text-slate-500">{u.xp}</td>
                <td className="py-2 px-3">
                  <span className={`px-2 py-[2px] rounded-full text-xs font-semibold ${ROLE_BADGE_CLASS[u.role]}`}>{u.role}</span>
                </td>
                <td className="py-2 px-3">
                  <select
                    value={u.role}
                    onChange={(e) => setRole(u, e.target.value as AdminRole)}
                    disabled={busyId === u.id}
                    className="text-xs font-semibold text-slate-700 border border-slate-200 rounded px-1.5 py-1 disabled:opacity-50"
                  >
                    <option value="student">student</option>
                    <option value="teacher">teacher</option>
                    <option value="administrator">administrator</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
