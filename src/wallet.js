// The wallet owns the key. The only network we request or accept is Testnet.
export function walletAdapter(S, api) {
  const networkPassphrase = S.Networks.TESTNET
  const missing =
    'Open the HTTPS demo in a desktop browser with Varial (formerly Freighter) installed and unlocked, or choose the test account.'
  async function call(method, ...args) {
    if (!api?.[method]) throw Error(missing)
    const response = await api[method](...args)
    if (!response || response.error)
      throw Error('Wallet request declined or unavailable. Check your extension and try again.')
    return response
  }
  async function checkNetwork() {
    if ((await call('getNetwork')).networkPassphrase !== networkPassphrase)
      throw Error('Switch Varial to Stellar Testnet. Mainnet is disabled.')
  }
  async function connect() {
    if (!(await call('isConnected')).isConnected) throw Error(missing)
    const { address } = await call('requestAccess')
    if (!S.StrKey.isValidEd25519PublicKey(address))
      throw Error('Choose a single-key G account for Testnet.')
    await checkNetwork()
    const options = { networkPassphrase, address }
    async function current() {
      await checkNetwork()
      if ((await call('getAddress')).address !== address)
        throw Error('Wallet account changed. Reconnect before signing.')
    }
    async function sign(method, payload) {
      await current()
      const result = await call(method, payload, options)
      if (result.signerAddress !== address) throw Error('Unexpected wallet signer.')
      await current()
      return result
    }
    return {
      address,
      current,
      async signMessage(text) {
        const { signedMessage } = await sign('signMessage', text)
        if (signedMessage instanceof Uint8Array) return btoa(String.fromCharCode(...signedMessage))
        if (typeof signedMessage !== 'string') throw Error('No message signature returned.')
        return signedMessage
      },
      async signTransaction(xdr) {
        const { signedTxXdr } = await sign('signTransaction', xdr)
        if (!signedTxXdr) throw Error('Wallet did not sign.')
        return signedTxXdr
      },
    }
  }
  return {
    connect,
    disconnect: async () => {
      await call('disconnect')
    },
  }
}
