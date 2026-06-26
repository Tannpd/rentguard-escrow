# v0.2.16
# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }

# =============================================================================
#  rentguard.py — RentGuard Escrow: Decentralized Security Deposit Arbitrator
#  GenLayer Intelligent Contract (v0.2.16)
# =============================================================================

from genlayer import *
import json

class Contract(gl.Contract):
    """
    RentGuard Escrow
    ================
    A smart contract that holds a tenant's security deposit. If a landlord makes
    unjustified deductions (e.g. normal wear-and-tear), the tenant can dispute it.
    The AI extracts evidence text from a submitted URL, evaluates the claims
    using standard real estate common law, rules on liability, and distributes
    funds automatically.
    """

    # Monotonic escrow counter
    escrows_count:               u64

    # Storage Mappings (Pre-initialized by VM; do not reassign in __init__)
    escrow_tenant:               TreeMap[u64, Address]
    escrow_landlord:             TreeMap[u64, Address]
    escrow_amount:               TreeMap[u64, u256]
    escrow_status:               TreeMap[u64, str]       # "ACTIVE", "DISPUTED", "RESOLVED_REFUNDED", "RESOLVED_SPLIT", "FAILED"
    escrow_evidence_url:         TreeMap[u64, str]
    escrow_is_tenant_liable:     TreeMap[u64, bool]
    escrow_deduction_percentage: TreeMap[u64, u256]      # 0 to 100
    escrow_arbitration_reasoning:TreeMap[u64, str]

    # ═══════════════════════════════════════════════════════════════════
    # CONSTRUCTOR
    # ═══════════════════════════════════════════════════════════════════
    def __init__(self) -> None:
        """
        Constructor. Standard GenLayer initialization.
        """
        self.escrows_count = 0

    # ═══════════════════════════════════════════════════════════════════
    # PUBLIC WRITE: CREATE SECURITY DEPOSIT ESCROW
    # ═══════════════════════════════════════════════════════════════════
    @gl.public.write
    def create_escrow(self, landlord: Address) -> int:
        """
        Tenant calls this to lock native GEN tokens as a security deposit, specifying the landlord.
        """
        amount = int(gl.message.value)
        if amount <= 0:
            raise UserError("You must lock a positive GEN amount as security deposit.")

        eid = self.escrows_count

        self.escrow_tenant[eid] = gl.message.sender_address
        self.escrow_landlord[eid] = landlord
        self.escrow_amount[eid] = amount
        self.escrow_status[eid] = "ACTIVE"
        self.escrow_evidence_url[eid] = ""
        self.escrow_is_tenant_liable[eid] = False
        self.escrow_deduction_percentage[eid] = 0
        self.escrow_arbitration_reasoning[eid] = "Deposit locked. Lease active."

        self.escrows_count = int(eid) + 1
        return int(eid)

    # ═══════════════════════════════════════════════════════════════════
    # PUBLIC WRITE: VOLUNTARY RELEASE TO TENANT (BY LANDLORD)
    # ═══════════════════════════════════════════════════════════════════
    @gl.public.write
    def release_to_tenant(self, escrow_id: int) -> None:
        """
        Allows the landlord to refund 100% of the deposit back to the tenant.
        """
        if escrow_id < 0 or escrow_id >= int(self.escrows_count):
            raise UserError("Escrow does not exist.")

        status = self.escrow_status.get(escrow_id, "ACTIVE")
        if status != "ACTIVE":
            raise UserError("Escrow is not in ACTIVE state.")

        landlord = self.escrow_landlord.get(escrow_id, Address("0x0000000000000000000000000000000000000000"))
        if gl.message.sender_address != landlord:
            raise UserError("Only the landlord can refund the deposit back to the tenant.")

        amount = int(self.escrow_amount.get(escrow_id, 0))
        if amount <= 0:
            raise UserError("No funds found in the escrow pool.")

        # Reentrancy protection
        self.escrow_amount[escrow_id] = 0
        self.escrow_status[escrow_id] = "RESOLVED_REFUNDED"
        self.escrow_arbitration_reasoning[escrow_id] = "Landlord voluntarily refunded 100% of the deposit to tenant."

        tenant = self.escrow_tenant.get(escrow_id, Address("0x0000000000000000000000000000000000000000"))
        other = gl.get_contract_at(tenant)
        other.emit_transfer(value=u256(amount))

    # ═══════════════════════════════════════════════════════════════════
    # PUBLIC WRITE: VOLUNTARY RELEASE TO LANDLORD (BY TENANT)
    # ═══════════════════════════════════════════════════════════════════
    @gl.public.write
    def release_to_landlord(self, escrow_id: int) -> None:
        """
        Allows the tenant to release 100% of the deposit to the landlord.
        """
        if escrow_id < 0 or escrow_id >= int(self.escrows_count):
            raise UserError("Escrow does not exist.")

        status = self.escrow_status.get(escrow_id, "ACTIVE")
        if status != "ACTIVE":
            raise UserError("Escrow is not in ACTIVE state.")

        tenant = self.escrow_tenant.get(escrow_id, Address("0x0000000000000000000000000000000000000000"))
        if gl.message.sender_address != tenant:
            raise UserError("Only the tenant can release the deposit to the landlord.")

        amount = int(self.escrow_amount.get(escrow_id, 0))
        if amount <= 0:
            raise UserError("No funds found in the escrow pool.")

        # Reentrancy protection
        self.escrow_amount[escrow_id] = 0
        self.escrow_status[escrow_id] = "RESOLVED_SPLIT"
        self.escrow_deduction_percentage[escrow_id] = 100
        self.escrow_is_tenant_liable[escrow_id] = True
        self.escrow_arbitration_reasoning[escrow_id] = "Tenant voluntarily released 100% of the deposit to landlord."

        landlord = self.escrow_landlord.get(escrow_id, Address("0x0000000000000000000000000000000000000000"))
        other = gl.get_contract_at(landlord)
        other.emit_transfer(value=u256(amount))

    # ═══════════════════════════════════════════════════════════════════
    # PUBLIC WRITE: OPEN DISPUTE (AI SPECTRUM CONSENSUS ARBITRATOR)
    # ═══════════════════════════════════════════════════════════════════
    @gl.public.write
    def open_dispute(self, escrow_id: int, evidence_url: str) -> None:
        """
        Tenant triggers this when they dispute a landlord's claim.
        The AI reads textual evidence from the URL, decides liability, and splits funds.
        """
        if escrow_id < 0 or escrow_id >= int(self.escrows_count):
            raise UserError("Escrow does not exist.")

        status = self.escrow_status.get(escrow_id, "ACTIVE")
        if status != "ACTIVE" and status != "FAILED":
            raise UserError("Escrow is not in active or failed state.")

        tenant = self.escrow_tenant.get(escrow_id, Address("0x0000000000000000000000000000000000000000"))
        if gl.message.sender_address != tenant:
            raise UserError("Only the tenant can open a dispute.")

        if len(evidence_url.strip()) == 0:
            raise UserError("Evidence URL cannot be empty.")

        # Update status and save evidence URL
        self.escrow_evidence_url[escrow_id] = evidence_url.strip()
        self.escrow_status[escrow_id] = "DISPUTED"
        self.escrow_arbitration_reasoning[escrow_id] = "Dispute registered. Running Real Estate AI Arbitration..."

        # Non-Deterministic Consensus Function
        def leader_fn() -> str:
            # 1. Fetch web contents
            evidence_failed = False
            try:
                evidence_raw = gl.nondet.web.render(evidence_url)
                evidence_text = evidence_raw.strip()
            except Exception as e:
                evidence_failed = True
                evidence_text = f"ERROR: Evidence URL page failed to load: {str(e)}"

            # Edge Case: URL unreachable or scrape empty
            if evidence_failed or len(evidence_text) < 50:
                return json.dumps({
                    "error": "URL_LOAD_FAILED",
                    "is_tenant_liable": False,
                    "deduction_percentage": 0,
                    "arbitration_reasoning": f"Forensic web scraper failed to retrieve sufficient textual evidence from: {evidence_url}"
                })

            evidence_excerpt = evidence_text[:6000]

            # 2. AI Arbitrator Prompt: instructing standard wear-and-tear laws
            prompt = f"""You are an Impartial Real Estate Arbitrator on a decentralized rental security deposit platform called RentGuard.
Your task is to review a dispute between a tenant and a landlord regarding security deposit deductions.

Real estate common law states that landlords CANNOT make deductions for "normal wear and tear" (e.g., faded paint, minor carpet wear, dusty surfaces, tiny nail holes for pictures). Landlords can only deduct for actual negligence, property abuse, or damage (e.g., broken windows, large holes in drywall, pet stains, deep burns, unauthorized modifications). You must heavily favor standard tenant protection rules regarding "Wear & Tear vs. Actual Damage".

Evidence URL: {evidence_url}
Scraped Evidence Text:
--- START EVIDENCE ---
{evidence_excerpt}
--- END EVIDENCE ---

Please evaluate the landlord's claims and tenant's defenses.
1. Determine if the tenant is legally liable (i.e. if the items listed represent actual damage rather than normal wear and tear). Set "is_tenant_liable" to true only if there is evidence of actual damage/negligence. If it is only normal wear and tear, set "is_tenant_liable" to false.
2. If "is_tenant_liable" is false, the deduction_percentage MUST be 0.
3. If "is_tenant_liable" is true, determine what percentage of the security deposit should be deducted to cover the actual damage (from 0 to 100). Keep the percentage fair and proportional to the damage described (e.g., do not charge 100% of a large deposit for a single stained rug).
4. Provide a formal "Arbitrator's Decree" detailing the reasoning under "arbitration_reasoning".

Your output MUST be a single, valid JSON object with EXACTLY these keys:
{{
  "is_tenant_liable": true | false,
  "deduction_percentage": <int between 0 and 100>,
  "arbitration_reasoning": "<2-3 sentences explaining your legal ruling and split rationale>"
}}
Do NOT wrap the JSON in markdown code blocks (such as ```json). Do NOT add any extra text or conversation. Only return the raw JSON."""

            try:
                raw_output = gl.nondet.exec_prompt(prompt)
            except Exception as e:
                return json.dumps({
                    "error": f"LLM_EXECUTION_FAILED: {str(e)}",
                    "is_tenant_liable": False,
                    "deduction_percentage": 0,
                    "arbitration_reasoning": "LLM arbitrator failed to respond."
                })

            cleaned = raw_output.strip()
            # Clean markdown code blocks if present
            if cleaned.startswith("```"):
                lines = cleaned.split("\n")
                inner = []
                for line in lines[1:]:
                    if line.strip() == "```":
                        break
                    inner.append(line)
                cleaned = "\n".join(inner).strip()

            try:
                parsed = json.loads(cleaned)
                is_liable = bool(parsed.get("is_tenant_liable", False))
                pct = int(parsed.get("deduction_percentage", 0))
                reasoning = str(parsed.get("arbitration_reasoning", "No reasoning supplied.")).strip()

                if pct < 0: pct = 0
                if pct > 100: pct = 100
                if not is_liable:
                    pct = 0

                return json.dumps({
                    "is_tenant_liable": is_liable,
                    "deduction_percentage": pct,
                    "arbitration_reasoning": reasoning[:1000]
                })
            except Exception as e:
                return json.dumps({
                    "error": f"JSON_PARSE_FAILED: {str(e)}",
                    "is_tenant_liable": False,
                    "deduction_percentage": 0,
                    "arbitration_reasoning": f"Failed to parse LLM response as JSON. Raw output: {cleaned}"
                })

        def validator_fn(leader_result: str) -> bool:
            """
            Custom Proportional Semantic Validator (MANDATORY):
            Enforces "Consensus on a Spectrum". Validates that:
            1. Core liability decision matches: leader["is_tenant_liable"] == validator["is_tenant_liable"]
            2. Deduction percentage is within a +/- 10% acceptable threshold.
            """
            try:
                leader_data = json.loads(leader_result)
            except Exception:
                return False

            if "error" in leader_data:
                allowed_errors = {"URL_LOAD_FAILED", "LLM_EXECUTION_FAILED", "JSON_PARSE_FAILED"}
                return any(err in str(leader_data.get("error", "")) for err in allowed_errors)

            validator_raw = leader_fn()
            try:
                validator_data = json.loads(validator_raw)
            except Exception:
                return True  # Abstain (agree) if validator has local parsing issue

            if "error" in validator_data:
                return True

            leader_liable = bool(leader_data.get("is_tenant_liable", False))
            validator_liable = bool(validator_data.get("is_tenant_liable", False))

            # The core boolean liability MUST match
            if leader_liable != validator_liable:
                return False

            leader_pct = int(leader_data.get("deduction_percentage", 0))
            validator_pct = int(validator_data.get("deduction_percentage", 0))

            # The deduction percentage must match within a 10% spectrum threshold
            return abs(leader_pct - validator_pct) <= 10

        # Execute Consensus on GenLayer VM
        consensus_json = gl.vm.run_nondet_unsafe(leader_fn, validator_fn)

        try:
            res = json.loads(consensus_json)
        except Exception:
            self.escrow_status[escrow_id] = "FAILED"
            self.escrow_arbitration_reasoning[escrow_id] = "Consensus outcome was unparseable JSON."
            return

        if "error" in res:
            self.escrow_status[escrow_id] = "FAILED"
            self.escrow_arbitration_reasoning[escrow_id] = f"Arbitration Failed: {res.get('error')}. Detail: {res.get('arbitration_reasoning')}"
            return

        is_liable = bool(res.get("is_tenant_liable", False))
        pct = int(res.get("deduction_percentage", 0))
        reasoning = str(res.get("arbitration_reasoning", "AI Arbitration verdict resolved."))

        self.escrow_is_tenant_liable[escrow_id] = is_liable
        self.escrow_deduction_percentage[escrow_id] = pct
        self.escrow_arbitration_reasoning[escrow_id] = reasoning

        amount = int(self.escrow_amount.get(escrow_id, 0))
        if amount <= 0:
            raise UserError("No funds found in the escrow pool.")

        # Reentrancy Protection
        self.escrow_amount[escrow_id] = 0

        # Determine split
        if not is_liable:
            landlord_share = 0
            tenant_share = amount
            self.escrow_status[escrow_id] = "RESOLVED_REFUNDED"
        else:
            if pct < 0: pct = 0
            if pct > 100: pct = 100
            landlord_share = (amount * pct) // 100
            tenant_share = amount - landlord_share
            self.escrow_status[escrow_id] = "RESOLVED_SPLIT"

        # Disburse funds
        tenant = self.escrow_tenant.get(escrow_id, Address("0x0000000000000000000000000000000000000000"))
        landlord = self.escrow_landlord.get(escrow_id, Address("0x0000000000000000000000000000000000000000"))

        if tenant_share > 0:
            other_tenant = gl.get_contract_at(tenant)
            other_tenant.emit_transfer(value=u256(tenant_share))

        if landlord_share > 0:
            other_landlord = gl.get_contract_at(landlord)
            other_landlord.emit_transfer(value=u256(landlord_share))

    # ═══════════════════════════════════════════════════════════════════
    # READ-ONLY VIEW METHODS
    # ═══════════════════════════════════════════════════════════════════
    @gl.public.view
    def get_escrow(self, escrow_id: int) -> str:
        """
        Returns a JSON-serialized representation of an escrow deposit.
        """
        if escrow_id < 0 or escrow_id >= int(self.escrows_count):
            return "{}"

        tenant = self.escrow_tenant.get(escrow_id, Address("0x0000000000000000000000000000000000000000"))
        landlord = self.escrow_landlord.get(escrow_id, Address("0x0000000000000000000000000000000000000000"))
        amount = int(self.escrow_amount.get(escrow_id, 0))
        status = self.escrow_status.get(escrow_id, "ACTIVE")
        evidence = self.escrow_evidence_url.get(escrow_id, "")
        is_liable = bool(self.escrow_is_tenant_liable.get(escrow_id, False))
        pct = int(self.escrow_deduction_percentage.get(escrow_id, 0))
        reasoning = self.escrow_arbitration_reasoning.get(escrow_id, "")

        return json.dumps({
            "id": escrow_id,
            "tenant": str(tenant),
            "landlord": str(landlord),
            "amount": amount,
            "status": status,
            "evidence_url": evidence,
            "is_tenant_liable": is_liable,
            "deduction_percentage": pct,
            "arbitration_reasoning": reasoning
        })

    @gl.public.view
    def get_escrows_count(self) -> int:
        """
        Returns the total number of escrows created.
        """
        return int(self.escrows_count)
