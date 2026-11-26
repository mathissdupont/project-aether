import { expect, it } from 'vitest';
import { schemas } from '@neon/config/v1';
import { attachDatabasePool } from '@neon/functions';
import config from '../../neon';
it('validates the prepared Function/trigger policy against the installed Neon SDK without deploying', () => {
  expect(schemas.config.safeParse(config).success).toBe(true);
  expect(typeof attachDatabasePool).toBe('function');
  expect(config.triggers?.worldclock.enabled).toBe(false);
});
