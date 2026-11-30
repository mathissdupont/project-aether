import { sql } from 'drizzle-orm';
import type { Database } from '@aether/db';
export async function reconcileEconomy(db: Database) {
  return db.transaction(async tx => {
    const balances = await tx.execute(sql`SELECT a.id FROM ledger_accounts a LEFT JOIN ledger_entries e ON e.account_id=a.id GROUP BY a.id HAVING a.balance<>COALESCE(sum(e.delta),0)`);
    const postings = await tx.execute(sql`SELECT t.id FROM ledger_transactions t LEFT JOIN ledger_entries e ON e.transaction_id=t.id GROUP BY t.id HAVING count(e.id)<2 OR COALESCE(sum(e.delta),0)<>0`);
    const stock = await tx.execute(sql`SELECT i.id FROM inventories i LEFT JOIN inventory_movements m ON m.inventory_id=i.id GROUP BY i.id HAVING i.quantity<>COALESCE(sum(m.delta),0) OR i.reserved<>COALESCE(sum(m.reserved_delta),0) OR i.incoming<>COALESCE(sum(m.incoming_delta),0)`);
    const reservations = await tx.execute(sql`
      SELECT i.id FROM inventories i WHERE i.reserved<>(SELECT COALESCE(sum(quantity),0) FROM stock_reservations WHERE inventory_id=i.id AND status='held') OR i.incoming<>(SELECT COALESCE(sum(quantity),0) FROM production_outputs WHERE inventory_id=i.id AND status='held')
      UNION ALL SELECT r.id FROM resource_deposits r JOIN production_sources ps ON ps.resource_id=r.id AND ps.status IN ('held','consumed') GROUP BY r.id HAVING sum(ps.quantity)>r.capacity
      UNION ALL SELECT s.id FROM production_sites s JOIN production_jobs j ON j.site_id=s.id AND j.status='running' GROUP BY s.id HAVING count(j.id)>s.capacity
      UNION ALL SELECT j.id FROM production_jobs j WHERE EXISTS(SELECT 1 FROM production_outputs po WHERE po.job_id=j.id AND po.status<>CASE WHEN j.status='running' THEN 'held' WHEN j.status='completed' THEN 'consumed' ELSE 'released' END) OR EXISTS(SELECT 1 FROM production_inputs pi JOIN stock_reservations r ON r.id=pi.reservation_id WHERE pi.job_id=j.id AND r.status<>CASE WHEN j.status='running' THEN 'held' WHEN j.status='completed' THEN 'consumed' ELSE 'released' END) OR EXISTS(SELECT 1 FROM production_sources ps WHERE ps.job_id=j.id AND ps.status<>CASE WHEN j.status='running' THEN 'held' WHEN j.status='completed' THEN 'consumed' ELSE 'released' END)
      UNION ALL SELECT p.character_id FROM npc_profiles p WHERE p.decision_sequence<>(SELECT COALESCE(max(sequence),0) FROM npc_decisions d WHERE d.npc_id=p.character_id)
      UNION ALL SELECT d.id FROM npc_decisions d WHERE d.outcome='applied' AND (
        (d.action='produce' AND NOT EXISTS(SELECT 1 FROM production_jobs j WHERE j.id=(d.result->>'jobId')::uuid AND j.character_id=d.npc_id)) OR
        (d.action='sell' AND NOT EXISTS(SELECT 1 FROM market_orders o WHERE o.id=(d.result->>'orderId')::uuid AND o.seller_id=d.npc_id)) OR
        (d.action='buy' AND NOT EXISTS(SELECT 1 FROM market_orders o JOIN ledger_transactions t ON t.id=o.transaction_id WHERE o.id=(d.result->>'orderId')::uuid AND o.buyer_id=d.npc_id AND t.id=(d.result->>'transactionId')::uuid AND t.actor_id=d.npc_id)))
      UNION ALL SELECT p.id FROM procurement_programs p JOIN ledger_accounts a ON a.id=p.account_id WHERE a.balance::numeric<>p.initial_budget::numeric-(SELECT COALESCE(sum(d.payment),0) FROM procurement_deliveries d JOIN procurement_orders o ON o.id=d.order_id WHERE o.program_id=p.id)
      UNION ALL SELECT o.id FROM procurement_orders o WHERE o.delivered::numeric<>(SELECT COALESCE(sum(quantity),0) FROM procurement_deliveries d WHERE d.order_id=o.id)
      UNION ALL SELECT j.id FROM journeys j JOIN characters c ON c.id=j.character_id WHERE
        (j.status='travelling' AND (c.status<>'active' OR c.settlement_id<>j.from_id)) OR
        (SELECT COALESCE(sum(quantity),0) FROM travel_cargo WHERE journey_id=j.id)>20 OR
        EXISTS(SELECT 1 FROM travel_cargo tc JOIN stock_reservations r ON r.id=tc.reservation_id WHERE tc.journey_id=j.id AND
          (r.status<>CASE WHEN j.status='travelling' THEN 'held' WHEN j.status='arrived' THEN 'consumed' ELSE 'released' END OR
           (j.status='travelling')<>(tc.final_operation_id IS NULL)))
      UNION ALL SELECT o.id FROM organizations o LEFT JOIN ledger_accounts a ON a.organization_id=o.id WHERE
        a.id IS NULL OR a.kind<>'organization' OR a.world_id<>o.world_id OR
        (o.status='active' AND ((SELECT count(*) FROM organization_memberships WHERE organization_id=o.id AND status='active' AND role='owner')<>1 OR NOT EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id=o.id AND character_id=o.owner_id AND status='active' AND role='owner'))) OR
        (o.status='closed' AND (a.balance<>0 OR EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id=o.id AND status='active')))
      UNION ALL SELECT c.id FROM local_councils c LEFT JOIN ledger_accounts a ON a.council_id=c.id WHERE a.id IS NULL OR a.kind<>'civic' OR a.world_id<>c.world_id OR a.balance::numeric<>(SELECT COALESCE(sum(CASE WHEN kind='public-works' THEN -amount::numeric ELSE amount::numeric END),0) FROM civic_cash_movements WHERE council_id=c.id)+(SELECT COALESCE(sum(amount::numeric),0) FROM state_cash_movements WHERE council_id=c.id AND kind='grant')+(SELECT COALESCE(sum(CASE WHEN cp.stage='fund' THEN -cp.amount::numeric WHEN cp.stage='refund' THEN cp.amount::numeric ELSE 0 END),0) FROM construction_payments cp JOIN construction_projects pr ON pr.id=cp.project_id WHERE pr.council_id=c.id)
      UNION ALL SELECT s.id FROM states s LEFT JOIN ledger_accounts a ON a.state_id=s.id WHERE a.id IS NULL OR a.kind<>'state' OR a.world_id<>s.world_id OR a.balance::numeric<>(SELECT COALESCE(sum(CASE WHEN kind='grant' THEN -amount::numeric ELSE amount::numeric END),0) FROM state_cash_movements WHERE state_id=s.id)
      UNION ALL SELECT p.id FROM construction_projects p LEFT JOIN ledger_accounts a ON a.project_id=p.id WHERE a.id IS NULL OR a.balance<>(CASE WHEN p.status='running' THEN p.cost ELSE 0 END) OR EXISTS(SELECT 1 FROM construction_materials cm JOIN stock_reservations r ON r.id=cm.reservation_id WHERE cm.project_id=p.id AND r.status<>CASE WHEN p.status='running' THEN 'held' WHEN p.status='completed' THEN 'consumed' ELSE 'released' END)
      UNION ALL SELECT p.id FROM civic_proposals p WHERE p.eligible_count<>(SELECT count(*) FROM civic_electors WHERE proposal_id=p.id) OR (p.status='enacted' AND p.kind='workshop-expansion' AND NOT EXISTS(SELECT 1 FROM civic_cash_movements WHERE proposal_id=p.id AND amount=p.cost AND kind='public-works'))
      UNION ALL SELECT l.order_id FROM civic_market_levies l WHERE (l.amount>0 AND NOT EXISTS(SELECT 1 FROM civic_cash_movements WHERE order_id=l.order_id AND amount=l.amount AND kind='sales-tax')) `);
    return { balanceMismatches: balances.rows.length, unbalancedPostings: postings.rows.length, inventoryMismatches: stock.rows.length, reservationMismatches: reservations.rows.length };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
