-- Run as the migration owner after each schema migration.
GRANT USAGE ON SCHEMA public TO aether_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM aether_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO aether_app;
GRANT INSERT ON player_profiles, local_accounts, sessions, characters,
  character_skills, citizenships, character_lifecycle, domain_events,
  outbox_events, command_receipts, world_ticks, auth_rate_limits TO aether_app;
GRANT UPDATE (auth_subject) ON player_profiles TO aether_app;
GRANT UPDATE (status,settlement_id) ON characters TO aether_app;
GRANT UPDATE ON auth_rate_limits TO aether_app;
GRANT DELETE ON sessions, auth_rate_limits TO aether_app;
GRANT INSERT (id,world_id,character_id) ON ledger_accounts TO aether_app;
GRANT INSERT (id,character_id,settlement_id,item_id) ON inventories TO aether_app;
GRANT INSERT (id,world_id,actor_id,kind,reference,metadata) ON ledger_transactions TO aether_app;
GRANT INSERT (id,transaction_id,account_id,delta) ON ledger_entries TO aether_app;
GRANT INSERT (id,actor_id,kind,production_job_id) ON inventory_operations TO aether_app;
GRANT INSERT ON inventory_movements, stock_reservations, market_orders TO aether_app;
GRANT UPDATE (status) ON stock_reservations TO aether_app;
GRANT UPDATE (status,buyer_id,transaction_id) ON market_orders TO aether_app;
GRANT INSERT (id,character_id,site_id,recipe_id,recipe_version,definition,batches,started_at,due_at,next_attempt_at) ON production_jobs TO aether_app;
GRANT UPDATE (status,attempts,last_error_code,next_attempt_at,finished_at,result_operation_id) ON production_jobs TO aether_app;
GRANT INSERT ON production_inputs,production_outputs,production_sources TO aether_app;
GRANT UPDATE (status) ON production_outputs,production_sources TO aether_app;
GRANT UPDATE (next_decision_at,decision_sequence) ON npc_profiles TO aether_app;
GRANT INSERT (id,npc_id,sequence,tick_index,algorithm_version,random_seed,observation_hash,action,outcome,reason,input,result,decided_at) ON npc_decisions TO aether_app;
GRANT UPDATE (delivered) ON procurement_orders TO aether_app;
GRANT INSERT (id,order_id,seller_id,quantity,payment,transaction_id) ON procurement_deliveries TO aether_app;
GRANT INSERT (id,character_id,route_id,from_id,to_id,duration_game_seconds,started_at,due_at,next_attempt_at) ON journeys TO aether_app;
GRANT UPDATE (status,finished_at,finished_in_xid,next_attempt_at,attempts,last_error_code) ON journeys TO aether_app;
GRANT INSERT (id,journey_id,source_id,destination_id,reservation_id,quantity,hold_operation_id) ON travel_cargo TO aether_app;
GRANT UPDATE (final_operation_id) ON travel_cargo TO aether_app;
GRANT INSERT (transport_cargo_id) ON inventory_operations TO aether_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT INSERT (id,world_id,settlement_id,name,name_key,kind,owner_id) ON organizations TO aether_app;
GRANT UPDATE (owner_id,status) ON organizations TO aether_app;
GRANT INSERT (id,organization_id,character_id,role) ON organization_memberships TO aether_app;
GRANT UPDATE (role,status,ended_at) ON organization_memberships TO aether_app;
GRANT INSERT (id,organization_id,character_id,invited_by,expires_at) ON organization_invitations TO aether_app;
GRANT UPDATE (status) ON organization_invitations TO aether_app;
GRANT INSERT (id,organization_id,actor_id,subject_id,type,amount,transaction_id) ON organization_actions TO aether_app;
GRANT INSERT (organization_id,kind) ON ledger_accounts TO aether_app;
GRANT UPDATE (tax_rate_bps,revision) ON local_councils TO aether_app;
GRANT INSERT (id,council_id,proposer_id,kind,title,rate_bps,target_capacity,cost,base_revision,eligible_count,started_at,due_at,next_attempt_at) ON civic_proposals TO aether_app;
GRANT UPDATE (status,finished_at,finished_in_xid,result,next_attempt_at,attempts) ON civic_proposals TO aether_app;
GRANT INSERT (proposal_id,character_id,player_id) ON civic_electors TO aether_app;
GRANT INSERT (proposal_id,character_id,choice,cast_at) ON civic_votes TO aether_app;
GRANT INSERT (id,council_id,actor_id,kind,amount,transaction_id,order_id,proposal_id) ON civic_cash_movements TO aether_app;
GRANT INSERT (order_id,council_id,rate_bps,gross,amount) ON civic_market_levies TO aether_app;
GRANT UPDATE (capacity) ON production_sites TO aether_app;

GRANT INSERT (id,office_id,initiator_id,started_at,nomination_ends_at,voting_ends_at,eligible_count,next_attempt_at) ON state_elections TO aether_app;
GRANT UPDATE (status,next_attempt_at,attempts,finished_at,finished_in_xid,winner_id,result) ON state_elections TO aether_app;
GRANT INSERT (election_id,character_id,player_id) ON state_electors TO aether_app;
GRANT INSERT (election_id,character_id,priority,manifesto,nominated_at) ON state_candidates TO aether_app;
GRANT UPDATE (withdrawn_at) ON state_candidates TO aether_app;
GRANT INSERT (election_id,character_id,candidate_id,cast_at) ON state_votes TO aether_app;
GRANT INSERT (office_id,election_id,character_id,started_at,term_ends_at) ON office_holders TO aether_app;
GRANT UPDATE (ended_at) ON office_holders TO aether_app;
GRANT INSERT (id,state_id,actor_id,kind,amount,transaction_id,council_id,mandate_id,created_at) ON state_cash_movements TO aether_app;

GRANT INSERT (id,character_id,state_id,settlement_id,started_at,due_at,next_attempt_at) ON citizenship_applications TO aether_app;
GRANT UPDATE (status,next_attempt_at,attempts,finished_at,finished_in_xid,result) ON citizenship_applications TO aether_app;
GRANT INSERT (id,election_id,candidate_id,settlement_id,started_at,due_at,next_attempt_at) ON campaign_meetings TO aether_app;
GRANT UPDATE (status,next_attempt_at,attempts,finished_at,finished_in_xid,result) ON campaign_meetings TO aether_app;
GRANT INSERT (id,election_id,candidate_id,actor_id,organization_id,supporter_ids,created_at) ON campaign_endorsements TO aether_app;
GRANT INSERT (reason) ON state_votes TO aether_app;

GRANT INSERT (organization_id) ON inventories TO aether_app;
GRANT INSERT (organization_id) ON production_jobs TO aether_app;
GRANT INSERT (market_order_id) ON inventory_operations TO aether_app;
GRANT UPDATE (buyer_organization_id) ON market_orders TO aether_app;

GRANT INSERT (project_id) ON ledger_accounts TO aether_app;
GRANT INSERT (construction_project_id) ON inventory_operations TO aether_app;
GRANT INSERT (id,proposal_id,council_id,base_capacity,target_capacity,cost) ON construction_projects TO aether_app;
GRANT UPDATE (organization_id,worker_id,status,started_at,due_at,next_attempt_at,started_in_xid,finished_at,finished_in_xid,attempts,result) ON construction_projects TO aether_app;
GRANT INSERT ON construction_materials,construction_payments TO aether_app;
GRANT UPDATE (workshop_built) ON production_sites TO aether_app;
