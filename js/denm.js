// DENM model, written from ETSI TS 103 831 v2.3.1 (DEN service). Only what the EEBL use case needs:
// identifiers and times, repetition, validity, termination, and the receiving protocol operation.
// No encoding, no security: the SSP check of clause 8.4.2 (steps 2a-ii-1 and 2b-ii-2-a) is not modelled.

// eventType of EEBL: causeCode dangerousSituation (99), subCauseCode emergencyElectronicBrakeEngaged (1).
// Source: ETSI TS 102 894-2 (CDD), CauseCodeType and DangerousSituationSubCauseCode; ETSI EN 302 637-3 v1.3.1, Table 10.
export const EEBL_EVENT = { causeCode: 99, subCauseCode: 1 };

// validityDuration when the application does not provide one: 600 s from detectionTime.
// Source: TS 103 831 v2.3.1, clauses 8.2.1.5 (T_O_Validity) and 8.4.1.5 (T_R_Validity); ASN.1 defaultValidity.
export const DEFAULT_VALIDITY = 600;

// Termination values. Source: CDD / DENM ASN.1, Termination ::= ENUMERATED {isCancellation(0), isNegation(1)}.
export const IS_CANCELLATION = 0;
export const IS_NEGATION = 1;

// Times of the repetitions after the first transmission (TS 103 831 v2.3.1, 6.1.2.3 and 8.2.1.5):
// - only when the application gives both repetitionInterval and repetitionDuration (otherwise sent once);
// - scheduled from referenceTime;
// - neither T_Repetition nor T_RepetitionDuration greater than the validityDuration;
// - not after the end of the validity (T_O_Validity = detectionTime + validityDuration).
export function repetitionTimes(denm, interval, duration) {
  if (!(interval > 0) || !(duration > 0)) return [];
  const iv = Math.min(interval, denm.validityDuration);
  const end = Math.min(denm.referenceTime + Math.min(duration, denm.validityDuration), denm.detectionTime + denm.validityDuration);
  const times = [];
  for (let k = 1; denm.referenceTime + k * iv <= end + 1e-9; k++) times.push(Number((denm.referenceTime + k * iv).toFixed(9)));
  return times;
}

// Receiving protocol operation, TS 103 831 v2.3.1 clause 8.4.2 (table: clause 8.4.1.6, timer: 8.4.1.5).
// table: Map actionId -> { actionId, referenceTime, detectionTime, termination, state, expires }.
// Returns { action: 'discard' | 'create' | 'update', reason, state }.
export function receiveDenm(table, denm, now) {
  const stateOf = (t) => (t === IS_CANCELLATION ? 'CANCELLED' : t === IS_NEGATION ? 'NEGATED' : 'ACTIVE');
  // step 1: T_R_Validity = detectionTime + validityDuration (default 600 s); in the past: discard
  const expires = denm.detectionTime + (denm.validityDuration ?? DEFAULT_VALIDITY);
  if (expires < now) return { action: 'discard', reason: 'T_R_Validity expired (8.4.2, 1a)' };
  const entry = table.get(denm.actionId);
  if (!entry) {
    // step 2a: no entry; termination present: discard (2a-i), otherwise create an ACTIVE entry (2a-ii-2)
    if (denm.termination !== null && denm.termination !== undefined) return { action: 'discard', reason: 'termination for an unknown actionId (8.4.2, 2a-i)' };
    table.set(denm.actionId, { actionId: denm.actionId, referenceTime: denm.referenceTime, detectionTime: denm.detectionTime, termination: null, state: 'ACTIVE', expires });
    return { action: 'create', state: 'ACTIVE' };
  }
  // step 2b-i: older referenceTime or detectionTime: discard
  if (denm.referenceTime < entry.referenceTime || denm.detectionTime < entry.detectionTime) {
    return { action: 'discard', reason: 'older than the table entry (8.4.2, 2b-i)' };
  }
  // step 2b-ii-1: repeated DENM (same referenceTime, detectionTime and termination as the entry state): discard
  const term = denm.termination ?? null;
  if (denm.referenceTime === entry.referenceTime && denm.detectionTime === entry.detectionTime && stateOf(term) === entry.state) {
    return { action: 'discard', reason: 'repeated DENM (8.4.2, 2b-ii-1)' };
  }
  // step 2b-ii-2-b: update the entry; state from the termination value; step 3: restart T_R_Validity
  Object.assign(entry, { referenceTime: denm.referenceTime, detectionTime: denm.detectionTime, termination: term, state: stateOf(term), expires });
  return { action: 'update', state: entry.state };
}
