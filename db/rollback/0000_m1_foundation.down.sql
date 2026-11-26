-- Drops all M1 data. Owner-only, explicit manual operation; never run by application/startup.
DROP TABLE IF EXISTS outbox_events, command_receipts, character_lifecycle, character_skills,
  citizenships, npc_profiles, domain_events, sessions, local_accounts, characters,
  player_profiles, population_cohorts, resource_deposits, settlements, state_territories,
  states, province_edges, provinces, world_ticks, worlds, auth_rate_limits;
