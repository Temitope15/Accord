import { BaseError, ContractFunctionRevertedError } from "viem";

/** Plain-English labels for AccordEscrow enums (indices mirror the Solidity enums). */
export const CONTRACT_STATUS_LABELS = [
  "not found",
  "waiting for the freelancer to accept",
  "active",
  "completed",
  "declined",
  "withdrawn",
  "ended",
] as const;

export const MILESTONE_STATUS_LABELS = [
  "in progress",
  "submitted",
  "waiting for changes",
  "paid",
  "in dispute",
  "in arbitration",
  "resolved",
  "refunded",
] as const;

/** One user-facing message per AccordEscrow / AccordPayeeRegistry custom error. */
export const CONTRACT_ERROR_MESSAGES: Record<string, string> = {
  NotFound: "This contract doesn't exist.",
  NotClient: "Only the client on this contract can do that.",
  NotFreelancer: "Only the freelancer on this contract can do that.",
  WrongContractStatus: "That action isn't available for this contract right now.",
  WrongMilestoneStatus: "That action isn't available for this milestone right now.",
  BadMilestone: "That milestone doesn't exist.",
  InvalidParties: "The client and freelancer must be two different wallets.",
  InvalidMilestones: "A job needs 1–10 milestones, each with an amount and a future due date.",
  InvalidWindows: "Review and dispute times must be between 1 minute and 30 days.",
  InvalidHash: "Some details are missing. Please try again.",
  NameNotVerified:
    "This freelancer's verified name doesn't match. Don't pay; check you have the right person.",
  TooEarly: "Not yet. This action isn't available until later.",
  InvalidDisplayName: "Your name must be between 1 and 80 characters.",
  NotParty: "Only the client or freelancer on this contract can do that.",
  NotArbitrator: "Only an Accord arbitrator can rule on disputes.",
  NotEnoughRevisions: "You can escalate after the client has asked for changes twice.",
  InvalidAmount: "The split can't be more than the milestone amount.",
  NoOpenOffer: "There's no offer to accept.",
  StaleOffer: "That offer changed. Review the new one before accepting.",
  OwnOffer: "You can't accept your own offer.",
  AlreadyEnding: "This contract is already ending.",
  NotEnding: "This contract isn't waiting to end.",
  AlreadyRated: "You've already left feedback for this contract.",
  InvalidRating: "Pick 1 to 5 stars.",
};

function formatDecodedContractError(errorName: string, args?: readonly unknown[]): string {
  if (errorName === "WrongContractStatus" && args?.length) {
    const label = CONTRACT_STATUS_LABELS[Number(args[0])];
    if (label) return `This contract is ${label}, so that action isn't available.`;
  }
  if (errorName === "WrongMilestoneStatus" && args?.length) {
    const label = MILESTONE_STATUS_LABELS[Number(args[0])];
    if (label) return `This milestone is ${label}, so that action isn't available.`;
  }
  if (errorName === "TooEarly" && args?.length) {
    const ts = Number(args[0]);
    if (Number.isFinite(ts) && ts > 0) {
      return `Not yet. Available ${new Date(ts * 1000).toLocaleString()}.`;
    }
  }
  return CONTRACT_ERROR_MESSAGES[errorName] ?? "The transaction was rejected by the contract.";
}

/** Turns any wallet / RPC / contract error into one plain-English sentence. */
export function formatContractError(error: unknown): string {
  if (error instanceof BaseError) {
    const revertErr = error.walk((err) => err instanceof ContractFunctionRevertedError);
    if (revertErr instanceof ContractFunctionRevertedError && revertErr.data?.errorName) {
      return formatDecodedContractError(revertErr.data.errorName, revertErr.data.args);
    }
  }

  // viem wraps provider errors; the EIP-1193 code can sit on any error in the chain.
  const codeOf = (e: unknown) => (e as { code?: unknown })?.code;
  const code =
    error instanceof BaseError
      ? (codeOf(error.walk((e) => typeof codeOf(e) === "number")) as number | undefined)
      : (codeOf(error) as number | undefined);
  const maybeWalletErr = error as { code?: number; shortMessage?: string; message?: string };
  if (code === 4001) return "You cancelled the request in your wallet.";
  if (code === 4100) {
    return "Your wallet hasn't connected this account to Accord. Open MetaMask, connect the account you want to use, then try again.";
  }
  if (code === -32002) return "Your wallet already has a request waiting. Open MetaMask to finish it.";

  const raw =
    maybeWalletErr?.shortMessage || (error instanceof Error ? error.message : String(error ?? ""));

  if (/insufficient funds/i.test(raw)) {
    return "Not enough tQDAY to pay the network fee. Get free test tQDAY from the QDay faucet.";
  }
  if (/user rejected|user denied|rejected the request/i.test(raw)) {
    return "You cancelled the request in your wallet.";
  }
  if (/chain.*mismatch|wrong network|unsupported chain/i.test(raw)) {
    return "Your wallet is on the wrong network. Switch to QDay Aevum.";
  }
  return "Something went wrong. Please try again.";
}
