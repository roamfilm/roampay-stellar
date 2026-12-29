import * as S from '@stellar/stellar-sdk'
import { readFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { protocol } from './src/protocol.js'
const P = protocol(S)
const load = async (path) => JSON.parse(await readFile(path, 'utf8'))
const sample = await P.digest(await readFile(process.argv[3] || 'assets/solstice.mp4'))
async function verify(path) {
  const proof = await load(path)
  assert.equal(sample, proof.doc.file, 'File mismatch')
  const verified = await P.verify(proof)
  if (verified.doc.version === 2) {
    assert.deepEqual(await P.findPayment(verified.doc), verified, 'Cross-device recovery differs')
  }
  console.log(
    'Stellar Testnet / file, memo, payer and all payouts verified',
    verified.hash,
    verified.ledger,
  )
  return verified
}
if (process.argv[2]) {
  await verify(process.argv[2])
} else {
  const paid = await verify('assets/guarded.json')
  const race = await load('assets/guarded-race.json')
  assert.equal(race.invoice, paid.doc.id)
  assert.equal(race.committed, paid.hash)
  assert.equal(race.marker, P.marker(paid.doc))
  assert.match(race.failed, /^[a-f0-9]{64}$/)
  const rejected = await P.read(P.base + '/transactions/' + race.failed)
  assert.equal(rejected.successful, false)
  assert.equal(rejected.hash, race.failed)
  assert.notEqual(rejected.source_account, paid.payer)
  const outcome = S.xdr.TransactionResult.fromXDR(rejected.result_xdr, 'base64').result
  assert.equal(outcome.type, 'txFailed')
  assert.equal(outcome.results[0].tr.createAccountResult.type, 'createAccountAlreadyExist')
  const signed = S.TransactionBuilder.fromXDR(rejected.envelope_xdr, S.Networks.TESTNET)
  assert.equal(P.hex(signed.hash()), race.failed)
  assert.equal(P.hex(signed.memo.value), paid.memo)
  assert.equal(signed.operations[0].type, 'createAccount')
  assert.equal(signed.operations[0].destination, race.marker)
  assert.equal(signed.operations[0].startingBalance, P.markerCost)
  const crew = P.payouts(paid.doc)
  assert.equal(signed.operations.length, crew.length + 1)
  crew.forEach((c, i) => {
    const op = signed.operations[i + 1]
    assert.equal(op.type, 'payment')
    assert.equal(op.destination, c.address)
    assert.equal(op.amount, c.amount)
    assert(op.asset.isNative())
  })
  console.log(
    'Verified second payer and failed duplicate for the same invoice',
    race.failed,
    rejected.ledger,
  )
  await verify('assets/proof.json')
}
