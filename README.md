# RentGuard Escrow // Decentralized Security Deposit Arbitrator

[![GenLayer v0.2.16 Compatible](https://img.shields.io/badge/GenLayer-v0.2.16-00F0FF?style=for-the-badge&logo=python)](https://genlayer.com)
[![Build Status](https://img.shields.io/badge/Tests-11%2F11%20PASSING-10B981?style=for-the-badge)](https://github.com/Tannpd/rentguard)
[![License: MIT](https://img.shields.io/badge/License-MIT-F43F5E?style=for-the-badge)](LICENSE)

---

## 📌 Problem Overview
In traditional residential leasing, **security deposit disputes** are a primary friction point between tenants and landlords. Landlords frequently make unjustified deductions for **normal wear and tear** (e.g., faded paint, tiny picture nail holes, dusty blinds), forcing tenants into expensive small-claims court litigation. Conversely, landlords lack automated recourse when tenants cause actual property damage.

**RentGuard** solves this by implementing a **trustless security deposit escrow protocol** powered by GenLayer's Non-Deterministic AI Consensus.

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
test_open_dispute_access_control_unauthorized ... ok
test_open_dispute_actual_damage_split ... ok
test_open_dispute_wear_and_tear_refund_tenant ... ok
test_reclaim_timed_out_deposit ... ok
test_release_to_landlord_voluntary ... ok
test_release_to_tenant_voluntary ... ok
test_reproducible_compilation ... ok
test_strict_boolean_validation_rejects_string_boolean ... ok
test_submit_counter_evidence_and_challenge ... ok
test_validator_rerun_scrape_failure_rejects_consensus ... ok

Ran 11 tests in 0.009s
OK
```

---

## 🛡️ Security & Protocol Safeguards

1. **Shared Lease Terms Binding (`lease_terms_url`)**: Escrow creation binds agreed lease terms on-chain.
2. **Counter-Evidence Challenge Path (`submit_counter_evidence`)**: Prevents single-party settlement. Landlord or tenant can submit counter-evidence before arbitration.
3. **3-Source AI Arbitration (`open_dispute`)**: Scrapes 3 sources (Agreed Lease Terms, Primary Claim Evidence, Counter-Evidence) to cross-examine deliverables under real estate common law.
4. **Timeout Recovery Path (`reclaim_timed_out_deposit`)**: Enables parties to safely recover 100% of locked deposits if arbitration fails or is abandoned.
5. **Strict Domain Origin Whitelist**: Restricts evidence URLs to authorized domain origins (`https://github.com/`, `https://raw.githubusercontent.com/`, `https://gitlab.com/`, `https://rentguard-app.vercel.app/`, `https://rentguard-slasher.vercel.app/`).
6. **Fail-Closed Consensus & Strict Boolean Type Checking**: Rejects string boolean coercions and returns `FAILED` on scrape errors.

---

## ⚙️ Contract API Summary

* `create_escrow(landlord: Address, lease_terms_url: str = "") -> int` (payable)
* `submit_counter_evidence(escrow_id: int, counter_evidence_url: str) -> None`
* `open_dispute(escrow_id: int, evidence_url: str, counter_evidence_url: str = "") -> None`
* `reclaim_timed_out_deposit(escrow_id: int) -> None`
* `release_to_tenant(escrow_id: int) -> None`
* `release_to_landlord(escrow_id: int) -> None`
* `get_escrow(escrow_id: int) -> str`
* `get_escrows_count() -> int`
