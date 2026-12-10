import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getMachine } from '../api/endpoints';
import { ApiError } from '../api/client';
import type { Machine } from '../api/types';
import { ErrorMessage } from '../components/ErrorMessage';
import { MachineOrders } from '../components/MachineOrders';
import { MachineRefillers } from '../components/MachineRefillers';
import { errorText } from '../utils/format';

export function MachineDetailPage() {
  const { code = '' } = useParams();
  const [machine, setMachine] = useState<Machine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setMachine(null);
    setError(null);
    setNotFound(false);
    getMachine(code)
      .then((data) => {
        if (!cancelled) setMachine(data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.statusCode === 404) setNotFound(true);
        else setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (notFound) {
    return (
      <section>
        <p className="mb-2">Machine not found</p>
        <Link to="/machines" className="text-indigo-700 hover:underline">
          Back to machines
        </Link>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <Link to="/machines" className="text-sm text-indigo-700 hover:underline">
        Back to machines
      </Link>
      {error && <ErrorMessage message={error} />}
      {!error && machine === null && <p className="text-slate-500">Loading…</p>}
      {machine && (
        <>
          <div>
            <h1 className="text-lg font-semibold">
              {machine.machineCode} <span className="font-normal text-slate-600">{machine.displayName}</span>
            </h1>
            <p className="text-sm text-slate-600">
              {machine.location}
            </p>
          </div>
          <MachineRefillers machine={machine} />
          <MachineOrders machineCode={machine.machineCode} />
        </>
      )}
    </section>
  );
}