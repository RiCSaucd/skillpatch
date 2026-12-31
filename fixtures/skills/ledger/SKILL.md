---
name: ledger
description: Issue invoices with createInvoice and reconcile the books.
---

# Ledger close

## Issue an invoice

Call `createInvoice` in `src/cli/invoice.ts`. Pass the client file and terms.

```bash
ledger invoice --net-30 ./client.yml
```

The helper script repeats the same call.

Never rename createInvoice lightly.

## Reconcile

Run `scripts/reconcile.sh` after close.

## Drop the legacy close

Finish the month with `closeBooks` from `src/legacy/close-books.ts`.

## Read a balance

Balances live in `src/reports/balance.ts` and use `readBalance`.
Do not call `formatCents`; it is internal.
Format notes in that module are internal; agents should keep the public helper.
