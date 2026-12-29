import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/**
 * Which iPhones the app builds for.
 *
 * Xcode 27 builds for iOS 15 and later. The project and every pod asked for
 * 13, and a build on a current Mac failed before it compiled a line, while CI,
 * on an older Xcode, went on passing. The number is in two files that Xcode
 * does not reconcile, so they are held to each other here.
 */
const FLOOR = 15;
const project = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8');
const podfile = readFileSync('ios/App/Podfile', 'utf8');

it('no target asks for an iOS that Xcode no longer builds for', () => {
  const targets = [...project.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].map((m) => Number(m[1]));
  expect(targets.length).toBeGreaterThan(4);
  expect(Math.min(...targets)).toBe(FLOOR);
});

it('the pods are raised to the same floor, past what their own podspecs ask for', () => {
  expect(podfile).toContain(`platform :ios, '${FLOOR}.0'`);
  const hook = podfile.slice(podfile.indexOf('post_install'));
  expect(hook).toContain(`config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${FLOOR}.0'`);
  // After Capacitor's own helper, which would otherwise have the last word.
  expect(hook.indexOf('assertDeploymentTarget(installer)')).toBeLessThan(hook.indexOf('build_configurations'));
});
