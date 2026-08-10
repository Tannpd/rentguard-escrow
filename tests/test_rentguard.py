# =============================================================================
#  test_rentguard.py - RentGuard Escrow Contract Unit Test Suite
# =============================================================================

import sys
import os
import json
import unittest
import py_compile
from unittest.mock import MagicMock

# --- Mocking structure to simulate the GenLayer SDK runtime ------------------
class MockAddress(str):
    pass

class MockContractBase:
    def __new__(cls, *args, **kwargs):
        instance = super().__new__(cls)
        for name, type_hint in getattr(cls, '__annotations__', {}).items():
            if 'dict' in str(type_hint) or 'TreeMap' in str(type_hint):
                setattr(instance, name, dict())
        return instance

class MockMessage:
    def __init__(self, sender="0x1111111111111111111111111111111111111111", value=0):
        self.sender_address = sender
        self.value = value

class MockWeb:
    def __init__(self):
        self.url_to_content = {}
        self.fail_on_next = False
    def render(self, url):
        if self.fail_on_next:
            raise Exception("Simulated evidence scrape failure")
        if "404" in url:
            raise Exception("404 Link Blocked")
        if "empty" in url:
            return ""
        return self.url_to_content.get(url, "Scraped inspection report: Normal wear and tear found on walls. Faded paint and dusty blinds.")

class MockNondet:
    def __init__(self):
        self.web = MockWeb()
        self.exec_prompt_responses = []
        self.response_index = 0
    def exec_prompt(self, prompt):
        if self.exec_prompt_responses:
            res = self.exec_prompt_responses[self.response_index % len(self.exec_prompt_responses)]
            self.response_index += 1
            if isinstance(res, Exception):
                raise res
            return res
        return json.dumps({
            "is_tenant_liable": False,
            "deduction_percentage": 0,
            "arbitration_reasoning": "Normal wear and tear. No deduction permitted."
        })

class MockVM:
    def run_nondet_unsafe(self, leader_fn, validator_fn):
        leader_res = leader_fn()
        valid = validator_fn(leader_res)
        if not valid:
            return json.dumps({
                "error": "CONSENSUS_REJECTED",
                "is_tenant_liable": False,
                "deduction_percentage": 0,
                "arbitration_reasoning": "Validator rejected consensus."
            })
        return leader_res

mock_gl = MagicMock()
mock_gl.Contract = MockContractBase
mock_gl.Address = MockAddress
mock_gl.bigint = int
mock_gl.TreeMap = dict
mock_gl.message = MockMessage()
mock_gl.nondet = MockNondet()
mock_gl.vm = MockVM()

def identity_decorator(*args, **kwargs):
    if len(args) == 1 and callable(args[0]):
        return args[0]
    return lambda fn: fn

mock_gl.public = MagicMock()
mock_gl.public.write = identity_decorator
mock_gl.public.write.payable = identity_decorator
mock_gl.public.view = identity_decorator

def mock_get_contract_at(addr):
    mock_target = MagicMock()
    mock_target.emit_transfer = MagicMock()
    return mock_target

mock_gl.get_contract_at = mock_get_contract_at

sys.modules['genlayer'] = mock_gl
mock_gl.gl = mock_gl

# Path hack to load rentguard.py
CONTRACT_PATH = os.path.join(os.path.dirname(__file__), '..', 'contracts', 'rentguard.py')
sys.path.insert(0, os.path.dirname(CONTRACT_PATH))

# Dynamically import Contract class from rentguard.py
import importlib.util
spec = importlib.util.spec_from_file_location("rentguard", CONTRACT_PATH)
rentguard_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rentguard_mod)

RentGuardContract = rentguard_mod.Contract
UserError = rentguard_mod.UserError

# Helper to mock gl.message
def set_mock_msg(sender, value=0):
    mock_gl.message.sender_address = sender
    mock_gl.message.value = value

class TestRentGuard(unittest.TestCase):

    def setUp(self):
        self.contract = RentGuardContract()
        self.contract.__init__()
        mock_gl.nondet.web.fail_on_next = False
        mock_gl.nondet.exec_prompt_responses = []
        mock_gl.nondet.response_index = 0

    def test_reproducible_compilation(self):
        """Verify contract file syntax and compilation."""
        compiled = py_compile.compile(CONTRACT_PATH, doraise=True)
        self.assertTrue(os.path.exists(compiled))

    def test_create_escrow_payable_funding(self):
        """Verify create_escrow attaches value, binds lease terms, and locks security deposit."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=5000000000000000000)
        eid = self.contract.create_escrow(
            "0x2222222222222222222222222222222222222222",
            "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/lease_terms_sample.txt"
        )
        self.assertEqual(eid, 0)
        self.assertEqual(self.contract.get_escrows_count(), 1)

        raw_escrow = self.contract.get_escrow(0)
        escrow = json.loads(raw_escrow)
        self.assertEqual(escrow["tenant"], "0x1111111111111111111111111111111111111111")
        self.assertEqual(escrow["landlord"], "0x2222222222222222222222222222222222222222")
        self.assertEqual(escrow["amount"], 5000000000000000000)
        self.assertEqual(escrow["status"], "ACTIVE")
        self.assertEqual(escrow["lease_terms_url"], "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/lease_terms_sample.txt")

    def test_file_dispute_claim_stage1_and_response_window(self):
        """Verify multi-stage dispute lifecycle: file_dispute_claim (Stage 1) -> submit_counter_evidence -> open_dispute."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        # Tenant files claim stage 1
        set_mock_msg("0x1111111111111111111111111111111111111111")
        self.contract.file_dispute_claim(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_wear_tear.txt")

        escrow1 = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow1["status"], "DISPUTED")
        self.assertEqual(escrow1["claim_role"], "TENANT")

        # Landlord submits counter-evidence during response window
        set_mock_msg("0x2222222222222222222222222222222222222222")
        self.contract.submit_counter_evidence(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/counter_evidence_sample.txt")

        escrow2 = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow2["counter_role"], "LANDLORD")
        self.assertEqual(escrow2["counter_evidence_url"], "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/counter_evidence_sample.txt")

        # Run AI arbitration resolution
        set_mock_msg("0x1111111111111111111111111111111111111111")
        self.contract.open_dispute(eid)

        escrow3 = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow3["status"], "RESOLVED_REFUNDED")
        self.assertTrue(escrow3["dispute_opened"])

    def test_prevent_evidence_replacement_after_arbitration_commences(self):
        """Verify evidence replacement is locked once arbitration commences."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        # Open dispute
        set_mock_msg("0x1111111111111111111111111111111111111111")
        self.contract.open_dispute(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_wear_tear.txt")

        # Attempt to replace counter-evidence after dispute commences MUST fail
        set_mock_msg("0x2222222222222222222222222222222222222222")
        with self.assertRaises(UserError) as ctx:
            self.contract.submit_counter_evidence(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/new_evidence.txt")
        self.assertIn("Evidence replacement is locked once arbitration has commenced", str(ctx.exception))

    def test_reclaim_requires_failed_arbitration_condition(self):
        """Verify reclaim_timed_out_deposit requires FAILED status and rejects active escrows."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        # Attempting reclaim on ACTIVE escrow MUST fail
        set_mock_msg("0x1111111111111111111111111111111111111111")
        with self.assertRaises(UserError) as ctx:
            self.contract.reclaim_timed_out_deposit(eid)
        self.assertIn("Deposit can only be reclaimed if arbitration has officially failed", str(ctx.exception))

        # Force status to FAILED via scrape error
        mock_gl.nondet.web.fail_on_next = True
        self.contract.open_dispute(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_wear_tear.txt")

        # Reclaim on FAILED status MUST succeed
        self.contract.reclaim_timed_out_deposit(eid)

        escrow = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow["status"], "RESOLVED_REFUNDED")
        self.assertEqual(escrow["amount"], 0)

    def test_role_attributed_evidence_submission(self):
        """Verify role attribution is set when tenant or landlord files claim."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        set_mock_msg("0x1111111111111111111111111111111111111111")
        self.contract.open_dispute(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_wear_tear.txt")

        escrow = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow["claim_role"], "TENANT")

    def test_release_to_tenant_voluntary(self):
        """Verify voluntary refund by landlord back to tenant."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        set_mock_msg("0x2222222222222222222222222222222222222222")
        self.contract.release_to_tenant(eid)

        escrow = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow["status"], "RESOLVED_REFUNDED")
        self.assertEqual(escrow["amount"], 0)

    def test_release_to_landlord_voluntary(self):
        """Verify voluntary release by tenant to landlord."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        set_mock_msg("0x1111111111111111111111111111111111111111")
        self.contract.release_to_landlord(eid)

        escrow = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow["status"], "RESOLVED_SPLIT")
        self.assertEqual(escrow["deduction_percentage"], 100)

    def test_open_dispute_access_control_unauthorized(self):
        """Verify unauthorized caller cannot submit evidence or open dispute."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        set_mock_msg("0x9999999999999999999999999999999999999999")
        with self.assertRaises(UserError):
            self.contract.open_dispute(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/evidence.txt")

    def test_open_dispute_wear_and_tear_refund_tenant(self):
        """Verify wear-and-tear evidence results in 0% deduction and full tenant refund."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        mock_gl.nondet.exec_prompt_responses = [json.dumps({
            "is_tenant_liable": False,
            "deduction_percentage": 0,
            "arbitration_reasoning": "Normal wear and tear. Landlord claim rejected."
        })]

        set_mock_msg("0x1111111111111111111111111111111111111111")
        self.contract.open_dispute(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_wear_tear.txt")

        escrow = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow["status"], "RESOLVED_REFUNDED")
        self.assertFalse(escrow["is_tenant_liable"])
        self.assertEqual(escrow["deduction_percentage"], 0)

    def test_open_dispute_actual_damage_split(self):
        """Verify actual damage evidence results in partial deduction split."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        mock_gl.nondet.exec_prompt_responses = [json.dumps({
            "is_tenant_liable": True,
            "deduction_percentage": 40,
            "arbitration_reasoning": "Actual damage found (large wall holes). 40% deduction granted to landlord."
        })]

        set_mock_msg("0x2222222222222222222222222222222222222222")
        self.contract.open_dispute(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_actual_damage.txt")

        escrow = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow["status"], "RESOLVED_SPLIT")
        self.assertTrue(escrow["is_tenant_liable"])
        self.assertEqual(escrow["deduction_percentage"], 40)

    def test_strict_boolean_validation_rejects_string_boolean(self):
        """Verify string boolean 'false' or 'true' in LLM output is rejected as non-boolean."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        mock_gl.nondet.exec_prompt_responses = [json.dumps({
            "is_tenant_liable": "false",  # Invalid string boolean
            "deduction_percentage": 0,
            "arbitration_reasoning": "Malformed string boolean output."
        })]

        set_mock_msg("0x1111111111111111111111111111111111111111")
        self.contract.open_dispute(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_wear_tear.txt")

        escrow = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow["status"], "FAILED")

    def test_validator_rerun_scrape_failure_rejects_consensus(self):
        """Verify validator rerun scrape failure returns False and rejects consensus."""
        set_mock_msg("0x1111111111111111111111111111111111111111", value=1000)
        eid = self.contract.create_escrow("0x2222222222222222222222222222222222222222")

        mock_gl.nondet.web.fail_on_next = True
        set_mock_msg("0x1111111111111111111111111111111111111111")
        self.contract.open_dispute(eid, "https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_wear_tear.txt")

        escrow = json.loads(self.contract.get_escrow(eid))
        self.assertEqual(escrow["status"], "FAILED")

if __name__ == '__main__':
    unittest.main()
