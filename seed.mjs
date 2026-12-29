import * as S from '@stellar/stellar-sdk'
import { readFile, writeFile } from 'node:fs/promises'
import { protocol } from './src/protocol.js'
const P=protocol(S)
const source=S.Keypair.random()
const roles=['Editor','Colorist','Sound designer']
const crew=roles.map((name,i)=>({name,address:S.Keypair.random().publicKey(),share:[60,25,15][i]}))
const doc=P.invoice({version:1,id:'RP-'+P.hex(crypto.getRandomValues(new Uint8Array(4))).toUpperCase(),title:'Solstice / Final cut',client:'Northline Studio',file:await P.digest(await readFile('assets/solstice.mp4')),total:'120',crew})
console.log('Funding a disposable test payer')
await P.fund(source)
const init=await P.sign(source,crew.map(c=>S.Operation.createAccount({destination:c.address,startingBalance:'3'})))
await P.submit(init)
console.log('Three Testnet recipients created')
const paid=await P.pay(doc,doc.file,source,ref=>console.log('Testnet transaction',ref.hash))
await writeFile('pending.tmp',JSON.stringify(paid))
const proof=await P.verify(paid)
await writeFile('assets/proof.json',JSON.stringify(proof,null,2)+'\n')
console.log('Verified at ledger',proof.ledger)

