import { useState, useEffect, useCallback, useRef } from "react";
import Head from "next/head";
import { ethers } from "ethers";

const XO1_ADDRESS = "0x81fFEA64B6D8f95FBFe2056a90F1744D07997c2C";
const PAIR_ADDRESS = "0x9813d793f3ecfc0eeaecc96b2b31bb2f7c2ca03a";
const WBNB_ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const ROUTER_ADDRESS = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const RPC_URL = "/api/rpc";
const BSC_CHAIN_HEX = "0x38";
const XO1_LOGO = "/logotoken/XO1.png";
const BNB_LOGO = "/logotoken/BNB.png";
const BNB_USD_URL = "https://api.coingecko.com/api/v3/simple/price?ids=binancecoin&vs_currencies=usd";

const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
];

const PAIR_ABI = [
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
  "function token0() view returns (address)",
  "function token1() view returns (address)",
];

const ROUTER_ABI = [
  "function getAmountsOut(uint amountIn, address[] path) view returns (uint[] amounts)",
  "function swapExactETHForTokensSupportingFeeOnTransferTokens(uint amountOutMin, address[] path, address to, uint deadline) payable",
  "function swapExactTokensForETHSupportingFeeOnTransferTokens(uint amountIn, uint amountOutMin, address[] path, address to, uint deadline)",
  "function addLiquidityETH(address token, uint amountTokenDesired, uint amountTokenMin, uint amountETHMin, address to, uint deadline) payable returns (uint amountToken, uint amountETH, uint liquidity)",
];

const deadline = () => Math.floor(Date.now() / 1000) + 60 * 10;

const formatPrice = (value) => {
  if (!Number.isFinite(value)) return "—";
  return value < 0.01 ? value.toFixed(8) : value.toLocaleString(undefined, { maximumFractionDigits: 6 });
};

const short = (addr) => (addr ? addr.slice(0, 6) + "..." + addr.slice(-4) : "");

export default function Home() {
  const [account, setAccount] = useState(null);
  const [chainOk, setChainOk] = useState(true);
  const [walletProvider, setWalletProvider] = useState(null);
  const [bnbBalance, setBnbBalance] = useState(null);
  const [xo1Balance, setXo1Balance] = useState(null);

  const [dashPrice, setDashPrice] = useState("—");
  const [dashPriceBnb, setDashPriceBnb] = useState("—");
  const [bnbUsd, setBnbUsd] = useState(null);
  const [priceHistory, setPriceHistory] = useState([]);
  const [chartRange, setChartRange] = useState("1");
  const [chartStatus, setChartStatus] = useState("Loading chart data...");
  const [dashLiquidity, setDashLiquidity] = useState("—");
  const [reserveXO1, setReserveXO1] = useState(null);
  const [reserveWBNB, setReserveWBNB] = useState(null);

  const [swapMode, setSwapMode] = useState("buy");
  const [swapIn, setSwapIn] = useState("");
  const [swapOutEstimate, setSwapOutEstimate] = useState("");
  const [swapQuoteUsd, setSwapQuoteUsd] = useState("");
  const [priceImpact, setPriceImpact] = useState("");
  const [slippageMode, setSlippageMode] = useState("auto");
  const [slippage, setSlippage] = useState("0.5");
  const [swapStatus, setSwapStatus] = useState("");
  const [swapBusy, setSwapBusy] = useState(false);
  const [needsApproval, setNeedsApproval] = useState(false);

  const [lpBnbAmount, setLpBnbAmount] = useState("");
  const [lpXo1Required, setLpXo1Required] = useState("");
  const [lpStatus, setLpStatus] = useState("");
  const [lpBusy, setLpBusy] = useState(false);
  const [lpNeedsApproval, setLpNeedsApproval] = useState(false);

  const walletProviderRef = useRef(null);

  const getReadProvider = () => new ethers.providers.JsonRpcProvider(RPC_URL);

  const getWalletEthersProvider = () => {
    if (typeof window === "undefined") return null;
    const provider = walletProviderRef.current;
    if (!provider) return null;
    return new ethers.providers.Web3Provider(provider);
  };

  const requireWalletProvider = () => {
    const provider = getWalletEthersProvider();
    if (!provider) {
      throw new Error("Connect your wallet with REOWN first");
    }
    return provider;
  };

  const setPayPercentage = (percentage) => {
    const balance = swapMode === "buy" ? bnbBalance : xo1Balance;
    if (!balance) return;
    setSwapIn((Number(balance) * percentage / 100).toFixed(swapMode === "buy" ? 5 : 8));
  };

  const getAutoSlippage = () => {
    const impact = Number(priceImpact);
    if (!Number.isFinite(impact)) return 0.5;
    if (impact >= 5) return 3;
    if (impact >= 2) return 1.5;
    if (impact >= 0.5) return 1;
    return 0.5;
  };

  const refreshBalances = useCallback(async (addr) => {
    if (!addr) return;
    const provider = getWalletEthersProvider();
    if (!provider) return;

    try {
      const bnbWei = await provider.getBalance(addr);
      setBnbBalance(parseFloat(ethers.utils.formatEther(bnbWei)).toFixed(5));

      const xo1 = new ethers.Contract(XO1_ADDRESS, ERC20_ABI, provider);
      const xo1Wei = await xo1.balanceOf(addr);
      setXo1Balance(parseFloat(ethers.utils.formatUnits(xo1Wei, 18)).toFixed(8));
    } catch (err) {
      console.error("Balance refresh failed:", err);
    }
  }, []);

  const loadLiveData = useCallback(async () => {
    try {
      const provider = getReadProvider();
      const pair = new ethers.Contract(PAIR_ADDRESS, PAIR_ABI, provider);
      const [reserves, token0] = await Promise.all([pair.getReserves(), pair.token0()]);

      const xo1IsToken0 = token0.toLowerCase() === XO1_ADDRESS.toLowerCase();
      const rXO1 = xo1IsToken0 ? reserves.reserve0 : reserves.reserve1;
      const rWBNB = xo1IsToken0 ? reserves.reserve1 : reserves.reserve0;

      const xo1Float = Number.parseFloat(ethers.utils.formatUnits(rXO1, 18));
      const wbnbFloat = Number.parseFloat(ethers.utils.formatUnits(rWBNB, 18));

      if (!Number.isFinite(xo1Float) || !Number.isFinite(wbnbFloat) || xo1Float <= 0) {
        setDashPrice("Unavailable");
        setDashLiquidity("Unavailable");
        return;
      }

      setReserveXO1(xo1Float);
      setReserveWBNB(wbnbFloat);
      const priceInBNB = wbnbFloat / xo1Float;
      setDashPriceBnb(`${formatPrice(priceInBNB)} BNB`);
      setDashLiquidity(`${xo1Float.toFixed(6)} XO1 / ${wbnbFloat.toFixed(6)} BNB`);

      try {
        const res = await fetch(BNB_USD_URL);
        const data = await res.json();
        const currentBnbUsd = data?.binancecoin?.usd;
        if (currentBnbUsd) {
          setBnbUsd(currentBnbUsd);
          setDashPrice(`$${formatPrice(priceInBNB * currentBnbUsd)}`);
        } else {
          setDashPrice(`BNB ${formatPrice(priceInBNB)} ≈ $...`);
        }
      } catch {
        setDashPrice(`BNB ${formatPrice(priceInBNB)}`);
      }
    } catch (err) {
      console.error("Live data fetch failed:", err);
      setDashPrice("Unavailable");
      setDashLiquidity("Unavailable");
    }
  }, []);

  const loadPriceHistory = useCallback(async () => {
    try {
      const response = await fetch(`/api/price-history?days=${chartRange}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      setPriceHistory(data.prices || []);
      setChartStatus(data.prices?.length ? `CoinGecko Onchain · ${data.prices.length} points` : "No chart data available");
    } catch (err) {
      console.error("Chart data fetch failed:", err);
      setChartStatus("Chart data unavailable");
    }
  }, [chartRange]);

  useEffect(() => {
    loadLiveData();
    const id = setInterval(loadLiveData, 30000);
    return () => clearInterval(id);
  }, [loadLiveData]);

  useEffect(() => {
    loadPriceHistory();
    const id = setInterval(loadPriceHistory, 60000);
    return () => clearInterval(id);
  }, [loadPriceHistory]);

  const connectWallet = useCallback(async () => {
    if (typeof window === "undefined") return;

    try {
      let provider = walletProviderRef.current;
      if (!provider) {
        const { default: EthereumProvider } = await import("@walletconnect/ethereum-provider");
        provider = await EthereumProvider.init({
          projectId: process.env.WALLET_CONNECT_REOWN_API,
          showQrModal: true,
          chains: [56],
          optionalChains: [56],
          qrModalOptions: {
            themeMode: "dark",
            themeVariables: {
              "--w3m-accent": "#e9eaef",
              "--w3m-color-mix": "#0b0b0c",
              "--w3m-color-mix-strength": 80,
            },
          },
          metadata: {
            name: "XO1",
            description: "XO1 wallet connection",
            url: window.location.origin,
            icons: [`${window.location.origin}${XO1_LOGO}`],
          },
        });
      }

      await provider.enable?.();
      walletProviderRef.current = provider;
      setWalletProvider(provider);

      const accounts = await provider.request({ method: "eth_accounts" });
      const address = accounts && accounts[0] ? accounts[0] : null;
      if (!address) {
        setAccount(null);
        return;
      }

      setAccount(address);
      refreshBalances(address);

      const chainId = await provider.request({ method: "eth_chainId" });
      setChainOk(chainId === BSC_CHAIN_HEX);
    } catch (err) {
      console.error("Reown wallet connect failed:", err);
    }
  }, [refreshBalances]);

  const disconnectWallet = useCallback(async () => {
    const provider = walletProviderRef.current;
    walletProviderRef.current = null;
    setWalletProvider(null);
    try {
      await provider?.disconnect();
    } catch (err) {
      console.error("Reown wallet disconnect failed:", err);
    } finally {
      setAccount(null);
      setBnbBalance(null);
      setXo1Balance(null);
      setChainOk(true);
    }
  }, []);

  const switchToBSC = useCallback(async () => {
    const provider = walletProviderRef.current;
    if (!provider) return;

    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: BSC_CHAIN_HEX }],
      });
      setChainOk(true);
    } catch (err) {
      console.error("Switch chain failed:", err);
    }
  }, []);

  useEffect(() => {
    if (!walletProvider) return;
    const handleAccountsChanged = (accounts) => {
      if (!accounts || accounts.length === 0) {
        setAccount(null);
        return;
      }
      setAccount(accounts[0]);
      refreshBalances(accounts[0]);
    };
    const handleChainChanged = (chainId) => setChainOk(chainId === BSC_CHAIN_HEX);
    const handleDisconnect = () => disconnectWallet();

    if (walletProvider.on) {
      walletProvider.on("accountsChanged", handleAccountsChanged);
      walletProvider.on("chainChanged", handleChainChanged);
      walletProvider.on("disconnect", handleDisconnect);
    }

    return () => {
      if (walletProvider.removeListener) {
        walletProvider.removeListener("accountsChanged", handleAccountsChanged);
        walletProvider.removeListener("chainChanged", handleChainChanged);
        walletProvider.removeListener("disconnect", handleDisconnect);
      }
    };
  }, [walletProvider, refreshBalances, disconnectWallet]);

  useEffect(() => {
    const quote = async () => {
      if (!swapIn || Number.isNaN(Number(swapIn)) || Number(swapIn) <= 0) {
        setSwapOutEstimate("");
        setSwapQuoteUsd("");
        setPriceImpact("");
        return;
      }

      try {
        const provider = getReadProvider();
        const router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, provider);

        if (swapMode === "buy") {
          const amountIn = ethers.utils.parseEther(swapIn);
          const amounts = await router.getAmountsOut(amountIn, [WBNB_ADDRESS, XO1_ADDRESS]);
          const output = Number.parseFloat(ethers.utils.formatUnits(amounts[1], 18));
          setSwapOutEstimate(`${formatPrice(output)} XO1`);
          setSwapQuoteUsd(bnbUsd ? `$${formatPrice(Number(swapIn) * Number(bnbUsd))}` : "");
          if (reserveWBNB && reserveXO1) {
            const spotOutput = Number(swapIn) * reserveXO1 / reserveWBNB;
            setPriceImpact(spotOutput > 0 ? (((spotOutput - output) / spotOutput) * 100).toFixed(2) : "");
          }
        } else {
          const amountIn = ethers.utils.parseUnits(swapIn, 18);
          const amounts = await router.getAmountsOut(amountIn, [XO1_ADDRESS, WBNB_ADDRESS]);
          const output = Number.parseFloat(ethers.utils.formatEther(amounts[1]));
          setSwapOutEstimate(`${formatPrice(output)} BNB`);
          setSwapQuoteUsd(bnbUsd ? `$${formatPrice(output * Number(bnbUsd))}` : "");
          if (reserveWBNB && reserveXO1) {
            const spotOutput = Number(swapIn) * reserveWBNB / reserveXO1;
            setPriceImpact(spotOutput > 0 ? (((spotOutput - output) / spotOutput) * 100).toFixed(2) : "");
          }
        }
      } catch (err) {
        console.error("Quote failed:", err);
        setSwapOutEstimate("Quote unavailable");
      }
    };

    quote();
  }, [swapIn, swapMode, bnbUsd, reserveWBNB, reserveXO1]);

  useEffect(() => {
    const checkAllowance = async () => {
      if (swapMode !== "sell" || !account || !swapIn || Number(swapIn) <= 0) {
        setNeedsApproval(false);
        return;
      }

      try {
        const provider = getWalletEthersProvider();
        if (!provider) return;
        const xo1 = new ethers.Contract(XO1_ADDRESS, ERC20_ABI, provider);
        const allowance = await xo1.allowance(account, ROUTER_ADDRESS);
        const needed = ethers.utils.parseUnits(swapIn, 18);
        setNeedsApproval(allowance.lt(needed));
      } catch (err) {
        console.error("Allowance check failed:", err);
      }
    };

    checkAllowance();
  }, [swapMode, swapIn, account]);

  const approveXO1ForRouter = async () => {
    setSwapBusy(true);
    setSwapStatus("Approving XO1...");
    try {
      const provider = requireWalletProvider();
      const signer = provider.getSigner();
      const xo1 = new ethers.Contract(XO1_ADDRESS, ERC20_ABI, signer);
      const tx = await xo1.approve(ROUTER_ADDRESS, ethers.constants.MaxUint256);
      setSwapStatus("Waiting for approval confirmation...");
      await tx.wait();
      setNeedsApproval(false);
      setSwapStatus("Approved. You can swap now.");
    } catch (err) {
      console.error(err);
      setSwapStatus("Approval failed: " + (err?.reason || err?.message || "unknown error"));
    } finally {
      setSwapBusy(false);
    }
  };

  const doSwap = async () => {
    if (!account) return connectWallet();
    if (!chainOk) return switchToBSC();
    if (!swapIn || Number(swapIn) <= 0) return;

    setSwapBusy(true);
    setSwapStatus("Preparing transaction...");

    try {
      const provider = requireWalletProvider();
      const network = await provider.getNetwork();
      if (network.chainId !== 56) {
        setSwapBusy(false);
        return switchToBSC();
      }
      const signer = provider.getSigner();
      const router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, signer);
      const slippagePercent = slippageMode === "auto" ? getAutoSlippage() : Number(slippage);
      const slippageFrac = slippagePercent / 100;

      if (swapMode === "buy") {
        const amountIn = ethers.utils.parseEther(swapIn);
        const amounts = await router.getAmountsOut(amountIn, [WBNB_ADDRESS, XO1_ADDRESS]);
        const minOut = amounts[1].mul(Math.floor((1 - slippageFrac) * 10000)).div(10000);

        const tx = await router.swapExactETHForTokensSupportingFeeOnTransferTokens(
          minOut,
          [WBNB_ADDRESS, XO1_ADDRESS],
          account,
          deadline(),
          { value: amountIn }
        );

        setSwapStatus("Swap pending: " + tx.hash);
        await tx.wait();
        setSwapStatus("Swap confirmed! ✅");
      } else {
        const amountIn = ethers.utils.parseUnits(swapIn, 18);
        const amounts = await router.getAmountsOut(amountIn, [XO1_ADDRESS, WBNB_ADDRESS]);
        const minOut = amounts[1].mul(Math.floor((1 - slippageFrac) * 10000)).div(10000);

        const tx = await router.swapExactTokensForETHSupportingFeeOnTransferTokens(
          amountIn,
          minOut,
          [XO1_ADDRESS, WBNB_ADDRESS],
          account,
          deadline()
        );

        setSwapStatus("Swap pending: " + tx.hash);
        await tx.wait();
        setSwapStatus("Swap confirmed! ✅");
      }

      setSwapIn("");
      refreshBalances(account);
      loadLiveData();
    } catch (err) {
      console.error(err);
      setSwapStatus("Swap failed: " + (err?.reason || err?.message || "unknown error"));
    } finally {
      setSwapBusy(false);
    }
  };

  useEffect(() => {
    if (!lpBnbAmount || Number.isNaN(Number(lpBnbAmount)) || Number(lpBnbAmount) <= 0 || !reserveXO1 || !reserveWBNB) {
      setLpXo1Required("");
      return;
    }
    const required = (Number(lpBnbAmount) * reserveXO1) / reserveWBNB;
    setLpXo1Required(required.toFixed(10));
  }, [lpBnbAmount, reserveXO1, reserveWBNB]);

  useEffect(() => {
    const checkAllowance = async () => {
      if (!account || !lpXo1Required || Number(lpXo1Required) <= 0) {
        setLpNeedsApproval(false);
        return;
      }

      try {
        const provider = getWalletEthersProvider();
        if (!provider) return;
        const xo1 = new ethers.Contract(XO1_ADDRESS, ERC20_ABI, provider);
        const allowance = await xo1.allowance(account, ROUTER_ADDRESS);
        const needed = ethers.utils.parseUnits(lpXo1Required, 18);
        setLpNeedsApproval(allowance.lt(needed));
      } catch (err) {
        console.error("LP allowance check failed:", err);
      }
    };

    checkAllowance();
  }, [lpXo1Required, account]);

  const approveXO1ForLP = async () => {
    setLpBusy(true);
    setLpStatus("Approving XO1...");
    try {
      const provider = requireWalletProvider();
      const signer = provider.getSigner();
      const xo1 = new ethers.Contract(XO1_ADDRESS, ERC20_ABI, signer);
      const tx = await xo1.approve(ROUTER_ADDRESS, ethers.constants.MaxUint256);
      setLpStatus("Waiting for approval confirmation...");
      await tx.wait();
      setLpNeedsApproval(false);
      setLpStatus("Approved. You can add liquidity now.");
    } catch (err) {
      console.error(err);
      setLpStatus("Approval failed: " + (err?.reason || err?.message || "unknown error"));
    } finally {
      setLpBusy(false);
    }
  };

  const doAddLiquidity = async () => {
    if (!account) return connectWallet();
    if (!chainOk) return switchToBSC();
    if (!lpBnbAmount || !lpXo1Required) return;

    setLpBusy(true);
    setLpStatus("Preparing transaction...");
    try {
      const provider = requireWalletProvider();
      const network = await provider.getNetwork();
      if (network.chainId !== 56) {
        setLpBusy(false);
        return switchToBSC();
      }
      const signer = provider.getSigner();
      const router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, signer);
      const slippagePercent = slippageMode === "auto" ? getAutoSlippage() : Number(slippage);
      const slippageFrac = slippagePercent / 100;

      const bnbWei = ethers.utils.parseEther(lpBnbAmount);
      const xo1Wei = ethers.utils.parseUnits(lpXo1Required, 18);
      const xo1Min = xo1Wei.mul(Math.floor((1 - slippageFrac) * 9990)).div(10000);
      const bnbMin = bnbWei.mul(Math.floor((1 - slippageFrac) * 10000)).div(10000);

      const tx = await router.addLiquidityETH(
        XO1_ADDRESS,
        xo1Wei,
        xo1Min,
        bnbMin,
        account,
        deadline(),
        { value: bnbWei }
      );

      setLpStatus("Add liquidity pending: " + tx.hash);
      await tx.wait();
      setLpStatus("Liquidity added! ✅");
      setLpBnbAmount("");
      refreshBalances(account);
      loadLiveData();
    } catch (err) {
      console.error(err);
      setLpStatus("Add liquidity failed: " + (err?.reason || err?.message || "unknown error"));
    } finally {
      setLpBusy(false);
    }
  };

  const chartValues = priceHistory.map((item) => item.price).filter((item) => Number.isFinite(item));
  let chartPoints = "";
  if (chartValues.length > 0) {
    const min = Math.min(...chartValues);
    const max = Math.max(...chartValues);
    const safeRange = max - min || 0.000001;
    chartPoints = chartValues
      .map((value, index) => {
        const x = 20 + (index * 600) / Math.max(chartValues.length - 1, 1);
        const y = 190 - ((value - min) / safeRange) * 150;
        return `${x},${y}`;
      })
      .join(" ");
  }

  return (
    <>
      <Head>
        <title>XO1 — The One Token Experiment</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;700&family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500&display=swap" rel="stylesheet" />
      </Head>

      <header className="site-header">
        <div className="header-inner">
          <div className="wordmark display">XO1</div>
          {account ? (
            <div className="wallet-pill mono">
              {!chainOk && (
                <button className="btn btn-warn" onClick={switchToBSC}>WRONG NETWORK — SWITCH</button>
              )}
              <span>{short(account)}</span>
              <button className="btn btn-logout" onClick={disconnectWallet}>LOG OUT</button>
            </div>
          ) : (
            <button className="btn" onClick={connectWallet}>CONNECT WALLET</button>
          )}
        </div>
      </header>

      <section className="hero">
        <div className="hero-numeral" aria-hidden="true">1</div>
        <div className="orbit" aria-hidden="true"></div>
        <div className="hero-content">
          <div className="eyebrow mono">ONLY ONE EXISTS.</div>
          <h1 className="display">XO1</h1>
          <p className="lede">A single token designed to power an entire Web3 ecosystem.</p>

          <div className="supply-readout">
            <div className="supply-value mono">1.000000000000000000</div>
            <div className="supply-label mono">TOTAL SUPPLY</div>
          </div>

          <div className="hero-tags mono">
            <span>NO MINT</span>·<span>NO INFLATION</span>·<span>ONE TOKEN</span>
          </div>

          <div className="hero-ctas">
            <a className="btn btn-solid" href="#trade">TRADE XO1</a>
            <a className="btn" href={`https://bscscan.com/address/${XO1_ADDRESS}#code`} target="_blank" rel="noopener noreferrer">VIEW CONTRACT</a>
          </div>
        </div>
      </section>

      <section>
        <div className="section-inner">
          <div className="section-title">ONE TOKEN. ONE ECONOMY.</div>
          <div className="triptych">
            <div><div className="k mono">01</div><div className="v display">No second token</div></div>
            <div><div className="k mono">02</div><div className="v display">No inflation</div></div>
            <div><div className="k mono">03</div><div className="v display">No hidden supply</div></div>
          </div>
        </div>
      </section>

      <section id="trade">
        <div className="section-inner">
          <div className="section-eyebrow mono">TRADE</div>
          <div className="section-title">SWAP &amp; LIQUIDITY</div>

          <div className="trade-grid">
            <div className="panel">
              <div className="panel-tabs">
                <button
                  className={"tab" + (swapMode === "buy" ? " active" : "")}
                  onClick={() => {
                    setSwapMode("buy");
                    setSwapIn("");
                    setSwapStatus("");
                  }}
                >
                  BUY
                </button>
                <button
                  className={"tab" + (swapMode === "sell" ? " active" : "")}
                  onClick={() => {
                    setSwapMode("sell");
                    setSwapIn("");
                    setSwapStatus("");
                  }}
                >
                  SELL
                </button>
              </div>

              <div className="token-row">
                <div className="token-badge"><img src={BNB_LOGO} alt="BNB logo" /><span>BNB</span></div>
                <div className="token-badge"><img src={XO1_LOGO} alt="XO1 logo" /><span>XO1</span></div>
              </div>

              <label className="field-label mono">{swapMode === "buy" ? "YOU PAY (BNB)" : "YOU PAY (XO1)"}</label>
              <input
                className="field-input mono"
                type="number"
                step="any"
                min="0"
                placeholder="0.0"
                value={swapIn}
                onChange={(e) => setSwapIn(e.target.value)}
              />
              <div className="percentage-row">
                {[20, 50, 100].map((percentage) => (
                  <button key={percentage} className="percentage-button mono" onClick={() => setPayPercentage(percentage)}>
                    {percentage}%
                  </button>
                ))}
              </div>
              {account && (
                <div className="balance-hint mono">
                  Free {swapMode === "buy" ? "BNB" : "XO1"}: {swapMode === "buy" ? (bnbBalance ?? "—") : (xo1Balance ?? "—")}
                </div>
              )}

              <div className="swap-arrow" aria-hidden="true">↓</div>

              <label className="field-label mono">{swapMode === "buy" ? "YOU RECEIVE (XO1, estimated)" : "YOU RECEIVE (BNB, estimated)"}</label>
              <div className="field-readout mono">{swapOutEstimate || "—"}</div>
              <div className="quote-details mono">
                <span>≈ {swapQuoteUsd || "—"} USDT</span>
                <span>{priceImpact ? `Price impact ${priceImpact}%` : "Price impact —"}</span>
              </div>

              <div className="slippage-heading">
                <label className="field-label mono">SLIPPAGE TOLERANCE</label>
                <button className="slippage-mode mono" onClick={() => setSlippageMode(slippageMode === "auto" ? "manual" : "auto")}>
                  {slippageMode === "auto" ? `AUTO (${getAutoSlippage()}%)` : "MANUAL"}
                </button>
              </div>
              {slippageMode === "manual" && (
                <input
                  className="field-input mono small"
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={slippage}
                  onChange={(e) => setSlippage(e.target.value)}
                />
              )}

              {swapMode === "sell" && needsApproval ? (
                <button className="btn btn-solid full" disabled={swapBusy} onClick={approveXO1ForRouter}>
                  {swapBusy ? "APPROVING..." : "APPROVE XO1"}
                </button>
              ) : (
                <button className="btn btn-solid full" disabled={swapBusy || !swapIn} onClick={doSwap}>
                  {swapBusy ? "PROCESSING..." : account ? "SWAP" : "CONNECT WALLET TO SWAP"}
                </button>
              )}

              {swapStatus && <div className="status-line mono">{swapStatus}</div>}
            </div>

            <div className="panel">
              <div className="panel-title mono">ADD LIQUIDITY</div>
              <p className="panel-desc">
                Add BNB + XO1 to the pool at the current ratio. Since total supply is only 1 XO1,
                most wallets will only be able to add a very small fraction.
              </p>

              <div className="token-row">
                <div className="token-badge"><img src={BNB_LOGO} alt="BNB logo" /><span>BNB</span></div>
                <div className="token-badge"><img src={XO1_LOGO} alt="XO1 logo" /><span>XO1</span></div>
              </div>

              <label className="field-label mono">BNB AMOUNT</label>
              <input
                className="field-input mono"
                type="number"
                step="any"
                min="0"
                placeholder="0.0"
                value={lpBnbAmount}
                onChange={(e) => setLpBnbAmount(e.target.value)}
              />
              {account && <div className="balance-hint mono">Free BNB: {bnbBalance ?? "—"}</div>}

              <div className="swap-arrow" aria-hidden="true">+</div>

              <label className="field-label mono">XO1 REQUIRED (at current pool ratio)</label>
              <div className="field-readout mono">{lpXo1Required ? lpXo1Required + " XO1" : "—"}</div>
              {account && <div className="balance-hint mono">Free XO1: {xo1Balance ?? "—"}</div>}

              {lpNeedsApproval ? (
                <button className="btn btn-solid full" disabled={lpBusy} onClick={approveXO1ForLP}>
                  {lpBusy ? "APPROVING..." : "APPROVE XO1"}
                </button>
              ) : (
                <button className="btn btn-solid full" disabled={lpBusy || !lpBnbAmount} onClick={doAddLiquidity}>
                  {lpBusy ? "PROCESSING..." : account ? "ADD LIQUIDITY" : "CONNECT WALLET TO ADD LIQUIDITY"}
                </button>
              )}

              {lpStatus && <div className="status-line mono">{lpStatus}</div>}
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="section-inner">
          <div className="section-title">LIVE XO1</div>

          <div className="price-summary">
            <div className="summary-card">
              <div className="summary-label mono">XO1 / BNB</div>
              <div className="summary-value mono">{dashPriceBnb}</div>
            </div>
            <div className="summary-card">
              <div className="summary-label mono">BNB / USD</div>
              <div className="summary-value mono">{bnbUsd ? `$${Number(bnbUsd).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "Loading..."}</div>
            </div>
            <div className="summary-card">
              <div className="summary-label mono">XO1 / USD</div>
              <div className="summary-value mono">{dashPrice}</div>
            </div>
          </div>

          <div className="chart-panel">
            <div className="chart-toolbar">
              <div className="chart-status mono">{chartStatus}</div>
              <div className="chart-ranges" role="group" aria-label="Chart range">
                {["1", "7", "30"].map((range) => (
                  <button
                    key={range}
                    className={"chart-range" + (chartRange === range ? " active" : "")}
                    onClick={() => setChartRange(range)}
                  >
                    {range === "1" ? "1D" : `${range}D`}
                  </button>
                ))}
              </div>
            </div>
            <svg viewBox="0 0 640 220" className="price-chart" aria-label="XO1 price chart">
              <defs>
                <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="rgba(233,234,239,0.42)" />
                  <stop offset="100%" stopColor="rgba(233,234,239,0.02)" />
                </linearGradient>
              </defs>
              {chartPoints ? (
                <>
                  <polyline fill="none" stroke="#e9eaef" strokeWidth="2" points={chartPoints} />
                  <polygon points={`${chartPoints} 620,190 20,190`} fill="url(#chartFill)" />
                </>
              ) : (
                <text x="50%" y="50%" textAnchor="middle" fill="#8a8c97" fontSize="12">{chartStatus}</text>
              )}
            </svg>
          </div>

          <div className="dash-grid">
            <div className="dash-cell">
              <div className="k mono">PRICE</div>
              <div className="v mono">{dashPrice}</div>
            </div>
            <div className="dash-cell">
              <div className="k mono">LIQUIDITY</div>
              <div className="v mono">{dashLiquidity}</div>
            </div>
            <div className="dash-cell">
              <div className="k mono">TREASURY</div>
              <div className="v mono">0.1 XO1</div>
            </div>
            <div className="dash-cell">
              <div className="k mono">HOLDERS</div>
              <a className="v link" href={`https://bscscan.com/token/${XO1_ADDRESS}#balances`} target="_blank" rel="noopener noreferrer">View on BscScan</a>
            </div>
            <div className="dash-cell">
              <div className="k mono">24H VOLUME</div>
              <a className="v link" href={`https://dexscreener.com/bsc/${PAIR_ADDRESS}`} target="_blank" rel="noopener noreferrer">View on DexScreener</a>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="section-inner">
          <div className="section-title">CONTRACT / LIQUIDITY</div>
          <div className="contract-links">
            <a className="btn" href={`https://bscscan.com/address/${XO1_ADDRESS}#code`} target="_blank" rel="noopener noreferrer">VIEW CONTRACT ON BSCSCAN</a>
            <a className="btn" href={`https://pancakeswap.finance/info/v2/pair/${PAIR_ADDRESS}`} target="_blank" rel="noopener noreferrer">VIEW LIQUIDITY POOL</a>
          </div>
        </div>
      </section>

      <footer>
        <div className="wordmark display">XO1</div>
        <div className="tag mono">ONE TOKEN. INFINITE UTILITY.</div>
        <div className="social-row mono">
          <a className="social-icon" href="https://x.com/NOCTURNEmeme" target="_blank" rel="noopener noreferrer" aria-label="XO1 on X" title="X: @NOCTURNEmeme">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.9 2H22l-6.77 7.74L23.2 22h-6.24l-4.89-6.39L6.48 22H3.36l7.24-8.28L2.8 2h6.4l4.42 5.84L18.9 2Zm-1.1 17.9h1.73L8.3 4.02H6.44L17.8 19.9Z" /></svg>
          </a>
          <a className="social-icon" href="https://t.me/xo1bsc" target="_blank" rel="noopener noreferrer" aria-label="XO1 on Telegram" title="Telegram: @xo1bsc">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21.7 3.3-3.1 17.1c-.23 1.2-.88 1.5-1.79.94l-4.93-3.63-2.38 2.29c-.26.26-.48.48-.98.48l.35-5.02 9.14-8.26c.4-.35-.09-.55-.62-.2L6.08 13.9l-4.86-1.52c-1.06-.33-1.08-1.06.22-1.57L20.45 3.1c.87-.32 1.63.2 1.25.2Z" /></svg>
          </a>
        </div>
        <div className="legal">
          XO1 is a fixed-supply digital asset. Nothing on this page is financial advice.
          Always verify the contract address independently before interacting with it:
          {" " + XO1_ADDRESS}
        </div>
      </footer>

      <style jsx global>{`
        :root{
          --bg:#0b0b0c; --hairline:#242428; --text:#f2f2f0; --text-muted:#8a8c97; --text-dim:#5c5e68;
          --silver:#b7b9c2; --silver-bright:#e9eaef; --focus:#e9eaef; --max:1080px;
        }
        *{ box-sizing:border-box; }
        html{ scroll-behavior:smooth; }
        body{ margin:0; background:var(--bg); color:var(--text); font-family:'Inter',sans-serif; -webkit-font-smoothing:antialiased; overflow-x:hidden; }
        .display{ font-family:'Space Grotesk',sans-serif; }
        .mono{ font-family:'IBM Plex Mono',monospace; }
        a{ color:inherit; }
        :focus-visible{ outline:2px solid var(--focus); outline-offset:3px; }
        .section-inner{ max-width:var(--max); margin:0 auto; padding:0 28px; }
        .site-header{ position:sticky; top:0; z-index:50; background:rgba(11,11,12,0.82); backdrop-filter:blur(10px); border-bottom:1px solid var(--hairline); }
        .header-inner{ display:flex; align-items:center; justify-content:space-between; padding:20px 28px; max-width:var(--max); margin:0 auto; }
        .wordmark{ font-weight:700; font-size:20px; letter-spacing:0.02em; }
        .wallet-pill{ display:flex; align-items:center; gap:12px; font-size:13px; color:var(--silver-bright); }
        .btn{ font-family:'IBM Plex Mono',monospace; font-size:13px; letter-spacing:0.03em; padding:10px 18px; border-radius:2px; cursor:pointer; border:1px solid var(--hairline); background:transparent; color:var(--text); transition:border-color .2s ease, background .2s ease; text-decoration:none; display:inline-flex; align-items:center; gap:8px; }
        .btn:hover{ border-color:var(--silver); }
        .btn:disabled{ opacity:0.4; cursor:not-allowed; }
        .btn-solid{ background:var(--silver-bright); color:#0b0b0c; border-color:var(--silver-bright); font-weight:500; }
        .btn-solid:hover{ background:#fff; border-color:#fff; }
        .btn-warn{ border-color:#c9a227; color:#c9a227; }
        .btn-logout{ padding:6px 10px; font-size:11px; }
        .btn.full{ width:100%; justify-content:center; margin-top:18px; }
        .hero{ position:relative; padding:120px 28px 100px; text-align:center; overflow:hidden; }
        .hero-numeral{ position:absolute; top:50%; left:50%; transform:translate(-50%,-52%); font-family:'Space Grotesk',sans-serif; font-weight:300; font-size:min(70vw,820px); line-height:1; color:transparent; -webkit-text-stroke:1px rgba(183,185,194,0.16); z-index:0; pointer-events:none; user-select:none; }
        .orbit{ position:absolute; top:50%; left:50%; width:min(60vw,560px); height:min(60vw,560px); transform:translate(-50%,-50%); border:1px solid rgba(183,185,194,0.14); border-radius:50%; z-index:0; pointer-events:none; }
        .orbit::before{ content:''; position:absolute; top:-2px; left:50%; width:5px; height:5px; margin-left:-2.5px; border-radius:50%; background:var(--silver-bright); box-shadow:0 0 12px rgba(233,234,239,0.6); animation:spin 14s linear infinite; transform-origin:2.5px min(30vw,280px); }
        @keyframes spin{ to{ transform:rotate(360deg) translateY(0); } }
        @media (prefers-reduced-motion: reduce){ .orbit::before{ animation:none; } }
        .hero-content{ position:relative; z-index:1; }
        .eyebrow{ font-size:13px; letter-spacing:0.12em; color:var(--text-muted); margin-bottom:22px; }
        .hero h1{ font-weight:500; font-size:clamp(40px,7vw,84px); line-height:1.02; margin:0 0 20px; letter-spacing:-0.01em; }
        .hero p.lede{ font-size:clamp(15px,2vw,18px); color:var(--text-muted); max-width:480px; margin:0 auto 56px; line-height:1.6; }
        .supply-value{ font-size:clamp(22px,4.2vw,40px); letter-spacing:-0.01em; color:var(--silver-bright); }
        .supply-label{ font-size:12px; letter-spacing:0.18em; color:var(--text-dim); margin-top:8px; }
        .hero-tags{ font-size:12px; letter-spacing:0.08em; color:var(--text-dim); margin:28px 0 44px; }
        .hero-tags span{ margin:0 10px; }
        .hero-ctas{ display:flex; gap:14px; justify-content:center; flex-wrap:wrap; }
        section{ padding:88px 28px; border-top:1px solid var(--hairline); }
        .section-title{ font-family:'Space Grotesk',sans-serif; font-weight:500; font-size:clamp(24px,3.4vw,36px); text-align:center; margin:0 0 60px; letter-spacing:-0.01em; }
        .section-eyebrow{ font-size:12px; letter-spacing:0.16em; color:var(--text-dim); text-align:center; margin-bottom:16px; }
        .triptych{ display:grid; grid-template-columns:repeat(3,1fr); border:1px solid var(--hairline); }
        .triptych > div{ padding:36px 28px; border-right:1px solid var(--hairline); text-align:center; }
        .triptych > div:last-child{ border-right:none; }
        .triptych .k{ font-size:12px; color:var(--text-dim); margin-bottom:10px; }
        .triptych .v{ font-size:17px; font-weight:400; }
        .trade-grid{ display:grid; grid-template-columns:1fr 1fr; gap:1px; background:var(--hairline); border:1px solid var(--hairline); }
        .panel{ background:var(--bg); padding:32px 28px; }
        .panel-tabs{ display:flex; gap:1px; background:var(--hairline); border:1px solid var(--hairline); margin-bottom:24px; }
        .tab{ flex:1; background:var(--bg); color:var(--text-muted); border:none; padding:12px; font-family:'IBM Plex Mono',monospace; font-size:13px; letter-spacing:0.08em; cursor:pointer; }
        .tab.active{ background:var(--silver-bright); color:#0b0b0c; font-weight:500; }
        .panel-title{ font-size:13px; letter-spacing:0.1em; color:var(--text-muted); margin-bottom:14px; }
        .panel-desc{ font-size:13px; color:var(--text-dim); line-height:1.6; margin:0 0 24px; }
        .token-row{ display:flex; gap:12px; flex-wrap:wrap; margin:12px 0 20px; }
        .token-badge{ display:inline-flex; align-items:center; gap:8px; padding:8px 12px; border:1px solid var(--hairline); border-radius:999px; background:rgba(255,255,255,0.02); font-size:12px; color:var(--silver-bright); }
        .token-badge img{ width:18px; height:18px; border-radius:50%; object-fit:cover; display:block; }
        .field-label{ display:block; font-size:11px; letter-spacing:0.1em; color:var(--text-dim); margin-bottom:8px; }
        .field-input{ width:100%; background:transparent; border:1px solid var(--hairline); border-radius:2px; padding:12px 14px; color:var(--silver-bright); font-size:16px; margin-bottom:6px; }
        .field-input.small{ max-width:120px; }
        .field-input:focus{ border-color:var(--silver); outline:none; }
        .field-readout{ border:1px solid var(--hairline); border-radius:2px; padding:12px 14px; color:var(--silver-bright); font-size:16px; margin-bottom:18px; background:rgba(255,255,255,0.02); }
        .percentage-row{ display:flex; gap:6px; margin:-2px 0 12px; }
        .percentage-button{ border:1px solid var(--hairline); background:transparent; color:var(--text-muted); padding:5px 9px; font-size:11px; cursor:pointer; }
        .percentage-button:hover{ border-color:var(--silver); color:var(--silver-bright); }
        .balance-hint{ font-size:11px; color:var(--text-dim); margin-bottom:18px; }
        .swap-arrow{ text-align:center; color:var(--text-dim); font-size:18px; margin:6px 0 14px; }
        .status-line{ margin-top:14px; font-size:12px; color:var(--text-muted); word-break:break-all; line-height:1.6; }
        .quote-details{ display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; color:var(--text-dim); font-size:11px; margin:-8px 0 20px; }
        .slippage-heading{ display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
        .slippage-mode{ border:1px solid var(--hairline); background:transparent; color:var(--silver); padding:5px 8px; font-size:11px; cursor:pointer; }
        .slippage-mode:hover{ border-color:var(--silver); color:var(--silver-bright); }
        .price-summary{ display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:16px; margin-bottom:24px; }
        .summary-card{ padding:20px; border:1px solid var(--hairline); background:rgba(255,255,255,0.01); }
        .summary-label{ font-size:11px; letter-spacing:0.1em; color:var(--text-dim); margin-bottom:10px; }
        .summary-value{ font-size:clamp(18px,2vw,28px); color:var(--silver-bright); word-break:break-word; }
        .chart-panel{ border:1px solid var(--hairline); padding:18px; background:rgba(255,255,255,0.01); margin-bottom:24px; }
        .chart-toolbar{ display:flex; align-items:center; justify-content:space-between; gap:16px; margin-bottom:12px; }
        .chart-status{ color:var(--text-dim); font-size:11px; }
        .chart-ranges{ display:flex; gap:4px; }
        .chart-range{ border:1px solid var(--hairline); background:transparent; color:var(--text-muted); padding:6px 9px; font:11px 'IBM Plex Mono',monospace; cursor:pointer; }
        .chart-range.active{ background:var(--silver-bright); color:#0b0b0c; border-color:var(--silver-bright); }
        .price-chart{ display:block; width:100%; height:220px; }
        .dash-grid{ display:grid; grid-template-columns:repeat(5,1fr); border:1px solid var(--hairline); }
        .dash-cell{ padding:28px 16px; text-align:center; border-right:1px solid var(--hairline); }
        .dash-cell:last-child{ border-right:none; }
        .dash-cell .k{ font-size:11px; letter-spacing:0.1em; color:var(--text-dim); margin-bottom:10px; }
        .dash-cell .v{ font-size:clamp(14px,1.6vw,19px); color:var(--silver-bright); }
        .dash-cell .v.link{ font-size:12px; color:var(--text-muted); text-decoration:underline; text-underline-offset:3px; }
        .contract-links{ display:flex; gap:16px; justify-content:center; flex-wrap:wrap; }
        footer{ padding:70px 28px 40px; text-align:center; border-top:1px solid var(--hairline); }
        footer .wordmark{ font-size:26px; margin-bottom:10px; }
        footer .tag{ font-size:12px; letter-spacing:0.14em; color:var(--text-dim); }
        .social-row{ display:flex; justify-content:center; gap:20px; margin-top:18px; font-size:13px; color:var(--text-muted); }
        .social-row a{ transition:color .2s ease; }
        .social-icon{ display:inline-flex; align-items:center; justify-content:center; width:28px; height:28px; color:var(--text-muted); }
        .social-icon svg{ width:18px; height:18px; fill:currentColor; }
        .social-icon:hover{ color:var(--silver-bright); }
        footer .legal{ margin-top:34px; font-size:12px; color:var(--text-dim); max-width:520px; margin-left:auto; margin-right:auto; line-height:1.6; }
        @media (max-width:820px){
          .chart-toolbar{ align-items:flex-start; flex-direction:column; }
          .triptych{ grid-template-columns:1fr; }
          .triptych > div{ border-right:none; border-bottom:1px solid var(--hairline); }
          .triptych > div:last-child{ border-bottom:none; }
          .trade-grid{ grid-template-columns:1fr; }
          .price-summary{ grid-template-columns:1fr; }
          .dash-grid{ grid-template-columns:repeat(2,1fr); }
          .dash-cell:nth-child(2n){ border-right:none; }
          .dash-cell{ border-bottom:1px solid var(--hairline); }
        }
      `}</style>
    </>
  );
}
