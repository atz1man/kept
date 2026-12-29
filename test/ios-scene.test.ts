import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The app has a scene, which the iOS 27 SDK refuses to launch without.
 *
 * It compiled and then stopped at launch, and CI's older Xcode saw neither.
 * The pieces are names in three files that nothing checks against each other
 * until the app runs: a wrong one is a black screen, not a build error.
 */
const read = (p: string) => readFileSync(p, 'utf8');
const plist = read('ios/App/App/Info.plist');
const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
const value = (key: string) => plist.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`))?.[1];

describe('the window scene', () => {
  it('names a delegate class that exists and is compiled into the app', () => {
    expect(plist).toContain('<key>UIApplicationSceneManifest</key>');
    const [module, name] = value('UISceneDelegateClassName')!.split('.');
    expect(module).toBe('$(PRODUCT_MODULE_NAME)');
    expect(read(`ios/App/App/${name}.swift`)).toMatch(new RegExp(`class ${name}: UIResponder, UIWindowSceneDelegate`));
    const phase = pbx.match(/\/\* Begin PBXSourcesBuildPhase section \*\/[\s\S]*?\/\* End PBXSourcesBuildPhase section \*\//)![0];
    const app = phase.split('isa = PBXSourcesBuildPhase').find((p) => p.includes('AppDelegate.swift in Sources'))!;
    expect(app).toContain(`${name}.swift in Sources`);
  });

  it('is made from a storyboard that exists and holds the Capacitor view', () => {
    const board = `ios/App/App/Base.lproj/${value('UISceneStoryboardFile')}.storyboard`;
    expect(existsSync(board)).toBe(true);
    expect(read(board)).toContain('customClass="CAPBridgeViewController"');
  });

  it('passes on a reminder that was tapped while the app was closed', () => {
    const scene = read('ios/App/App/SceneDelegate.swift');
    expect(scene).toContain('connectionOptions.notificationResponse');
    expect(scene).toContain('notificationRouter.userNotificationCenter(');
  });

  it('forwards no links, which is right only while the app has none', () => {
    expect(plist).not.toContain('CFBundleURLTypes');
    expect(read('ios/App/App/App.entitlements')).not.toContain('associated-domains');
    expect(read('package.json')).not.toContain('"@capacitor/app"');
  });
});
