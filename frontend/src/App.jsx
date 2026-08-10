import React, { useState, useEffect } from 'react';
import { 
  useRentGuard, 
  formatGen 
} from './useRentGuard';
import { 
  Scale, 
  FolderOpen, 
  User, 
  FileText, 
  AlertTriangle, 
  Lock, 
  Unlock, 
  ArrowRight, 
  CheckCircle, 
  ExternalLink,
  DollarSign,
  Compass,
  Briefcase,
  LayoutDashboard,
  TrendingUp,
  ShieldCheck,
  Zap,
  Activity,
  Award
} from 'lucide-react';

export default function App() {
  const {
    address,
    glAccount,
    escrows,
    contractBalance,
    loading,
    error,
    txHash,
    txStatus,
    connectWallet,
    fetchEscrowsState,
    createEscrow,
    submitCounterEvidence,
    reclaimTimedOutDeposit,
    releaseToTenant,
    releaseToLandlord,
    openDispute,
    contractAddress
  } = useRentGuard();

  const [activeTab, setActiveTab] = useState('DASHBOARD'); // DASHBOARD, CREATE_CASE, or VIEW_DOSSIERS
  const [selectedEscrowId, setSelectedEscrowId] = useState(null);
  
  // Form States
  const [landlordInput, setLandlordInput] = useState('');
  const [depositInput, setDepositInput] = useState('10.0');
  const [leaseTermsUrlInput, setLeaseTermsUrlInput] = useState('');
  const [evidenceUrlInput, setEvidenceUrlInput] = useState('');
  const [counterEvidenceUrlInput, setCounterEvidenceUrlInput] = useState('');

  // Selected Escrow details
  const selectedEscrow = escrows.find(e => Number(e.id) === Number(selectedEscrowId));

  // Auto select first escrow if we switch to View Dossiers and none selected
  useEffect(() => {
    if (activeTab === 'VIEW_DOSSIERS' && escrows.length > 0 && selectedEscrowId === null) {
      setSelectedEscrowId(escrows[0].id);
    }
  }, [activeTab, escrows, selectedEscrowId]);

  // Handle Create Case submit
  const handleCreateCase = async (e) => {
    e.preventDefault();
    if (!landlordInput || !depositInput) return;
    try {
      await createEscrow(landlordInput, depositInput, leaseTermsUrlInput);
      setLandlordInput('');
      setDepositInput('10.0');
      setLeaseTermsUrlInput('');
      setActiveTab('VIEW_DOSSIERS');
      setSelectedEscrowId(0);
    } catch (err) {
      console.error(err);
    }
  };

  // Handle dispute submit
  const handleOpenDispute = async (e) => {
    e.preventDefault();
    if (!evidenceUrlInput || selectedEscrowId === null) return;
    try {
      await openDispute(selectedEscrowId, evidenceUrlInput, counterEvidenceUrlInput);
      setEvidenceUrlInput('');
      setCounterEvidenceUrlInput('');
    } catch (err) {
      console.error(err);
    }
  };

  const handleReclaimTimedOut = async (escrowId) => {
    try {
      await reclaimTimedOutDeposit(escrowId);
    } catch (err) {
      console.error(err);
    }
  };

  // Calculate Dashboard Analytics Metrics
  const totalEscrows = escrows.length;
  const activeEscrows = escrows.filter(e => e.status === 'ACTIVE').length;
  const disputedEscrows = escrows.filter(e => e.status === 'DISPUTED').length;
  const refundedEscrows = escrows.filter(e => e.status === 'RESOLVED_REFUNDED').length;
  const splitEscrows = escrows.filter(e => e.status === 'RESOLVED_SPLIT').length;
  const failedEscrows = escrows.filter(e => e.status === 'FAILED').length;

  const totalValueLocked = escrows.reduce((sum, e) => sum + Number(e.amount), 0);
  const tenantRefundRate = totalEscrows > 0 ? Math.round(((refundedEscrows + splitEscrows) / totalEscrows) * 100) : 100;

  return (
    <div className="dossier-container">
      {/* Gavel striking animation overlay when AI runs or transaction is pending */}
      {loading && (
        <div className="gavel-overlay">
          <div className="gavel-icon-wrap">⚖️</div>
          <h2 style={{ fontFamily: 'var(--font-typewriter)', color: 'var(--brand-yellow)', marginTop: '24px', letterSpacing: '2px', textAlign: 'center', padding: '0 20px' }}>
            [ ARBITRATION IN PROGRESS ]
          </h2>
          <p style={{ fontFamily: 'var(--font-monospace)', color: '#94a3b8', marginTop: '12px', fontSize: '14px', maxWidth: '500px', textAlign: 'center', padding: '0 20px' }}>
            {txStatus || 'Writing data to block...' }
          </p>
          {txHash && (
            <div style={{ marginTop: '16px', fontFamily: 'var(--font-monospace)', fontSize: '12px', color: 'var(--text-muted)' }}>
              TX: {txHash.slice(0, 20)}...{txHash.slice(-20)}
            </div>
          )}
        </div>
      )}

      {/* HEADER SECTION: Crime scene divider style */}
      <header style={{ marginBottom: '30px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', borderBottom: '3px solid var(--brand-yellow)', paddingBottom: '10px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '32px' }}>⚖️</span>
              <h1 style={{ fontFamily: 'var(--font-typewriter)', fontSize: '28px', color: 'var(--brand-yellow)', letterSpacing: '-1px' }}>
                RENTGUARD ESCROW
              </h1>
            </div>
            <p style={{ fontFamily: 'var(--font-monospace)', color: 'var(--text-muted)', fontSize: '11px', marginTop: '4px' }}>
              DECENTRALIZED REAL ESTATE SECURITY DEPOSIT ARBITRATOR
            </p>
          </div>

          <div style={{ textAlign: 'right' }}>
            {address ? (
              <div style={{ fontFamily: 'var(--font-monospace)', background: 'rgba(255, 215, 0, 0.08)', border: '1px solid var(--brand-yellow-dim)', padding: '6px 12px', borderRadius: '4px' }}>
                <span style={{ color: 'var(--brand-yellow)' }}>SIGN-IN ADDR:</span> {address.slice(0, 6)}...{address.slice(-6)}
              </div>
            ) : (
              <button onClick={connectWallet} className="dossier-btn" style={{ background: 'var(--brand-yellow)', color: 'var(--bg-dark)', fontWeight: 'bold' }}>
                AUTHENTICATE IDENTITY
              </button>
            )}
          </div>
        </div>

        {/* Warning strip */}
        <div style={{ background: 'repeating-linear-gradient(45deg, #ffd700, #ffd700 10px, #0f172a 10px, #0f172a 20px)', height: '12px', borderBottom: '2px solid #ffd700' }} />
      </header>

      {/* MAIN CONTAINER */}
      {!address ? (
        <div style={{ textAlign: 'center', padding: '80px 20px', background: 'var(--bg-card)', border: '2px dashed var(--brand-yellow)', borderRadius: '12px' }}>
          <AlertTriangle size={48} color="var(--brand-yellow)" style={{ margin: '0 auto 16px auto' }} />
          <h2 style={{ fontFamily: 'var(--font-typewriter)', color: 'var(--brand-yellow)', marginBottom: '12px' }}>
            CLASSIFIED: ACCESS RESTRICTED
          </h2>
          <p style={{ color: 'var(--text-muted)', maxWidth: '500px', margin: '0 auto 24px auto', fontSize: '14px', lineHeight: '20px' }}>
            Please authenticate using MetaMask or your GenLayer Studio browser extension to inspect real estate security deposit dossiers.
          </p>
          <button onClick={connectWallet} className="dossier-btn" style={{ padding: '12px 30px', fontSize: '15px' }}>
            CONNECT SECURITY PROTOCOL
          </button>
        </div>
      ) : (
        <div className="dossier-folder">
          {/* Tabs */}
          <div className="dossier-tabs">
            <button 
              onClick={() => {
                setActiveTab('DASHBOARD');
                fetchEscrowsState();
              }}
              className={`dossier-tab ${activeTab === 'DASHBOARD' ? 'active' : ''}`}
            >
              📊 ESCROW DASHBOARD
            </button>
            <button 
              onClick={() => setActiveTab('CREATE_CASE')}
              className={`dossier-tab ${activeTab === 'CREATE_CASE' ? 'active' : ''}`}
            >
              [+] NEW PROPERTY INTAKE
            </button>
            <button 
              onClick={() => {
                setActiveTab('VIEW_DOSSIERS');
                fetchEscrowsState();
              }}
              className={`dossier-tab ${activeTab === 'VIEW_DOSSIERS' ? 'active' : ''}`}
            >
              📂 ACTIVE CASE FILES ({escrows.length})
            </button>
          </div>

          {/* Dossier Metadata bar */}
          <div className="dossier-meta">
            <div className="dossier-meta-item">
              <Scale size={14} />
              <span>CONTRACT VAULT BALANCE: {formatGen(contractBalance)} GEN</span>
            </div>
            <div className="dossier-meta-item">
              <Compass size={14} />
              <span>CONTRACT ADDRESS: {contractAddress || 'Not set'}</span>
            </div>
          </div>

          <div style={{ padding: '24px' }}>
            {error && (
              <div style={{ background: 'var(--court-red-dim)', borderLeft: '4px solid var(--court-red)', padding: '12px 16px', borderRadius: '4px', marginBottom: '20px', fontFamily: 'var(--font-monospace)', fontSize: '13px', color: '#fca5a5' }}>
                <span style={{ fontWeight: 'bold' }}>ERROR CODE:</span> {error}
              </div>
            )}

            {/* TAB CONTENT: DASHBOARD */}
            {activeTab === 'DASHBOARD' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
                
                {/* TOP KPI CARDS GRID */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
                  <div style={{ background: 'var(--bg-card)', border: '1px solid rgba(255, 215, 0, 0.2)', borderRadius: '8px', padding: '20px', position: 'relative', overflow: 'hidden' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                      <span style={{ fontFamily: 'var(--font-typewriter)', fontSize: '11px', color: 'var(--text-muted)' }}>TOTAL VALUE LOCKED</span>
                      <DollarSign size={18} color="var(--brand-yellow)" />
                    </div>
                    <div style={{ fontFamily: 'var(--font-typewriter)', fontSize: '24px', fontWeight: 'bold', color: 'var(--brand-yellow)' }}>
                      {formatGen(totalValueLocked)} GEN
                    </div>
                    <div style={{ fontFamily: 'var(--font-monospace)', fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      Secured in RentGuard Vault
                    </div>
                  </div>

                  <div style={{ background: 'var(--bg-card)', border: '1px solid rgba(255, 215, 0, 0.2)', borderRadius: '8px', padding: '20px', position: 'relative', overflow: 'hidden' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                      <span style={{ fontFamily: 'var(--font-typewriter)', fontSize: '11px', color: 'var(--text-muted)' }}>TOTAL CASE FILES</span>
                      <FolderOpen size={18} color="var(--brand-yellow)" />
                    </div>
                    <div style={{ fontFamily: 'var(--font-typewriter)', fontSize: '24px', fontWeight: 'bold', color: '#fff' }}>
                      {totalEscrows} DOSSIERS
                    </div>
                    <div style={{ fontFamily: 'var(--font-monospace)', fontSize: '11px', color: 'var(--verified-green)', marginTop: '4px' }}>
                      {activeEscrows} Active Leases
                    </div>
                  </div>

                  <div style={{ background: 'var(--bg-card)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px', padding: '20px', position: 'relative', overflow: 'hidden' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                      <span style={{ fontFamily: 'var(--font-typewriter)', fontSize: '11px', color: 'var(--court-red)' }}>IN AI ARBITRATION</span>
                      <Scale size={18} color="var(--court-red)" />
                    </div>
                    <div style={{ fontFamily: 'var(--font-typewriter)', fontSize: '24px', fontWeight: 'bold', color: 'var(--court-red)' }}>
                      {disputedEscrows} DISPUTED
                    </div>
                    <div style={{ fontFamily: 'var(--font-monospace)', fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      Pending LLM Decree
                    </div>
                  </div>

                  <div style={{ background: 'var(--bg-card)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '8px', padding: '20px', position: 'relative', overflow: 'hidden' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                      <span style={{ fontFamily: 'var(--font-typewriter)', fontSize: '11px', color: 'var(--verified-green)' }}>SETTLED & DISBURSED</span>
                      <ShieldCheck size={18} color="var(--verified-green)" />
                    </div>
                    <div style={{ fontFamily: 'var(--font-typewriter)', fontSize: '24px', fontWeight: 'bold', color: 'var(--verified-green)' }}>
                      {refundedEscrows + splitEscrows} RESOLVED
                    </div>
                    <div style={{ fontFamily: 'var(--font-monospace)', fontSize: '11px', color: 'var(--verified-green)', marginTop: '4px' }}>
                      {tenantRefundRate}% Tenant Protection Rate
                    </div>
                  </div>
                </div>

                {/* MIDDLE PANEL: CASE STATUS BREAKDOWN & SYSTEM STATUS */}
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px' }}>
                  
                  {/* STATUS BREAKDOWN & PROGRESS BARS */}
                  <div style={{ background: 'var(--bg-card)', border: '1px solid rgba(255, 215, 0, 0.15)', borderRadius: '8px', padding: '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', borderBottom: '1px solid rgba(255,215,0,0.1)', paddingBottom: '12px' }}>
                      <h3 style={{ fontFamily: 'var(--font-typewriter)', fontSize: '15px', color: 'var(--brand-yellow)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Activity size={16} /> CASE DOSSIER STATUS DISTRIBUTION
                      </h3>
                      <span style={{ fontFamily: 'var(--font-monospace)', fontSize: '11px', color: 'var(--text-muted)' }}>ON-CHAIN METRICS</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontFamily: 'var(--font-monospace)', marginBottom: '6px' }}>
                          <span style={{ color: 'var(--brand-yellow)' }}>● ACTIVE ESCROW LEASES</span>
                          <span>{activeEscrows} / {totalEscrows} ({totalEscrows > 0 ? Math.round((activeEscrows / totalEscrows) * 100) : 0}%)</span>
                        </div>
                        <div style={{ background: '#0f172a', height: '10px', borderRadius: '5px', overflow: 'hidden' }}>
                          <div style={{ background: 'var(--brand-yellow)', height: '100%', width: `${totalEscrows > 0 ? (activeEscrows / totalEscrows) * 100 : 0}%`, transition: 'width 0.4s ease' }} />
                        </div>
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontFamily: 'var(--font-monospace)', marginBottom: '6px' }}>
                          <span style={{ color: 'var(--court-red)' }}>● IN DISPUTE & AI ARBITRATION</span>
                          <span>{disputedEscrows} / {totalEscrows} ({totalEscrows > 0 ? Math.round((disputedEscrows / totalEscrows) * 100) : 0}%)</span>
                        </div>
                        <div style={{ background: '#0f172a', height: '10px', borderRadius: '5px', overflow: 'hidden' }}>
                          <div style={{ background: 'var(--court-red)', height: '100%', width: `${totalEscrows > 0 ? (disputedEscrows / totalEscrows) * 100 : 0}%`, transition: 'width 0.4s ease' }} />
                        </div>
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontFamily: 'var(--font-monospace)', marginBottom: '6px' }}>
                          <span style={{ color: 'var(--verified-green)' }}>● 100% REFUNDED TO TENANT</span>
                          <span>{refundedEscrows} / {totalEscrows} ({totalEscrows > 0 ? Math.round((refundedEscrows / totalEscrows) * 100) : 0}%)</span>
                        </div>
                        <div style={{ background: '#0f172a', height: '10px', borderRadius: '5px', overflow: 'hidden' }}>
                          <div style={{ background: 'var(--verified-green)', height: '100%', width: `${totalEscrows > 0 ? (refundedEscrows / totalEscrows) * 100 : 0}%`, transition: 'width 0.4s ease' }} />
                        </div>
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontFamily: 'var(--font-monospace)', marginBottom: '6px' }}>
                          <span style={{ color: '#3b82f6' }}>● DEDUCTION APPROVED (SPLIT)</span>
                          <span>{splitEscrows} / {totalEscrows} ({totalEscrows > 0 ? Math.round((splitEscrows / totalEscrows) * 100) : 0}%)</span>
                        </div>
                        <div style={{ background: '#0f172a', height: '10px', borderRadius: '5px', overflow: 'hidden' }}>
                          <div style={{ background: '#3b82f6', height: '100%', width: `${totalEscrows > 0 ? (splitEscrows / totalEscrows) * 100 : 0}%`, transition: 'width 0.4s ease' }} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* GENLAYER AI ARBITRATION KERNEL MONITOR */}
                  <div style={{ background: 'var(--bg-card)', border: '1px solid rgba(255, 215, 0, 0.15)', borderRadius: '8px', padding: '24px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                        <Zap size={16} color="var(--brand-yellow)" />
                        <h4 style={{ fontFamily: 'var(--font-typewriter)', fontSize: '13px', color: 'var(--brand-yellow)', margin: 0 }}>
                          GENLAYER AI KERNEL
                        </h4>
                      </div>
                      <div style={{ fontSize: '11px', fontFamily: 'var(--font-monospace)', color: '#94a3b8', lineHeight: '18px', marginBottom: '16px' }}>
                        Arbitrates security deposits under Real Estate Common Law, distinguishing normal wear-and-tear from actual damage.
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '11px', fontFamily: 'var(--font-monospace)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dashed #334155', paddingBottom: '4px' }}>
                          <span style={{ color: 'var(--text-muted)' }}>NETWORK:</span>
                          <span style={{ color: 'var(--verified-green)' }}>StudioNet v0.2.16</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dashed #334155', paddingBottom: '4px' }}>
                          <span style={{ color: 'var(--text-muted)' }}>CONSENSUS:</span>
                          <span style={{ color: 'var(--brand-yellow)' }}>Non-Det Web Scrape</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dashed #334155', paddingBottom: '4px' }}>
                          <span style={{ color: 'var(--text-muted)' }}>TOLERANCE:</span>
                          <span>+/- 10% Spectrum</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-muted)' }}>WEAR & TEAR:</span>
                          <span style={{ color: 'var(--verified-green)' }}>100% Protected</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ marginTop: '20px' }}>
                      <button 
                        onClick={() => setActiveTab('CREATE_CASE')}
                        className="dossier-btn"
                        style={{ width: '100%', background: 'var(--brand-yellow)', color: 'var(--bg-dark)', fontWeight: 'bold', fontSize: '12px' }}
                      >
                        [+] NEW INTAKE CASE →
                      </button>
                    </div>
                  </div>
                </div>

                {/* RECENT CASE FILES LEDGER TABLE */}
                <div style={{ background: 'var(--bg-card)', border: '1px solid rgba(255, 215, 0, 0.15)', borderRadius: '8px', padding: '24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid rgba(255,215,0,0.1)', paddingBottom: '12px' }}>
                    <h3 style={{ fontFamily: 'var(--font-typewriter)', fontSize: '15px', color: 'var(--brand-yellow)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <FileText size={16} /> RECENT SECURITY DEPOSIT LEDGER
                    </h3>
                    <button 
                      onClick={() => setActiveTab('VIEW_DOSSIERS')}
                      style={{ background: 'transparent', border: 'none', color: 'var(--brand-yellow)', fontFamily: 'var(--font-monospace)', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      VIEW ALL DOSSIERS ({escrows.length}) →
                    </button>
                  </div>

                  {escrows.length > 0 ? (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--font-monospace)', fontSize: '12px' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid #334155', color: 'var(--brand-yellow)', textAlign: 'left' }}>
                            <th style={{ padding: '10px' }}>CASE ID</th>
                            <th style={{ padding: '10px' }}>TENANT</th>
                            <th style={{ padding: '10px' }}>LANDLORD</th>
                            <th style={{ padding: '10px' }}>DEPOSIT (GEN)</th>
                            <th style={{ padding: '10px' }}>CLAIM ROLE</th>
                            <th style={{ padding: '10px' }}>STATUS</th>
                            <th style={{ padding: '10px', textAlign: 'right' }}>ACTION</th>
                          </tr>
                        </thead>
                        <tbody>
                          {escrows.slice(0, 5).map((escrow) => {
                            const isDisputed = escrow.status === 'DISPUTED';
                            const isResolved = escrow.status.startsWith('RESOLVED');
                            const isFailed = escrow.status === 'FAILED';

                            let badgeColor = 'var(--brand-yellow)';
                            if (isDisputed) badgeColor = 'var(--court-red)';
                            if (isResolved) badgeColor = 'var(--verified-green)';
                            if (isFailed) badgeColor = '#94a3b8';

                            return (
                              <tr key={escrow.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                <td style={{ padding: '12px 10px', fontWeight: 'bold', color: 'var(--brand-yellow)', fontFamily: 'var(--font-typewriter)' }}>
                                  #00{escrow.id}
                                </td>
                                <td style={{ padding: '12px 10px', color: '#cbd5e1' }}>
                                  {escrow.tenant.slice(0, 10)}...
                                </td>
                                <td style={{ padding: '12px 10px', color: '#cbd5e1' }}>
                                  {escrow.landlord.slice(0, 10)}...
                                </td>
                                <td style={{ padding: '12px 10px', fontWeight: 'bold', color: 'var(--brand-yellow)' }}>
                                  {formatGen(escrow.amount)} GEN
                                </td>
                                <td style={{ padding: '12px 10px', color: escrow.claim_role === 'TENANT' ? 'var(--verified-green)' : escrow.claim_role === 'LANDLORD' ? 'var(--court-red)' : 'var(--text-muted)' }}>
                                  {escrow.claim_role || 'NONE'}
                                </td>
                                <td style={{ padding: '12px 10px' }}>
                                  <span style={{ border: `1px solid ${badgeColor}`, color: badgeColor, padding: '2px 8px', borderRadius: '4px', fontSize: '10px' }}>
                                    {escrow.status.replace('RESOLVED_', '')}
                                  </span>
                                </td>
                                <td style={{ padding: '12px 10px', textAlign: 'right' }}>
                                  <button
                                    onClick={() => {
                                      setSelectedEscrowId(escrow.id);
                                      setActiveTab('VIEW_DOSSIERS');
                                    }}
                                    style={{ background: 'rgba(255, 215, 0, 0.1)', border: '1px solid var(--brand-yellow-dim)', color: 'var(--brand-yellow)', padding: '4px 10px', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}
                                  >
                                    INSPECT →
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)', fontFamily: 'var(--font-typewriter)' }}>
                      NO CASE DOSSIERS ON-CHAIN YET. CREATE THE FIRST PROPERTY INTAKE ABOVE.
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* TAB CONTENT: CREATE_CASE */}
            {activeTab === 'CREATE_CASE' && (
              <div style={{ maxWidth: '700px', margin: '0 auto' }}>
                <div style={{ display: 'flex', alignItems: 'center', marginBottom: '20px' }}>
                  <div className="evidence-marker">CASE FILE INTAKE</div>
                  <p style={{ color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'var(--font-monospace)' }}>
                    Establishes a new security deposit vault. Tenant deposits funds to be held under RentGuard supervision.
                  </p>
                </div>

                <form onSubmit={handleCreateCase} style={{ background: 'var(--bg-card)', padding: '30px', border: '1px solid rgba(255, 215, 0, 0.1)', borderRadius: '8px' }}>
                  <div className="contract-form-group">
                    <label className="contract-label">
                      <span className="evidence-marker">1</span> LANDLORD WALLET ADDRESS
                    </label>
                    <input 
                      type="text" 
                      placeholder="e.g. 0x70997970C51812dc3A010C7d01b50e0d17dc79C8" 
                      value={landlordInput}
                      onChange={(e) => setLandlordInput(e.target.value)}
                      className="contract-input"
                      style={{ color: '#fff', borderBottomColor: 'rgba(255,255,255,0.2)' }}
                      required
                    />
                  </div>

                  <div className="contract-form-group">
                    <label className="contract-label">
                      <span className="evidence-marker">2</span> SECURITY DEPOSIT AMOUNT (GEN)
                    </label>
                    <input 
                      type="number" 
                      step="0.001" 
                      min="0.001"
                      placeholder="10.0" 
                      value={depositInput}
                      onChange={(e) => setDepositInput(e.target.value)}
                      className="contract-input"
                      style={{ color: '#fff', borderBottomColor: 'rgba(255,255,255,0.2)' }}
                      required
                    />
                  </div>

                  <div className="contract-form-group">
                    <label className="contract-label">
                      <span className="evidence-marker">3</span> AGREED LEASE TERMS & DEPOSIT POLICY URL
                    </label>
                    <input 
                      type="text" 
                      placeholder="https://raw.githubusercontent.com/Tannpd/rentguard/main/public/lease_terms_sample.txt" 
                      value={leaseTermsUrlInput}
                      onChange={(e) => setLeaseTermsUrlInput(e.target.value)}
                      className="contract-input"
                      style={{ color: '#fff', borderBottomColor: 'rgba(255,255,255,0.2)' }}
                    />
                    <div style={{ marginTop: '8px' }}>
                      <button
                        type="button"
                        style={{ background: 'rgba(255,215,0,0.15)', border: '1px solid var(--brand-yellow-dim)', color: 'var(--brand-yellow)', fontSize: '11px', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer' }}
                        onClick={() => setLeaseTermsUrlInput('https://raw.githubusercontent.com/Tannpd/rentguard/main/public/lease_terms_sample.txt')}
                      >
                        + Fill Sample Agreed Lease Terms URL
                      </button>
                    </div>
                  </div>

                  <div style={{ marginTop: '30px', textAlign: 'right' }}>
                    <button type="submit" className="dossier-btn" style={{ background: 'var(--brand-yellow)', color: 'var(--bg-dark)', fontWeight: 'bold' }}>
                      LOCK DEPOSIT & ACTIVATE LEASE →
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* TAB CONTENT: VIEW_DOSSIERS */}
            {activeTab === 'VIEW_DOSSIERS' && (
              <div style={{ display: 'grid', gridTemplateColumns: escrows.length > 0 ? '300px 1fr' : '1fr', gap: '24px' }}>
                
                {/* CASE FILE CABINET SIDEBAR */}
                {escrows.length > 0 ? (
                  <div className="case-index-sidebar">
                    <h3 style={{ fontFamily: 'var(--font-typewriter)', fontSize: '14px', borderBottom: '1px dashed var(--brand-yellow-dim)', paddingBottom: '8px', marginBottom: '16px', color: 'var(--brand-yellow)' }}>
                      INDEX DRAWER
                    </h3>
                    <div style={{ maxHeight: '600px', overflowY: 'auto' }}>
                      {escrows.map((escrow) => {
                        const isDisputed = escrow.status === 'DISPUTED';
                        const isResolved = escrow.status.startsWith('RESOLVED');
                        const isFailed = escrow.status === 'FAILED';
                        
                        let badgeClass = 'status-active';
                        if (isDisputed) badgeClass = 'status-disputed';
                        if (isResolved) badgeClass = 'status-resolved';
                        if (isFailed) badgeClass = 'status-failed';

                        return (
                          <div 
                            key={escrow.id}
                            className={`case-card ${Number(selectedEscrowId) === Number(escrow.id) ? 'selected' : ''}`}
                            onClick={() => setSelectedEscrowId(escrow.id)}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                              <span style={{ fontFamily: 'var(--font-typewriter)', fontSize: '13px', fontWeight: 'bold' }}>
                                RG-CASE #{escrow.id}
                              </span>
                              <span className={`status-badge ${badgeClass}`}>
                                {escrow.status.replace('RESOLVED_', '')}
                              </span>
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-monospace)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              LND: {escrow.landlord.slice(0, 10)}...
                            </div>
                            <div style={{ fontSize: '12px', fontWeight: 'bold', marginTop: '6px', color: 'var(--brand-yellow)', fontFamily: 'var(--font-monospace)' }}>
                              DEPOSIT: {formatGen(escrow.amount)} GEN
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '60px 0', border: '1px dashed var(--brand-yellow-dim)', borderRadius: '8px' }}>
                    <FolderOpen size={48} color="var(--text-muted)" style={{ margin: '0 auto 16px auto' }} />
                    <p style={{ fontFamily: 'var(--font-typewriter)', color: 'var(--text-muted)' }}>
                      NO CASE FILES ON BLOCK
                    </p>
                  </div>
                )}

                {/* ACTIVE LEDGER SHEET VIEW */}
                {selectedEscrow && (
                  <div className="ledger-sheet">
                    {/* Verdict stamp visual indicators */}
                    {selectedEscrow.status === 'RESOLVED_REFUNDED' && (
                      <div className="verdict-stamp stamp-active stamp-refunded">
                        [ 100% REFUNDED ]
                      </div>
                    )}
                    {selectedEscrow.status === 'RESOLVED_SPLIT' && (
                      <div className="verdict-stamp stamp-active">
                        [ DEDUCTION APPROVED ]
                      </div>
                    )}
                    {selectedEscrow.status === 'DISPUTED' && (
                      <div className="verdict-stamp stamp-active" style={{ borderColor: 'var(--brand-yellow)', color: 'var(--brand-yellow)' }}>
                        [ IN ARBITRATION ]
                      </div>
                    )}
                    {selectedEscrow.status === 'FAILED' && (
                      <div className="verdict-stamp stamp-active" style={{ borderColor: 'var(--text-muted)', color: 'var(--text-muted)' }}>
                        [ ARBITRATION FAILED ]
                      </div>
                    )}

                    <div className="ledger-content">
                      <div className="typewriter-title">
                        DEPOSIT DOSSIER: #00{selectedEscrow.id}
                      </div>

                      {/* Summary Data grid */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: '28px', borderBottom: '1px solid #d1d5db', paddingBottom: '20px' }}>
                        <div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>TENANT / INITIATOR:</div>
                          <div style={{ fontSize: '13px', fontWeight: 'bold' }}>{selectedEscrow.tenant.slice(0, 16)}...</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>LANDLORD / RESPONDENT:</div>
                          <div style={{ fontSize: '13px', fontWeight: 'bold' }}>{selectedEscrow.landlord.slice(0, 16)}...</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>VAULT HELD AMOUNT:</div>
                          <div style={{ fontSize: '20px', fontWeight: '900', color: 'var(--bg-dark)', fontFamily: 'var(--font-sans)' }}>
                            {formatGen(selectedEscrow.amount)} GEN
                          </div>
                        </div>
                      </div>

                      {/* Display Split Bar if disputed/resolved */}
                      {(selectedEscrow.status.startsWith('RESOLVED') || selectedEscrow.status === 'DISPUTED' || selectedEscrow.deduction_percentage > 0) && (
                        <div style={{ marginBottom: '28px' }}>
                          <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#4b5563', display: 'block', marginBottom: '8px' }}>
                            ESCROW DEPOSIT split distribution
                          </span>
                          <div className="split-bar-container">
                            {selectedEscrow.deduction_percentage > 0 && (
                              <div 
                                className="split-bar-landlord" 
                                style={{ width: `${selectedEscrow.deduction_percentage}%` }}
                              >
                                {selectedEscrow.deduction_percentage}% TO LANDLORD
                              </div>
                            )}
                            <div className="split-bar-tenant">
                              {100 - selectedEscrow.deduction_percentage}% TO TENANT (REFUND)
                            </div>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                            <span>Tenant Portion: {formatGen(Number(selectedEscrow.amount) * (100 - Number(selectedEscrow.deduction_percentage)) / 100)} GEN</span>
                            <span>Landlord Portion: {formatGen(Number(selectedEscrow.amount) * Number(selectedEscrow.deduction_percentage) / 100)} GEN</span>
                          </div>
                        </div>
                      )}

                      {/* Arbitration Decree Box */}
                      {selectedEscrow.arbitration_reasoning && (
                        <div className="decree-box" style={{ marginBottom: '28px' }}>
                          <div className="decree-title">⚖️ Arbitrator's Decree</div>
                          <div style={{ fontSize: '13px', lineHeight: '20px', fontStyle: 'italic' }}>
                            "{selectedEscrow.arbitration_reasoning}"
                          </div>
                          {selectedEscrow.lease_terms_url && (
                            <div style={{ marginTop: '10px', fontSize: '11px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>AGREED LEASE TERMS URL: </span>
                              <a href={selectedEscrow.lease_terms_url} target="_blank" rel="noreferrer" style={{ color: 'var(--brand-yellow)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                {selectedEscrow.lease_terms_url} <ExternalLink size={10} />
                              </a>
                            </div>
                          )}
                          {selectedEscrow.evidence_url && (
                            <div style={{ marginTop: '6px', fontSize: '11px' }}>
                              <span style={{ color: 'var(--text-muted)' }}>PRIMARY CLAIM EVIDENCE URL: </span>
                              <a href={selectedEscrow.evidence_url} target="_blank" rel="noreferrer" style={{ color: 'var(--brand-yellow)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                {selectedEscrow.evidence_url} <ExternalLink size={10} />
                              </a>
                            </div>
                          )}
                          {selectedEscrow.counter_evidence_url && (
                            <div style={{ marginTop: '6px', fontSize: '11px' }}>
                              <span style={{ color: 'var(--court-red)' }}>COUNTER-EVIDENCE URL: </span>
                              <a href={selectedEscrow.counter_evidence_url} target="_blank" rel="noreferrer" style={{ color: 'var(--court-red)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                {selectedEscrow.counter_evidence_url} <ExternalLink size={10} />
                              </a>
                            </div>
                          )}
                        </div>
                      )}

                      {/* User Actions based on role and status */}
                      <div style={{ marginTop: '40px', borderTop: '2px dashed #d1d5db', paddingTop: '28px' }}>
                        {selectedEscrow.status === 'ACTIVE' || selectedEscrow.status === 'DISPUTED' || selectedEscrow.status === 'FAILED' ? (
                          <div>
                            {/* Role message */}
                            <div style={{ marginBottom: '20px', background: 'rgba(255,215,0,0.08)', border: '1px solid var(--brand-yellow-dim)', borderRadius: '6px', padding: '12px 16px' }}>
                              <span style={{ fontWeight: 'bold' }}>DETECTOR ROLE: </span>
                              {address.toLowerCase() === selectedEscrow.tenant.toLowerCase() ? (
                                <span style={{ color: 'var(--verified-green)' }}>You are the TENANT of this lease.</span>
                              ) : address.toLowerCase() === selectedEscrow.landlord.toLowerCase() ? (
                                <span style={{ color: 'var(--court-red)' }}>You are the LANDLORD of this lease.</span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>Authenticated role recognized.</span>
                              )}
                            </div>

                             {/* Actions for Tenant and Landlord */}
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                                
                                {/* DISPUTE & ARBITRATION EVIDENCE / COUNTER-EVIDENCE SUBMISSION BOX */}
                                <div style={{ background: 'rgba(239, 68, 68, 0.05)', border: '1px dashed var(--court-red)', borderRadius: '8px', padding: '20px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                                    <AlertTriangle size={18} color="var(--court-red)" />
                                    <h4 style={{ fontFamily: 'var(--font-typewriter)', color: 'var(--court-red)', fontSize: '14px', margin: 0 }}>
                                      SUBMIT EVIDENCE / COUNTER-EVIDENCE & TRIGGER ARBITRATION
                                    </h4>
                                  </div>
                                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '18px', marginBottom: '12px' }}>
                                    Submit primary claim evidence and optional counter-evidence challenge. GenLayer AI cross-examines all 3 sources (Lease Terms, Claim Evidence, Counter-Evidence) under real estate common law.
                                  </p>

                                  {/* QUICK TEST FILL BUTTONS */}
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                                    <button
                                      type="button"
                                      style={{
                                        background: 'rgba(34, 197, 94, 0.15)',
                                        border: '1px solid rgba(34, 197, 94, 0.4)',
                                        color: 'var(--verified-green)',
                                        fontSize: '11px',
                                        padding: '4px 8px',
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        fontFamily: 'var(--font-monospace)'
                                      }}
                                      onClick={() => setEvidenceUrlInput('https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_wear_and_tear.txt')}
                                    >
                                      + Fill Wear & Tear Evidence (Refund Tenant)
                                    </button>

                                    <button
                                      type="button"
                                      style={{
                                        background: 'rgba(239, 68, 68, 0.15)',
                                        border: '1px solid rgba(239, 68, 68, 0.4)',
                                        color: 'var(--court-red)',
                                        fontSize: '11px',
                                        padding: '4px 8px',
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        fontFamily: 'var(--font-monospace)'
                                      }}
                                      onClick={() => setCounterEvidenceUrlInput('https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_actual_damage.txt')}
                                    >
                                      + Fill Landlord Counter-Evidence (Actual Damage Split)
                                    </button>
                                  </div>

                                  <form onSubmit={handleOpenDispute} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    <div>
                                      <label style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>PRIMARY CLAIM EVIDENCE URL</label>
                                      <input 
                                        type="text" 
                                        placeholder="https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_wear_and_tear.txt" 
                                        value={evidenceUrlInput}
                                        onChange={(e) => setEvidenceUrlInput(e.target.value)}
                                        className="contract-input"
                                        style={{ width: '100%', color: 'var(--text-dark)' }}
                                        required
                                      />
                                    </div>

                                    <div>
                                      <label style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>COUNTER-EVIDENCE DISPUTE URL (OPTIONAL CHALLENGE)</label>
                                      <input 
                                        type="text" 
                                        placeholder="https://raw.githubusercontent.com/Tannpd/rentguard/main/public/mock_evidence_actual_damage.txt" 
                                        value={counterEvidenceUrlInput}
                                        onChange={(e) => setCounterEvidenceUrlInput(e.target.value)}
                                        className="contract-input"
                                        style={{ width: '100%', color: 'var(--text-dark)' }}
                                      />
                                    </div>

                                    <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                                      <button type="submit" className="dossier-btn dossier-btn-danger" style={{ flex: 1 }} disabled={loading}>
                                        {loading ? 'ARBITRATING...' : 'TRIGGER AI ARBITRATION'}
                                      </button>
                                      
                                      <button 
                                        type="button" 
                                        className="dossier-btn" 
                                        onClick={() => handleReclaimTimedOut(selectedEscrow.id)}
                                        disabled={loading}
                                        style={{ background: 'rgba(239, 68, 68, 0.2)', border: '1px solid var(--court-red)', color: 'var(--court-red)' }}
                                      >
                                        RECLAIM TIMED OUT DEPOSIT
                                      </button>
                                    </div>
                                  </form>
                                </div>

                                {/* VOLUNTARY ACTIONS */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
                                  {address.toLowerCase() === selectedEscrow.tenant.toLowerCase() && (
                                    <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '16px' }}>
                                      <h4 style={{ fontFamily: 'var(--font-typewriter)', fontSize: '12px', marginBottom: '6px' }}>
                                        RELEASE TO LANDLORD
                                      </h4>
                                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                                        Mutually disburse 100% deposit to landlord.
                                      </p>
                                      <button 
                                        onClick={() => releaseToLandlord(selectedEscrow.id)}
                                        className="dossier-btn"
                                        style={{ width: '100%' }}
                                        disabled={loading}
                                      >
                                        RELEASE 100% TO LANDLORD
                                      </button>
                                    </div>
                                  )}

                                  {address.toLowerCase() === selectedEscrow.landlord.toLowerCase() && (
                                    <div style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px dashed var(--verified-green)', borderRadius: '8px', padding: '16px' }}>
                                      <h4 style={{ fontFamily: 'var(--font-typewriter)', color: 'var(--verified-green)', fontSize: '12px', marginBottom: '6px' }}>
                                        REFUND TO TENANT
                                      </h4>
                                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                                        Voluntarily disburse 100% deposit back to tenant.
                                      </p>
                                      <button 
                                        onClick={() => releaseToTenant(selectedEscrow.id)}
                                        className="dossier-btn dossier-btn-success"
                                        style={{ width: '100%' }}
                                        disabled={loading}
                                      >
                                        REFUND 100% TO TENANT
                                      </button>
                                    </div>
                                  )}
                                </div>

                              </div>
                          </div>
                        ) : (
                          <div style={{ background: '#f3f4f6', borderRadius: '6px', padding: '16px', textAlign: 'center', fontSize: '13px', color: 'var(--text-muted)' }}>
                            Case file is closed. No further legal modifications are allowed.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FOOTER & LIVE CRT SYSTEM MONITOR LOG */}
      <footer style={{ marginTop: '40px', borderTop: '1px solid rgba(255, 215, 0, 0.1)', paddingTop: '20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '20px', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontFamily: 'var(--font-typewriter)', fontSize: '13px', color: 'var(--brand-yellow)', marginBottom: '8px' }}>
              CRIME SCENE RECORDER
            </h3>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: '16px' }}>
              RentGuard uses dual scraping and semantic threshold validation (+/- 10%) on GenLayer StudioNet nodes to prevent landlord and tenant collusion while protecting consumer rights.
            </p>
          </div>
          <div>
            <div className="forensic-log-panel">
              <div className="forensic-log-item">&gt; Initializing RentGuard system kernel v0.2.16... [OK]</div>
              <div className="forensic-log-item">&gt; Connection to GenLayer StudioNet: active.</div>
              {txStatus && <div className="forensic-log-item" style={{ color: 'var(--brand-yellow)' }}>&gt; [MONITOR STATUS] {txStatus}</div>}
              {txHash && <div className="forensic-log-item">&gt; [TX DISPATCHED] {txHash}</div>}
              <div className="forensic-log-item">&gt; System idling. Ready to process real estate evidence.</div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
