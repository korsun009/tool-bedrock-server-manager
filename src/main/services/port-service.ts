export function findAvailablePort(used: number[], start = 19132): number {
  const occupied = new Set(used)
  for (let port = start; port <= 65535; port += 1) if (!occupied.has(port)) return port
  throw new Error('NO_AVAILABLE_PORT')
}

export function validateUniquePorts(servers: Array<{ id: string; port: number; portV6: number }>): void {
  const owners = new Map<number, string>()
  for (const server of servers) {
    for (const port of [server.port, server.portV6]) {
      const owner = owners.get(port)
      if (owner && owner !== server.id) throw new Error(`PORT_CONFLICT:${port}`)
      owners.set(port, server.id)
    }
  }
}
