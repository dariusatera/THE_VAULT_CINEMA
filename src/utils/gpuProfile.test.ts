import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGpuRenderer, resolveQualityConfig } from './gpuProfile';

test('classifyGpuRenderer detects MediaTek Helio G99 (Mali-G57 MC2) into mobile tier', () => {
  const g99 = classifyGpuRenderer('Mali-G57 MC2');
  assert.equal(g99.isSoftwareGl, false);
  assert.equal(g99.isMobileGpu, true);
  assert.equal(g99.recommendedTier, 'mobile');

  const g99Angle = classifyGpuRenderer('ANGLE (ARM, Mali-G57 MC2, OpenGL ES 3.2)');
  assert.equal(g99Angle.isMobileGpu, true);
  assert.equal(g99Angle.recommendedTier, 'mobile');

  const cfg = resolveQualityConfig('auto', g99);
  assert.equal(cfg.tier, 'mobile');
  assert.equal(cfg.maxPixelRatio, 0.9);
  assert.equal(cfg.minDrsScale, 0.62);
  assert.equal(cfg.textureSize, 512);
  assert.equal(cfg.bloomDefaultEnabled, false);
  assert.equal(cfg.shadowsEnabled, false);
  assert.equal(cfg.dustCount, 160);
});

test('classifyGpuRenderer detects Intel UHD and integrated GPUs into eco Max 60 FPS tier', () => {
  const uhd620 = classifyGpuRenderer('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0)');
  assert.equal(uhd620.isSoftwareGl, false);
  assert.equal(uhd620.isIntegratedGpu, true);
  assert.equal(uhd620.recommendedTier, 'eco');

  const cfgUhd = resolveQualityConfig('auto', uhd620);
  assert.equal(cfgUhd.tier, 'eco');
  assert.equal(cfgUhd.textureSize, 512);
  assert.equal(cfgUhd.shadowsEnabled, true);
  assert.equal(cfgUhd.shadowMapSize, 1024);
  assert.equal(cfgUhd.dualVolumetricCone, true);
  assert.equal(cfgUhd.bloomDefaultEnabled, false);
  assert.equal(cfgUhd.minDrsScale, 0.68);

  const uhd770 = classifyGpuRenderer('Mesa Intel(R) UHD Graphics 770 (ADL-S GT1)');
  assert.equal(uhd770.isIntegratedGpu, true);
  assert.equal(uhd770.recommendedTier, 'eco');

  const iris = classifyGpuRenderer('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)');
  assert.equal(iris.isIntegratedGpu, true);
  assert.equal(iris.recommendedTier, 'eco');
});

test('classifyGpuRenderer detects NVIDIA RTX 2050 into balanced tier and RTX 4070 into high tier', () => {
  const rtx2050 = classifyGpuRenderer(
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 2050 Laptop GPU Direct3D11 vs_5_0 ps_5_0)',
  );
  assert.equal(rtx2050.isSoftwareGl, false);
  assert.equal(rtx2050.isEntryDiscreteGpu, true);
  assert.equal(rtx2050.recommendedTier, 'balanced');

  const cfg2050 = resolveQualityConfig('auto', rtx2050);
  assert.equal(cfg2050.tier, 'balanced');
  assert.equal(cfg2050.maxPixelRatio, 1.25);
  assert.equal(cfg2050.shadowsEnabled, true);
  assert.equal(cfg2050.bloomDefaultEnabled, true);
  assert.equal(cfg2050.bloomScale, 0.5);

  const rtx4070 = classifyGpuRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)');
  assert.equal(rtx4070.isEntryDiscreteGpu, false);
  assert.equal(rtx4070.recommendedTier, 'high');
});

test('classifyGpuRenderer locks software WebGL to software tier regardless of preset', () => {
  const sw = classifyGpuRenderer('Google SwiftShader');
  assert.equal(sw.isSoftwareGl, true);
  assert.equal(sw.recommendedTier, 'software');

  const swCfg = resolveQualityConfig('high', sw);
  assert.equal(swCfg.tier, 'software');
  assert.equal(swCfg.shadowsEnabled, false);
});
