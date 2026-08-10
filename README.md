# RentGuard Escrow // Decentralized Security Deposit Arbitrator

[![GenLayer v0.2.16 Compatible](https://img.shields.io/badge/GenLayer-v0.2.16-00F0FF?style=for-the-badge&logo=python)](https://genlayer.com)
[![Build Status](https://img.shields.io/badge/Tests-13%2F13%20PASSING-10B981?style=for-the-badge)](https://github.com/Tannpd/rentguard-escrow)
[![Live Web dApp](https://img.shields.io/badge/Vercel-LIVE%20dAPP-000000?style=for-the-badge&logo=vercel)](https://rentguard-escrow.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-F43F5E?style=for-the-badge)](LICENSE)

---

## 📌 Problem Overview
In residential real estate leasing, security deposit disputes are a primary friction point. Landlords frequently make unjustified deductions for normal wear and tear (e.g., faded paint, minor blind dust, tiny nail holes), forcing tenants into expensive litigation. Conversely, landlords lack automated recourse when tenants cause actual property damage.

**RentGuard** resolves this by locking security deposit funds into an autonomous smart contract vault and leveraging GenLayer AI Validators to arbitrate disputes under real estate common law.

---

## 🏛️ Architecture & Verification Command

### Passing GenLayer Validation & Unit Test Command

To verify the Intelligent Contract syntax, state machine, and consensus safety rules, execute:

```bash
# Run 100% automated test suite
python -m unittest discover -s tests -p "test_*.py" -v
```

Output:
```text
test_create_escrow_payable_funding ... ok
test_file_dispute_claim_stage1_and_response_window ... ok
test_open_dispute_access_control_unauthorized ... ok
test_open_dispute_actual_damage_split ... ok
test_open_dispute_wear_and_tear_refund_tenant ... ok
test_prevent_evidence_replacement_after_arbitration_commences ... ok
test_reclaim_requires_failed_arbitration_condition ... ok
test_release_to_landlord_voluntary ... ok
test_release_to_tenant_voluntary ... ok
test_reproducible_compilation ... ok
test_role_attributed_evidence_submission ... ok
test_strict_boolean_validation_rejects_string_boolean ... ok
test_validator_rerun_scrape_failure_rejects_consensus ... ok

Ran 13 tests in 0.010s
OK
```

---

## 🛡️ Security & Lifecycle Safeguards

1. **Multi-Stage Dispute Lifecycle & Claim-Response Window**: `file_dispute_claim` files a claim (Stage 1), attributes sender role (`escrow_claim_role`), and opens the Claim-Response Window for the opposing party to attach counter-evidence before AI arbitration.
2. **Role-Attributed Evidence Binding**: Evidence submitted via `file_dispute_claim`, `open_dispute`, or `submit_counter_evidence` is strictly attributed to `"TENANT"` or `"LANDLORD"` on-chain (`escrow_claim_role`, `escrow_counter_role`).
3. **Evidence Replacement Lock**: Once arbitration commences (`open_dispute`), claim evidence and counter-evidence URLs are locked on-chain (`escrow_dispute_opened`). Attempting to overwrite evidence raises `UserError("Evidence replacement is locked once arbitration has commenced.")`.
4. **Failed-Arbitration Deposit Reclaim Protection**: Restricts `reclaim_timed_out_deposit` so that locked deposits can ONLY be reclaimed if arbitration has officially failed (`status == "FAILED"`), preventing premature drain of active escrows.
5. **3-Source AI Cross-Examination**: Scrapes Agreed Lease Policy, Primary Claim Evidence, and Counter-Evidence to distinguish normal wear-and-tear (0% deduction, 100% tenant refund) from actual property damage (proportional percentage split).
6. **Fail-Closed Consensus & Strict Boolean Safety**: Rejects string boolean coercions and returns `FAILED` on scrape errors to preserve deposit funds safely.

---

## ⚙️ Contract API Summary

* `create_escrow(landlord: Address, lease_terms_url: str) -> int` (payable)
* `file_dispute_claim(escrow_id: int, evidence_url: str) -> None`
* `submit_counter_evidence(escrow_id: int, counter_evidence_url: str) -> None`
* `open_dispute(escrow_id: int, evidence_url: str, counter_evidence_url: str) -> None`
* `release_to_tenant(escrow_id: int) -> None`
* `release_to_landlord(escrow_id: int) -> None`
* `reclaim_timed_out_deposit(escrow_id: int) -> None`
* `get_escrow(escrow_id: int) -> str`
* `get_escrows_count() -> int`
