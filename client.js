// RentGuard JavaScript SDK Client
import { createClient } from 'genlayer-js';
import { studionet } from 'genlayer-js/chains';

const CONTRACT_ADDRESS = "0xb89934e8A7083748D17DA840c0ff05ae7EC9cDC1";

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
