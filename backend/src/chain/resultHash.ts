// Recomputes the result hash that the contract stores: keccak256(abi.encode(id, itemRefs, counts, ballots)).
// Used to check that the numbers we read from the chain match the hash the contract committed to.
import { AbiCoder, keccak256 } from 'ethers';

export function computeResultHash(id: number, itemRefs: string[], counts: number[], ballots: number): string {
  // The same data types as in the contract.
  const types = ['uint256', 'bytes32[]', 'uint32[]', 'uint32'];
  const values = [id, itemRefs, counts, ballots];

  const encoded = AbiCoder.defaultAbiCoder().encode(types, values);
  return keccak256(encoded);
}
