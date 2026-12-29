# RoamPay

**Approve the cut. Pay the crew.** A solo project by [RoamFilm](https://github.com/roamfilm) for Stellar Hacks · Full Orbit.

[Open the live app](https://roamfilm.github.io/roampay-stellar/) · [Watch the 64-second demo](https://roamfilm.github.io/roampay-stellar/demo.html) · [Inspect the sample transaction](https://horizon-testnet.stellar.org/transactions/3875a8e7dd904802100a2d3d3e1f17fed52bd4d53608361795201b8db4ef27e2) · [View the three payments](https://horizon-testnet.stellar.org/transactions/3875a8e7dd904802100a2d3d3e1f17fed52bd4d53608361795201b8db4ef27e2/operations)

![RoamPay invoice showing an original sunset film and a three-person crew split](docs/invoice.jpg)

## Why this exists

An editor sends a new cut. The client still has the old one, the invoice says “final,” and the editor has to pay two collaborators separately. RoamPay ties the exact exported bytes, the fee and the agreed split to one Stellar Testnet transaction. The client can check their local file before paying. Later, a crew member can independently check the receipt against the ledger and their copy of the export.

## Try it in a minute

1. Open the app. It loads **Solstice**, an original six-second test clip, and a fresh invoice. Click the preview to play it. Use **Choose file** with another video to see the payment lock. Click the RoamPay mark to reset.
2. Choose **Pay 120 test XLM** and review the three public addresses. Confirm to generate a throwaway payer in the browser and fund it with Friendbot. No wallet setup, secrets or real funds are required.
3. Check for **Verified on Stellar**. The editor gets 72, the colorist 30 and sound 18 test XLM. The payer covers the network fee separately. Export JSON and use **Receipts → Import JSON** in another browser to verify again.
4. To test with your own team, use **New invoice**, pick a video, set the total and allocate whole percentages to one to five funded Stellar Testnet G addresses. Demo addresses are prefilled. Share the invoice link and deliver the original file separately. Use a second browser to see the client flow.

If Friendbot is busy, open **Receipts → Sample receipt** to query an existing payment without funding a new account. [Download the matching video](assets/solstice.mp4) and [receipt](assets/proof.json). Testnet has no monetary value and can reset. Horizon availability and history retention affect live verification.

## What Stellar does

- The client constructs a classic Stellar transaction with one native XLM payment operation per recipient. The network applies the payment operations atomically. A failed transaction may still consume a fee and sequence number. This flow uses no contract, custody server or escrow.
- The browser computes SHA-256 over the export, then over the UTF-8 string `RoamPay/StellarTestnet/v1\n` followed by the canonical JSON defined by `invoice()` in [src/protocol.js](src/protocol.js). The latter 32-byte digest is the transaction's `MEMO_HASH`. It commits to the invoice ID, title, client label, file digest, total and ordered crew entries.
- Amounts are integer stroops. Each crew member gets the floor of their share. The first recipient gets any remaining stroops. The app rejects zero-value payments, invalid addresses and splits that do not total 100%.
- The verifier reads both the transaction and its operations from [Horizon](https://horizon-testnet.stellar.org/). It compares success, hash, source account, memo, operation count and each native payment's source, recipient and exact amount. The separate local file check compares the provided bytes with the invoiced digest. Imported status text is never trusted.
- Sample evidence in [assets/proof.json](assets/proof.json) was recorded at ledger **6503026**. [Stellar transaction documentation](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions).

## Build, test and verify

Use Node.js 24 or newer. The committed `index.html` is a standalone build for GitHub Pages. Source lives in `src/`. Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run verify
python -m http.server 8080 --bind 127.0.0.1
```

Open http://127.0.0.1:8080/. Use localhost or HTTPS for Web Crypto. Tests run offline. `npm run verify` needs Horizon and checks the sample file and receipt. You can also run `node verify.mjs my-receipt.json my-export.mp4`. To replace the sample after a Testnet reset, run `npm run seed` once and rebuild. This creates disposable accounts, submits test payments and replaces `assets/proof.json`. Update links to the new transaction if you publish a new sample.

## Boundaries and privacy

- This is a **Testnet prototype**. The disposable payer's secret is held in memory. Only public keys are kept for sample recipients. No private key is requested, stored in the project or included in a receipt. A ledger entry proves payment by an account, not a person's identity, authorship or legal approval.
- The video stays local. A 200 MB limit keeps in-memory hashing practical. Use short review exports in a browser-supported format. Re-encoding changes the bytes even if it looks identical.
- Shared URL fragments and receipt JSON are readable, unsigned invoice data. Confirm the expected invoice and addresses through a trusted channel. Use fictional names. Payments, addresses, amounts and the memo are public on Testnet. The browser stores up to 25 recent attempts locally. Clear site data to remove them.
- There is no cross-device duplicate protection. Review pending transactions before retrying. The prototype is limited to 5,000 test XLM per invoice, existing unmuxed recipient accounts and native payments. Production would require authenticated invoicing, wallet signing, duplicate protection and an independent review.

## Credits

Solo submission by RoamFilm. The project used AI-assisted development and testing. The included sample film was procedurally rendered for this demo. Demo narration and instrumental music were generated with Sound. Sample names and roles are fictional.

Code under the [MIT license](LICENSE). The embedded Stellar JavaScript SDK and DM Sans font retain their [respective licenses](THIRD-PARTY.txt).

