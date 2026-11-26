-- Removes all M2 economic data. Restore matching M1 application code before use.
-- M1 characters, player accounts, world and domain history are preserved.
DROP FUNCTION IF EXISTS aether_apply_ledger_entry(), aether_validate_posting(),
  aether_apply_inventory_movement(), aether_validate_inventory_operation(),
  aether_validate_reservations() CASCADE;
DROP TABLE IF EXISTS market_orders, stock_reservations, inventory_movements,
  inventory_operations, ledger_entries, ledger_transactions, inventories, ledger_accounts, items;
