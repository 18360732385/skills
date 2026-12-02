/**
 * Ordered selfcheck suites. The entry (scripts/selfcheck.mjs) owns ok/fail and prints the summary;
 * this runner only calls each suite's run(ctx) in the original execution order.
 */
import * as layoutAndReleasePins from "./suites/layout-and-release-pins.mjs";
import * as cliSmokeAndScoringProfiles from "./suites/cli-smoke-and-scoring-profiles.mjs";
import * as hooksAndHosts from "./suites/hooks-and-hosts.mjs";
import * as e2eRegressionsAndLegacySuites from "./suites/e2e-regressions-and-legacy-suites.mjs";
import * as legacyBehavior from "./suites/legacy-behavior.mjs";
import * as inventoryDriftAndMigrateDocs from "./suites/inventory-drift-and-migrate-docs.mjs";
import * as coverageAppendThickRepoSqlNaming from "./suites/coverage-append-thick-repo-sql-naming.mjs";
import * as upgradeFixHooksAndReportUx from "./suites/upgrade-fix-hooks-and-report-ux.mjs";
import * as repoTypesAndReportUi from "./suites/repo-types-and-report-ui.mjs";
import * as fieldDriftFixesAndGoldBatch from "./suites/field-drift-fixes-and-gold-batch.mjs";
import * as writeConfirmPreauthReconcile from "./suites/write-confirm-preauth-reconcile.mjs";
import * as hookCandidatesAndHostOverrides from "./suites/hook-candidates-and-host-overrides.mjs";
import * as ssotPinsApiIdentityFuncUnits from "./suites/ssot-pins-api-identity-func-units.mjs";

const SUITES = [
  layoutAndReleasePins,
  cliSmokeAndScoringProfiles,
  hooksAndHosts,
  e2eRegressionsAndLegacySuites,
  legacyBehavior,
  inventoryDriftAndMigrateDocs,
  coverageAppendThickRepoSqlNaming,
  upgradeFixHooksAndReportUx,
  repoTypesAndReportUi,
  fieldDriftFixesAndGoldBatch,
  writeConfirmPreauthReconcile,
  hookCandidatesAndHostOverrides,
  ssotPinsApiIdentityFuncUnits,
];

export function runSuites(ctx) {
  for (const suite of SUITES) suite.run(ctx);
}
