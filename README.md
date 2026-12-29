# RoamPay

**Approve the cut. Pay the crew.** A solo project by [RoamFilm](https://github.com/roamfilm) for Stellar Hacks · Full Orbit.

[Try the app](https://roamfilm.github.io/roampay-stellar/) · [Inspect a signed receipt](https://roamfilm.github.io/roampay-stellar/#proof) · [Watch the 81-second v2 demo](https://roamfilm.github.io/roampay-stellar/demo.html) · [Give feedback](https://roamfilm.github.io/roampay-stellar/feedback.html)

![A RoamPay invoice for one video and three creative collaborators](docs/invoice.jpg)

## The handoff

An editor sends a revision. The client still has the first export, the invoice says “final” and three people are waiting for payment. RoamPay ties a specific **review copy** or **final export** to an itemized invoice. A client checks their copy locally, reviews the recipients and signs a single Stellar Testnet transaction. The original invoice link can then recover the receipt on another device.

The first audience is small post-production teams that agree on their split up front. [Field notes and test plan](docs/field-notes.md) separate public accounts of the problem from independent product feedback. No adoption or customer metrics are claimed.

## Watch the walkthrough

[Play the captioned v2 demo](https://roamfilm.github.io/roampay-stellar/demo.html) or [open the 1080p MP4](https://roamfilm.github.io/roampay-stellar/docs/demo.mp4). The player lets you jump to the file check at 0:35, the two-payer test at 0:54 and the receipt at 1:10. The animation illustrates the Varial signing path. The recorded ledger test used disposable SDK accounts.

## Two payers, one settlement

Two disposable clients submitted independently signed transactions for **the same signed invoice**. Both were included in Testnet ledger **6503563**. Only one set of payouts settled. The [winning transaction](https://horizon-testnet.stellar.org/transactions/8cca43a3c17d26db25db51f18fd5123448c9eb47a3d631e51bc76ca4e2f3fbc0) created a marker account and paid the editor 72, the colorist 30 and the sound designer 18 test XLM. The [other transaction](https://horizon-testnet.stellar.org/transactions/f99f22f45aaf14d957d6174b0840f44a43973a543c18ebf76fed49a97a2da8fd) has `successful: false`. The destination of its first operation already existed. No second crew payout was applied.

| Evidence | How to check |
|---|---|
| [Signed receipt](assets/guarded.json) | Compare the SHA-256 fingerprint with [Solstice](assets/solstice.mp4), then verify the invoice signature and hash memo with `npm run verify`. |
| [Operations](https://horizon-testnet.stellar.org/transactions/8cca43a3c17d26db25db51f18fd5123448c9eb47a3d631e51bc76ca4e2f3fbc0/operations) | One `create_account` and three native payments. The crew received 120 test XLM, plus a separate 1 test XLM marker reserve and 0.00004 test XLM fee charged to the payer. |
| [Race record](assets/guarded-race.json) | Compare source accounts, memo, marker and recipient amounts on the two signed envelopes. A rejected attempt can still cost a network fee. |
| [Archived v1 receipt](assets/proof.json) | This archived v1 example from ledger 6503026 predates the wallet option and marker. The app still verifies this receipt. Old unsigned links cannot initiate payments. |

## Try it in two browsers

1. Open the [app](https://roamfilm.github.io/roampay-stellar/). It creates a fresh demo invoice. Choose **Share invoice** and copy the link before making a payment. The built-in clip is a six-second procedural animation.
2. Open the link in another browser. Select a different video and the pay button locks. Reload the sample link to reset it. With your own invoice, send the video separately and choose the exact same export on the client device.
3. Pay with the disposable Friendbot account or a funded Varial Testnet account. Read the maximum debit first. The 120 XLM sample reserves 1 additional test XLM in a marker account and caps the network fee at 0.0004 XLM. The maximum debit is 121.0004 **test** XLM.
4. Reopen the same link or select **Check for payment**. A successful transaction opens as a verified receipt. Export the JSON and import it in **Receipts** on another device. Check the video independently. A new invoice, including an edited copy, gets a new ID and can be paid separately.

If Friendbot is unavailable, [inspect the signed sample](https://roamfilm.github.io/roampay-stellar/#proof) without creating a transaction. Testnet funds have no monetary value. Ledger resets, history retention, network outages and insufficient reserves can affect live verification.

## Wallet signing

Use the desktop [Varial extension](https://docs.varialwallet.com/) (formerly Freighter) in Testnet mode with a funded single-key G account. This app has no mainnet endpoint, no seed field and no mobile WalletConnect integration.

- **Creator** — Connect wallet → New invoice → enter the project, stage and split → select **Sign as lead recipient**. This sets the first payout address to the connected key. Review the split and approve the [SEP-53 message](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0053.md). The signature covers the invoice ID, stage, client label, title, file digest, payout instructions and total.
- **Client** — Open the link separately. Select the issuer address and compare it with an address obtained directly from the editor. Connect a different Testnet account to pay. RoamPay checks the network and account before and after signing. It checks the signed transaction hash and signature before submitting.
- **Demo** — With no wallet, invoices use an explicitly labeled temporary key. The signed fixture above used a disposable SDK key belonging to the first recipient. A valid signature demonstrates key control. Human identity, legal approval and delivery of a later master require separate evidence.

## Build and reproduce

Use Node.js 24 or newer. The committed `index.html` is a standalone static build. The application runs over HTTPS or localhost. No access tokens or backend setup are required.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run verify
python -m http.server 8080 --bind 127.0.0.1
```

Open http://127.0.0.1:8080/. The 21 unit and integration checks in `npm test` run offline. `npm run verify` reads public Testnet history without signing or spending. An individual receipt can be checked with `node verify.mjs receipt.json video.mp4`.

| Optional command | What it checks |
| --- | --- |
| `npm run test:browser` | Isolated offline Chromium sessions, invoice creation, sharing, file mismatch, signature changes, fees, mobile layouts and wallet UI with a simulated extension. |
| `npm run test:live` | Also funds a disposable account, sends a Testnet payment and checks cross-browser recovery, receipt export/import and signer comparison. |
| `npm run race` | Creates fresh Testnet participants, submits competing payments, verifies one success and checks each destination balance. Temporary public proofs are ignored by Git. |

Browser tests use Chrome or Chromium. Set `CHROME_PATH` if the executable is outside the common install paths. The wallet boundary is tested with an adapter double and real SDK signatures. A user-approved session with an installed extension still needs manual verification. After a Testnet reset, `node seed.mjs --save` creates new v2 proof files. Rebuild and update the evidence links. Historical v1 proof can become unavailable.

## Implementation and limits

- [Protocol](src/protocol.js) uses integer stroops and whole percentages. A rounding remainder goes to the first address. Zero shares, duplicate recipients, self-payments and totals above 5,000 test XLM are rejected. One to five existing recipient accounts are supported.
- The client hashes video bytes locally. Each signed invoice has a random 128-bit ID. Canonical JSON includes the signed terms and signature. The transaction memo is the SHA-256 digest of `RoamPay/StellarTestnet/v2\n` followed by that JSON. Signatures use the Stellar SDK's built-in message functions. [Wallet adapter](src/wallet.js) uses the official Varial SDK.
- The first operation creates an account at a public G address derived from the domain-separated invoice ID. The remaining native XLM operations pay the crew. [Stellar atomicity](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions) and the [already-existing account rule](https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations) enforce at most one successful RoamPay settlement for an ID on that ledger. No contract or escrow is involved.
- A marker permanently ties up 1 test XLM until reset. This mechanism is deliberately limited to a Testnet demonstration. Someone with the ID can pre-create a marker and block payment. The verifier refuses to treat account existence as proof without checking the actual successful transaction, memo, payer, exact ordered amounts, operation types, sources and destinations. The guard does not prevent unrelated transfers, reissued invoices or a fresh ledger after reset.
- **Privacy** — Video never leaves the device through RoamPay. The browser reads up to 200 MB at once. Re-encoding changes the digest. Invoice links and JSON include readable billing data, addresses and file hashes. The chain exposes payments, amounts, addresses and the memo. Use fictional labels. Up to 25 attempts or recovered payments are kept locally. Clearing site data removes local history. No secrets are requested or saved. Feedback is voluntary and GitHub issues are public.

## Credits and licensing

Solo build by RoamFilm with substantial AI assistance in implementation, tests, design and the demonstration. Sound generated the English narration and instrumental score. Sample client and crew labels are fictional.

[MIT license](LICENSE) for the project code. Stellar SDK, Varial SDK, their bundled dependencies and DM Sans retain their [third-party notices](THIRD-PARTY.txt).
