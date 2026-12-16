import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const projectRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const probe = resolve(
  fileURLToPath(new URL('./pyroscopeInterop.probe.cjs', import.meta.url)),
)
// Built under node_modules so the compiled package resolves its dependencies,
// and apart from dist/ so it cannot race other tests that rebuild that.
const distDir = resolve(projectRoot, 'node_modules/.cache/pyroscope-interop')

function runProbe(mode: 'cjs' | 'esm', heap: boolean) {
  const output = execFileSync(
    process.execPath,
    [probe, mode, distDir, String(heap)],
    { cwd: projectRoot, encoding: 'utf8', timeout: 30_000 },
  )
  const line = output
    .split('\n')
    .find((candidate) => candidate.startsWith('PYROSCOPE_RESULT '))
  if (!line) throw new Error(output)
  return JSON.parse(line.slice('PYROSCOPE_RESULT '.length)) as {
    started: string[]
    errors: string[]
  }
}

/**
 * The mocked tests in pyroscope.test.ts hand init() an API object with every
 * method on it. The real `@pyroscope/nodejs` does not look like that from a CJS
 * build, so these run the compiled package against the real module.
 */
describe('compiled package against the real @pyroscope/nodejs', () => {
  beforeAll(() => {
    rmSync(distDir, { recursive: true, force: true })
    mkdirSync(distDir, { recursive: true })
    writeFileSync(`${distDir}/package.json`, '{"type":"module"}')
    execFileSync('npx', ['tsup', '--out-dir', distDir], {
      cwd: projectRoot,
      stdio: 'pipe',
      timeout: 60_000,
    })
  }, 65_000)

  afterAll(() => {
    rmSync(distDir, { recursive: true, force: true })
  })

  it.each(['cjs', 'esm'] as const)(
    'starts only the wall profiler when heap is false (%s build)',
    (mode) => {
      const result = runProbe(mode, false)

      expect(result.errors).toEqual([])
      expect(result.started).toEqual(['startWallProfiling'])
    },
    40_000,
  )

  it.each(['cjs', 'esm'] as const)(
    'starts both profilers by default (%s build)',
    (mode) => {
      const result = runProbe(mode, true)

      expect(result.errors).toEqual([])
      expect(result.started).toEqual([
        'startWallProfiling',
        'startHeapProfiling',
      ])
    },
    40_000,
  )
})
