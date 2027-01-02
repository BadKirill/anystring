import { readFileSync } from 'node:fs'
import { matchesGlob, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

function source(path: string): string {
  return readFileSync(resolve(process.cwd(), path), 'utf8')
}

describe('iOS 27 scene launch configuration', () => {
  it('configures one app scene without creating a duplicate storyboard window', () => {
    const plist = source('ios/App/App/Info.plist')
    expect(plist).toMatch(
      /<key>UILaunchStoryboardName<\/key>\s*<string>LaunchScreen<\/string>/,
    )
    expect(plist).toContain('<key>UIApplicationSceneManifest</key>')
    expect(plist).toMatch(/<key>UIApplicationSupportsMultipleScenes<\/key>\s*<false\/>/)
    expect(plist).toContain('<key>UIWindowSceneSessionRoleApplication</key>')
    expect(plist).toMatch(
      /<key>UISceneDelegateClassName<\/key>\s*<string>\$\(PRODUCT_MODULE_NAME\)\.SceneDelegate<\/string>/,
    )
    expect(plist).not.toMatch(/<key>(UIMainStoryboardFile|UISceneStoryboardFile)<\/key>/)
  })

  it('compiles the delegate and connects the custom tuner bridge to its window', () => {
    const project = source('ios/App/App.xcodeproj/project.pbxproj')
    const sources = project.split('/* Begin PBXSourcesBuildPhase section */')[1]
    expect(sources.split('/* End PBXSourcesBuildPhase section */')[0]).toContain(
      'SceneDelegate.swift in Sources',
    )
    expect(source('ios/App/App/AppDelegate.swift')).toContain(
      'configuration.delegateClass = SceneDelegate.self',
    )
    const scene = source('ios/App/App/SceneDelegate.swift')
    expect(scene).toContain('UIWindow(windowScene: windowScene)')
    expect(scene).toContain('window.rootViewController = TunerBridgeViewController()')
    expect(scene).toContain('window.makeKeyAndVisible()')
    expect(scene).toContain('SceneDelegateProxy.shared.scene')
  })

  it('EC-speaker-bridge registers both capture and release with the iOS bridge', () => {
    const shell = source('ios/App/App/TunerBridgeViewController.swift')
    expect(shell).toContain('bridge.registerPluginInstance(AudioSessionPlugin())')
    const plugin = source('ios/App/App/AudioSession.swift')
    expect(plugin).toContain('jsName = "AudioSession"')
    for (const method of [
      'preferLoudspeaker',
      'releaseLoudspeaker',
      'setCaptureSuspended',
    ]) {
      expect(plugin).toContain(
        `CAPPluginMethod(name: "${method}", returnType: CAPPluginReturnPromise)`,
      )
      expect(plugin).toContain(`@objc func ${method}(`)
    }
    expect(plugin).toContain('setAllMediaPlaybackSuspended(suspended)')
    expect(plugin).not.toMatch(/\.set(?:Category|Active)\(/)
  })

  it('pins the npm and Swift packages to the same scene-capable Capacitor release', () => {
    const lock = JSON.parse(source('package-lock.json')) as {
      packages: Record<string, { version: string } | undefined>
    }
    const ios = lock.packages['node_modules/@capacitor/ios']?.version
    expect(ios).toBe('8.5.0')
    expect(lock.packages['node_modules/@capacitor/core']?.version).toBe(ios)
    expect(lock.packages['node_modules/@capacitor/cli']?.version).toBe(ios)
    expect(source('ios/App/CapApp-SPM/Package.swift')).toContain(
      `exact: "${String(ios)}"`,
    )
  })
})

describe('Fold regions by iOS SDK', () => {
  function fallbackSDKs(settings: string): string[] {
    const flags =
      /"SWIFT_ACTIVE_COMPILATION_CONDITIONS\[sdk=([\w.*]+)\]" = "\$\(inherited\) ANYSTRING_NO_DIVISION_REGIONS";/g
    return Array.from(settings.matchAll(flags), (match) => match[1])
  }

  it('EC-duo-sdk26 excludes the division API from both legacy builds and keeps it for 27.1', () => {
    const project = source('ios/App/App.xcodeproj/project.pbxproj')
    const targets = project
      .split('isa = XCBuildConfiguration;')
      .filter((section) =>
        section.includes('PRODUCT_BUNDLE_IDENTIFIER = com.badkirill.anystring;'),
      )
    expect(targets).toHaveLength(2)
    for (const target of targets) {
      const masks = fallbackSDKs(target)
      expect(target).not.toMatch(
        /SWIFT_ACTIVE_COMPILATION_CONDITIONS = [^;]*ANYSTRING_NO_DIVISION_REGIONS/,
      )
      for (const platform of ['iphoneos', 'iphonesimulator']) {
        const fallback = (version: string) =>
          masks.some((mask) => matchesGlob(platform + version, mask))
        expect(fallback('26.0')).toBe(true)
        expect(fallback('26.1')).toBe(true)
        expect(fallback('27.0')).toBe(true)
        expect(fallback('27.1')).toBe(false)
      }
    }
    const plugin = source('ios/App/App/FoldPlugin.swift')
    const conditional = plugin.split('#if ANYSTRING_NO_DIVISION_REGIONS').at(1) ?? ''
    const [legacy, current] = conditional.split('#endif')[0].split('#else')
    expect(legacy.trim()).toBe('return []')
    expect(current).toContain('#available(iOS 27.1, *)')
    expect(current).toContain('view.reservedRegions(kind: .division')
  })
})
