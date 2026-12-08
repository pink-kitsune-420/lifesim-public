import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'mods/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'templates/*/test/**/*.test.ts'],
    // Scenario tests simulate weeks to years of play. Alone they take 1-4 s, but with every file running in parallel
    // they can pass the 5 s default. This is the runner's patience, not a speed check: the speed budgets live in
    // `npm run bench` (part of the milestone gate).
    testTimeout: 30_000,
  },
});
