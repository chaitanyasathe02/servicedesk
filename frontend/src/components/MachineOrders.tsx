import { useEffect, useState } from 'react';
import { listMachineOrders } from '../api/endpoints';
import type { MachineOrder } from '../api/types';
import { errorText, formatDate, formatInr } from '../utils/format';
import { ErrorMessage } from './ErrorMessage';

export function MachineOrders({ machineCode }: { machineCode: string }) {
  const [orders, setOrders] = useState<MachineOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setOrders(null);
    setError(null);
    listMachineOrders(machineCode)
      .then((data) => {
        if (!cancelled) setOrders(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [machineCode]);

  return (
    <div>
      <h2 className="mb-1 font-semibold">Recent orders</h2>
      <p className="mb-2 text-xs text-slate-500">
        Sample data until the 24buy7 dashboard is connected.
      </p>
      {error && <ErrorMessage message={error} />}
      {!error && orders === null && <p className="text-slate-500">Loading…</p>}
      {!error && orders?.length === 0 && <p className="text-slate-500">No orders.</p>}
      {!error && orders && orders.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 font-medium">Order ID</th>
                <th className="px-3 py-2 font-medium">Product</th>
                <th className="px-3 py-2 font-medium">Amount</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.orderId} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2">{o.orderId}</td>
                  <td className="px-3 py-2">{o.productName}</td>
                  <td className="px-3 py-2">{formatInr(o.amount)}</td>
                  <td className="px-3 py-2">{o.status}</td>
                  <td className="px-3 py-2">{formatDate(o.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}