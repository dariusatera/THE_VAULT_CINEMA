import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGpuRenderer, resolveQualityConfig } from './gpuProfile';

test('classifyGpuRenderer detects Intel UHD and integrated GPUs into eco tier', () => {
  const uhd620 = classifyGpuRenderer('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0)');
  assert.equal(uhd620.isSoftwareGl, false);
  assert.equal(uhd620.isIntegratedGpu, true);
  assert.equal(uhd620.recommendedTier, 'eco');

  const uhd770 = classifyGpuRenderer('Mesa Intel(R) UHD Graphics 770 (ADL-S GT1)');
  assert.equal(uhd770.isIntegratedGpu, true);
  assert.equal(uhd770.recommendedTier, 'eco');

  const iris = classifyGpuRenderer('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)');
  assert.equal(iris.isIntegratedGpu, true);
  assert.equal(iris.recommendedTier, 'eco');
});

test('classifyGpuRenderer detects software WebGL and discrete GPUs accurately', () => {
  const swift = classifyGpuRenderer('Google SwiftShader');
  assert.equal(swift.isSoftwareGl, true);
  assert.equal(swift.recommendedTier, 'software');

  const rtx = classifyGpuRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)');
  assert.equal(rtx.isSoftwareGl, false);
  assert.equal(rtx.isIntegratedGpu, false);
  assert.equal(rtx.recommendedTier, 'high');
});

test('resolveQualityConfig tunes Intel UHD eco settings for low bandwidth and fill-rate', () => {
  const uhd = classifyGpuRenderer('Intel(R) UHD Graphics 630');
  const autoCfg = resolveQualityConfig('auto', uhd);
  assert.equal(autoCfg.tier, 'eco');
  assert.equal(autoCfg.maxPixelRatio, 1.0);
  assert.equal(autoCfg.shadowsEnabled, false);
  assert.equal(autoCfg.dualVolumetricCone, false);
  assert.ok(autoCfg.bloomScale <= 0.4);
  assert.equal(autoCfg.textureSize, 256);

  // User override to high still works on real GPU
  const manualHigh = resolveQualityConfig('high', uhd);
  assert.equal(manualHigh.tier, 'high');
  assert.equal(manualHigh.shadowsEnabled, true);

  // Software WebGL stays locked to software-safe path regardless of preset
  const sw = classifyGpuRenderer('Google SwiftShader');
  const swCfg = resolveQualityConfig('high', sw);
  assert.equal(swCfg.tier, 'software');
  assert.equal(swCfg.shadowsEnabled, false);
});
