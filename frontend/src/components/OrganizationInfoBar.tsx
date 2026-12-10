import { useOrganization } from '../org/OrganizationContext';

export function OrganizationInfoBar() {
  const { selectedOrg } = useOrganization();

  return (
    <div className="border-b border-slate-200 bg-slate-50">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
        <span className="text-slate-600">
          Viewing: <span className="font-medium text-slate-900">{selectedOrg.name}</span>
        </span>
        {selectedOrg.admins.length === 0 ? (
          <span className="text-slate-400">No admins or managers yet</span>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {selectedOrg.admins.map((a) => (
              <li
                key={a.id}
                className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-700"
              >
                {a.fullName} · {a.role} · {a.email}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
