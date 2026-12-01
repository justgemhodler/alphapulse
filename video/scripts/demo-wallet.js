// Injected into the recording browser only (Playwright addInitScript).
// Registers a minimal Wallet Standard wallet ("Demo Wallet") backed by a burner Devnet keypair,
// so the real wallet-adapter connect → signTransaction → sendRawTransaction flow runs on camera.
// eslint-disable-next-line no-unused-vars
function installDemoWallet({ address, publicKey, pkcs8 }) {
  const pubBytes = new Uint8Array(publicKey);
  const keyPromise = crypto.subtle.importKey("pkcs8", new Uint8Array(pkcs8), { name: "Ed25519" }, false, ["sign"]);
  const chains = ["solana:devnet", "solana:mainnet", "solana:testnet"];
  const icon =
    "data:image/svg+xml;base64," +
    btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#6E49FF"/><path d="M14 36h8l4-6 6 14 6-22 4 14h8" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>');

  const account = {
    address,
    publicKey: pubBytes,
    chains,
    features: ["solana:signTransaction"],
    label: "Demo Wallet",
    icon,
  };
  let connected = [];
  const listeners = { change: new Set() };

  // Legacy/v0 wire format: shortvec(sigCount) | sigCount × 64-byte signatures | message
  async function signWire(bytes) {
    const tx = new Uint8Array(bytes);
    const sigCount = tx[0];
    if (sigCount < 1 || sigCount > 127) throw new Error("Unsupported transaction layout");
    const message = tx.slice(1 + 64 * sigCount);
    const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", await keyPromise, message));
    tx.set(sig, 1); // fee payer is the first signer
    return tx;
  }

  const wallet = {
    version: "1.0.0",
    name: "Demo Wallet",
    icon,
    chains,
    get accounts() {
      return connected;
    },
    features: {
      "standard:connect": {
        version: "1.0.0",
        connect: async () => {
          connected = [account];
          listeners.change.forEach((l) => l({ accounts: connected }));
          return { accounts: connected };
        },
      },
      "standard:disconnect": {
        version: "1.0.0",
        disconnect: async () => {
          connected = [];
          listeners.change.forEach((l) => l({ accounts: connected }));
        },
      },
      "standard:events": {
        version: "1.0.0",
        on: (event, listener) => {
          listeners[event]?.add(listener);
          return () => listeners[event]?.delete(listener);
        },
      },
      "solana:signTransaction": {
        version: "1.0.0",
        supportedTransactionVersions: ["legacy", 0],
        signTransaction: async (...inputs) => Promise.all(inputs.map(async (input) => ({ signedTransaction: await signWire(input.transaction) }))),
      },
    },
  };

  const callback = ({ register }) => register(wallet);
  class RegisterWalletEvent extends Event {
    #detail;
    get detail() {
      return this.#detail;
    }
    get type() {
      return "wallet-standard:register-wallet";
    }
    constructor(cb) {
      super("wallet-standard:register-wallet", { bubbles: false, cancelable: false, composed: false });
      this.#detail = cb;
    }
  }
  try {
    window.dispatchEvent(new RegisterWalletEvent(callback));
  } catch (e) {
    console.error("demo wallet register failed", e);
  }
  try {
    window.addEventListener("wallet-standard:app-ready", ({ detail: api }) => callback(api));
  } catch (e) {
    console.error("demo wallet app-ready failed", e);
  }
}
