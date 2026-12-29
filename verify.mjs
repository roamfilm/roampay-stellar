import * as S from '@stellar/stellar-sdk'
import { readFile } from 'node:fs/promises'
import { protocol } from './src/protocol.js'
const P=protocol(S)
const proof=JSON.parse(await readFile(process.argv[2]||'assets/proof.json','utf8'))
if(await P.digest(await readFile(process.argv[3]||'assets/solstice.mp4'))!==proof.doc.file) throw Error('File mismatch')
const verified=await P.verify(proof)
console.log('Stellar Testnet / file, memo, payer and all payouts verified',verified.hash,verified.ledger)

