import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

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
