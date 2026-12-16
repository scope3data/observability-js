import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const pyroscope = vi.hoisted(() => ({
  init: vi.fn(),
  start: vi.fn(),
  startWallProfiling: vi.fn(),
  startHeapProfiling: vi.fn(),
}))

vi.mock('@pyroscope/nodejs', () => ({ default: pyroscope }))

import { resolveConfig } from '../config'
import { init, resetForTesting } from '../provider'
import type { PyroscopeConfig } from '../types'

/**
 * `environment: 'development'` is neither a test nor a deployed environment, so
 * Sentry and OpenTelemetry stay off, and `pyroscope.enabled` is set explicitly
 * so the profilers are driven through the mocked module.
 */
function initWithPyroscope(overrides: PyroscopeConfig = {}): void {
  init({
    serviceName: 'pyroscope-test',
    environment: 'development',
    sentry: { enabled: false },
    pyroscope: { enabled: true, ...overrides },
  })
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
})

afterEach(() => {
  resetForTesting()
  vi.restoreAllMocks()
})

describe('Pyroscope profiler selection', () => {
  it('starts the wall and heap profilers by default', () => {
    initWithPyroscope()

    expect(pyroscope.init).toHaveBeenCalledTimes(1)
    expect(pyroscope.startWallProfiling).toHaveBeenCalledTimes(1)
    expect(pyroscope.startHeapProfiling).toHaveBeenCalledTimes(1)
  })

  it('skips the heap profiler when heap is false', () => {
    initWithPyroscope({ heap: false })

    expect(pyroscope.init).toHaveBeenCalledTimes(1)
    expect(pyroscope.startWallProfiling).toHaveBeenCalledTimes(1)
    expect(pyroscope.startHeapProfiling).not.toHaveBeenCalled()
  })

  it('skips the wall profiler when wall is false', () => {
    initWithPyroscope({ wall: false })

    expect(pyroscope.startWallProfiling).not.toHaveBeenCalled()
    expect(pyroscope.startHeapProfiling).toHaveBeenCalledTimes(1)
  })

  it('does not initialize Pyroscope when both profilers are off', () => {
    initWithPyroscope({ wall: false, heap: false })

    expect(pyroscope.init).not.toHaveBeenCalled()
    expect(pyroscope.startWallProfiling).not.toHaveBeenCalled()
    expect(pyroscope.startHeapProfiling).not.toHaveBeenCalled()
  })

  it('never calls the combined start(), which cannot skip a profiler', () => {
    initWithPyroscope({ heap: false })

    expect(pyroscope.start).not.toHaveBeenCalled()
  })

  it('starts nothing when Pyroscope is disabled, whatever wall and heap say', () => {
    initWithPyroscope({ enabled: false, wall: true, heap: true })

    expect(pyroscope.init).not.toHaveBeenCalled()
    expect(pyroscope.startWallProfiling).not.toHaveBeenCalled()
    expect(pyroscope.startHeapProfiling).not.toHaveBeenCalled()
  })

  it('keeps the existing wall and heap settings passed to Pyroscope', () => {
    initWithPyroscope({ heap: false })

    expect(pyroscope.init).toHaveBeenCalledWith(
      expect.objectContaining({
        wall: { collectCpuTime: true },
        heap: { samplingIntervalBytes: 512 * 1024 },
      }),
    )
  })
})

describe('Pyroscope wall and heap config resolution', () => {
  it('defaults both profilers to on', () => {
    const resolved = resolveConfig({ serviceName: 'test-service' })

    expect(resolved.pyroscope.wall).toBe(true)
    expect(resolved.pyroscope.heap).toBe(true)
  })

  it('resolves explicit values independently', () => {
    const resolved = resolveConfig({
      serviceName: 'test-service',
      pyroscope: { heap: false },
    })

    expect(resolved.pyroscope.wall).toBe(true)
    expect(resolved.pyroscope.heap).toBe(false)
  })
})
