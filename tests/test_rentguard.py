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
            "arbitration_reasoning": "Normal wear and tear observed. Landlord claims denied under common law."
        })

class MockVM:
    def run_nondet_unsafe(self, leader_fn, validator_fn):
        leader_res = leader_fn()
        valid = validator_fn(leader_res)
        if not valid:
            return json.dumps({"error": "VALIDATOR_REJECTED_CONSENSUS"})
        return leader_res

class MockContractRef:
    def __init__(self, addr, tracker=None):
        self.addr = str(addr)
        self.tracker = tracker
    def emit_transfer(self, value=0):
        if self.tracker is not None:
            self.tracker.append({"target": self.addr, "value": int(value)})
        return True

class MockGL:
    def __init__(self):
        self.Contract = MockContractBase
        self.message = MockMessage()
        self.nondet = MockNondet()
        self.vm = MockVM()
        self.transfers_log = []
        self.public = MagicMock()
        self.public.write = lambda f: f
        self.public.write.payable = lambda f: f
        self.public.view = lambda f: f
    def get_contract_at(self, addr):
        return MockContractRef(addr, self.transfers_log)

class MockAddress:
    def __init__(self, val):
        self.val = str(val)
    def __str__(self):
        return self.val
    def __repr__(self):
        return f"Address('{self.val}')"

mock_gl = MockGL()
mock_gl.gl = mock_gl
sys.modules['genlayer'] = mock_gl
mock_gl.Contract = MockContractBase
mock_gl.Address = MockAddress
mock_gl.bigint = lambda v: int(v)
mock_gl.TreeMap = dict

# Add contracts directory to sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '../contracts')))
import rentguard

class TestRentGuard(unittest.TestCase):
    def setUp(self):
        mock_gl.message = MockMessage(sender="0x1111111111111111111111111111111111111111", value=1000000000000000000)
        mock_gl.nondet = MockNondet()
        mock_gl.transfers_log = []
        self.contract = rentguard.Contract()

    def test_reproducible_compilation(self):
        """Verify contract file syntax and compilation."""
        contract_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '../contracts/rentguard.py'))
        compiled_file = py_compile.compile(contract_path, doraise=True)
        self.assertTrue(os.path.exists(compiled_file))

    def test_create_escrow_payable_funding(self):
        """Verify create_escrow attaches value and locks security deposit."""
        mock_gl.message = MockMessage(sender="0x1111111111111111111111111111111111111111", value=2000000000000000000)
        landlord = "0x2222222222222222222222222222222222222222"

        eid = self.contract.create_escrow(landlord)
        self.assertEqual(eid, 0)

        escrow_json = self.contract.get_escrow(0)
        escrow = json.loads(escrow_json)

        self.assertEqual(escrow["id"], 0)
        self.assertEqual(escrow["tenant"], "0x1111111111111111111111111111111111111111")
        self.assertEqual(escrow["landlord"], landlord)
        self.assertEqual(escrow["amount"], 2000000000000000000)
        self.assertEqual(escrow["status"], "ACTIVE")
        self.assertEqual(self.contract.get_escrows_count(), 1)

    def test_release_to_tenant_voluntary(self):
        """Verify voluntary refund by landlord back to tenant."""
        mock_gl.message = MockMessage(sender="0x1111111111111111111111111111111111111111", value=1500000000000000000)
        landlord = "0x2222222222222222222222222222222222222222"
        self.contract.create_escrow(landlord)

        # Call release from landlord account
        mock_gl.message = MockMessage(sender=landlord)
        self.contract.release_to_tenant(0)

        escrow_json = self.contract.get_escrow(0)
        escrow = json.loads(escrow_json)

        self.assertEqual(escrow["status"], "RESOLVED_REFUNDED")
        self.assertEqual(escrow["amount"], 0)
        self.assertTrue(any(t["target"] == "0x1111111111111111111111111111111111111111" and t["value"] == 1500000000000000000 for t in mock_gl.transfers_log))

    def test_release_to_landlord_voluntary(self):
        """Verify voluntary release by tenant to landlord."""
        tenant = "0x1111111111111111111111111111111111111111"
        mock_gl.message = MockMessage(sender=tenant, value=1500000000000000000)
        landlord = "0x2222222222222222222222222222222222222222"
        self.contract.create_escrow(landlord)

        # Call release from tenant account
        mock_gl.message = MockMessage(sender=tenant)
        self.contract.release_to_landlord(0)

        escrow_json = self.contract.get_escrow(0)
        escrow = json.loads(escrow_json)

        self.assertEqual(escrow["status"], "RESOLVED_SPLIT")
        self.assertEqual(escrow["deduction_percentage"], 100)
        self.assertEqual(escrow["amount"], 0)
        self.assertTrue(any(t["target"] == landlord and t["value"] == 1500000000000000000 for t in mock_gl.transfers_log))

    def test_open_dispute_access_control_unauthorized(self):
        """Verify unauthorized caller cannot submit evidence or open dispute."""
        mock_gl.message = MockMessage(sender="0x1111111111111111111111111111111111111111", value=1000000000000000000)
        landlord = "0x2222222222222222222222222222222222222222"
        self.contract.create_escrow(landlord)

        # Call from unauthorized third party
        mock_gl.message = MockMessage(sender="0x9999999999999999999999999999999999999999")

        with self.assertRaises(Exception) as ctx:
            self.contract.open_dispute(0, "https://rentguard-escrow.vercel.app/mock_evidence_wear_and_tear.txt")
        self.assertIn("Only the tenant or landlord can submit evidence or trigger arbitration", str(ctx.exception))

    def test_open_dispute_landlord_counter_evidence_allowed(self):
        """Verify landlord CAN submit counter-evidence to trigger arbitration."""
        tenant = "0x1111111111111111111111111111111111111111"
        landlord = "0x2222222222222222222222222222222222222222"
        mock_gl.message = MockMessage(sender=tenant, value=2000000000000000000)
        self.contract.create_escrow(landlord)

        # Landlord submits counter-evidence
        mock_gl.message = MockMessage(sender=landlord)
        self.contract.open_dispute(0, "https://rentguard-escrow.vercel.app/mock_evidence_actual_damage.txt")

        escrow_json = self.contract.get_escrow(0)
        escrow = json.loads(escrow_json)

        self.assertIn(escrow["status"], ["RESOLVED_REFUNDED", "RESOLVED_SPLIT"])

    def test_strict_boolean_validation_rejects_string_boolean(self):
        """Verify string boolean 'false' or 'true' in LLM output is rejected as non-boolean."""
        tenant = "0x1111111111111111111111111111111111111111"
        landlord = "0x2222222222222222222222222222222222222222"
        mock_gl.message = MockMessage(sender=tenant, value=1000000000000000000)
        self.contract.create_escrow(landlord)

        mock_gl.nondet.web.url_to_content["https://fake-link.com/evidence"] = "Normal report text"

        # LLM returns string "false" instead of boolean false
        mock_gl.nondet.exec_prompt_responses = [
            json.dumps({
                "is_tenant_liable": "false",
                "deduction_percentage": 0,
                "arbitration_reasoning": "Fake response with string false"
            })
        ]

        self.contract.open_dispute(0, "https://fake-link.com/evidence")

        escrow_json = self.contract.get_escrow(0)
        escrow = json.loads(escrow_json)

        # Contract MUST fail closed and set status to FAILED
        self.assertEqual(escrow["status"], "FAILED")

    def test_open_dispute_wear_and_tear_refund_tenant(self):
        """Verify wear-and-tear evidence results in 0% deduction and full tenant refund."""
        tenant = "0x1111111111111111111111111111111111111111"
        landlord = "0x2222222222222222222222222222222222222222"
        mock_gl.message = MockMessage(sender=tenant, value=1000000000000000000)
        self.contract.create_escrow(landlord)

        mock_gl.nondet.web.url_to_content["https://rentguard-escrow.vercel.app/mock_evidence_wear_and_tear.txt"] = \
            "Move-out inspection report: Faded paint and tiny nail holes on living room wall. Normal wear and tear."

        mock_gl.nondet.exec_prompt_responses = [
            json.dumps({
                "is_tenant_liable": False,
                "deduction_percentage": 0,
                "arbitration_reasoning": "Normal wear and tear observed. Full deposit refunded to tenant."
            })
        ]

        self.contract.open_dispute(0, "https://rentguard-escrow.vercel.app/mock_evidence_wear_and_tear.txt")

        escrow_json = self.contract.get_escrow(0)
        escrow = json.loads(escrow_json)

        self.assertFalse(escrow["is_tenant_liable"])
        self.assertEqual(escrow["deduction_percentage"], 0)
        self.assertEqual(escrow["status"], "RESOLVED_REFUNDED")
        self.assertTrue(any(t["target"] == tenant and t["value"] == 1000000000000000000 for t in mock_gl.transfers_log))

    def test_open_dispute_actual_damage_split(self):
        """Verify actual damage evidence results in partial deduction split."""
        tenant = "0x1111111111111111111111111111111111111111"
        landlord = "0x2222222222222222222222222222222222222222"
        mock_gl.message = MockMessage(sender=tenant, value=1000000000000000000)
        self.contract.create_escrow(landlord)

        mock_gl.nondet.web.url_to_content["https://rentguard-escrow.vercel.app/mock_evidence_actual_damage.txt"] = \
            "Damage report: Large hole smashed into bedroom drywall and broken window pane. Negligence confirmed."

        mock_gl.nondet.exec_prompt_responses = [
            json.dumps({
                "is_tenant_liable": True,
                "deduction_percentage": 40,
                "arbitration_reasoning": "Actual damage confirmed. 40% deducted for repair costs."
            })
        ]

        self.contract.open_dispute(0, "https://rentguard-escrow.vercel.app/mock_evidence_actual_damage.txt")

        escrow_json = self.contract.get_escrow(0)
        escrow = json.loads(escrow_json)

        self.assertTrue(escrow["is_tenant_liable"])
        self.assertEqual(escrow["deduction_percentage"], 40)
        self.assertEqual(escrow["status"], "RESOLVED_SPLIT")
        self.assertTrue(any(t["target"] == tenant and t["value"] == 600000000000000000 for t in mock_gl.transfers_log))
        self.assertTrue(any(t["target"] == landlord and t["value"] == 400000000000000000 for t in mock_gl.transfers_log))

    def test_validator_rerun_scrape_failure_rejects_consensus(self):
        """Verify validator rerun scrape failure returns False and rejects consensus."""
        tenant = "0x1111111111111111111111111111111111111111"
        landlord = "0x2222222222222222222222222222222222222222"
        mock_gl.message = MockMessage(sender=tenant, value=1000000000000000000)
        self.contract.create_escrow(landlord)

        mock_gl.nondet.web.fail_on_next = True

        self.contract.open_dispute(0, "https://flaky-server.com/evidence")

        escrow_json = self.contract.get_escrow(0)
        escrow = json.loads(escrow_json)

        self.assertEqual(escrow["status"], "FAILED")

if __name__ == '__main__':
    unittest.main()
