// CLI runner for `npm run pack:audit` — audits all 13 built-in game packs for era/kit/traffic/conflict authenticity.
import { BUNDLED_MODS, auditBuiltinPacks } from '../packages/bundled/src/index.ts';

const report = auditBuiltinPacks(BUNDLED_MODS);
console.log(`Pack Authenticity Audit — ${report.entries.length} built-in game packs`);
for (const e of report.entries) {
  const status = e.issues.length === 0 ? 'OK' : `FAIL (${e.issues.length})`;
  console.log(
    `  [${status}] ${e.packId.padEnd(14)} kit=${String(e.worldKit ?? 'modern').padEnd(11)} traffic=${e.trafficMode.padEnd(15)} era=${e.eraFamily.padEnd(11)} age=${e.techAge || 'connected'}`,
  );
  for (const iss of e.issues) {
    console.log(`      ${iss.severity.toUpperCase()} [${iss.code}]: ${iss.message}`);
  }
}
if (!report.ok) {
  console.error(`\nPack audit FAILED with ${report.errors.length} error(s).`);
  process.exit(1);
}
console.log(`\nAll ${report.entries.length} built-in game packs passed authenticity audit.`);
