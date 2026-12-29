import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as S from '@stellar/stellar-sdk'
import { protocol } from '../src/protocol.js'
const P = protocol(S)
const ref = JSON.parse(readFileSync('assets/proof.json'))
const { doc, hash, payer } = ref
test('sample binds the exact MP4 and memo', async () => {
  const clip = readFileSync('assets/solstice.mp4')
  assert.equal(await P.digest(clip), doc.file)
  assert.equal(await P.commitment(doc), ref.memo)
  clip[300] ^= 1
  assert.notEqual(await P.digest(clip), doc.file)
})
test('canonicalization and positive integer stroop amounts', () => {
  assert.deepEqual(P.invoice({ ...doc, total: '120', extra: true }), doc)
  for (const invalid of ['1e2', '0', '-1', '0.00000001', '5001', 'NaN', '1.23456789', 125])
    assert.throws(() => P.units(invalid))
  assert.equal(P.fixed(P.units('0.0000001')), '0.0000001')
})
test('fractional remainder belongs to first recipient and no value is lost', () => {
  for (let n = 10n; n < 5000n; n += 13n) {
    const rows = P.payouts({ ...doc, total: P.fixed(n) })
    assert.equal(
      rows.reduce((s, c) => s + P.units(c.amount), 0n),
      n,
    )
    assert.equal(P.units(rows[1].amount), (n * 25n) / 100n)
  }
  assert.throws(() => P.invoice({ ...doc, total: '0.0000001' }))
})
test('reject duplicate, invalid, private or misweighted recipients', () => {
  for (const update of [
    { share: 59 },
    { share: 60.25 },
    { address: doc.crew[1].address },
    { address: 'BAD' },
    { address: S.Keypair.random().secret() },
  ]) {
    assert.throws(() =>
      P.invoice({ ...doc, crew: [{ ...doc.crew[0], ...update }, ...doc.crew.slice(1)] }),
    )
  }
  assert.throws(() => P.invoice({ ...doc, title: S.Keypair.random().secret() }))
})
test('changed client, ID, file, total, address or order changes the memo', async () => {
  for (const delta of [
    { client: 'Other' },
    { id: 'RP-ACED0000' },
    { file: 'a'.repeat(64) },
    { total: '120.1' },
    { crew: [...doc.crew].reverse() },
    { crew: [{ ...doc.crew[0], address: payer }, ...doc.crew.slice(1)] },
  ]) {
    assert.notEqual(await P.commitment({ ...doc, ...delta }), ref.memo)
  }
})
const tx = {
  hash,
  successful: true,
  source_account: payer,
  memo_type: 'hash',
  memo: Buffer.from(ref.memo, 'hex').toString('base64'),
  operation_count: 3,
  ledger: ref.ledger,
  fee_charged: 300,
  created_at: ref.time,
}
const ops = P.payouts(doc).map((c) => ({
  type: 'payment',
  transaction_hash: hash,
  transaction_successful: true,
  asset_type: 'native',
  source_account: payer,
  from: payer,
  to: c.address,
  amount: c.amount,
}))
test('valid receipt reconstructed from matching Horizon fields', async () => {
  assert.deepEqual(await P.check(ref, tx, ops), ref)
})
test('reject swapped transaction, memo, payer and failed transaction', async () => {
  for (const delta of [
    { hash: 'a'.repeat(64) },
    { memo: '?' },
    { memo_type: 'text' },
    { operation_count: 2 },
    { source_account: doc.crew[0].address },
    { successful: false },
  ]) {
    await assert.rejects(P.check(ref, { ...tx, ...delta }, ops))
  }
})
test('reject wrong asset, amount, destination, operation type, extra or missing payments', async () => {
  for (const delta of [
    { asset_type: 'credit_alphanum4' },
    { to: payer },
    { from: doc.crew[0].address },
    { amount: '1.0000000' },
    { type: 'create_account' },
    { transaction_successful: false },
    { transaction_hash: 'a'.repeat(64) },
  ]) {
    await assert.rejects(P.check(ref, tx, [{ ...ops[0], ...delta }, ...ops.slice(1)]))
  }
  await assert.rejects(P.check(ref, tx, ops.slice(1)))
  await assert.rejects(P.check(ref, tx, [...ops, ops[0]]))
})
test('wrong export and self-payment blocked before funding or submitting', async () => {
  await assert.rejects(P.pay(doc, 'b'.repeat(64), null), /File mismatch/)
  await assert.rejects(
    P.pay(doc, doc.file, { publicKey: () => doc.crew[0].address }),
    /Payer cannot/,
  )
})
