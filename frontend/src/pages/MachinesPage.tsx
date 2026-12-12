import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cpu } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { listMachines } from '../api/endpoints';
import type { Machine, Paginated } from '../api/types';
import { Pagination } from '../components/Pagination';
import { Alert } from '../components/ui/Alert';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { LoadingBlock } from '../components/ui/Spinner';
import { Table, Td, Th, Thead, Tr } from '../components/ui/Table';
import { useOrganization } from '../org/OrganizationContext';
import { errorText } from '../utils/format';

const PAGE_SIZE = 50;

export function MachinesPage() {
  const { user } = useAuth();
  const { selectedOrg } = useOrganization();
  const [result, setResult] = useState<Paginated<Machine> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [selectedOrg.id]);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    listMachines({ organizationId: selectedOrg.id, page, pageSize: PAGE_SIZE })
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedOrg.id, page]);

  if (!user) return null;
  const emptyText = user.role === 'REFILLER' ? 'No machines are assigned to you' : 'No machines yet';

  return (
    <section>
      <PageHeader title="Machines" subtitle={`Vending machines at ${selectedOrg.name}`} />
      {error && <Alert variant="error">{error}</Alert>}
      {!error && result === null && <LoadingBlock />}
      {!error && result?.items.length === 0 && <EmptyState icon={Cpu} message={emptyText} />}
      {!error && result && result.items.length > 0 && (
        <>
          <Table>
            <Thead>
              <tr>
                <Th>Code</Th>
                <Th>Name</Th>
                <Th>Location</Th>
              </tr>
            </Thead>
            <tbody>
              {result.items.map((m) => (
                <Tr key={m.machineCode}>
                  <Td>
                    <Link
                      to={`/machines/${encodeURIComponent(m.machineCode)}`}
                      className="font-medium text-violet-700 hover:underline"
                    >
                      {m.machineCode}
                    </Link>
                  </Td>
                  <Td>{m.displayName}</Td>
                  <Td>
                    <span className="block max-w-md truncate text-slate-600" title={m.location}>
                      {m.location}
                    </span>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            total={result.total}
            onPageChange={setPage}
          />
        </>
      )}
    </section>
  );
}
