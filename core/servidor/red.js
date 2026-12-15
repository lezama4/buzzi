import { isIPv4 } from 'node:net'

const interfazVirtual = /^(docker|br-|veth|virbr|tun|tap|wg|tailscale|vEthernet)/i

export function ipsLan(interfaces) {
  const direcciones = Object.entries(interfaces)
    .filter(([nombre]) => !interfazVirtual.test(nombre))
    .flatMap(([, red]) => red ?? [])
    .filter(({ address, family, internal }) =>
      (family === 'IPv4' || family === 4) && !internal && isIPv4(address) &&
      !address.startsWith('127.') && !address.startsWith('172.17.'))
    .map(({ address }) => address)
  return [...new Set(direcciones)]
}
