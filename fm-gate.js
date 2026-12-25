/* Fight Music $FM holder check for the I Told You So beta. Browser only. Not a secure paywall. */
(function (global) {
  "use strict";
  const FM = "5JwiWRkLzATwABWHfmZptd7gygiUeU2cwT3R2Gbhpump";
  const TA = "Hmonn6V5txqdG5sgjQs4nWLRFhqT3oySh1iC4j78urPU";
  const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
  const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
  const RPCS = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
  const SIGN_KEY = "skrillacoin.signin.v1";
  const PROOF_KEY = "skrillacoin.signin.proof.v1";
  const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

  function b58decode(s) {
    if (!s || typeof s !== "string") return null;
    const bytes = [0];
    for (const ch of s) {
      const v = B58.indexOf(ch);
      if (v < 0) return null;
      let carry = v;
      for (let i = 0; i < bytes.length; i++) {
        carry += bytes[i] * 58;
        bytes[i] = carry & 255;
        carry >>= 8;
      }
      while (carry > 0) {
        bytes.push(carry & 255);
        carry >>= 8;
      }
    }
    let zeros = 0;
    while (zeros < s.length && s[zeros] === "1") zeros++;
    const body = bytes.length === 1 && bytes[0] === 0 ? [] : bytes;
    const out = new Uint8Array(zeros + body.length);
    for (let i = 0; i < body.length; i++) out[zeros + i] = body[body.length - 1 - i];
    return out;
  }
  function b58encode(bytes) {
    let zeros = 0;
    while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
    const digits = [0];
    for (let i = zeros; i < bytes.length; i++) {
      let carry = bytes[i];
      for (let j = 0; j < digits.length; j++) {
        carry += digits[j] << 8;
        digits[j] = carry % 58;
        carry = (carry / 58) | 0;
      }
      while (carry > 0) {
        digits.push(carry % 58);
        carry = (carry / 58) | 0;
      }
    }
    let out = "1".repeat(zeros);
    if (!(digits.length === 1 && digits[0] === 0)) {
      for (let i = digits.length - 1; i >= 0; i--) out += B58[digits[i]];
    }
    return out;
  }

  function mod(a, m) { const r = a % m; return r >= 0n ? r : r + m; }
  function modPow(b, e, m) {
    let r = 1n;
    b = mod(b, m);
    while (e > 0n) {
      if (e & 1n) r = (r * b) % m;
      b = (b * b) % m;
      e >>= 1n;
    }
    return r;
  }
  function modInv(a, m) { return modPow(mod(a, m), m - 2n, m); }
  const P = (1n << 255n) - 19n;
  const D = mod(-121665n * modInv(121666n, P), P);

  function isOnCurve(bytes) {
    if (!bytes || bytes.length !== 32) return false;
    let y = 0n;
    for (let i = 31; i >= 0; i--) y = (y << 8n) + BigInt(bytes[i]);
    y &= (1n << 255n) - 1n;
    if (y >= P) return false;
    const y2 = (y * y) % P;
    const u = mod(y2 - 1n, P);
    const v = mod(D * y2 + 1n, P);
    if (v === 0n) return false;
    const x2 = (u * modInv(v, P)) % P;
    if (x2 === 0n) return true;
    return modPow(x2, (P - 1n) / 2n, P) === 1n;
  }

  async function sha256(bytes) {
    const buf = await crypto.subtle.digest("SHA-256", bytes);
    return new Uint8Array(buf);
  }
  function concat(parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  async function findPda(seeds, program) {
    const prog = b58decode(program);
    const tag = new TextEncoder().encode("ProgramDerivedAddress");
    for (let bump = 255; bump >= 0; bump--) {
      const h = await sha256(concat(seeds.concat([new Uint8Array([bump]), prog, tag])));
      if (!isOnCurve(h)) return b58encode(h);
    }
    throw new Error("no pda");
  }
  async function associatedTokenAddress(owner) {
    const o = b58decode(owner);
    const t = b58decode(TOKEN_2022);
    const m = b58decode(FM);
    if (!o || o.length !== 32 || !t || !m) throw new Error("bad address");
    return findPda([o, t, m], ATA_PROGRAM);
  }

  async function rpc(method, params) {
    let last = null;
    for (const url of RPCS) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 15000);
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: ctl.signal,
          cache: "no-store",
        });
        if (!r.ok) { last = new Error("HTTP " + r.status); continue; }
        const d = await r.json();
        if (d.error) { last = new Error(d.error.message || "rpc error"); continue; }
        return d.result;
      } catch (e) {
        last = e;
      } finally {
        clearTimeout(timer);
      }
    }
    throw last || new Error("rpc failed");
  }

  async function fmBalance(owner) {
    const ata = await associatedTokenAddress(owner);
    const result = await rpc("getAccountInfo", [ata, { encoding: "jsonParsed" }]);
    if (!result || result.value == null) return { amount: 0, raw: "0", decimals: 6, ata, missing: true };
    const info = result.value.data && result.value.data.parsed && result.value.data.parsed.info;
    const tok = info && info.tokenAmount;
    if (!tok) throw new Error("token account unreadable");
    if (info.mint && info.mint !== FM) throw new Error("unexpected mint");
    const decimals = Number(tok.decimals);
    const raw = String(tok.amount || "0");
    const amount = Number(tok.uiAmountString != null ? tok.uiAmountString : tok.uiAmount);
    return { amount, raw, decimals, ata, missing: false };
  }

  async function dexPairs(mint) {
    const r = await fetch("https://api.dexscreener.com/latest/dex/tokens/" + mint, { cache: "no-store" });
    if (!r.ok) throw new Error("dex HTTP " + r.status);
    const d = await r.json();
    return Array.isArray(d.pairs) ? d.pairs : [];
  }
  function num(x) {
    const n = Number(x);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  async function prices() {
    const both = await Promise.all([dexPairs(FM), dexPairs(TA)]);
    const fmPairs = both[0];
    const taPairs = both[1];
    let fmInTa = null;
    let fmPair = null;
    for (const p of fmPairs) {
      const base = p.baseToken && p.baseToken.address;
      const quote = p.quoteToken && p.quoteToken.address;
      if (base === FM && quote === TA) {
        const px = num(p.priceNative);
        if (px) { fmInTa = px; fmPair = p; break; }
      }
    }
    let taUsd = null;
    let taPair = null;
    const pumpswap = [];
    for (const p of taPairs) {
      const base = p.baseToken && p.baseToken.address;
      if (base === TA && p.dexId === "pumpswap") pumpswap.push(p);
    }
    pumpswap.sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0));
    for (const p of pumpswap) {
      const px = num(p.priceUsd);
      if (px) { taUsd = px; taPair = p; break; }
    }
    return {
      fmInTa,
      taUsd,
      fmPair: fmPair && fmPair.pairAddress,
      taPair: taPair && taPair.pairAddress,
    };
  }

  function proofMessage(address) {
    return "SkrillaCoin sign-in\nPublic address: " + address + "\nThis signature proves you control this wallet. It is not a transaction and does not move funds.";
  }
  function b64(bytes) {
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }
  function unb64(s) {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function verifySignature(address, message, signature) {
    try {
      const pub = b58decode(address);
      if (!pub || pub.length !== 32) return false;
      const sig = signature instanceof Uint8Array ? signature : unb64(signature);
      if (!sig || sig.length !== 64) return false;
      const key = await crypto.subtle.importKey("raw", pub, { name: "Ed25519" }, false, ["verify"]);
      const msg = typeof message === "string" ? new TextEncoder().encode(message) : message;
      return await crypto.subtle.verify({ name: "Ed25519" }, key, sig, msg);
    } catch (e) {
      return false;
    }
  }
  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; }
  }
  function readSignin() {
    const o = readJson(SIGN_KEY);
    if (o && typeof o.address === "string") return o;
    return null;
  }
  function readProof() {
    const o = readJson(PROOF_KEY);
    if (o && typeof o.address === "string" && typeof o.message === "string" && typeof o.signature === "string") return o;
    return null;
  }
  function saveProof(proof) { localStorage.setItem(PROOF_KEY, JSON.stringify(proof)); }
  function clearProof() { try { localStorage.removeItem(PROOF_KEY); } catch (e) {} }

  function signatureBytes(signed) {
    if (!signed) return null;
    const s = signed.signature || signed;
    if (s instanceof Uint8Array) return s;
    if (Array.isArray(s)) return new Uint8Array(s);
    if (s && s.data && Array.isArray(s.data)) return new Uint8Array(s.data);
    if (typeof s === "string") {
      const d = b58decode(s);
      if (d && d.length === 64) return d;
    }
    return null;
  }

  async function checkHolder(address) {
    const out = {
      address,
      amount: null,
      usd: null,
      fmInTa: null,
      taUsd: null,
      priceMissing: false,
      balanceError: "",
      priceError: "",
      overFive: false,
    };
    try {
      const bal = await fmBalance(address);
      out.amount = bal.amount;
      out.raw = bal.raw;
      out.decimals = bal.decimals;
      out.ata = bal.ata;
    } catch (e) {
      out.balanceError = "Could not read the $FM balance right now.";
    }
    try {
      const px = await prices();
      out.fmInTa = px.fmInTa;
      out.taUsd = px.taUsd;
      out.fmPair = px.fmPair;
      out.taPair = px.taPair;
      if (px.fmInTa == null || px.taUsd == null) out.priceMissing = true;
    } catch (e) {
      out.priceMissing = true;
      out.priceError = "Could not read the $FM or TA price right now.";
    }
    if (out.amount != null && !out.priceMissing && out.fmInTa != null && out.taUsd != null) {
      out.usd = out.amount * out.fmInTa * out.taUsd;
      out.overFive = out.usd > 5;
    }
    return out;
  }

  async function evaluate() {
    const signin = readSignin();
    const result = {
      signedIn: !!signin,
      address: signin && signin.address,
      via: signin && signin.via,
      proven: false,
      holder: null,
      eligible: false,
      reason: "Sign in with a Solana wallet to check the I Told You So beta.",
    };
    if (!signin) return result;
    const proof = readProof();
    if (proof && proof.address === signin.address && proof.message === proofMessage(signin.address)) {
      result.proven = await verifySignature(proof.address, proof.message, proof.signature);
    }
    result.holder = await checkHolder(signin.address);
    const h = result.holder;
    if (signin.via !== "wallet") {
      result.reason = "This address was pasted, so it does not prove you own the wallet. Connect the wallet and sign the message to use the beta. The balance below is only a public lookup.";
    } else if (!result.proven) {
      result.reason = "The wallet is connected, but ownership is not proven yet. Sign the message with that wallet. An unsigned connection cannot open the beta.";
    } else if (h.balanceError) {
      result.reason = h.balanceError + " The beta stays closed.";
    } else if (h.priceMissing) {
      result.reason = "A $FM or TA price is missing, so the holding cannot be valued. The beta stays closed.";
    } else if (!(h.usd > 5)) {
      result.reason = "This wallet's current $FM holding is not worth more than $5. The beta stays closed.";
    } else {
      result.eligible = true;
      result.reason = "This connected wallet signed the message, and its current $FM holding is worth more than $5. The I Told You So beta is open in this browser.";
    }
    if (signin.via !== "wallet" || !result.proven) result.eligible = false;
    return result;
  }

  global.SkrillaGate = {
    FM, TA, SIGN_KEY, PROOF_KEY,
    b58decode, b58encode, associatedTokenAddress,
    proofMessage, verifySignature, signatureBytes, b64,
    readSignin, readProof, saveProof, clearProof,
    checkHolder, evaluate, fmBalance, prices,
  };
})(window);
