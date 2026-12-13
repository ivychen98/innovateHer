import { cp, mkdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve, extname, sep } from 'node:path'

const [, , mode] = process.argv
if (mode === 'build') {
  await mkdir('dist', { recursive: true })
  await Promise.all(['index.html', 'src'].map(file => cp(file, resolve('dist', file), { recursive: true })))
} else {
  const root = resolve(mode === 'preview' ? 'dist' : '.')
  const port = Number(process.env.PORT || (mode === 'preview' ? 4173 : 5173))
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }
  createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      const file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
      if (!file.startsWith(root + sep) || !/^\/(?:index\.html|src\/[\w-]+\.(?:js|css))$/.test(path === '/' ? '/index.html' : path)) {
        res.writeHead(404).end()
        return
      }
      const content = await readFile(file)
      res.writeHead(200, { 'Content-Type': types[extname(file)] + '; charset=utf-8', 'Cache-Control': mode === 'preview' ? 'no-cache' : 'no-store' }).end(content)
    } catch {
      res.writeHead(404).end()
    }
  }).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
}
