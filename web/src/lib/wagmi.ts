// Wallet connection config: wagmi + RainbowKit, QDay Aevum only.
// Installed browser wallets (MetaMask, Rabby, Brave, Coinbase, OKX, …) are discovered automatically via
// EIP-6963. Mobile wallets connect through WalletConnect once NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is set
// (free at https://cloud.reown.com).
import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  rainbowWallet,
  trustWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { AEVUM_RPC_URL, qdayAevumTestnet } from "@/lib/contracts/config";

const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "";
export const hasWalletConnect = projectId.length > 0;

const connectors = connectorsForWallets(
  [
    {
      groupName: "Recommended",
      // Without a WalletConnect project id, only wallets that work in this browser are offered.
      wallets: hasWalletConnect
        ? [metaMaskWallet, rabbyWallet, coinbaseWallet, rainbowWallet, trustWallet, walletConnectWallet]
        : [injectedWallet, coinbaseWallet],
    },
  ],
  { appName: "Accord", projectId: projectId || "walletconnect-disabled" }
);

export const wagmiConfig = createConfig({
  chains: [qdayAevumTestnet],
  connectors,
  transports: { [qdayAevumTestnet.id]: http(AEVUM_RPC_URL) },
  multiInjectedProviderDiscovery: true,
  ssr: true,
});
