export const DASHBOARD_DATA_PROVIDER = Symbol('DASHBOARD_DATA_PROVIDER');

export interface MachineInfo {
  machineCode: string;
  displayName: string;
  location: string | null;
  organizationId: string;
}

export interface OrderInfo {
  orderId: string;
  machineCode: string;
  productName: string;
  amount: number;
  status: string;
  createdAt: string;
}

export interface MachineFilter {
  organizationId?: string;
  machineCodes?: string[];
  offset: number;
  limit: number;
}

export interface MachinePage {
  items: MachineInfo[];
  total: number;
}

// The only way ServiceDesk reads machines and orders. Swapping the mock for the
// real dashboard connection changes only the binding in MachinesModule.
export interface DashboardDataProvider {
  getMachineByCode(code: string): Promise<MachineInfo | null>;
  listMachines(filter: MachineFilter): Promise<MachinePage>;
  listOrdersForMachine(code: string): Promise<OrderInfo[]>;
  // Machine codes currently assigned to a refiller. Assignments are owned by the main dashboard.
  listMachineCodesForRefiller(refillerUserId: string): Promise<string[]>;
}

