import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ipsLan } from '../../core/servidor/red.js'

const red = (address, family = 'IPv4', internal = false) => ({ address, family, internal })

test('enumera IPv4 de LAN sin interfaces virtuales, loopback ni duplicados', () => {
  const virtuales = Object.fromEntries(
    ['docker0', 'br-alfa', 'veth32', 'virbr0', 'tun0', 'tap0', 'wg0', 'tailscale0', 'vEthernet (WSL)']
      .map(nombre => [nombre, [red('192.168.3.8')]]),
  )
  assert.deepEqual(ipsLan({
    ...virtuales,
    lo: [red('127.0.0.1', 'IPv4', true)],
    wifi: [red('192.168.1.20'), red('fe80::a', 'IPv6')],
    eth0: [red('172.17.10.3'), red('172.18.1.7', 4), red('192.168.1.20')],
    vacia: undefined,
  }), ['192.168.1.20', '172.18.1.7'])
  assert.deepEqual(ipsLan({}), [])
})
