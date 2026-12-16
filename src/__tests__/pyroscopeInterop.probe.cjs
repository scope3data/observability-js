// Loads a compiled copy of the package (CJS or ESM) against the real
// @pyroscope/nodejs and reports which profilers init() started.
const { pathToFileURL } = require('node:url')
const { join } = require('node:path')

async function main() {
  const [mode, distDir, heap] = process.argv.slice(2)
  // The ESM and CJS builds of the package each load their own copy of
  // @pyroscope/nodejs, so patch the copy the build under test will use.
  const api =
    mode === 'esm'
      ? (await import('@pyroscope/nodejs')).default
      : require('@pyroscope/nodejs').default
  const started = []
  for (const name of ['start', 'startWallProfiling', 'startHeapProfiling']) {
    const original = api[name]
    api[name] = (...args) => {
      started.push(name)
      return original.apply(api, args)
    }
  }

  const errors = []
  console.error = (...args) => errors.push(args.map(String).join(' '))
  console.log = () => {}

  const { init } =
    mode === 'esm'
      ? await import(pathToFileURL(join(distDir, 'index.js')).href)
      : require(join(distDir, 'index.cjs'))

  init({
    serviceName: 'pyroscope-interop-probe',
    environment: 'development',
    sentry: { enabled: false },
    pyroscope: {
      enabled: true,
      heap: heap === 'true',
      serverAddress: 'http://127.0.0.1:9',
    },
  })

  process.stdout.write(
    `PYROSCOPE_RESULT ${JSON.stringify({ started, errors })}\n`,
  )
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
