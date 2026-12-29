// Isolated browser tests against a private, loopback-only copy of the build.
import { chromium } from 'playwright-core'
import { readFileSync as read, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { once } from 'node:events'
const live = process.argv.includes('--live')
const capture = process.env.ROAMPAY_SHOTS
const executablePath =
  process.env.CHROME_PATH ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find(existsSync)
if (!executablePath) throw Error('Set CHROME_PATH to the path of a Chrome or Chromium executable.')
const html = read('index.html')
const sample = read('assets/solstice.mp4')
const proof = JSON.parse(read('assets/guarded.json'))
const server = createServer((req, res) => {
  if (req.url === '/docs/logo.png') {
    res.setHeader('Content-Type', 'image/png')
    res.end(read('docs/logo.png'))
    return
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(
    req.url === '/feedback.html' && existsSync('feedback.html') ? read('feedback.html') : html,
  )
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/'
let browser
const errors = []
try {
  browser = await chromium.launch({ headless: true, executablePath })
  async function open(link = url, width = 1440) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } })
    page.setDefaultTimeout(live ? 80000 : 9000)
    page.on('pageerror', (e) => errors.push(e.message))
    if (!live)
      await page.route('https://**', (route) =>
        route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }),
      )
    await page.goto(link)
    await page.waitForSelector('#app h1')
    const title = await page.locator('h1').textContent()
    if (title === 'Cannot open invoice' && link === url)
      throw Error('Startup failed ' + JSON.stringify(errors))
    return page
  }
  async function shot(page, name) {
    await page.evaluate(() => document.fonts.ready)
    if (capture && (await page.locator('#player').count())) {
      await page.waitForFunction(() => document.querySelector('#player').readyState >= 2)
      await page.evaluate(() => {
        document.querySelector('#player').controls = false
      })
    }
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      'overflow ' + name,
    )
    if (capture)
      await page.screenshot({
        path: capture + '/' + name + '.jpg',
        quality: 91,
        fullPage: true,
        animations: 'disabled',
      })
  }
  const by = (p, name) => p.locator('[data-do="' + name + '"]')
  const editor = await open()
  await editor.waitForSelector('.finger.ok')
  await shot(editor, 'invoice')
  for (const width of [320, 375, 390, 768, 820, 1024]) {
    await editor.setViewportSize({ width, height: 850 })
    await shot(editor, 'width-' + width)
  }
  await editor.setViewportSize({ width: 1366, height: 960 })
  await by(editor, 'create').click()
  await editor.fill('#title', 'Studio & crew <cut 02>')
  await editor.fill('#client', 'Demo client')
  await editor.selectOption('#stage', 'preview')
  const alternate = Buffer.from(sample)
  alternate[alternate.length - 2] ^= 1
  const custom = { name: 'review.mp4', mimeType: 'video/mp4', buffer: alternate }
  await editor.setInputFiles('#exportFile', custom)
  await editor.fill('#amount', '12.70')
  await editor.locator('#editor button[type=submit]').click()
  await editor.waitForSelector('dialog:not([open])', { state: 'attached' })
  await editor.waitForSelector('h1:text("Studio & crew")')
  assert.equal(await editor.locator('h1').textContent(), 'Studio & crew <cut 02>')
  await by(editor, 'share').click()
  const link = await editor.inputValue('#link')
  assert(!link.includes('data:video') && link.length < 4000)
  const raw = JSON.parse(Buffer.from(link.split('#invoice=')[1], 'base64url').toString())
  assert.equal(raw.stage, 'preview')
  assert.equal(raw.total, '12.7000000')
  assert.equal(raw.kind, 'demo')
  const encode = (d) => url + '#invoice=' + Buffer.from(JSON.stringify(d)).toString('base64url')
  const broken = await open(encode({ ...raw, client: 'Other' }))
  assert.equal(await broken.locator('h1').textContent(), 'Cannot open invoice')
  assert.equal(await by(broken, 'pay').count(), 0)
  await broken.close()
  const client = await open(link, 390)
  await client.waitForFunction(() => !busy)
  assert(await by(client, 'pay').isDisabled())
  await client.setInputFiles('#pick', 'assets/solstice.mp4')
  await client.waitForSelector('.finger.bad')
  assert(await by(client, 'pay').isDisabled())
  await client.setInputFiles('#pick', custom)
  await client.waitForSelector('.finger.ok')
  assert(await by(client, 'pay').isEnabled())
  await by(client, 'pay').click()
  await client.waitForSelector('.cost')
  assert.match(await client.locator('.cost').innerText(), /13\.7004 test XLM/)
  await shot(client, 'confirm')
  console.log(
    'Responsive layouts, authoring, signed URL, altered link rejection, local file gate and fee review passed',
  )
  if (live) {
    await by(client, 'confirm').click()
    await client.waitForSelector('.pill.good')
    const txHash = await client.evaluate(() => receipt.hash)
    const second = await open(link)
    await second.waitForSelector('.pill.good')
    assert.equal(await by(second, 'pay').count(), 0)
    assert.equal(await second.evaluate(() => receipt.hash), txHash)
    assert.equal(
      await second.locator('.finger.ok').count(),
      0,
      'Another device should not have the custom file',
    )
    await second.setInputFiles('#pick', custom)
    await second.waitForSelector('.finger.ok')
    const [download] = await Promise.all([
      second.waitForEvent('download'),
      by(second, 'export').click(),
    ])
    const ref = read(await download.path())
    assert.equal(JSON.parse(ref).hash, txHash)
    const third = await open(url, 390)
    await by(third, 'history').click()
    await third.setInputFiles('#import', {
      name: 'receipt.json',
      mimeType: 'application/json',
      buffer: ref,
    })
    await third.waitForSelector('.pill.good')
    assert.equal(await third.evaluate(() => receipt.hash), txHash)
    const signed = await open(encode(proof.doc))
    await signed.waitForSelector('.pill.good')
    await shot(signed, 'signed-receipt')
    const deepLink = await open(url + '#proof')
    await deepLink.waitForSelector('.pill.good')
    assert.equal(await deepLink.evaluate(() => receipt.hash), proof.hash)
    await by(signed, 'issuer').click()
    await signed.fill('#known', proof.doc.issuer)
    assert.match(await signed.locator('#compared').innerText(), /Exact signer/)
    console.log(
      'Live Testnet payment, second-device recovery, JSON export/import, independent file check and signed lead match passed',
      txHash,
    )
  }
  // Test-only extension boundary. No hooks, accounts or secrets ship in the build.
  const walletPage = await open()
  await walletPage.evaluate(() => {
    const mock = P.localSigner()
    const who = async () => ({ address: mock.address })
    wallet.connect = walletAdapter(StellarSdk, {
      isConnected: async () => ({ isConnected: true }),
      requestAccess: who,
      getAddress: who,
      getNetwork: async () => ({ networkPassphrase: StellarSdk.Networks.TESTNET }),
      signMessage: async (text) => ({
        signedMessage: await mock.signMessage(text),
        signerAddress: mock.address,
      }),
    }).connect
    wallet.disconnect = async () => {}
  })
  await by(walletPage, 'wallet').click()
  await by(walletPage, 'connect').click()
  await by(walletPage, 'edit').click()
  await walletPage.check('#asLead')
  await walletPage.locator('#editor button[type=submit]').click()
  await walletPage.waitForSelector('.issuer strong:text("Lead signature valid")')
  assert(
    await walletPage.evaluate(
      () => doc.crew[0].address === connected.address && doc.issuer === connected.address,
    ),
  )
  await by(walletPage, 'wallet').click()
  await by(walletPage, 'disconnect').click()
  await walletPage.waitForFunction(() => !connected && !busy)
  console.log(
    'Browser wallet boundary, signing as lead and disconnect passed using a simulated extension',
  )
  if (existsSync('feedback.html')) {
    const feedback = await open(url + 'feedback.html', 375)
    await shot(feedback, 'feedback')
    assert(await feedback.locator('form').count())
    assert(await feedback.locator('#review').isDisabled())
    await feedback.check('#public')
    assert(await feedback.locator('#review').isEnabled())
    await feedback.uncheck('#public')
    assert(await feedback.locator('#review').isDisabled())
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.close()
}
