import { useState, useCallback, useEffect } from 'react';
import { createClient, createAccount } from 'genlayer-js';
import { studionet } from 'genlayer-js/chains';

const CONTRACT_ADDRESS = '0x83B043e626c2C46c6b0439993d6038CB96f9F298';

// Custom chain that proxies RPC through Vercel same-origin to bypass browser CORS policies
const getRpcEndpoint = () => {
  if (typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return `${window.location.origin}/api/rpc`;
  }
  return 'https://studio.genlayer.com/api';
};

const customStudionet = {
  ...studionet,
  rpcUrls: {
    ...studionet.rpcUrls,
    default: {
      http: [getRpcEndpoint()],
    },
  },
};

export function parseGen(amountStr) {
  if (!amountStr) return BigInt(0);
  try {
    const parts = amountStr.toString().split('.');
    let whole = parts[0] || '0';
    let fraction = parts[1] || '';
    fraction = fraction.padEnd(18, '0').slice(0, 18);
    return BigInt(whole + fraction);
  } catch (e) {
    console.error('Error parsing GEN:', e);
    return BigInt(0);
  }
}

export function formatGen(weiVal) {
  if (weiVal === undefined || weiVal === null) return '0.00';
  try {
    const str = weiVal.toString().padStart(19, '0');
    const whole = str.slice(0, -18) || '0';
    const fraction = str.slice(-18, -14); // 4 decimal places
    const formatted = `${whole}.${fraction}`;
    return parseFloat(formatted).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  } catch (e) {
    return '0.00';
  }
}

export function useRentGuard() {
  const [address, setAddress] = useState('');
  const [glAccount, setGlAccount] = useState(null);
  const [escrows, setEscrows] = useState([]);
  const [contractBalance, setContractBalance] = useState('0');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [txHash, setTxHash] = useState('');
  const [txStatus, setTxStatus] = useState('');

  // Get Read Client
  const getReadClient = useCallback(() => {
    return createClient({
      chain: customStudionet,
    });
  }, []);

  // Get Write Client
  const getWriteClient = useCallback((account) => {
    return createClient({
      chain: customStudionet,
      account: account,
    });
  }, []);

  // Connect Wallet
  const connectWallet = async () => {
    setLoading(true);
    setError('');
    try {
      if (window.ethereum) {
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        if (accounts && accounts.length > 0) {
          const userAddr = accounts[0];
          setAddress(userAddr);
          const account = createAccount(userAddr);
          setGlAccount(account);
          setTxStatus('Connected to Web3 Wallet');
          return;
        }
      }

      // Fallback studio account
      const account = createAccount('0x70997970C51812dc3A010C7d01b50e0d17dc79C8');
      setAddress('0x70997970C51812dc3A010C7d01b50e0d17dc79C8');
      setGlAccount(account);
      setTxStatus('Connected via Studio Default Account');
    } catch (err) {
      console.error('Wallet connect error:', err);
      setError('Failed to connect wallet');
    } finally {
      setLoading(false);
    }
  };

  // Fetch all escrows from smart contract
  const fetchEscrowsState = useCallback(async () => {
    if (!CONTRACT_ADDRESS) return;
    try {
      const client = getReadClient();
      
      // Get escrows count
      const countRes = await client.readContract({
        address: CONTRACT_ADDRESS,
        functionName: 'get_escrows_count',
        args: [],
      });
      const count = Number(countRes);

      const fetchedList = [];
      for (let i = count - 1; i >= 0; i--) {
        const jsonStr = await client.readContract({
          address: CONTRACT_ADDRESS,
          functionName: 'get_escrow',
          args: [i],
        });
        if (jsonStr && jsonStr !== '{}') {
          try {
            const parsed = JSON.parse(jsonStr);
            fetchedList.push(parsed);
          } catch (e) {
            console.error('Failed to parse escrow JSON:', e);
          }
        }
      }
      setEscrows(fetchedList);

      // Total contract balance
      const totalAmount = fetchedList.reduce((acc, curr) => acc + BigInt(curr.amount || 0), BigInt(0));
      setContractBalance(totalAmount.toString());

    } catch (err) {
      console.error('Fetch escrows error:', err);
      setError('Could not fetch escrows state from block.');
    }
  }, [getReadClient]);

  // Create Escrow (Lock GEN, landlord address, and agreed lease terms)
  const createEscrow = async (landlordAddress, depositAmt, leaseTermsUrl = '') => {
    if (!glAccount || !CONTRACT_ADDRESS) {
      throw new Error('Wallet not connected');
    }
    setLoading(true);
    setError('');
    setTxHash('');
    setTxStatus(`Locking ${depositAmt} GEN as security deposit for landlord ${landlordAddress}...`);

    try {
      const client = getWriteClient(glAccount);
      const valueWei = parseGen(depositAmt);
      
      const hash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: 'create_escrow',
        args: [landlordAddress.trim(), leaseTermsUrl.trim()],
        value: valueWei,
      });
      
      setTxHash(hash);
      setTxStatus('Submitting transaction. Depositing funds into RentGuard Vault...');

      const receipt = await client.waitForTransactionReceipt({ hash });
      
      const leaderReceipt = receipt.consensus_data?.leader_receipt?.[0];
      if (leaderReceipt && leaderReceipt.execution_result === 'ERROR') {
        const errorMsg = leaderReceipt.genvm_result?.stderr || 'Contract execution error';
        throw new Error(errorMsg);
      }

      setTxStatus('Success! Security deposit locked.');
      await fetchEscrowsState();
      return receipt;
    } catch (err) {
      console.error('Escrow creation failed:', err);
      setError(err.message || 'Transaction failed');
      setTxStatus('Failed');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Stage 1: File Dispute Claim (Opens Claim-Response Window)
  const fileDisputeClaim = async (escrowId, evidenceUrl) => {
    if (!glAccount || !CONTRACT_ADDRESS) {
      throw new Error('Wallet not connected');
    }
    setLoading(true);
    setError('');
    setTxHash('');
    setTxStatus(`Filing dispute claim for escrow #${escrowId}...`);

    try {
      const client = getWriteClient(glAccount);
      const hash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: 'file_dispute_claim',
        args: [Number(escrowId), evidenceUrl.trim()],
      });
      
      setTxHash(hash);
      setTxStatus('Filing dispute claim & opening Claim-Response Window...');

      const receipt = await client.waitForTransactionReceipt({ hash });
      
      const leaderReceipt = receipt.consensus_data?.leader_receipt?.[0];
      if (leaderReceipt && leaderReceipt.execution_result === 'ERROR') {
        const errorMsg = leaderReceipt.genvm_result?.stderr || 'Contract execution error';
        throw new Error(errorMsg);
      }

      setTxStatus('Success! Dispute claim filed. Response window open.');
      await fetchEscrowsState();
      return receipt;
    } catch (err) {
      console.error('Dispute claim filing failed:', err);
      setError(err.message || 'Transaction failed');
      setTxStatus('Failed');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Submit Counter-Evidence (Landlord or Tenant challenges claim during response window)
  const submitCounterEvidence = async (escrowId, counterEvidenceUrl) => {
    if (!glAccount || !CONTRACT_ADDRESS) {
      throw new Error('Wallet not connected');
    }
    setLoading(true);
    setError('');
    setTxHash('');
    setTxStatus(`Attaching counter-evidence for escrow #${escrowId}...`);

    try {
      const client = getWriteClient(glAccount);
      const hash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: 'submit_counter_evidence',
        args: [Number(escrowId), counterEvidenceUrl.trim()],
      });
      
      setTxHash(hash);
      setTxStatus('Submitting counter-evidence challenge to contract state...');

      const receipt = await client.waitForTransactionReceipt({ hash });
      
      const leaderReceipt = receipt.consensus_data?.leader_receipt?.[0];
      if (leaderReceipt && leaderReceipt.execution_result === 'ERROR') {
        const errorMsg = leaderReceipt.genvm_result?.stderr || 'Contract execution error';
        throw new Error(errorMsg);
      }

      setTxStatus('Success! Counter-evidence attached.');
      await fetchEscrowsState();
      return receipt;
    } catch (err) {
      console.error('Counter-evidence submission failed:', err);
      setError(err.message || 'Transaction failed');
      setTxStatus('Failed');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Reclaim Timed Out Deposit (Timeout recovery path)
  const reclaimTimedOutDeposit = async (escrowId) => {
    if (!glAccount || !CONTRACT_ADDRESS) {
      throw new Error('Wallet not connected');
    }
    setLoading(true);
    setError('');
    setTxHash('');
    setTxStatus(`Reclaiming locked deposit via timeout recovery path for escrow #${escrowId}...`);

    try {
      const client = getWriteClient(glAccount);
      const hash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: 'reclaim_timed_out_deposit',
        args: [Number(escrowId)],
      });
      
      setTxHash(hash);
      setTxStatus('Executing timeout recovery path...');

      const receipt = await client.waitForTransactionReceipt({ hash });
      
      const leaderReceipt = receipt.consensus_data?.leader_receipt?.[0];
      if (leaderReceipt && leaderReceipt.execution_result === 'ERROR') {
        const errorMsg = leaderReceipt.genvm_result?.stderr || 'Contract execution error';
        throw new Error(errorMsg);
      }

      setTxStatus('Success! Security deposit reclaimed.');
      await fetchEscrowsState();
      return receipt;
    } catch (err) {
      console.error('Timeout reclaim failed:', err);
      setError(err.message || 'Transaction failed');
      setTxStatus('Failed');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Release to Tenant (Landlord refunds deposit)
  const releaseToTenant = async (escrowId) => {
    if (!glAccount || !CONTRACT_ADDRESS) {
      throw new Error('Wallet not connected');
    }
    setLoading(true);
    setError('');
    setTxHash('');
    setTxStatus(`Refunding escrow #${escrowId} to tenant...`);

    try {
      const client = getWriteClient(glAccount);
      const hash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: 'release_to_tenant',
        args: [Number(escrowId)],
      });
      
      setTxHash(hash);
      setTxStatus('Submitting refund transaction...');

      const receipt = await client.waitForTransactionReceipt({ hash });
      
      const leaderReceipt = receipt.consensus_data?.leader_receipt?.[0];
      if (leaderReceipt && leaderReceipt.execution_result === 'ERROR') {
        const errorMsg = leaderReceipt.genvm_result?.stderr || 'Contract execution error';
        throw new Error(errorMsg);
      }

      setTxStatus('Success! Deposit fully refunded to tenant.');
      await fetchEscrowsState();
      return receipt;
    } catch (err) {
      console.error('Release to tenant failed:', err);
      setError(err.message || 'Transaction failed');
      setTxStatus('Failed');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Release to Landlord (Tenant releases deposit)
  const releaseToLandlord = async (escrowId) => {
    if (!glAccount || !CONTRACT_ADDRESS) {
      throw new Error('Wallet not connected');
    }
    setLoading(true);
    setError('');
    setTxHash('');
    setTxStatus(`Releasing escrow #${escrowId} to landlord...`);

    try {
      const client = getWriteClient(glAccount);
      const hash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: 'release_to_landlord',
        args: [Number(escrowId)],
      });
      
      setTxHash(hash);
      setTxStatus('Submitting release transaction...');

      const receipt = await client.waitForTransactionReceipt({ hash });
      
      const leaderReceipt = receipt.consensus_data?.leader_receipt?.[0];
      if (leaderReceipt && leaderReceipt.execution_result === 'ERROR') {
        const errorMsg = leaderReceipt.genvm_result?.stderr || 'Contract execution error';
        throw new Error(errorMsg);
      }

      setTxStatus('Success! Deposit released to landlord.');
      await fetchEscrowsState();
      return receipt;
    } catch (err) {
      console.error('Release to landlord failed:', err);
      setError(err.message || 'Transaction failed');
      setTxStatus('Failed');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Open Dispute (AI Real Estate Arbitration)
  const openDispute = async (escrowId, evidenceUrl = '', counterEvidenceUrl = '') => {
    if (!glAccount || !CONTRACT_ADDRESS) {
      throw new Error('Wallet not connected');
    }
    setLoading(true);
    setError('');
    setTxHash('');
    setTxStatus(`Initiating legal dispute for escrow #${escrowId}...`);

    try {
      const client = getWriteClient(glAccount);
      const hash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: 'open_dispute',
        args: [Number(escrowId), evidenceUrl.trim(), counterEvidenceUrl.trim()],
      });
      
      setTxHash(hash);
      setTxStatus('RentGuard AI Arbitrators are scraping evidence and checking wear-and-tear laws. Enforcing spectrum consensus. Please wait 15-30s...');

      const receipt = await client.waitForTransactionReceipt({ hash });
      
      const leaderReceipt = receipt.consensus_data?.leader_receipt?.[0];
      if (leaderReceipt && leaderReceipt.execution_result === 'ERROR') {
        const errorMsg = leaderReceipt.genvm_result?.stderr || 'Dispute execution error';
        throw new Error(errorMsg);
      }

      setTxStatus('Success! Arbitration resolved and funds disbursed.');
      await fetchEscrowsState();
      return receipt;
    } catch (err) {
      console.error('Dispute failed:', err);
      setError(err.message || 'Transaction failed');
      setTxStatus('Failed');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Auto-fetch on connect
  useEffect(() => {
    if (address && CONTRACT_ADDRESS) {
      fetchEscrowsState();
    }
  }, [address, fetchEscrowsState]);

  return {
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
    fileDisputeClaim,
    submitCounterEvidence,
    reclaimTimedOutDeposit,
    releaseToTenant,
    releaseToLandlord,
    openDispute,
    contractAddress: CONTRACT_ADDRESS,
  };
}
