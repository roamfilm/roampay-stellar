// Opt-in integration test. This only spends disposable Testnet funds.
import * as S from '@stellar/stellar-sdk'
import { readFile, writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { protocol } from './src/protocol.js'
const P = protocol(S)
const payer = S.Keypair.random()
const rival = S.Keypair.random()
const lead = S.Keypair.random()
const recipients = [lead, S.Keypair.random(), S.Keypair.random()]
const crew = ['Editor', 'Colorist', 'Sound designer'].map((name, i) => ({
  name,
  address: recipients[i].publicKey(),
  share: [60, 25, 15][i],
}))
const file = await P.digest(await readFile('assets/solstice.mp4'))
const doc = await P.issue(
  {
    title: 'Solstice / Final cut',
    client: 'Northline Studio',
    stage: 'final',
    file,
    total: '120',
    crew,
  },
  P.localSigner(lead),
)
console.log('Funding one temporary Testnet payer and four new test accounts')
await P.fund(payer)
const setup = await P.sign(
  payer,
  [rival, ...recipients].map((k, i) =>
    S.Operation.createAccount({
      destination: k.publicKey(),
      startingBalance: i === 0 ? '150' : '3',
    }),
  ),
)
await P.submit(setup)
assert.equal(await P.findPayment(doc), null)
const attempts = await Promise.all(
  [payer, rival].map(async (key) => {
    const signer = P.localSigner(key)
    const { sequence } = await P.read(P.base + '/accounts/' + signer.address)
    const tx = await P.authorize(await P.prepare(doc, file, signer.address, sequence), signer)
    return { tx, ref: { doc, hash: P.hex(tx.hash()), payer: signer.address } }
  }),
)
await writeFile('race.tmp', JSON.stringify(attempts.map((a) => a.ref)))
console.log('Two independently signed payments racing for', doc.id)
const results = await Promise.allSettled(attempts.map((a) => P.submit(a.tx)))
const wins = results.filter((r) => r.status === 'fulfilled')
const failures = results.filter((r) => r.status === 'rejected')
console.log(
  'Committed',
  wins.map((r) => r.value.hash),
  'Rejected',
  failures.map((r) => r.reason.message),
)
assert.equal(wins.length, 1)
assert.equal(failures.length, 1)
assert.match(failures[0].reason.message, /op_already_exist/)
const proof = await P.verify(attempts[results.indexOf(wins[0])].ref)
assert.deepEqual(await P.findPayment(doc), proof)
for (const c of P.payouts(doc)) {
  const account = await P.read(P.base + '/accounts/' + c.address)
  assert.equal(
    account.balances.find((b) => b.asset_type === 'native').balance,
    P.fixed(P.units(c.amount) + 30000000n),
  )
}
const evidence = {
  invoice: doc.id,
  committed: proof.hash,
  failed: attempts[results.indexOf(failures[0])].ref.hash,
  marker: P.marker(doc),
  result: failures[0].reason.message,
}
console.log(evidence, 'ledger', proof.ledger)
const out = process.argv.includes('--save') ? 'assets/guarded' : 'guarded.tmp'
await writeFile(out + '.json', JSON.stringify(proof, null, 2) + '\n')
await writeFile(out + '-race.json', JSON.stringify(evidence, null, 2) + '\n')
