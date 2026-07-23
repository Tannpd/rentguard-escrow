// RentGuard JavaScript SDK Client
import { createClient } from 'genlayer-js';
import { studionet } from 'genlayer-js/chains';

const CONTRACT_ADDRESS = "0xbFd65fdcD592f9BcD1D5d57f938453b79Bb71789";

export async function getEscrowsCount() {
  const client = createClient({ chain: studionet });
  const count = await client.readContract({
    address: CONTRACT_ADDRESS,
    functionName: "get_escrows_count",
    args: []
  });
  return Number(count);
}

export async function getEscrow(escrowId) {
  const client = createClient({ chain: studionet });
  const escrowJsonStr = await client.readContract({
    address: CONTRACT_ADDRESS,
    functionName: "get_escrow",
    args: [escrowId]
  });
  return JSON.parse(escrowJsonStr);
}
