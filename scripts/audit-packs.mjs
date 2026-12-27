// CLI runner for `npm run pack:audit` — audits all 13 built-in game packs for era/kit/traffic/conflict authenticity and doorway clearance.
import { BUNDLED_MODS, auditBuiltinPacks, blueprintFor } from '../packages/bundled/src/index.ts';

const report = auditBuiltinPacks(BUNDLED_MODS);
const doorwayErrors = [];
const sampleTemplates = [
  { label: 'home-10x8', category: 'home', placeKind: 'home', w: 10, d: 8, storeys: 2 },
  { label: 'home-7.5x6.8', category: 'home', placeKind: 'home', w: 7.5, d: 6.8, storeys: 1 },
  { label: 'infill-11.3x7.5', category: 'infill', placeKind: 'infill', w: 11.3, d: 7.5, storeys: 2 },
  { label: 'infill-5.3x6.4', category: 'infill', placeKind: 'infill', w: 5.3, d: 6.4, storeys: 1 },
  { label: 'courthouse-10.5x7.5', category: 'courthouse', placeKind: 'courthouse', w: 10.5, d: 7.5, storeys: 2 },
  { label: 'venue-11x8', category: 'venue', placeKind: 'cafe', w: 11, d: 8, storeys: 2 },
  { label: 'drum-lodge-10x10', category: 'civic', placeKind: 'council-lodge', archetype: 'council-lodge', w: 10, d: 10, storeys: 1 },
  { label: 'canopy-depot-11.2x5.4', category: 'civic', placeKind: 'depot', archetype: 'rail-depot', w: 11.2, d: 5.4, storeys: 1 },
  { label: 'courtyard-mansion-16x14', category: 'home', placeKind: 'mansion', archetype: 'courtyard-mansion', w: 16, d: 14, storeys: 2 },
];

console.log(`Pack Authenticity Audit — ${report.entries.length} built-in game packs`);
for (const e of report.entries) {
  const kit = e.worldKit ?? 'modern';
  const bpIssues = [];
  for (const t of sampleTemplates) {
    const bp = blueprintFor({
      id: `audit:${e.packId}:${t.label}`,
      category: t.category,
      placeKind: t.placeKind,
      ...(t.archetype ? { archetype: t.archetype } : {}),
      kit,
      w: t.w,
      d: t.d,
      storeys: t.storeys,
      front: 'south',
      seed: 1,
    });
    if (bp.doors[0]?.offset !== 0) {
      bpIssues.push(`${t.label}: front door offset=${bp.doors[0]?.offset} (expected 0)`);
    }
    const lv0 = bp.rooms.filter((r) => r.storey === 0);
    const innerW = Math.max(3.6, t.w - 0.56);
    for (let i = 0; i < lv0.length; i++) {
      const r = lv0[i];
      if (r.rect.x - r.rect.w / 2 < -t.w / 2 - 0.05 || r.rect.x + r.rect.w / 2 > t.w / 2 + 0.05) {
        bpIssues.push(`${t.label}: room ${r.id} overflows building X bounds`);
      }
      if (r.rect.z - r.rect.d / 2 < -t.d / 2 - 0.05 || r.rect.z + r.rect.d / 2 > t.d / 2 + 0.05) {
        bpIssues.push(`${t.label}: room ${r.id} overflows building Z bounds`);
      }
      for (let j = i + 1; j < lv0.length; j++) {
        const o = lv0[j];
        const ox = Math.abs(r.rect.x - o.rect.x) < (r.rect.w + o.rect.w) / 2 - 0.05;
        const oz = Math.abs(r.rect.z - o.rect.z) < (r.rect.d + o.rect.d) / 2 - 0.05;
        if (ox && oz) bpIssues.push(`${t.label}: rooms ${r.id} and ${o.id} overlap on lv0`);
      }
      const xRight = r.rect.x + r.rect.w / 2;
      if (!r.isCourtyard && r.volumeId !== 'wing-w' && xRight < innerW / 2 - 0.55 && Math.abs(xRight) < 0.95) {
        bpIssues.push(`${t.label}: lv0 partition at x=${xRight.toFixed(2)} bisects centered front door`);
      }
    }
  }
  const totalIssues = e.issues.length + bpIssues.length;
  const status = totalIssues === 0 ? 'OK' : `FAIL (${totalIssues})`;
  console.log(
    `  [${status}] ${e.packId.padEnd(14)} kit=${String(kit).padEnd(11)} traffic=${e.trafficMode.padEnd(15)} era=${e.eraFamily.padEnd(11)} age=${e.techAge || 'connected'}`,
  );
  for (const iss of e.issues) {
    console.log(`      ${iss.severity.toUpperCase()} [${iss.code}]: ${iss.message}`);
  }
  for (const msg of bpIssues) {
    doorwayErrors.push(`${e.packId}: ${msg}`);
    console.log(`      ERROR [DOORWAY_BISECTION]: ${msg}`);
  }
}
if (!report.ok || doorwayErrors.length > 0) {
  console.error(`\nPack audit FAILED with ${report.errors.length + doorwayErrors.length} error(s).`);
  process.exit(1);
}
console.log(`\nAll ${report.entries.length} built-in game packs passed authenticity & doorway-clearance audit.`);
