# RentGuard Escrow — Decentralized Real Estate Security Deposit Arbitrator

A smart contract protocol designed to protect tenants from unfair security deposit deductions. At the end of a lease, if a dispute arises over "normal wear-and-tear" vs "actual damage", the tenant can trigger RentGuard. The contract scrapes evidence from a web URL, uses GenLayer's AI nodes to arbitrate based on standard real estate common law, and auto-disburses the funds based on a custom spectrum consensus validator.

## 🎯 The Pitch
**"Why RentGuard Escrow DIES without GenLayer."**

Traditional smart contracts (like Ethereum EVM) are entirely deterministic and isolated. They cannot fetch web pages natively and cannot reason about natural language evidence (such as move-in/move-out reports, emails, or receipts). To build this on EVM, you would need complex, expensive, and highly centralized Web2 oracles to scrape pages and call LLMs.

**GenLayer solves this entirely.** RentGuard runs natively on GenLayer, calling `gl.nondet.web.render` to extract evidence text directly from a URL, and `gl.nondet.exec_prompt` to act as an impartial arbitrator. By wrapping this in GenLayer's consensus mechanism (`run_nondet_unsafe`), multiple validator nodes independently scrape the evidence and run the LLM. They verify consensus on a spectrum (+/- 10% deduction tolerance) on-chain. **Without GenLayer, RentGuard is mathematically impossible to implement in a decentralized manner.**

---

## 🛠️ Project Structure
```
D:\Gen\RentGuard\
├── contracts/
│   └── rentguard.py      # GenLayer Intelligent Contract (v0.2.16)
├── frontend/
│   ├── src/
│   │   ├── App.jsx       # Custom Digital Dossier UI
│   │   ├── index.css     # Themed CSS system (Midnight Slate, Evidence Yellow, CRT Logs)
│   │   ├── useRentGuard.js # React hook for GenLayer StudioNet interaction
│   │   └── main.jsx
│   ├── index.html        # Entry HTML
│   ├── vite.config.js    # Dev server configuration
│   ├── .env              # Environment config containing contract address
│   └── package.json      # React + genlayer-js client libraries
└── README.md             # Project Documentation
```

---

## 🚀 Step-by-Step Deployment Guide

### Step 1: Deploy the Smart Contract using GenLayer Studio
1. Open the **GenLayer Studio** (usually running at [http://localhost:3000](http://localhost:3000) or the official studio web interface).
2. Create a new file named `rentguard.py` in the Studio contract explorer.
3. Copy the contents of `D:\Gen\RentGuard\contracts\rentguard.py` and paste them into the editor in GenLayer Studio.
4. Click **Compile** to verify the syntax and dependencies.
5. Under the **Deploy** panel, click **Deploy Contract**.
6. Once deployed, note down the generated contract address (e.g. `0x0F0D...`).

### Step 2: Configure the Frontend
1. Open the `.env` file located at `D:\Gen\RentGuard\frontend\.env`.
2. Insert your deployed contract address:
   ```env
   VITE_CONTRACT_ADDRESS="0xYOUR_DEPLOYED_CONTRACT_ADDRESS_HERE"
   ```
3. Save the file.

### Step 3: Run the Frontend App
1. Open your terminal in the frontend directory:
   ```powershell
   cd D:\Gen\RentGuard\frontend
   ```
2. Start the local development server:
   ```powershell
   npm run dev
   ```
3. Open the printed local URL (typically [http://localhost:5173](http://localhost:5173)) in your web browser.

---

## ⚖️ How RentGuard Arbitration Logic Works

1. **Intake / Locking:** The tenant locks native GEN tokens by calling `create_escrow(landlord_address)`.
2. **Voluntary Resolution:** 
   - If the lease ends smoothly, the landlord can call `release_to_tenant()` to return 100% of the deposit.
   - If the tenant agrees to the landlord's claims, the tenant can call `release_to_landlord()` to send 100% of the funds to the landlord.
3. **Dispute / Arbitration:** If there is a disagreement, the tenant calls `open_dispute(escrow_id, evidence_url)`.
   - **Lead Node:** Scrapes the submitted `evidence_url` text and prompts the AI, instructing it that normal wear-and-tear (e.g., scuffed floors, minor nail holes) is protected by law. The AI outputs a JSON verdict.
   - **Validator Nodes:** Run the same logic.
   - **Proportional Spectrum Consensus:** A custom `validator_fn` compares the outputs. It requires that both nodes agree on whether the tenant is liable (`is_tenant_liable`). If liable, their calculated `deduction_percentage` must align within a **10% spectrum threshold** (i.e. `abs(leader_pct - validator_pct) <= 10`). This allows flexible semantic agreement rather than fragile strict equality.
   - **Auto-Disbursement:** Once consensus is reached, the funds are automatically split and transferred to each party's wallet on-chain.
