import { Building2 } from 'lucide-react';
import { isMaster, useAuth } from '../auth/AuthContext';
import { useOrganization } from '../org/OrganizationContext';

export function OrganizationInfoBar() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();

  // Only masters switch organizations, so only they need to be told which one they are viewing.
  if (!user || !isMaster(user)) return null;

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm">
      <span className="flex items-center gap-2 text-slate-600">
        <Building2 aria-hidden="true" className="h-4 w-4 text-violet-600" />
        Viewing <span className="font-semibold text-slate-900">{selectedOrg.name}</span>
      </span>
      {selectedOrg.admins.length === 0 ? (
        <span className="text-slate-400">No admins or managers yet</span>
      ) : (
        <>
        <span className="text-slate-600">Org admins:</span>
        <ul className="flex flex-wrap gap-2">
          {selectedOrg.admins.map((a) => (
            <li
              key={a.id}
              title={`${a.fullName} · ${a.role} · ${a.email}`}
              className="max-w-full truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700"
            >
              {a.fullName} · {a.role} · {a.email}
            </li>
          ))}
        </ul>
        </>
      )}
    </div>
  );
}
