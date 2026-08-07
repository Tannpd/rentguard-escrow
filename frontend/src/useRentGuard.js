import { useState, useCallback, useEffect } from 'react';
import { createClient, createAccount } from 'genlayer-js';
import { studionet } from 'genlayer-js/chains';

const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS || '0xdc2a307D678e778d8C89924917af3886864fA52b';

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
    default: { http: [getRpcEndpoint()] },
    public: { http: [getRpcEndpoint()] },
  }
};

let _readClient = null;

function getReadClient() {
  if (!_readClient) {
    _readClient = createClient({ chain: customStudionet });
  }
  return _readClient;
}

function getWriteClient(account) {
  return createClient({ chain: customStudionet, account });
}

// Convert Wei (u256) to human readable GEN string
export function formatGen(weiVal) {
  if (!weiVal) return '0';
  try {
    const big = BigInt(weiVal);
    const integerPart = big / 10n**18n;
    const fractionalPart = big % 10n**18n;
    let fractionStr = fractionalPart.toString().padStart(18, '0');
    fractionStr = fractionStr.replace(/0+$/, ''); // Trim trailing zeros
    if (fractionStr === '') {
      return integerPart.toString();
    }
    return `${integerPart}.${fractionStr.slice(0, 4)}`;
  } catch (e) {
    return '0';
  }
}

// Convert human readable GEN input to Wei (u256 BigInt)
export function parseGen(genVal) {
  if (!genVal || genVal.toString().trim() === '') return 0n;
  try {
    const parts = genVal.toString().split('.');
    let integerPart = parts[0] || '0';
    let fractionalPart = parts[1] || '';
    fractionalPart = fractionalPart.slice(0, 18).padEnd(18, '0');
    return BigInt(integerPart) * 10n**18n + BigInt(fractionalPart);
  } catch (e) {
    return 0n;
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

  // Connect Wallet (MetaMask / ethereum provider or fallback ephemeral account)
  const connectWallet = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      if (typeof window !== 'undefined' && window.ethereum) {
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        const addr = accounts[0].toLowerCase();
        setAddress(addr);
        setGlAccount(addr);
      } else {
        // Ephemeral account fallback
        let savedKey = localStorage.getItem('__rentguard_sk');
        let acct;
        if (savedKey) {
          acct = createAccount(savedKey);
        } else {
          acct = createAccount();
          localStorage.setItem('__rentguard_sk', acct.privateKey);
        }
        const addr = acct.address.toLowerCase();
        setAddress(addr);
        setGlAccount(acct);
      }
    } catch (err) {
      console.error('Wallet connection failed:', err);
      setError('Wallet connection failed: ' + err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch all escrows and contract balance
  const fetchEscrowsState = useCallback(async () => {
    if (!CONTRACT_ADDRESS || CONTRACT_ADDRESS === '0x0000000000000000000000000000000000000000') return;
    setLoading(true);
    try {
      const client = getReadClient();
      
      // Get the number of escrows
      const rawCount = await client.readContract({
        address: CONTRACT_ADDRESS,
        functionName: 'get_escrows_count',
        args: [],
      });
      const count = Number(rawCount);
      
      const fetchedEscrows = [];
      for (let i = 0; i < count; i++) {
        const rawEscrow = await client.readContract({
          address: CONTRACT_ADDRESS,
          functionName: 'get_escrow',
          args: [i],
        });
        if (rawEscrow && rawEscrow !== '{}') {
          const escrowObj = JSON.parse(rawEscrow);
          fetchedEscrows.push(escrowObj);
        }
      }
      
      // Get balance of contract (pool balance)
      const rawBalance = await client.getBalance({ address: CONTRACT_ADDRESS });
      setContractBalance(rawBalance.toString());
      
      setEscrows(fetchedEscrows.reverse()); // Show newest first
      setError('');
    } catch (err) {
      console.error('Error fetching escrows:', err);
      setError('Failed to fetch escrows: ' + err.message);
    } finally {
      setLoading(false);
    }
  }, []);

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

  // Submit Counter-Evidence (Landlord or Tenant challenges claim)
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
  const openDispute = async (escrowId, evidenceUrl, counterEvidenceUrl = '') => {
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
    submitCounterEvidence,
    reclaimTimedOutDeposit,
    releaseToTenant,
    releaseToLandlord,
    openDispute,
    contractAddress: CONTRACT_ADDRESS,
  };
}
