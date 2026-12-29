// This factory is shared verbatim by the browser, the CLI and tests.
export function protocol(S) {
  const base = 'https://horizon-testnet.stellar.org'
  const hex = (data) =>
    Array.from(new Uint8Array(data), (x) => x.toString(16).padStart(2, '0')).join('')
  const digest = async (data) => hex(await crypto.subtle.digest('SHA-256', data))
  const ensure = (ok, message) => {
    if (!ok) throw new Error(message)
  }
  const fixed = (n) =>
    (n / 10000000n).toString() + '.' + (n % 10000000n).toString().padStart(7, '0')
  function units(amount) {
    ensure(
      typeof amount === 'string' && /^(0|[1-9]\d{0,3})(\.\d{1,7})?$/.test(amount),
      'Use a positive amount with up to 7 decimal places.',
    )
    const [i, f = ''] = amount.split('.')
    const n = BigInt(i + f.padEnd(7, '0'))
    ensure(n > 0n && n <= 50000000000n, 'Choose a total above zero and up to 5,000 test XLM.')
    return n
  }
  function legacy(raw) {
    const field = (x, n) => {
      ensure(
        typeof x === 'string' &&
          x.trim().length &&
          x.length <= n &&
          !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(x),
        'Check the names and title.',
      )
      ensure(!/S[A-Z2-7]{55}/.test(x), 'Never use a secret key in an invoice.')
      return x.trim().normalize('NFC')
    }
    ensure(
      raw?.version === 1 && typeof raw.id === 'string' && /^RP-[A-F0-9]{8}$/.test(raw.id),
      'Unknown invoice format.',
    )
    ensure(
      typeof raw.file === 'string' && /^[0-9a-f]{64}$/.test(raw.file),
      'Missing file fingerprint.',
    )
    ensure(
      Array.isArray(raw.crew) && raw.crew.length >= 1 && raw.crew.length <= 5,
      'Add one to five recipients.',
    )
    const crew = raw.crew.map(({ name, address, share }) => {
      ensure(
        typeof address === 'string' && S.StrKey.isValidEd25519PublicKey(address),
        'Each recipient needs a valid public G address.',
      )
      ensure(
        Number.isInteger(share) && share >= 1 && share <= 100,
        'Enter whole percentages between 1 and 100.',
      )
      return { name: field(name, 25), address, share }
    })
    ensure(crew.reduce((s, r) => s + r.share, 0) === 100, 'Shares must total 100%.')
    ensure(
      new Set(crew.map((c) => c.address)).size === crew.length,
      'Use distinct recipient accounts.',
    )
    const doc = {
      version: 1,
      id: raw.id,
      title: field(raw.title, 60),
      client: field(raw.client, 40),
      file: raw.file,
      total: fixed(units(raw.total)),
      crew,
    }
    payouts(doc)
    return doc
  }
  function payouts(doc) {
    const n = units(doc.total)
    const cuts = doc.crew.map((c) => (n * BigInt(c.share)) / 100n)
    cuts[0] += n - cuts.reduce((a, b) => a + b, 0n)
    ensure(
      cuts.every((c) => c > 0n),
      'Each payout must be at least one stroop.',
    )
    return doc.crew.map((c, i) => ({ ...c, amount: fixed(cuts[i]) }))
  }
  // v2 commits to all terms, including the signing key and delivery stage.
  // The signature covers those terms, and the memo covers terms + signature.
  const bytes = (value) => new TextEncoder().encode(value)
  const encode64 = (data) => btoa(String.fromCharCode(...data))
  const decode64 = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
  const nonce = () => 'RP-' + hex(crypto.getRandomValues(new Uint8Array(16))).toUpperCase()
  function terms(raw) {
    const isV2 = raw?.version === 2
    ensure(
      isV2 && typeof raw.id === 'string' && /^RP-[0-9A-F]{32}$/.test(raw.id),
      'Invalid signed invoice ID.',
    )
    const { title, client, file, total, crew } = legacy({ ...raw, version: 1, id: 'RP-00000000' })
    ensure(['preview', 'final'].includes(raw.stage), 'Invalid delivery stage.')
    ensure(['demo', 'lead'].includes(raw.kind), 'Unknown invoice signer type.')
    ensure(
      typeof raw.issuer === 'string' && S.StrKey.isValidEd25519PublicKey(raw.issuer),
      'Invalid signer address.',
    )
    if (raw.kind === 'lead')
      ensure(raw.issuer === crew[0].address, 'The signer must match the first payout address.')
    return {
      version: 2,
      id: raw.id,
      title,
      client,
      file,
      total,
      crew,
      stage: raw.stage,
      kind: raw.kind,
      issuer: raw.issuer,
    }
  }
  function message(t) {
    const id = hex(S.hash(bytes(JSON.stringify(t))))
    return [
      'RoamPay | Stellar TESTNET | Issue invoice',
      t.id,
      t.stage === 'preview' ? 'Review copy' : 'Final export',
      t.total + ' test XLM to ' + t.crew.length + ' recipient(s)',
      'Invoice SHA-256 ' + id,
      'This signature does not authorize a payment.',
    ].join('\n')
  }
  function invoice(raw) {
    if (raw?.version === 1) return legacy(raw)
    const t = terms(raw)
    const sig = raw.signature
    ensure(
      typeof sig === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(sig),
      'Missing or invalid invoice signature.',
    )
    const data = decode64(sig)
    ensure(
      encode64(data) === sig && S.Keypair.fromPublicKey(t.issuer).verifyMessage(message(t), data),
      'Invoice signature failed. Request the original link.',
    )
    const doc = { ...t, signature: sig }
    const sameKeys = (a, b) =>
      Object.keys(a).length === Object.keys(b).length &&
      Object.keys(b).every((k) => Object.hasOwn(a, k))
    ensure(
      sameKeys(raw, doc) &&
        raw.crew.every((c, i) => sameKeys(c, doc.crew[i]) && c.name === doc.crew[i].name) &&
        raw.total === doc.total &&
        raw.client === doc.client &&
        raw.title === doc.title,
      'The original invoice fields changed.',
    )
    return doc
  }
  function localSigner(key = S.Keypair.random()) {
    return {
      address: key.publicKey(),
      signMessage: async (text) => encode64(key.signMessage(text)),
      signTransaction: async (xdr) => {
        const tx = S.TransactionBuilder.fromXDR(xdr, S.Networks.TESTNET)
        tx.sign(key)
        return tx.toXDR()
      },
    }
  }
  async function issue(draft, lead) {
    const signer = lead || localSigner()
    const t = terms({
      ...draft,
      version: 2,
      id: nonce(),
      stage: draft.stage || 'final',
      kind: lead ? 'lead' : 'demo',
      issuer: signer.address,
    })
    const signature = await signer.signMessage(message(t))
    return invoice({ ...t, signature })
  }
  const commitment = (raw) => {
    const doc = invoice(raw)
    return digest(bytes('RoamPay/StellarTestnet/v' + doc.version + '\n' + JSON.stringify(doc)))
  }
  const markerCost = '1.0000000'
  function marker(raw) {
    const doc = invoice(raw)
    ensure(doc.version === 2, 'Legacy invoices are read-only. Create a new invoice.')
    // This address has no known signing key. One Testnet lumen stays in reserve.
    return S.StrKey.encodeEd25519PublicKey(
      S.hash(bytes('RoamPay/one-payment/testnet/v2/' + doc.id)),
    )
  }
  function costs(doc) {
    const maxFee = 1000n * BigInt(doc.crew.length + 1)
    return { maxFee: fixed(maxFee), maxTotal: fixed(units(doc.total) + units(markerCost) + maxFee) }
  }
  async function read(url, options = {}) {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(35000),
      cache: 'no-store',
      ...options,
    })
    if (!res.ok) {
      let codes
      try {
        codes = (await res.json()).extras?.result_codes
      } catch {}
      const provider = url.startsWith(base) ? 'Horizon' : 'Friendbot'
      throw new Error(
        provider +
          ' responded ' +
          res.status +
          (codes ? ' · ' + [codes.transaction, ...(codes.operations || [])].join(' ') : '') +
          '. Check Testnet availability and the recipient accounts.',
      )
    }
    return res.json()
  }
  async function fund(key) {
    await read('https://friendbot.stellar.org/?addr=' + key.publicKey())
  }
  async function sign(key, ops, memo) {
    const a = key.publicKey()
    const { sequence } = await read(base + '/accounts/' + a)
    const builder = new S.TransactionBuilder(new S.Account(a, sequence), {
      fee: '1000',
      networkPassphrase: S.Networks.TESTNET,
    })
    for (const op of ops) builder.addOperation(op)
    if (memo) builder.addMemo(S.Memo.hash(memo))
    const tx = builder.setTimeout(120).build()
    tx.sign(key)
    return tx
  }
  async function submit(tx) {
    return read(base + '/transactions', {
      method: 'POST',
      body: new URLSearchParams({ tx: tx.toXDR() }),
    })
  }
  async function prepare(raw, file, address, sequence) {
    const doc = invoice(raw)
    ensure(file === doc.file, 'File mismatch. Choose the exact export.')
    ensure(!doc.crew.some((c) => c.address === address), 'Payer cannot be a recipient.')
    const guard = marker(doc)
    const builder = new S.TransactionBuilder(new S.Account(address, String(sequence)), {
      fee: '1000',
      networkPassphrase: S.Networks.TESTNET,
    })
    builder.addOperation(
      S.Operation.createAccount({ destination: guard, startingBalance: markerCost }),
    )
    for (const c of payouts(doc)) {
      builder.addOperation(
        S.Operation.payment({ destination: c.address, asset: S.Asset.native(), amount: c.amount }),
      )
    }
    return builder
      .addMemo(S.Memo.hash(await commitment(doc)))
      .setTimeout(180)
      .build()
  }
  async function authorize(tx, signer) {
    const original = hex(tx.hash())
    ensure(
      tx.source === signer.address && tx.networkPassphrase === S.Networks.TESTNET,
      'Wrong payer or network.',
    )
    const signed = S.TransactionBuilder.fromXDR(
      await signer.signTransaction(tx.toXDR()),
      S.Networks.TESTNET,
    )
    ensure(hex(signed.hash()) === original, 'Wallet returned a different transaction.')
    ensure(
      signed.signatures.length === 1 &&
        S.Keypair.fromPublicKey(signer.address).verify(
          signed.hash(),
          signed.signatures[0].signature.value,
        ),
      'Wallet signature does not match the payer.',
    )
    return signed
  }
  async function findPayment(raw) {
    const doc = invoice(raw)
    const url = base + '/accounts/' + marker(doc)
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), cache: 'no-store' })
    if (res.status === 404) return null
    ensure(res.ok, 'Cannot check invoice status. Try again before paying.')
    const list = await read(url + '/transactions?order=asc&limit=1')
    const tx = list._embedded.records[0]
    ensure(tx, 'Invoice marker exists but its history is unavailable. Payment blocked.')
    return verify({ doc, hash: tx.hash, payer: tx.source_account })
  }
  async function pay(raw, file, signer, onSigned = () => {}) {
    const doc = invoice(raw)
    ensure(file === doc.file, 'File mismatch. Choose the exact export.')
    if (typeof signer.publicKey === 'function') signer = localSigner(signer)
    ensure(!doc.crew.some((c) => c.address === signer.address), 'Payer cannot be a recipient.')
    ensure(!(await findPayment(doc)), 'Already paid. Open the existing receipt.')
    const { sequence } = await read(base + '/accounts/' + signer.address)
    const tx = await authorize(await prepare(doc, file, signer.address, sequence), signer)
    const ref = { doc, hash: hex(tx.hash()), payer: signer.address }
    onSigned(ref)
    const result = await submit(tx)
    ensure(
      result.hash === ref.hash && result.successful === true,
      'Transaction unconfirmed. Check the receipt before retrying.',
    )
    return ref
  }
  async function check(ref, tx, ops) {
    const doc = invoice(ref.doc)
    ensure(
      /^[0-9a-f]{64}$/.test(ref.hash) &&
        tx.hash === ref.hash &&
        tx.successful === true &&
        !tx.fee_bump_transaction,
      'Transaction missing or unsuccessful.',
    )
    ensure(
      S.StrKey.isValidEd25519PublicKey(ref.payer) &&
        tx.source_account === ref.payer &&
        !tx.source_account_muxed,
      'Payer mismatch.',
    )
    const memo = await commitment(doc)
    ensure(
      tx.memo_type === 'hash' &&
        tx.memo === btoa(String.fromCharCode(...memo.match(/../g).map((x) => parseInt(x, 16)))),
      'Invoice fingerprint mismatch.',
    )
    const crew = payouts(doc)
    const offset = doc.version === 2 ? 1 : 0
    ensure(
      tx.operation_count === crew.length + offset && ops.length === crew.length + offset,
      'Unexpected operation count.',
    )
    if (offset) {
      const guard = ops[0]
      ensure(
        guard.transaction_hash === ref.hash &&
          guard.transaction_successful === true &&
          guard.type === 'create_account' &&
          guard.source_account === ref.payer &&
          guard.funder === ref.payer &&
          !guard.funder_muxed &&
          guard.account === marker(doc) &&
          guard.starting_balance === markerCost,
        'Invalid payment marker.',
      )
    }
    for (const [i, c] of crew.entries()) {
      const op = ops[i + offset]
      ensure(
        op.transaction_hash === ref.hash &&
          op.transaction_successful === true &&
          op.type === 'payment' &&
          op.asset_type === 'native' &&
          op.source_account === ref.payer &&
          op.from === ref.payer &&
          !op.from_muxed &&
          !op.to_muxed &&
          op.to === c.address &&
          op.amount === c.amount &&
          op.to !== ref.payer,
        'Payment ' + (i + 1) + ' does not match the invoice.',
      )
    }
    return {
      doc,
      hash: ref.hash,
      payer: ref.payer,
      ledger: tx.ledger,
      time: tx.created_at,
      fee: fixed(BigInt(tx.fee_charged)),
      memo,
    }
  }
  async function verify(ref) {
    ensure(
      typeof ref.hash === 'string' && /^[0-9a-f]{64}$/.test(ref.hash),
      'Invalid transaction ID.',
    )
    const url = base + '/transactions/' + ref.hash
    const [tx, ops] = await Promise.all([read(url), read(url + '/operations?order=asc&limit=10')])
    return check(ref, tx, ops._embedded.records)
  }
  return {
    issue,
    localSigner,
    marker,
    markerCost,
    costs,
    prepare,
    authorize,
    findPayment,
    base,
    hex,
    digest,
    units,
    fixed,
    invoice,
    payouts,
    commitment,
    read,
    fund,
    sign,
    submit,
    pay,
    check,
    verify,
  }
}
