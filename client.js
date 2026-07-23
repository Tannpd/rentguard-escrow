// RentGuard JavaScript SDK Client
import { createClient } from 'genlayer-js';
import { studionet } from 'genlayer-js/chains';

const CONTRACT_ADDRESS = "0xE833EBb2323f40b8954562ACa2d58eEE13ac136a";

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
