import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as S from '@stellar/stellar-sdk'
import { readFileSync } from 'node:fs'
import { protocol } from '../src/protocol.js'
import { walletAdapter } from '../src/wallet.js'
const P = protocol(S)
const sample = JSON.parse(readFileSync('assets/guarded.json'))
const { doc } = sample

// In-memory extension boundary. The production SDK performs all signing and verification.
function fixture() {
  const key = S.Keypair.random()
  const address = key.publicKey()
  const signer = P.localSigner(key)
  const options = { address, networkPassphrase: S.Networks.TESTNET }
  const api = {
    isConnected: async () => ({ isConnected: true }),
    requestAccess: async () => ({ address }),
    getNetwork: async () => ({ networkPassphrase: S.Networks.TESTNET }),
    getAddress: async () => ({ address }),
    disconnect: async () => ({}),
    signMessage: async (text, args) => {
      assert.deepEqual(args, options)
      return { signedMessage: await signer.signMessage(text), signerAddress: address }
    },
    signTransaction: async (xdr, args) => {
      assert.deepEqual(args, options)
      return { signedTxXdr: await signer.signTransaction(xdr), signerAddress: address }
    },
  }
  return { api, address, connect: walletAdapter(S, api).connect }
}
test('signed fixture matches original bytes, commitment and public marker', async () => {
  assert.deepEqual(P.invoice(doc), doc)
  assert.equal(await P.digest(readFileSync('assets/solstice.mp4')), doc.file)
  assert.equal(await P.commitment(doc), sample.memo)
  const race = JSON.parse(readFileSync('assets/guarded-race.json'))
  assert.equal(P.marker(doc), race.marker)
  assert.equal(race.committed, sample.hash)
  assert.notEqual(race.failed, race.committed)
})
test('issuer → foreign client wallet → exact signed envelope with one marker and every split', async () => {
  const creator = await fixture().connect()
  const client = await fixture().connect()
  const crew = [{ ...doc.crew[0], address: creator.address }, ...doc.crew.slice(1)]
  const issued = await P.issue({ ...doc, crew, stage: 'preview' }, creator)
  const received = P.invoice(JSON.parse(JSON.stringify(issued)))
  assert.equal(received.issuer, creator.address)
  const tx = await P.prepare(received, received.file, client.address, '4421')
  const signed = await P.authorize(tx, client)
  assert.equal(P.hex(signed.hash()), P.hex(tx.hash()))
  assert.equal(P.hex(signed.memo.value), await P.commitment(received))
  assert.equal(signed.operations[0].destination, P.marker(received))
  assert.equal(signed.operations[0].startingBalance, P.markerCost)
  assert.deepEqual(
    signed.operations.slice(1).map((o) => [o.destination, o.amount]),
    P.payouts(received).map((o) => [o.address, o.amount]),
  )
  assert.equal(signed.fee, '4000')
  assert.deepEqual(P.costs(received), { maxFee: '0.0004000', maxTotal: '121.0004000' })
})
test('different payers encounter the same guard even with different sequence numbers', async () => {
  const [a, b] = await Promise.all([
    P.prepare(doc, doc.file, fixture().address, '1'),
    P.prepare(doc, doc.file, fixture().address, '9'),
  ])
  assert.notEqual(P.hex(a.hash()), P.hex(b.hash()))
  assert.deepEqual(a.operations[0], b.operations[0])
  assert.equal(a.operations[0].type, 'createAccount')
  assert.notEqual(P.marker(await P.issue(doc)), P.marker(doc))
})
test('signature covers every financial and file term, signer class, ID and stage', () => {
  for (const delta of [
    { client: 'Other' },
    { id: 'RP-' + 'A'.repeat(32) },
    { total: '121.0000000' },
    { kind: 'demo' },
    { file: '1'.repeat(64) },
    { title: 'Updated' },
    { stage: 'preview' },
    { crew: [doc.crew[0], ...doc.crew.slice(1).reverse()] },
    { crew: doc.crew.map((c, i) => ({ ...c, share: [50, 30, 20][i] })) },
    { issuer: fixture().address },
    { signature: undefined },
    { more: 'extra' },
  ])
    assert.throws(() => P.invoice({ ...doc, ...delta }))
})
test('a different signer cannot claim to be the first recipient', async () => {
  await assert.rejects(P.issue(doc, await fixture().connect()), /first payout/)
  const tmp = await P.issue(doc)
  assert.equal(tmp.kind, 'demo')
  assert.throws(() => P.invoice({ ...tmp, kind: 'lead' }))
})
test('Testnet only, rejects missing extension or a rejected request', async () => {
  await assert.rejects(walletAdapter(S, undefined).connect(), /Varial/)
  const f = fixture()
  f.api.getNetwork = async () => ({ networkPassphrase: S.Networks.PUBLIC })
  await assert.rejects(f.connect(), /Mainnet/)
  f.api.requestAccess = async () => ({ error: { message: 'cancelled' } })
  await assert.rejects(f.connect(), /declined/)
})
test('network and account checked again around wallet requests', async () => {
  const f = fixture()
  const signer = await f.connect()
  f.api.getAddress = async () => ({ address: fixture().address })
  await assert.rejects(signer.signMessage('Invoice'), /account changed/)
  f.api.getAddress = async () => ({ address: signer.address })
  const orig = f.api.signMessage
  f.api.signMessage = async (...args) => {
    f.api.getNetwork = async () => ({ networkPassphrase: S.Networks.PUBLIC })
    return orig(...args)
  }
  await assert.rejects(signer.signMessage('Invoice'), /Mainnet/)
})
test('transaction body or returned signature must match approved transaction', async () => {
  const f = fixture()
  const signer = await f.connect()
  const unsigned = await P.prepare(doc, doc.file, f.address, '438')
  const other = await P.prepare(doc, doc.file, f.address, '439')
  f.api.signTransaction = async () => ({ signerAddress: f.address, signedTxXdr: other.toXDR() })
  await assert.rejects(P.authorize(unsigned, signer), /different transaction/)
  f.api.signTransaction = async () => ({ signerAddress: f.address, signedTxXdr: unsigned.toXDR() })
  await assert.rejects(P.authorize(unsigned, signer), /signature/)
  f.api.signTransaction = async () => ({
    signerAddress: fixture().address,
    signedTxXdr: unsigned.toXDR(),
  })
  await assert.rejects(P.authorize(unsigned, signer), /signer/)
})
test('receipt verifier requires exact marker, funding and all operations', async () => {
  const { hash, payer } = sample
  const tx = {
    hash,
    source_account: payer,
    successful: true,
    operation_count: 4,
    memo_type: 'hash',
    memo: Buffer.from(sample.memo, 'hex').toString('base64'),
    ledger: sample.ledger,
    created_at: sample.time,
    fee_charged: '400',
  }
  const fields = { source_account: payer, transaction_successful: true, transaction_hash: hash }
  const ops = [
    {
      ...fields,
      type: 'create_account',
      account: P.marker(doc),
      funder: payer,
      starting_balance: P.markerCost,
    },
    ...P.payouts(doc).map((c) => ({
      ...fields,
      type: 'payment',
      from: payer,
      to: c.address,
      amount: c.amount,
      asset_type: 'native',
    })),
  ]
  assert.deepEqual(await P.check(sample, tx, ops), sample)
  for (const change of [
    { funder: doc.issuer },
    { starting_balance: '2.0000000' },
    { account: payer },
    { type: 'payment' },
    { transaction_successful: false },
  ]) {
    await assert.rejects(P.check(sample, tx, [{ ...ops[0], ...change }, ...ops.slice(1)]), /marker/)
  }
  await assert.rejects(P.check(sample, tx, ops.slice(1)), /count/)
})
test('lookup failure does not silently allow a checkout', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
  const signer = await fixture().connect()
  await assert.rejects(P.pay(doc, doc.file, signer), /Cannot check/)
})
test('pre-existing account with no proving transaction cannot produce a receipt', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ _embedded: { records: [] } }))
  await assert.rejects(P.findPayment(doc), /Payment blocked/)
})
test('v1 is verification-only and file mismatch stops a new payment', async () => {
  const old = JSON.parse(readFileSync('assets/proof.json'))
  const { address } = fixture()
  await assert.rejects(P.prepare(old.doc, old.doc.file, address, '100'), /read-only/)
  await assert.rejects(P.prepare(doc, '0'.repeat(64), address, '100'), /File mismatch/)
})
