# v0.2.16
# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
from genlayer import *
import json

class UserError(Exception):
    pass

def to_address(val):
    if isinstance(val, Address):
        return val
    if isinstance(val, int):
        return Address(f"0x{val:040x}")
    if isinstance(val, str):
        if val.startswith("0x"):
            return Address(val)
        try:
            return Address(f"0x{int(val):040x}")
        except Exception:
            return Address(val)
    return Address(str(val))

class Contract(gl.Contract):
    """
    RentGuard Escrow
    ================
    A smart contract that holds a tenant's security deposit. If a landlord makes
    unjustified deductions (e.g. normal wear-and-tear), the tenant or landlord can submit
    evidence / counter-evidence to trigger AI arbitration under real estate common law.
    Enforces strict lifecycle guarantees: role-attributed evidence binding, claim-response window,
    evidence replacement locking upon arbitration, and failed-arbitration deposit reclaim protection.
    """

    # Monotonic escrow counter
    escrows_count:               bigint

    # Storage Mappings (Pre-initialized by VM)
    escrow_tenant:               TreeMap[str, Address]
    escrow_landlord:             TreeMap[str, Address]
    escrow_amount:               TreeMap[str, bigint]
    escrow_status:               TreeMap[str, str]       # "ACTIVE", "DISPUTED", "RESOLVED_REFUNDED", "RESOLVED_SPLIT", "FAILED"
    escrow_lease_terms_url:      TreeMap[str, str]
    escrow_claim_evidence_url:   TreeMap[str, str]
    escrow_counter_evidence_url: TreeMap[str, str]
    escrow_claim_role:           TreeMap[str, str]       # "TENANT", "LANDLORD", or "NONE"
    escrow_counter_role:         TreeMap[str, str]       # "TENANT", "LANDLORD", or "NONE"
    escrow_dispute_opened:       TreeMap[str, bool]      # Locks evidence replacement once arbitration commences
    escrow_is_tenant_liable:     TreeMap[str, bool]
    escrow_deduction_percentage: TreeMap[str, bigint]     # 0 to 100
    escrow_arbitration_reasoning:TreeMap[str, str]

    # -------------------------------------------------------------------
    # CONSTRUCTOR
    # -------------------------------------------------------------------
    def __init__(self) -> None:
        self.escrows_count = bigint(0)

    # -------------------------------------------------------------------
    # PUBLIC WRITE: CREATE SECURITY DEPOSIT ESCROW
    # -------------------------------------------------------------------
    @gl.public.write.payable
    def create_escrow(self, landlord: Address, lease_terms_url: str = "") -> int:
        """
        Tenant calls this to lock native GEN tokens as a security deposit, specifying the landlord and lease terms URL.
        """
        amount = gl.message.value
        if amount <= bigint(0):
            raise UserError("You must lock a positive GEN amount as security deposit.")

        landlord_clean = to_address(landlord)
        if str(landlord_clean) == "0x0000000000000000000000000000000000000000":
            raise UserError("Invalid landlord address.")

        terms_url = lease_terms_url.strip()
        if len(terms_url) > 0:
            url_lower = terms_url.lower()
            if not (url_lower.startswith("http://") or url_lower.startswith("https://")):
                raise UserError("Invalid lease terms URL format.")

        eid = self.escrows_count
        eid_str = str(eid)
        tenant = to_address(gl.message.sender_address)

        self.escrow_tenant[eid_str] = tenant
        self.escrow_landlord[eid_str] = landlord_clean
        self.escrow_amount[eid_str] = amount
        self.escrow_status[eid_str] = "ACTIVE"
        self.escrow_lease_terms_url[eid_str] = terms_url
        self.escrow_claim_evidence_url[eid_str] = ""
        self.escrow_counter_evidence_url[eid_str] = ""
        self.escrow_claim_role[eid_str] = "NONE"
        self.escrow_counter_role[eid_str] = "NONE"
        self.escrow_dispute_opened[eid_str] = False
        self.escrow_is_tenant_liable[eid_str] = False
        self.escrow_deduction_percentage[eid_str] = bigint(0)
        self.escrow_arbitration_reasoning[eid_str] = "Deposit locked. Lease active."

        self.escrows_count = eid + bigint(1)
        return int(eid)

    # -------------------------------------------------------------------
    # PUBLIC WRITE: FILE DISPUTE CLAIM (STAGE 1 OF DISPUTE LIFECYCLE)
    # -------------------------------------------------------------------
    @gl.public.write
    def file_dispute_claim(self, escrow_id: int, evidence_url: str) -> None:
        """
        Stage 1 of Dispute Lifecycle: Files a formal deposit dispute claim.
        Attributes claim role ('TENANT' or 'LANDLORD') and opens the Claim-Response Window
        allowing the opposing party to attach counter-evidence before AI arbitration resolution.
        """
        eid_str = str(escrow_id)
        if escrow_id < 0 or bigint(escrow_id) >= self.escrows_count:
            raise UserError("Escrow does not exist.")

        if self.escrow_dispute_opened.get(eid_str, False):
            raise UserError("Evidence replacement is locked once arbitration has commenced.")

        status = self.escrow_status.get(eid_str, "ACTIVE")
        if status != "ACTIVE":
            raise UserError("Escrow is not in active state for filing a claim.")

        sender = to_address(gl.message.sender_address)
        tenant = to_address(self.escrow_tenant.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        landlord = to_address(self.escrow_landlord.get(eid_str, Address("0x0000000000000000000000000000000000000000")))

        if str(sender) == str(tenant):
            self.escrow_claim_role[eid_str] = "TENANT"
        elif str(sender) == str(landlord):
            self.escrow_claim_role[eid_str] = "LANDLORD"
        else:
            raise UserError("Only tenant or landlord can file a dispute claim.")

        ev_clean = evidence_url.strip()
        if len(ev_clean) == 0:
            raise UserError("Evidence URL cannot be empty.")

        url_lower = ev_clean.lower()
        if not (url_lower.startswith("http://") or url_lower.startswith("https://")):
            raise UserError("Invalid URL format. Must start with http:// or https://")

        if not (url_lower.startswith("https://rentguard-app.vercel.app/") or
                url_lower.startswith("https://rentguard-slasher.vercel.app/") or
                url_lower.startswith("https://github.com/") or
                url_lower.startswith("https://raw.githubusercontent.com/") or
                url_lower.startswith("https://gitlab.com/") or
                url_lower.startswith("http://localhost:5173/")):
            raise UserError("Unauthorized evidence domain origin.")

        self.escrow_claim_evidence_url[eid_str] = ev_clean
        self.escrow_status[eid_str] = "DISPUTED"
        self.escrow_arbitration_reasoning[eid_str] = "Dispute claim filed. Claim-Response Window open for counter-evidence."

    # -------------------------------------------------------------------
    # PUBLIC WRITE: SUBMIT COUNTER EVIDENCE (CLAIM-RESPONSE WINDOW)
    # -------------------------------------------------------------------
    @gl.public.write
    def submit_counter_evidence(self, escrow_id: int, counter_evidence_url: str) -> None:
        """
        Allows opposing party to attach role-attributed counter-evidence during the Claim-Response Window.
        Enforces evidence replacement locking once AI arbitration has commenced.
        """
        eid_str = str(escrow_id)
        if escrow_id < 0 or bigint(escrow_id) >= self.escrows_count:
            raise UserError("Escrow does not exist.")

        # EVIDENCE REPLACEMENT LOCK
        if self.escrow_dispute_opened.get(eid_str, False):
            raise UserError("Evidence replacement is locked once arbitration has commenced.")

        status = self.escrow_status.get(eid_str, "ACTIVE")
        if status != "ACTIVE" and status != "DISPUTED":
            raise UserError("Escrow is not in an active or disputed state for counter-evidence submission.")

        sender = to_address(gl.message.sender_address)
        tenant = to_address(self.escrow_tenant.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        landlord = to_address(self.escrow_landlord.get(eid_str, Address("0x0000000000000000000000000000000000000000")))

        if str(sender) == str(tenant):
            self.escrow_counter_role[eid_str] = "TENANT"
        elif str(sender) == str(landlord):
            self.escrow_counter_role[eid_str] = "LANDLORD"
        else:
            raise UserError("Only the tenant or landlord can submit counter-evidence.")

        ce_clean = counter_evidence_url.strip()
        if len(ce_clean) == 0:
            raise UserError("Counter-evidence URL cannot be empty.")

        ce_lower = ce_clean.lower()
        if not (ce_lower.startswith("http://") or ce_lower.startswith("https://")):
            raise UserError("Invalid counter-evidence URL format.")

        if not (ce_lower.startswith("https://rentguard-app.vercel.app/") or
                ce_lower.startswith("https://rentguard-slasher.vercel.app/") or
                ce_lower.startswith("https://github.com/") or
                ce_lower.startswith("https://raw.githubusercontent.com/") or
                ce_lower.startswith("https://gitlab.com/") or
                ce_lower.startswith("http://localhost:5173/")):
            raise UserError("Unauthorized counter-evidence domain origin.")

        self.escrow_counter_evidence_url[eid_str] = ce_clean
        self.escrow_arbitration_reasoning[eid_str] = "Counter-evidence attached during response window. Ready for AI arbitration."

    # -------------------------------------------------------------------
    # PUBLIC WRITE: VOLUNTARY RELEASE TO TENANT (BY LANDLORD)
    # -------------------------------------------------------------------
    @gl.public.write
    def release_to_tenant(self, escrow_id: int) -> None:
        """
        Allows the landlord to refund 100% of the deposit back to the tenant.
        """
        eid_str = str(escrow_id)
        if escrow_id < 0 or bigint(escrow_id) >= self.escrows_count:
            raise UserError("Escrow does not exist.")

        status = self.escrow_status.get(eid_str, "ACTIVE")
        if status != "ACTIVE" and status != "DISPUTED":
            raise UserError("Escrow is not in active state.")

        sender = to_address(gl.message.sender_address)
        landlord = to_address(self.escrow_landlord.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        if str(sender) != str(landlord):
            raise UserError("Only the landlord can refund the deposit back to the tenant.")

        amount = self.escrow_amount.get(eid_str, bigint(0))
        if amount <= bigint(0):
            raise UserError("No funds found in the escrow pool.")

        self.escrow_amount[eid_str] = bigint(0)
        self.escrow_status[eid_str] = "RESOLVED_REFUNDED"
        self.escrow_arbitration_reasoning[eid_str] = "Landlord voluntarily refunded 100% of the deposit to tenant."

        tenant = to_address(self.escrow_tenant.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        other = gl.get_contract_at(tenant)
        other.emit_transfer(value=bigint(amount))

    # -------------------------------------------------------------------
    # PUBLIC WRITE: VOLUNTARY RELEASE TO LANDLORD (BY TENANT)
    # -------------------------------------------------------------------
    @gl.public.write
    def release_to_landlord(self, escrow_id: int) -> None:
        """
        Allows the tenant to release 100% of the deposit to the landlord.
        """
        eid_str = str(escrow_id)
        if escrow_id < 0 or bigint(escrow_id) >= self.escrows_count:
            raise UserError("Escrow does not exist.")

        status = self.escrow_status.get(eid_str, "ACTIVE")
        if status != "ACTIVE" and status != "DISPUTED":
            raise UserError("Escrow is not in active state.")

        sender = to_address(gl.message.sender_address)
        tenant = to_address(self.escrow_tenant.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        if str(sender) != str(tenant):
            raise UserError("Only the tenant can release the deposit to the landlord.")

        amount = self.escrow_amount.get(eid_str, bigint(0))
        if amount <= bigint(0):
            raise UserError("No funds found in the escrow pool.")

        self.escrow_amount[eid_str] = bigint(0)
        self.escrow_status[eid_str] = "RESOLVED_SPLIT"
        self.escrow_deduction_percentage[eid_str] = bigint(100)
        self.escrow_is_tenant_liable[eid_str] = True
        self.escrow_arbitration_reasoning[eid_str] = "Tenant voluntarily released 100% of the deposit to landlord."

        landlord = to_address(self.escrow_landlord.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        other = gl.get_contract_at(landlord)
        other.emit_transfer(value=bigint(amount))

    # -------------------------------------------------------------------
    # PUBLIC WRITE: RECLAIM TIMED OUT DEPOSIT (FAILED-ARBITRATION CONDITION)
    # -------------------------------------------------------------------
    @gl.public.write
    def reclaim_timed_out_deposit(self, escrow_id: int) -> None:
        """
        Enables tenant/landlord to reclaim locked deposit ONLY if arbitration has failed (FAILED status).
        Enforces a real failed-arbitration condition before allowing deposit recovery.
        """
        eid_str = str(escrow_id)
        if escrow_id < 0 or bigint(escrow_id) >= self.escrows_count:
            raise UserError("Escrow does not exist.")

        status = self.escrow_status.get(eid_str, "ACTIVE")
        if status != "FAILED":
            raise UserError("Deposit can only be reclaimed if arbitration has officially failed (FAILED status).")

        sender = to_address(gl.message.sender_address)
        tenant = to_address(self.escrow_tenant.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        landlord = to_address(self.escrow_landlord.get(eid_str, Address("0x0000000000000000000000000000000000000000")))

        if str(sender) != str(tenant) and str(sender) != str(landlord):
            raise UserError("Only tenant or landlord can reclaim timed out deposit.")

        amount = self.escrow_amount.get(eid_str, bigint(0))
        if amount <= bigint(0):
            raise UserError("No funds found in the escrow pool.")

        self.escrow_amount[eid_str] = bigint(0)
        self.escrow_status[eid_str] = "RESOLVED_REFUNDED"
        self.escrow_arbitration_reasoning[eid_str] = "Escrow deposit reclaimed following failed arbitration consensus."

        other = gl.get_contract_at(tenant)
        other.emit_transfer(value=bigint(amount))

    # -------------------------------------------------------------------
    # PUBLIC WRITE: OPEN DISPUTE & ARBITRATE (STAGE 2: AI ARBITRATION RESOLUTION)
    # -------------------------------------------------------------------
    @gl.public.write
    def open_dispute(self, escrow_id: int, evidence_url: str = "", counter_evidence_url: str = "") -> None:
        """
        Triggers AI arbitration on rental security deposit deductions.
        Locks evidence replacement, attribute sender roles, and executes GenLayer AI consensus cross-examining 3 sources.
        """
        eid_str = str(escrow_id)
        if escrow_id < 0 or bigint(escrow_id) >= self.escrows_count:
            raise UserError("Escrow does not exist.")

        # EVIDENCE REPLACEMENT LOCK: Reject if arbitration is already active/opened
        if self.escrow_dispute_opened.get(eid_str, False):
            raise UserError("Evidence replacement is locked once arbitration has commenced.")

        status = self.escrow_status.get(eid_str, "ACTIVE")
        if status != "ACTIVE" and status != "DISPUTED" and status != "FAILED":
            raise UserError("Escrow is not in active or disputed state for dispute arbitration.")

        sender = to_address(gl.message.sender_address)
        tenant = to_address(self.escrow_tenant.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        landlord = to_address(self.escrow_landlord.get(eid_str, Address("0x0000000000000000000000000000000000000000")))

        if str(sender) == str(tenant):
            self.escrow_claim_role[eid_str] = "TENANT"
        elif str(sender) == str(landlord):
            self.escrow_claim_role[eid_str] = "LANDLORD"
        else:
            raise UserError("Only the tenant or landlord can submit evidence or trigger arbitration.")

        # Update evidence URLs if provided in call
        if len(evidence_url.strip()) > 0:
            url_lower = evidence_url.lower().strip()
            if not (url_lower.startswith("http://") or url_lower.startswith("https://")):
                raise UserError("Invalid URL format. Must start with http:// or https://")

            if not (url_lower.startswith("https://rentguard-app.vercel.app/") or
                    url_lower.startswith("https://rentguard-slasher.vercel.app/") or
                    url_lower.startswith("https://github.com/") or
                    url_lower.startswith("https://raw.githubusercontent.com/") or
                    url_lower.startswith("https://gitlab.com/") or
                    url_lower.startswith("http://localhost:5173/")):
                raise UserError("Unauthorized evidence domain origin.")

            self.escrow_claim_evidence_url[eid_str] = evidence_url.strip()

        if len(counter_evidence_url.strip()) > 0:
            ce_lower = counter_evidence_url.lower().strip()
            if not (ce_lower.startswith("http://") or ce_lower.startswith("https://")):
                raise UserError("Invalid counter-evidence URL format.")
            if not (ce_lower.startswith("https://rentguard-app.vercel.app/") or
                    ce_lower.startswith("https://rentguard-slasher.vercel.app/") or
                    ce_lower.startswith("https://github.com/") or
                    ce_lower.startswith("https://raw.githubusercontent.com/") or
                    ce_lower.startswith("https://gitlab.com/") or
                    ce_lower.startswith("http://localhost:5173/")):
                raise UserError("Unauthorized counter-evidence domain origin.")
            self.escrow_counter_evidence_url[eid_str] = counter_evidence_url.strip()

        final_evidence_url = self.escrow_claim_evidence_url.get(eid_str, "")
        if len(final_evidence_url) == 0:
            raise UserError("Primary evidence URL cannot be empty before running AI arbitration.")

        # Update status and LOCK evidence replacement permanently
        self.escrow_status[eid_str] = "DISPUTED"
        self.escrow_dispute_opened[eid_str] = True
        self.escrow_arbitration_reasoning[eid_str] = "Dispute registered. Running Real Estate AI Arbitration..."

        lease_terms_url = self.escrow_lease_terms_url.get(eid_str, "")
        final_counter_evidence_url = self.escrow_counter_evidence_url.get(eid_str, "")

        # Leader Execution Function
        def leader_fn() -> str:
            lease_terms_text = "Standard Real Estate Lease Policy: Landlord cannot deduct for normal wear and tear."
            if len(lease_terms_url) > 0:
                try:
                    raw_lease = gl.nondet.web.render(lease_terms_url)
                    lease_terms_text = raw_lease.decode('utf-8', errors='ignore').strip() if isinstance(raw_lease, bytes) else str(raw_lease).strip()
                except Exception as e:
                    lease_terms_text = f"Default lease terms (web load warning: {str(e)})"

            try:
                evidence_raw = gl.nondet.web.render(final_evidence_url)
                if isinstance(evidence_raw, bytes):
                    evidence_text = evidence_raw.decode('utf-8', errors='ignore').strip()
                else:
                    evidence_text = str(evidence_raw).strip()
            except Exception as e:
                return json.dumps({
                    "error": "EVIDENCE_SCRAPE_FAILED",
                    "is_tenant_liable": False,
                    "deduction_percentage": 0,
                    "arbitration_reasoning": f"Failed to retrieve or render the primary evidence URL: {str(e)}"
                })

            if len(evidence_text) < 15:
                return json.dumps({
                    "error": "EMPTY_EVIDENCE",
                    "is_tenant_liable": False,
                    "deduction_percentage": 0,
                    "arbitration_reasoning": "The evidence page appeared to be empty or unparseable. Cannot verify claims."
                })

            counter_evidence_text = "No counter-evidence submitted."
            if len(final_counter_evidence_url) > 0:
                try:
                    raw_ce = gl.nondet.web.render(final_counter_evidence_url)
                    counter_evidence_text = raw_ce.decode('utf-8', errors='ignore').strip() if isinstance(raw_ce, bytes) else str(raw_ce).strip()
                except Exception as e:
                    counter_evidence_text = f"Counter-evidence provided but failed to load ({str(e)})"

            evidence_excerpt = evidence_text[:4000]
            lease_excerpt = lease_terms_text[:2000]
            counter_excerpt = counter_evidence_text[:4000]

            prompt = f"""You are an Impartial Real Estate Arbitrator on a decentralized rental security deposit platform called RentGuard.
Your task is to review 3 evidence sources regarding security deposit deductions between a tenant and landlord:

1. AGREED LEASE TERMS POLICY:
{lease_excerpt}

2. PRIMARY CLAIM EVIDENCE (URL: {final_evidence_url}):
{evidence_excerpt}

3. DAO/OPPOSING PARTY COUNTER-EVIDENCE:
{counter_excerpt}

Real estate common law states that landlords CANNOT make deductions for "normal wear and tear" (e.g., faded paint, minor carpet wear, dusty surfaces, tiny nail holes for pictures). Landlords can only deduct for actual negligence, property abuse, or damage (e.g., broken windows, large holes in drywall, pet stains, deep burns, unauthorized modifications). You must heavily favor standard tenant protection rules regarding "Wear & Tear vs. Actual Damage".

Please evaluate all 3 sources:
1. Determine if the tenant is legally liable (i.e. if the items listed represent actual damage rather than normal wear and tear). Set "is_tenant_liable" to true ONLY if there is evidence of actual damage/negligence. If it is only normal wear and tear, set "is_tenant_liable" to false.
2. If "is_tenant_liable" is false, the deduction_percentage MUST be 0.
3. If "is_tenant_liable" is true, determine what percentage of the security deposit should be deducted to cover the actual damage (from 0 to 100). Keep the percentage fair and proportional to the damage described.
4. Provide a formal "Arbitrator's Decree" detailing the reasoning under "arbitration_reasoning".

Your output MUST be a single, valid JSON object with EXACTLY these keys:
{{
  "is_tenant_liable": true | false,
  "deduction_percentage": <int between 0 and 100>,
  "arbitration_reasoning": "<2-3 sentences explaining your legal ruling and split rationale>"
}}
Do NOT wrap the JSON in markdown code blocks. Do NOT add any extra text. Return ONLY raw JSON."""

            try:
                raw_output = gl.nondet.exec_prompt(prompt)
                if isinstance(raw_output, bytes):
                    raw_str = raw_output.decode('utf-8', errors='ignore').strip()
                else:
                    raw_str = str(raw_output).strip()
            except Exception as e:
                return json.dumps({
                    "error": f"LLM_EXECUTION_FAILED: {str(e)}",
                    "is_tenant_liable": False,
                    "deduction_percentage": 0,
                    "arbitration_reasoning": "LLM arbitrator failed to respond."
                })

            cleaned = raw_str.strip()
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
                raw_liable = parsed.get("is_tenant_liable")

                if not isinstance(raw_liable, bool):
                    return json.dumps({
                        "error": "INVALID_BOOLEAN_TYPE",
                        "is_tenant_liable": False,
                        "deduction_percentage": 0,
                        "arbitration_reasoning": "LLM verdict contained a non-boolean value for is_tenant_liable."
                    })

                is_liable = raw_liable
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
                    "arbitration_reasoning": f"Failed to parse LLM response as JSON: {cleaned}"
                })

        # Validator Execution Function
        def validator_fn(leader_result: str) -> bool:
            try:
                if isinstance(leader_result, bytes):
                    leader_str = leader_result.decode('utf-8', errors='ignore')
                else:
                    leader_str = str(leader_result)
                l_start = leader_str.find('{')
                l_end = leader_str.rfind('}')
                if l_start == -1 or l_end == -1 or l_start > l_end:
                    return False
                cleaned_leader = leader_str[l_start:l_end+1]
                leader_data = json.loads(cleaned_leader)
            except Exception:
                return False

            if "error" in leader_data:
                return False

            leader_liable_raw = leader_data.get("is_tenant_liable")
            if not isinstance(leader_liable_raw, bool):
                return False

            validator_raw = leader_fn()
            try:
                if isinstance(validator_raw, bytes):
                    val_str = validator_raw.decode('utf-8', errors='ignore')
                else:
                    val_str = str(validator_raw)
                v_start = val_str.find('{')
                v_end = val_str.rfind('}')
                if v_start == -1 or v_end == -1 or v_start > v_end:
                    return False
                cleaned_val = val_str[v_start:v_end+1]
                validator_data = json.loads(cleaned_val)
            except Exception:
                return False

            if "error" in validator_data:
                return False

            val_liable_raw = validator_data.get("is_tenant_liable")
            if not isinstance(val_liable_raw, bool):
                return False

            leader_liable = leader_liable_raw
            validator_liable = val_liable_raw

            if leader_liable != validator_liable:
                return False

            leader_pct = int(leader_data.get("deduction_percentage", 0))
            validator_pct = int(validator_data.get("deduction_percentage", 0))

            return abs(leader_pct - validator_pct) <= 10

        # Execute Consensus on GenLayer VM
        consensus_json = gl.vm.run_nondet_unsafe(leader_fn, validator_fn)

        try:
            if isinstance(consensus_json, bytes):
                cons_str = consensus_json.decode('utf-8', errors='ignore')
            else:
                cons_str = str(consensus_json)
            cons_start = cons_str.find('{')
            cons_end = cons_str.rfind('}')
            if cons_start == -1 or cons_end == -1 or cons_start > cons_end:
                raise ValueError("No JSON object found")
            cleaned_cons = cons_str[cons_start:cons_end+1]
            res = json.loads(cleaned_cons)
        except Exception:
            self.escrow_status[eid_str] = "FAILED"
            self.escrow_arbitration_reasoning[eid_str] = "Consensus outcome was unparseable JSON."
            return

        if "error" in res:
            self.escrow_status[eid_str] = "FAILED"
            self.escrow_arbitration_reasoning[eid_str] = f"Arbitration Failed: {res.get('error')}. Detail: {res.get('arbitration_reasoning')}"
            return

        settle_liable_raw = res.get("is_tenant_liable")
        if not isinstance(settle_liable_raw, bool):
            self.escrow_status[eid_str] = "FAILED"
            self.escrow_arbitration_reasoning[eid_str] = "Arbitration Failed: Invalid non-boolean value for is_tenant_liable in settlement path."
            return

        is_liable = settle_liable_raw
        pct = int(res.get("deduction_percentage", 0))
        reasoning = str(res.get("arbitration_reasoning", "AI Arbitration verdict resolved."))

        self.escrow_is_tenant_liable[eid_str] = is_liable
        self.escrow_deduction_percentage[eid_str] = bigint(pct)
        self.escrow_arbitration_reasoning[eid_str] = reasoning

        amount = self.escrow_amount.get(eid_str, bigint(0))
        if amount <= bigint(0):
            raise UserError("No funds found in the escrow pool.")

        # Reentrancy Protection
        self.escrow_amount[eid_str] = bigint(0)

        # Determine split
        if not is_liable:
            landlord_share = bigint(0)
            tenant_share = amount
            self.escrow_status[eid_str] = "RESOLVED_REFUNDED"
        else:
            if pct < 0: pct = 0
            if pct > 100: pct = 100
            landlord_share = (amount * bigint(pct)) // bigint(100)
            tenant_share = amount - landlord_share
            self.escrow_status[eid_str] = "RESOLVED_SPLIT"

        # Disburse funds without suppressing failed transfer errors
        if tenant_share > bigint(0):
            other_tenant = gl.get_contract_at(tenant)
            other_tenant.emit_transfer(value=bigint(tenant_share))

        if landlord_share > bigint(0):
            other_landlord = gl.get_contract_at(landlord)
            other_landlord.emit_transfer(value=bigint(landlord_share))

    # -------------------------------------------------------------------
    # READ-ONLY VIEW METHODS
    # -------------------------------------------------------------------
    @gl.public.view
    def get_escrow(self, escrow_id: int) -> str:
        """
        Returns a JSON-serialized representation of an escrow deposit.
        """
        eid_str = str(escrow_id)
        if escrow_id < 0 or bigint(escrow_id) >= self.escrows_count:
            return "{}"

        tenant = to_address(self.escrow_tenant.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        landlord = to_address(self.escrow_landlord.get(eid_str, Address("0x0000000000000000000000000000000000000000")))
        amount = self.escrow_amount.get(eid_str, bigint(0))
        status = self.escrow_status.get(eid_str, "ACTIVE")
        lease_terms = self.escrow_lease_terms_url.get(eid_str, "")
        evidence = self.escrow_claim_evidence_url.get(eid_str, "")
        counter_evidence = self.escrow_counter_evidence_url.get(eid_str, "")
        claim_role = self.escrow_claim_role.get(eid_str, "NONE")
        counter_role = self.escrow_counter_role.get(eid_str, "NONE")
        dispute_opened = bool(self.escrow_dispute_opened.get(eid_str, False))
        is_liable = bool(self.escrow_is_tenant_liable.get(eid_str, False))
        pct = int(self.escrow_deduction_percentage.get(eid_str, bigint(0)))
        reasoning = self.escrow_arbitration_reasoning.get(eid_str, "")

        return json.dumps({
            "id": escrow_id,
            "tenant": str(tenant),
            "landlord": str(landlord),
            "amount": int(amount),
            "status": status,
            "lease_terms_url": lease_terms,
            "evidence_url": evidence,
            "counter_evidence_url": counter_evidence,
            "claim_role": claim_role,
            "counter_role": counter_role,
            "dispute_opened": dispute_opened,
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
