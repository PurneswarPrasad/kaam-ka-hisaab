// When should the app ask the optional AI (Sarvam-105B) for help? Only when the rule-based
// parser clearly missed something in a long free answer, so demo flows stay deterministic
// and most turns cost nothing.
import { Parsed } from './parser';

export function needsAiHelp(text: string, p: Parsed): boolean {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words < 4 || p.outOfScope || p.restart || p.correction || p.skip || p.yes) return false;
  if (p.wageRate !== undefined) return false; // an answer to the wage question
  if (p.empty) return true;
  const noDayCounts = p.daysWorked === undefined && p.daysPaid === undefined && p.unsensedDays === undefined;
  // e.g. "do hafte talab pe gaya, ek hafte ka paisa aaya" (weeks, not day counts)
  if (noDayCounts && (p.weeksAsDays !== undefined || words >= 6)) return true;
  return false;
}
