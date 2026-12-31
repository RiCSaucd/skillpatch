import { createInvoice } from "../../../src/cli/invoice.ts";
import { readBalance } from "../../../src/reports/balance.ts";

export function draft(client) {
  return createInvoice(client);
}

export function snapshot(id) {
  return readBalance(id);
}
