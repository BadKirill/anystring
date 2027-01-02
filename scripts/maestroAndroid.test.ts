import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

describe('Android Maestro runner', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'maestro-test-'))
    writeFileSync(
      join(dir, 'adb'),
      `#!/bin/bash
case "$*" in
  *webviewupdate*)
    version=134.0.6998.135
    if [[ -f "$MAESTRO_RESULTS/args" ]]; then version="$TEST_FINAL_VERSION"; fi
    echo "Current WebView package (name, version): (com.google.android.webview, $version)" ;;
  *screencap*) echo 'image' ;;
  *logcat*) echo 'device log' ;;
  *cat*xml*) echo '<hierarchy />' ;;
esac
`,
      { mode: 0o755 },
    )
    writeFileSync(
      join(dir, 'maestro'),
      `#!/bin/bash
echo "$*" > "$MAESTRO_RESULTS/args"
exit "$TEST_EXIT"
`,
      { mode: 0o755 },
    )
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  function run(expected: string, code = 0, finalVersion = '134.0.6998.135') {
    return spawnSync('bash', ['scripts/maestro-android.sh'], {
      env: {
        ...process.env,
        PATH: dir + ':/usr/bin:/bin',
        ANDROID_SERIAL: 'emulator-5554',
        MAESTRO_RESULTS: dir,
        EXPECTED_WEBVIEW_MAJOR: expected,
        TEST_EXIT: String(code),
        TEST_FINAL_VERSION: finalVersion,
      },
      encoding: 'utf8',
    })
  }

  it('EC-android-webview rejects an unexpected WebView before running tests', () => {
    const result = run('159')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('134.0.6998.135')
    expect(existsSync(join(dir, 'args'))).toBe(false)
  })

  it('rejects a WebView update even if every Maestro flow passed', () => {
    const result = run('134', 0, '159.0.8154.107')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('159.0.8154.107')
    expect(existsSync(join(dir, 'args'))).toBe(true)
  })

  it('EC-android-diagnostics keeps the failing status and records the device state', () => {
    const result = run('134', 23)
    expect(result.status).toBe(23)
    for (const file of ['screen.png', 'hierarchy.xml', 'logcat.txt', 'webview.txt']) {
      expect(readFileSync(join(dir, file), 'utf8').trim()).not.toBe('')
    }
  })

  it('runs all Android flows on the requested device without failure captures on success', () => {
    expect(run('134').status).toBe(0)
    const args = readFileSync(join(dir, 'args'), 'utf8')
    expect(args).toContain('--device emulator-5554')
    for (const flow of [
      'permissions-allow',
      'permissions-deny',
      'reference-tap',
      'android-modes',
    ]) {
      expect(args).toContain(`.maestro/${flow}.yaml`)
    }
    expect(existsSync(join(dir, 'screen.png'))).toBe(false)
  })
})
