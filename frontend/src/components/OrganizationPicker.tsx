import { listOrganizations } from '../api/endpoints';
import type { Organization } from '../api/types';
import { useOrganization } from '../org/OrganizationContext';
import { Badge } from './ui/Badge';
import { Combobox } from './ui/Combobox';

const PAGE_SIZE = 20;

async function fetchOrganizations(search: string): Promise<Organization[]> {
  const page = await listOrganizations({ search: search || undefined, pageSize: PAGE_SIZE });
  return page.items;
}

export function OrganizationPicker() {
  const { selectedOrg, setSelectedOrg } = useOrganization();

  return (
    <div className="w-44 sm:w-72">
      <label htmlFor="org-picker" className="sr-only">
        Organization
      </label>
      <Combobox
        id="org-picker"
        value={selectedOrg}
        onChange={setSelectedOrg}
        fetchOptions={fetchOrganizations}
        getKey={(o) => o.id}
        getLabel={(o) => o.name}
        placeholder="Choose organization"
        emptyText="No organizations found"
        className="[&_input]:py-2"
        renderOption={(org) => (
          <>
            <div className="flex items-center gap-2">
              <span className="truncate font-semibold">{org.name}</span>
              {org.isParent && <Badge tone="slate">Parent</Badge>}
            </div>
            <div className="truncate text-xs text-slate-500">
              {org.mainAdmin ? `${org.mainAdmin.fullName} · ${org.mainAdmin.email}` : 'No admin yet'}
            </div>
          </>
        )}
      />
    </div>
  );
}
