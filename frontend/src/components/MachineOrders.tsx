import { ShoppingBag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { listMachineOrders } from '../api/endpoints';
import type { MachineOrder } from '../api/types';
import { errorText, formatDate, formatInr } from '../utils/format';
import { Alert } from './ui/Alert';
import { EmptyState } from './ui/EmptyState';
import { LoadingBlock } from './ui/Spinner';
import { Table, Td, Th, Thead, Tr } from './ui/Table';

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
    <section>
      <h2 className="text-lg font-semibold text-slate-900">Recent orders</h2>
      <p className="mb-3 text-sm text-slate-500">Sample data until the 24buy7 dashboard is connected.</p>
      {error && <Alert variant="error">{error}</Alert>}
      {!error && orders === null && <LoadingBlock />}
      {!error && orders?.length === 0 && <EmptyState icon={ShoppingBag} message="No orders for this machine" />}
      {!error && orders && orders.length > 0 && (
        <Table>
          <Thead>
            <tr>
              <Th>Order ID</Th>
              <Th>Product</Th>
              <Th>Amount</Th>
              <Th>Status</Th>
              <Th>Date</Th>
            </tr>
          </Thead>
          <tbody>
            {orders.map((o) => (
              <Tr key={o.orderId}>
                <Td>{o.orderId}</Td>
                <Td>{o.productName}</Td>
                <Td>{formatInr(o.amount)}</Td>
                <Td>{o.status}</Td>
                <Td className="whitespace-nowrap">{formatDate(o.createdAt)}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </section>
  );
}
